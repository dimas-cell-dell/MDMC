/**
 * N20-4 · Parser dan adaptor feed berbasis registri (`rssParser.ts`, `feedAdapter.ts`, `singleFlight.ts`).
 *
 * Tanpa jaringan (master I-5): semua respons berasal dari fixture sintetis `data/fixtures/feeds/*.xml` yang meniru
 * STRUKTUR feed nyata (CDATA, content:encoded, entitas numerik, pubDate GMT/+0700, tag nyasar, dsb.) dengan isi
 * ditulis ulang — bukan tangkapan berhak cipta (master I-19).
 *
 * Yang dijaga per adaptor: parsing dari fixture luring, hanya judul + cuplikan + tautan + metadata (tanpa isi penuh),
 * atribusi penerbit terisi, ETag 304, interval minimum, timeout, backoff (termasuk 429), fallback luring ke cache,
 * tidak pernah melempar, header permintaan tanpa kredensial, dan batas konkurensi.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FEED_FETCH_TIMEOUT_MS,
  FEED_MAX_BYTES,
  FEED_MAX_CONCURRENCY,
  FEED_USER_AGENT,
  buildFeedRequestHeaders,
  fetchRegistryFeed,
  fetchRegistryFeeds,
  mapWithConcurrency,
  resolveFeedTimeoutMs,
} from "@/lib/live/feedAdapter";
import {
  capSnippet,
  decodeFeedBytes,
  decodeHtmlEntities,
  looksLikeFeed,
  parseRssXml,
} from "@/lib/live/rssParser";
import { getEnabledFeedSources, getRegistrySource } from "@/lib/live/sourceRegistry";
import { clearConditionalSourceCache } from "@/lib/live/singleFlight";

const FIXTURE_DIR = path.join(process.cwd(), "data", "fixtures", "feeds");
const T0 = Date.parse("2026-12-13T03:00:00.000Z");
const FULL_BODY_MARKER = "ISI-PENUH-ARTIKEL-JANGAN-DISALIN";

function loadFixture(id: string): string {
  return fs.readFileSync(path.join(FIXTURE_DIR, `${id}.xml`), "utf8");
}

interface FixtureFacts {
  id: string;
  items: number;
  firstTitle: string;
  firstLink: string;
  firstPubIso: string;
  /** Potongan kalimat yang HARUS ada pada cuplikan butir pertama (setelah dekode). */
  firstSnippetHas: string;
}

