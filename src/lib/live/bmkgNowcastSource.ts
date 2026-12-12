import { createHash } from "node:crypto";
import {
  classifyHazardFromText,
  estimatePreliminaryLiveImpact,
  geocodeIndonesiaText,
  makeIncidentCirclePolygon,
} from "@/lib/live/indonesiaGeocoder";
import {
  fetchSourceWithConditionalCache,
  type LiveSourceStatusEntry,
} from "@/lib/live/singleFlight";
import type { BmkgCapMeta, IncidentRecord } from "@/lib/types/incident";

export const BMKG_NOWCAST_RSS_URL = "https://www.bmkg.go.id/alerts/nowcast/id";

const NOWCAST_TIMEOUT_MS = 6000;

const WIB_PARTS_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function extractWibParts(date: Date): {
  day: string;
  month: string;
  year: string;
  hour: string;
  minute: string;
  second: string;
} {
  const parts = WIB_PARTS_FORMATTER.formatToParts(date);
  const byType: Record<string, string> = {};
  for (const part of parts) {
    byType[part.type] = part.value;
  }
  const rawHour = byType.hour ?? "00";
  const hour = rawHour === "24" ? "00" : rawHour.padStart(2, "0");
  return {
    day: (byType.day ?? "01").padStart(2, "0"),
    month: (byType.month ?? "01").padStart(2, "0"),
    year: byType.year ?? "2026",
    hour,
    minute: (byType.minute ?? "00").padStart(2, "0"),
    second: (byType.second ?? "00").padStart(2, "0"),
  };
}

/**
 * Mengonversi timestamp ISO/RFC-2822 dengan offset zona waktu (`+07:00`, `+08:00`, `+09:00`, `Z`, `GMT`)
 * secara eksplisit ke zona waktu WIB (`Asia/Jakarta`) berformat `DD/MM/YYYY HH:mm WIB`.
 * Contoh: `2026-12-08T00:43:00+08:00` -> `07/12/2026 23:43 WIB`.
 */
