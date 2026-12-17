import * as turf from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { loadDiyAdminGeoJson } from "@/lib/region/diy";
import { createStream } from "@/lib/world/prng";

export const IMPACT_MODEL_ID = "mdis-impact-0.1" as const;

export const IMPACT_MODEL_DISCLAIMER =
  "Estimasi dampak konseptual SIMULASI (mdis-impact-0.1, probability_validated=false) dari interseksi poligon bahaya terhadap data penduduk simulasi DIY; seluruh angka disajikan dengan rentang ketidakpastian ±20% dan bukan data resmi BNPB/BPBD.";

export type HazardType =
  | "banjir"
  | "banjir_bandang"
  | "lahar_dingin"
  | "longsor"
  | "gempa"
  | "tsunami"
  | "likuifaksi"
  | "erupsi"
  | "cuaca_ekstrem"
  | "gelombang_ekstrem"
  | "kekeringan"
  | "karhutla";

export interface HazardRates {
  displacedRate: number;
  injuryRate: number;
}

export function getGempaDisplacedRateByMmi(mmi: number): number {
  if (mmi <= 4) return 0.02;
  if (mmi <= 5) return 0.08;
  if (mmi <= 6) return 0.22;
  if (mmi <= 7) return 0.45;
  if (mmi <= 8) return 0.7;
  return 0.85;
}

export function getHazardRates(hazardType: HazardType, mmi = 6): HazardRates {
  switch (hazardType) {
    case "banjir":
      return { displacedRate: 0.142, injuryRate: 0.002 };
    case "banjir_bandang":
      return { displacedRate: 0.45, injuryRate: 0.015 };
    case "lahar_dingin":
      return { displacedRate: 0.3, injuryRate: 0.004 };
    case "longsor":
      return { displacedRate: 0.5, injuryRate: 0.02 };
    case "gempa":
      return { displacedRate: getGempaDisplacedRateByMmi(mmi), injuryRate: 0.01 };
    case "tsunami":
      return { displacedRate: 0.85, injuryRate: 0.035 };
    case "likuifaksi":
      return { displacedRate: 0.8, injuryRate: 0.025 };
    case "erupsi":
      return { displacedRate: 0.9, injuryRate: 0.003 };
    case "cuaca_ekstrem":
      return { displacedRate: 0.05, injuryRate: 0.001 };
    case "gelombang_ekstrem":
      return { displacedRate: 0.1, injuryRate: 0.002 };
    case "kekeringan":
      return { displacedRate: 0, injuryRate: 0 };
    case "karhutla":
      return { displacedRate: 0.08, injuryRate: 0.005 };
  }
}

export interface RangeEstimate {
  estimate: number;
  low: number;
  high: number;
  uncertaintyPct: number;
}

export interface KalurahanImpactRow {
  code: string;
  name: string;
  kapanewon: string;
  kabupaten: string;
  river: string;
  intersectAreaKm2: number;
  totalAreaKm2: number;
  coverageRatio: number;
  population: number;
  affectedPeople: number;
  displacedPeople: number;
  injuredPeople: number;
  householdsAffected: number;
  dataStatus: "SIMULASI";
}

export interface VulnerableBreakdown {
  balita: number;
  anakUsiaSekolah: number;
  lansia: number;
  ibuHamil: number;
  disabilitas: number;
  totalAnak: number;
  totalRentan: number;
  dataStatus: "SIMULASI";
}

export interface ImpactEstimateResult {
  modelName: typeof IMPACT_MODEL_ID;
  sourceHazardModel: string;
  hazardType: HazardType;
  conceptualModel: true;
  probability_validated: false;
  probabilityValidated: false;
  dataStatus: "SIMULASI";
  officialStatus: null;
  modelDisclaimer: string;
  scope: string;
  kabupatenList: string[];
  kapanewonList: string[];
  kalurahanList: string[];
  kalurahanCount: number;
  kalurahanDetails: KalurahanImpactRow[];
  areaKm2: number;
  areaRange: RangeEstimate;
  affectedPeople: number;
  affectedRange: RangeEstimate;
  displacedPeople: number;
  displacedRange: RangeEstimate;
  injuredPeople: number;
  injuredRange: RangeEstimate;
  householdsAffected: number;
  vulnerable: VulnerableBreakdown;
  hazardPolygon: Feature<Polygon | MultiPolygon>;
}

export interface CombinedImpactSummary {
  modelName: typeof IMPACT_MODEL_ID;
  conceptualModel: true;
  probability_validated: false;
  dataStatus: "SIMULASI";
  officialStatus: null;
  kabupatenList: string[];
  kapanewonList: string[];
  kalurahanList: string[];
  kalurahanCount: number;
  areaKm2: number;
  areaRange: RangeEstimate;
  affectedPeople: number;
  affectedRange: RangeEstimate;
  displacedPeople: number;
  displacedRange: RangeEstimate;
  injuredPeople: number;
  injuredRange: RangeEstimate;
  householdsAffected: number;
  vulnerable: VulnerableBreakdown;
  components: ImpactEstimateResult[];
}

