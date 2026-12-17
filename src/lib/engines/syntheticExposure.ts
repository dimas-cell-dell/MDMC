import * as turf from "@turf/turf";
import type { Feature, Polygon } from "geojson";
import { loadDiyKalurahanGeoJson } from "@/lib/region/boundaries";
import { createStream } from "@/lib/world/prng";

/**
 * Kasus sintetis - Paparan penduduk SINTETIS realistis untuk Mode Simulasi (label `SIMULASI`).
 *
 * Geometri kalurahan memakai paket wilayah DIY yang sudah ada. Angka penduduk per kalurahan DIBANGKITKAN
 * deterministik dari seed (`createStream`), tidak disalin dari data riset nyata. Satu-satunya masukan "nyata"
 * adalah total agregat per kabupaten/kota (kalibrasi skala) dan rasio jiwa per KK, yaitu angka makro yang
 * tidak mengidentifikasi kalurahan mana pun. Dengan begitu kasus simulasi bernuansa lapangan, sedangkan
 * Mode Simulasi tetap terisolasi dari data Live (AGENTS.md aturan domain 7 dan 8).
 */
export type SyntheticKabupaten =
  | "Kulon Progo"
  | "Bantul"
  | "Gunungkidul"
  | "Sleman"
  | "Kota Yogyakarta";

export const SYNTHETIC_EXPOSURE_CALIBRATION: Record<
  SyntheticKabupaten,
  { totalPenduduk: number; jiwaPerKk: number }
> = {
  "Kulon Progo": { totalPenduduk: 445_318, jiwaPerKk: 2.8 },
  Bantul: { totalPenduduk: 985_142, jiwaPerKk: 2.81 },
  Gunungkidul: { totalPenduduk: 780_806, jiwaPerKk: 2.86 },
  Sleman: { totalPenduduk: 1_135_496, jiwaPerKk: 2.83 },
  "Kota Yogyakarta": { totalPenduduk: 415_779, jiwaPerKk: 2.84 },
};

/** Sebaran ukuran kalurahan (sigma log-normal): kota rapat dan seragam, kabupaten pinggiran lebih menyebar. */
const DISPERSION: Record<SyntheticKabupaten, number> = {
  "Kulon Progo": 0.55,
  Bantul: 0.5,
  Gunungkidul: 0.5,
  Sleman: 0.6,
  "Kota Yogyakarta": 0.35,
};

const MIN_POPULATION = 400;
const MAX_POPULATION = 50_000;

export interface SyntheticKalurahan {
  code: string;
  kemendagriCode: string;
  name: string;
  kapanewon: string;
  kabupaten: SyntheticKabupaten;
  river: string;
  center: [number, number];
  areaKm2: number;
  population: number;
  households: number;
  dataStatus: "SIMULASI";
  feature: Feature<Polygon>;
}

function gaussian(next: () => number): number {
  const u = Math.max(1e-9, next());
  const v = next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function isKabupaten(name: string): name is SyntheticKabupaten {
  return name in SYNTHETIC_EXPOSURE_CALIBRATION;
}

function scaleToTotal(weights: readonly number[], total: number): number[] {
  let values = weights.map((w) => w);
  for (let pass = 0; pass < 6; pass += 1) {
    const sum = values.reduce((a, b) => a + b, 0);
    values = values.map((v) => Math.min(MAX_POPULATION, Math.max(MIN_POPULATION, (v / sum) * total)));
  }
  const rounded = values.map((v) => Math.round(v));
  const diff = total - rounded.reduce((a, b) => a + b, 0);
  if (diff !== 0) {
    let target = 0;
    for (let i = 1; i < rounded.length; i += 1) if (rounded[i]! > rounded[target]!) target = i;
    rounded[target] = rounded[target]! + diff;
  }
  return rounded;
}

const cache = new Map<number, readonly SyntheticKalurahan[]>();

export function buildSyntheticExposure(seed = 2026): readonly SyntheticKalurahan[] {
  const key = Math.trunc(seed);
  const cached = cache.get(key);
  if (cached) return cached;

  const features = loadDiyKalurahanGeoJson().features.filter((f) => isKabupaten(String(f.properties?.kabupaten ?? "")));
  const out: SyntheticKalurahan[] = [];

  for (const kab of Object.keys(SYNTHETIC_EXPOSURE_CALIBRATION) as SyntheticKabupaten[]) {
    const cal = SYNTHETIC_EXPOSURE_CALIBRATION[kab];
    const rows = features
      .filter((f) => f.properties?.kabupaten === kab)
      .sort((a, b) => String(a.properties?.code).localeCompare(String(b.properties?.code)));
    const rng = createStream(key, `synthetic-exposure:${kab}`);
    const hhRng = createStream(key, `synthetic-exposure-kk:${kab}`);
    const areas = rows.map((f) => Math.max(0.05, turf.area(f) / 1_000_000));
    const weights = rows.map((_, i) => Math.pow(areas[i]!, 0.6) * Math.exp(DISPERSION[kab] * gaussian(rng.next)));
    const pops = scaleToTotal(weights, cal.totalPenduduk);

    rows.forEach((f, i) => {
      const population = pops[i]!;
      const households = Math.max(1, Math.round((population / cal.jiwaPerKk) * (1 + hhRng.float(-0.03, 0.03))));
      const code = String(f.properties?.code ?? "");
      const props = {
        code,
        kemendagriCode: String(f.properties?.kemendagriCode ?? ""),
        name: String(f.properties?.name ?? ""),
        kapanewon: String(f.properties?.kapanewon ?? ""),
        kabupaten: kab,
        river: String(f.properties?.river ?? "-"),
        level: "kalurahan",
        population,
        households,
        areaKm2: Math.round(areas[i]! * 100) / 100,
        dataStatus: "SIMULASI",
      };
      const center = turf.centroid(f).geometry.coordinates;
      out.push({
        code,
        kemendagriCode: props.kemendagriCode,
        name: props.name,
        kapanewon: props.kapanewon,
        kabupaten: kab,
        river: props.river,
        center: [Number(center[0]!.toFixed(5)), Number(center[1]!.toFixed(5))],
        areaKm2: props.areaKm2,
        population,
        households,
        dataStatus: "SIMULASI",
        feature: { type: "Feature", properties: props, geometry: f.geometry },
      });
    });
  }

  cache.set(key, out);
  return out;
}
