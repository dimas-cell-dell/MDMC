import { createHash } from "node:crypto";
import {
  classifyHazardFromText,
  geocodeCleanNewsText,
  makeIncidentCirclePolygon,
} from "@/lib/live/indonesiaGeocoder";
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
import {
  fetchSourceWithConditionalCache,
  type LiveSourceStatusEntry,
} from "@/lib/live/singleFlight";
import type {
  HazardType,
  IncidentRecord,
  IncidentRegionScope,
  NewsFilterAudit,
} from "@/lib/types/incident";

export const CREDIBLE_MEDIA_WHITELIST_DOMAINS: readonly string[] = [
  "regional.kompas.com",
  "kompas.com",
  "antaranews.com",
  "detik.com",
  "cnnindonesia.com",
  "tempo.co",
  "republika.co.id",
] as const;

// N20-2: query dipersempit — kata tunggal ambigu ("banjir", "longsor", "gempa", "tsunami", "merapi", "lahar") diganti
// frasa kejadian ("banjir bandang", "rumah terendam", "tanah longsor", "gempa bumi", "awan panas", ...) dan semua
// query memakai operator `when:` (DIY 7 hari karena kekeringan/erupsi lambat; nasional 3 hari). Hanya struktur
// query yang diuji (tanpa jaringan); mutu hasil dijaga saringan berlapis di `newsGate.ts`, bukan query.
export const GOOGLE_NEWS_DIY_RSS =
  "https://news.google.com/rss/search?q=(%22banjir+bandang%22+OR+%22banjir+rendam%22+OR+%22rumah+terendam%22+OR+%22tanah+longsor%22+OR+%22gempa+bumi%22+OR+%22angin+kencang%22+OR+%22puting+beliung%22+OR+%22awan+panas%22+OR+%22banjir+lahar%22+OR+%22krisis+air+bersih%22+OR+%22pohon+tumbang%22)+(Yogyakarta+OR+Sleman+OR+Bantul+OR+%22Kulon+Progo%22+OR+Gunungkidul+OR+%22Kali+Code%22)+when:7d&hl=id&gl=ID&ceid=ID:id";

export const GOOGLE_NEWS_NASIONAL_RSS =
  "https://news.google.com/rss/search?q=(%22banjir+bandang%22+OR+%22banjir+rendam%22+OR+%22rumah+terendam%22+OR+%22tanah+longsor%22+OR+%22gempa+bumi%22+OR+%22gempa+magnitudo%22+OR+erupsi+OR+karhutla+OR+%22puting+beliung%22+OR+%22angin+kencang%22+OR+%22gelombang+tinggi%22)+(Indonesia+OR+Aceh+OR+Sumatra+OR+Kalimantan+OR+Sulawesi+OR+Papua+OR+Jawa+OR+NTT+OR+NTB)+when:3d&hl=id&gl=ID&ceid=ID:id";

export const GOOGLE_NEWS_BANJIR_LONGSOR_RSS =
  "https://news.google.com/rss/search?q=(%22banjir+bandang%22+OR+%22tanah+longsor%22+OR+%22jembatan+putus%22+OR+%22akses+terputus%22)+(Aceh+OR+Sumatra+OR+Kalimantan+OR+Sulawesi+OR+Papua+OR+Jawa+OR+NTT+OR+NTB)+when:3d&hl=id&gl=ID&ceid=ID:id";

export const GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS =
  "https://news.google.com/rss/search?q=(%22banjir+bandang%22+OR+%22rumah+terendam%22+OR+%22tanah+longsor%22+OR+%22gempa+bumi%22+OR+%22gempa+magnitudo%22+OR+erupsi+OR+karhutla+OR+%22puting+beliung%22)+(site:regional.kompas.com+OR+site:antaranews.com+OR+site:detik.com+OR+site:cnnindonesia.com+OR+site:tempo.co+OR+site:republika.co.id)+when:3d&hl=id&gl=ID&ceid=ID:id";

