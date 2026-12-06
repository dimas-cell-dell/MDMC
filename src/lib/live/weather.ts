import {
  degToCompassId,
  describeWmoWeatherCodeId,
  type WeatherForecastPayload,
  type WeatherForecastPoint,
} from "@/lib/radar/weatherForecast";

const OPEN_METEO_BASE = "https://api.open-meteo.com/v1/forecast";
const WEATHER_CACHE_TTL_MS = 5 * 60 * 1000;
const WEATHER_TIMEOUT_MS = 5000;

interface CachedWeatherEntry {
  fetchedAtMs: number;
  payload: WeatherForecastPayload;
}

const weatherCache = new Map<string, CachedWeatherEntry>();

export function clearWeatherCache(): void {
  weatherCache.clear();
}

interface RawOpenMeteoResponse {
  current?: {
    time?: string;
    temperature_2m?: number;
    relative_humidity_2m?: number;
    precipitation?: number;
    rain?: number;
    wind_speed_10m?: number;
    wind_direction_10m?: number;
    cloud_cover?: number;
    weather_code?: number;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: number[];
    precipitation?: number[];
    precipitation_probability?: number[];
    wind_speed_10m?: number[];
    wind_direction_10m?: number[];
    cloud_cover?: number[];
    weather_code?: number[];
  };
}

function buildOfflineFallbackWeather(
  lat: number,
  lng: number,
  nowIso: string,
  reason: string
): WeatherForecastPayload {
  const slots = [0, 3, 6, 9, 12, 18, 24];
  const hourly: WeatherForecastPoint[] = slots.map((offset) => ({
    timeIso: nowIso,
    labelWib: offset === 0 ? "Sekarang" : `+${offset} jam`,
    offsetLabel: offset === 0 ? "Kini" : `+${offset}j`,
    tempC: 28.0,
    rainMmH: 0,
    precipProbPct: 20,
    windKmh: 12,
    windDirDeg: 225,
    windDirCompass: "BD",
    cloudCoverPct: 50,
    weatherLabel: "Mode Luring (Cache)",
  }));

  return {
    ok: true,
    mode: "live",
    status: "offline",
    fetchedAt: nowIso,
    sourceName: "Open-Meteo (Fallback Luring)",
    location: { lat, lng },
    current: {
      tempC: 28.0,
      humidityPct: 76,
      rainMmH: 0,
      windKmh: 12,
      windDirDeg: 225,
      windDirCompass: "BD",
      cloudCoverPct: 50,
      weatherLabel: "Luring (Data Cuaca Tertunda)",
    },
    hourly,
    fallbackReason: reason,
  };
}

