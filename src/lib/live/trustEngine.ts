import {
  estimatePreliminaryLiveImpact,
  geocodeIndonesiaText,
  makeIncidentCirclePolygon,
} from "@/lib/live/indonesiaGeocoder";
import { groupNewsDuplicates } from "@/lib/live/newsDedupe";
import { evaluateNewsRelevance } from "@/lib/live/newsFilterEngine";
import {
  isBlockedDomain,
  matchLexiconPhrases,
  normalizeLexiconText,
} from "@/lib/live/newsFilterLexicon";
import {
  CREDIBLE_MEDIA_WHITELIST_DOMAINS,
  UNVERIFIED_TIER3_ESTIMATION_LABEL,
} from "@/lib/live/newsScraper";
import type {
  CorroboratingSource,
  GeoPrecision,
  HazardType,
  IncidentAuthorityCode,
  IncidentRecord,
  NewsFilterAudit,
  TrustTier,
} from "@/lib/types/incident";

const CORROBORATION_WINDOW_MS = 24 * 60 * 60 * 1000;
const SENSOR_NEWS_FUSION_WINDOW_MS = 48 * 60 * 60 * 1000;
const FAST_TRACK_MIN_SCORE = 6;

const CREDIBLE_WHITELIST_KEYS: ReadonlySet<string> = new Set([
  "kompas",
  "antara",
  "detik",
  "cnn",
  "tempo",
  "republika",
]);

/**
 * Indikator dampak keras (korban/infrastruktur vital/material destruktif/bencana besar)
 * yang membedakan berita bencana keras dari sinyal lokal ringan saat Fast-Track Media Whitelist (N17-1).
 */
const HARD_DISASTER_IMPACT_CUES: readonly string[] = [
  "banjir bandang",
  "kayu dan lumpur",
  "lumpur dan kayu",
  "material lumpur",
  "gelondongan kayu",
  "air bah",
  "arus deras",
  "tutup jalur",
  "tutup jalur nasional",
  "jalur nasional",
  "jalan lintas",
  "jalur terputus",
  "akses terputus",
  "jembatan putus",
  "jalan terputus",
  "jalan putus",
  "tanggul jebol",
  "terisolir",
  "terisolasi",
  "korban jiwa",
  "meninggal dunia",
  "meninggal",
  "tewas",
  "hilang",
  "tertimbun",
  "hanyut",
  "tersapu",
  "terseret arus",
  "rusak berat",
  "evakuasi massal",
  "tanggap darurat",
  "operasi sar",
  "awan panas",
  "tsunami",
  "likuifaksi",
  "tenggelam",
  "melumpuhkan",
  "lumpuhkan",
];

/** Indikator bukti dampak fisik nyata untuk Fusi Eskalasi BMKG Nowcast × Media Kredibel. */
const FUSION_PHYSICAL_IMPACT_CUES: readonly string[] = [
  ...HARD_DISASTER_IMPACT_CUES,
  "lumpur",
  "mengungsi",
  "pengungsi",
  "dievakuasi",
  "rumah rusak",
  "terendam",
  "merendam",
  "jalan amblas",
  "talud longsor",
  "tebing longsor",
  "pohon tumbang",
  "sawah terendam",
];

const HYDRO_ESCALATION_TARGETS: ReadonlySet<HazardType> = new Set([
  "banjir_bandang",
  "banjir",
  "longsor",
  "lahar_dingin",
  "gelombang_ekstrem",
  "cuaca_ekstrem",
]);

const HAZARD_ESCALATION_PRIORITY: Record<HazardType, number> = {
  tsunami: 10,
  banjir_bandang: 9,
  lahar_dingin: 8,
  longsor: 7,
  banjir: 6,
  likuifaksi: 6,
  erupsi: 6,
  gempa: 5,
  gelombang_ekstrem: 4,
  karhutla: 4,
  kekeringan: 3,
  cuaca_ekstrem: 1,
};

const GEO_PRECISION_RANK: Record<GeoPrecision, number> = {
  kalurahan: 4,
  kabupaten: 3,
  provinsi: 2,
  nasional: 1,
};

export const TRUST_TIER_LABELS: Record<TrustTier, string> = {
  TIER_1_OTORITAS: "Terverifikasi Otoritas",
  TIER_2_TERKONFIRMASI: "Terkonfirmasi Multi-Sumber",
  TIER_3_PERLU_VERIFIKASI: "Sinyal Awal · Perlu Verifikasi Relawan",
};

export const FAST_TRACK_MEDIA_BADGE_LABEL =
  "Terkonfirmasi Media Kredibel · Menunggu Kaji Cepat Relawan";

export const FUSION_BMKG_MEDIA_BADGE_LABEL =
  "Fusi BMKG × Media Kredibel · Terkonfirmasi Berita";

const TIER_SORT_RANK: Record<TrustTier, number> = {
  TIER_1_OTORITAS: 1,
  TIER_2_TERKONFIRMASI: 2,
  TIER_3_PERLU_VERIFIKASI: 3,
};

const SEVERITY_RANK: Record<"waspada" | "siaga" | "awas", number> = {
  waspada: 1,
  siaga: 2,
  awas: 3,
};