export const ANTARA_TERKINI_RSS = "https://www.antaranews.com/rss/terkini.xml";
export const ANTARA_JOGJA_TERKINI_RSS = "https://jogja.antaranews.com/rss/terkini.xml";
export const ANTARA_JOGJA_PERISTIWA_RSS = "https://jogja.antaranews.com/rss/peristiwa.xml";
export const CNN_INDONESIA_NASIONAL_RSS = "https://www.cnnindonesia.com/nasional/rss";

const NEWS_FETCH_TIMEOUT_MS = 6000;
export const UNVERIFIED_TIER3_ESTIMATION_LABEL =
  "Belum diverifikasi (menunggu kaji cepat relawan / konfirmasi otoritas)";

export interface RawRssItem {
  title: string;
  link: string;
  pubDate: string;
  description: string;
  publisher: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(
    `<${tagName}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`,
    "i"
  );
  const match = regex.exec(block);
  return match?.[1] ? decodeHtmlEntities(match[1]) : "";
}

export function parseRssXml(
  xml: string,
  defaultPublisher = "Media Berita Indonesia"
): RawRssItem[] {
  const items: RawRssItem[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null = itemRegex.exec(xml);

  while (match !== null) {
    const block = match[1] ?? "";
    const rawTitle = extractTag(block, "title");
    const link = extractTag(block, "link");
    const pubDate = extractTag(block, "pubDate");
    const description = extractTag(block, "description");
    let publisher = extractTag(block, "source");

    let cleanTitle = rawTitle;
    if (!publisher && rawTitle.includes(" - ")) {
      const idx = rawTitle.lastIndexOf(" - ");
      const tail = rawTitle.slice(idx + 3).trim();
      if (tail.length >= 2 && tail.length <= 45) {
        publisher = tail;
        cleanTitle = rawTitle.slice(0, idx).trim();
      }
    } else if (publisher && rawTitle.endsWith(` - ${publisher}`)) {
      cleanTitle = rawTitle.slice(0, rawTitle.length - publisher.length - 3).trim();
    }

    if (cleanTitle) {
      items.push({
        title: cleanTitle,
        link,
        pubDate,
        description,
        publisher: publisher || defaultPublisher,
      });
    }
    match = itemRegex.exec(xml);
  }

  return items;
}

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
  /** Penimpaan datar batas usia (jam); `null` = jendela segar per jenis bahaya (default, selaras siklus hidup N13). */
  maxAgeHours: number | null;
}

