/**
 * N25-2 · Integrasi jalur produksi `fetchNewsIncidents`: klaster kejadian, pemilihan adil, batas nasional dari env, dan
 * galat layanan ArcGIS BNPB sebagai kegagalan sumber. Tanpa jaringan (master I-5): fetch disuntikkan.
 */
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchBnpbGeoportalIncidents } from "@/lib/live/bnpbGeoportalSource";
import { INDONESIA_38_PROVINCES } from "@/lib/live/indonesiaGeocoder";
import { fetchNewsIncidents } from "@/lib/live/newsScraper";
import { clearConditionalSourceCache } from "@/lib/live/singleFlight";
import { getRegistrySource } from "@/lib/live/sourceRegistry";

interface Item {
  id: string;
  title: string;
  snippet: string;
  publisher: string;
}

const FIXTURE = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "data", "fixtures", "news-coverage-n25.json"), "utf8")
) as { items: Item[]; referenceNow: string };
const NOW = Date.parse(FIXTURE.referenceNow);
const byId = (id: string): Item => FIXTURE.items.find((i) => i.id === id) as Item;

function rssRow(title: string, description: string, link: string, pubDate: string, publisher: string): string {
  return `<item><title><![CDATA[${title} - ${publisher}]]></title><link>${link}</link><pubDate>${pubDate}</pubDate><description><![CDATA[${description}]]></description><source url="https://contoh.invalid">${publisher}</source></item>`;
}

function rss(rows: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Uji</title>${rows.join("")}</channel></rss>`;
}

function respond(body: string): typeof fetch {
  return (async () => new Response(body, { status: 200, headers: { "content-type": "application/rss+xml; charset=utf-8" } })) as typeof fetch;
}

async function scrape(body: string, extra: Record<string, unknown> = {}) {
  clearConditionalSourceCache();
  const source = getRegistrySource("google_news_nasional");
  expect(source).toBeDefined();
  return fetchNewsIncidents({
    fetchFn: respond(body),
    nowMs: () => NOW,
    feedSources: [source as NonNullable<typeof source>],
    ...extra,
  });
}

beforeEach(() => {
  clearConditionalSourceCache();
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("MDIS_NEWS_MAX_AGE_HOURS", "");
  vi.stubEnv("MDIS_NEWS_MAX_NATIONAL", "");
});

describe("N25-2 · klaster kejadian pada jalur produksi", () => {
  it("tiga artikel tentang banjir Bima menjadi SATU insiden dengan tiga sumber penguat; Dompu tetap insiden terpisah", async () => {
    const bima = ["K037", "K039", "K041"].map((id, idx) => {
      const it = byId(id);
      return rssRow(it.title, it.snippet, `https://contoh.invalid/bima/${idx}`, `Sun, 13 Dec 2026 0${idx + 1}:00:00 GMT`, ["Media Contoh Nasional", "Kanal Berita Daerah", "Warta Kota Contoh"][idx]);
    });
    const dompu = byId("K043");
    const rows = [...bima, rssRow(dompu.title, dompu.snippet, "https://contoh.invalid/dompu/0", "Sun, 13 Dec 2026 02:00:00 GMT", "Portal Bencana Contoh")];
    const result = await scrape(rss(rows));
    expect(result.incidents).toHaveLength(2);
    const bimaIncident = result.incidents.find((i) => /bima|madapangga/i.test(i.title));
    expect(bimaIncident).toBeDefined();
    expect(bimaIncident?.corroboratingSources).toHaveLength(3);
    expect(new Set((bimaIncident?.corroboratingSources ?? []).map((s) => s.sourceName)).size).toBe(3);
    // semua butir klaster tetap tercatat "lolos" pada pemantau dengan id insiden primer yang sama
    const cycle = result.perSource?.[0];
    const ids = cycle?.items.filter((i) => i.outcome === "lolos").map((i) => i.incidentId);
    expect(ids).toHaveLength(4);
    expect(ids?.filter((id) => id === bimaIncident?.id)).toHaveLength(3);
  });

  it("insiden primer stabil: butir terbit paling awal; urutan umpan tidak mengubahnya", async () => {
    const rows = ["K037", "K039", "K041"].map((id, idx) => {
      const it = byId(id);
      return rssRow(it.title, it.snippet, `https://contoh.invalid/bima/${idx}`, `Sun, 13 Dec 2026 0${idx + 1}:00:00 GMT`, ["Media Contoh Nasional", "Kanal Berita Daerah", "Warta Kota Contoh"][idx]);
    });
    const a = await scrape(rss(rows));
    const b = await scrape(rss([...rows].reverse()));
    expect(a.incidents).toHaveLength(1);
    expect(b.incidents).toHaveLength(1);
    expect(b.incidents[0].id).toBe(a.incidents[0].id);
    expect(a.incidents[0].title).toBe(byId("K037").title);
  });
});

