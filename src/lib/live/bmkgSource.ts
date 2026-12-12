import { createHash } from "node:crypto";
import {
  getBmkgLiveData,
  type BmkgLivePayload,
  type BmkgQuakeItem,
  type GetBmkgOptions,
} from "@/lib/live/bmkg";
import {
  LIVE_REFRESH_TTL_MS,
  type LiveSourceStatusEntry,
} from "@/lib/live/singleFlight";
import {
  estimatePreliminaryLiveImpact,
  geocodeIndonesiaText,
  isCoordinatesInDiyBox,
  makeIncidentCirclePolygon,
} from "@/lib/live/indonesiaGeocoder";
import type {
  HazardType,
  IncidentRecord,
  IncidentRegionScope,
} from "@/lib/types/incident";

export function buildBmkgShakemapUrl(shakemap?: string | null): string | null {
  if (!shakemap) return null;
  const trimmed = shakemap.trim();
  if (!trimmed || trimmed === "-") return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://data.bmkg.go.id/DataMKG/TEWS/${trimmed.replace(/^\/+/, "")}`;
}

function parseBmkgCoordinates(item: BmkgQuakeItem): [number, number] | null {
  // Format BMKG: "-8.45,110.28" -> [lng, lat]
  if (item.coordinates && item.coordinates.includes(",")) {
    const [latStr, lngStr] = item.coordinates.split(",");
    const lat = Number(latStr?.trim());
    const lng = Number(lngStr?.trim());
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return [lng, lat];
    }
  }

  // Fallback parse Lintang ("8.45 LS") & Bujur ("110.28 BT")
  const latMatch = /([\d.]+)\s*(LS|LU)/i.exec(item.lintang);
  const lngMatch = /([\d.]+)\s*(BT|BB)/i.exec(item.bujur);
  if (latMatch && lngMatch) {
    const latVal = Number(latMatch[1]) * (latMatch[2].toUpperCase() === "LS" ? -1 : 1);
    const lngVal = Number(lngMatch[1]) * (lngMatch[2].toUpperCase() === "BB" ? -1 : 1);
    if (Number.isFinite(latVal) && Number.isFinite(lngVal)) {
      return [lngVal, latVal];
    }
  }

  return null;
}