export function normalizePublisherKey(sourceName: string): string {
  const cleaned = sourceName
    .toLowerCase()
    .replace(/\.(com|id|co\.id|net|org)\b/g, "")
    .replace(/\b(resmi|news|yogyakarta|jogja|nasional|indonesia|tews|cap|regional)\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.includes("antara")) return "antara";
  if (cleaned.includes("cnn")) return "cnn";
  if (cleaned.includes("kompas")) return "kompas";
  if (cleaned.includes("detik")) return "detik";
  if (cleaned.includes("tribun")) return "tribun";
  if (cleaned.includes("tempo")) return "tempo";
  if (cleaned.includes("republika")) return "republika";
  if (cleaned.includes("krjogja") || cleaned.includes("kedaulatan rakyat")) {
    return "krjogja";
  }
  if (cleaned.includes("harian jogja") || cleaned.includes("harianjogja")) {
    return "harianjogja";
  }
  if (cleaned.includes("liputan6")) return "liputan6";
  if (cleaned.includes("okezone")) return "okezone";
  if (cleaned.includes("sindonews") || cleaned.includes("sindo")) return "sindonews";
  if (cleaned.includes("kumparan")) return "kumparan";
  if (cleaned.includes("suara")) return "suara";
  if (cleaned.includes("metrotv") || cleaned.includes("metro tv")) return "metrotv";
  if (cleaned.includes("tvone")) return "tvone";
  return cleaned || sourceName.toLowerCase().trim() || "media";
}

/**
 * Memeriksa apakah sumber berita termasuk Media Kredibel Whitelist N17-1
 * (Kompas, Antara, Detik, CNN Indonesia, Tempo, Republika) dan bukan domain/kanal terblokir.
 */
export function isCredibleWhitelistMedia(
  sourceName: string,
  sourceUrl?: string
): boolean {
  if (isBlockedDomain(sourceUrl, sourceName)) return false;

  const pubKey = normalizePublisherKey(sourceName);
  if (CREDIBLE_WHITELIST_KEYS.has(pubKey)) {
    return true;
  }

  if (sourceUrl && sourceUrl.trim().length > 0) {
    try {
      const host = new URL(
        /^https?:\/\//i.test(sourceUrl.trim())
          ? sourceUrl.trim()
          : `https://${sourceUrl.trim()}`
      ).hostname.toLowerCase();
      return CREDIBLE_MEDIA_WHITELIST_DOMAINS.some(
        (domain) => host === domain || host.endsWith(`.${domain}`)
      );
    } catch {
      return false;
    }
  }

  return false;
}

function parseOccurredMs(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeProvinceKey(raw?: string | null): string {
  if (!raw) return "";
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (
    cleaned === "diy" ||
    cleaned === "di yogyakarta" ||
    cleaned === "d i yogyakarta" ||
    cleaned.includes("daerah istimewa yogyakarta")
  ) {
    return "daerah istimewa yogyakarta";
  }
  if (cleaned.includes("nasional") || cleaned === "indonesia") {
    return "";
  }
  return cleaned.replace(/\bsumatera\b/g, "sumatra");
}

function extractSpecificKabupatenKeys(
  kabupatenNames: readonly string[],
  provinceName?: string
): Set<string> {
  const normProv = normalizeProvinceKey(provinceName);
  const out = new Set<string>();
  for (const raw of kabupatenNames) {
    const cleaned = raw
      .toLowerCase()
      .replace(/\b(kabupaten|kab\.?|kota|wilayah|sekitarnya)\b/g, " ")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\bsumatera\b/g, "sumatra");
    if (
      !cleaned ||
      cleaned === "indonesia" ||
      cleaned === "nasional" ||
      cleaned === "diy" ||
      cleaned === normProv
    ) {
      continue;
    }
    out.add(cleaned);
  }
  return out;
}

function resolveIncidentProvinceKey(inc: IncidentRecord): string {
  const direct = normalizeProvinceKey(inc.provinceName);
  if (direct) return direct;
  const inferred = geocodeIndonesiaText(
    `${inc.title} ${inc.kabupatenNames.join(" ")}`,
    "NASIONAL"
  );
  return inferred.matched ? normalizeProvinceKey(inferred.provinceName) : "";
}

function canFuseNowcastWithNewsLocation(
  nowcast: IncidentRecord,
  news: IncidentRecord
): boolean {
  const nowcastProv = resolveIncidentProvinceKey(nowcast);
  const newsProv = resolveIncidentProvinceKey(news);
  if (!nowcastProv || !newsProv || nowcastProv !== newsProv) {
    return false;
  }

  const nowcastKabs = extractSpecificKabupatenKeys(
    nowcast.kabupatenNames,
    nowcast.provinceName ?? nowcastProv
  );
  const newsKabs = extractSpecificKabupatenKeys(
    news.kabupatenNames,
    news.provinceName ?? newsProv
  );

  // Jika keduanya sudah menyebut kabupaten spesifik yang berbeda (mis. Sleman vs Bantul), jangan difusikan
  if (nowcastKabs.size > 0 && newsKabs.size > 0) {
    for (const k of nowcastKabs) {
      if (newsKabs.has(k)) return true;
    }
    return false;
  }

  // Salah satu di tingkat provinsi (mis. BMKG Nowcast Aceh + berita Bener Meriah, Aceh) -> cocok!
  return true;
}

function isBmkgNowcastIncident(inc: IncidentRecord): boolean {
  if (inc.sourceType !== "BMKG" && inc.authorityCode !== "BMKG") return false;
  if (inc.capMeta?.isNowcast) return true;
  if (inc.id.includes("nowcast")) return true;
  if (inc.sourceName.toLowerCase().includes("nowcast")) return true;
  if (inc.officialStatus?.toLowerCase().includes("nowcast")) return true;
  return false;
}

