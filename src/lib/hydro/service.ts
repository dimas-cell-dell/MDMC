import type { MdisDb } from "@/db";
import { fetchBmkgNowcastIncidents } from "@/lib/live/bmkgNowcastSource";
import { fetchSourceWithConditionalCache } from "@/lib/live/singleFlight";
import { HYDRO_BASINS } from "./basins";
import { parseOpenMeteoFlood, parseOpenMeteoPrecip } from "./parsers";
import { recentObservations, saveHydroObservations } from "./store";
import { computeTrend } from "./trend";
import type { HydroBasin, HydroObservation, HydroOrigin, HydroTrend, HydroUnit } from "./types";

const OPEN_METEO_FORECAST = "https://api.open-meteo.com/v1/forecast";
const OPEN_METEO_FLOOD = "https://flood-api.open-meteo.com/v1/flood";
const HYDRO_TIMEOUT_MS = 6000;
const HYDRO_MIN_INTERVAL_MS = 10 * 60 * 1000;
const HEADERS = { accept: "application/json", "user-agent": "MDIS-MDMC/0.1 (HydroMonitor)" };

export type HydroDataStatus = "live" | "cached" | "tersimpan" | "tidak_tersedia";

export interface RainReading {
  h1: number | null;
  h3: number | null;
  h6: number | null;
  observedAt: string;
  trend3h: HydroTrend;
  origin: HydroOrigin;
  sourceName: string;
}

export interface DischargeReading {
  level: number | null;
  unit: HydroUnit;
  observedAt: string;
  trend: HydroTrend;
  nextDay: number | null;
  origin: HydroOrigin;
  sourceName: string;
}

export interface BasinHydroResult {
  basin: HydroBasin;
  rainStatus: HydroDataStatus;
  rain: RainReading | null;
  dischargeStatus: HydroDataStatus | "tidak_dipantau";
  discharge: DischargeReading | null;
}

export interface HydroServiceOptions {
  db?: MdisDb;
  fetchFn?: typeof fetch;
  nowMs?: () => number;
}

const RAIN_TREND = { absTolerance: 1 } as const;
const DISCHARGE_TREND = { absTolerance: 0.2 } as const;

function precipUrl(basin: HydroBasin): string {
  return `${OPEN_METEO_FORECAST}?latitude=${basin.rain.lat.toFixed(3)}&longitude=${basin.rain.lng.toFixed(3)}&hourly=precipitation&past_hours=8&forecast_hours=1&timezone=GMT`;
}

function floodUrl(point: { lat: number; lng: number }): string {
  return `${OPEN_METEO_FLOOD}?latitude=${point.lat.toFixed(3)}&longitude=${point.lng.toFixed(3)}&daily=river_discharge&past_days=5&forecast_days=2`;
}

async function persist(db: MdisDb | undefined, observations: readonly HydroObservation[], nowMs: number): Promise<void> {
  if (!db) return;
  try {
    await saveHydroObservations(db, observations, new Date(nowMs));
  } catch {
    // Penyimpanan riwayat bersifat best-effort: kegagalan DB tidak boleh membuat pemantauan dini hilang.
  }
}

async function loadRain(basin: HydroBasin, options: HydroServiceOptions, nowMs: number): Promise<{ status: HydroDataStatus; rain: RainReading | null }> {
  const result = await fetchSourceWithConditionalCache<unknown>({
    sourceKey: `hydro_precip_${basin.id}`,
    url: precipUrl(basin),
    headers: HEADERS,
    timeoutMs: HYDRO_TIMEOUT_MS,
    minIntervalMs: HYDRO_MIN_INTERVAL_MS,
    fetchFn: options.fetchFn,
    nowMs: options.nowMs,
    parseResponse: (res) => res.json(),
  });
  const parsed = result.value !== undefined ? parseOpenMeteoPrecip(result.value, basin, nowMs) : null;
  if (parsed) {
    await persist(options.db, parsed.observations, nowMs);
    const [h1, h3, h6] = parsed.observations;
    return {
      status: result.ok ? (result.notModified ? "cached" : "live") : "cached",
      rain: {
        h1: h1.level,
        h3: h3.level,
        h6: h6.level,
        observedAt: parsed.latestObservedAt,
        trend3h: computeTrend(parsed.series3h, RAIN_TREND),
        origin: "analisis_model",
        sourceName: h1.sourceName,
      },
    };
  }
  // Fallback luring: pembacaan tersimpan terakhir (tetap berlabel `tersimpan` dengan waktu aslinya).
  if (options.db) {
    try {
      const stationId = `${basin.id}-hujan`;
      const [r1, r3, r6] = await Promise.all(
        (["hujan_1j", "hujan_3j", "hujan_6j"] as const).map((metric) => recentObservations(options.db as MdisDb, stationId, metric, 6))
      );
      const last1 = r1[r1.length - 1];
      if (last1) {
        const at = last1.observedAt;
        const pick = (rows: HydroObservation[]) => rows.find((row) => row.observedAt === at)?.level ?? null;
        return {
          status: "tersimpan",
          rain: {
            h1: last1.level,
            h3: pick(r3),
            h6: pick(r6),
            observedAt: at,
            trend3h: computeTrend(r3.map((row) => row.level), RAIN_TREND),
            origin: "analisis_model",
            sourceName: last1.sourceName,
          },
        };
      }
    } catch {
      // jatuh ke tidak_tersedia
    }
  }
  return { status: "tidak_tersedia", rain: null };
}