const FIXTURES: readonly FixtureFacts[] = [
  {
    id: "harian_jogja",
    items: 3,
    firstTitle: "Banjir Genangi Jalan Bantul-Imogiri, Dua Dusun Terisolasi - Warga Mengungsi",
    firstLink: "https://www.harianjogja.com/read/2026/12/13/501/1000001/banjir-genangi-jalan-bantul-imogiri",
    firstPubIso: "2026-12-13T01:10:00.000Z",
    firstSnippetHas: "Air setinggi lutut orang dewasa",
  },
  {
    id: "radar_jogja",
    items: 3,
    firstTitle: "Banjir Lahar Hujan Merapi Putus Jalur di Kali Boyong, Dua Jembatan Rusak",
    firstLink: "https://radarjogja.jawapos.com/sleman/2026/12/13/banjir-lahar-hujan-merapi-putus-jalur-di-kali-boyong/",
    firstPubIso: "2026-12-13T01:30:00.000Z",
    firstSnippetHas: "Aliran material vulkanik menghantam pilar jembatan",
  },
  {
    id: "liputan6_news",
    items: 3,
    firstTitle: "Banjir Rendam 1.200 Rumah di Demak, Ribuan Warga Mengungsi",
    firstLink: "https://www.liputan6.com/news/read/5000001/banjir-rendam-1200-rumah-di-demak-ribuan-warga-mengungsi",
    firstPubIso: "2026-12-13T01:05:00.000Z",
    firstSnippetHas: "Tanggul sungai jebol",
  },
  {
    id: "okezone_news",
    items: 3,
    firstTitle: "Luapan Kali Ciliwung Genangi 15 RT di Jakarta Timur, Warga Mengungsi",
    firstLink: "https://nasional.okezone.com/read/2026/12/13/337/3000001/luapan-kali-ciliwung-genangi-15-rt-di-jakarta-timur",
    firstPubIso: "2026-12-13T01:00:00.000Z",
    firstSnippetHas: "Ketinggian air mencapai satu meter",
  },
  {
    id: "sindonews",
    items: 3,
    firstTitle: "Air Bah Bawa Kayu dan Lumpur Terjang Dua Kecamatan di Bogor",
    firstLink: "https://nasional.sindonews.com/read/4000001/15/air-bah-bawa-kayu-dan-lumpur-terjang-dua-kecamatan-di-bogor",
    firstPubIso: "2026-12-13T00:55:00.000Z",
    firstSnippetHas: "gelondongan kayu",
  },
  {
    id: "tempo_nasional",
    items: 3,
    firstTitle: "Banjir Bandang Sapu Permukiman di Sijunjung, Pencarian Korban Berlanjut",
    firstLink: "https://nasional.tempo.co/read/2100001/banjir-bandang-sapu-permukiman-di-sijunjung-pencarian-korban-berlanjut",
    firstPubIso: "2026-12-13T00:50:00.000Z",
    firstSnippetHas: "Tim SAR dan relawan menyisir aliran sungai",
  },
  {
    id: "kumparan",
    items: 3,
    firstTitle: "Banjir Rob Rendam Pesisir Pekalongan, Warga Mengungsi ke Masjid",
    firstLink: "https://kumparan.com/kumparannews/banjir-rob-rendam-pesisir-pekalongan-warga-mengungsi-ke-masjid-28fixture1",
    firstPubIso: "2026-12-13T01:00:00.000Z",
    firstSnippetHas: "Air laut pasang menggenangi rumah warga",
  },
  {
    id: "bpbd_diy",
    items: 3,
    firstTitle: "Sungai Code Meluap, Puluhan Rumah di Kota Yogyakarta Terendam",
    firstLink: "https://bpbd.jogjaprov.go.id/berita/detail/sungai-code-meluap-puluhan-rumah-di-kota-yogyakarta-terendam",
    firstPubIso: "2026-12-13T00:00:00.000Z",
    firstSnippetHas: "Hujan deras sejak sore menaikkan debit Sungai Code",
  },
  {
    id: "bpbd_kulonprogo",
    items: 3,
    firstTitle: "Banjir Bandang Kecil Terjang Dusun di Girimulyo, Kulon Progo; Sawah Tertimbun Lumpur",
    firstLink: "https://bpbd.kulonprogokab.go.id/publikasi/detail/banjir-bandang-kecil-terjang-dusun-di-girimulyo",
    firstPubIso: "2026-12-12T20:20:00.000Z",
    firstSnippetHas: "Aliran air dari perbukitan membawa material lumpur",
  },
  {
    id: "bpbd_bantul",
    items: 3,
    firstTitle: "Tanah Longsor Timbun Jalan Penghubung Dusun di Pundong, Bantul",
    firstLink: "https://bpbd.bantulkab.go.id/tanah-longsor-timbun-jalan-penghubung-dusun-di-pundong-bantul/",
    firstPubIso: "2026-12-13T02:00:00.000Z",
    firstSnippetHas: "Hujan lebat memicu tebing longsor dan menutup jalan dusun",
  },
  {
    id: "bpbd_gunungkidul",
    items: 3,
    firstTitle: "Aliran Deras dari Perbukitan Terjang Permukiman di Gunungkidul, Warga Selamatkan Diri",
    firstLink: "https://bpbd.gunungkidulkab.go.id/2026/12/13/aliran-deras-dari-perbukitan-terjang-permukiman-di-gunungkidul/",
    firstPubIso: "2026-12-13T01:30:00.000Z",
    firstSnippetHas: "Hujan lebat memicu limpasan air",
  },
  {
    id: "muhammadiyah",
    items: 3,
    firstTitle: "Muhammadiyah Terjunkan Tim Tanggap Darurat ke Lokasi Banjir Bandang di Sijunjung",
    firstLink: "https://muhammadiyah.or.id/2026/12/muhammadiyah-terjunkan-tim-tanggap-darurat-ke-lokasi-banjir-bandang-di-sijunjung/",
    firstPubIso: "2026-12-13T02:30:00.000Z",
    firstSnippetHas: "Tim relawan membantu pencarian korban",
  },
  {
    id: "mdmc_pp",
    items: 3,
    firstTitle: "Relawan MDMC Bantu Evakuasi Warga Terdampak Banjir Rendam Puluhan Rumah di Bantul",
    firstLink: "https://mdmc.or.id/berita/relawan-mdmc-bantu-evakuasi-warga-terdampak-banjir-rendam-puluhan-rumah-di-bantul/",
    firstPubIso: "2026-12-13T02:40:00.000Z",
    firstSnippetHas: "Banjir merendam puluhan rumah di bantaran sungai",
  },
  {
    id: "lazismu",
    items: 3,
    firstTitle: "Lazismu Salurkan Bantuan untuk Korban Banjir Rendam Rumah di Demak, Warga Mengungsi",
    firstLink: "https://lazismu.org/2026/12/13/lazismu-salurkan-bantuan-untuk-korban-banjir-rendam-rumah-di-demak/",
    firstPubIso: "2026-12-13T02:50:00.000Z",
    firstSnippetHas: "Bantuan makanan dan selimut disalurkan",
  },
];

function parseForSource(id: string) {
  const def = getRegistrySource(id);
  if (!def?.feed) throw new Error(`Sumber feed ${id} tidak ada di registri`);
  return {
    def,
    items: parseRssXml(loadFixture(id), def.feed.defaultPublisher, {
      titleSuffixPublisher: def.feed.titleSuffixPublisher,
      snippetMaxChars: def.feed.snippetMaxChars,
    }),
  };
}

beforeEach(() => {
  clearConditionalSourceCache();
});

afterEach(() => {
  clearConditionalSourceCache();
});

/* ===========================================================================================
 * A. Parsing per adaptor dari fixture luring
 * =========================================================================================== */