function resolveNewsAudit(inc: IncidentRecord): NewsFilterAudit {
  if (inc.filterAudit) {
    return inc.filterAudit;
  }
  const evaluated = evaluateNewsRelevance({
    title: inc.title,
    description: inc.summary,
    sourceUrl: inc.sourceUrl,
    publisher: inc.sourceName,
    sourceType: "BERITA",
  });
  return {
    accepted: evaluated.accepted,
    rejectCode: evaluated.rejectCode,
    cleanedTitle: evaluated.cleanedTitle,
    geoMatched: evaluated.geoMatched,
    score: evaluated.score,
    reason: evaluated.reason,
    hasResolutionSignal: evaluated.hasResolutionSignal,
    matchedBlockedDomains: evaluated.matchedBlockedDomains,
    matchedHardRejects: evaluated.matchedHardRejects,
    matchedSoftPenalties: evaluated.matchedSoftPenalties,
    matchedEventVerbs: evaluated.matchedEventVerbs,
    matchedImpactCues: evaluated.matchedImpactCues,
    matchedHazardCues: evaluated.matchedHazardCues,
    matchedResolutionCues: evaluated.matchedResolutionCues,
  };
}

function hasZeroNegativeKeywords(audit: NewsFilterAudit): boolean {
  return (
    audit.matchedBlockedDomains.length === 0 &&
    audit.matchedHardRejects.length === 0 &&
    audit.matchedSoftPenalties.length === 0
  );
}

function hasHardDisasterImpactEvidence(
  inc: IncidentRecord,
  audit: NewsFilterAudit
): boolean {
  if (audit.matchedImpactCues.length === 0 && audit.matchedEventVerbs.length === 0) {
    return false;
  }
  const combinedNorm = normalizeLexiconText(`${inc.title} ${inc.summary ?? ""}`);
  const hardMatches = matchLexiconPhrases(combinedNorm, HARD_DISASTER_IMPACT_CUES);
  return hardMatches.length > 0;
}

function hasFusionPhysicalImpactEvidence(
  inc: IncidentRecord,
  audit: NewsFilterAudit
): boolean {
  if (!audit.accepted) return false;
  if (audit.matchedBlockedDomains.length > 0 || audit.matchedHardRejects.length > 0) {
    return false;
  }
  const combinedNorm = normalizeLexiconText(`${inc.title} ${inc.summary ?? ""}`);
  const physicalMatches = matchLexiconPhrases(
    combinedNorm,
    FUSION_PHYSICAL_IMPACT_CUES
  );
  return physicalMatches.length > 0;
}

function isEligibleForFastTrackWhitelist(inc: IncidentRecord): boolean {
  if (inc.sourceType !== "BERITA") return false;
  if (!isCredibleWhitelistMedia(inc.sourceName, inc.sourceUrl)) return false;

  const audit = resolveNewsAudit(inc);
  if (!audit.accepted || audit.hasResolutionSignal) return false;
  if (audit.score < FAST_TRACK_MIN_SCORE) return false;
  if (!hasZeroNegativeKeywords(audit)) return false;

  return hasHardDisasterImpactEvidence(inc, audit);
}

function normalizeLocationBucket(inc: IncidentRecord): string {
  const firstCode = inc.kabupatenCodes.find((c) => c && c !== "ID");
  if (firstCode) {
    return `code:${firstCode.toLowerCase()}`;
  }
  const firstKab = inc.kabupatenNames.find(
    (n) => n && !n.toLowerCase().includes("nasional")
  );
  if (firstKab) {
    return `kab:${firstKab.trim().toLowerCase()}`;
  }
  if (inc.provinceName && !inc.provinceName.toLowerCase().includes("nasional")) {
    return `prov:${inc.provinceName.trim().toLowerCase()}`;
  }
  return `scope:${inc.regionScope ?? "NASIONAL"}`;
}

function toCorroboratingEntry(
  inc: IncidentRecord,
  authority: IncidentAuthorityCode
): CorroboratingSource {
  return {
    sourceName: inc.sourceName,
    sourceType: inc.sourceType,
    sourceUrl: inc.sourceUrl,
    title: inc.title,
    publishedAt: inc.occurredAt,
    authority,
  };
}

function ensureCorroboratingSources(
  inc: IncidentRecord,
  authority: IncidentAuthorityCode
): CorroboratingSource[] {
  if (inc.corroboratingSources && inc.corroboratingSources.length > 0) {
    return inc.corroboratingSources.map((s) => ({ ...s }));
  }
  return [toCorroboratingEntry(inc, authority)];
}

function isTier1Authority(inc: IncidentRecord): boolean {
  return (
    inc.sourceType === "BMKG" ||
    inc.sourceType === "USGS" ||
    inc.sourceType === "BNPB" ||
    inc.sourceType === "PVMBG" ||
    inc.sourceType === "VAAC" ||
    inc.authorityCode === "BMKG" ||
    inc.authorityCode === "USGS" ||
    inc.authorityCode === "BNPB" ||
    inc.authorityCode === "PVMBG" ||
    inc.authorityCode === "VAAC"
  );
}

function isTier2Humanitarian(inc: IncidentRecord): boolean {
  return (
    inc.sourceType === "KEMANUSIAAN" ||
    inc.authorityCode === "GDACS" ||
    inc.authorityCode === "RELIEFWEB"
  );
}

