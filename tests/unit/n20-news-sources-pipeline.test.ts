/**
 * N20-4 · Jalur produksi `fetchNewsIncidents` dengan feed berbasis registri (tanpa jaringan — master I-5).
 *
 * Yang dijaga end-to-end:
 *  - 14 feed baru (media lokal DIY, media nasional, siaran pers BPBD, kanal Persyarikatan) mengalir lewat gerbang
 *    N20-2 yang SAMA: kejadian nyata lolos, seremonial/mitigasi/anggaran ditolak, non-bencana dibuang prasaring;
 *  - atribusi penerbit terisi dan tautan asli dipertahankan; tidak ada isi artikel penuh pada ringkasan;
 *  - tingkat kepercayaan: berita media tetap Tier-3; siaran pers otoritas/Persyarikatan paling tinggi Tier-2
 *    (Fast-Track yang sama) dan TIDAK PERNAH Tier-1;
 *  - interval minimum per sumber dihormati pada siklus Live 60 detik; opsi `feedSources` membatasi sumber;
 *  - mode Simulasi tidak tersentuh (modul tidak mengimpor dunia simulasi).
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchNewsIncidents } from "@/lib/live/newsScraper";
import { buildNewsQueries } from "@/lib/live/newsQueries";
import { getEnabledFeedSources, getRegistrySource } from "@/lib/live/sourceRegistry";
import { clearConditionalSourceCache } from "@/lib/live/singleFlight";
import { FAST_TRACK_MEDIA_BADGE_LABEL, classifyTrustTier } from "@/lib/live/trustEngine";

const NOW = Date.parse("2026-12-13T03:00:00.000Z");
const FIXTURE_DIR = path.join(process.cwd(), "data", "fixtures", "feeds");
const FULL_BODY_MARKER = "ISI-PENUH-ARTIKEL-JANGAN-DISALIN";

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

const LEGACY_FEED_IDS = [
  "antara_jogja_terkini",
  "antara_jogja_peristiwa",
  "google_news_diy",
  "antara_terkini",
  "cnn_indonesia",
  "google_news_nasional",
  "google_news_banjir_longsor",
  "google_news_credible_regional",
] as const;

/** Judul butir PERTAMA (kejadian nyata) tiap fixture — satu insiden per sumber diharapkan. */
const EVENT_TITLES: Record<(typeof NEW_FEED_IDS)[number], string> = {
  harian_jogja: "Banjir Genangi Jalan Bantul-Imogiri, Dua Dusun Terisolasi - Warga Mengungsi",
  radar_jogja: "Banjir Lahar Hujan Merapi Putus Jalur di Kali Boyong, Dua Jembatan Rusak",
  liputan6_news: "Banjir Rendam 1.200 Rumah di Demak, Ribuan Warga Mengungsi",
  okezone_news: "Luapan Kali Ciliwung Genangi 15 RT di Jakarta Timur, Warga Mengungsi",
  sindonews: "Air Bah Bawa Kayu dan Lumpur Terjang Dua Kecamatan di Bogor",
  tempo_nasional: "Banjir Bandang Sapu Permukiman di Sijunjung, Pencarian Korban Berlanjut",
  kumparan: "Banjir Rob Rendam Pesisir Pekalongan, Warga Mengungsi ke Masjid",
  bpbd_diy: "Sungai Code Meluap, Puluhan Rumah di Kota Yogyakarta Terendam",
  bpbd_kulonprogo: "Banjir Bandang Kecil Terjang Dusun di Girimulyo, Kulon Progo; Sawah Tertimbun Lumpur",
  bpbd_bantul: "Tanah Longsor Timbun Jalan Penghubung Dusun di Pundong, Bantul",
  bpbd_gunungkidul: "Aliran Deras dari Perbukitan Terjang Permukiman di Gunungkidul, Warga Selamatkan Diri",
  muhammadiyah: "Muhammadiyah Terjunkan Tim Tanggap Darurat ke Lokasi Banjir Bandang di Sijunjung",
  mdmc_pp: "Relawan MDMC Bantu Evakuasi Warga Terdampak Banjir Rendam Puluhan Rumah di Bantul",
  lazismu: "Lazismu Salurkan Bantuan untuk Korban Banjir Rendam Rumah di Demak, Warga Mengungsi",
};

function loadFixture(id: string): string {
  return fs.readFileSync(path.join(FIXTURE_DIR, `${id}.xml`), "utf8");
}

const EMPTY_FEED = "<?xml version='1.0'?><rss version='2.0'><channel><title>Kosong</title></channel></rss>";

