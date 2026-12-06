import * as turf from "@turf/turf";
import type { Feature, LineString, MultiPolygon, Polygon } from "geojson";
import { loadDiyRiversGeoJson } from "@/lib/region/diy";
import { createStream } from "@/lib/world/prng";

export const LAHAR_MODEL_ID = "mdis-lahar-0.1" as const;

export const LAHAR_MODEL_DISCLAIMER =
  "Model bahaya lahar dingin konseptual SIMULASI (mdis-lahar-0.1, probability_validated=false) berbasis buffer sungai Turf.js 150 m hulu -> 300 m hilir — bukan prakiraan atau peta bahaya resmi PVMBG/BMKG/BNPB.";

export interface LaharModelParams {
  seed: number;
  rainfallMmPerHour: number;
  rivers: readonly string[];
  bufferUpstreamMeters: number;
  bufferDownstreamMeters: number;
}

export interface LaharRiverSegmentStats {
  riverName: string;
  startKm: number;
  endKm: number;
  activeReachKm: number;
  areaKm2: number;
}

export interface LaharModelResult {
  modelName: typeof LAHAR_MODEL_ID;
  hazardType: "lahar_dingin";
  conceptualModel: true;
  probability_validated: false;
  probabilityValidated: false;
  dataStatus: "SIMULASI";
  officialStatus: null;
  modelDisclaimer: string;
  seed: number;
  rainfallMmPerHour: number;
  rivers: string[];
  bufferUpstreamMeters: number;
  bufferDownstreamMeters: number;
  activeReachKm: number;
  hazardAreaKm2: number;
  riverStats: LaharRiverSegmentStats[];
  polygon: Feature<Polygon | MultiPolygon>;
  riverPolygons: Record<string, Feature<Polygon | MultiPolygon>>;
}

interface RiverReachConfig {
  startKm: number;
  baseEndKm: number;
}

