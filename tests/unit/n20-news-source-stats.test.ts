/**
 * N20-5 · Statistik per sumber dari `fetchNewsIncidents` (dasar pemantau kesehatan & mutu sumber).
 *
 * Tanpa jaringan (master I-5): `fetchFn` tiruan + fixture sintetis N20-4. Yang dijaga:
 *  - tiap butir feed dicatat TEPAT SEKALI dengan salah satu hasil: lolos / ditolak / prasaring / usang / duplikat;
 *  - hasil per sumber konsisten dengan `stats` global dan dengan hitungan gerbang N20-2 (tidak ada jalur kedua);
 *  - kunci butir stabil antar-siklus (dasar de-duplikasi ledger 7 hari) dan tidak bocor ke sumber lain;
 *  - tanggal terbit terbaru per sumber dihitung (dasar peringatan "tanpa data baru"), tanggal masa depan dibatasi;
 *  - sumber yang dijeda (`pausedSourceIds`) tidak diambil sama sekali.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchNewsIncidents } from "@/lib/live/newsScraper";
import { clearConditionalSourceCache } from "@/lib/live/singleFlight";
import { getEnabledFeedSources, getRegistrySource } from "@/lib/live/sourceRegistry";
import type { NewsSourceCycle } from "@/lib/live/sourceMonitor";

const NOW = Date.parse("2026-12-13T03:00:00.000Z");
const FIXTURE_DIR = path.join(process.cwd(), "data", "fixtures", "feeds");

const NEW_FEED_IDS = [
  "harian_jogja",
  "radar_jogja",
  "liputan6_news",
  "okezone_news",
  "sindonews",
  "tempo_nasional",
  "kumparan",
  "bpbd_diy",
  "bpbd_kulonprogo",
  "bpbd_bantul",
  "bpbd_gunungkidul",
  "muhammadiyah",
  "mdmc_pp",
  "lazismu",
] as const;

const EMPTY_FEED = "<?xml version='1.0'?><rss version='2.0'><channel><title>Kosong</title></channel></rss>";

function loadFixture(id: string): string {
  return fs.readFileSync(path.join(FIXTURE_DIR, `${id}.xml`), "utf8");
}

function buildRss(
  items: ReadonlyArray<{ title: string; link: string; pubDate?: string; description: string }>
): string {
  const body = items
    .map(
      (i) =>
        `<item><title><![CDATA[${i.title}]]></title><link>${i.link}</link>${
          i.pubDate ? `<pubDate>${i.pubDate}</pubDate>` : ""
        }<description><![CDATA[${i.description}]]></description></item>`
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Uji</title>${body}</channel></rss>`;
}

/** Stub: URL registri → XML dari `overrides`, fixture (14 baru), atau feed kosong (sisanya); URL lain 404. */
function stubFeeds(overrides: ReadonlyMap<string, string> = new Map()): { fetchFn: typeof fetch; requests: string[] } {
  const requests: string[] = [];
  const byUrl = new Map<string, string>();
  for (const def of getEnabledFeedSources()) {
    byUrl.set(def.url, (NEW_FEED_IDS as readonly string[]).includes(def.id) ? loadFixture(def.id) : EMPTY_FEED);
  }
  for (const [url, xml] of overrides) byUrl.set(url, xml);
  const fetchFn = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    requests.push(url);
    const xml = byUrl.get(url);
    if (xml === undefined) return new Response("Not Found", { status: 404 });
    return new Response(xml, { status: 200, headers: { "content-type": "application/rss+xml; charset=utf-8" } });
  }) as typeof fetch;
  return { fetchFn, requests };
}

function cycleFor(perSource: readonly NewsSourceCycle[] | undefined, id: string): NewsSourceCycle {
  const hit = perSource?.find((c) => c.sourceId === id);
  if (!hit) throw new Error(`perSource tidak memuat ${id}`);
  return hit;
}

function fixturePubTimes(id: string): number[] {
  return [...loadFixture(id).matchAll(/<pubDate>([^<]+)<\/pubDate>/g)]
    .map((m) => Date.parse(m[1]))
    .filter((t) => Number.isFinite(t));
}

beforeEach(() => {
  clearConditionalSourceCache();
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("MDIS_NEWS_MAX_AGE_HOURS", "");
});

afterEach(() => {
  clearConditionalSourceCache();
  vi.unstubAllEnvs();
});