interface StubFeeds {
  fetchFn: typeof fetch;
  requests: string[];
  countFor(url: string): number;
}

/** Stub: URL registri baru → fixture; URL sumber lama → feed kosong valid; URL lain → 404. */
function stubAllFeeds(overrides: ReadonlyMap<string, string> = new Map()): StubFeeds {
  const requests: string[] = [];
  const byUrl = new Map<string, string>();
  for (const id of NEW_FEED_IDS) {
    const def = getRegistrySource(id);
    if (def) byUrl.set(def.url, loadFixture(id));
  }
  for (const id of LEGACY_FEED_IDS) {
    const def = getRegistrySource(id);
    if (def) byUrl.set(def.url, EMPTY_FEED);
  }
  // N25-2: kueri keluarga bahaya & gelombang wilayah (sumber lama berperilaku sama: feed kosong yang valid).
  for (const query of buildNewsQueries()) byUrl.set(query.url, EMPTY_FEED);
  for (const [url, xml] of overrides) byUrl.set(url, xml);
  const fetchFn = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    requests.push(url);
    const xml = byUrl.get(url);
    if (xml === undefined) return new Response("Not Found", { status: 404 });
    return new Response(xml, { status: 200, headers: { "content-type": "application/rss+xml; charset=utf-8" } });
  }) as typeof fetch;
  return { fetchFn, requests, countFor: (url) => requests.filter((u) => u === url).length };
}

