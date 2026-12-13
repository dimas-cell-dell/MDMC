import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { liveCache, worldEvents } from "@/db/schema";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import {
  LIVE_FORCE_COOLDOWN_MS,
  LIVE_REFRESH_TTL_MS,
  SingleFlightController,
  clearConditionalSourceCache,
} from "@/lib/live/singleFlight";
import {
  aggregateLiveIncidents,
  clearLiveAggregatorCache,
  type LiveRefreshMeta,
} from "@/lib/live/aggregator";
import { GET as liveIncidentsGet } from "@/app/api/v1/live/incidents/route";

const T0 = Date.parse("2026-12-07T06:00:00.000Z");

const QUAKE_1 = {
  Tanggal: "07 Des 2026",
  Jam: "12:50:00 WIB",
  DateTime: "2026-12-07T05:50:00+00:00",
  Coordinates: "-8.45,110.28",
  Lintang: "8.45 LS",
  Bujur: "110.28 BT",
  Magnitude: "5.2",
  Kedalaman: "18 km",
  Wilayah: "Pusat gempa berada di laut 62 km BaratDaya Bantul",
  Potensi: "Tidak berpotensi tsunami",
  Dirasakan: "III Bantul, III Yogyakarta",
};

const QUAKE_2 = {
  Tanggal: "07 Des 2026",
  Jam: "13:00:30 WIB",
  DateTime: "2026-12-07T06:00:30+00:00",
  Coordinates: "-8.25,110.62",
  Lintang: "8.25 LS",
  Bujur: "110.62 BT",
  Magnitude: "5.8",
  Kedalaman: "14 km",
  Wilayah: "Pusat gempa berada di laut 48 km Selatan Gunungkidul",
  Potensi: "Tidak berpotensi tsunami",
  Dirasakan: "IV Gunungkidul, III Bantul, III Sleman",
};

const MOCK_ANTARA_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>ANTARA Yogyakarta</title>
    <item>
      <title><![CDATA[Banjir merendam permukiman Kali Code Kota Yogyakarta, 120 warga mengungsi - ANTARA Yogyakarta]]></title>
      <link>https://jogja.antaranews.com/berita/banjir-code-n14</link>
      <pubDate>Mon, 07 Dec 2026 05:30:00 GMT</pubDate>
      <description><![CDATA[Luapan Kali Code merendam 40 rumah warga di Cokrodiningratan Kota Yogyakarta.]]></description>
      <source url="https://jogja.antaranews.com">ANTARA Yogyakarta</source>
    </item>
  </channel>
</rss>`;

const MOCK_GOOGLE_DIY_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Google News DIY</title>
    <item>
      <title><![CDATA[Longsor menerjang Samigaluh Kulon Progo, 6 rumah rusak dan akses jalan terputus - DetikJogja]]></title>
      <link>https://detik.com/jogja/longsor-samigaluh-n14</link>
      <pubDate>Mon, 07 Dec 2026 05:25:00 GMT</pubDate>
      <description><![CDATA[Tebing longsor menutup jalan utama Samigaluh Kulon Progo akibat hujan deras.]]></description>
      <source url="https://detik.com">DetikJogja</source>
    </item>
  </channel>
</rss>`;

function getHeaderCaseInsensitive(
  init: RequestInit | undefined,
  name: string
): string | null {
  if (!init?.headers) return null;
  if (init.headers instanceof Headers) {
    return init.headers.get(name);
  }
  if (Array.isArray(init.headers)) {
    const found = init.headers.find(
      ([k]) => k.toLowerCase() === name.toLowerCase()
    );
    return found ? found[1] : null;
  }
  const record = init.headers as Record<string, string>;
  for (const [k, v] of Object.entries(record)) {
    if (k.toLowerCase() === name.toLowerCase()) {
      return v;
    }
  }
  return null;
}

