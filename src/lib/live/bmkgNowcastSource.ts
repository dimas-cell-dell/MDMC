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
import type { IncidentRecord } from "@/lib/types/incident";

export const BMKG_NOWCAST_RSS_URL = "https://www.bmkg.go.id/alerts/nowcast/id";

const NOWCAST_TIMEOUT_MS = 6000;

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

function parseTimestampIso(raw: string): string {
  if (!raw) return new Date().toISOString();
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : raw;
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
    const pubDate = extractXmlTag(block, "pubDate") || extractXmlTag(block, "dc:date");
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
      const occurredAt = parseTimestampIso(pubDate);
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
        sourceUrl: link,
        verificationStatus: "TERVERIFIKASI",
        trustTier: "TIER_1_OTORITAS",
        trustBadgeLabel: "Terverifikasi Otoritas",
        corroboratingSources: [
          {
            sourceName: "BMKG Nowcast CAP (Resmi)",
            sourceType: "BMKG",
            sourceUrl: link,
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
    const combined = `${headline} ${areaDesc} ${description}`.trim();
    const geo = resolveBmkgNowcastGeo(headline, areaDesc, description);
    const est = estimatePreliminaryLiveImpact("cuaca_ekstrem", "siaga", geo.radiusKm);
    const occurredAt = parseTimestampIso(sent);
    const digest = createHash("sha256")
      .update(`bmkg_cap|${headline}|${areaDesc}|${sent}`)
      .digest("hex")
      .slice(0, 10);

    results.push({
      id: `live_bmkg_nowcast_${digest}`,
      mode: "live",
      regionScope: geo.region,
      title: headline,
      hazard: "cuaca_ekstrem",
      severity: "siaga",
      officialStatus: `BMKG Nowcast CAP: ${headline}`,
      sourceType: "BMKG",
      authorityCode: "BMKG",
      sourceName: "BMKG Nowcast CAP (Resmi)",
      sourceUrl: BMKG_NOWCAST_RSS_URL,
      verificationStatus: "TERVERIFIKASI",
      trustTier: "TIER_1_OTORITAS",
      trustBadgeLabel: "Terverifikasi Otoritas",
      corroboratingSources: [
        {
          sourceName: "BMKG Nowcast CAP (Resmi)",
          sourceType: "BMKG",
          sourceUrl: BMKG_NOWCAST_RSS_URL,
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