async function loadDischarge(basin: HydroBasin, options: HydroServiceOptions, nowMs: number): Promise<{ status: HydroDataStatus | "tidak_dipantau"; discharge: DischargeReading | null }> {
  if (!basin.discharge) return { status: "tidak_dipantau", discharge: null };
  const result = await fetchSourceWithConditionalCache<unknown>({
    sourceKey: `hydro_flood_${basin.id}`,
    url: floodUrl(basin.discharge),
    headers: HEADERS,
    timeoutMs: HYDRO_TIMEOUT_MS,
    minIntervalMs: HYDRO_MIN_INTERVAL_MS,
    fetchFn: options.fetchFn,
    nowMs: options.nowMs,
    parseResponse: (res) => res.json(),
  });
  const parsed = result.value !== undefined ? parseOpenMeteoFlood(result.value, basin, nowMs) : null;
  if (parsed) {
    await persist(options.db, [parsed.observation], nowMs);
    return {
      status: result.ok ? (result.notModified ? "cached" : "live") : "cached",
      discharge: {
        level: parsed.observation.level,
        unit: "m3/s",
        observedAt: parsed.observation.observedAt,
        trend: computeTrend(parsed.series, DISCHARGE_TREND),
        nextDay: parsed.nextDay,
        origin: "model_debit_global",
        sourceName: parsed.observation.sourceName,
      },
    };
  }
  if (options.db) {
    try {
      const rows = await recentObservations(options.db, `${basin.id}-debit`, "debit_model", 6);
      const last = rows[rows.length - 1];
      if (last) {
        return {
          status: "tersimpan",
          discharge: {
            level: last.level,
            unit: "m3/s",
            observedAt: last.observedAt,
            trend: computeTrend(rows.map((row) => row.level), DISCHARGE_TREND),
            nextDay: null,
            origin: "model_debit_global",
            sourceName: last.sourceName,
          },
        };
      }
    } catch {
      // jatuh ke tidak_tersedia
    }
  }
  return { status: "tidak_tersedia", discharge: null };
}

/** Memuat pembacaan seluruh DAS prioritas secara paralel (tiap sumber terisolasi: satu gagal tidak menjatuhkan yang lain). */
export async function loadAllBasins(options: HydroServiceOptions = {}): Promise<BasinHydroResult[]> {
  const nowMs = (options.nowMs ?? (() => Date.now()))();
  return Promise.all(
    HYDRO_BASINS.map(async (basin) => {
      const [{ status: rainStatus, rain }, { status: dischargeStatus, discharge }] = await Promise.all([
        loadRain(basin, options, nowMs),
        loadDischarge(basin, options, nowMs),
      ]);
      return { basin, rainStatus, rain, dischargeStatus, discharge };
    })
  );
}

const DIY_REGENCIES = ["sleman", "bantul", "gunungkidul", "kulon progo", "kulonprogo", "yogyakarta"];

export interface OfficialAlertView {
  title: string;
  severity: string;
  occurredAt: string;
  officialStatus: string | null;
  sourceName: string;
}

export interface OfficialAlertsResult {
  status: "live" | "cached" | "offline";
  alerts: OfficialAlertView[];
}

/** Peringatan dini resmi BMKG (CAP nowcast) untuk DIY — hanya untuk kolom "Status Resmi". */
export async function loadOfficialAlerts(options: HydroServiceOptions = {}): Promise<OfficialAlertsResult> {
  try {
    const result = await fetchBmkgNowcastIncidents({ fetchFn: options.fetchFn, nowMs: options.nowMs, maxItems: 60 });
    const alerts = result.incidents
      .filter((incident) => {
        const hay = `${incident.provinceName ?? ""} ${incident.kabupatenNames.join(" ")} ${incident.title}`.toLowerCase();
        return hay.includes("yogyakarta") || DIY_REGENCIES.some((name) => incident.kabupatenNames.some((k) => k.toLowerCase().includes(name)));
      })
      .map((incident) => ({
        title: incident.title,
        severity: incident.severity,
        occurredAt: incident.occurredAt,
        officialStatus: incident.officialStatus,
        sourceName: incident.sourceName,
      }));
    return { status: result.status, alerts };
  } catch {
    return { status: "offline", alerts: [] };
  }
}