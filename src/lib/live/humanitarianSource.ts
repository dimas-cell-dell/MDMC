import { createHash } from "node:crypto";
import {
  classifyHazardFromText,
  estimatePreliminaryLiveImpact,
  geocodeIndonesiaText,
  isCoordinatesInDiyBox,
  isCoordinatesInIndonesiaBox,
  makeIncidentCirclePolygon,
} from "@/lib/live/indonesiaGeocoder";
import {
  fetchSourceWithConditionalCache,
  type LiveSourceStatusEntry,
} from "@/lib/live/singleFlight";
import type { IncidentRecord, IncidentRegionScope } from "@/lib/types/incident";

export const GDACS_RSS_URL = "https://www.gdacs.org/xml/rss.xml";
export const RELIEFWEB_INDONESIA_API_URL =
  "https://api.reliefweb.int/v1/disasters?appname=mdis-mdmc&filter[field]=country.iso3&filter[value]=IDN&limit=10&sort[]=date:desc";

const HUMANITARIAN_TIMEOUT_MS = 6000;

function decodeXml(raw: string): string {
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

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = re.exec(block);
  return m?.[1] ? decodeXml(m[1]) : "";
}

function parseGeoRssCoordinates(block: string): [number, number] | null {
  const point = extractTag(block, "georss:point");
  if (point) {
    const parts = point.split(/[\s,]+/).map(Number);
    if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      // georss:point = "lat lng" -> GeoJSON [lng, lat]
      return [parts[1], parts[0]];
    }
  }
  const latStr = extractTag(block, "geo:lat");
  const lngStr = extractTag(block, "geo:long");
  if (latStr && lngStr) {
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return [lng, lat];
    }
  }
  return null;
}

function parseDateIso(raw: string): string {
  if (!raw) return new Date().toISOString();
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : raw;
}

