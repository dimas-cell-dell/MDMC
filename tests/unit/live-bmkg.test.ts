import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { liveCache, worldEvents } from "@/db/schema";
import {
  clearBmkgMemoryCache,
  getBmkgLiveData,
} from "@/lib/live/bmkg";
import { GET } from "@/app/api/v1/live/bmkg/route";

const MOCK_AUTOGEMPA = {
  Infogempa: {
    gempa: {
      Tanggal: "07 Des 2026",
      Jam: "06:15:00 WIB",
      DateTime: "2026-12-06T23:15:00+00:00",
      Coordinates: "-8.45,110.28",
      Lintang: "8.45 LS",
      Bujur: "110.28 BT",
      Magnitude: "5.2",
      Kedalaman: "18 km",
      Wilayah: "Pusat gempa berada di laut 62 km BaratDaya Bantul",
      Potensi: "Tidak berpotensi tsunami",
      Dirasakan: "III Bantul, III Yogyakarta, II Sleman",
      Shakemap: "20261207061500.mmi.jpg",
    },
  },
};

const MOCK_DIRASAKAN = {
  Infogempa: {
    gempa: [
      MOCK_AUTOGEMPA.Infogempa.gempa,
      {
        Tanggal: "06 Des 2026",
        Jam: "21:10:00 WIB",
        DateTime: "2026-12-06T14:10:00+00:00",
        Coordinates: "-7.95,110.45",
        Lintang: "7.95 LS",
        Bujur: "110.45 BT",
        Magnitude: "3.8",
        Kedalaman: "12 km",
        Wilayah: "Pusat gempa berada di darat 15 km Tenggara Bantul",
        Potensi: "Gempa ini dirasakan untuk diteruskan pada masyarakat",
        Dirasakan: "II-III Gunungkidul, II Bantul",
      },
    ],
  },
};

function makeMockFetch(shouldFail: boolean) {
  return vi.fn(async (input: string | URL | Request): Promise<Response> => {
    if (shouldFail) {
      throw new Error("ENOTFOUND data.bmkg.go.id (simulasi luring)");
    }
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("autogempa.json")) {
      return new Response(JSON.stringify(MOCK_AUTOGEMPA), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("gempadirasakan.json")) {
      return new Response(JSON.stringify(MOCK_DIRASAKAN), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response("Not Found", { status: 404 });
  });
}

describe("Mode Pantau Live BMKG (/api/v1/live/bmkg)", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    clearBmkgMemoryCache();
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    await opsDb.delete(liveCache);
    await db.delete(worldEvents);
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("mengambil data resmi BMKG saat daring dan melayani dari cache selama 5 menit", async () => {
    const mockFetch = makeMockFetch(false);
    const nowMs = 1_765_000_000_000;

    const first = await getBmkgLiveData({
      fetchFn: mockFetch,
      nowMs: () => nowMs,
    });
    expect(first.source).toBe("live");
    expect(first.isOfflineFallback).toBe(false);
    expect(first.officialStatusLabel).toContain("Status Resmi");
    expect(first.officialStatusLabel).toContain("BMKG");
    expect(first.latest.magnitude).toBe("5.2");
    expect(first.feltList.length).toBe(2);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    // Panggilan kedua dalam rentang < 5 menit harus memakai cache
    const second = await getBmkgLiveData({
      fetchFn: mockFetch,
      nowMs: () => nowMs + 60_000,
    });
    expect(second.cached).toBe(true);
    expect(second.latest.magnitude).toBe("5.2");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("jatuh ke cache terakhir berlabel 'Cache Luring' saat fetch gagal setelah TTL kedaluwarsa", async () => {
    const okFetch = makeMockFetch(false);
    const t0 = 1_765_000_000_000;

    await getBmkgLiveData({ fetchFn: okFetch, nowMs: () => t0 });

    // Lewat 6 menit dan jaringan mati
    const failFetch = makeMockFetch(true);
    const fallback = await getBmkgLiveData({
      fetchFn: failFetch,
      nowMs: () => t0 + 6 * 60_000,
    });

    expect(fallback.source).toBe("cache");
    expect(fallback.isOfflineFallback).toBe(true);
    expect(fallback.statusLabel).toBe("Cache Luring");
    expect(fallback.latest.magnitude).toBe("5.2");
  });

  it("mengembalikan HTTP 200 dengan snapshot 'Cache Luring' saat cold-start luring dan tidak mencemari Mode Simulasi", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Network unreachable"));

    try {
      const req = new NextRequest("http://127.0.0.1:3000/api/v1/live/bmkg");
      const response = await GET(req);
      expect(response.status).toBe(200);

      const body = (await response.json()) as {
        ok: boolean;
        source: string;
        statusLabel: string;
        isOfflineFallback: boolean;
        officialStatusLabel: string;
        latest: { magnitude: string; wilayah: string };
        feltList: Array<{ magnitude: string }>;
      };

      expect(body.ok).toBe(true);
      expect(body.source).toBe("snapshot");
      expect(body.statusLabel).toBe("Cache Luring");
      expect(body.isOfflineFallback).toBe(true);
      expect(body.officialStatusLabel).toContain("Status Resmi");
      expect(body.latest.magnitude).toBeTruthy();
      expect(body.latest.wilayah).toBeTruthy();
      expect(body.feltList.length).toBeGreaterThan(0);

      // Pastikan Mode Live terisolasi dan tidak menulis ke world_events simulasi
      const { db } = await getReadyDb();
      const simEvents = await db.select().from(worldEvents);
      expect(simEvents).toHaveLength(0);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