function buildRss(items: ReadonlyArray<{ title: string; link: string; pubDate: string; description: string }>): string {
  const body = items
    .map(
      (i) =>
        `<item><title><![CDATA[${i.title}]]></title><link>${i.link}</link><pubDate>${i.pubDate}</pubDate><description><![CDATA[${i.description}]]></description></item>`
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Uji</title>${body}</channel></rss>`;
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

describe("N20-4 · E. 14 feed baru melewati gerbang N20-2 yang sama", () => {
  it("kejadian nyata lolos (1 per sumber), seremonial ditolak, non-bencana dibuang prasaring; hitungan terukur", async () => {
    const { fetchFn } = stubAllFeeds();
    const result = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW });

    expect(result.status).toBe("live");
    expect(result.stats?.fetched).toBe(NEW_FEED_IDS.length * 3);
    // N25-2: 14 butir kejadian nyata; pasangan yang menceritakan kejadian SAMA (banjir bandang Sijunjung, banjir Demak,
    // banjir Bantul) digabung menjadi satu insiden dengan sumber penguat: insiden + butir tergabung = 14.
    const merged = result.stats?.clusterMerged ?? 0;
    expect(merged).toBeGreaterThan(0);
    expect(result.incidents).toHaveLength(NEW_FEED_IDS.length - merged);
    expect(result.stats?.duplicateDropped).toBe(0);
    expect(result.stats?.staleDropped).toBe(0);
    // Setiap fixture: 1 kejadian + 1 seremonial/anggaran + 1 non-bencana ⇒ 14 + 12 ditolak relevansi + 16 prasaring.
    expect(result.rejectedItems).toHaveLength(12);
    expect(result.stats?.prefilterDropped).toBe(16);
    expect(result.stats?.evaluated).toBe(26);

    for (const id of NEW_FEED_IDS) {
      const def = getRegistrySource(id);
      const title = EVENT_TITLES[id];
      // Butir yang digabung ke klaster tidak lagi menjadi insiden sendiri; ia tetap tercatat sebagai sumber penguat.
      const inc =
        result.incidents.find((i) => i.title === title) ??
        result.incidents.find((i) =>
          i.corroboratingSources?.some((s) => s.title === title && s.sourceName === def?.feed?.defaultPublisher)
        );
      expect(inc, `${id}: insiden untuk "${title}"`).toBeDefined();
      if (inc?.title !== title) continue;
      expect(inc?.sourceName, id).toBe(def?.feed?.defaultPublisher);
      expect(inc?.sourceType, id).toBe("BERITA");
      expect(inc?.mode, id).toBe("live");
      expect(inc?.officialStatus, id).toBeNull();
      expect(inc?.sourceUrl, id).toMatch(/^https:\/\//);
      expect(inc?.corroboratingSources?.[0]?.sourceName, id).toBe(def?.feed?.defaultPublisher);
      expect(`${inc?.title} ${inc?.summary}`, id).not.toContain(FULL_BODY_MARKER);
      expect(inc?.trustTier, id).toBe("TIER_3_PERLU_VERIFIKASI");
    }
    for (const r of result.rejectedItems) {
      expect(r.lifecycleStatus).toBe("DITOLAK_NON_KEJADIAN");
      expect(r.filterAudit.accepted).toBe(false);
      expect(r.summary).not.toContain(FULL_BODY_MARKER);
    }
  });

  it("tautan asli dipertahankan dan lokasi DIY/nasional dikenali sesuai isi berita (bukan sesuai feed)", async () => {
    const { fetchFn } = stubAllFeeds();
    const { incidents } = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW });
    const byTitle = new Map(incidents.map((i) => [i.title, i]));
    // N25-2: butir yang digabung ke klaster dicari lewat sumber penguat insiden primernya (cakupan wilayah sama).
    const incidentOf = (title: string) =>
      byTitle.get(title) ?? incidents.find((i) => i.corroboratingSources?.some((s) => s.title === title));

    expect(byTitle.get(EVENT_TITLES.harian_jogja)?.sourceUrl).toBe(
      "https://www.harianjogja.com/read/2026/12/13/501/1000001/banjir-genangi-jalan-bantul-imogiri"
    );
    expect(byTitle.get(EVENT_TITLES.bpbd_kulonprogo)?.sourceUrl).toBe(
      "https://bpbd.kulonprogokab.go.id/publikasi/detail/banjir-bandang-kecil-terjang-dusun-di-girimulyo"
    );
    expect(byTitle.get(EVENT_TITLES.harian_jogja)?.regionScope).toBe("DIY");
    expect(byTitle.get(EVENT_TITLES.radar_jogja)?.regionScope).toBe("DIY");
    for (const id of ["bpbd_diy", "bpbd_kulonprogo", "bpbd_bantul", "bpbd_gunungkidul", "mdmc_pp"] as const) {
      expect(incidentOf(EVENT_TITLES[id])?.regionScope, id).toBe("DIY");
    }
    for (const id of ["liputan6_news", "okezone_news", "sindonews", "tempo_nasional", "kumparan", "muhammadiyah", "lazismu"] as const) {
      expect(incidentOf(EVENT_TITLES[id])?.regionScope, id).toBe("NASIONAL");
    }
  });

  it("status per sumber: semua feed aktif muncul pada sourcesStatus (baru 'ok', lama dari feed kosong 'ok'); luring ⇒ 'offline' tanpa melempar", async () => {
    const { fetchFn } = stubAllFeeds();
    const online = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW });
    const expectedKeys = getEnabledFeedSources().map((s) => s.id).sort();
    expect(Object.keys(online.sourcesStatus).sort()).toEqual(expectedKeys);
    for (const id of expectedKeys) expect(online.sourcesStatus[id].status, id).toBe("ok");

    clearConditionalSourceCache();
    const offlineFetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const offline = await fetchNewsIncidents({ fetchFn: offlineFetch, nowMs: () => NOW });
    expect(offline.status).toBe("offline");
    expect(offline.incidents).toEqual([]);
    expect(Object.keys(offline.sourcesStatus).sort()).toEqual(expectedKeys);
    for (const id of expectedKeys) expect(offline.sourcesStatus[id].status, id).toBe("offline");
  });

  it("fallback cache: setelah sukses, jaringan putus pada siklus berikutnya ⇒ insiden terakhir tetap tersedia (status 'cached'/'live', bukan 'offline')", async () => {
    const { fetchFn } = stubAllFeeds();
    const first = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW });
    expect(first.incidents.length).toBeGreaterThan(0);
    const offlineFetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    // Siklus 61 detik kemudian: sumber lama (60 dtk) mencoba jaringan → gagal; sumber baru masih dalam interval → cache.
    const second = await fetchNewsIncidents({ fetchFn: offlineFetch, nowMs: () => NOW + 61_000 });
    expect(second.status).not.toBe("offline");
    expect(second.incidents.map((i) => i.title).sort()).toEqual(first.incidents.map((i) => i.title).sort());
  });
});

describe("N20-4 · F. tingkat kepercayaan: media Tier-3; siaran pers/Persyarikatan paling tinggi Tier-2; tidak pernah Tier-1", () => {
  const ARTICLE_TITLE = "Banjir Bandang Kecil Terjang Dusun di Girimulyo, Kulon Progo; Sawah Tertimbun Lumpur";
  const ARTICLE_DESC =
    "Aliran air dari perbukitan membawa material lumpur ke lahan pertanian dan jalan dusun. Warga bergotong royong membersihkan rumah yang kemasukan lumpur.";
  const PUB = "Sun, 13 Dec 2026 08:00:00 +0700";

  async function tierFor(sourceId: string, link: string) {
    const def = getRegistrySource(sourceId);
    if (!def) throw new Error(`sumber ${sourceId} tidak ada`);
    const xml = buildRss([{ title: ARTICLE_TITLE, link, pubDate: PUB, description: ARTICLE_DESC }]);
    const { fetchFn } = stubAllFeeds(new Map([[def.url, xml]]));
    const scraped = await fetchNewsIncidents({
      fetchFn,
      nowMs: () => NOW,
      feedSources: [def],
      maxDiyItems: 100,
      maxNationalItems: 100,
    });
    const classified = classifyTrustTier(scraped.incidents);
    const hit = classified.find((i) => i.title === ARTICLE_TITLE);
    expect(hit, `${sourceId}: insiden ada`).toBeDefined();
    return hit;
  }

  it("artikel identik: lewat siaran pers BPBD ⇒ Tier-2 (Fast-Track), lewat media umum baru ⇒ Tier-3", async () => {
    const viaBpbd = await tierFor("bpbd_kulonprogo", "https://bpbd.kulonprogokab.go.id/publikasi/detail/x-1");
    expect(viaBpbd?.trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(viaBpbd?.trustBadgeLabel).toBe(FAST_TRACK_MEDIA_BADGE_LABEL);

    clearConditionalSourceCache();
    const viaHarian = await tierFor("harian_jogja", "https://www.harianjogja.com/read/2026/12/13/501/1/x-1");
    expect(viaHarian?.trustTier).toBe("TIER_3_PERLU_VERIFIKASI");

    clearConditionalSourceCache();
    const viaLiputan6 = await tierFor("liputan6_news", "https://www.liputan6.com/news/read/1/x-1");
    expect(viaLiputan6?.trustTier).toBe("TIER_3_PERLU_VERIFIKASI");
  });

  it("kanal Persyarikatan (MDMC) juga paling tinggi Tier-2; sumber lama berkelas kredibel (Tempo) tetap Tier-2 seperti sebelumnya", async () => {
    const viaMdmc = await tierFor("mdmc_pp", "https://mdmc.or.id/berita/x-1/");
    expect(viaMdmc?.trustTier).toBe("TIER_2_TERKONFIRMASI");
    clearConditionalSourceCache();
    const viaTempo = await tierFor("tempo_nasional", "https://nasional.tempo.co/read/2100001/x-1");
    expect(viaTempo?.trustTier).toBe("TIER_2_TERKONFIRMASI");
  });

  it("TIDAK PERNAH Tier-1: seluruh insiden dari 14 feed baru berasal 'BERITA/MEDIA' dan tidak lebih tinggi dari Tier-2", async () => {
    const { fetchFn } = stubAllFeeds();
    const scraped = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW });
    const classified = classifyTrustTier(scraped.incidents);
    expect(classified.length).toBeGreaterThan(0);
    for (const inc of classified) {
      expect(inc.sourceType).toBe("BERITA");
      expect(inc.authorityCode).toBe("MEDIA");
      expect(inc.trustTier).not.toBe("TIER_1_OTORITAS");
      expect(inc.officialStatus).toBeNull();
    }
  });

  it("konfirmasi multi-sumber memakai penerbit berbeda: Liputan6 + Okezone untuk kejadian sama ⇒ dua kunci penerbit, Tier-2", async () => {
    const title = "Banjir Rendam 1.200 Rumah di Demak, Ribuan Warga Mengungsi";
    const l6 = getRegistrySource("liputan6_news");
    const oke = getRegistrySource("okezone_news");
    if (!l6 || !oke) throw new Error("registri harus memuat liputan6_news dan okezone_news");
    const desc = "Tanggul sungai jebol dan air masuk ke permukiman di sejumlah kecamatan. Ribuan warga bertahan di posko pengungsian yang didirikan BPBD Demak.";
    const { fetchFn } = stubAllFeeds(
      new Map([
        [l6.url, buildRss([{ title, link: "https://www.liputan6.com/news/read/9/x", pubDate: PUB, description: desc }])],
        [oke.url, buildRss([{ title: "Banjir Rendam Ribuan Rumah di Demak, Warga Mengungsi ke Posko", link: "https://nasional.okezone.com/read/9/x", pubDate: PUB, description: desc }])],
      ])
    );
    const scraped = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW, feedSources: [l6, oke], maxNationalItems: 100 });
    // N25-2: dua media, kejadian sama ⇒ digabung pada tahap klaster menjadi satu insiden dengan dua sumber penguat.
    expect(scraped.incidents).toHaveLength(1);
    expect(scraped.incidents[0].corroboratingSources).toHaveLength(2);
    const classified = classifyTrustTier(scraped.incidents);
    const demak = classified.filter((i) => /Demak/.test(i.title));
    expect(demak.length).toBeGreaterThanOrEqual(1);
    const merged = demak[0];
    expect(merged.trustTier).toBe("TIER_2_TERKONFIRMASI");
    const publishers = new Set((merged.corroboratingSources ?? []).map((s) => s.sourceName));
    expect(publishers.has("Liputan6.com")).toBe(true);
    expect(publishers.has("Okezone")).toBe(true);
  });
});

describe("N20-4 · G. interval per sumber & opsi feedSources pada siklus Live", () => {
  it("siklus 60 dtk: sumber lama diambil tiap siklus; sumber baru hanya setelah interval registri (300/600 dtk)", async () => {
    const stub = stubAllFeeds();
    await fetchNewsIncidents({ fetchFn: stub.fetchFn, nowMs: () => NOW });
    await fetchNewsIncidents({ fetchFn: stub.fetchFn, nowMs: () => NOW + 60_000 });
    await fetchNewsIncidents({ fetchFn: stub.fetchFn, nowMs: () => NOW + 301_000 });

    for (const id of LEGACY_FEED_IDS) {
      expect(stub.countFor(getRegistrySource(id)?.url ?? ""), id).toBe(3);
    }
    for (const id of NEW_FEED_IDS) {
      const def = getRegistrySource(id);
      expect(def, id).toBeDefined();
      const expected = def && def.intervalSec <= 300 ? 2 : 1;
      expect(stub.countFor(def?.url ?? ""), `${id} (interval ${def?.intervalSec} dtk)`).toBe(expected);
    }
    // Setelah interval terpanjang, semuanya diambil lagi.
    await fetchNewsIncidents({ fetchFn: stub.fetchFn, nowMs: () => NOW + 601_000 });
    for (const id of NEW_FEED_IDS) {
      expect(stub.countFor(getRegistrySource(id)?.url ?? ""), id).toBeGreaterThanOrEqual(2);
    }
  });

  it("opsi feedSources membatasi sumber yang disentuh dan kunci status; tanpa opsi memakai seluruh feed aktif registri", async () => {
    const only = getRegistrySource("harian_jogja");
    if (!only) throw new Error("harian_jogja harus ada");
    const stub = stubAllFeeds();
    const res = await fetchNewsIncidents({ fetchFn: stub.fetchFn, nowMs: () => NOW, feedSources: [only] });
    expect(stub.requests).toEqual([only.url]);
    expect(Object.keys(res.sourcesStatus)).toEqual(["harian_jogja"]);
    expect(res.incidents.map((i) => i.title)).toEqual([EVENT_TITLES.harian_jogja]);

    clearConditionalSourceCache();
    const all = stubAllFeeds();
    await fetchNewsIncidents({ fetchFn: all.fetchFn, nowMs: () => NOW });
    expect(new Set(all.requests)).toEqual(new Set(getEnabledFeedSources().map((s) => s.url)));
    // Daftar kosong secara eksplisit ⇒ tidak ada permintaan jaringan dan status 'offline' (bukan melempar).
    clearConditionalSourceCache();
    const none = stubAllFeeds();
    const empty = await fetchNewsIncidents({ fetchFn: none.fetchFn, nowMs: () => NOW, feedSources: [] });
    expect(none.requests).toEqual([]);
    expect(empty.status).toBe("offline");
    expect(empty.incidents).toEqual([]);
  });

  it("perilaku sumber lama tidak bergeser: judul ' - Penerbit' (Google News) tetap diurai sebagai penerbit", async () => {
    const google = getRegistrySource("google_news_diy");
    if (!google) throw new Error("google_news_diy harus ada");
    const xml = buildRss([
      {
        title: "Banjir Genangi Jalan Bantul-Imogiri, Dua Dusun Terisolasi - Harian Jogja",
        link: "https://news.google.com/rss/articles/x",
        pubDate: "Sun, 13 Dec 2026 08:00:00 +0700",
        description: "Air setinggi lutut orang dewasa menggenangi ruas jalan setelah hujan lebat semalaman. Relawan dan BPBD Bantul mengevakuasi warga dengan perahu karet.",
      },
    ]);
    const { fetchFn } = stubAllFeeds(new Map([[google.url, xml]]));
    const res = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW, feedSources: [google] });
    expect(res.incidents).toHaveLength(1);
    expect(res.incidents[0].sourceName).toBe("Harian Jogja");
    expect(res.incidents[0].title).toBe("Banjir Genangi Jalan Bantul-Imogiri, Dua Dusun Terisolasi");
  });
});
