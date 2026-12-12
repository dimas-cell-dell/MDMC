import {
  clearConditionalSourceCache,
  fetchSourceWithConditionalCache,
  type LiveSourceStatusEntry,
} from "@/lib/live/singleFlight";

export const AIR_QUALITY_CACHE_TTL_MS = 15 * 60 * 1000; // 15 menit
const AIR_QUALITY_TIMEOUT_MS = 6000;

export type IspuCategory =
  | "Baik"
  | "Sedang"
  | "Tidak Sehat"
  | "Sangat Tidak Sehat"
  | "Berbahaya";

export type AirQualityRange = "24H" | "7D" | "30D";

export interface PollutantReadings {
  pm25: number;
  pm10: number;
  co?: number;
  no2?: number;
  so2?: number;
  o3?: number;
}

export interface IspuEvaluation {
  score: number;
  category: IspuCategory;
  dominantPollutant: "PM2.5" | "PM10" | "CO" | "NO2" | "SO2" | "O3";
  colorHex: string;
  textColorHex: string;
  healthAdvice: string;
  mdmcLogisticsNote: string;
}

export interface AirQualitySeriesPoint {
  label: string;
  timestamp: string;
  pm25: number;
  pm10: number;
  ispu: number;
}

export interface AirQualityReport {
  ok: true;
  source: "open_meteo" | "offline_snapshot";
  isOfflineFallback: boolean;
  locationLabel: string;
  lat: number;
  lng: number;
  range: AirQualityRange;
  fetchedAt: string;
  readings: {
    pm25: number;
    pm10: number;
    co: number;
    no2: number;
    so2: number;
    o3: number;
  };
  ispu: IspuEvaluation;
  series: AirQualitySeriesPoint[];
  sourceStatus: LiveSourceStatusEntry;
  notice: string;
}

interface Breakpoint {
  cLow: number;
  cHigh: number;
  iLow: number;
  iHigh: number;
}

// Breakpoint ISPU Indonesia (Permen LHK No. 14 Tahun 2020)
const PM25_BREAKPOINTS: readonly Breakpoint[] = [
  { cLow: 0, cHigh: 15.5, iLow: 0, iHigh: 50 },
  { cLow: 15.5, cHigh: 55.4, iLow: 51, iHigh: 100 },
  { cLow: 55.4, cHigh: 150.4, iLow: 101, iHigh: 200 },
  { cLow: 150.4, cHigh: 250.4, iLow: 201, iHigh: 300 },
  { cLow: 250.4, cHigh: 500, iLow: 301, iHigh: 500 },
];

const PM10_BREAKPOINTS: readonly Breakpoint[] = [
  { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50 },
  { cLow: 50, cHigh: 150, iLow: 51, iHigh: 100 },
  { cLow: 150, cHigh: 350, iLow: 101, iHigh: 200 },
  { cLow: 350, cHigh: 420, iLow: 201, iHigh: 300 },
  { cLow: 420, cHigh: 600, iLow: 301, iHigh: 500 },
];

const NO2_BREAKPOINTS: readonly Breakpoint[] = [
  { cLow: 0, cHigh: 80, iLow: 0, iHigh: 50 },
  { cLow: 80, cHigh: 200, iLow: 51, iHigh: 100 },
  { cLow: 200, cHigh: 1130, iLow: 101, iHigh: 200 },
  { cLow: 1130, cHigh: 2260, iLow: 201, iHigh: 300 },
  { cLow: 2260, cHigh: 3000, iLow: 301, iHigh: 500 },
];

const SO2_BREAKPOINTS: readonly Breakpoint[] = [
  { cLow: 0, cHigh: 52, iLow: 0, iHigh: 50 },
  { cLow: 52, cHigh: 180, iLow: 51, iHigh: 100 },
  { cLow: 180, cHigh: 400, iLow: 101, iHigh: 200 },
  { cLow: 400, cHigh: 800, iLow: 201, iHigh: 300 },
  { cLow: 800, cHigh: 1200, iLow: 301, iHigh: 500 },
];

const O3_BREAKPOINTS: readonly Breakpoint[] = [
  { cLow: 0, cHigh: 120, iLow: 0, iHigh: 50 },
  { cLow: 120, cHigh: 235, iLow: 51, iHigh: 100 },
  { cLow: 235, cHigh: 400, iLow: 101, iHigh: 200 },
  { cLow: 400, cHigh: 800, iLow: 201, iHigh: 300 },
  { cLow: 800, cHigh: 1000, iLow: 301, iHigh: 500 },
];

