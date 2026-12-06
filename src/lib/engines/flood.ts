import * as turf from "@turf/turf";
import type { Feature, LineString, MultiPolygon, Polygon } from "geojson";
import { loadDiyRiversGeoJson } from "@/lib/region/diy";
import { createStream } from "@/lib/world/prng";

export const FLOOD_MODEL_ID = "mdis-flood-opak-0.1" as const;

export const FLOOD_MODEL_DISCLAIMER =
  "Model genangan banjir konseptual SIMULASI (mdis-flood-opak-0.1, probability_validated=false) berbasis buffer DAS Kali Opak & Kali Oyo — bukan peringatan dini atau peta banjir resmi BMKG/BBWS/BPBD.";

export interface FloodModelParams {
  seed: number;
  rainfallMmPerHour: number;
  rivers: readonly string[];
  bufferUpstreamMeters: number;
  bufferDownstreamMeters: number;
}

export interface FloodRiverSegmentStats {
  riverName: string;
  startKm: number;
  endKm: number;
  activeReachKm: number;
  areaKm2: number;
}

export interface FloodModelResult {
  modelName: typeof FLOOD_MODEL_ID;
  hazardType: "banjir";
  conceptualModel: true;
  probability_validated: false;
  probabilityValidated: false;
  dataStatus: "SIMULASI";
  officialStatus: null;
  modelDisclaimer: string;
  seed: number;
  rainfallMmPerHour: number;
  rivers: string[];
  targetKapanewon: string[];
  bufferUpstreamMeters: number;
  bufferDownstreamMeters: number;
  activeReachKm: number;
  hazardAreaKm2: number;
  riverStats: FloodRiverSegmentStats[];
  polygon: Feature<Polygon | MultiPolygon>;
  riverPolygons: Record<string, Feature<Polygon | MultiPolygon>>;
}

interface FloodReachConfig {
  startKm: number;
  endKm: number;
  upScale: number;
  downScale: number;
}

const DEFAULT_OPAK_REACHES: Record<string, FloodReachConfig> = {
  "Kali Opak": { startKm: 23.0, endKm: 36.6, upScale: 1.0, downScale: 1.0 },
  "Kali Oyo": { startKm: 25.2, endKm: 32.17, upScale: 0.94, downScale: 0.92 },
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildFloodCorridorBuffer(
  riverFeature: Feature<LineString>,
  startKm: number,
  endKm: number,
  upstreamMeters: number,
  downstreamMeters: number
): Feature<Polygon | MultiPolygon> {
  const totalLen = turf.length(riverFeature, { units: "kilometers" });
  const clampedStart = Math.max(0, Math.min(startKm, Math.max(0, totalLen - 0.8)));
  const clampedEnd = Math.max(clampedStart + 0.6, Math.min(endKm, totalLen));
  const span = clampedEnd - clampedStart;

  const rUpKm = upstreamMeters / 1000;
  const rMidKm = (upstreamMeters + downstreamMeters) / 2000;
  const rDownKm = downstreamMeters / 1000;

  const segUp = turf.lineSliceAlong(
    riverFeature,
    clampedStart,
    clampedStart + span * 0.45,
    { units: "kilometers" }
  );
  const segMid = turf.lineSliceAlong(
    riverFeature,
    clampedStart + span * 0.4,
    clampedStart + span * 0.78,
    { units: "kilometers" }
  );
  const segDown = turf.lineSliceAlong(
    riverFeature,
    clampedStart + span * 0.72,
    clampedEnd,
    { units: "kilometers" }
  );

  const parts = [
    turf.buffer(segUp, rUpKm, { units: "kilometers" }),
    turf.buffer(segMid, rMidKm, { units: "kilometers" }),
    turf.buffer(segDown, rDownKm, { units: "kilometers" }),
  ].filter((p): p is Feature<Polygon | MultiPolygon> => p !== undefined);

  if (parts.length === 0) {
    throw new Error("Gagal membuat poligon genangan banjir Kali Opak & Kali Oyo.");
  }
  if (parts.length === 1) {
    return parts[0]!;
  }

  const merged = turf.union(turf.featureCollection(parts));
  return merged ?? parts[0]!;
}

export function computeOpakFloodZone(
  overrides: Partial<FloodModelParams> = {}
): FloodModelResult {
  const seed = Math.trunc(overrides.seed ?? 2026);
  const rainfallMmPerHour = overrides.rainfallMmPerHour ?? 41;
  const targetRivers = overrides.rivers ?? ["Kali Opak", "Kali Oyo"];
  const bufferUpstreamMeters = overrides.bufferUpstreamMeters ?? 165;
  const bufferDownstreamMeters = overrides.bufferDownstreamMeters ?? 265;

  const rng = createStream(seed, "engine:flood:mdis-flood-opak-0.1");
  const riversGeo = loadDiyRiversGeoJson();

  const rainFactor = Math.max(0.85, Math.min(1.15, rainfallMmPerHour / 41));

  const riverPolygons: Record<string, Feature<Polygon | MultiPolygon>> = {};
  const riverStats: FloodRiverSegmentStats[] = [];
  const polygonsToMerge: Array<Feature<Polygon | MultiPolygon>> = [];
  const usedRivers: string[] = [];

  for (const riverName of targetRivers) {
    const feature = riversGeo.features.find(
      (f) => String(f.properties?.name ?? "") === riverName
    );
    if (!feature) continue;

    const cfg = DEFAULT_OPAK_REACHES[riverName] ?? {
      startKm: 20.0,
      endKm: 32.0,
      upScale: 1.0,
      downScale: 1.0,
    };

    const jitterScale = 1 + rng.float(-0.04, 0.04);
    const upM = bufferUpstreamMeters * cfg.upScale * rainFactor * jitterScale;
    const downM = bufferDownstreamMeters * cfg.downScale * rainFactor * jitterScale;

    const poly = buildFloodCorridorBuffer(
      feature,
      cfg.startKm,
      cfg.endKm,
      upM,
      downM
    );

    const areaKm2 = round2(turf.area(poly) / 1_000_000);
    const activeReachKm = round2(Math.max(0.6, cfg.endKm - cfg.startKm));

    riverPolygons[riverName] = poly;
    polygonsToMerge.push(poly);
    usedRivers.push(riverName);
    riverStats.push({
      riverName,
      startKm: round2(cfg.startKm),
      endKm: round2(cfg.endKm),
      activeReachKm,
      areaKm2,
    });
  }

  if (polygonsToMerge.length === 0) {
    throw new Error("Sungai koridor DAS Opak-Oyo tidak ditemukan pada paket wilayah DIY.");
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
      modelName: FLOOD_MODEL_ID,
      hazardType: "banjir",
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
    modelName: FLOOD_MODEL_ID,
    hazardType: "banjir",
    conceptualModel: true,
    probability_validated: false,
    probabilityValidated: false,
    dataStatus: "SIMULASI",
    officialStatus: null,
    modelDisclaimer: FLOOD_MODEL_DISCLAIMER,
    seed,
    rainfallMmPerHour,
    rivers: usedRivers,
    targetKapanewon: ["Pundong", "Imogiri", "Kretek"],
    bufferUpstreamMeters,
    bufferDownstreamMeters,
    activeReachKm: totalReachKm,
    hazardAreaKm2,
    riverStats,
    polygon: labeledPolygon,
    riverPolygons,
  };
}