export interface NewsScraperResult {
  status: "live" | "cached" | "offline";
  incidents: IncidentRecord[];
  rejectedItems: RejectedNewsAuditItem[];
  sourcesStatus: Record<string, LiveSourceStatusEntry>;
  stats?: NewsScrapeStats;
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
} = {}): Promise<NewsScraperResult> {
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const nowMs = options.nowMs;
  const maxDiyItems = options.maxDiyItems ?? 16;
  const maxNationalItems = options.maxNationalItems ?? 18;
  const maxRejectedItems = options.maxRejectedItems ?? 40;
  const maxAgeHours = options.maxAgeHours ?? readNewsMaxAgeHoursFromEnv();

  const feedSpecs: ReadonlyArray<{
    sourceKey: string;
    url: string;
    feedScope: "DIY" | "NASIONAL";
    defaultPublisher: string;
  }> = [
    {
      sourceKey: "antara_jogja_terkini",
      url: ANTARA_JOGJA_TERKINI_RSS,
      feedScope: "DIY",
      defaultPublisher: "ANTARA Yogyakarta",
    },
    {
      sourceKey: "antara_jogja_peristiwa",
      url: ANTARA_JOGJA_PERISTIWA_RSS,
      feedScope: "DIY",
      defaultPublisher: "ANTARA Yogyakarta",
    },
    {
      sourceKey: "google_news_diy",
      url: GOOGLE_NEWS_DIY_RSS,
      feedScope: "DIY",
      defaultPublisher: "Google News DIY",
    },
    {
      sourceKey: "antara_terkini",
      url: ANTARA_TERKINI_RSS,
      feedScope: "NASIONAL",
      defaultPublisher: "ANTARA News",
    },
    {
      sourceKey: "cnn_indonesia",
      url: CNN_INDONESIA_NASIONAL_RSS,
      feedScope: "NASIONAL",
      defaultPublisher: "CNN Indonesia",
    },
    {
      sourceKey: "google_news_nasional",
      url: GOOGLE_NEWS_NASIONAL_RSS,
      feedScope: "NASIONAL",
      defaultPublisher: "Google News Indonesia",
    },
    {
      sourceKey: "google_news_banjir_longsor",
      url: GOOGLE_NEWS_BANJIR_LONGSOR_RSS,
      feedScope: "NASIONAL",
      defaultPublisher: "Google News Banjir & Longsor",
    },
    {
      sourceKey: "google_news_credible_regional",
      url: GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS,
      feedScope: "NASIONAL",
      defaultPublisher: "Media Kredibel Regional",
    },
  ];

  const feedResults = await Promise.all(
    feedSpecs.map((spec) =>
      fetchSourceWithConditionalCache<RawRssItem[]>({
        sourceKey: spec.sourceKey,
        url: spec.url,
        headers: {
          accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
          "user-agent": "MDIS-MDMC/0.1 (DisasterNewsMonitor)",
        },
        timeoutMs: NEWS_FETCH_TIMEOUT_MS,
        fetchFn,
        nowMs,
        parseResponse: async (res) =>
          parseRssXml(await res.text(), spec.defaultPublisher),
      })
    )
  );

  let anyFeedSucceeded = false;
  let anyFeedFresh200 = false;
  const sourcesStatus: Record<string, LiveSourceStatusEntry> = {};
  const taggedItems: Array<{ item: RawRssItem; feedScope: "DIY" | "NASIONAL" }> = [];
  for (let i = 0; i < feedResults.length; i += 1) {
    const spec = feedSpecs[i];
    const res = feedResults[i];
    sourcesStatus[spec.sourceKey] = res.health;
    if (res.ok) {
      anyFeedSucceeded = true;
      if (!res.notModified) {
        anyFeedFresh200 = true;
      }
    }
    if (Array.isArray(res.value)) {
      for (const item of res.value) {
        taggedItems.push({ item, feedScope: spec.feedScope });
      }
    }
  }

  if (!anyFeedSucceeded && taggedItems.length === 0) {
    return { status: "offline", incidents: [], rejectedItems: [], sourcesStatus };
  }

  const seenTitles = new Set<string>();
  const diyIncidents: IncidentRecord[] = [];
  const nationalIncidents: IncidentRecord[] = [];
  const rejectedItems: RejectedNewsAuditItem[] = [];
  const stats: NewsScrapeStats = {
    fetched: taggedItems.length,
    prefilterDropped: 0,
    staleDropped: 0,
    duplicateDropped: 0,
    evaluated: 0,
    maxAgeHours: typeof maxAgeHours === "number" ? maxAgeHours : null,
  };
  // Jam acuan usia berita: disuntikkan lewat `options.nowMs` (tes) atau jam sistem (produksi).
  const clockMs = nowMs ? nowMs() : Date.now();

  for (const { item, feedScope } of taggedItems) {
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
      continue;
    }

    const dedupKey = normalizeTitleKey(cleanTitle);
    if (!dedupKey || seenTitles.has(dedupKey)) {
      stats.duplicateDropped += 1;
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
    const geo = geocodeCleanNewsText(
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
        continue;
      }
    }

    // Klasifikasi ketat: hanya masuk DIY bila lokasi bersih berada di 5 kab/kota DIY
    const isDiyArticle = geo.matched && geo.region === "DIY";
    const regionScope: "DIY" | "NASIONAL" = isDiyArticle ? "DIY" : "NASIONAL";

    if (regionScope === "DIY" && diyIncidents.length >= maxDiyItems) {
      continue;
    }
    if (regionScope === "NASIONAL" && nationalIncidents.length >= maxNationalItems) {
      continue;
    }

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
    const record: IncidentRecord = {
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

    if (regionScope === "DIY") {
      diyIncidents.push(record);
    } else {
      nationalIncidents.push(record);
    }
  }

  const combined = [...diyIncidents, ...nationalIncidents];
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
  };
}
