/**
 * N22-1 — tipe data pemantauan dini hidrologi & cuaca (Mode Live). Tidak dipakai Mode Simulasi dan tidak pernah
 * masuk `facts.ts` / `world_events`.
 */

/** Metrik yang dapat dibuktikan bersumber tanpa API key (lihat `sources.ts`). */
export type HydroMetric = "hujan_1j" | "hujan_3j" | "hujan_6j" | "debit_model";

export const HYDRO_METRICS: readonly HydroMetric[] = ["hujan_1j", "hujan_3j", "hujan_6j", "debit_model"];

/**
 * Asal data yang jujur:
 *  - `analisis_model`: curah hujan hasil analisis/prakiraan model numerik (Open-Meteo), BUKAN pembacaan pos hujan;
 *  - `model_debit_global`: debit sungai model global (GloFAS lewat Open-Meteo Flood), BUKAN tinggi muka air pos duga air.
 */
export type HydroOrigin = "analisis_model" | "model_debit_global";

export type HydroUnit = "mm" | "m3/s";

export type HydroTrend = "naik" | "stabil" | "turun" | "tidak_cukup_data";

export interface HydroObservation {
  stationId: string;
  river: string;
  metric: HydroMetric;
  /** `null` = nilai tidak tersedia (TIDAK PERNAH diganti 0). */
  level: number | null;
  unit: HydroUnit;
  /**
   * Ambang resmi (BMKG/PUPR/BPBD) — hanya bila bersumber. Semua sumber saat ini tidak menyediakan ambang tinggi muka
   * air per pos, sehingga nilainya `null` (bukan angka tebakan).
   */
  thresholdSiaga: number | null;
  thresholdAwas: number | null;
  /** ISO-8601 UTC. */
  observedAt: string;
  sourceName: string;
  dataOrigin: HydroOrigin;
}

export interface HydroBasin {
  id: string;
  river: string;
  kabupaten: string;
  /** Titik acuan hujan (hulu DAS) — informatif, perkiraan koordinat. */
  rain: { lat: number; lng: number };
  /** Titik acuan debit model; `null` bila model debit global tidak representatif untuk sungai kecil. */
  discharge: { lat: number; lng: number } | null;
}