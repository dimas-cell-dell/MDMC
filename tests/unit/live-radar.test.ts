import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, resetGlobalDbForTests } from "@/db";
import { worldEvents } from "@/db/schema";
import {
  clearRadarMemoryCache,
  getLiveRadarData,
  RAINVIEWER_API_URL,
  type LiveRadarResponse,
} from "@/lib/live/radar";
import { GET } from "@/app/api/v1/live/radar/route";
import { clearWeatherCache, getLiveWeatherForecast } from "@/lib/live/weather";
import { buildSimulationWeatherForecast } from "@/lib/radar/weatherForecast";
import { estimateIncidentQuickIntel } from "@/lib/radar/commandHelpers";

const MOCK_RAINVIEWER_PAYLOAD = {
  version: "2.0",
  generated: 1765080000,
  host: "https://tilecache.rainviewer.com",
  radar: {
    past: [
      { time: 1765076400, path: "/v2/radar/1765076400" },
      { time: 1765077000, path: "/v2/radar/1765077000" },
      { time: 1765077600, path: "/v2/radar/1765077600" },
      { time: 1765078200, path: "/v2/radar/1765078200" },
      { time: 1765078800, path: "/v2/radar/1765078800" },
      { time: 1765079400, path: "/v2/radar/1765079400" },
      { time: 1765080000, path: "/v2/radar/1765080000" },
    ],
    nowcast: [
      { time: 1765080600, path: "/v2/radar/nowcast_1765080600" },
      { time: 1765081200, path: "/v2/radar/nowcast_1765081200" },
    ],
  },
};

