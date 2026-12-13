import type { HydroBasin, HydroObservation } from "./types";

export const OPEN_METEO_PRECIP_SOURCE = "Open-Meteo (analisis model curah hujan)";
export const OPEN_METEO_FLOOD_SOURCE = "Open-Meteo Flood (debit model GloFAS)";

function asNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function utcMs(timeLocalGmt: string): number {
  // Permintaan selalu `timezone=GMT` ⇒ "YYYY-MM-DDTHH:MM" adalah UTC.
  return Date.parse(`${timeLocalGmt}:00Z`);
}

export interface ParsedRain {
  observations: HydroObservation[];
  /** Hujan kumulatif 3 jam pada tiga akhir-jam terakhir (untuk tren); `null` bila jendela tak lengkap. */
  series3h: Array<number | null>;
  latestObservedAt: string;
}

/**
 * Menghitung curah hujan kumulatif 1/3/6 jam dari deret per jam Open-Meteo (`timezone=GMT`). Hanya jam yang sudah
 * lewat (≤ `nowMs`) dihitung sebagai "teramati"; jam prakiraan diabaikan. Nilai hilang ⇒ `level: null`, bukan 0.
 */
export function parseOpenMeteoPrecip(raw: unknown, basin: HydroBasin, nowMs: number): ParsedRain | null {
  const hourly = (raw as { hourly?: { time?: unknown; precipitation?: unknown } } | null)?.hourly;
  if (!hourly || !Array.isArray(hourly.time) || !Array.isArray(hourly.precipitation)) return null;
  const times = hourly.time as unknown[];
  const values = hourly.precipitation as unknown[];
  const pairs: Array<{ ms: number; iso: string; mm: number | null }> = [];
  for (let i = 0; i < times.length; i += 1) {
    const t = times[i];
    if (typeof t !== "string") continue;
    const ms = utcMs(t);
    if (!Number.isFinite(ms) || ms > nowMs) continue;
    pairs.push({ ms, iso: new Date(ms).toISOString(), mm: asNumberOrNull(values[i]) });
  }
  if (pairs.length === 0) return null;
  pairs.sort((a, b) => a.ms - b.ms);

  const sumEnding = (endIndex: number, hours: number): number | null => {
    if (endIndex - hours + 1 < 0) return null;
    let total = 0;
    for (let i = endIndex - hours + 1; i <= endIndex; i += 1) {
      const mm = pairs[i].mm;
      if (mm === null) return null;
      total += mm;
    }
    return Math.round(total * 10) / 10;
  };

  const last = pairs.length - 1;
  const observedAt = pairs[last].iso;
  const make = (metric: "hujan_1j" | "hujan_3j" | "hujan_6j", hours: number): HydroObservation => ({
    stationId: `${basin.id}-hujan`,
    river: basin.river,
    metric,
    level: sumEnding(last, hours),
    unit: "mm",
    thresholdSiaga: null,
    thresholdAwas: null,
    observedAt,
    sourceName: OPEN_METEO_PRECIP_SOURCE,
    dataOrigin: "analisis_model",
  });
  const series3h = [last - 2, last - 1, last].map((end) => (end >= 0 ? sumEnding(end, 3) : null));
  return {
    observations: [make("hujan_1j", 1), make("hujan_3j", 3), make("hujan_6j", 6)],
    series3h,
    latestObservedAt: observedAt,
  };
}

export interface ParsedDischarge {
  observation: HydroObservation;
  /** Deret harian teramati (≤ hari ini UTC) untuk tren. */
  series: Array<number | null>;
  /** Nilai prakiraan hari berikutnya (bila ada); `null` bila tidak ada. */
  nextDay: number | null;
}

/** Debit sungai model harian: hari ini (UTC) sebagai pembacaan terkini, hari setelahnya sebagai prakiraan. */
export function parseOpenMeteoFlood(raw: unknown, basin: HydroBasin, nowMs: number): ParsedDischarge | null {
  const daily = (raw as { daily?: { time?: unknown; river_discharge?: unknown } } | null)?.daily;
  if (!daily || !Array.isArray(daily.time) || !Array.isArray(daily.river_discharge)) return null;
  const todayStart = Math.floor(nowMs / 86_400_000) * 86_400_000;
  const days: Array<{ ms: number; value: number | null }> = [];
  for (let i = 0; i < daily.time.length; i += 1) {
    const t = daily.time[i];
    if (typeof t !== "string") continue;
    const ms = Date.parse(`${t}T00:00:00Z`);
    if (Number.isFinite(ms)) days.push({ ms, value: asNumberOrNull((daily.river_discharge as unknown[])[i]) });
  }
  days.sort((a, b) => a.ms - b.ms);
  const observed = days.filter((day) => day.ms <= todayStart);
  if (observed.length === 0) return null;
  const latest = observed[observed.length - 1];
  const next = days.find((day) => day.ms === latest.ms + 86_400_000);
  return {
    observation: {
      stationId: `${basin.id}-debit`,
      river: basin.river,
      metric: "debit_model",
      level: latest.value === null ? null : Math.round(latest.value * 100) / 100,
      unit: "m3/s",
      thresholdSiaga: null,
      thresholdAwas: null,
      observedAt: new Date(latest.ms).toISOString(),
      sourceName: OPEN_METEO_FLOOD_SOURCE,
      dataOrigin: "model_debit_global",
    },
    series: observed.map((day) => day.value),
    nextDay: next?.value ?? null,
  };
}