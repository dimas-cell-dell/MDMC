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

export const GOOGLE_NEWS_DIY_RSS =
  "https://news.google.com/rss/search?q=(banjir+OR+longsor+OR+gempa+OR+tsunami+OR+%22angin+kencang%22+OR+merapi+OR+lahar+OR+kekeringan)+(Yogyakarta+OR+Sleman+OR+Bantul+OR+%22Kulon+Progo%22+OR+Gunungkidul+OR+%22Kali+Code%22)&hl=id&gl=ID&ceid=ID:id";

export const GOOGLE_NEWS_NASIONAL_RSS =
  "https://news.google.com/rss/search?q=(banjir+OR+longsor+OR+gempa+OR+tsunami+OR+erupsi+OR+karhutla+OR+puting+beliung)+(Indonesia+OR+Aceh+OR+Sumatra+OR+Kalimantan+OR+Sulawesi+OR+Papua)+when:3d&hl=id&gl=ID&ceid=ID:id";

export const GOOGLE_NEWS_BANJIR_LONGSOR_RSS =
  "https://news.google.com/rss/search?q=(%22banjir+bandang%22+OR+%22tanah+longsor%22+OR+%22tutup+jalur%22+OR+%22jembatan+putus%22)+(Aceh+OR+Sumatra+OR+Kalimantan+OR+Sulawesi+OR+Papua+OR+Jawa+OR+NTT+OR+NTB)+when:3d&hl=id&gl=ID&ceid=ID:id";

export const GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS =
  "https://news.google.com/rss/search?q=(%22banjir+bandang%22+OR+banjir+OR+longsor+OR+gempa+OR+erupsi+OR+karhutla)+(site:regional.kompas.com+OR+site:antaranews.com+OR+site:detik.com+OR+site:cnnindonesia.com+OR+site:tempo.co+OR+site:republika.co.id)+when:3d&hl=id&gl=ID&ceid=ID:id";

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

/** Prasaring kosakata bahaya (murah) sebelum saringan semantik; diekspor agar audit N20 memakai jalur identik. */
export function isDisasterRelevant(text: string): boolean {
  return /\b(banjir|banjir bandang|longsor|gempa|gempabumi|tsunami|likuifaksi|erupsi|merapi|lahar|kekeringan|karhutla|kabut asap|kebakaran hutan|kebakaran lahan|gelombang tinggi|abrasi|puting beliung|angin kencang|badai|siklon|cuaca ekstrem|bencana|bpbd|bnpb|pengungsi|kali code)\b/i.test(
    text
  );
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

export interface NewsScraperResult {
  status: "live" | "cached" | "offline";
  incidents: IncidentRecord[];
  rejectedItems: RejectedNewsAuditItem[];
  sourcesStatus: Record<string, LiveSourceStatusEntry>;
}

export async function fetchNewsIncidents(options: {
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  maxItems?: number;
  maxDiyItems?: number;
  maxNationalItems?: number;
  maxRejectedItems?: number;
} = {}): Promise<NewsScraperResult> {
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const nowMs = options.nowMs;
  const maxDiyItems = options.maxDiyItems ?? 16;
  const maxNationalItems = options.maxNationalItems ?? 18;
  const maxRejectedItems = options.maxRejectedItems ?? 40;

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

  for (const { item, feedScope } of taggedItems) {
    const cleanTitle =
      stripPublisherFromNewsText(item.title, item.publisher) || item.title;
    const cleanDescription = stripPublisherFromNewsText(
      item.description,
      item.publisher
    );
    const combinedText = `${cleanTitle} ${cleanDescription}`.trim();
    if (!isDisasterRelevant(`${item.title} ${item.description}`)) {
      continue;
    }

    const dedupKey = normalizeTitleKey(cleanTitle);
    if (!dedupKey || seenTitles.has(dedupKey)) {
      continue;
    }
    seenTitles.add(dedupKey);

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
  };
}