export function parseGdacsRssXml(xml: string): IncidentRecord[] {
  const results: IncidentRecord[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null = itemRegex.exec(xml);

  while (match !== null) {
    const block = match[1] ?? "";
    const title = extractTag(block, "title");
    const link = extractTag(block, "link") || GDACS_RSS_URL;
    const pubDate = extractTag(block, "pubDate");
    const description = extractTag(block, "description");
    const country = extractTag(block, "gdacs:country");
    const alertLevel = extractTag(block, "gdacs:alertlevel");

    if (title) {
      const combined = `${title} ${country} ${description}`;
      const geoCoords = parseGeoRssCoordinates(block);
      const geo = geocodeIndonesiaText(combined, "NASIONAL");

      const countryLower = `${country} ${title}`.toLowerCase();
      const mentionsIndonesiaExplicit = /\bindonesia\b/i.test(combined);
      const isForeignOnlyCountry =
        !mentionsIndonesiaExplicit &&
        /\b(papua\s+new\s+guinea|malaysia|philippines|vietnam|thailand|singapore|brunei|timor[\s-]leste|australia|myanmar|cambodia|laos|japan|china|india)\b/i.test(
          countryLower
        );

      const mentionsIndonesiaRegion =
        /\b(indonesia|sumatra|sumatera|java|jawa|kalimantan|sulawesi|maluku|bali|lombok|flores|yogyakarta)\b/i.test(
          combined
        ) || /\bpapua(?!\s+new\s+guinea)\b/i.test(combined);
      const coordsInIndonesia =
        geoCoords !== null && isCoordinatesInIndonesiaBox(geoCoords);

      // Filter ketat: hanya ambil alert GDACS wilayah Indonesia (tolak negara tetangga seperti PNG/Malaysia)
      if (
        !isForeignOnlyCountry &&
        (mentionsIndonesiaRegion || coordsInIndonesia || geo.matched)
      ) {
        const coordinates: [number, number] =
          geoCoords && coordsInIndonesia ? geoCoords : geo.coordinates;
        const isDiy =
          (geo.matched && geo.region === "DIY") || isCoordinatesInDiyBox(coordinates, true);
        const regionScope: IncidentRegionScope = isDiy ? "DIY" : "NASIONAL";
        const hazard = classifyHazardFromText(combined);

        const sevText = `${alertLevel} ${title}`.toLowerCase();
        const severity: "waspada" | "siaga" | "awas" =
          sevText.includes("red") || sevText.includes("merah")
            ? "awas"
            : sevText.includes("orange") || sevText.includes("oranye")
              ? "siaga"
              : "waspada";

        const est = estimatePreliminaryLiveImpact(hazard, severity, geo.radiusKm);
        const occurredAt = parseDateIso(pubDate);
        const digest = createHash("sha256")
          .update(`gdacs|${title}|${link}`)
          .digest("hex")
          .slice(0, 10);

        results.push({
          id: `live_gdacs_${digest}`,
          mode: "live",
          regionScope,
          title,
          hazard,
          severity,
          officialStatus: null,
          sourceType: "KEMANUSIAAN",
          authorityCode: "GDACS",
          sourceName: "GDACS (UN/EC)",
          sourceUrl: link,
          verificationStatus: "TERVERIFIKASI",
          trustTier: "TIER_2_TERKONFIRMASI",
          trustBadgeLabel: "Terkonfirmasi Multi-Sumber",
          corroboratingSources: [
            {
              sourceName: "GDACS (UN/EC)",
              sourceType: "KEMANUSIAAN",
              sourceUrl: link,
              title,
              publishedAt: occurredAt,
              authority: "GDACS",
            },
          ],
          geoPrecision: geo.geoPrecision,
          provinceName: geo.provinceName,
          occurredAt,
          coordinates,
          polygonGeoJson: makeIncidentCirclePolygon(coordinates, geo.radiusKm),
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
            description || `Peringatan bencana global GDACS untuk wilayah ${geo.label}.`,
          estimationLabel:
            "TERKONFIRMASI JARINGAN KEMANUSIAAN (GDACS) — PERLU KAJI CEPAT RELAWAN",
        });
      }
    }

    match = itemRegex.exec(xml);
  }

  return results;
}

interface ReliefWebApiResponse {
  data?: Array<{
    id?: string | number;
    fields?: {
      name?: string;
      url?: string;
      description?: string;
      status?: string;
      date?: { created?: string; event?: string };
      type?: Array<{ name?: string }>;
    };
  }>;
}

export function parseReliefWebPayload(payload: unknown): IncidentRecord[] {
  if (!payload || typeof payload !== "object") return [];
  const rw = payload as ReliefWebApiResponse;
  if (!Array.isArray(rw.data)) return [];

  const results: IncidentRecord[] = [];
  for (const row of rw.data) {
    const fields = row.fields;
    const title = String(fields?.name ?? "").trim();
    if (!title) continue;

    const typeNames = (fields?.type ?? [])
      .map((t) => String(t?.name ?? ""))
      .join(" ");
    const description = String(fields?.description ?? "").trim();
    const combined = `${title} ${typeNames} ${description}`;
    const geo = geocodeIndonesiaText(combined, "NASIONAL");
    const hazard = classifyHazardFromText(combined);
    const severity: "waspada" | "siaga" | "awas" =
      /\b(emergency|severe|red|tsunami|eruption|earthquake)\b/i.test(combined)
        ? "awas"
        : "siaga";

    const est = estimatePreliminaryLiveImpact(hazard, severity, geo.radiusKm);
    const occurredAt = parseDateIso(
      fields?.date?.event || fields?.date?.created || ""
    );
    const url =
      typeof fields?.url === "string" && fields.url.trim().length > 0
        ? fields.url.trim()
        : "https://reliefweb.int/disasters?country=120";

    const digest = createHash("sha256")
      .update(`reliefweb|${row.id ?? ""}|${title}`)
      .digest("hex")
      .slice(0, 10);

    results.push({
      id: `live_rw_${digest}`,
      mode: "live",
      regionScope: geo.region,
      title,
      hazard,
      severity,
      officialStatus: null,
      sourceType: "KEMANUSIAAN",
      authorityCode: "RELIEFWEB",
      sourceName: "ReliefWeb (UN OCHA)",
      sourceUrl: url,
      verificationStatus: "TERVERIFIKASI",
      trustTier: "TIER_2_TERKONFIRMASI",
      trustBadgeLabel: "Terkonfirmasi Multi-Sumber",
      corroboratingSources: [
        {
          sourceName: "ReliefWeb (UN OCHA)",
          sourceType: "KEMANUSIAAN",
          sourceUrl: url,
          title,
          publishedAt: occurredAt,
          authority: "RELIEFWEB",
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
        description || `Laporan bencana internasional ReliefWeb (OCHA) untuk ${geo.label}.`,
      estimationLabel:
        "TERKONFIRMASI JARINGAN KEMANUSIAAN (RELIEFWEB/OCHA) — PERLU KAJI CEPAT RELAWAN",
    });
  }

  return results;
}

export interface HumanitarianSourceResult {
  status: "live" | "cached" | "offline";
  incidents: IncidentRecord[];
  sourcesStatus: Record<string, LiveSourceStatusEntry>;
}

export async function fetchHumanitarianIncidents(options: {
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  maxItems?: number;
} = {}): Promise<HumanitarianSourceResult> {
  const maxItems = options.maxItems ?? 12;

  const [gdacsRes, rwRes] = await Promise.all([
    fetchSourceWithConditionalCache<IncidentRecord[]>({
      sourceKey: "gdacs",
      url: GDACS_RSS_URL,
      headers: {
        accept: "application/rss+xml, application/xml, text/xml;q=0.9",
        "user-agent": "MDIS-MDMC/0.1 (HumanitarianFeedMonitor)",
      },
      timeoutMs: HUMANITARIAN_TIMEOUT_MS,
      fetchFn: options.fetchFn,
      nowMs: options.nowMs,
      parseResponse: async (res) => parseGdacsRssXml(await res.text()),
    }),
    fetchSourceWithConditionalCache<IncidentRecord[]>({
      sourceKey: "reliefweb",
      url: RELIEFWEB_INDONESIA_API_URL,
      headers: {
        accept: "application/json",
        "user-agent": "MDIS-MDMC/0.1 (HumanitarianFeedMonitor)",
      },
      timeoutMs: HUMANITARIAN_TIMEOUT_MS,
      fetchFn: options.fetchFn,
      nowMs: options.nowMs,
      parseResponse: async (res) => parseReliefWebPayload(await res.json()),
    }),
  ]);

  const sourcesStatus: Record<string, LiveSourceStatusEntry> = {
    gdacs: gdacsRes.health,
    reliefweb: rwRes.health,
  };

  const combined: IncidentRecord[] = [
    ...(gdacsRes.value ?? []),
    ...(rwRes.value ?? []),
  ];

  const anyOk = gdacsRes.ok || rwRes.ok;
  if (!anyOk) {
    return {
      status: "offline",
      incidents: combined.slice(0, maxItems),
      sourcesStatus,
    };
  }

  const allNotModified =
    (!gdacsRes.ok || gdacsRes.notModified) &&
    (!rwRes.ok || rwRes.notModified);

  return {
    status: allNotModified ? "cached" : "live",
    incidents: combined.slice(0, maxItems),
    sourcesStatus,
  };
}