describe("N20-4 · A. parsing per adaptor dari fixture luring", () => {
  it("seluruh 14 fixture terdaftar di registri dan tersedia di disk", () => {
    expect(FIXTURES).toHaveLength(14);
    for (const f of FIXTURES) {
      expect(getRegistrySource(f.id)?.availability, f.id).toBe("tersedia");
      expect(fs.existsSync(path.join(FIXTURE_DIR, `${f.id}.xml`)), f.id).toBe(true);
    }
  });

  describe.each(FIXTURES)("$id", (fx) => {
    it("mengurai jumlah butir, judul, tautan, tanggal, dan cuplikan dengan benar", () => {
      const { items } = parseForSource(fx.id);
      expect(items).toHaveLength(fx.items);
      const first = items[0];
      expect(first.title).toBe(fx.firstTitle);
      expect(first.link).toBe(fx.firstLink);
      expect(new Date(Date.parse(first.pubDate)).toISOString()).toBe(fx.firstPubIso);
      expect(first.description).toContain(fx.firstSnippetHas);
    });

    it("atribusi penerbit = penerbit bawaan registri untuk SETIAP butir (judul ' - X' tidak dianggap penerbit)", () => {
      const { def, items } = parseForSource(fx.id);
      for (const item of items) expect(item.publisher).toBe(def.feed?.defaultPublisher);
    });

    it("hanya judul + cuplikan + tautan: isi penuh (content:encoded) dan markup tidak pernah terbawa", () => {
      const { def, items } = parseForSource(fx.id);
      const cap = def.feed?.snippetMaxChars ?? 0;
      for (const item of items) {
        const blob = `${item.title} ${item.description}`;
        expect(blob).not.toContain(FULL_BODY_MARKER);
        expect(blob).not.toMatch(/<[a-z!/][^>]*>/i);
        expect(item.description).not.toMatch(/&(#\d+|#x[0-9a-f]+|[a-z]+);/i);
        expect(item.description.length).toBeLessThanOrEqual(cap + 1);
        expect(item.link).toMatch(/^https:\/\//);
      }
    });
  });

  it("entitas numerik/ganda didekode: &#160; &#8211; &hellip; dan &amp;nbsp; (BPBD Bantul & Kulon Progo)", () => {
    const bantul = parseForSource("bpbd_bantul").items[0];
    expect(bantul.description).toContain("jalan dusun – warga dan relawan");
    expect(bantul.description).toContain("[…]");
    expect(bantul.description.startsWith("Hujan lebat")).toBe(true);

    const kulonProgo = parseForSource("bpbd_kulonprogo").items[0];
    expect(kulonProgo.description).toContain("Kulon Progo - Aliran air");
    expect(kulonProgo.description).not.toMatch(/nbsp|&amp;/);

    const mdmc = parseForSource("mdmc_pp").items[0];
    expect(mdmc.description).toContain("Bantul, 13 Desember 2026 – Banjir merendam");
  });

  it("cuplikan sangat panjang dipotong pada batas kata dengan elipsis (Radar Jogja)", () => {
    const { def, items } = parseForSource("radar_jogja");
    const cap = def.feed?.snippetMaxChars ?? 0;
    const longOne = items[0].description;
    expect(longOne.endsWith("…")).toBe(true);
    expect(longOne.length).toBeLessThanOrEqual(cap + 1);
    expect(longOne).not.toMatch(/\s…$/);
    // Tanpa batas (perilaku lama untuk sumber lama) teks utuh tetap terambil.
    const uncapped = parseRssXml(loadFixture("radar_jogja"), "Radar Jogja", { titleSuffixPublisher: false });
    expect(uncapped[0].description.length).toBeGreaterThan(cap + 1);
    // Markup HTML-escaped dibersihkan menjadi teks polos.
    expect(longOne).not.toMatch(/href|<|&lt;/i);
  });

  it("struktur nyata yang tidak lazim tidak merusak parsing (tag nyasar, BOM, tanpa deklarasi XML, <idnews>, <img>)", () => {
    expect(parseForSource("radar_jogja").items.map((i) => i.link)).toEqual(
      expect.arrayContaining(["https://radarjogja.jawapos.com/sleman/2026/12/13/banjir-lahar-hujan-merapi-putus-jalur-di-kali-boyong/"])
    );
    const kumparan = loadFixture("kumparan");
    expect(kumparan.startsWith("﻿") || kumparan.startsWith("<rss")).toBe(true);
    expect(parseForSource("kumparan").items).toHaveLength(3);
    expect(parseForSource("sindonews").items[0].link).not.toContain("4000001</idnews>");
    expect(parseForSource("tempo_nasional").items[0].link).toMatch(/^https:\/\/nasional\.tempo\.co\/read\//);
  });
});

/* ===========================================================================================
 * B. Perilaku parser umum (kompatibel mundur)
 * =========================================================================================== */

describe("N20-4 · B. parseRssXml — kompatibel mundur dan opsi baru", () => {
  const googleStyle = `<rss><channel>
    <item><title>Banjir Rendam Rumah di Bantul - ANTARA News</title><link>https://x.test/1</link><pubDate>Sun, 13 Dec 2026 08:00:00 +0700</pubDate><description>Ringkas.</description></item>
    <item><title>Gempa Guncang Bantul - Warga Panik</title><link>https://x.test/2</link><pubDate>Sun, 13 Dec 2026 08:00:00 +0700</pubDate><description>Ringkas.</description></item>
    <item><title>Berita Bersumber</title><source url="https://x.test">Media Eksplisit</source><link>https://x.test/3</link></item>
    <item><title></title><link>https://x.test/4</link></item>
  </channel></rss>`;

  it("perilaku lama (default): akhiran ' - Penerbit' pada judul dibaca sebagai penerbit; <source> diutamakan; judul kosong dibuang", () => {
    const items = parseRssXml(googleStyle, "Bawaan");
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ title: "Banjir Rendam Rumah di Bantul", publisher: "ANTARA News" });
    expect(items[1]).toMatchObject({ title: "Gempa Guncang Bantul", publisher: "Warga Panik" });
    expect(items[2]).toMatchObject({ title: "Berita Bersumber", publisher: "Media Eksplisit" });
  });

  it("titleSuffixPublisher=false: judul utuh dan penerbit = bawaan (untuk feed penerbit langsung)", () => {
    const items = parseRssXml(googleStyle, "Penerbit Langsung", { titleSuffixPublisher: false });
    expect(items[0]).toMatchObject({ title: "Banjir Rendam Rumah di Bantul - ANTARA News", publisher: "Penerbit Langsung" });
    expect(items[1]).toMatchObject({ title: "Gempa Guncang Bantul - Warga Panik", publisher: "Penerbit Langsung" });
    // <source> eksplisit tetap dihormati (agregator yang menyertakannya).
    expect(items[2]).toMatchObject({ publisher: "Media Eksplisit" });
  });

  it("decodeHtmlEntities: bernama, numerik desimal/heksa, CDATA, tag dibuang, spasi dirapikan, titik kode tidak sah diabaikan", () => {
    expect(decodeHtmlEntities("<![CDATA[A &amp; B]]>")).toBe("A & B");
    expect(decodeHtmlEntities("a&#160;b&#8211;c&#x2013;d")).toBe("a b–c–d");
    expect(decodeHtmlEntities("lanjut&hellip; &rsquo;ok&rdquo; &ldquo;x&rdquo;")).toBe("lanjut… ’ok” “x”");
    expect(decodeHtmlEntities("&lt;p&gt;Teks &amp;nbsp;rapi&lt;/p&gt;")).toBe("Teks rapi");
    expect(decodeHtmlEntities("x&#99999999;y&#xD800;z")).toBe("xyz");
    expect(decodeHtmlEntities("  banyak \n\n spasi\t di sini  ")).toBe("banyak spasi di sini");
  });

  it("capSnippet: tidak mengubah teks pendek; memotong di batas kata; selalu ≤ maks+1; menangani teks tanpa spasi", () => {
    expect(capSnippet("pendek saja", 50)).toBe("pendek saja");
    const long = "kata ".repeat(200).trim();
    const capped = capSnippet(long, 60);
    expect(capped.endsWith("…")).toBe(true);
    expect(capped.length).toBeLessThanOrEqual(61);
    expect(capped.slice(0, -1).endsWith(" ")).toBe(false);
    const noSpace = capSnippet("x".repeat(500), 80);
    expect(noSpace.length).toBe(81);
    expect(capSnippet("", 10)).toBe("");
    expect(capSnippet("abc", 0)).toBe("abc");
  });

  it("looksLikeFeed: mengenali RSS/Atom/RDF; menolak halaman HTML (tantangan WAF/soft-404) dan teks kosong", () => {
    expect(looksLikeFeed(loadFixture("harian_jogja"))).toBe(true);
    expect(looksLikeFeed(loadFixture("kumparan"))).toBe(true);
    expect(looksLikeFeed('<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"></feed>')).toBe(true);
    expect(looksLikeFeed("<rss version='2.0'><channel></channel></rss>")).toBe(true);
    expect(looksLikeFeed("<!doctype html><html><head><title>Just a moment...</title></head></html>")).toBe(false);
    expect(looksLikeFeed("Not Found")).toBe(false);
    expect(looksLikeFeed("")).toBe(false);
  });

  it("decodeFeedBytes: UTF-8 (BOM dibuang), deklarasi ISO-8859-1 dihormati, label tak dikenal jatuh ke UTF-8 tanpa melempar", () => {
    const utf8 = new TextEncoder().encode("﻿<rss><channel><title>Cafe – ok</title></channel></rss>");
    expect(decodeFeedBytes(utf8)).toBe("<rss><channel><title>Cafe – ok</title></channel></rss>");

    const latin1 = Uint8Array.from([
      ...new TextEncoder().encode('<?xml version="1.0" encoding="ISO-8859-1"?><rss><channel><title>Caf'),
      0xe9,
      ...new TextEncoder().encode("</title></channel></rss>"),
    ]);
    expect(decodeFeedBytes(latin1)).toContain("Café");

    const unknown = new TextEncoder().encode('<?xml version="1.0" encoding="x-tidak-ada"?><rss><channel><title>Aman</title></channel></rss>');
    expect(() => decodeFeedBytes(unknown)).not.toThrow();
    expect(decodeFeedBytes(unknown)).toContain("Aman");
    expect(decodeFeedBytes(unknown.buffer.slice(unknown.byteOffset, unknown.byteOffset + unknown.byteLength))).toContain("Aman");
  });
});

/* ===========================================================================================
 * C. Adaptor jaringan: single-flight, ETag, interval, timeout, backoff, luring
 * =========================================================================================== */

interface RecordedCall {
  url: string;
  headers: Record<string, string>;
}

function makeScriptedFetch(script: Array<() => Response | Promise<Response>>): {
  fetchFn: typeof fetch;
  calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  let i = 0;
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, headers: { ...((init?.headers as Record<string, string> | undefined) ?? {}) } });
    const step = script[Math.min(i, script.length - 1)];
    i += 1;
    return step();
  }) as typeof fetch;
  return { fetchFn, calls };
}