export interface EstimatePolygonImpactInput {
  hazardPolygon: Feature<Polygon | MultiPolygon>;
  hazardType: HazardType;
  sourceHazardModel: string;
  scope: string;
  kabupatenFilter?: readonly string[];
  seed?: number;
  uncertaintyPct?: number;
  mmi?: number;
  /**
   * Kasus sintetis: fitur paparan pengganti (mis. paparan sintetis realistis). Tanpa ini mesin memakai paket wilayah DIY bawaan
   * sehingga skenario "Satu Hari di MDMC DIY" dan sidik jejaknya tidak berubah.
   */
  exposureFeatures?: readonly Feature<Polygon>[];
  /** Kasus sintetis: porsi penduduk dalam jejak bahaya yang benar-benar terdampak (0-1, bawaan 1). */
  exposureFraction?: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildRange(
  estimate: number,
  uncertaintyPct = 20,
  decimals = 0
): RangeEstimate {
  const factor = uncertaintyPct / 100;
  const rawLow = Math.max(0, estimate * (1 - factor));
  const rawHigh = estimate * (1 + factor);
  if (decimals > 0) {
    const mult = 10 ** decimals;
    return {
      estimate: Math.round(estimate * mult) / mult,
      low: Math.round(rawLow * mult) / mult,
      high: Math.round(rawHigh * mult) / mult,
      uncertaintyPct,
    };
  }
  const estInt = Math.round(estimate);
  const lowInt = estInt > 0 ? Math.max(1, Math.floor(rawLow)) : 0;
  const highInt = estInt > 0 ? Math.max(estInt + 1, Math.ceil(rawHigh)) : 0;
  return {
    estimate: estInt,
    low: lowInt,
    high: highInt,
    uncertaintyPct,
  };
}

export function computeVulnerableBreakdown(basePeople: number): VulnerableBreakdown {
  const safeBase = Math.max(0, Math.round(basePeople));
  const balita = Math.round(safeBase * 0.08);
  const anakUsiaSekolah = Math.round(safeBase * 0.22);
  const lansia = Math.round(safeBase * 0.12);
  const ibuHamil = Math.round(safeBase * 0.02);
  const disabilitas = Math.round(safeBase * 0.03);
  const totalAnak = balita + anakUsiaSekolah;
  const totalRentan = balita + anakUsiaSekolah + lansia + ibuHamil + disabilitas;

  return {
    balita,
    anakUsiaSekolah,
    lansia,
    ibuHamil,
    disabilitas,
    totalAnak,
    totalRentan,
    dataStatus: "SIMULASI",
  };
}

export function estimatePolygonImpact(
  input: EstimatePolygonImpactInput
): ImpactEstimateResult {
  const seed = Math.trunc(input.seed ?? 2026);
  const uncertaintyPct = input.uncertaintyPct ?? 20;
  const rates = getHazardRates(input.hazardType, input.mmi ?? 6);
  const rng = createStream(seed, `engine:impact:${input.scope}:${input.hazardType}`);

  const exposureFraction = Math.min(1, Math.max(0, input.exposureFraction ?? 1));
  const kalFeatures: readonly Feature<Polygon>[] = input.exposureFeatures
    ? input.exposureFeatures.filter((f) =>
        input.kabupatenFilter && input.kabupatenFilter.length > 0
          ? input.kabupatenFilter.includes(String(f.properties?.kabupaten ?? ""))
          : true
      )
    : loadDiyAdminGeoJson().features.filter((f) => {
        if (f.properties?.level !== "kalurahan") return false;
        if (input.kabupatenFilter && input.kabupatenFilter.length > 0) {
          return input.kabupatenFilter.includes(String(f.properties?.kabupaten ?? ""));
        }
        return true;
      });

  const kalurahanDetails: KalurahanImpactRow[] = [];

  for (const kal of kalFeatures) {
    const intersection = turf.intersect(
      turf.featureCollection([input.hazardPolygon, kal])
    );
    if (!intersection) continue;

    const intersectAreaKm2 = turf.area(intersection) / 1_000_000;
    if (intersectAreaKm2 < 0.08) continue;

    const kalPolyAreaKm2 = Math.max(0.01, turf.area(kal) / 1_000_000);
    const coverageRatio = Math.min(1, intersectAreaKm2 / kalPolyAreaKm2);
    const population = Number(kal.properties?.population ?? 0);
    const households = Number(kal.properties?.households ?? Math.ceil(population / 3.2));

    // Variasi keterpaparan deterministik halus berbasis seed (±3%)
    const exposureJitter = 1 + rng.float(-0.03, 0.03);
    const affectedPeople = Math.max(
      1,
      Math.round(population * coverageRatio * exposureJitter * exposureFraction)
    );
    const displacedPeople = Math.round(affectedPeople * rates.displacedRate);
    const injuredPeople =
      rates.injuryRate > 0
        ? Math.max(1, Math.round(affectedPeople * rates.injuryRate))
        : 0;
    const householdsAffected = Math.max(
      1,
      Math.round(households * coverageRatio * exposureJitter * exposureFraction)
    );

    kalurahanDetails.push({
      code: String(kal.properties?.code ?? ""),
      name: String(kal.properties?.name ?? ""),
      kapanewon: String(kal.properties?.kapanewon ?? ""),
      kabupaten: String(kal.properties?.kabupaten ?? ""),
      river: String(kal.properties?.river ?? "-"),
      intersectAreaKm2: round2(intersectAreaKm2),
      totalAreaKm2: round2(Number(kal.properties?.areaKm2 ?? kalPolyAreaKm2)),
      coverageRatio: round2(coverageRatio),
      population,
      affectedPeople,
      displacedPeople,
      injuredPeople,
      householdsAffected,
      dataStatus: "SIMULASI",
    });
  }

  const areaKm2 = round2(turf.area(input.hazardPolygon) / 1_000_000);
  const affectedPeople = kalurahanDetails.reduce((s, r) => s + r.affectedPeople, 0);
  const displacedPeople = kalurahanDetails.reduce((s, r) => s + r.displacedPeople, 0);
  const injuredPeople = kalurahanDetails.reduce((s, r) => s + r.injuredPeople, 0);
  const householdsAffected = kalurahanDetails.reduce(
    (s, r) => s + r.householdsAffected,
    0
  );

  const kabupatenList = Array.from(
    new Set(kalurahanDetails.map((k) => k.kabupaten))
  );
  const kapanewonList = Array.from(
    new Set(kalurahanDetails.map((k) => k.kapanewon))
  );
  const kalurahanList = kalurahanDetails.map((k) => k.name);

  const vulnerableBase = displacedPeople > 0 ? displacedPeople : affectedPeople;
  const vulnerable = computeVulnerableBreakdown(vulnerableBase);

  return {
    modelName: IMPACT_MODEL_ID,
    sourceHazardModel: input.sourceHazardModel,
    hazardType: input.hazardType,
    conceptualModel: true,
    probability_validated: false,
    probabilityValidated: false,
    dataStatus: "SIMULASI",
    officialStatus: null,
    modelDisclaimer: IMPACT_MODEL_DISCLAIMER,
    scope: input.scope,
    kabupatenList,
    kapanewonList,
    kalurahanList,
    kalurahanCount: kalurahanDetails.length,
    kalurahanDetails,
    areaKm2,
    areaRange: buildRange(areaKm2, uncertaintyPct, 2),
    affectedPeople,
    affectedRange: buildRange(affectedPeople, uncertaintyPct, 0),
    displacedPeople,
    displacedRange: buildRange(displacedPeople, uncertaintyPct, 0),
    injuredPeople,
    injuredRange: buildRange(injuredPeople, uncertaintyPct, 0),
    householdsAffected,
    vulnerable,
    hazardPolygon: input.hazardPolygon,
  };
}

export function combineImpacts(
  impacts: readonly ImpactEstimateResult[]
): CombinedImpactSummary {
  const kabupatenList = Array.from(
    new Set(impacts.flatMap((imp) => imp.kabupatenList))
  );
  const kapanewonList = Array.from(
    new Set(impacts.flatMap((imp) => imp.kapanewonList))
  );
  const kalurahanList = Array.from(
    new Set(impacts.flatMap((imp) => imp.kalurahanList))
  );

  const areaKm2 = round2(impacts.reduce((s, imp) => s + imp.areaKm2, 0));
  const affectedPeople = impacts.reduce((s, imp) => s + imp.affectedPeople, 0);
  const displacedPeople = impacts.reduce((s, imp) => s + imp.displacedPeople, 0);
  const injuredPeople = impacts.reduce((s, imp) => s + imp.injuredPeople, 0);
  const householdsAffected = impacts.reduce(
    (s, imp) => s + imp.householdsAffected,
    0
  );

  const vulnerableBase = displacedPeople > 0 ? displacedPeople : affectedPeople;

  return {
    modelName: IMPACT_MODEL_ID,
    conceptualModel: true,
    probability_validated: false,
    dataStatus: "SIMULASI",
    officialStatus: null,
    kabupatenList,
    kapanewonList,
    kalurahanList,
    kalurahanCount: kalurahanList.length,
    areaKm2,
    areaRange: buildRange(areaKm2, 20, 2),
    affectedPeople,
    affectedRange: buildRange(affectedPeople, 20, 0),
    displacedPeople,
    displacedRange: buildRange(displacedPeople, 20, 0),
    injuredPeople,
    injuredRange: buildRange(injuredPeople, 20, 0),
    householdsAffected,
    vulnerable: computeVulnerableBreakdown(vulnerableBase),
    components: [...impacts],
  };
}