const CO_BREAKPOINTS: readonly Breakpoint[] = [
  { cLow: 0, cHigh: 4000, iLow: 0, iHigh: 50 },
  { cLow: 4000, cHigh: 8000, iLow: 51, iHigh: 100 },
  { cLow: 8000, cHigh: 15000, iLow: 101, iHigh: 200 },
  { cLow: 15000, cHigh: 30000, iLow: 201, iHigh: 300 },
  { cLow: 30000, cHigh: 45000, iLow: 301, iHigh: 500 },
];

function computeSubIndex(value: number, breakpoints: readonly Breakpoint[]): number {
  const safeVal = Math.max(0, Number.isFinite(value) ? value : 0);
  for (const bp of breakpoints) {
    if (safeVal <= bp.cHigh) {
      const span = Math.max(0.0001, bp.cHigh - bp.cLow);
      const ratio = (safeVal - bp.cLow) / span;
      return Math.round(bp.iLow + ratio * (bp.iHigh - bp.iLow));
    }
  }
  const last = breakpoints[breakpoints.length - 1];
  return Math.min(500, Math.round(last.iHigh + (safeVal - last.cHigh) * 0.2));
}

export function classifyIspuScore(score: number): {
  category: IspuCategory;
  colorHex: string;
  textColorHex: string;
  healthAdvice: string;
  mdmcLogisticsNote: string;
} {
  if (score <= 50) {
    return {
      category: "Baik",
      colorHex: "#22c55e",
      textColorHex: "#052e16",
      healthAdvice:
        "Kualitas udara baik dan aman untuk aktivitas lapangan maupun evakuasi terbuka.",
      mdmcLogisticsNote: "Pemantauan rutin; belum ada kebutuhan mendesak Masker N95.",
    };
  }
  if (score <= 100) {
    return {
      category: "Sedang",
      colorHex: "#3b82f6",
      textColorHex: "#ffffff",
      healthAdvice:
        "Kualitas udara masih dapat diterima; kelompok rentan (lansia, balita, penderita asma) disarankan mengurangi aktivitas berat di luar ruangan.",
      mdmcLogisticsNote:
        "Siagakan stok masker medis/N95 untuk posko wilayah rawan kabut asap atau hujan abu.",
    };
  }
  if (score <= 200) {
    return {
      category: "Tidak Sehat",
      colorHex: "#f59e0b",
      textColorHex: "#111827",
      healthAdvice:
        "Udara tidak sehat bagi kelompok rentan dan relawan lapangan. Wajib gunakan Masker N95 dan kurangi paparan luar ruangan.",
      mdmcLogisticsNote:
        "Prioritaskan distribusi Masker N95 & layanan pemeriksaan ISPA di Posyan.",
    };
  }
  if (score <= 300) {
    return {
      category: "Sangat Tidak Sehat",
      colorHex: "#ef4444",
      textColorHex: "#ffffff",
      healthAdvice:
        "Risiko kesehatan meningkat tajam (Karhutla/abu vulkanik tebal). Seluruh warga & relawan wajib memakai Masker N95 dan mengakses ruang aman bebas asap.",
      mdmcLogisticsNote:
        "Aktifkan distribusi darurat Masker N95, Rumah Singgah Oksigen, & dukungan Oksigen ISPA RS PKU/MDMC.",
    };
  }
  return {
    category: "Berbahaya",
    colorHex: "#18181b",
    textColorHex: "#ffffff",
    healthAdvice:
      "Kondisi darurat polusi ekstrem (Berbahaya). Hentikan aktivitas luar ruangan, gunakan Masker N95/respirator, dan siagakan Oksigen ISPA untuk kelompok rentan.",
    mdmcLogisticsNote:
      "Kerah darurat Masker N95, konsentrator/tabung Oksigen ISPA, dan evakuasi kelompok rentan ke ruang berfiltrasi.",
  };
}

export function computeIndonesiaIspu(readings: PollutantReadings): IspuEvaluation {
  const candidates: Array<{
    key: IspuEvaluation["dominantPollutant"];
    score: number;
  }> = [
    { key: "PM2.5", score: computeSubIndex(readings.pm25, PM25_BREAKPOINTS) },
    { key: "PM10", score: computeSubIndex(readings.pm10, PM10_BREAKPOINTS) },
    { key: "CO", score: computeSubIndex(readings.co ?? 0, CO_BREAKPOINTS) },
    { key: "NO2", score: computeSubIndex(readings.no2 ?? 0, NO2_BREAKPOINTS) },
    { key: "SO2", score: computeSubIndex(readings.so2 ?? 0, SO2_BREAKPOINTS) },
    { key: "O3", score: computeSubIndex(readings.o3 ?? 0, O3_BREAKPOINTS) },
  ];

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];
  const meta = classifyIspuScore(top.score);

  return {
    score: top.score,
    dominantPollutant: top.key,
    ...meta,
  };
}