const rssOk = (id: string, headers: Record<string, string> = {}) => () =>
  new Response(loadFixture(id), { status: 200, headers: { "content-type": "application/rss+xml; charset=utf-8", ...headers } });

describe("N20-4 · C. adaptor jaringan", () => {
  const def = getRegistrySource("bpbd_bantul");
  if (!def) throw new Error("registri harus memuat bpbd_bantul");
  const intervalMs = def.intervalSec * 1000;

  it("konstanta: timeout 6 detik, UA generik tanpa data pribadi, konkurensi 8; timeout dibatasi ≤ 6 detik", () => {
    expect(FEED_FETCH_TIMEOUT_MS).toBe(6000);
    expect(FEED_MAX_CONCURRENCY).toBe(8);
    expect(FEED_USER_AGENT).toBe("MDIS-MDMC/0.1 (DisasterNewsMonitor)");
    expect(FEED_USER_AGENT).not.toMatch(/@|\.com|\.id/);
    expect(resolveFeedTimeoutMs(undefined)).toBe(6000);
    expect(resolveFeedTimeoutMs(20)).toBe(20);
    expect(resolveFeedTimeoutMs(60_000)).toBe(6000);
    expect(resolveFeedTimeoutMs(0)).toBe(6000);
    expect(resolveFeedTimeoutMs(Number.NaN)).toBe(6000);
  });

  it("permintaan: GET ke URL registri, hanya header accept + user-agent (tanpa kredensial/kunci)", async () => {
    const { fetchFn, calls } = makeScriptedFetch([rssOk("bpbd_bantul")]);
    const res = await fetchRegistryFeed(def, { fetchFn, nowMs: () => T0 });
    expect(res.ok).toBe(true);
    expect(res.health.status).toBe("ok");
    expect(res.value).toHaveLength(3);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(def.url);
    expect(Object.keys(calls[0].headers).sort()).toEqual(["accept", "user-agent"]);
    expect(calls[0].headers["user-agent"]).toBe(FEED_USER_AGENT);
    expect(buildFeedRequestHeaders()).toEqual(calls[0].headers);
    for (const k of Object.keys(calls[0].headers)) expect(k).not.toMatch(/authorization|cookie|api[-_]?key|token/i);
  });

  it("ETag/Last-Modified: setelah interval lewat dikirim If-None-Match; 304 mempertahankan cache tanpa parse ulang", async () => {
    const { fetchFn, calls } = makeScriptedFetch([
      rssOk("bpbd_bantul", { etag: '"v1"', "last-modified": "Sun, 13 Dec 2026 02:00:00 GMT" }),
      () => new Response(null, { status: 304, headers: { etag: '"v1"' } }),
    ]);
    const first = await fetchRegistryFeed(def, { fetchFn, nowMs: () => T0 });
    expect(first.health.status).toBe("ok");

    const second = await fetchRegistryFeed(def, { fetchFn, nowMs: () => T0 + intervalMs + 1 });
    expect(calls).toHaveLength(2);
    expect(calls[1].headers["if-none-match"]).toBe('"v1"');
    expect(calls[1].headers["if-modified-since"]).toBe("Sun, 13 Dec 2026 02:00:00 GMT");
    expect(second.ok).toBe(true);
    expect(second.notModified).toBe(true);
    expect(second.health.status).toBe("cached_304");
    expect(second.value).toBe(first.value);
  });

  it("interval minimum: pemanggilan sebelum interval tidak menyentuh jaringan dan mengembalikan cache (sopan terhadap situs kecil)", async () => {
    expect(intervalMs).toBeGreaterThan(60_000);
    const { fetchFn, calls } = makeScriptedFetch([rssOk("bpbd_bantul")]);
    const first = await fetchRegistryFeed(def, { fetchFn, nowMs: () => T0 });
    const second = await fetchRegistryFeed(def, { fetchFn, nowMs: () => T0 + 60_000 });
    const third = await fetchRegistryFeed(def, { fetchFn, nowMs: () => T0 + intervalMs - 1 });
    expect(calls).toHaveLength(1);
    for (const r of [second, third]) {
      expect(r.ok).toBe(true);
      expect(r.notModified).toBe(true);
      expect(r.value).toBe(first.value);
      expect(r.health.status).toBe("ok");
    }
    const fourth = await fetchRegistryFeed(def, { fetchFn, nowMs: () => T0 + intervalMs });
    expect(calls).toHaveLength(2);
    expect(fourth.ok).toBe(true);
  });

  it("sumber lama berinterval 60 dtk tidak dibatasi interval minimum (perilaku lama tetap)", async () => {
    const legacy = getRegistrySource("antara_terkini");
    if (!legacy) throw new Error("antara_terkini harus ada");
    const { fetchFn, calls } = makeScriptedFetch([rssOk("liputan6_news")]);
    await fetchRegistryFeed(legacy, { fetchFn, nowMs: () => T0 });
    await fetchRegistryFeed(legacy, { fetchFn, nowMs: () => T0 + 1 });
    await fetchRegistryFeed(legacy, { fetchFn, nowMs: () => T0 + 2 });
    expect(calls).toHaveLength(3);
  });

  it("timeout: permintaan yang menggantung dibatalkan, status 'backoff', tidak melempar", async () => {
    const hanging = (async (_input: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("The operation was aborted"), { name: "AbortError" })));
      })) as typeof fetch;
    const res = await fetchRegistryFeed(def, { fetchFn: hanging, nowMs: () => T0, timeoutMs: 25 });
    expect(res.ok).toBe(false);
    expect(res.value).toBeUndefined();
    expect(res.health.status).toBe("backoff");
    expect(res.health.nextRetryAt).toBe(new Date(T0 + 120_000).toISOString());
  });

  it("backoff per sumber 120→300→600 dtk; selama jendela tidak menyentuh jaringan; 429 menghormati Retry-After", async () => {
    const { fetchFn, calls } = makeScriptedFetch([
      () => new Response("galat", { status: 500 }),
      () => new Response("galat", { status: 500 }),
      () => new Response("galat", { status: 500 }),
      () => new Response("galat", { status: 500 }),
    ]);
    const r1 = await fetchRegistryFeed(def, { fetchFn, nowMs: () => T0 });
    expect(r1.ok).toBe(false);
    expect(r1.health.status).toBe("backoff");
    expect(r1.health.nextRetryAt).toBe(new Date(T0 + 120_000).toISOString());
    expect(r1.httpStatus).toBe(500);

    const skipped = await fetchRegistryFeed(def, { fetchFn, nowMs: () => T0 + 60_000 });
    expect(skipped.skippedDueToBackoff).toBe(true);
    expect(calls).toHaveLength(1);

    const r2 = await fetchRegistryFeed(def, { fetchFn, nowMs: () => T0 + 121_000 });
    expect(r2.health.nextRetryAt).toBe(new Date(T0 + 121_000 + 300_000).toISOString());
    const r3 = await fetchRegistryFeed(def, { fetchFn, nowMs: () => T0 + 121_000 + 300_001 });
    expect(r3.health.nextRetryAt).toBe(new Date(T0 + 121_000 + 300_001 + 600_000).toISOString());
    expect(calls).toHaveLength(3);

    clearConditionalSourceCache();
    const limited = makeScriptedFetch([() => new Response("terlalu sering", { status: 429, headers: { "retry-after": "300" } })]);
    const rl = await fetchRegistryFeed(def, { fetchFn: limited.fetchFn, nowMs: () => T0 });
    expect(rl.health.status).toBe("backoff");
    expect(rl.health.nextRetryAt).toBe(new Date(T0 + 300_000).toISOString());
  });

  it("fallback luring: jaringan putus setelah sukses ⇒ cache terakhir tetap dikembalikan, status 'offline', tidak melempar", async () => {
    const offline = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const { fetchFn } = makeScriptedFetch([rssOk("bpbd_bantul")]);
    const first = await fetchRegistryFeed(def, { fetchFn, nowMs: () => T0 });
    const second = await fetchRegistryFeed(def, { fetchFn: offline, nowMs: () => T0 + intervalMs + 1 });
    expect(second.ok).toBe(false);
    expect(second.health.status).toBe("offline");
    expect(second.value).toBe(first.value);
    expect(second.health.lastSuccessAt).toBe(new Date(T0).toISOString());
    await expect(fetchRegistryFeed(def, { fetchFn: offline, nowMs: () => T0 + 10 * intervalMs })).resolves.toBeDefined();
  });

  it("tanpa jaringan sejak awal: hasil 'offline' tanpa nilai, tidak melempar (bahkan bila fetch melempar sinkron)", async () => {
    const throwsSync = (() => {
      throw new Error("tidak ada jaringan");
    }) as unknown as typeof fetch;
    const res = await fetchRegistryFeed(def, { fetchFn: throwsSync, nowMs: () => T0 });
    expect(res.ok).toBe(false);
    expect(res.value).toBeUndefined();
    expect(res.health.status).toBe("offline");
    expect(res.errorMessage).toBeTruthy();
  });

  it("HTTP 403/404 ⇒ 'offline' (bukan error 500); respons 200 yang bukan feed (halaman tantangan WAF) ⇒ gagal, bukan 'ok' kosong", async () => {
    const forbidden = makeScriptedFetch([() => new Response("Forbidden", { status: 403 })]);
    const r403 = await fetchRegistryFeed(def, { fetchFn: forbidden.fetchFn, nowMs: () => T0 });
    expect(r403.ok).toBe(false);
    expect(r403.health.status).toBe("offline");
    expect(r403.httpStatus).toBe(403);

    clearConditionalSourceCache();
    const challenge = makeScriptedFetch([
      () => new Response("<!doctype html><html><head><title>Just a moment...</title></head><body>cf</body></html>", { status: 200 }),
    ]);
    const rWaf = await fetchRegistryFeed(def, { fetchFn: challenge.fetchFn, nowMs: () => T0 });
    expect(rWaf.ok).toBe(false);
    expect(rWaf.health.status).toBe("offline");
    expect(rWaf.errorMessage).toMatch(/feed/i);
    expect(rWaf.value).toBeUndefined();
  });

  it("feed valid tetapi kosong tetap 'ok' (bukan kegagalan)", async () => {
    const empty = makeScriptedFetch([() => new Response("<?xml version='1.0'?><rss version='2.0'><channel><title>Kosong</title></channel></rss>", { status: 200 })]);
    const res = await fetchRegistryFeed(def, { fetchFn: empty.fetchFn, nowMs: () => T0 });
    expect(res.ok).toBe(true);
    expect(res.value).toEqual([]);
    expect(res.health.status).toBe("ok");
  });

  it("respons berukuran tidak wajar ditolak sebelum diparse (batas FEED_MAX_BYTES) — konten web tak tepercaya tidak membebani memori", async () => {
    expect(FEED_MAX_BYTES).toBe(3 * 1024 * 1024);
    const byHeader = makeScriptedFetch([
      () => new Response("<rss></rss>", { status: 200, headers: { "content-length": String(FEED_MAX_BYTES + 1) } }),
    ]);
    const r1 = await fetchRegistryFeed(def, { fetchFn: byHeader.fetchFn, nowMs: () => T0 });
    expect(r1.ok).toBe(false);
    expect(r1.value).toBeUndefined();
    expect(r1.health.status).toBe("offline");
    expect(r1.errorMessage).toMatch(/terlalu besar/i);

    clearConditionalSourceCache();
    const byBody = makeScriptedFetch([
      () => new Response(`<rss><channel><title>${"x".repeat(FEED_MAX_BYTES + 16)}</title></channel></rss>`, { status: 200 }),
    ]);
    const r2 = await fetchRegistryFeed(def, { fetchFn: byBody.fetchFn, nowMs: () => T0 });
    expect(r2.ok).toBe(false);
    expect(r2.health.status).toBe("offline");
    expect(r2.errorMessage).toMatch(/terlalu besar/i);
  });

  it("sumber tidak tersedia/nonaktif atau tanpa spesifikasi feed tidak pernah menyentuh jaringan", async () => {
    const { fetchFn, calls } = makeScriptedFetch([rssOk("bpbd_bantul")]);
    const unavailable = getRegistrySource("tribun_jogja");
    const adapterOnly = getRegistrySource("bmkg_autogempa");
    if (!unavailable || !adapterOnly) throw new Error("registri harus memuat tribun_jogja dan bmkg_autogempa");
    const r1 = await fetchRegistryFeed(unavailable, { fetchFn, nowMs: () => T0 });
    const r2 = await fetchRegistryFeed(adapterOnly, { fetchFn, nowMs: () => T0 });
    const r3 = await fetchRegistryFeed({ ...def, enabled: false }, { fetchFn, nowMs: () => T0 });
    for (const r of [r1, r2, r3]) {
      expect(r.ok).toBe(false);
      expect(r.value).toBeUndefined();
      expect(r.health.status).toBe("offline");
      expect(r.errorMessage).toBeTruthy();
    }
    expect(calls).toHaveLength(0);
  });

  it("satu sumber gagal tidak mengganggu sumber lain (isolasi backoff per sumber)", async () => {
    const other = getRegistrySource("mdmc_pp");
    if (!other) throw new Error("mdmc_pp harus ada");
    const fetchFn = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === def.url) return new Response("galat", { status: 503 });
      return rssOk("mdmc_pp")();
    }) as typeof fetch;
    const [a, b] = await fetchRegistryFeeds([def, other], { fetchFn, nowMs: () => T0 });
    expect(a.health.status).toBe("backoff");
    expect(b.health.status).toBe("ok");
    expect(b.value).toHaveLength(3);
  });
});