const DEFAULT_LAHAR_REACHES: Record<string, RiverReachConfig> = {
  "Kali Gendol": { startKm: 2.2, baseEndKm: 10.0 },
  "Kali Boyong": { startKm: 2.0, baseEndKm: 4.8 },
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildTaperedRiverBuffer(
  riverFeature: Feature<LineString>,
  startKm: number,
  endKm: number,
  upstreamMeters: number,
  downstreamMeters: number
): Feature<Polygon | MultiPolygon> {
  const totalLen = turf.length(riverFeature, { units: "kilometers" });
  const clampedStart = Math.max(0, Math.min(startKm, Math.max(0, totalLen - 0.5)));
  const clampedEnd = Math.max(clampedStart + 0.4, Math.min(endKm, totalLen));
  const span = clampedEnd - clampedStart;

  const rUpKm = upstreamMeters / 1000;
  const rMidKm = (upstreamMeters + downstreamMeters) / 2000;
  const rDownKm = downstreamMeters / 1000;

  const segUp = turf.lineSliceAlong(
    riverFeature,
    clampedStart,
    clampedStart + span * 0.65,
    { units: "kilometers" }
  );
  const segMid = turf.lineSliceAlong(
    riverFeature,
    clampedStart + span * 0.6,
    clampedStart + span * 0.85,
    { units: "kilometers" }
  );
  const segDown = turf.lineSliceAlong(
    riverFeature,
    clampedStart + span * 0.8,
    clampedEnd,
    { units: "kilometers" }
  );

  const bUp = turf.buffer(segUp, rUpKm, { units: "kilometers" });
  const bMid = turf.buffer(segMid, rMidKm, { units: "kilometers" });
  const bDown = turf.buffer(segDown, rDownKm, { units: "kilometers" });

  const parts = [bUp, bMid, bDown].filter(
    (p): p is Feature<Polygon | MultiPolygon> => p !== undefined
  );

  if (parts.length === 0) {
    throw new Error("Gagal membuat buffer poligon bahaya lahar dingin.");
  }
  if (parts.length === 1) {
    return parts[0]!;
  }

  const merged = turf.union(turf.featureCollection(parts));
  return merged ?? parts[0]!;
}

export function computeLaharZone(
  overrides: Partial<LaharModelParams> = {}
): LaharModelResult {
  const seed = Math.trunc(overrides.seed ?? 2026);
  const rainfallMmPerHour = overrides.rainfallMmPerHour ?? 44;
  const targetRivers = overrides.rivers ?? ["Kali Gendol", "Kali Boyong"];
  const bufferUpstreamMeters = overrides.bufferUpstreamMeters ?? 150;
  const bufferDownstreamMeters = overrides.bufferDownstreamMeters ?? 300;

  const rng = createStream(seed, "engine:lahar:mdis-lahar-0.1");
  const riversGeo = loadDiyRiversGeoJson();

  // Skala jangkauan halus terhadap curah hujan puncak (referensi 44 mm/jam)
  const rainFactor = Math.max(0.85, Math.min(1.12, rainfallMmPerHour / 44));

  const riverPolygons: Record<string, Feature<Polygon | MultiPolygon>> = {};
  const riverStats: LaharRiverSegmentStats[] = [];
  const polygonsToMerge: Array<Feature<Polygon | MultiPolygon>> = [];
  const usedRivers: string[] = [];

  for (const riverName of targetRivers) {
    const feature = riversGeo.features.find(
      (f) => String(f.properties?.name ?? "") === riverName
    );
    if (!feature) {
      continue;
    }

    const cfg = DEFAULT_LAHAR_REACHES[riverName] ?? { startKm: 1.5, baseEndKm: 6.5 };
    const jitterKm = rng.float(-0.18, 0.18);
    const baseSpan = cfg.baseEndKm - cfg.startKm;
    const endKm = cfg.startKm + baseSpan * rainFactor + jitterKm;

    const poly = buildTaperedRiverBuffer(
      feature,
      cfg.startKm,
      endKm,
      bufferUpstreamMeters,
      bufferDownstreamMeters
    );

    const areaKm2 = round2(turf.area(poly) / 1_000_000);
    const activeReachKm = round2(Math.max(0.4, endKm - cfg.startKm));

    riverPolygons[riverName] = poly;
    polygonsToMerge.push(poly);
    usedRivers.push(riverName);
    riverStats.push({
      riverName,
      startKm: round2(cfg.startKm),
      endKm: round2(endKm),
      activeReachKm,
      areaKm2,
    });
  }

  if (polygonsToMerge.length === 0) {
    throw new Error("Sungai koridor lahar Merapi tidak ditemukan pada paket wilayah DIY.");
  }

  const unioned =
    polygonsToMerge.length === 1
      ? polygonsToMerge[0]!
      : (turf.union(turf.featureCollection(polygonsToMerge)) ?? polygonsToMerge[0]!);

  const hazardAreaKm2 = round2(turf.area(unioned) / 1_000_000);
  const totalReachKm = round2(
    riverStats.reduce((sum, item) => sum + item.activeReachKm, 0)
  );

  const labeledPolygon: Feature<Polygon | MultiPolygon> = {
    ...unioned,
    properties: {
      modelName: LAHAR_MODEL_ID,
      hazardType: "lahar_dingin",
      conceptualModel: true,
      probability_validated: false,
      dataStatus: "SIMULASI",
      officialStatus: null,
      bufferUpstreamMeters,
      bufferDownstreamMeters,
      hazardAreaKm2,
    },
  };

  return {
    modelName: LAHAR_MODEL_ID,
    hazardType: "lahar_dingin",
    conceptualModel: true,
    probability_validated: false,
    probabilityValidated: false,
    dataStatus: "SIMULASI",
    officialStatus: null,
    modelDisclaimer: LAHAR_MODEL_DISCLAIMER,
    seed,
    rainfallMmPerHour,
    rivers: usedRivers,
    bufferUpstreamMeters,
    bufferDownstreamMeters,
    activeReachKm: totalReachKm,
    hazardAreaKm2,
    riverStats,
    polygon: labeledPolygon,
    riverPolygons,
  };
}