describe("N25-2 · pemilihan adil dan batas nasional", () => {
  function provincesRss(): string {
    const hazards = ["Banjir Rendam Puluhan Rumah di", "Tanah Longsor Timbun Rumah Warga di"];
    return rss(
      INDONESIA_38_PROVINCES.map((province, index) =>
        rssRow(`${hazards[index % 2]} ${province}, Warga Mengungsi`, `Petugas gabungan mengevakuasi warga di ${province}.`, `https://contoh.invalid/p/${index}`, "Sun, 13 Dec 2026 02:00:00 GMT", `Media ${index}`)
      )
    );
  }

  it("batas bawaan tidak membuang butir valid dan lebih dari 18 butir nasional tampil", async () => {
    const all = await scrape(provincesRss(), { maxNationalItems: 1000 });
    const bounded = await scrape(provincesRss());
    expect(all.incidents.length).toBeGreaterThan(18);
    expect(bounded.incidents.length).toBe(all.incidents.length);
  });

  it("batas ketat memilih adil lintas provinsi (bukan first-come): satu butir per provinsi didahulukan", async () => {
    const crowded: string[] = [];
    const villages = ["Sukamaju", "Karangrejo", "Mekarsari", "Pagerwojo", "Kemiri", "Banjarsari", "Wonorejo", "Ngadirejo", "Kedungmulyo", "Pandanwangi", "Rejosari", "Sumbermanis"];
    villages.forEach((village, i) => {
      crowded.push(rssRow(`Banjir Rendam Rumah Warga di Desa ${village}, Jawa Timur, Warga Mengungsi`, `Evakuasi warga di Desa ${village}.`, `https://contoh.invalid/jt/${i}`, `Sun, 13 Dec 2026 0${(i % 9) + 1}:00:00 GMT`, `Media JT ${i}`));
    });
    const others = ["Aceh", "Bali", "Gorontalo", "Maluku"].map((province, i) =>
      rssRow(`Banjir Rendam Puluhan Rumah di ${province}, Warga Mengungsi`, `Evakuasi warga di ${province}.`, `https://contoh.invalid/o/${i}`, "Sat, 12 Dec 2026 20:00:00 GMT", `Media O ${i}`)
    );
    const result = await scrape(rss([...crowded, ...others]), { maxNationalItems: 5 });
    expect(result.incidents).toHaveLength(5);
    const provinces = new Set(result.incidents.map((i) => i.provinceName));
    for (const province of ["Aceh", "Bali", "Gorontalo", "Maluku"]) expect(provinces.has(province), province).toBe(true);
    // butir terpilih tetap tercatat "lolos"; yang tertahan batas tidak membawa id insiden (perilaku N20-5)
    const outcomes = result.perSource?.[0].items.filter((i) => i.outcome === "lolos") ?? [];
    expect(outcomes.length).toBe(16);
    expect(outcomes.filter((o) => o.incidentId).length).toBe(5);
  });

  it("MDIS_NEWS_MAX_NATIONAL membatasi jumlah insiden nasional", async () => {
    vi.stubEnv("MDIS_NEWS_MAX_NATIONAL", "7");
    const result = await scrape(provincesRss());
    // batas ini hanya untuk cakupan NASIONAL; butir DIY (provinsi DI Yogyakarta ikut dalam 38) memakai batas DIY sendiri
    const national = result.incidents.filter((i) => i.regionScope === "NASIONAL");
    expect(national).toHaveLength(7);
    expect(result.incidents.length - national.length).toBeLessThanOrEqual(1);
  });
});

describe("N25-2 · galat layanan ArcGIS BNPB = kegagalan sumber", () => {
  it("badan {error:{code:404,message:'Service not found'}} dengan HTTP 200 -> offline, bukan 'live' kosong", async () => {
    clearConditionalSourceCache();
    const fetchFn = (async () =>
      new Response(JSON.stringify({ error: { code: 404, message: "Service not found", details: [] } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch;
    const result = await fetchBnpbGeoportalIncidents({ fetchFn, nowMs: () => NOW });
    expect(result.status).toBe("offline");
    expect(result.incidents).toEqual([]);
    expect(result.sourceStatus.status).toBe("offline");
  });

  it("respons normal berisi features tetap diproses (tidak ada regresi)", async () => {
    clearConditionalSourceCache();
    const fetchFn = (async () =>
      new Response(JSON.stringify({ features: [] }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
    const result = await fetchBnpbGeoportalIncidents({ fetchFn, nowMs: () => NOW });
    expect(result.status).toBe("live");
    expect(result.incidents).toEqual([]);
  });
});
