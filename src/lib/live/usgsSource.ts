import { createHash } from "node:crypto";
import {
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
import type {
  HazardType,
  IncidentRecord,
  IncidentRegionScope,
} from "@/lib/types/incident";

export const USGS_INDONESIA_GEOJSON_URL =
  "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minlatitude=-11&maxlatitude=6&minlongitude=95&maxlongitude=141&minmagnitude=4.5&limit=15&orderby=time";

const USGS_TIMEOUT_MS = 6000;

export interface UsgsFeature {
  id?: string;
  properties?: {
    mag?: number | null;
    place?: string | null;
    time?: number | null;
    url?: string | null;
    tsunami?: number | null;
    title?: string | null;
  };
  geometry?: {
    type?: string;
    coordinates?: number[];
  };
}

export interface UsgsFeatureCollection {
  type?: string;
  features?: UsgsFeature[];
}

export function parseUsgsGeoJson(payload: unknown): IncidentRecord[] {
  if (!payload || typeof payload !== "object") return [];
  const fc = payload as UsgsFeatureCollection;
  if (!Array.isArray(fc.features)) return [];

  const incidents: IncidentRecord[] = [];
  for (const feat of fc.features) {
    const props = feat.properties;
    const coords = feat.geometry?.coordinates;
    if (!props || !Array.isArray(coords) || coords.length < 2) continue;

    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    const depthKm = coords.length >= 3 && Number.isFinite(Number(coords[2]))
      ? Number(Number(coords[2]).toFixed(1))
      : null;
    const mag = Number(props.mag ?? 0);
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || !Number.isFinite(mag) || mag <= 0) {
      continue;
    }

    const coordinates: [number, number] = [lng, lat];
    if (!isCoordinatesInIndonesiaBox(coordinates)) continue;

    const place = String(props.place ?? "Indonesia").trim();
    const isTsunami = Number(props.tsunami ?? 0) === 1;
    const hazard: HazardType = isTsunami ? "tsunami" : "gempa";
    const severity: "waspada" | "siaga" | "awas" =
      isTsunami || mag >= 6.0 ? "awas" : mag >= 5.0 ? "siaga" : "waspada";

    const geo = geocodeIndonesiaText(place, "NASIONAL");
    const isDiy =
      (geo.matched && geo.region === "DIY") || isCoordinatesInDiyBox(coordinates, true);
    const regionScope: IncidentRegionScope = isDiy ? "DIY" : "NASIONAL";

    const radiusKm = mag >= 6.0 ? 22 : mag >= 5.0 ? 12 : 6;
    const est = estimatePreliminaryLiveImpact(hazard, severity, radiusKm);
    const mmi = mag >= 6.0 ? 7 : mag >= 5.0 ? 6 : 4;
    const occurredAt =
      typeof props.time === "number" && Number.isFinite(props.time)
        ? new Date(props.time).toISOString()
        : new Date().toISOString();
    const url =
      typeof props.url === "string" && props.url.trim().length > 0
        ? props.url.trim()
        : USGS_INDONESIA_GEOJSON_URL;

    const digest = createHash("sha256")
      .update(`usgs|${feat.id ?? ""}|${mag}|${place}|${occurredAt}`)
      .digest("hex")
      .slice(0, 10);

    const magStr = mag.toFixed(1);
    const title = `${isTsunami ? "Tsunami Flag · " : ""}Gempa M${magStr} — ${place}`;
    const officialText = `USGS ComCat: M${magStr} (${place})${depthKm !== null ? `, Kedalaman ${depthKm} km` : ""}${isTsunami ? " — Indikasi Tsunami" : ""}`;

    incidents.push({
      id: `live_usgs_${digest}`,
      mode: "live",
      regionScope,
      title,
      hazard,
      severity,
      officialStatus: officialText,
      sourceType: "USGS",
      authorityCode: "USGS",
      sourceName: "USGS Earthquake Hazards (Resmi)",
      sourceUrl: url,
      verificationStatus: "TERVERIFIKASI",
      trustTier: "TIER_1_OTORITAS",
      trustBadgeLabel: "Terverifikasi Otoritas",
      corroboratingSources: [
        {
          sourceName: "USGS Earthquake Hazards (Resmi)",
          sourceType: "USGS",
          sourceUrl: url,
          title,
          publishedAt: occurredAt,
          authority: "USGS",
        },
      ],
      geoPrecision: geo.matched ? geo.geoPrecision : isDiy ? "kabupaten" : "nasional",
      provinceName: geo.matched
        ? geo.provinceName
        : isDiy
          ? "Daerah Istimewa Yogyakarta"
          : "Indonesia (Nasional)",
      occurredAt,
      coordinates,
      polygonGeoJson: makeIncidentCirclePolygon(coordinates, radiusKm),
      kabupatenCodes: geo.matched ? geo.kabupatenCodes : isDiy ? ["3402"] : ["ID"],
      kabupatenNames: geo.matched
        ? geo.kabupatenNames
        : isDiy
          ? ["DIY & Sekitarnya"]
          : [place],
      kalurahanNames: geo.matched ? geo.kalurahanNames : [place],
      kalurahanCount: Math.max(2, geo.kalurahanNames.length),
      areaKm2: est.areaKm2,
      corridorKm: 0,
      affected: est.affected,
      affectedLow: est.affectedLow,
      affectedHigh: est.affectedHigh,
      displaced: est.displaced,
      vulnerable: est.vulnerable,
      mmi,
      summary: `${officialText}. Data seismik global USGS bbox Indonesia; verifikasi silang dengan BMKG TEWS.`,
      estimationLabel:
        "Status Resmi USGS Earthquake Hazards; angka estimasi dampak awal bersifat indikatif.",
    });
  }

  return incidents;
}

export interface UsgsSourceResult {
  status: "live" | "cached" | "offline";
  incidents: IncidentRecord[];
  sourceStatus: LiveSourceStatusEntry;
}

export async function fetchUsgsIncidents(options: {
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  maxItems?: number;
} = {}): Promise<UsgsSourceResult> {
  const maxItems = options.maxItems ?? 12;
  const result = await fetchSourceWithConditionalCache<IncidentRecord[]>({
    sourceKey: "usgs",
    url: USGS_INDONESIA_GEOJSON_URL,
    headers: {
      accept: "application/geo+json, application/json;q=0.9",
      "user-agent": "MDIS-MDMC/0.1 (UsgsQuakeMonitor)",
    },
    timeoutMs: USGS_TIMEOUT_MS,
    fetchFn: options.fetchFn,
    nowMs: options.nowMs,
    parseResponse: async (res) => parseUsgsGeoJson(await res.json()),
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
