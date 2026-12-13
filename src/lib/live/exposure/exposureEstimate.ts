/**
 * N25-6 - rumus paparan deterministik berbasis data kelurahan/desa (prompt N25 §3.8.2).
 *
 *  - Banjir-RT: KK = RT x KK_kel / RT_kel (kelurahan disebut) atau RT x kuartil KK/RT kabupaten (P25-P75).
 *  - KK -> jiwa: rasio penduduk/KK lokal (kelurahan atau kuartil kabupaten), BUKAN konstanta umum.
 *  - "Desa terdampak" tanpa RT: penduduk desa x f (f dari kalibrasi empiris; tanpa f => TIDAK_ADA).
 *
 * Tidak ada angka orang dari radius lingkaran. Wilayah tanpa data => `TIDAK_ADA` + "butuh data paparan <wilayah>".
 * Murni (tanpa fs, tanpa jam): deterministik.
 */
import { iMul, quantile, roundAntiFalsePrecision, type Interval } from "@/lib/live/exposure/intervalMath";
import {
  regencyKodeOf,
  type ExposureContext,
  type ExposureIndex,
  type ExposureLookup,
  type ExposureResult,
  type ExposureUnit,
} from "@/lib/live/exposure/exposureTypes";

/** Satuan data minimum per kabupaten/kota agar kuartil rasio dianggap bermakna. */
export const MIN_UNITS_FOR_RATIO = 3;

const CAP_KELURAHAN = 0.5;
const CAP_KABUPATEN = 0.3;
const CAP_KABUPATEN_JIWA = 0.4;
const CAP_FRAKSI = 0.2;

export function buildExposureIndex(units: readonly ExposureUnit[]): ExposureIndex {
  const byRegency = new Map<string, ExposureUnit[]>();
  for (const unit of units) {
    const key = regencyKodeOf(unit.kode);
    const list = byRegency.get(key);
    if (list) list.push(unit);
    else byRegency.set(key, [unit]);
  }
  return { byRegency, size: units.length };
}

export function normalizeUnitName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/^(kelurahan|kalurahan|kel\.?|desa|nagari|gampong)\s+/, "")
    .replace(/\s+/g, " ");
}

function noData(ctx: ExposureContext): ExposureResult {
  return { status: "TIDAK_ADA", message: `butuh data paparan ${ctx.regencyName}` };
}

function findNamedUnits(units: readonly ExposureUnit[], names: readonly string[]): ExposureUnit[] {
  const wanted = new Set(names.map(normalizeUnitName));
  const found: ExposureUnit[] = [];
  for (const unit of units) {
    if (wanted.has(normalizeUnitName(unit.nama)) && !found.includes(unit)) found.push(unit);
  }
  return found;
}

function sortedRatios(units: readonly ExposureUnit[], ratio: (unit: ExposureUnit) => number | null): number[] {
  const values: number[] = [];
  for (const unit of units) {
    const value = ratio(unit);
    if (value !== null && Number.isFinite(value) && value > 0) values.push(value);
  }
  return values.sort((a, b) => a - b);
}

function pointRatio(ratio: number): Interval {
  return { min: ratio, max: ratio };
}

export function estimateKkFromRt(index: ExposureIndex, ctx: ExposureContext, rt: Interval): ExposureResult {
  const units = index.byRegency.get(ctx.regencyKode) ?? [];
  const drivers: string[] = [];

  const named = findNamedUnits(units, ctx.kelurahanNames).filter((unit) => (unit.rt ?? 0) > 0);
  if (named.length > 0) {
    const unit = named[0];
    const kkPerRt = unit.kk / (unit.rt as number);
    const rounded = roundAntiFalsePrecision(iMul(rt, pointRatio(kkPerRt)));
    return {
      status: "OK",
      min: rounded.min,
      max: rounded.max,
      confidenceCap: CAP_KELURAHAN,
      rule: `RT x KK/RT kelurahan ${unit.nama} (${unit.kk} KK / ${unit.rt} RT)`,
      sourceLabel: `Data paparan ${unit.nama}, ${ctx.regencyName}`,
      level: "kelurahan",
      uncertaintyDrivers: ["Ukuran RT berbeda-beda di dalam kelurahan; KK/RT rata-rata kelurahan dipakai."],
    };
  }
  if (ctx.kelurahanNames.length > 0) {
    drivers.push(`Kelurahan ${ctx.kelurahanNames.join(", ")} tidak ada pada data paparan; rasio tingkat ${ctx.regencyName} dipakai.`);
  }

  const ratios = sortedRatios(units, (unit) => ((unit.rt ?? 0) > 0 ? unit.kk / (unit.rt as number) : null));
  if (ratios.length < MIN_UNITS_FOR_RATIO) return noData(ctx);
  const p25 = quantile(ratios, 0.25);
  const p75 = quantile(ratios, 0.75);
  const rounded = roundAntiFalsePrecision(iMul(rt, { min: p25, max: p75 }));
  drivers.push(
    `RT per kelurahan tidak diketahui: rentang memakai kuartil KK/RT se-${ctx.regencyName}; minta daftar kelurahan tergenang ke BPBD untuk menyempitkannya.`
  );
  return {
    status: "OK",
    min: rounded.min,
    max: rounded.max,
    confidenceCap: CAP_KABUPATEN,
    rule: `RT x KK/RT P25-P75 ${ctx.regencyName} (${Math.round(p25 * 10) / 10}-${Math.round(p75 * 10) / 10})`,
    sourceLabel: `Data paparan ${ctx.regencyName} (n=${ratios.length} kelurahan/desa)`,
    level: "kabupaten",
    uncertaintyDrivers: drivers,
  };
}