function buildFusedNowcastAndNewsIncident(
  nowcast: IncidentRecord,
  matchedNews: IncidentRecord[]
): IncidentRecord {
  const sortedNews = [...matchedNews].sort((a, b) => {
    const hazardDiff =
      HAZARD_ESCALATION_PRIORITY[b.hazard] - HAZARD_ESCALATION_PRIORITY[a.hazard];
    if (hazardDiff !== 0) return hazardDiff;
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    return parseOccurredMs(b.occurredAt) - parseOccurredMs(a.occurredAt);
  });

  const primaryNews = sortedNews[0];
  const escalatedHazard: HazardType =
    HAZARD_ESCALATION_PRIORITY[primaryNews.hazard] >
    HAZARD_ESCALATION_PRIORITY[nowcast.hazard]
      ? primaryNews.hazard
      : nowcast.hazard;

  const maxSeverity = [nowcast, ...sortedNews].reduce<"waspada" | "siaga" | "awas">(
    (best, cur) =>
      SEVERITY_RANK[cur.severity] > SEVERITY_RANK[best] ? cur.severity : best,
    nowcast.severity
  );

  // Pilih lokasi paling presisi (kabupaten/kalurahan dari berita mengalahkan provinsi umum Nowcast)
  const nowcastRank = GEO_PRECISION_RANK[nowcast.geoPrecision ?? "provinsi"];
  const newsRank = GEO_PRECISION_RANK[primaryNews.geoPrecision ?? "provinsi"];
  const geoWinner = newsRank >= nowcastRank ? primaryNews : nowcast;

  // Gabungkan daftar sumber konfirmasi: BMKG Nowcast CAP + setiap media kredibel unik
  const corroboratingSources: CorroboratingSource[] = [
    ...ensureCorroboratingSources(nowcast, "BMKG"),
  ];
  const seenPublishers = new Set<string>(["bmkg"]);
  for (const news of sortedNews) {
    const pubKey = normalizePublisherKey(news.sourceName);
    if (!seenPublishers.has(pubKey)) {
      seenPublishers.add(pubKey);
      corroboratingSources.push(toCorroboratingEntry(news, "MEDIA"));
    }
  }

  const latestOccurredAt = [nowcast, ...sortedNews].reduce(
    (latest, cur) =>
      parseOccurredMs(cur.occurredAt) > parseOccurredMs(latest)
        ? cur.occurredAt
        : latest,
    nowcast.occurredAt
  );

  const mediaNames = corroboratingSources
    .filter((s) => s.sourceType === "BERITA")
    .slice(0, 2)
    .map((s) => s.sourceName)
    .join(" + ");

  const radiusKm = geoWinner.regionScope === "DIY" ? 2.5 : 5.5;
  const est = estimatePreliminaryLiveImpact(escalatedHazard, maxSeverity, radiusKm);

  const bmkgOfficialStatus =
    nowcast.officialStatus && nowcast.officialStatus.trim().length > 0
      ? nowcast.officialStatus
      : `BMKG Nowcast CAP: ${nowcast.title}`;

  return {
    ...nowcast,
    title: primaryNews.title,
    hazard: escalatedHazard,
    severity: maxSeverity,
    officialStatus: bmkgOfficialStatus, // Tetap murni peringatan resmi BMKG (tidak menyalin judul media)
    sourceType: "BMKG",
    authorityCode: "BMKG",
    sourceName: `BMKG Nowcast CAP + ${mediaNames} (Fusi Eskalasi)`,
    sourceUrl: primaryNews.sourceUrl ?? nowcast.sourceUrl,
    verificationStatus: "TERVERIFIKASI",
    confirmationState: "CONFIRMED_BY_NEWS",
    trustTier: "TIER_2_TERKONFIRMASI",
    trustBadgeLabel: FUSION_BMKG_MEDIA_BADGE_LABEL,
    impactVerified: true,
    corroboratingSources,
    capMeta: nowcast.capMeta,
    localMention: primaryNews.localMention ?? nowcast.localMention,
    regionScope: geoWinner.regionScope ?? nowcast.regionScope,
    provinceName: geoWinner.provinceName ?? nowcast.provinceName,
    geoPrecision: geoWinner.geoPrecision ?? nowcast.geoPrecision,
    coordinates: geoWinner.coordinates,
    polygonGeoJson: makeIncidentCirclePolygon(geoWinner.coordinates, radiusKm),
    kabupatenCodes:
      geoWinner.kabupatenCodes.length > 0
        ? geoWinner.kabupatenCodes
        : nowcast.kabupatenCodes,
    kabupatenNames:
      geoWinner.kabupatenNames.length > 0
        ? geoWinner.kabupatenNames
        : nowcast.kabupatenNames,
    kalurahanNames:
      geoWinner.kalurahanNames.length > 0
        ? geoWinner.kalurahanNames
        : nowcast.kalurahanNames,
    kalurahanCount: Math.max(1, geoWinner.kalurahanNames.length),
    occurredAt: latestOccurredAt,
    areaKm2: est.areaKm2,
    affected: est.affected,
    affectedLow: est.affectedLow,
    affectedHigh: est.affectedHigh,
    displaced: est.displaced,
    vulnerable: est.vulnerable,
    summary: primaryNews.summary || nowcast.summary,
    estimationLabel:
      "FUSI ESKALASI BMKG CAP × MEDIA KREDIBEL — ESTIMASI AWAL MENUNGGU KAJI CEPAT RELAWAN",
    filterAudit: primaryNews.filterAudit,
  };
}