interface RawOpenMeteoAirQuality {
  latitude?: number;
  longitude?: number;
  current?: {
    time?: string;
    pm2_5?: number | null;
    pm10?: number | null;
    carbon_monoxide?: number | null;
    nitrogen_dioxide?: number | null;
    sulphur_dioxide?: number | null;
    ozone?: number | null;
  };
  hourly?: {
    time?: string[];
    pm2_5?: Array<number | null>;
    pm10?: Array<number | null>;
  };
}

interface AirQualityMemoryEntry {
  fetchedAtMs: number;
  report: AirQualityReport;
}

const airQualityMemoryCache = new Map<string, AirQualityMemoryEntry>();

export function clearAirQualityCache(): void {
  airQualityMemoryCache.clear();
  clearConditionalSourceCache(["open_meteo_air_quality"]);
}

function buildOfflineSeries(
  range: AirQualityRange,
  nowMs: number
): AirQualitySeriesPoint[] {
  const count = range === "24H" ? 12 : range === "7D" ? 7 : 30;
  const stepMs = range === "24H" ? 2 * 3_600_000 : 24 * 3_600_000;
  const out: AirQualitySeriesPoint[] = [];

  for (let i = count - 1; i >= 0; i -= 1) {
    const ts = new Date(nowMs - i * stepMs);
    const wave = ((count - i) % 5) * 2.5;
    const pm25 = Number((18 + wave).toFixed(1));
    const pm10 = Number((34 + wave * 1.4).toFixed(1));
    const ispu = computeIndonesiaIspu({ pm25, pm10 }).score;
    const label =
      range === "24H"
        ? `${String(ts.getUTCHours()).padStart(2, "0")}:00`
        : `${String(ts.getUTCDate()).padStart(2, "0")}/${String(
            ts.getUTCMonth() + 1
          ).padStart(2, "0")}`;
    out.push({
      label,
      timestamp: ts.toISOString(),
      pm25,
      pm10,
      ispu,
    });
  }
  return out;
}

function buildSeriesFromHourly(
  hourly: RawOpenMeteoAirQuality["hourly"],
  range: AirQualityRange,
  nowMs: number
): AirQualitySeriesPoint[] {
  const times = hourly?.time ?? [];
  const pm25Arr = hourly?.pm2_5 ?? [];
  const pm10Arr = hourly?.pm10 ?? [];
  if (times.length === 0) {
    return buildOfflineSeries(range, nowMs);
  }

  if (range === "24H") {
    const startIdx = Math.max(0, times.length - 24);
    const points: AirQualitySeriesPoint[] = [];
    for (let i = startIdx; i < times.length; i += 1) {
      const ts = times[i] ?? "";
      const pm25 = Number(pm25Arr[i] ?? 0);
      const pm10 = Number(pm10Arr[i] ?? 0);
      const ispu = computeIndonesiaIspu({ pm25, pm10 }).score;
      points.push({
        label: ts.slice(11, 16) || ts,
        timestamp: ts,
        pm25: Number(pm25.toFixed(1)),
        pm10: Number(pm10.toFixed(1)),
        ispu,
      });
    }
    return points;
  }

  // Agregasi per hari untuk 7D / 30D (ambil nilai maksimum harian ISPU & rata-rata PM)
  const dayBuckets = new Map<
    string,
    { pm25Sum: number; pm10Sum: number; count: number; maxIspu: number; lastTs: string }
  >();
  for (let i = 0; i < times.length; i += 1) {
    const ts = times[i] ?? "";
    const dayKey = ts.slice(0, 10);
    if (!dayKey) continue;
    const pm25 = Number(pm25Arr[i] ?? 0);
    const pm10 = Number(pm10Arr[i] ?? 0);
    const ispu = computeIndonesiaIspu({ pm25, pm10 }).score;
    const cur = dayBuckets.get(dayKey) ?? {
      pm25Sum: 0,
      pm10Sum: 0,
      count: 0,
      maxIspu: 0,
      lastTs: ts,
    };
    cur.pm25Sum += pm25;
    cur.pm10Sum += pm10;
    cur.count += 1;
    cur.maxIspu = Math.max(cur.maxIspu, ispu);
    cur.lastTs = ts;
    dayBuckets.set(dayKey, cur);
  }

  const maxDays = range === "7D" ? 7 : 30;
  return Array.from(dayBuckets.entries())
    .slice(-maxDays)
    .map(([dayKey, agg]) => ({
      label: `${dayKey.slice(8, 10)}/${dayKey.slice(5, 7)}`,
      timestamp: agg.lastTs,
      pm25: Number((agg.pm25Sum / Math.max(1, agg.count)).toFixed(1)),
      pm10: Number((agg.pm10Sum / Math.max(1, agg.count)).toFixed(1)),
      ispu: agg.maxIspu,
    }));
}

