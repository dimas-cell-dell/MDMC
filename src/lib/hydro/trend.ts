import type { HydroTrend } from "./types";

export interface TrendOptions {
  /** Jumlah pembacaan minimum (bawaan 3, spesifikasi L4). */
  minReadings?: number;
  /** Selisih absolut minimum agar dianggap berubah. */
  absTolerance: number;
  /** Selisih relatif minimum terhadap nilai awal jendela (bawaan 10%). */
  relTolerance?: number;
}

/**
 * Tren dari ≥ 3 pembacaan terakhir (urut waktu naik). Membandingkan nilai terakhir dengan nilai pertama pada jendela
 * 3 pembacaan terakhir; `null` pada jendela ⇒ `tidak_cukup_data` (nilai hilang tidak dianggap 0).
 */
export function computeTrend(values: ReadonlyArray<number | null>, options: TrendOptions): HydroTrend {
  const min = options.minReadings ?? 3;
  if (values.length < min) return "tidak_cukup_data";
  const window = values.slice(-Math.max(min, 3));
  if (window.some((value) => value === null || !Number.isFinite(value))) return "tidak_cukup_data";
  const nums = window as number[];
  const first = nums[0];
  const last = nums[nums.length - 1];
  const delta = last - first;
  const threshold = Math.max(options.absTolerance, Math.abs(first) * (options.relTolerance ?? 0.1));
  if (delta > threshold) return "naik";
  if (delta < -threshold) return "turun";
  return "stabil";
}

export const TREND_LABEL: Record<HydroTrend, string> = {
  naik: "Naik",
  stabil: "Stabil",
  turun: "Turun",
  tidak_cukup_data: "Tren belum dapat dihitung (kurang dari 3 pembacaan)",
};