function promoteSingleFastTrackNews(single: IncidentRecord): IncidentRecord {
  const shouldComputeImpact =
    single.impactVerified === false || single.affected <= 0;
  const est = shouldComputeImpact
    ? estimatePreliminaryLiveImpact(
        single.hazard,
        single.severity,
        single.regionScope === "DIY" ? 2.2 : 5.0
      )
    : null;

  return {
    ...single,
    authorityCode: "MEDIA",
    officialStatus: null, // Berita media tidak pernah menjadi status resmi pemerintah
    verificationStatus: "TERVERIFIKASI",
    confirmationState: "CONFIRMED_BY_NEWS",
    trustTier: "TIER_2_TERKONFIRMASI",
    trustBadgeLabel: FAST_TRACK_MEDIA_BADGE_LABEL,
    impactVerified: true,
    ...(est
      ? {
          areaKm2: est.areaKm2,
          affected: est.affected,
          affectedLow: est.affectedLow,
          affectedHigh: est.affectedHigh,
          displaced: est.displaced,
          vulnerable: est.vulnerable,
        }
      : {}),
    corroboratingSources: ensureCorroboratingSources(single, "MEDIA"),
    estimationLabel:
      "TERKONFIRMASI MEDIA KREDIBEL — ESTIMASI AWAL MENUNGGU KAJI CEPAT RELAWAN",
  };
}

/**
 * Butir berlokasi KASAR (tidak membedakan kejadian di dalam satu wilayah): presisi provinsi/nasional, ATAU
 * "kabupaten semu" — entri gazetteer provinsi-lebar yang hanya menamai provinsinya sendiri (mis. `kabupatenNames`
 * ["Nusa Tenggara Barat"] sekaligus untuk Bima, Dompu, dan Lombok), sehingga kode/nama kabupatennya tidak
 * membedakan kejadian dan rantai 24 jam N17 akan salah menyatukan banjir Bima dengan banjir Dompu.
 */
function isCoarseNewsLocation(inc: IncidentRecord): boolean {
  if (inc.geoPrecision === "provinsi" || inc.geoPrecision === "nasional") return true;
  const names = inc.kabupatenNames.filter((name) => name && name.trim().length > 0);
  return (
    names.length > 0 &&
    Boolean(inc.provinceName) &&
    extractSpecificKabupatenKeys(names, inc.provinceName).size === 0
  );
}

/**
 * Rantai klaster N17: butir (kronologis naik) dalam ember yang sama masuk klaster pertama yang butir
 * terakhirnya berjarak ≤ 24 jam. Dipisah menjadi fungsi agar butir berpresisi kasar dapat memakai
 * pengelompokan token pembeda (lihat `classifyTrustTier`).
 */
function chainClusterWithin24h(chronological: readonly IncidentRecord[]): IncidentRecord[][] {
  const clusters: IncidentRecord[][] = [];
  for (const item of chronological) {
    const itemMs = parseOccurredMs(item.occurredAt);
    let placed = false;

    for (const cluster of clusters) {
      const anchorMs = parseOccurredMs(cluster[cluster.length - 1].occurredAt);
      const within24h =
        itemMs === 0 ||
        anchorMs === 0 ||
        Math.abs(itemMs - anchorMs) <= CORROBORATION_WINDOW_MS;

      if (within24h) {
        cluster.push(item);
        placed = true;
        break;
      }
    }

    if (!placed) {
      clusters.push([item]);
    }
  }
  return clusters;
}

/**
 * Daftar sumber media sebuah butir berita: `corroboratingSources` bila ada (butir hasil penggabungan membawa
 * banyak penerbit sekaligus, dan `sourceName`-nya bisa berupa label gabungan "A + B (2 sumber)"), jika tidak,
 * butir itu sendiri. Satu-satunya jalan menghitung penerbit berbeda agar penggabungan tahap-2 (N20-2) tidak
 * menghitung label gabungan sebagai satu penerbit.
 */
function mediaSourcesOf(item: IncidentRecord): CorroboratingSource[] {
  return item.corroboratingSources && item.corroboratingSources.length > 0
    ? item.corroboratingSources
    : [toCorroboratingEntry(item, "MEDIA")];
}

/**
 * Anggota TERAWAL sebuah klaster (waktu terbit naik, lalu id). Id-nya menjadi identitas pin yang STABIL: duplikat
 * baru yang bermunculan (lebih baru/lebih parah) tidak boleh mengganti id insiden — verifikasi relawan dan umpan
 * balik manusia (N20-3) menempel pada id tersebut.
 */
function earliestMemberOf(cluster: readonly IncidentRecord[]): IncidentRecord {
  return [...cluster].sort(
    (a, b) => parseOccurredMs(a.occurredAt) - parseOccurredMs(b.occurredAt) || a.id.localeCompare(b.id)
  )[0];
}