function bmkgToIncident(item: BmkgQuakeItem): IncidentRecord {
  const magNum = Number.parseFloat(item.magnitude.replace(",", ".")) || 4.0;
  const severity: "waspada" | "siaga" | "awas" =
    magNum >= 6.0 ? "awas" : magNum >= 5.0 ? "siaga" : "waspada";

  const geoText = geocodeIndonesiaText(
    `${item.wilayah} ${item.dirasakan}`,
    "NASIONAL"
  );
  const parsedCoords = parseBmkgCoordinates(item);
  const coordinates: [number, number] = parsedCoords ?? geoText.coordinates;

  const isDiyQuake =
    (geoText.matched && geoText.region === "DIY") ||
    (parsedCoords !== null && isCoordinatesInDiyBox(parsedCoords, true));
  const regionScope: IncidentRegionScope = isDiyQuake ? "DIY" : "NASIONAL";

  const kabupatenCodes = isDiyQuake
    ? geoText.region === "DIY"
      ? geoText.kabupatenCodes
      : ["3402"]
    : geoText.matched && geoText.region === "NASIONAL"
      ? geoText.kabupatenCodes
      : ["ID"];
  const kabupatenNames = isDiyQuake
    ? geoText.region === "DIY"
      ? geoText.kabupatenNames
      : ["DIY & Sekitarnya"]
    : geoText.matched && geoText.region === "NASIONAL"
      ? geoText.kabupatenNames
      : [item.wilayah || "Indonesia (Nasional)"];
  const kalurahanNames = isDiyQuake
    ? geoText.region === "DIY"
      ? geoText.kalurahanNames
      : [item.wilayah || "Wilayah DIY"]
    : geoText.matched && geoText.region === "NASIONAL"
      ? geoText.kalurahanNames
      : [item.wilayah || "Wilayah Nasional"];

  const radiusKm = magNum >= 6.0 ? 22 : magNum >= 5.0 ? 12 : 6;
  const est = estimatePreliminaryLiveImpact("gempa", severity, radiusKm);
  const mmi = magNum >= 6.0 ? 7 : magNum >= 5.0 ? 6 : 4;

  const digest = createHash("sha256")
    .update(`${item.dateTime}|${item.magnitude}|${item.wilayah}|${item.coordinates}`)
    .digest("hex")
    .slice(0, 10);

  const officialText = `BMKG TEWS: Gempa M${item.magnitude}, Kedalaman ${item.kedalaman} — ${item.potensi}`;
  const isTsunamiAlert =
    /potensi\s+tsunami/i.test(item.potensi) &&
    !/tidak\s+berpotensi\s+tsunami/i.test(item.potensi);
  const hazard: HazardType = isTsunamiAlert ? "tsunami" : "gempa";
  const occurredAt = item.dateTime || `${item.tanggal} ${item.jam}`;
  const title = `${isTsunamiAlert ? "Peringatan Tsunami & " : ""}Gempa M${item.magnitude} — ${item.wilayah}`;

  return {
    id: `live_bmkg_${digest}`,
    mode: "live",
    regionScope,
    title,
    hazard,
    severity: isTsunamiAlert ? "awas" : severity,
    officialStatus: officialText,
    sourceType: "BMKG",
    authorityCode: "BMKG",
    sourceName: "BMKG TEWS (Resmi)",
    sourceUrl: "https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json",
    verificationStatus: "TERVERIFIKASI",
    trustTier: "TIER_1_OTORITAS",
    trustBadgeLabel: "Terverifikasi Otoritas",
    corroboratingSources: [
      {
        sourceName: "BMKG TEWS (Resmi)",
        sourceType: "BMKG",
        sourceUrl: "https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json",
        title,
        publishedAt: occurredAt,
        authority: "BMKG",
      },
    ],
    geoPrecision: geoText.matched ? geoText.geoPrecision : isDiyQuake ? "kabupaten" : "nasional",
    provinceName: geoText.matched
      ? geoText.provinceName
      : isDiyQuake
        ? "Daerah Istimewa Yogyakarta"
        : "Indonesia (Nasional)",
    occurredAt,
    coordinates,
    polygonGeoJson: makeIncidentCirclePolygon(coordinates, radiusKm),
    kabupatenCodes,
    kabupatenNames,
    kalurahanNames,
    kalurahanCount: Math.max(2, kalurahanNames.length),
    areaKm2: est.areaKm2,
    corridorKm: 0,
    affected: est.affected,
    affectedLow: est.affectedLow,
    affectedHigh: est.affectedHigh,
    displaced: est.displaced,
    vulnerable: est.vulnerable,
    mmi,
    shakemapUrl: buildBmkgShakemapUrl(item.shakemap),
    feltReport:
      item.dirasakan && item.dirasakan.trim() !== "-"
        ? item.dirasakan.trim()
        : null,
    summary: `Kedalaman ${item.kedalaman}. ${item.potensi}. Dirasakan: ${item.dirasakan}.`,
    estimationLabel:
      "Status Resmi dari BMKG TEWS; angka estimasi dampak awal bersifat indikatif — perlu kaji cepat relawan.",
  };
}

export interface BmkgSourceResult {
  status: BmkgLivePayload["source"];
  isOfflineFallback: boolean;
  fetchedAt: string;
  incidents: IncidentRecord[];
  sourcesStatus?: Record<string, LiveSourceStatusEntry>;
}

export async function fetchBmkgIncidents(
  options: GetBmkgOptions = {}
): Promise<BmkgSourceResult> {
  const bmkg = await getBmkgLiveData({
    ...options,
    ttlMs: options.ttlMs ?? LIVE_REFRESH_TTL_MS,
    useConditionalCache: options.useConditionalCache ?? true,
  });
  const seen = new Set<string>();
  const combinedRaw: BmkgQuakeItem[] = [];

  for (const item of [bmkg.latest, ...bmkg.feltList]) {
    const key = `${item.dateTime}|${item.magnitude}|${item.wilayah}`.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      combinedRaw.push(item);
    }
  }

  return {
    status: bmkg.source,
    isOfflineFallback: bmkg.isOfflineFallback,
    fetchedAt: bmkg.fetchedAt,
    incidents: combinedRaw.slice(0, 12).map((item) => bmkgToIncident(item)),
    sourcesStatus: bmkg.sourcesStatus,
  };
}