export function estimateJiwaFromKk(index: ExposureIndex, ctx: ExposureContext, kk: Interval): ExposureResult {
  const units = index.byRegency.get(ctx.regencyKode) ?? [];
  const drivers: string[] = [];

  const named = findNamedUnits(units, ctx.kelurahanNames);
  if (named.length > 0) {
    const unit = named[0];
    const perKk = unit.penduduk / unit.kk;
    const rounded = roundAntiFalsePrecision(iMul(kk, pointRatio(perKk)));
    return {
      status: "OK",
      min: rounded.min,
      max: rounded.max,
      confidenceCap: CAP_KELURAHAN,
      rule: `KK x jiwa/KK kelurahan ${unit.nama} (${unit.penduduk} jiwa / ${unit.kk} KK)`,
      sourceLabel: `Data paparan ${unit.nama}, ${ctx.regencyName}`,
      level: "kelurahan",
      uncertaintyDrivers: [],
    };
  }
  if (ctx.kelurahanNames.length > 0) {
    drivers.push(`Kelurahan ${ctx.kelurahanNames.join(", ")} tidak ada pada data paparan; rasio tingkat ${ctx.regencyName} dipakai.`);
  }

  const ratios = sortedRatios(units, (unit) => (unit.kk > 0 ? unit.penduduk / unit.kk : null));
  if (ratios.length < MIN_UNITS_FOR_RATIO) return noData(ctx);
  const p25 = quantile(ratios, 0.25);
  const p75 = quantile(ratios, 0.75);
  const rounded = roundAntiFalsePrecision(iMul(kk, { min: p25, max: p75 }));
  return {
    status: "OK",
    min: rounded.min,
    max: rounded.max,
    confidenceCap: CAP_KABUPATEN_JIWA,
    rule: `KK x jiwa/KK P25-P75 ${ctx.regencyName} (${Math.round(p25 * 100) / 100}-${Math.round(p75 * 100) / 100})`,
    sourceLabel: `Data paparan ${ctx.regencyName} (n=${ratios.length} kelurahan/desa)`,
    level: "kabupaten",
    uncertaintyDrivers: drivers,
  };
}

export function estimateJiwaFromVillages(
  index: ExposureIndex,
  ctx: ExposureContext,
  fraction: readonly [number, number] | null
): ExposureResult {
  const units = index.byRegency.get(ctx.regencyKode) ?? [];
  const named = findNamedUnits(units, ctx.kelurahanNames);
  if (named.length === 0) {
    const where = ctx.kelurahanNames.length > 0 ? ctx.kelurahanNames.join(", ") : ctx.regencyName;
    return { status: "TIDAK_ADA", message: `butuh data paparan ${where}` };
  }
  if (!fraction) {
    return { status: "TIDAK_ADA", message: "butuh kalibrasi fraksi terdampak (jalankan calibrate:impact dengan ekspor DIBI)" };
  }
  const penduduk = named.reduce((sum, unit) => sum + unit.penduduk, 0);
  const rounded = roundAntiFalsePrecision(iMul({ min: penduduk, max: penduduk }, { min: fraction[0], max: fraction[1] }));
  return {
    status: "OK",
    min: rounded.min,
    max: rounded.max,
    confidenceCap: CAP_FRAKSI,
    rule: `penduduk ${named.map((unit) => unit.nama).join(", ")} (${penduduk} jiwa) x fraksi terdampak ${fraction[0]}-${fraction[1]}`,
    sourceLabel: `Data paparan ${named.map((unit) => unit.nama).join(", ")}, ${ctx.regencyName}`,
    level: "kelurahan",
    uncertaintyDrivers: [
      "Hanya nama desa/kelurahan terdampak yang diketahui: fraksi terdampak dari kalibrasi riwayat BNPB sangat lebar; minta jumlah RT atau KK terdampak ke BPBD.",
    ],
  };
}

export function createExposureLookup(index: ExposureIndex, ctx: ExposureContext): ExposureLookup {
  return {
    regencyName: ctx.regencyName,
    hasVillageNames: ctx.kelurahanNames.length > 0,
    kkFromRt: (rt) => estimateKkFromRt(index, ctx, rt),
    jiwaFromKk: (kk) => estimateJiwaFromKk(index, ctx, kk),
    jiwaFromVillages: (fraction) => estimateJiwaFromVillages(index, ctx, fraction),
  };
}