export async function getLiveWeatherForecast(options: {
  lat?: number;
  lng?: number;
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  forceRefresh?: boolean;
} = {}): Promise<WeatherForecastPayload> {
  const lat = Number.isFinite(options.lat) ? Number(options.lat) : -7.8014;
  const lng = Number.isFinite(options.lng) ? Number(options.lng) : 110.3695;
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const now = (options.nowMs ?? (() => Date.now()))();
  const nowIso = new Date(now).toISOString();

  const cacheKey = `${lat.toFixed(1)},${lng.toFixed(1)}`;
  const existing = weatherCache.get(cacheKey);
  if (
    !options.forceRefresh &&
    existing &&
    now - existing.fetchedAtMs < WEATHER_CACHE_TTL_MS
  ) {
    return {
      ...existing.payload,
      status: "cached",
    };
  }

  const url =
    `${OPEN_METEO_BASE}?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    "&current=temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m,wind_direction_10m,cloud_cover,weather_code" +
    "&hourly=temperature_2m,precipitation,precipitation_probability,wind_speed_10m,wind_direction_10m,cloud_cover,weather_code" +
    "&forecast_days=2&timezone=Asia%2FJakarta";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS);

  try {
    const res = await fetchFn(url, {
      signal: controller.signal,
      headers: {
        accept: "application/json",
        "user-agent": "MDIS-MDMC/0.1 (LiveWeather)",
      },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const raw = (await res.json()) as RawOpenMeteoResponse;
    const cur = raw.current ?? {};
    const curRain = Number(cur.rain ?? cur.precipitation ?? 0);
    const curWindDir = Number(cur.wind_direction_10m ?? 225);
    const curCode = Number(cur.weather_code ?? 0);

    const times = raw.hourly?.time ?? [];
    const curTimePrefix = typeof cur.time === "string" ? cur.time.slice(0, 13) : "";
    let startIdx = times.findIndex((t) => t.startsWith(curTimePrefix));
    if (startIdx < 0) startIdx = 0;

    // Pilih 8 titik prakiraan Zoom Earth-style: Kini, +1j, +2j, +3j, +6j, +9j, +12j, +24j
    const offsets = [0, 1, 2, 3, 6, 9, 12, 24];
    const hourly: WeatherForecastPoint[] = [];

    for (const offset of offsets) {
      const idx = startIdx + offset;
      const tStr = times[idx];
      if (!tStr) continue;
      const hhmm = tStr.slice(11, 16) || "00:00";
      const rainVal = Number(raw.hourly?.precipitation?.[idx] ?? 0);
      const dirVal = Number(raw.hourly?.wind_direction_10m?.[idx] ?? curWindDir);
      const codeVal = Number(raw.hourly?.weather_code?.[idx] ?? curCode);
      hourly.push({
        timeIso: `${tStr}:00+07:00`,
        labelWib: `${hhmm} WIB`,
        offsetLabel: offset === 0 ? "Kini" : `+${offset}j`,
        tempC: Number(Number(raw.hourly?.temperature_2m?.[idx] ?? cur.temperature_2m ?? 28).toFixed(1)),
        rainMmH: Number(rainVal.toFixed(1)),
        precipProbPct: Math.round(Number(raw.hourly?.precipitation_probability?.[idx] ?? 0)),
        windKmh: Math.round(Number(raw.hourly?.wind_speed_10m?.[idx] ?? cur.wind_speed_10m ?? 10)),
        windDirDeg: Math.round(dirVal),
        windDirCompass: degToCompassId(dirVal),
        cloudCoverPct: Math.round(Number(raw.hourly?.cloud_cover?.[idx] ?? cur.cloud_cover ?? 40)),
        weatherLabel: describeWmoWeatherCodeId(codeVal, rainVal),
      });
    }

    const payload: WeatherForecastPayload = {
      ok: true,
      mode: "live",
      status: "live",
      fetchedAt: nowIso,
      sourceName: "Open-Meteo ECMWF/GFS Live",
      location: { lat, lng },
      current: {
        tempC: Number(Number(cur.temperature_2m ?? 28).toFixed(1)),
        humidityPct: Math.round(Number(cur.relative_humidity_2m ?? 75)),
        rainMmH: Number(curRain.toFixed(1)),
        windKmh: Math.round(Number(cur.wind_speed_10m ?? 10)),
        windDirDeg: Math.round(curWindDir),
        windDirCompass: degToCompassId(curWindDir),
        cloudCoverPct: Math.round(Number(cur.cloud_cover ?? 40)),
        weatherLabel: describeWmoWeatherCodeId(curCode, curRain),
      },
      hourly,
    };

    weatherCache.set(cacheKey, { fetchedAtMs: now, payload });
    return payload;
  } catch (err: unknown) {
    const reason =
      err instanceof Error ? err.message : "Gagal menghubungi layanan prakiraan cuaca";
    if (existing) {
      return {
        ...existing.payload,
        status: "cached",
        fallbackReason: reason,
      };
    }
    return buildOfflineFallbackWeather(lat, lng, nowIso, reason);
  } finally {
    clearTimeout(timer);
  }
}
