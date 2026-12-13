/**
 * N25-6 - menyambungkan hasil kalibrasi (`data/calibration/impact-ratios.json`) ke rasio turunan §3.5.
 * MODUL SISI-SERVER (fs). Berkas tidak ada/rusak => BELUM_TERKALIBRASI: konstanta bawaan berlabel ASUMSI dipakai.
 */
import fs from "node:fs";
import path from "node:path";
import type { CalibrationFile, CategoryCalibration, RatioStats } from "@/lib/live/exposure/calibration";
import { DEFAULT_RATIOS, type DerivationRatios } from "@/lib/live/impact/impactDerivation";

export const DEFAULT_CALIBRATION_FILE = path.join(process.cwd(), "data", "calibration", "impact-ratios.json");

export interface LoadedCalibration {
  status: "TERKALIBRASI" | "BELUM_TERKALIBRASI";
  calibration: CalibrationFile | null;
}

export function loadCalibrationFrom(file: string): LoadedCalibration {
  try {
    if (!fs.existsSync(file)) return { status: "BELUM_TERKALIBRASI", calibration: null };
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<CalibrationFile>;
    if (!parsed || parsed.versi !== 1 || !parsed.kategori) return { status: "BELUM_TERKALIBRASI", calibration: null };
    return { status: "TERKALIBRASI", calibration: parsed as CalibrationFile };
  } catch {
    return { status: "BELUM_TERKALIBRASI", calibration: null };
  }
}

let cached: { file: string; loaded: LoadedCalibration } | null = null;

export function loadCalibration(file: string = DEFAULT_CALIBRATION_FILE): LoadedCalibration {
  if (!cached || cached.file !== file) cached = { file, loaded: loadCalibrationFrom(file) };
  return cached.loaded;
}

export function resetCalibrationCache(): void {
  cached = null;
}

function usable(stats: RatioStats | undefined): stats is RatioStats & { rentang: [number, number] } {
  return Boolean(stats && stats.aktif && stats.rentang && stats.rentang[0] > 0 && stats.rentang[1] >= stats.rentang[0]);
}

/**
 * Rasio turunan untuk satu bahaya. Kategori tidak ada/nonaktif/tanpa rasio yang lolos back-test => `DEFAULT_RATIOS`
 * (ASUMSI, BELUM TERKALIBRASI). Hanya rasio yang benar-benar terkalibrasi yang menggantikan konstanta.
 */
export function ratiosForHazard(calibration: CalibrationFile | null, hazard: string): DerivationRatios {
  const category: CategoryCalibration | undefined = calibration?.kategori[hazard];
  if (!calibration || !category || !category.aktif) return DEFAULT_RATIOS;
  const periode = calibration.periode ? `${calibration.periode.dari} s/d ${calibration.periode.sampai}` : "periode tak diketahui";
  const result: DerivationRatios = { ...DEFAULT_RATIOS };
  let any = false;

  if (usable(category.rasio.mengungsiPerTerdampak)) {
    result.displacedFraction = category.rasio.mengungsiPerTerdampak.rentang;
    result.displacedFractionN = category.rasio.mengungsiPerTerdampak.n;
    any = true;
  }
  if (usable(category.rasio.terendamPerKk)) {
    const [low, high] = category.rasio.terendamPerKk.rentang;
    result.kkPerRumah = [1 / high, 1 / low];
    result.kkPerRumahCalibrated = true;
    any = true;
  }
  if (usable(category.rasio.fraksiTerdampakDesa)) {
    result.villageFraction = category.rasio.fraksiTerdampakDesa.rentang;
    any = true;
  }
  if (!any) return DEFAULT_RATIOS;
  result.origin = "TERKALIBRASI";
  result.assumed = { jiwaPerKk: true, kkPerRt: true };
  result.note = `Rasio dikalibrasi dari riwayat BNPB (${category.dariKategori ?? hazard}, n=${category.n}, ${periode}); konstanta asumsi dipakai untuk rasio yang belum terkalibrasi.`;
  result.calibration = { n: category.n, kategori: category.dariKategori ?? hazard, periode };
  return result;
}