describe("N14-2 — Backend 60s Cache, Single-Flight, ETag 304, Per-Source Backoff, & Force Cooldown", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    clearBmkgMemoryCache();
    clearConditionalSourceCache();
    clearLiveAggregatorCache();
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

  it("Single-Flight: 5 panggilan paralel saat cache kosong hanya memicu 1 kali siklus fetch ke sumber eksternal", async () => {
    expect(LIVE_REFRESH_TTL_MS).toBe(60_000);
    expect(LIVE_FORCE_COOLDOWN_MS).toBe(15_000);

    // Uji unit SingleFlightController secara langsung
    const sf = new SingleFlightController();
    let execCount = 0;
    const directResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        sf.run("test-key", async () => {
          execCount += 1;
          await new Promise((r) => setTimeout(r, 15));
          return "shared-value";
        })
      )
    );
    expect(execCount).toBe(1);
    expect(directResults).toEqual([
      "shared-value",
      "shared-value",
      "shared-value",
      "shared-value",
      "shared-value",
    ]);

    // Uji integrasi pada aggregateLiveIncidents: 5 panggilan paralel
    const hitCountByUrl = new Map<string, number>();
    const mockFetch = vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const url = typeof input === "string" ? input : input.toString();
      hitCountByUrl.set(url, (hitCountByUrl.get(url) ?? 0) + 1);
      await new Promise((r) => setTimeout(r, 20));

      if (url.includes("autogempa.json")) {
        return new Response(
          JSON.stringify({ Infogempa: { gempa: QUAKE_1 } }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("gempadirasakan.json")) {
        return new Response(
          JSON.stringify({ Infogempa: { gempa: [QUAKE_1] } }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("jogja.antaranews.com/rss/terkini.xml")) {
        return new Response(MOCK_ANTARA_RSS, {
          status: 200,
          headers: { "content-type": "application/rss+xml" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        aggregateLiveIncidents({ sim: db, ops: opsDb }, {
          fetchFn: mockFetch,
          nowMs: () => T0,
        })
      )
    );

    // Setiap URL sumber eksternal hanya dipanggil tepat 1 kali meskipun ada 5 request bersamaan!
    for (const [url, count] of hitCountByUrl.entries()) {
      expect(count, `URL ${url} seharusnya hanya dipanggil 1x oleh Single-Flight`).toBe(1);
    }

    for (const res of responses) {
      expect(res.ok).toBe(true);
      expect(res.refreshMeta).toBeDefined();
      expect(res.refreshMeta.refreshIntervalSec).toBe(60);
      expect(res.refreshMeta.fetchedAt).toBe(new Date(T0).toISOString());
      expect(res.refreshMeta.nextRefreshAt).toBe(
        new Date(T0 + 60_000).toISOString()
      );
      expect(res.incidents.some((i) => i.sourceType === "BMKG")).toBe(true);
    }
  });

  it("Conditional GET (ETag / If-Modified-Since): respons 304 Not Modified mempertahankan cache lama dan mencatat status 'cached_304'", async () => {
    let cycle = 1;
    const seenIfNoneMatch = new Map<string, string | null>();
    const seenIfModifiedSince = new Map<string, string | null>();

    const mockFetch = vi.fn(
      async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
        const url = typeof input === "string" ? input : input.toString();
        const inm = getHeaderCaseInsensitive(init, "if-none-match");
        const ims = getHeaderCaseInsensitive(init, "if-modified-since");

        if (cycle === 2) {
          seenIfNoneMatch.set(url, inm);
          seenIfModifiedSince.set(url, ims);
        }

        if (url.includes("autogempa.json")) {
          if (cycle === 2 && inm === '"bmkg-auto-v1"') {
            return new Response(null, { status: 304 });
          }
          return new Response(
            JSON.stringify({ Infogempa: { gempa: QUAKE_1 } }),
            {
              status: 200,
              headers: {
                "content-type": "application/json",
                etag: '"bmkg-auto-v1"',
                "last-modified": "Mon, 07 Dec 2026 05:50:00 GMT",
              },
            }
          );
        }
        if (url.includes("gempadirasakan.json")) {
          if (cycle === 2 && inm === '"bmkg-felt-v1"') {
            return new Response(null, { status: 304 });
          }
          return new Response(
            JSON.stringify({ Infogempa: { gempa: [QUAKE_1] } }),
            {
              status: 200,
              headers: {
                "content-type": "application/json",
                etag: '"bmkg-felt-v1"',
                "last-modified": "Mon, 07 Dec 2026 05:50:00 GMT",
              },
            }
          );
        }
        if (url.includes("jogja.antaranews.com/rss/terkini.xml")) {
          if (
            cycle === 2 &&
            inm === '"antara-jogja-v1"' &&
            ims === "Mon, 07 Dec 2026 05:30:00 GMT"
          ) {
            return new Response(null, { status: 304 });
          }
          return new Response(MOCK_ANTARA_RSS, {
            status: 200,
            headers: {
              "content-type": "application/rss+xml",
              etag: '"antara-jogja-v1"',
              "last-modified": "Mon, 07 Dec 2026 05:30:00 GMT",
            },
          });
        }
        return new Response("Not Found", { status: 404 });
      }
    );

    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();

    // Siklus 1 (t = 0): 200 OK menyimpan ETag & Last-Modified
    const first = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => T0,
    });
    expect(first.refreshMeta.sourcesStatus.bmkg_autogempa?.status).toBe("ok");
    expect(first.refreshMeta.sourcesStatus.antara_jogja_terkini?.status).toBe("ok");
    expect(first.incidents.some((i) => /kali code/i.test(i.title))).toBe(true);
    expect(first.incidents.some((i) => i.sourceType === "BMKG")).toBe(true);

    // Siklus 2 (t = 61 detik, TTL 60 detik kedaluwarsa): kirim If-None-Match & If-Modified-Since -> 304 Not Modified
    cycle = 2;
    const second = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => T0 + 61_000,
    });

    expect(
      seenIfNoneMatch.get("https://jogja.antaranews.com/rss/terkini.xml")
    ).toBe('"antara-jogja-v1"');
    expect(
      seenIfModifiedSince.get("https://jogja.antaranews.com/rss/terkini.xml")
    ).toBe("Mon, 07 Dec 2026 05:30:00 GMT");
    expect(
      seenIfNoneMatch.get("https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json")
    ).toBe('"bmkg-auto-v1"');

    // Data cache lama tetap terjaga utuh & status tercatat 'cached_304'
    expect(second.refreshMeta.sourcesStatus.bmkg_autogempa?.status).toBe("cached_304");
    expect(second.refreshMeta.sourcesStatus.antara_jogja_terkini?.status).toBe(
      "cached_304"
    );
    expect(second.incidents.some((i) => /kali code/i.test(i.title))).toBe(true);
    expect(second.incidents.some((i) => i.sourceType === "BMKG")).toBe(true);
  });

  it("Per-Source Backoff: sumber HTTP 429 masuk status 'backoff' (120s -> 300s -> 600s) tanpa mengganggu sumber lain yang 200 OK, dan reset ke 60s saat pulih", async () => {
    let googleBehavior: "429" | "200" = "429";
    let googleHits = 0;
    let antaraHits = 0;
    let bmkgHits = 0;

    const mockFetch = vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("autogempa.json")) {
        bmkgHits += 1;
        return new Response(
          JSON.stringify({ Infogempa: { gempa: QUAKE_1 } }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("gempadirasakan.json")) {
        return new Response(
          JSON.stringify({ Infogempa: { gempa: [QUAKE_1] } }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("jogja.antaranews.com/rss/terkini.xml")) {
        antaraHits += 1;
        return new Response(MOCK_ANTARA_RSS, {
          status: 200,
          headers: { "content-type": "application/rss+xml" },
        });
      }
      if (url.includes("news.google.com/rss") && url.includes("Kali+Code")) {
        googleHits += 1;
        if (googleBehavior === "429") {
          return new Response("Too Many Requests", { status: 429 });
        }
        return new Response(MOCK_GOOGLE_DIY_RSS, {
          status: 200,
          headers: { "content-type": "application/rss+xml" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();

    // 1. t = 0: Google News DIY mengembalikan 429 -> backoff 120 detik; BMKG & ANTARA tetap 200 OK
    const r1 = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => T0,
    });
    const g1 = r1.refreshMeta.sourcesStatus.google_news_diy;
    expect(g1?.status).toBe("backoff");
    expect(g1?.nextRetryAt).toBeTruthy();
    expect(Date.parse(g1!.nextRetryAt!) - T0).toBeGreaterThanOrEqual(120_000);
    expect(r1.refreshMeta.sourcesStatus.bmkg_autogempa?.status).toBe("ok");
    expect(r1.refreshMeta.sourcesStatus.antara_jogja_terkini?.status).toBe("ok");
    expect(googleHits).toBe(1);
    expect(antaraHits).toBe(1);
    expect(bmkgHits).toBe(1);

    // 2. t = +65 detik (TTL 60s lewat, tapi masih < 120s backoff Google):
    // BMKG & ANTARA menyegarkan normal, Google News DIY dilewati (tetap hit=1, status='backoff')
    const t2 = T0 + 65_000;
    const r2 = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => t2,
    });
    expect(googleHits).toBe(1);
    expect(antaraHits).toBe(2);
    expect(bmkgHits).toBe(2);
    expect(r2.refreshMeta.sourcesStatus.google_news_diy?.status).toBe("backoff");
    expect(r2.refreshMeta.sourcesStatus.antara_jogja_terkini?.status).toBe("ok");

    // 3. t = +125 detik (lewat 120s): Google News DIY coba lagi, masih 429 -> naik ke 300 detik
    const t3 = T0 + 125_000;
    const r3 = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => t3,
    });
    expect(googleHits).toBe(2);
    const g3 = r3.refreshMeta.sourcesStatus.google_news_diy;
    expect(g3?.status).toBe("backoff");
    expect(Date.parse(g3!.nextRetryAt!) - t3).toBe(300_000);

    // 4. t = t3 + 305 detik (lewat 300s): masih 429 -> naik ke maksimal 600 detik
    const t4 = t3 + 305_000;
    const r4 = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => t4,
    });
    expect(googleHits).toBe(3);
    const g4 = r4.refreshMeta.sourcesStatus.google_news_diy;
    expect(g4?.status).toBe("backoff");
    expect(Date.parse(g4!.nextRetryAt!) - t4).toBe(600_000);

    // 5. t = t4 + 605 detik (lewat 600s): Google pulih 200 OK -> backoff di-reset ke normal!
    googleBehavior = "200";
    const t5 = t4 + 605_000;
    const r5 = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => t5,
    });
    expect(googleHits).toBe(4);
    const g5 = r5.refreshMeta.sourcesStatus.google_news_diy;
    expect(g5?.status).toBe("ok");
    expect(g5?.nextRetryAt).toBeNull();
    expect(g5?.lastSuccessAt).toBe(new Date(t5).toISOString());
    expect(r5.incidents.some((i) => /samigaluh/i.test(i.title))).toBe(true);
  });

  it("Force Refresh Cooldown (?force=1 < 15 detik) mengembalikan cache aman tanpa memukul sumber luar dua kali, dan melacak newIncidentIds AKTIF_TERKONFIRMASI baru", async () => {
    let bmkgAutoCalls = 0;
    let includeSecondQuake = false;

    const mockFetch = vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("autogempa.json")) {
        bmkgAutoCalls += 1;
        return new Response(
          JSON.stringify({
            Infogempa: { gempa: includeSecondQuake ? QUAKE_2 : QUAKE_1 },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("gempadirasakan.json")) {
        return new Response(
          JSON.stringify({
            Infogempa: {
              gempa: includeSecondQuake ? [QUAKE_2, QUAKE_1] : [QUAKE_1],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();

    // 1. Panggilan forceRefresh pertama (t = 0) -> memanggil sumber eksternal; baseline cold-start newIncidentIds=[]
    const r1 = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => T0,
      forceRefresh: true,
    });
    expect(bmkgAutoCalls).toBe(1);
    expect(r1.refreshMeta.newIncidentIds).toEqual([]);

    // 2. Panggilan forceRefresh kedua dalam < 15 detik (t = +5 detik) -> ditahan cooldown, TIDAK memukul sumber luar!
    const r2 = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => T0 + 5_000,
      forceRefresh: true,
    });
    expect(bmkgAutoCalls).toBe(1);
    expect(r2.refreshMeta.fetchedAt).toBe(r1.refreshMeta.fetchedAt);

    // 3. Panggilan forceRefresh ketiga setelah >= 15 detik (t = +16 detik) dengan gempa aktif baru -> memukul sumber luar & mendeteksi newIncidentIds!
    includeSecondQuake = true;
    const r3 = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => T0 + 16_000,
      forceRefresh: true,
    });
    expect(bmkgAutoCalls).toBe(2);
    expect(r3.refreshMeta.newIncidentIds).toHaveLength(1);
    const newInc = r3.incidents.find(
      (i) => i.id === r3.refreshMeta.newIncidentIds[0]
    );
    expect(newInc?.title).toContain("Gunungkidul");
    expect(newInc?.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");

    // 4. Route Handler GET /api/v1/live/incidents?force=1 mendukung parameter force=1,
    // menahan panggilan kedua berturut-turut dalam < 15 detik, dan menjaga isolasi world_events
    clearLiveAggregatorCache();
    clearBmkgMemoryCache();
    bmkgAutoCalls = 0;
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(mockFetch as unknown as typeof fetch);
    try {
      const apiRes1 = await liveIncidentsGet(
        new NextRequest("http://127.0.0.1:3000/api/v1/live/incidents?force=1")
      );
      expect(apiRes1.status).toBe(200);
      const body1 = (await apiRes1.json()) as {
        ok: boolean;
        refreshMeta: LiveRefreshMeta;
      };
      expect(body1.ok).toBe(true);
      expect(body1.refreshMeta.refreshIntervalSec).toBe(60);
      expect(body1.refreshMeta.sourcesStatus).toBeDefined();
      expect(bmkgAutoCalls).toBe(1);

      // Panggilan ?force=1 kedua langsung (< 15 detik) wajib mengembalikan cache tanpa fetch ulang
      const apiRes2 = await liveIncidentsGet(
        new NextRequest("http://127.0.0.1:3000/api/v1/live/incidents?force=1")
      );
      expect(apiRes2.status).toBe(200);
      const body2 = (await apiRes2.json()) as {
        ok: boolean;
        refreshMeta: LiveRefreshMeta;
      };
      expect(body2.ok).toBe(true);
      expect(body2.refreshMeta.fetchedAt).toBe(body1.refreshMeta.fetchedAt);
      expect(bmkgAutoCalls).toBe(1);
    } finally {
      fetchSpy.mockRestore();
    }

    const simEvents = await db.select().from(worldEvents);
    expect(simEvents).toHaveLength(0);
  });
});
