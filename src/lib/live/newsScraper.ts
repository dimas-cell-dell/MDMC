import { createHash } from "node:crypto";
import {
  classifyHazardFromText,
  makeIncidentCirclePolygon,
} from "@/lib/live/indonesiaGeocoder";
import { geocodeNewsArticle } from "@/lib/live/newsGeocoder";
import { attachTextImpact, mergeIncidentImpacts } from "@/lib/live/impact/impactIncident";
import {
  evaluateNewsRelevance,
  verifyAmbiguousNewsWithAI,
} from "@/lib/live/newsFilterEngine";
import { stripPublisherFromNewsText } from "@/lib/live/newsFilterLexicon";
import {
  approvedRejectPhraseReason,
  assessNewsItemFreshness,
  findApprovedRejectPhrase,
  hasHazardVocabulary,
} from "@/lib/live/newsGate";
import { fetchRegistryFeeds } from "@/lib/live/feedAdapter";
import type { RawRssItem } from "@/lib/live/rssParser";
import type { LiveSourceStatusEntry } from "@/lib/live/singleFlight";
import type { NewsItemOutcome, NewsSourceCycle, NewsSourceItemRecord } from "@/lib/live/sourceMonitor";
import { clusterNewsEvents } from "@/lib/live/newsCluster";
import { readNewsMaxNationalFromEnv, selectFairIncidents } from "@/lib/live/newsSelection";
import {
  getEnabledFeedSources,
  hasFeedSpec,
  type LiveSourceDef,
} from "@/lib/live/sourceRegistry";
import type {
  HazardType,
  IncidentRecord,
  IncidentRegionScope,
  NewsFilterAudit,
} from "@/lib/types/incident";

// N20-4: daftar sumber, URL feed, dan whitelist media kredibel kini hidup di `sourceRegistry.ts` (sumber tunggal),
// sedangkan parser RSS di `rssParser.ts`. Diekspor ulang di sini agar konsumen dan tes lama tetap kompatibel.
export {
  ANTARA_JOGJA_PERISTIWA_RSS,
  ANTARA_JOGJA_TERKINI_RSS,
  ANTARA_TERKINI_RSS,
  CNN_INDONESIA_NASIONAL_RSS,
  CREDIBLE_MEDIA_WHITELIST_DOMAINS,
  GOOGLE_NEWS_BANJIR_LONGSOR_RSS,
  GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS,
  GOOGLE_NEWS_DIY_RSS,
  GOOGLE_NEWS_NASIONAL_RSS,
} from "@/lib/live/sourceRegistry";
export { parseRssXml } from "@/lib/live/rssParser";
export type { RawRssItem } from "@/lib/live/rssParser";

export const UNVERIFIED_TIER3_ESTIMATION_LABEL =
  "Belum diverifikasi (menunggu kaji cepat relawan / konfirmasi otoritas)";

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s+-\s+[^-]+$/, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Prasaring kosakata bahaya (murah) sebelum saringan semantik. Sejak N20-2 memakai kosakata terpusat
 * (`HAZARD_VOCABULARY_*` di newsFilterLexicon.ts) yang SAMA dengan audit presisi — tidak lagi regex sempit
 * yang membuang diam-diam kejadian nyata tanpa kata "banjir/longsor/gempa".
 */
export function isDisasterRelevant(text: string): boolean {
  return hasHazardVocabulary(text);
}

/**
 * Kunci stabil butir pada sumbernya (N20-5): hash tautan (atau judul bersih bila tak ada tautan). Dasar de-duplikasi
 * ledger 7 hari antar-siklus; sengaja TIDAK memuat id sumber (ledger sudah berkunci sumber + butir).
 */
function newsItemKey(item: RawRssItem): string {
  const basis = item.link.trim() || normalizeTitleKey(item.title) || item.title;
  return createHash("sha256").update(basis).digest("hex").slice(0, 16);
}

function parsePubDateToIso(raw: string): string {
  if (!raw) return new Date().toISOString();
  const parsed = Date.parse(raw);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString();
  }
  return raw;
}

export interface RejectedNewsAuditItem {
  id: string;
  title: string;
  sourceName: string;
  sourceUrl?: string;
  publishedAt: string;
  regionScope: IncidentRegionScope;
  hazard: HazardType;
  kabupatenNames: string[];
  provinceName?: string;
  summary: string;
  lifecycleStatus: "DITOLAK_NON_KEJADIAN";
  filterAudit: NewsFilterAudit;
}