function mergeNewsCluster(cluster: IncidentRecord[]): IncidentRecord {
  // Pilih berita terbaru & paling parah sebagai representasi utama
  const sorted = [...cluster].sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    return parseOccurredMs(b.occurredAt) - parseOccurredMs(a.occurredAt);
  });
  const primary = sorted[0];

  // Kumpulkan sumber unik per media (publisher), termasuk sumber penguat yang sudah dibawa tiap butir
  const byPublisher = new Map<string, CorroboratingSource>();
  for (const item of sorted) {
    for (const entry of mediaSourcesOf(item)) {
      const pubKey = normalizePublisherKey(entry.sourceName);
      if (!byPublisher.has(pubKey)) {
        byPublisher.set(pubKey, { ...entry });
      }
    }
  }
  const corroboratingSources = Array.from(byPublisher.values());
  const distinctMediaCount = corroboratingSources.length;

  // Gabungkan kabupaten & kalurahan unik
  const kabCodes = Array.from(new Set(sorted.flatMap((i) => i.kabupatenCodes)));
  const kabNames = Array.from(new Set(sorted.flatMap((i) => i.kabupatenNames)));
  const kalNames = Array.from(new Set(sorted.flatMap((i) => i.kalurahanNames)));
  const maxSeverity = sorted.reduce<"waspada" | "siaga" | "awas">(
    (best, cur) => (SEVERITY_RANK[cur.severity] > SEVERITY_RANK[best] ? cur.severity : best),
    primary.severity
  );
  const latestOccurredAt = sorted.reduce(
    (latest, cur) =>
      parseOccurredMs(cur.occurredAt) > parseOccurredMs(latest)
        ? cur.occurredAt
        : latest,
    primary.occurredAt
  );

  const isMultiSourceConfirmed = distinctMediaCount >= 2;
  const trustTier: TrustTier = isMultiSourceConfirmed
    ? "TIER_2_TERKONFIRMASI"
    : "TIER_3_PERLU_VERIFIKASI";

  const sourceNamesLabel = corroboratingSources
    .slice(0, 3)
    .map((s) => s.sourceName)
    .join(" + ");

  // Estimasi awal HANYA dihitung setelah naik ke TIER_2_TERKONFIRMASI (>= 2 media kredibel berbeda)
  const shouldComputeImpact =
    isMultiSourceConfirmed &&
    (primary.impactVerified === false || primary.affected <= 0);
  const est = shouldComputeImpact
    ? estimatePreliminaryLiveImpact(
        primary.hazard,
        maxSeverity,
        primary.regionScope === "DIY" ? 2.2 : 5.0
      )
    : null;

  return {
    ...primary,
    id: earliestMemberOf(cluster).id,
    severity: maxSeverity,
    officialStatus: null, // Media tidak pernah menjadi status resmi pemerintah
    authorityCode: "MEDIA",
    sourceName: isMultiSourceConfirmed
      ? `${sourceNamesLabel} (${distinctMediaCount} sumber)`
      : primary.sourceName,
    verificationStatus: isMultiSourceConfirmed ? "TERVERIFIKASI" : "PERLU_VERIFIKASI",
    confirmationState: isMultiSourceConfirmed ? "CONFIRMED_BY_NEWS" : primary.confirmationState,
    trustTier,
    trustBadgeLabel: TRUST_TIER_LABELS[trustTier],
    impactVerified: isMultiSourceConfirmed,
    ...(est
      ? {
          areaKm2: est.areaKm2,
          affected: est.affected,
          affectedLow: est.affectedLow,
          affectedHigh: est.affectedHigh,
          displaced: est.displaced,
          vulnerable: est.vulnerable,
        }
      : {}),
    corroboratingSources,
    occurredAt: latestOccurredAt,
    kabupatenCodes: kabCodes.length > 0 ? kabCodes : primary.kabupatenCodes,
    kabupatenNames: kabNames.length > 0 ? kabNames : primary.kabupatenNames,
    kalurahanNames: kalNames.length > 0 ? kalNames : primary.kalurahanNames,
    kalurahanCount: Math.max(primary.kalurahanCount, kalNames.length),
    estimationLabel: isMultiSourceConfirmed
      ? `TERKONFIRMASI MULTI-SUMBER (${distinctMediaCount} MEDIA KREDIBEL) — ESTIMASI AWAL PERLU KAJI CEPAT`
      : UNVERIFIED_TIER3_ESTIMATION_LABEL,
  };
}

/**
 * Menggabungkan kelompok duplikat lintas media (N20-2) menjadi satu insiden:
 *  - sumber penguat = gabungan penerbit berbeda dari seluruh anggota (`mergeNewsCluster`);
 *  - tingkat kepercayaan TIDAK PERNAH turun: bila penerbit gabungan < 2 tetapi ada anggota Tier 2 (Fast-Track
 *    Media N17), anggota terbaik itulah yang menjadi dasar (hanya sumber/waktu/wilayah/keparahan diperbarui);
 *  - `id` memakai anggota dengan waktu terbit MENTAH terawal (`firstSeenMsById`: waktu terawal dari seluruh butir di
 *    balik tiap keluaran tahap-1, bukan `occurredAt` klaster yang berisi waktu TERBARU) agar identitas pin (dan
 *    verifikasi/umpan balik yang menempel padanya) stabil ketika duplikat baru bermunculan.
 */
function mergeDuplicateNewsGroup(
  group: IncidentRecord[],
  firstSeenMsById: ReadonlyMap<string, number>
): IncidentRecord {
  const firstSeen = (item: IncidentRecord): number =>
    firstSeenMsById.get(item.id) ?? parseOccurredMs(item.occurredAt);
  const anchor = [...group].sort((a, b) => firstSeen(a) - firstSeen(b) || a.id.localeCompare(b.id))[0];
  const merged = mergeNewsCluster(group);
  const bestMember = [...group].sort((a, b) => {
    const tierDiff =
      TIER_SORT_RANK[a.trustTier ?? "TIER_3_PERLU_VERIFIKASI"] -
      TIER_SORT_RANK[b.trustTier ?? "TIER_3_PERLU_VERIFIKASI"];
    if (tierDiff !== 0) return tierDiff;
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    return parseOccurredMs(b.occurredAt) - parseOccurredMs(a.occurredAt) || a.id.localeCompare(b.id);
  })[0];
  const wouldLoseTier =
    TIER_SORT_RANK[bestMember.trustTier ?? "TIER_3_PERLU_VERIFIKASI"] <
    TIER_SORT_RANK[merged.trustTier ?? "TIER_3_PERLU_VERIFIKASI"];
  const base: IncidentRecord = wouldLoseTier
    ? {
        ...bestMember,
        severity: merged.severity,
        occurredAt: merged.occurredAt,
        kabupatenCodes: merged.kabupatenCodes,
        kabupatenNames: merged.kabupatenNames,
        kalurahanNames: merged.kalurahanNames,
        kalurahanCount: merged.kalurahanCount,
        corroboratingSources: merged.corroboratingSources,
      }
    : merged;
  return { ...base, id: anchor.id };
}