export function formatWibTimestamp(isoString: string): string {
  if (!isoString || !isoString.trim()) return "";
  const trimmed = isoString.trim();
  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) {
    return trimmed;
  }
  const p = extractWibParts(new Date(parsedMs));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute} WIB`;
}

/**
 * Mengonversi timestamp masukan ke string ISO 8601 eksplisit ber-offset WIB (`+07:00`)
 * atau mempertahankan offset asli bila valid agar tidak pernah terpotong ke UTC.
 */
export function parseCapTimestampToWibIso(raw: string): string {
  if (!raw || !raw.trim()) {
    const p = extractWibParts(new Date());
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+07:00`;
  }
  const trimmed = raw.trim();
  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) {
    return trimmed;
  }
  const p = extractWibParts(new Date(parsedMs));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+07:00`;
}

function decodeXmlText(raw: string): string {
  return raw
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

function extractXmlTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = re.exec(block);
  return match?.[1] ? decodeXmlText(match[1]) : "";
}

function buildCapMeta(params: {
  rawCapUrl: string;
  webUrl?: string;
  sentRaw?: string;
  effectiveRaw?: string;
  expiresRaw?: string;
  urgency?: string;
  capSeverity?: string;
  certainty?: string;
  areaDesc?: string;
}): BmkgCapMeta {
  const sentIso = params.sentRaw ? parseCapTimestampToWibIso(params.sentRaw) : undefined;
  const effectiveIso = params.effectiveRaw
    ? parseCapTimestampToWibIso(params.effectiveRaw)
    : undefined;
  const expiresIso = params.expiresRaw
    ? parseCapTimestampToWibIso(params.expiresRaw)
    : undefined;

  return {
    isNowcast: true,
    webUrl: params.webUrl || undefined,
    rawCapUrl: params.rawCapUrl || BMKG_NOWCAST_RSS_URL,
    sentIso,
    sentWib: sentIso ? formatWibTimestamp(sentIso) : undefined,
    effectiveIso,
    effectiveWib: effectiveIso ? formatWibTimestamp(effectiveIso) : undefined,
    expiresIso,
    expiresWib: expiresIso ? formatWibTimestamp(expiresIso) : undefined,
    urgency: params.urgency || undefined,
    capSeverity: params.capSeverity || undefined,
    certainty: params.certainty || undefined,
    areaDesc: params.areaDesc || undefined,
  };
}

/**
 * Prioritaskan provinsi pada judul resmi BMKG Nowcast (mis. "Hujan Lebat disertai
 * Petir di Sumatera Selatan") sebelum memeriksa daftar kecamatan di description/areaDesc,
 * agar homonim nama kecamatan lintas provinsi (seperti MERAPI TIMUR di Lahat Sumsel,
 * BARON di Nganjuk, TURI di Lamongan, PURWOSARI di Pasuruan) tidak membajak provinsi
 * lain menjadi DIY.
 */
function resolveBmkgNowcastGeo(title: string, areaDesc: string, description: string) {
  const titleGeo = geocodeIndonesiaText(title, "NASIONAL");
  const combined = `${title} ${areaDesc} ${description}`.trim();
  if (titleGeo.matched && titleGeo.region === "NASIONAL") {
    return titleGeo;
  }
  const combinedGeo = geocodeIndonesiaText(combined, "NASIONAL");
  if (titleGeo.matched && titleGeo.region === "DIY" && combinedGeo.region !== "DIY") {
    return titleGeo;
  }
  return combinedGeo;
}

export function parseBmkgNowcastXml(xml: string): IncidentRecord[] {
  const results: IncidentRecord[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null = itemRegex.exec(xml);

  while (match !== null) {
    const block = match[1] ?? "";
    const title = extractXmlTag(block, "title");
    const link = extractXmlTag(block, "link") || BMKG_NOWCAST_RSS_URL;
    const webUrl = extractXmlTag(block, "web");
    const pubDate =
      extractXmlTag(block, "sent") ||
      extractXmlTag(block, "pubDate") ||
      extractXmlTag(block, "dc:date");
    const effectiveRaw = extractXmlTag(block, "effective");
    const expiresRaw = extractXmlTag(block, "expires");
    const urgency = extractXmlTag(block, "urgency");
    const capSeverity = extractXmlTag(block, "severity");
    const certainty = extractXmlTag(block, "certainty");
    const description = extractXmlTag(block, "description");
    const areaDesc = extractXmlTag(block, "areaDesc");

    if (title) {
      const combined = `${title} ${areaDesc} ${description}`.trim();
      const geo = resolveBmkgNowcastGeo(title, areaDesc, description);
      const rawHazard = classifyHazardFromText(combined);
      const hazard =
        rawHazard === "banjir" ||
        rawHazard === "banjir_bandang" ||
        rawHazard === "gelombang_ekstrem" ||
        rawHazard === "longsor"
          ? rawHazard
          : "cuaca_ekstrem";

      const severity: "waspada" | "siaga" | "awas" =
        /\b(ekstrem|sangat lebat|awas|siklon|badai|darurat)\b/i.test(combined)
          ? "awas"
          : /\b(lebat|angin kencang|petir|puting beliung|siaga)\b/i.test(combined)
            ? "siaga"
            : "waspada";

      const est = estimatePreliminaryLiveImpact(hazard, severity, geo.radiusKm);
      const occurredAt = parseCapTimestampToWibIso(pubDate);
      const primaryUrl = webUrl || link;
      const capMeta = buildCapMeta({
        rawCapUrl: link,
        webUrl: webUrl || undefined,
        sentRaw: pubDate || occurredAt,
        effectiveRaw: effectiveRaw || undefined,
        expiresRaw: expiresRaw || undefined,
        urgency: urgency || undefined,
        capSeverity: capSeverity || undefined,
        certainty: certainty || undefined,
        areaDesc: areaDesc || undefined,
      });

      const digest = createHash("sha256")
        .update(`bmkg_nowcast|${title}|${link}`)
        .digest("hex")
        .slice(0, 10);

      results.push({
        id: `live_bmkg_nowcast_${digest}`,
        mode: "live",
        regionScope: geo.region,
        title,
        hazard,
        severity,
        officialStatus: `BMKG Nowcast CAP: ${title}`,
        sourceType: "BMKG",
        authorityCode: "BMKG",
        sourceName: "BMKG Nowcast CAP (Resmi)",
        sourceUrl: primaryUrl,
        verificationStatus: "TERVERIFIKASI",
        confirmationState: "UNCONFIRMED_EARLY_WARNING",
        capMeta,
        trustTier: "TIER_1_OTORITAS",
        trustBadgeLabel: "Terverifikasi Otoritas",
        corroboratingSources: [
          {
            sourceName: "BMKG Nowcast CAP (Resmi)",
            sourceType: "BMKG",
            sourceUrl: primaryUrl,
            title,
            publishedAt: occurredAt,
            authority: "BMKG",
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
        areaKm2: est.areaKm2,
        corridorKm: geo.corridorKm,
        affected: est.affected,
        affectedLow: est.affectedLow,
        affectedHigh: est.affectedHigh,
        displaced: est.displaced,
        vulnerable: est.vulnerable,
        summary:
          description ||
          `Peringatan dini cuaca resmi BMKG CAP untuk wilayah ${geo.label}.`,
        estimationLabel:
          "Status Resmi Peringatan Dini Cuaca BMKG (CAP); angka estimasi dampak awal bersifat indikatif.",
      });
    }

    match = itemRegex.exec(xml);
  }

  // Dukungan dokumen CAP <alert><info> langsung bila feed bukan RSS wrapper
  if (results.length === 0 && /<alert\b/i.test(xml)) {
    const headline =
      extractXmlTag(xml, "headline") || extractXmlTag(xml, "event") || "Peringatan Dini Cuaca BMKG";
    const description = extractXmlTag(xml, "description");
    const areaDesc = extractXmlTag(xml, "areaDesc");
    const sent = extractXmlTag(xml, "sent");
    const effectiveRaw = extractXmlTag(xml, "effective");
    const expiresRaw = extractXmlTag(xml, "expires");
    const urgency = extractXmlTag(xml, "urgency");
    const capSeverity = extractXmlTag(xml, "severity");
    const certainty = extractXmlTag(xml, "certainty");
    const webUrl = extractXmlTag(xml, "web");
    const combined = `${headline} ${areaDesc} ${description}`.trim();
    const geo = resolveBmkgNowcastGeo(headline, areaDesc, description);
    const rawHazard = classifyHazardFromText(combined);
    const hazard =
      rawHazard === "banjir" ||
      rawHazard === "banjir_bandang" ||
      rawHazard === "gelombang_ekstrem" ||
      rawHazard === "longsor"
        ? rawHazard
        : "cuaca_ekstrem";
    const severity: "waspada" | "siaga" | "awas" =
      /\b(ekstrem|sangat lebat|awas|siklon|badai|darurat|extreme|severe)\b/i.test(
        `${combined} ${capSeverity}`
      )
        ? "awas"
        : /\b(lebat|angin kencang|petir|puting beliung|siaga|moderate)\b/i.test(
              `${combined} ${capSeverity}`
            )
          ? "siaga"
          : "waspada";

    const est = estimatePreliminaryLiveImpact(hazard, severity, geo.radiusKm);
    const occurredAt = parseCapTimestampToWibIso(sent || effectiveRaw);
    const primaryUrl = webUrl || BMKG_NOWCAST_RSS_URL;
    const capMeta = buildCapMeta({
      rawCapUrl: BMKG_NOWCAST_RSS_URL,
      webUrl: webUrl || undefined,
      sentRaw: sent || effectiveRaw || occurredAt,
      effectiveRaw: effectiveRaw || undefined,
      expiresRaw: expiresRaw || undefined,
      urgency: urgency || undefined,
      capSeverity: capSeverity || undefined,
      certainty: certainty || undefined,
      areaDesc: areaDesc || undefined,
    });

    const digest = createHash("sha256")
      .update(`bmkg_cap|${headline}|${areaDesc}|${sent}`)
      .digest("hex")
      .slice(0, 10);

    results.push({
      id: `live_bmkg_nowcast_${digest}`,
      mode: "live",
      regionScope: geo.region,
      title: headline,
      hazard,
      severity,
      officialStatus: `BMKG Nowcast CAP: ${headline}`,
      sourceType: "BMKG",
      authorityCode: "BMKG",
      sourceName: "BMKG Nowcast CAP (Resmi)",
      sourceUrl: primaryUrl,
      verificationStatus: "TERVERIFIKASI",
      confirmationState: "UNCONFIRMED_EARLY_WARNING",
      capMeta,
      trustTier: "TIER_1_OTORITAS",
      trustBadgeLabel: "Terverifikasi Otoritas",
      corroboratingSources: [
        {
          sourceName: "BMKG Nowcast CAP (Resmi)",
          sourceType: "BMKG",
          sourceUrl: primaryUrl,
          title: headline,
          publishedAt: occurredAt,
          authority: "BMKG",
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
      areaKm2: est.areaKm2,
      corridorKm: geo.corridorKm,
      affected: est.affected,
      affectedLow: est.affectedLow,
      affectedHigh: est.affectedHigh,
      displaced: est.displaced,
      vulnerable: est.vulnerable,
      summary: description || `Peringatan dini cuaca BMKG CAP untuk ${geo.label}.`,
      estimationLabel:
        "Status Resmi Peringatan Dini Cuaca BMKG (CAP); angka estimasi dampak awal bersifat indikatif.",
    });
  }

  return results;
}

export interface BmkgNowcastSourceResult {
  status: "live" | "cached" | "offline";
  incidents: IncidentRecord[];
  sourceStatus: LiveSourceStatusEntry;
}

export async function fetchBmkgNowcastIncidents(options: {
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  maxItems?: number;
} = {}): Promise<BmkgNowcastSourceResult> {
  const maxItems = options.maxItems ?? 12;
  const result = await fetchSourceWithConditionalCache<IncidentRecord[]>({
    sourceKey: "bmkg_nowcast",
    url: BMKG_NOWCAST_RSS_URL,
    headers: {
      accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      "user-agent": "MDIS-MDMC/0.1 (BmkgNowcastMonitor)",
    },
    timeoutMs: NOWCAST_TIMEOUT_MS,
    fetchFn: options.fetchFn,
    nowMs: options.nowMs,
    parseResponse: async (res) => parseBmkgNowcastXml(await res.text()),
  });

  if (!result.ok) {
    return {
      status: "offline",
      incidents: (result.value ?? []).slice(0, maxItems),
      sourceStatus: result.health,
    };
  }

  return {
    status: result.notModified ? "cached" : "live",
    incidents: (result.value ?? []).slice(0, maxItems),
    sourceStatus: result.health,
  };
}