describe("N20-5 · A. hasil per butir pada 14 fixture feed baru", () => {
  it("setiap sumber aktif punya satu entri; tiap butir tercatat sekali dengan hasil sah; jumlahnya cocok dengan stats global", async () => {
    const { fetchFn } = stubFeeds();
    const result = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW });
    const perSource = result.perSource;
    expect(perSource).toBeDefined();
    expect(perSource?.map((c) => c.sourceId).sort()).toEqual(getEnabledFeedSources().map((s) => s.id).sort());

    const totals = { lolos: 0, ditolak: 0, prasaring: 0, usang: 0, duplikat: 0 };
    for (const id of NEW_FEED_IDS) {
      const cycle = cycleFor(perSource, id);
      expect(cycle.itemCount, id).toBe(3);
      expect(cycle.items, id).toHaveLength(3);
      expect(new Set(cycle.items.map((i) => i.itemKey)).size, `${id}: kunci butir unik`).toBe(3);
      for (const item of cycle.items) totals[item.outcome] += 1;
      // Satu kejadian nyata per fixture ⇒ tepat satu butir lolos, dengan id insiden produksi.
      const passed = cycle.items.filter((i) => i.outcome === "lolos");
      expect(passed, id).toHaveLength(1);
      expect(passed[0].incidentId, id).toMatch(/^live_news_[0-9a-f]{10}$/);
      expect(result.incidents.some((inc) => inc.id === passed[0].incidentId), `${id}: id lolos = id insiden`).toBe(true);
    }

    // Sama persis dengan hitungan gerbang pada tes jalur produksi N20-4 (14 + 12 + 16 = 42 butir).
    expect(totals).toEqual({ lolos: 14, ditolak: 12, prasaring: 16, usang: 0, duplikat: 0 });
    // N25-2: butir kejadian yang sama digabung menjadi satu insiden (sumber penguat); keduanya tetap tercatat `lolos`.
    expect(totals.lolos).toBe(result.incidents.length + (result.stats?.clusterMerged ?? 0));
    expect(totals.ditolak).toBe(result.rejectedItems.length);
    expect(totals.prasaring).toBe(result.stats?.prefilterDropped);
    expect(totals.usang).toBe(result.stats?.staleDropped);
    expect(totals.duplikat).toBe(result.stats?.duplicateDropped);
  });

  it("feed lama yang kosong tetap punya entri (itemCount 0, tanpa butir, tanpa tanggal terbit)", async () => {
    const { fetchFn } = stubFeeds();
    const result = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW });
    const antara = cycleFor(result.perSource, "antara_terkini");
    expect(antara.itemCount).toBe(0);
    expect(antara.items).toEqual([]);
    expect(antara.newestPubMs).toBeNull();
  });

  it("tanggal terbit terbaru per sumber = maksimum pubDate pada feed (butir yang disaring awal ikut dihitung)", async () => {
    const { fetchFn } = stubFeeds();
    const result = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW });
    for (const id of NEW_FEED_IDS) {
      const times = fixturePubTimes(id);
      expect(times.length, `${id}: fixture bertanggal`).toBeGreaterThan(0);
      expect(cycleFor(result.perSource, id).newestPubMs, id).toBe(Math.max(...times.map((t) => Math.min(t, NOW))));
    }
  });

  it("kunci butir stabil antar-siklus dan tidak bertabrakan antar-sumber; hasil sama pada siklus ulang", async () => {
    const first = await fetchNewsIncidents({ fetchFn: stubFeeds().fetchFn, nowMs: () => NOW });
    clearConditionalSourceCache();
    const second = await fetchNewsIncidents({ fetchFn: stubFeeds().fetchFn, nowMs: () => NOW });
    expect(JSON.stringify(second.perSource)).toBe(JSON.stringify(first.perSource));

    const allKeys = first.perSource?.flatMap((c) => c.items.map((i) => `${c.sourceId}|${i.itemKey}`)) ?? [];
    expect(new Set(allKeys).size).toBe(allKeys.length);
  });
});