/**
 * Penimpaan datar batas usia berita dari lingkungan (keputusan D2: "ambang usia berita aktif 72 jam, dapat
 * dikonfigurasi"): `MDIS_NEWS_MAX_AGE_HOURS` = bilangan positif (jam). Kosong/tak valid ⇒ `undefined`, yaitu jendela
 * segar per jenis bahaya (48/72/336 jam, horizon 2×) yang selaras siklus hidup N13. Tidak pernah melempar.
 */
export function readNewsMaxAgeHoursFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env
): number | undefined {
  const raw = (env.MDIS_NEWS_MAX_AGE_HOURS ?? "").trim();
  if (!raw) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/** Ringkasan penyaringan satu putaran (N20-2) — dasar pemantau kualitas sumber N20-5. */
export interface NewsScrapeStats {
  /** Butir mentah dari seluruh feed (sebelum prasaring). */
  fetched: number;
  /** Dibuang diam-diam oleh prasaring kosakata. */
  prefilterDropped: number;
  /** Ditolak karena melewati horizon pemantauan (`DITOLAK_USANG`); tidak dimasukkan ke daftar tolak agar tidak membanjiri audit. */
  staleDropped: number;
  /** Judul identik (setelah normalisasi) yang sudah diproses. */
  duplicateDropped: number;
  /** Butir yang masuk saringan semantik. */
  evaluated: number;
  /** N25-2: butir lolos gerbang yang digabung ke insiden primer klaster kejadian (menjadi sumber penguat). */
  clusterMerged: number;
  /** N25-2: insiden (klaster) lolos gerbang tetapi tertahan batas tampilan DIY/nasional (tetap tercatat `lolos` pada sumbernya). */
  capHeld: number;
  /** Penimpaan datar batas usia (jam); `null` = jendela segar per jenis bahaya (default, selaras siklus hidup N13). */
  maxAgeHours: number | null;
}

export interface NewsScraperResult {
  status: "live" | "cached" | "offline";
  incidents: IncidentRecord[];
  rejectedItems: RejectedNewsAuditItem[];
  sourcesStatus: Record<string, LiveSourceStatusEntry>;
  stats?: NewsScrapeStats;
  /**
   * N20-5: hasil per butir untuk SETIAP feed yang diambil pada siklus ini (termasuk yang gagal/kosong), dasar pemantau
   * kesehatan & mutu sumber. Tidak ada pada hasil `offline` penuh (tak satu pun feed menjawab dan tak ada cache).
   */
  perSource?: NewsSourceCycle[];
}

export async function fetchNewsIncidents(options: {
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  maxItems?: number;
  maxDiyItems?: number;
  maxNationalItems?: number;
  maxRejectedItems?: number;
  /**
   * Penimpaan datar batas usia berita (jam; mis. 72 = D2 ketat). Default kosong: nilai `MDIS_NEWS_MAX_AGE_HOURS`
   * bila diset, jika tidak jendela segar per jenis bahaya (48/72/336 jam) dengan horizon penolakan 2× jendela,
   * selaras mesin siklus hidup N13.
   */
  maxAgeHours?: number;
  /**
   * N20-3: frasa kamus tinjauan manusia berstatus DISAHKAN (`loadApprovedRejectPhrases`). Judul bersih yang memuat
   * salah satunya ditolak `DITOLAK_NON_KEJADIAN` dan masuk `rejectedItems`. Kosong/tidak diisi = tidak berpengaruh.
   */
  approvedRejectPhrases?: readonly string[];
  /**
   * N20-4: membatasi sumber feed yang diambil (default: seluruh feed aktif dari registri). Hanya definisi ber-spesifikasi
   * feed yang dipakai; sumber `tidak_tersedia`/nonaktif ditolak adaptor tanpa menyentuh jaringan. `[]` = tidak ada permintaan.
   */
  feedSources?: readonly LiveSourceDef[];
  /**
   * N20-5: id sumber yang dijeda otomatis oleh pemantau — dikeluarkan dari pengambilan (tanpa permintaan jaringan,
   * tanpa status, tanpa entri `perSource`). Dipulihkan hanya manual oleh `admin_pusat`.
   */
  pausedSourceIds?: readonly string[];
} = {}): Promise<NewsScraperResult> {
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const nowMs = options.nowMs;
  const maxDiyItems = options.maxDiyItems ?? 16;
  // N25-2: batas nasional bawaan 80 (env `MDIS_NEWS_MAX_NATIONAL`), diterapkan SETELAH klaster kejadian lewat seleksi adil
  // round-robin per (provinsi x bahaya), bukan lagi "siapa cepat dia dapat".
  const maxNationalItems = options.maxNationalItems ?? readNewsMaxNationalFromEnv();
  const maxRejectedItems = options.maxRejectedItems ?? 40;
  const maxAgeHours = options.maxAgeHours ?? readNewsMaxAgeHoursFromEnv();

  // N20-4: sumber feed dibaca dari registri tunggal (`sourceRegistry.ts`); tes/pemanggil dapat membatasi lewat
  // `options.feedSources`. Hanya definisi ber-spesifikasi feed yang diambil; adaptor memaksakan interval per sumber,
  // timeout ≤ 6 dtk, backoff, ETag, dan batas konkurensi tanpa pernah melempar.
  const pausedIds = new Set(options.pausedSourceIds ?? []);
  const feedSources = (options.feedSources ?? getEnabledFeedSources())
    .filter(hasFeedSpec)
    .filter((source) => !pausedIds.has(source.id));
  const feedResults = await fetchRegistryFeeds(feedSources, { fetchFn, nowMs });

  // Jam acuan usia berita: disuntikkan lewat `options.nowMs` (tes) atau jam sistem (produksi).
  const clockMs = nowMs ? nowMs() : Date.now();

  let anyFeedSucceeded = false;
  let anyFeedFresh200 = false;
  const sourcesStatus: Record<string, LiveSourceStatusEntry> = {};
  const taggedItems: Array<{ item: RawRssItem; feedScope: "DIY" | "NASIONAL"; sourceId: string }> = [];
  // N20-5: hasil per butir tiap feed (urutan sumber = urutan registri). Diisi saat butir diproses di bawah.
  const cycles = new Map<string, NewsSourceCycle>();
  for (let i = 0; i < feedResults.length; i += 1) {
    const source = feedSources[i];
    const res = feedResults[i];
    sourcesStatus[source.id] = res.health;
    if (res.ok) {
      anyFeedSucceeded = true;
      if (!res.notModified) {
        anyFeedFresh200 = true;
      }
    }
    const items = Array.isArray(res.value) ? res.value : [];
    // Tanggal terbit terbaru = bukti umpan masih menerbitkan; tanggal masa depan (salah zona waktu) dibatasi ke jam
    // acuan agar tidak menutupi umpan yang sebenarnya membeku. Butir tanpa tanggal terbaca tidak ikut dihitung.
    let newestPubMs: number | null = null;
    for (const item of items) {
      taggedItems.push({ item, feedScope: source.feed.scope, sourceId: source.id });
      const published = Date.parse(item.pubDate);
      if (Number.isFinite(published)) {
        const capped = Math.min(published, clockMs);
        newestPubMs = newestPubMs === null ? capped : Math.max(newestPubMs, capped);
      }
    }
    cycles.set(source.id, { sourceId: source.id, itemCount: items.length, newestPubMs, items: [] });
  }

  if (!anyFeedSucceeded && taggedItems.length === 0) {
    return { status: "offline", incidents: [], rejectedItems: [], sourcesStatus };
  }

  /** Mencatat hasil gerbang SATU butir pada sumbernya — tepat satu catatan per butir yang diproses. */
  const noteOutcome = (
    sourceId: string,
    itemKey: string,
    outcome: NewsItemOutcome,
    incidentId?: string
  ): NewsSourceItemRecord | null => {
    const entry: NewsSourceItemRecord = incidentId ? { itemKey, outcome, incidentId } : { itemKey, outcome };
    cycles.get(sourceId)?.items.push(entry);
    return entry;
  };

  const seenTitles = new Set<string>();
  // N25-2: seluruh butir yang lolos gerbang dikumpulkan dahulu; klaster + seleksi adil berjalan setelah loop.
  const accepted: Array<{ record: IncidentRecord; entry: NewsSourceItemRecord | null }> = [];
  const rejectedItems: RejectedNewsAuditItem[] = [];
  const stats: NewsScrapeStats = {
    fetched: taggedItems.length,
    prefilterDropped: 0,
    staleDropped: 0,
    duplicateDropped: 0,
    evaluated: 0,
    clusterMerged: 0,
    capHeld: 0,
    maxAgeHours: typeof maxAgeHours === "number" ? maxAgeHours : null,
  };
  for (const { item, feedScope, sourceId } of taggedItems) {
    const itemKey = newsItemKey(item);
    const cleanTitle =
      stripPublisherFromNewsText(item.title, item.publisher) || item.title;
    const cleanDescription = stripPublisherFromNewsText(
      item.description,
      item.publisher
    );
    const combinedText = `${cleanTitle} ${cleanDescription}`.trim();
    // Urutan gerbang IDENTIK dengan `evaluateNewsGate` (newsGate.ts): prasaring → usia → relevansi → lokasi.
    if (!isDisasterRelevant(`${item.title} ${item.description}`)) {
      stats.prefilterDropped += 1;
      noteOutcome(sourceId, itemKey, "prasaring");
      continue;
    }

    // Berita yang melewati horizon pemantauan pasti diarsipkan otomatis oleh siklus hidup N13, jadi tidak
    // membentuk insiden baru; dihitung (bukan didaftar) agar daftar audit tidak banjir. Berita yang hanya
    // melewati jendela segar tetap masuk dan diberi `PEMANTAUAN_LANJUTAN` oleh siklus hidup (bukan aktif).
    if (
      assessNewsItemFreshness(
        {
          title: item.title,
          description: item.description,
          publisher: item.publisher,
          pubDate: item.pubDate,
        },
        clockMs,
        maxAgeHours
      ).status === "kedaluwarsa"
    ) {
      stats.staleDropped += 1;
      noteOutcome(sourceId, itemKey, "usang");
      continue;
    }

    const dedupKey = normalizeTitleKey(cleanTitle);
    if (!dedupKey || seenTitles.has(dedupKey)) {
      stats.duplicateDropped += 1;
      noteOutcome(sourceId, itemKey, "duplikat");
      continue;
    }
    seenTitles.add(dedupKey);
    stats.evaluated += 1;

    const hazard = classifyHazardFromText(combinedText);
    const occurredAt = parsePubDateToIso(item.pubDate);
    const digest = createHash("sha256")
      .update(`${dedupKey}|${item.link}|${item.publisher}`)
      .digest("hex")
      .slice(0, 10);

    // 1. Saringan Semantik Fail-Closed (Anti-Mitigasi, Anti-Luar-Negeri, Anti-Self-Matching)
    const relevance = evaluateNewsRelevance({
      title: item.title,
      description: item.description,
      sourceUrl: item.link || undefined,
      publisher: item.publisher,
      sourceType: "BERITA",
    });

    // 2. Geocoding Ketat pada Teks Bersih (tanpa nama penerbit, TANPA fallback DIY/nasional)
    const geo = geocodeNewsArticle(
      item.title,
      item.description,
      item.publisher
    );

    const auditRegionScope: IncidentRegionScope =
      geo && geo.region === "DIY" ? "DIY" : "NASIONAL";

    const filterAudit: NewsFilterAudit = {
      accepted: relevance.accepted,
      rejectCode: relevance.rejectCode,
      cleanedTitle: relevance.cleanedTitle,
      geoMatched: relevance.geoMatched,
      score: relevance.score,
      reason: relevance.reason,
      hasResolutionSignal: relevance.hasResolutionSignal,
      matchedBlockedDomains: relevance.matchedBlockedDomains,
      matchedHardRejects: relevance.matchedHardRejects,
      matchedSoftPenalties: relevance.matchedSoftPenalties,
      matchedEventVerbs: relevance.matchedEventVerbs,
      matchedImpactCues: relevance.matchedImpactCues,
      matchedHazardCues: relevance.matchedHazardCues,
      matchedResolutionCues: relevance.matchedResolutionCues,
    };

    // 1b. Frasa kamus berstatus DISAHKAN (N20-3) — urutan identik dengan `evaluateNewsGate`: sebelum penolakan
    // relevansi, sehingga alasan penolakan yang dicatat adalah frasa hasil keputusan manusia itu.
    const approvedPhrase = findApprovedRejectPhrase(cleanTitle, options.approvedRejectPhrases);
    if (approvedPhrase) {
      if (rejectedItems.length < maxRejectedItems) {
        rejectedItems.push({
          id: `live_news_rej_${digest}`,
          title: cleanTitle,
          sourceName: item.publisher,
          sourceUrl: item.link || undefined,
          publishedAt: occurredAt,
          regionScope: auditRegionScope,
          hazard,
          kabupatenNames: geo ? geo.kabupatenNames : [],
          provinceName: geo?.provinceName,
          summary:
            cleanDescription ||
            `Artikel dari ${item.publisher} ditolak oleh frasa kamus tinjauan manusia berstatus DISAHKAN.`,
          lifecycleStatus: "DITOLAK_NON_KEJADIAN",
          filterAudit: {
            ...filterAudit,
            accepted: false,
            rejectCode: "DITOLAK_NON_KEJADIAN",
            reason: approvedRejectPhraseReason(approvedPhrase),
          },
        });
      }
      noteOutcome(sourceId, itemKey, "ditolak");
      continue;
    }

    if (!relevance.accepted && !relevance.hasResolutionSignal) {
      if (rejectedItems.length < maxRejectedItems) {
        rejectedItems.push({
          id: `live_news_rej_${digest}`,
          title: cleanTitle,
          sourceName: item.publisher,
          sourceUrl: item.link || undefined,
          publishedAt: occurredAt,
          regionScope: auditRegionScope,
          hazard,
          kabupatenNames: geo ? geo.kabupatenNames : [],
          provinceName: geo?.provinceName,
          summary:
            cleanDescription ||
            `Artikel dari ${item.publisher} ditolak oleh mesin saringan fail-closed.`,
          lifecycleStatus: "DITOLAK_NON_KEJADIAN",
          filterAudit,
        });
      }
      noteOutcome(sourceId, itemKey, "ditolak");
      continue;
    }

    // 3. Fail-Closed Lokasi: Dilarang memberi koordinat fallback Yogyakarta/DIY atau nasional sembarangan
    if (!geo) {
      if (rejectedItems.length < maxRejectedItems) {
        rejectedItems.push({
          id: `live_news_rej_${digest}`,
          title: cleanTitle,
          sourceName: item.publisher,
          sourceUrl: item.link || undefined,
          publishedAt: occurredAt,
          regionScope: "NASIONAL",
          hazard,
          kabupatenNames: [],
          provinceName: undefined,
          summary:
            cleanDescription ||
            `Artikel dari ${item.publisher} ditolak karena lokasi Indonesia tidak dikenali pada teks bersih.`,
          lifecycleStatus: "DITOLAK_NON_KEJADIAN",
          filterAudit: {
            ...filterAudit,
            accepted: false,
            rejectCode: "DITOLAK_LOKASI_TIDAK_DIKENAL",
            geoMatched: null,
            reason:
              "Ditolak (DITOLAK_LOKASI_TIDAK_DIKENAL): tidak ditemukan wilayah Indonesia spesifik pada teks bersih (nama penerbit diabaikan; fallback DIY dilarang).",
          },
        });
      }
      noteOutcome(sourceId, itemKey, "ditolak");
      continue;
    }

    // 4. Opsional Lapis Verifikasi AI Ber-Cache (hanya jika GEMINI_API_KEY aktif & zona ambigu)
    if (
      relevance.isAmbiguousZone &&
      !relevance.hasResolutionSignal &&
      (process.env.GEMINI_API_KEY ?? "").trim().length > 0
    ) {
      const aiCheck = await verifyAmbiguousNewsWithAI(
        {
          title: item.title,
          description: item.description,
          sourceUrl: item.link || undefined,
          publisher: item.publisher,
          sourceType: "BERITA",
        },
        relevance,
        { fetchFn }
      );
      if (aiCheck.usedAi && !aiCheck.isActiveIndonesiaDisaster) {
        if (rejectedItems.length < maxRejectedItems) {
          rejectedItems.push({
            id: `live_news_rej_${digest}`,
            title: cleanTitle,
            sourceName: item.publisher,
            sourceUrl: item.link || undefined,
            publishedAt: occurredAt,
            regionScope: geo.region,
            hazard,
            kabupatenNames: geo.kabupatenNames,
            provinceName: geo.provinceName,
            summary: cleanDescription || aiCheck.reason,
            lifecycleStatus: "DITOLAK_NON_KEJADIAN",
            filterAudit: {
              ...filterAudit,
              accepted: false,
              rejectCode: "DITOLAK_NON_KEJADIAN",
              reason: `Ditolak (Verifikasi AI Gemini): ${aiCheck.reason}`,
            },
          });
        }
        noteOutcome(sourceId, itemKey, "ditolak");
        continue;
      }
    }

    // Klasifikasi ketat: hanya masuk DIY bila lokasi bersih berada di 5 kab/kota DIY
    const isDiyArticle = geo.matched && geo.region === "DIY";
    const regionScope: "DIY" | "NASIONAL" = isDiyArticle ? "DIY" : "NASIONAL";

    const severity: "waspada" | "siaga" | "awas" =
      /\b(darurat|awas|evakuasi massal|tenggelam|terputus|tutup jalur|jalur nasional|jembatan putus|kayu dan lumpur|air bah|korban jiwa|meninggal|tewas|tertimbun|tsunami|banjir bandang)\b/i.test(
        combinedText
      )
        ? "awas"
        : /\b(siaga|meluap|terendam|longsor|rusak|mengungsi|kabut asap|karhutla)\b/i.test(
              combinedText
            )
          ? "siaga"
          : "waspada";

    // Tier 3 (berita media tunggal): DILARANG mengarang angka dampak/korban/pengungsi sebelum diverifikasi!
    const baseRecord: IncidentRecord = {
      id: `live_news_${digest}`,
      mode: "live",
      regionScope,
      title: cleanTitle,
      hazard,
      severity,
      officialStatus: null,
      sourceType: "BERITA",
      authorityCode: "MEDIA",
      sourceName: item.publisher,
      sourceUrl: item.link || undefined,
      verificationStatus: "PERLU_VERIFIKASI",
      localMention: geo.localMention,
      trustTier: "TIER_3_PERLU_VERIFIKASI",
      trustBadgeLabel: "Sinyal Awal · Perlu Verifikasi Relawan",
      lifecycleStatus: "PERLU_VERIFIKASI",
      corroboratingSources: [
        {
          sourceName: item.publisher,
          sourceType: "BERITA",
          sourceUrl: item.link || undefined,
          title: cleanTitle,
          publishedAt: occurredAt,
          authority: "MEDIA",
        },
      ],
      geoPrecision: geo.geoPrecision,
      provinceName: geo.provinceName,
      occurredAt,
      coordinates: geo.coordinates,
      polygonGeoJson: makeIncidentCirclePolygon(geo.coordinates, geo.radiusKm),
      kabupatenCodes: geo.kabupatenCodes,
      kabupatenNames: geo.kabupatenNames,
      kalurahanNames: geo.kalurahanNames,
      kalurahanCount: Math.max(1, geo.kalurahanNames.length),
      areaKm2: 0,
      corridorKm: geo.corridorKm,
      affected: 0,
      affectedLow: 0,
      affectedHigh: 0,
      displaced: 0,
      vulnerable: {
        lansia: 0,
        balita: 0,
        ibuHamil: 0,
        disabilitas: 0,
      },
      impactVerified: false,
      summary:
        cleanDescription ||
        `Pantauan berita ${item.publisher} (${feedScope === "DIY" && isDiyArticle ? "DIY" : "Nasional"}) di sekitar ${geo.label}. Memerlukan verifikasi lapangan relawan MDMC.`,
      estimationLabel: UNVERIFIED_TIER3_ESTIMATION_LABEL,
      filterAudit,
    };
    // N25-5: angka yang TERTULIS pada berita diekstrak, dikutip, dan diberi basis DILAPORKAN (belum terverifikasi);
    // tanpa angka tertulis hasilnya TIDAK_ADA dan `affected` tetap 0 (tidak ada angka karangan).
    const record = attachTextImpact(
      baseRecord,
      { tier: "MEDIA", text: `${cleanTitle}. ${cleanDescription}`.trim() },
      clockMs
    );

    accepted.push({ record, entry: noteOutcome(sourceId, itemKey, "lolos", record.id) });
  }

  const consolidated = consolidateAndCap(accepted, maxDiyItems, maxNationalItems, clockMs);
  stats.clusterMerged = consolidated.merged;
  stats.capHeld = consolidated.capHeld;
  const combined = consolidated.incidents;
  const finalIncidents =
    typeof options.maxItems === "number"
      ? combined.slice(0, options.maxItems)
      : combined;

  return {
    status: anyFeedSucceeded ? (anyFeedFresh200 ? "live" : "cached") : "offline",
    incidents: finalIncidents,
    rejectedItems,
    sourcesStatus,
    stats,
    perSource: [...cycles.values()],
  };
}

/**
 * N25-2: menggabungkan butir yang menceritakan kejadian SAMA menjadi satu insiden (klaster; primer = terbit paling awal,
 * anggota lain menjadi `corroboratingSources`), lalu menerapkan batas DIY/nasional lewat seleksi adil
 * round-robin per (provinsi x bahaya). Butir anggota non-primer tetap tercatat `lolos` pada sumbernya dan menunjuk id
 * insiden primer; butir yang tertahan batas tampilan tetap `lolos` tanpa id insiden. Urutan keluaran = urutan butir
 * primer saat ditemui (stabil terhadap hasil lama).
 */
function consolidateAndCap(
  accepted: ReadonlyArray<{ record: IncidentRecord; entry: NewsSourceItemRecord | null }>,
  maxDiyItems: number,
  maxNationalItems: number,
  nowMs: number
): { incidents: IncidentRecord[]; merged: number; capHeld: number } {
  if (accepted.length === 0) return { incidents: [], merged: 0, capHeld: 0 };
  const timeOf = (record: IncidentRecord): number => {
    const parsed = Date.parse(record.occurredAt);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const clusters = clusterNewsEvents(
    accepted.map(({ record }) => ({
      id: record.id,
      title: record.title,
      hazard: record.hazard,
      provinceName: record.provinceName ?? null,
      occurredAtMs: timeOf(record),
    }))
  );
  const byId = new Map(accepted.map((a, index) => [a.record.id, { ...a, index }] as const));
  const memberIdsByPrimary = new Map<string, string[]>();
  const primaries: Array<{ record: IncidentRecord; index: number }> = [];
  for (const cluster of clusters) {
    const primary = byId.get(cluster.primaryId);
    if (!primary) continue;
    const members = cluster.memberIds.map((id) => byId.get(id)).filter((m): m is NonNullable<typeof m> => Boolean(m));
    const seenPublishers = new Set<string>();
    const sources: IncidentRecord["corroboratingSources"] = [];
    for (const member of members) {
      for (const source of member.record.corroboratingSources ?? []) {
        // Satu media = satu sumber penguat (selaras `trustEngine`): kunci = nama penerbit yang dinormalkan.
        const key = (source.sourceName ?? "").toLowerCase().replace(/\.(com|co\.id|id|net|org)\b/g, "").replace(/[^a-z0-9]/g, "");
        if (seenPublishers.has(key)) continue;
        seenPublishers.add(key);
        sources.push(source);
      }
    }
    const merged: IncidentRecord = mergeIncidentImpacts(
      { ...primary.record, corroboratingSources: sources },
      members.map((member) => member.record),
      nowMs
    );
    memberIdsByPrimary.set(merged.id, cluster.memberIds);
    primaries.push({ record: merged, index: primary.index });
  }

  const select = (scope: "DIY" | "NASIONAL", limit: number) =>
    selectFairIncidents(
      primaries
        .filter((p) => p.record.regionScope === scope)
        .map((p) => ({
          id: p.record.id,
          provinceName: p.record.provinceName ?? null,
          hazard: p.record.hazard,
          occurredAtMs: timeOf(p.record),
          corroborationCount: p.record.corroboratingSources?.length ?? 1,
          primary: p,
        })),
      limit
    ).map((s) => s.primary);
  const chosen = [...select("DIY", maxDiyItems), ...select("NASIONAL", maxNationalItems)];
  const chosenIds = new Set(chosen.map((c) => c.record.id));

  for (const [primaryId, memberIds] of memberIdsByPrimary) {
    for (const memberId of memberIds) {
      const entry = byId.get(memberId)?.entry;
      if (!entry) continue;
      if (chosenIds.has(primaryId)) entry.incidentId = primaryId;
      else delete entry.incidentId;
    }
  }
  // Urutan keluaran: DIY dahulu lalu nasional (perilaku lama), masing-masing menurut urutan temuan butir primer.
  const ordered = (scope: "DIY" | "NASIONAL") =>
    chosen.filter((c) => c.record.regionScope === scope).sort((a, b) => a.index - b.index).map((c) => c.record);
  return {
    incidents: [...ordered("DIY"), ...ordered("NASIONAL")],
    merged: accepted.length - primaries.length,
    capHeld: primaries.length - chosen.length,
  };
}