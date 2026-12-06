import { estimatePreliminaryLiveImpact } from "@/lib/live/indonesiaGeocoder";
import { UNVERIFIED_TIER3_ESTIMATION_LABEL } from "@/lib/live/newsScraper";
import type {
  CorroboratingSource,
  IncidentAuthorityCode,
  IncidentRecord,
  TrustTier,
} from "@/lib/types/incident";

const CORROBORATION_WINDOW_MS = 24 * 60 * 60 * 1000;

export const TRUST_TIER_LABELS: Record<TrustTier, string> = {
  TIER_1_OTORITAS: "Terverifikasi Otoritas",
  TIER_2_TERKONFIRMASI: "Terkonfirmasi Multi-Sumber",
  TIER_3_PERLU_VERIFIKASI: "Sinyal Awal · Perlu Verifikasi Relawan",
};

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
    .replace(/\b(resmi|news|yogyakarta|jogja|nasional|indonesia|tews|cap)\b/g, " ")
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

function parseOccurredMs(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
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
    inc.authorityCode === "BMKG" ||
    inc.authorityCode === "USGS"
  );
}

function isTier2Humanitarian(inc: IncidentRecord): boolean {
  return (
    inc.sourceType === "KEMANUSIAAN" ||
    inc.authorityCode === "GDACS" ||
    inc.authorityCode === "RELIEFWEB"
  );
}

function mergeNewsCluster(cluster: IncidentRecord[]): IncidentRecord {
  // Pilih berita terbaru & paling parah sebagai representasi utama
  const sorted = [...cluster].sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    return parseOccurredMs(b.occurredAt) - parseOccurredMs(a.occurredAt);
  });
  const primary = sorted[0];

  // Kumpulkan sumber unik per media (publisher)
  const byPublisher = new Map<string, CorroboratingSource>();
  for (const item of sorted) {
    const pubKey = normalizePublisherKey(item.sourceName);
    if (!byPublisher.has(pubKey)) {
      byPublisher.set(pubKey, toCorroboratingEntry(item, "MEDIA"));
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
    severity: maxSeverity,
    officialStatus: null, // Media tidak pernah menjadi status resmi pemerintah
    authorityCode: "MEDIA",
    sourceName: isMultiSourceConfirmed
      ? `${sourceNamesLabel} (${distinctMediaCount} sumber)`
      : primary.sourceName,
    verificationStatus: isMultiSourceConfirmed ? "TERVERIFIKASI" : "PERLU_VERIFIKASI",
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
 * Mesin Penilaian Kepercayaan 3 Lapis (*Trust Tier Engine*):
 * - TIER_1_OTORITAS: BMKG (autogempa/dirasakan/nowcast) & USGS (officialStatus terisi)
 * - TIER_2_TERKONFIRMASI: GDACS / ReliefWeb, ATAU >= 2 berita dari media kredibel berbeda
 *   untuk jenis bencana & wilayah kabupaten/provinsi sama dalam <= 24 jam (digabung menjadi 1 insiden)
 * - TIER_3_PERLU_VERIFIKASI: 1 media tunggal, laporan relawan belum diverifikasi, atau sinyal OSINT
 */
export function classifyTrustTier(
  items: readonly IncidentRecord[]
): IncidentRecord[] {
  const output: IncidentRecord[] = [];
  const newsItems: IncidentRecord[] = [];

  for (const item of items) {
    if (isTier1Authority(item)) {
      const authority: IncidentAuthorityCode =
        item.sourceType === "USGS" || item.authorityCode === "USGS" ? "USGS" : "BMKG";
      const officialStatus =
        item.officialStatus && item.officialStatus.trim().length > 0
          ? item.officialStatus
          : `${authority}: ${item.title}`;
      output.push({
        ...item,
        authorityCode: authority,
        officialStatus,
        verificationStatus: "TERVERIFIKASI",
        trustTier: "TIER_1_OTORITAS",
        trustBadgeLabel: TRUST_TIER_LABELS.TIER_1_OTORITAS,
        corroboratingSources: ensureCorroboratingSources(item, authority),
      });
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

  // Klasterisasi & Corroboration berita media berdasarkan (hazard, locationBucket, <= 24 jam)
  const buckets = new Map<string, IncidentRecord[]>();
  for (const news of newsItems) {
    const locKey = normalizeLocationBucket(news);
    const key = `${news.hazard}|${locKey}`;
    const list = buckets.get(key) ?? [];
    list.push(news);
    buckets.set(key, list);
  }

  for (const bucketItems of buckets.values()) {
    // Urutkan kronologis naik agar klaster 24 jam bersifat deterministik
    const chronological = [...bucketItems].sort(
      (a, b) => parseOccurredMs(a.occurredAt) - parseOccurredMs(b.occurredAt)
    );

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

    for (const cluster of clusters) {
      const uniquePublishers = new Set(
        cluster.map((c) => normalizePublisherKey(c.sourceName))
      );

      if (uniquePublishers.size >= 2) {
        // Minimal 2 media kredibel berbeda dalam <= 24 jam -> gabung & naik ke TIER_2_TERKONFIRMASI
        output.push(mergeNewsCluster(cluster));
      } else {
        // Media tunggal (meski ada >1 artikel dari media yang sama) -> tetap TIER_3_PERLU_VERIFIKASI
        for (const single of cluster) {
          output.push({
            ...single,
            authorityCode: "MEDIA",
            officialStatus: null,
            verificationStatus: "PERLU_VERIFIKASI",
            trustTier: "TIER_3_PERLU_VERIFIKASI",
            trustBadgeLabel: TRUST_TIER_LABELS.TIER_3_PERLU_VERIFIKASI,
            corroboratingSources: ensureCorroboratingSources(single, "MEDIA"),
          });
        }
      }
    }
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