/* ===========================================================================================
 * C2. Perilaku jaringan untuk SETIAP feed baru (adaptor generik, 14 sumber × skenario L2 N20-4)
 * =========================================================================================== */

describe("N20-4 · C2. perilaku jaringan per sumber (ETag 304, luring, timeout/backoff, 403, atribusi)", () => {
  for (const fx of FIXTURES) {
    it(`${fx.id}: 200 → 304 → luring → timeout → 403 → 429, atribusi penerbit bawaan, tidak pernah melempar`, async () => {
      const source = getRegistrySource(fx.id);
      if (!source?.feed) throw new Error(`${fx.id} harus terdaftar sebagai feed`);
      const interval = source.intervalSec * 1000;

      // 200 dengan ETag: butir terparse dan atribusi = penerbit bawaan sumber.
      const { fetchFn, calls } = makeScriptedFetch([
        rssOk(fx.id, { etag: `"${fx.id}-v1"` }),
        () => new Response(null, { status: 304, headers: { etag: `"${fx.id}-v1"` } }),
      ]);
      const first = await fetchRegistryFeed(source, { fetchFn, nowMs: () => T0 });
      expect(first.ok).toBe(true);
      expect(first.health.status).toBe("ok");
      expect(first.value).toHaveLength(fx.items);
      for (const item of first.value ?? []) expect(item.publisher).toBe(source.feed.defaultPublisher);
      expect(calls[0].url).toBe(source.url);

      // ETag 304: cache dipertahankan (referensi sama), tanpa parse ulang.
      const notModified = await fetchRegistryFeed(source, { fetchFn, nowMs: () => T0 + interval + 1 });
      expect(calls[1].headers["if-none-match"]).toBe(`"${fx.id}-v1"`);
      expect(notModified.health.status).toBe("cached_304");
      expect(notModified.value).toBe(first.value);

      // Luring setelah sukses: cache terakhir tetap dikembalikan, status 'offline', tidak melempar.
      const offline = (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch;
      const lost = await fetchRegistryFeed(source, { fetchFn: offline, nowMs: () => T0 + 2 * interval + 2 });
      expect(lost.ok).toBe(false);
      expect(lost.health.status).toBe("offline");
      expect(lost.value).toBe(first.value);

      // Timeout ≤ 6 detik: 'backoff' tanpa melempar.
      clearConditionalSourceCache();
      const hanging = (async (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("The operation was aborted"), { name: "AbortError" })));
        })) as typeof fetch;
      const timedOut = await fetchRegistryFeed(source, { fetchFn: hanging, nowMs: () => T0, timeoutMs: 20 });
      expect(timedOut.ok).toBe(false);
      expect(timedOut.health.status).toBe("backoff");

      // 403 (perlindungan bot) → 'offline', bukan galat server; 429 → 'backoff' menghormati Retry-After.
      clearConditionalSourceCache();
      const forbidden = await fetchRegistryFeed(source, {
        fetchFn: makeScriptedFetch([() => new Response("Forbidden", { status: 403 })]).fetchFn,
        nowMs: () => T0,
      });
      expect(forbidden.health.status).toBe("offline");
      expect(forbidden.httpStatus).toBe(403);

      clearConditionalSourceCache();
      const limited = await fetchRegistryFeed(source, {
        fetchFn: makeScriptedFetch([() => new Response("terlalu sering", { status: 429, headers: { "retry-after": "300" } })]).fetchFn,
        nowMs: () => T0,
      });
      expect(limited.health.status).toBe("backoff");
      expect(limited.health.nextRetryAt).toBe(new Date(T0 + 300_000).toISOString());
    });
  }
});