describe("RUX-1 Proxy Radar Cuaca RainViewer (/api/v1/live/radar)", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    clearRadarMemoryCache();
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("mengembalikan frame radar terstruktur (past + nowcast) saat daring dan memakai cache 5 menit", async () => {
    const mockFetch = vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const url = typeof input === "string" ? input : input.toString();
      expect(url).toBe(RAINVIEWER_API_URL);
      return new Response(JSON.stringify(MOCK_RAINVIEWER_PAYLOAD), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const t0 = 1_765_080_000_000;
    const first = await getLiveRadarData({
      fetchFn: mockFetch,
      nowMs: () => t0,
    });

    expect(first.status).toBe("live");
    expect(first.host).toBe("https://tilecache.rainviewer.com");
    expect(first.fetchedAt).toBe(new Date(t0).toISOString());

    const pastFrames = first.frames.filter((f) => f.kind === "past");
    const nowcastFrames = first.frames.filter((f) => f.kind === "nowcast");
    // Mengambil 6 frame terakhir past + frame nowcast
    expect(pastFrames).toHaveLength(6);
    expect(nowcastFrames).toHaveLength(2);
    expect(first.frames).toHaveLength(8);

    for (const frame of first.frames) {
      expect(typeof frame.time).toBe("number");
      expect(frame.labelWib).toMatch(/^\d{2}:\d{2} WIB$/);
      expect(frame.tileUrl).toMatch(
        /^https:\/\/tilecache\.rainviewer\.com\/v2\/radar\/.+\/512\/\{z\}\/\{x\}\/\{y\}\/2\/1_1\.png$/
      );
    }
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Panggilan dalam rentang < 5 menit harus mengembalikan status 'cached' tanpa memanggil fetch lagi
    const second = await getLiveRadarData({
      fetchFn: mockFetch,
      nowMs: () => t0 + 120_000,
    });
    expect(second.status).toBe("cached");
    expect(second.frames).toHaveLength(8);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Panggilan dengan forceRefresh melewati cache
    const refreshed = await getLiveRadarData({
      fetchFn: mockFetch,
      nowMs: () => t0 + 125_000,
      forceRefresh: true,
    });
    expect(refreshed.status).toBe("live");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("mengembalikan fallback status 'offline' dan frames [] dengan HTTP 200 saat fetch RainViewer gagal", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("ENOTFOUND api.rainviewer.com"));

    try {
      const req = new NextRequest("http://127.0.0.1:3000/api/v1/live/radar");
      const res = await GET(req);
      expect(res.status).toBe(200);

      const body = (await res.json()) as LiveRadarResponse;
      expect(body.status).toBe("offline");
      expect(body.frames).toEqual([]);
      expect(body.host).toContain("rainviewer");
      expect(body.fetchedAt).toBeTruthy();

      // Pastikan tidak mencemari tabel simulasi world_events
      const { db } = await getReadyDb();
      const events = await db.select().from(worldEvents);
      expect(events).toHaveLength(0);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("endpoint GET /api/v1/live/radar mengembalikan HTTP 200 saat API RainViewer merespons HTTP 503", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("Service Unavailable", { status: 503 })
    );

    try {
      const req = new NextRequest("http://127.0.0.1:3000/api/v1/live/radar?refresh=1");
      const res = await GET(req);
      expect(res.status).toBe(200);

      const body = (await res.json()) as LiveRadarResponse;
      expect(body.status).toBe("offline");
      expect(body.frames).toEqual([]);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("menyediakan prakiraan cuaca Zoom Earth (Live Open-Meteo + fallback luring + Simulasi deterministik) & ringkasan cepat Lingkaran A", async () => {
    clearWeatherCache();

    // 1. Live Open-Meteo mock
    const mockWeatherFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          current: {
            time: "2026-12-07T09:00",
            temperature_2m: 29.4,
            relative_humidity_2m: 78,
            precipitation: 3.2,
            rain: 3.2,
            wind_speed_10m: 15,
            wind_direction_10m: 240,
            cloud_cover: 72,
            weather_code: 61,
          },
          hourly: {
            time: Array.from({ length: 30 }, (_, i) => {
              const day = i < 15 ? "07" : "08";
              const hh = String((9 + i) % 24).padStart(2, "0");
              return `2026-12-${day}T${hh}:00`;
            }),
            temperature_2m: Array.from({ length: 30 }, () => 28.5),
            precipitation: Array.from({ length: 30 }, (_, i) => (i === 1 ? 8.4 : 1.2)),
            precipitation_probability: Array.from({ length: 30 }, () => 65),
            wind_speed_10m: Array.from({ length: 30 }, () => 16),
            wind_direction_10m: Array.from({ length: 30 }, () => 245),
            cloud_cover: Array.from({ length: 30 }, () => 75),
            weather_code: Array.from({ length: 30 }, () => 61),
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const liveRes = await getLiveWeatherForecast({
      lat: -7.8014,
      lng: 110.3695,
      fetchFn: mockWeatherFetch,
      nowMs: () => 1_765_080_000_000,
    });
    expect(liveRes.ok).toBe(true);
    expect(liveRes.status).toBe("live");
    expect(liveRes.current.tempC).toBe(29.4);
    expect(liveRes.current.windDirCompass).toBe("BD");
    expect(liveRes.hourly.length).toBeGreaterThanOrEqual(6);

    // 2. Offline fallback aman (tidak throw)
    clearWeatherCache();
    const offlineRes = await getLiveWeatherForecast({
      lat: -7.8014,
      lng: 110.3695,
      fetchFn: vi.fn(async () => {
        throw new Error("ENOTFOUND");
      }),
      nowMs: () => 1_765_080_000_000,
    });
    expect(offlineRes.ok).toBe(true);
    expect(offlineRes.status).toBe("offline");
    expect(offlineRes.hourly.length).toBeGreaterThanOrEqual(5);

    // 3. Prakiraan Simulasi deterministik
    const simMerapi = buildSimulationWeatherForecast({
      lat: -7.621,
      lng: 110.448,
      simClockHhmm: "09:00",
      hazard: "lahar_dingin",
    });
    expect(simMerapi.current.rainMmH).toBe(44);
    expect(simMerapi.hourly.length).toBe(6);

    const simKering = buildSimulationWeatherForecast({
      lat: -8.105,
      lng: 110.618,
      simClockHhmm: "13:20",
      hazard: "kekeringan",
    });
    expect(simKering.current.rainMmH).toBe(0);

    // 4. Ringkasan cepat Lingkaran A (Dampak -> Posyan, Air Sphere, & Kelas)
    const quick = estimateIncidentQuickIntel({
      affected: 7002,
      displaced: 994,
      kalurahanCount: 8,
      kabupatenNames: ["Bantul"],
      hazard: "banjir",
      regionScope: "DIY",
    });
    expect(quick.posyanCount).toBe(4);
    expect(quick.waterLitersPerDay).toBe(994 * 15);
    expect(quick.estimatedClass).toBe("B");
  });
});