export async function getAirQualityReport(options: {
  lat?: number;
  lng?: number;
  locationLabel?: string;
  range?: AirQualityRange;
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  forceRefresh?: boolean;
} = {}): Promise<AirQualityReport> {
  const lat = Number.isFinite(options.lat) ? Number(options.lat) : -7.7956;
  const lng = Number.isFinite(options.lng) ? Number(options.lng) : 110.3695;
  const range: AirQualityRange = options.range ?? "24H";
  const locationLabel = options.locationLabel?.trim() || "Yogyakarta (DIY)";
  const now = (options.nowMs ?? (() => Date.now()))();

  const cacheKey = `${lat.toFixed(2)}:${lng.toFixed(2)}:${range}`;
  const cached = airQualityMemoryCache.get(cacheKey);
  if (
    !options.forceRefresh &&
    cached &&
    now - cached.fetchedAtMs < AIR_QUALITY_CACHE_TTL_MS
  ) {
    return cached.report;
  }

  const pastDays = range === "30D" ? 30 : range === "7D" ? 7 : 1;
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(
    4
  )}&longitude=${lng.toFixed(
    4
  )}&current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone&hourly=pm10,pm2_5&past_days=${pastDays}&forecast_days=1&timezone=Asia%2FJakarta`;

  const res = await fetchSourceWithConditionalCache<RawOpenMeteoAirQuality>({
    sourceKey: "open_meteo_air_quality",
    url,
    headers: {
      accept: "application/json",
      "user-agent": "MDIS-MDMC/0.1 (AirQualityMonitor)",
    },
    timeoutMs: AIR_QUALITY_TIMEOUT_MS,
    fetchFn: options.fetchFn,
    nowMs: () => now,
    parseResponse: async (r) => (await r.json()) as RawOpenMeteoAirQuality,
  });

  if (res.ok && res.value?.current) {
    const cur = res.value.current;
    const readings = {
      pm25: Number((cur.pm2_5 ?? 0).toFixed(1)),
      pm10: Number((cur.pm10 ?? 0).toFixed(1)),
      co: Number((cur.carbon_monoxide ?? 0).toFixed(1)),
      no2: Number((cur.nitrogen_dioxide ?? 0).toFixed(1)),
      so2: Number((cur.sulphur_dioxide ?? 0).toFixed(1)),
      o3: Number((cur.ozone ?? 0).toFixed(1)),
    };
    const ispu = computeIndonesiaIspu(readings);
    const series = buildSeriesFromHourly(res.value.hourly, range, now);

    const report: AirQualityReport = {
      ok: true,
      source: "open_meteo",
      isOfflineFallback: false,
      locationLabel,
      lat,
      lng,
      range,
      fetchedAt: new Date(now).toISOString(),
      readings,
      ispu,
      series,
      sourceStatus: res.health,
      notice:
        "Data kualitas udara dari Open-Meteo Air Quality API dikonversi ke skala ISPU Indonesia (Permen LHK No. 14/2020).",
    };
    airQualityMemoryCache.set(cacheKey, { fetchedAtMs: now, report });
    return report;
  }

  // Fallback luring aman (tidak pernah HTTP 500)
  const fallbackReadings = {
    pm25: 22.4,
    pm10: 41.0,
    co: 310,
    no2: 14.5,
    so2: 6.2,
    o3: 48.0,
  };
  return {
    ok: true,
    source: "offline_snapshot",
    isOfflineFallback: true,
    locationLabel,
    lat,
    lng,
    range,
    fetchedAt: new Date(now).toISOString(),
    readings: fallbackReadings,
    ispu: computeIndonesiaIspu(fallbackReadings),
    series: buildOfflineSeries(range, now),
    sourceStatus: res.health,
    notice:
      "Snapshot Luring — Koneksi Open-Meteo Air Quality tidak tersedia; menampilkan data rujukan luring.",
  };
}
