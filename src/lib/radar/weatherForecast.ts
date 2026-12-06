import type { HazardType } from "@/lib/types/incident";

export interface WeatherForecastPoint {
  timeIso: string;
  labelWib: string;
  offsetLabel: string;
  tempC: number;
  rainMmH: number;
  precipProbPct: number;
  windKmh: number;
  windDirDeg: number;
  windDirCompass: string;
  cloudCoverPct: number;
  weatherLabel: string;
}

export interface WeatherForecastPayload {
  ok: true;
  mode: "live" | "simulation";
  status: "live" | "cached" | "offline" | "simulation";
  fetchedAt: string;
  sourceName: string;
  location: {
    lat: number;
    lng: number;
  };
  current: {
    tempC: number;
    humidityPct: number;
    rainMmH: number;
    windKmh: number;
    windDirDeg: number;
    windDirCompass: string;
    cloudCoverPct: number;
    weatherLabel: string;
  };
  hourly: WeatherForecastPoint[];
  fallbackReason?: string;
}

export function degToCompassId(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  const dirs = ["U", "TL", "T", "TG", "S", "BD", "B", "BL"] as const;
  return dirs[Math.round(normalized / 45) % 8] ?? "U";
}

export function describeWmoWeatherCodeId(code: number, rainMmH: number): string {
  if (code >= 95) return "Badai Petir";
  if (code >= 80 || rainMmH >= 15) return "Hujan Lebat";
  if (code >= 61 || rainMmH >= 2.5) return "Hujan Sedang";
  if (code >= 51 || rainMmH > 0.1) return "Gerimis / Hujan Ringan";
  if (code >= 45) return "Berkabut";
  if (code >= 3) return "Mendung Tebal";
  if (code >= 1) return "Berawan Sebagian";
  return "Cerah";
}

/**
 * Prakiraan cuaca & angin deterministik untuk Mode Simulasi (7 Desember 2026).
 * Tidak memakai new Date() / Math.random() dan tidak memanggil jaringan eksternal.
 */