/* ===========================================================================================
 * D. Konkurensi terbatas
 * =========================================================================================== */

describe("N20-4 · D. konkurensi terbatas", () => {
  it("mapWithConcurrency menjaga urutan hasil dan tidak pernah melebihi batas", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const out = await mapWithConcurrency([...Array(20).keys()], 4, async (n) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 3));
      inFlight -= 1;
      return n * 2;
    });
    expect(out).toEqual([...Array(20).keys()].map((n) => n * 2));
    expect(maxInFlight).toBeLessThanOrEqual(4);
    expect(maxInFlight).toBeGreaterThan(1);
    expect(await mapWithConcurrency([], 4, async (n: number) => n)).toEqual([]);
    // Batas tidak sah dipaksa menjadi minimal 1 (tidak menggantung).
    expect(await mapWithConcurrency([1, 2, 3], 0, async (n) => n + 1)).toEqual([2, 3, 4]);
  });

  it("fetchRegistryFeeds mengambil seluruh feed aktif paralel dengan batas, hasil searah urutan registri, tanpa melempar", async () => {
    const defs = getEnabledFeedSources();
    expect(defs.length).toBeGreaterThanOrEqual(22);
    let inFlight = 0;
    let maxInFlight = 0;
    const fetchFn = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 4));
      inFlight -= 1;
      const owner = defs.find((d) => d.url === url);
      const fixtureId = owner && FIXTURES.some((f) => f.id === owner.id) ? owner.id : "liputan6_news";
      return new Response(loadFixture(fixtureId), { status: 200 });
    }) as typeof fetch;

    const results = await fetchRegistryFeeds(defs, { fetchFn, nowMs: () => T0, concurrency: 5 });
    expect(results).toHaveLength(defs.length);
    expect(maxInFlight).toBeLessThanOrEqual(5);
    expect(maxInFlight).toBeGreaterThan(1);
    results.forEach((res, idx) => {
      expect(res.ok, defs[idx].id).toBe(true);
      expect(res.value?.[0]?.publisher, defs[idx].id).toBeTruthy();
    });
    // Penerbit tiap hasil = penerbit bawaan sumber itu (urutan terjaga, bukan tertukar).
    const newOnes = defs.filter((d) => FIXTURES.some((f) => f.id === d.id));
    for (const d of newOnes) {
      const res = results[defs.indexOf(d)];
      expect(res.value?.[0]?.publisher).toBe(d.feed?.defaultPublisher);
    }
  });
});