/**
 * Mesin Penilaian Kepercayaan 3 Lapis (*Trust Tier Engine* + Fusi Eskalasi N17-1):
 * - TIER_1_OTORITAS: BMKG (autogempa/dirasakan/nowcast) & USGS (officialStatus terisi)
 * - FUSI ESKALASI BMKG × MEDIA (N17-1): BMKG Nowcast CAP + >= 1 berita Media Kredibel Whitelist
 *   dengan bukti dampak fisik nyata di provinsi/kabupaten sama dalam <= 48 jam -> digabung menjadi
 *   1 insiden `TIER_2_TERKONFIRMASI`, hazard dieskalasi ke dampak aktual, `confirmationState = 'CONFIRMED_BY_NEWS'`
 * - TIER_2_TERKONFIRMASI: GDACS / ReliefWeb, >= 2 media kredibel berbeda (<= 24 jam), ATAU
 *   Fast-Track Media Whitelist Dampak Keras (`score >= 6`, 0 negative keywords, bukti dampak keras)
 * - TIER_3_PERLU_VERIFIKASI: 1 media lokal/ringan, laporan relawan belum diverifikasi, atau sinyal OSINT
 */
export function classifyTrustTier(
  items: readonly IncidentRecord[]
): IncidentRecord[] {
  const output: IncidentRecord[] = [];
  const nowcastItems: IncidentRecord[] = [];
  const newsItems: IncidentRecord[] = [];

  for (const item of items) {
    if (isTier1Authority(item)) {
      const authority: IncidentAuthorityCode =
        item.sourceType === "USGS" || item.authorityCode === "USGS"
          ? "USGS"
          : item.sourceType === "BNPB" || item.authorityCode === "BNPB"
            ? "BNPB"
            : item.sourceType === "PVMBG" || item.authorityCode === "PVMBG"
              ? "PVMBG"
              : item.sourceType === "VAAC" || item.authorityCode === "VAAC"
                ? "VAAC"
                : "BMKG";
      const officialStatus =
        item.officialStatus && item.officialStatus.trim().length > 0
          ? item.officialStatus
          : `${authority}: ${item.title}`;
      const normalizedTier1: IncidentRecord = {
        ...item,
        authorityCode: authority,
        officialStatus,
        verificationStatus: "TERVERIFIKASI",
        trustTier: "TIER_1_OTORITAS",
        trustBadgeLabel: TRUST_TIER_LABELS.TIER_1_OTORITAS,
        corroboratingSources: ensureCorroboratingSources(item, authority),
      };
      if (isBmkgNowcastIncident(normalizedTier1)) {
        nowcastItems.push({
          ...normalizedTier1,
          confirmationState:
            normalizedTier1.confirmationState ?? "UNCONFIRMED_EARLY_WARNING",
        });
      } else {
        output.push(normalizedTier1);
      }
      continue;
    }

    if (isTier2Humanitarian(item)) {
      const authority: IncidentAuthorityCode =
        item.authorityCode === "RELIEFWEB" ||
        item.sourceName.toLowerCase().includes("reliefweb")
          ? "RELIEFWEB"
          : "GDACS";
      output.push({
        ...item,
        authorityCode: authority,
        officialStatus: null,
        verificationStatus: "TERVERIFIKASI",
        trustTier: "TIER_2_TERKONFIRMASI",
        trustBadgeLabel: TRUST_TIER_LABELS.TIER_2_TERKONFIRMASI,
        corroboratingSources: ensureCorroboratingSources(item, authority),
      });
      continue;
    }

    if (item.sourceType === "BERITA") {
      newsItems.push(item);
      continue;
    }

    // Laporan relawan & OSINT
    const authority: IncidentAuthorityCode =
      item.sourceType === "OSINT" ? "OSINT" : "RELAWAN";
    const isVerifiedByCoordinator =
      item.verificationStatus === "TERVERIFIKASI" &&
      item.osintMeta?.osintStatus !== "HOAKS";
    const trustTier: TrustTier = isVerifiedByCoordinator
      ? "TIER_2_TERKONFIRMASI"
      : "TIER_3_PERLU_VERIFIKASI";

    output.push({
      ...item,
      authorityCode: authority,
      officialStatus: null,
      trustTier,
      trustBadgeLabel: isVerifiedByCoordinator
        ? "Terkonfirmasi Koordinator MDMC"
        : TRUST_TIER_LABELS.TIER_3_PERLU_VERIFIKASI,
      corroboratingSources: ensureCorroboratingSources(item, authority),
    });
  }

  // -------------------------------------------------------------------------
  // Fusi Eskalasi Sensor-to-News: BMKG Nowcast CAP × Berita Media Whitelist (<= 48 jam)
  // -------------------------------------------------------------------------
  const consumedNewsIds = new Set<string>();
  for (const nowcast of nowcastItems) {
    const nowcastMs = parseOccurredMs(nowcast.occurredAt);
    const matchingNews: IncidentRecord[] = [];

    for (const news of newsItems) {
      if (consumedNewsIds.has(news.id)) continue;
      if (!isCredibleWhitelistMedia(news.sourceName, news.sourceUrl)) continue;
      if (!HYDRO_ESCALATION_TARGETS.has(news.hazard)) continue;
      if (!canFuseNowcastWithNewsLocation(nowcast, news)) continue;

      const newsMs = parseOccurredMs(news.occurredAt);
      const within48h =
        nowcastMs === 0 ||
        newsMs === 0 ||
        Math.abs(newsMs - nowcastMs) <= SENSOR_NEWS_FUSION_WINDOW_MS;
      if (!within48h) continue;

      const audit = resolveNewsAudit(news);
      if (!hasFusionPhysicalImpactEvidence(news, audit)) continue;

      matchingNews.push(news);
    }

    if (matchingNews.length > 0) {
      for (const n of matchingNews) {
        consumedNewsIds.add(n.id);
      }
      output.push(buildFusedNowcastAndNewsIncident(nowcast, matchingNews));
    } else {
      output.push(nowcast);
    }
  }

  const remainingNews = newsItems.filter((n) => !consumedNewsIds.has(n.id));

  // Klasterisasi & Corroboration berita media berdasarkan (hazard, locationBucket, <= 24 jam)
  const buckets = new Map<string, IncidentRecord[]>();
  for (const news of remainingNews) {
    const locKey = normalizeLocationBucket(news);
    const key = `${news.hazard}|${locKey}`;
    const list = buckets.get(key) ?? [];
    list.push(news);
    buckets.set(key, list);
  }

  // Keluaran jalur berita (sebelum deduplikasi lintas-klaster N20-2) beserta waktu terbit MENTAH terawal dari butir
  // di baliknya (dasar id pin yang stabil pada penggabungan tahap-2).
  const newsOutputs: IncidentRecord[] = [];
  const firstSeenMsById = new Map<string, number>();
  const pushNewsOutput = (result: IncidentRecord, members: readonly IncidentRecord[]): void => {
    newsOutputs.push(result);
    firstSeenMsById.set(result.id, Math.min(...members.map((member) => parseOccurredMs(member.occurredAt))));
  };

  for (const bucketItems of buckets.values()) {
    // Urutkan kronologis naik agar klaster 24 jam bersifat deterministik
    const chronological = [...bucketItems].sort(
      (a, b) => parseOccurredMs(a.occurredAt) - parseOccurredMs(b.occurredAt)
    );

    // Butir berlokasi KASAR (provinsi/nasional atau "kabupaten semu" provinsi-lebar) berbagi satu ember wilayah
    // padahal dapat berasal dari kejadian yang berbeda (tangkapan nyata: tiga puting beliung berbeda di Jawa Barat,
    // banjir Kota Bima vs Dompu di NTB ikut "saling menguatkan"). Untuk butir seperti itu klaster dibentuk dari token
    // pembeda judul (nama tempat, N20-2); butir berlokasi kabupaten/kalurahan spesifik tetap memakai rantai 24 jam
    // N17 apa adanya.
    const clusters: IncidentRecord[][] = [
      ...chainClusterWithin24h(chronological.filter((item) => !isCoarseNewsLocation(item))),
      ...groupNewsDuplicates(chronological.filter(isCoarseNewsLocation), {
        windowHours: CORROBORATION_WINDOW_MS / 3_600_000,
      }),
    ];

    for (const cluster of clusters) {
      // Penerbit berbeda dihitung dari sumber penguat tiap butir (butir yang sudah membawa banyak penerbit
      // tidak lagi dihitung satu penerbit), bukan hanya `sourceName`.
      const uniquePublishers = new Set(
        cluster.flatMap((c) => mediaSourcesOf(c).map((s) => normalizePublisherKey(s.sourceName)))
      );

      if (uniquePublishers.size >= 2) {
        // Minimal 2 media kredibel berbeda dalam <= 24 jam -> gabung & naik ke TIER_2_TERKONFIRMASI
        pushNewsOutput(mergeNewsCluster(cluster), cluster);
      } else {
        // Media tunggal: cek Fast-Track Media Whitelist Dampak Keras (N17-1) sebelum tetap Tier 3
        for (const single of cluster) {
          if (isEligibleForFastTrackWhitelist(single)) {
            pushNewsOutput(promoteSingleFastTrackNews(single), [single]);
          } else {
            pushNewsOutput(
              {
                ...single,
                authorityCode: "MEDIA",
                officialStatus: null,
                verificationStatus: "PERLU_VERIFIKASI",
                trustTier: "TIER_3_PERLU_VERIFIKASI",
                trustBadgeLabel: TRUST_TIER_LABELS.TIER_3_PERLU_VERIFIKASI,
                corroboratingSources: ensureCorroboratingSources(single, "MEDIA"),
              },
              [single]
            );
          }
        }
      }
    }
  }

  // Deduplikasi lintas media (N20-2): judul berbeda yang melaporkan KEJADIAN yang sama (bahaya sekeluarga,
  // provinsi sama, ≤ 48 jam, berbagi token pembeda seperti nama tempat) menjadi SATU insiden dengan sumber
  // penguat gabungan — bukan puluhan pin. Fusi BMKG × media (N17) sudah selesai di atas dan tidak disentuh.
  for (const group of groupNewsDuplicates(newsOutputs)) {
    output.push(group.length === 1 ? group[0] : mergeDuplicateNewsGroup(group, firstSeenMsById));
  }

  // Urutkan deterministik: Tier 1 -> Tier 2 -> Tier 3, lalu terbaru di atas
  return output.sort((a, b) => {
    const tierA = TIER_SORT_RANK[a.trustTier ?? "TIER_3_PERLU_VERIFIKASI"];
    const tierB = TIER_SORT_RANK[b.trustTier ?? "TIER_3_PERLU_VERIFIKASI"];
    if (tierA !== tierB) return tierA - tierB;
    const timeDiff = parseOccurredMs(b.occurredAt) - parseOccurredMs(a.occurredAt);
    if (timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });
}