export function buildSimulationWeatherForecast(options: {
  lat: number;
  lng: number;
  simClockHhmm?: string;
  hazard?: HazardType | null;
}): WeatherForecastPayload {
  const hhmm = options.simClockHhmm ?? "09:00";
  const hazard = options.hazard ?? null;

  if (hazard === "kekeringan") {
    const hourly: WeatherForecastPoint[] = [
      {
        timeIso: "2026-12-07T06:00:00+07:00",
        labelWib: "06:00 WIB",
        offsetLabel: "06:00",
        tempC: 27.4,
        rainMmH: 0,
        precipProbPct: 5,
        windKmh: 14,
        windDirDeg: 110,
        windDirCompass: "T",
        cloudCoverPct: 18,
        weatherLabel: "Cerah Kering",
      },
      {
        timeIso: "2026-12-07T09:00:00+07:00",
        labelWib: "09:00 WIB",
        offsetLabel: "09:00",
        tempC: 32.1,
        rainMmH: 0,
        precipProbPct: 5,
        windKmh: 18,
        windDirDeg: 105,
        windDirCompass: "T",
        cloudCoverPct: 14,
        weatherLabel: "Panas Kering",
      },
      {
        timeIso: "2026-12-07T13:20:00+07:00",
        labelWib: "13:20 WIB",
        offsetLabel: "13:20",
        tempC: 35.2,
        rainMmH: 0,
        precipProbPct: 0,
        windKmh: 22,
        windDirDeg: 115,
        windDirCompass: "TG",
        cloudCoverPct: 10,
        weatherLabel: "Kering Ekstrem",
      },
      {
        timeIso: "2026-12-07T18:00:00+07:00",
        labelWib: "18:00 WIB",
        offsetLabel: "18:00",
        tempC: 30.8,
        rainMmH: 0,
        precipProbPct: 5,
        windKmh: 16,
        windDirDeg: 120,
        windDirCompass: "TG",
        cloudCoverPct: 15,
        weatherLabel: "Cerah Berangin",
      },
      {
        timeIso: "2026-12-07T22:00:00+07:00",
        labelWib: "22:00 WIB",
        offsetLabel: "22:00",
        tempC: 27.9,
        rainMmH: 0,
        precipProbPct: 5,
        windKmh: 12,
        windDirDeg: 125,
        windDirCompass: "TG",
        cloudCoverPct: 12,
        weatherLabel: "Cerah Kering",
      },
    ];
    return {
      ok: true,
      mode: "simulation",
      status: "simulation",
      fetchedAt: "2026-12-07T09:00:00+07:00",
      sourceName: "Model Prakiraan Simulasi MDIS (SIMULASI)",
      location: { lat: options.lat, lng: options.lng },
      current: {
        tempC: 34.8,
        humidityPct: 38,
        rainMmH: 0,
        windKmh: 19,
        windDirDeg: 112,
        windDirCompass: "T",
        cloudCoverPct: 12,
        weatherLabel: "Kering Ekstrem (SIMULASI)",
      },
      hourly,
    };
  }

  const windBoost = hazard === "cuaca_ekstrem" ? 26 : 0;
  const hourly: WeatherForecastPoint[] = [
    {
      timeIso: "2026-12-07T05:45:00+07:00",
      labelWib: "05:45 WIB",
      offsetLabel: "05:45",
      tempC: 24.5,
      rainMmH: 12.4,
      precipProbPct: 78,
      windKmh: 14 + windBoost,
      windDirDeg: 235,
      windDirCompass: degToCompassId(235),
      cloudCoverPct: 82,
      weatherLabel: "Hujan Sedang",
    },
    {
      timeIso: "2026-12-07T09:00:00+07:00",
      labelWib: "09:00 WIB",
      offsetLabel: "09:00",
      tempC: 22.8,
      rainMmH: 44.0,
      precipProbPct: 96,
      windKmh: 28 + windBoost,
      windDirDeg: 295,
      windDirCompass: degToCompassId(295),
      cloudCoverPct: 98,
      weatherLabel: "Hujan Sangat Lebat (Merapi)",
    },
    {
      timeIso: "2026-12-07T11:30:00+07:00",
      labelWib: "11:30 WIB",
      offsetLabel: "11:30",
      tempC: 23.1,
      rainMmH: 36.2,
      precipProbPct: 94,
      windKmh: 31 + windBoost,
      windDirDeg: 280,
      windDirCompass: degToCompassId(280),
      cloudCoverPct: 95,
      weatherLabel: "Badai Konvektif",
    },
    {
      timeIso: "2026-12-07T13:20:00+07:00",
      labelWib: "13:20 WIB",
      offsetLabel: "13:20",
      tempC: 23.4,
      rainMmH: 41.0,
      precipProbPct: 95,
      windKmh: 33 + windBoost,
      windDirDeg: 268,
      windDirCompass: degToCompassId(268),
      cloudCoverPct: 96,
      weatherLabel: "Hujan Lebat (DAS Opak)",
    },
    {
      timeIso: "2026-12-07T18:00:00+07:00",
      labelWib: "18:00 WIB",
      offsetLabel: "18:00",
      tempC: 24.0,
      rainMmH: 18.5,
      precipProbPct: 80,
      windKmh: 19 + Math.round(windBoost * 0.6),
      windDirDeg: 240,
      windDirCompass: degToCompassId(240),
      cloudCoverPct: 84,
      weatherLabel: "Hujan Sedang",
    },
    {
      timeIso: "2026-12-07T22:00:00+07:00",
      labelWib: "22:00 WIB",
      offsetLabel: "22:00",
      tempC: 23.2,
      rainMmH: 4.2,
      precipProbPct: 45,
      windKmh: 11 + Math.round(windBoost * 0.3),
      windDirDeg: 205,
      windDirCompass: degToCompassId(205),
      cloudCoverPct: 62,
      weatherLabel: "Hujan Ringan Mereda",
    },
  ];

  const activePoint =
    hourly.find((p) => p.offsetLabel === hhmm) ??
    (hhmm >= "20:00"
      ? hourly[5]
      : hhmm >= "16:00"
        ? hourly[4]
        : hhmm >= "12:30"
          ? hourly[3]
          : hhmm >= "07:30"
            ? hourly[1]
            : hourly[0]);

  return {
    ok: true,
    mode: "simulation",
    status: "simulation",
    fetchedAt: activePoint.timeIso,
    sourceName: "Model Prakiraan Simulasi 7 Des 2026 (SIMULASI)",
    location: { lat: options.lat, lng: options.lng },
    current: {
      tempC: activePoint.tempC,
      humidityPct: activePoint.rainMmH >= 30 ? 93 : 84,
      rainMmH: activePoint.rainMmH,
      windKmh: activePoint.windKmh,
      windDirDeg: activePoint.windDirDeg,
      windDirCompass: activePoint.windDirCompass,
      cloudCoverPct: activePoint.cloudCoverPct,
      weatherLabel: activePoint.weatherLabel,
    },
    hourly,
  };
}