describe("N20-5 · B. butir usang, duplikat, tanpa tanggal, dan tanggal masa depan", () => {
  const FLOOD_DESC = "Air meluap merendam rumah warga di tepi sungai dan sejumlah warga mengungsi ke balai desa setempat.";
  const FLOOD_TITLE = "Banjir Rendam Rumah Warga di Kecamatan Pundong Bantul, Puluhan Warga Mengungsi";

  it("butir yang melewati horizon pemantauan dicatat 'usang', bukan 'ditolak'", async () => {
    const def = getRegistrySource("harian_jogja")!;
    const old = new Date(NOW - 40 * 24 * 3_600_000).toUTCString();
    const xml = buildRss([{ title: FLOOD_TITLE, link: "https://contoh.test/a", pubDate: old, description: FLOOD_DESC }]);
    const { fetchFn } = stubFeeds(new Map([[def.url, xml]]));
    const result = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW, feedSources: [def] });
    const cycle = cycleFor(result.perSource, "harian_jogja");
    expect(cycle.items.map((i) => i.outcome)).toEqual(["usang"]);
    expect(result.stats?.staleDropped).toBe(1);
    expect(cycle.newestPubMs).toBe(Date.parse(old));
  });

  it("judul identik di dua feed: sumber pertama 'lolos', sumber kedua 'duplikat' (bukan 'ditolak' — bukan salah sumber)", async () => {
    const a = getRegistrySource("harian_jogja")!;
    const b = getRegistrySource("radar_jogja")!;
    const pub = new Date(NOW - 2 * 3_600_000).toUTCString();
    const xml = (link: string) =>
      buildRss([{ title: FLOOD_TITLE, link, pubDate: pub, description: FLOOD_DESC }]);
    const { fetchFn } = stubFeeds(
      new Map([
        [a.url, xml("https://contoh.test/a1")],
        [b.url, xml("https://contoh.test/b1")],
      ])
    );
    const result = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW, feedSources: [a, b] });
    expect(cycleFor(result.perSource, "harian_jogja").items.map((i) => i.outcome)).toEqual(["lolos"]);
    expect(cycleFor(result.perSource, "radar_jogja").items.map((i) => i.outcome)).toEqual(["duplikat"]);
    expect(result.incidents).toHaveLength(1);
  });

  it("butir tanpa pubDate tetap tercatat; newestPubMs tidak terpengaruh oleh butir tanpa tanggal", async () => {
    const def = getRegistrySource("harian_jogja")!;
    const pub = new Date(NOW - 5 * 3_600_000).toUTCString();
    const xml = buildRss([
      { title: FLOOD_TITLE, link: "https://contoh.test/a", description: FLOOD_DESC },
      {
        title: "Longsor Timbun Jalan Dusun di Samigaluh Kulon Progo, Dua Rumah Rusak",
        link: "https://contoh.test/b",
        pubDate: pub,
        description: "Tanah longsor menutup jalan dusun dan merusak dua rumah warga.",
      },
    ]);
    const { fetchFn } = stubFeeds(new Map([[def.url, xml]]));
    const result = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW, feedSources: [def] });
    const cycle = cycleFor(result.perSource, "harian_jogja");
    expect(cycle.itemCount).toBe(2);
    expect(cycle.items).toHaveLength(2);
    expect(cycle.newestPubMs).toBe(Date.parse(pub));
  });

  it("tanggal terbit di masa depan (salah zona waktu) dibatasi ke jam acuan agar tidak menutupi umpan yang membeku", async () => {
    const def = getRegistrySource("harian_jogja")!;
    const future = new Date(NOW + 3 * 24 * 3_600_000).toUTCString();
    const xml = buildRss([{ title: FLOOD_TITLE, link: "https://contoh.test/a", pubDate: future, description: FLOOD_DESC }]);
    const { fetchFn } = stubFeeds(new Map([[def.url, xml]]));
    const result = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW, feedSources: [def] });
    expect(cycleFor(result.perSource, "harian_jogja").newestPubMs).toBe(NOW);
  });
});

describe("N20-5 · C. sumber dijeda dan sumber gagal", () => {
  it("sumber dalam pausedSourceIds tidak diambil dan tidak muncul pada perSource maupun sourcesStatus", async () => {
    const { fetchFn, requests } = stubFeeds();
    const paused = getRegistrySource("harian_jogja")!;
    const result = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW, pausedSourceIds: ["harian_jogja"] });
    expect(requests).not.toContain(paused.url);
    expect(result.perSource?.some((c) => c.sourceId === "harian_jogja")).toBe(false);
    expect(Object.keys(result.sourcesStatus)).not.toContain("harian_jogja");
    // Sumber lain tidak terpengaruh.
    expect(result.perSource?.some((c) => c.sourceId === "radar_jogja")).toBe(true);
    expect(requests).toContain(getRegistrySource("radar_jogja")!.url);
  });

  it("feed yang gagal (HTTP 500) tetap punya entri kosong dan status backoff — tanpa melempar", async () => {
    const def = getRegistrySource("liputan6_news")!;
    const base = stubFeeds();
    const fetchFn = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === def.url) return new Response("galat", { status: 500 });
      return base.fetchFn(input);
    }) as typeof fetch;
    const result = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW });
    const cycle = cycleFor(result.perSource, "liputan6_news");
    expect(cycle.itemCount).toBe(0);
    expect(cycle.items).toEqual([]);
    expect(result.sourcesStatus.liputan6_news.status).toBe("backoff");
  });

  it("opsi feedSources membatasi perSource ke sumber yang diambil", async () => {
    const def = getRegistrySource("bpbd_diy")!;
    const { fetchFn } = stubFeeds();
    const result = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW, feedSources: [def] });
    expect(result.perSource?.map((c) => c.sourceId)).toEqual(["bpbd_diy"]);
  });

  it("luring penuh: hasil 'offline', perSource tetap terdefinisi dan kosong (pemantau memakai sourcesStatus)", async () => {
    const offlineFetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const result = await fetchNewsIncidents({ fetchFn: offlineFetch, nowMs: () => NOW });
    expect(result.status).toBe("offline");
    expect(result.perSource ?? []).toEqual([]);
  });
});
