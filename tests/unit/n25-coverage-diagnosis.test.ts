/**
 * N25-1 · Bukti diagnosis D-1…D-5 (Track G, lampiran L5 §1) atas fixture SINTETIS `news-coverage-n25.json`.
 *
 * Tanpa jaringan (master I-5). Tes yang MEMBUKTIKAN kekurangan yang ada kini ditandai `it.fails` dengan komentar kartu
 * pembalik (preseden N20-1 → N20-2): ketika kartu pembalik memperbaikinya, `it.fails` berubah menjadi `it`.
 *   - D-1 (saringan menolak kejadian nyata)         → dibalik oleh N25-3
 *   - D-2 (kueri tak memuat kata kunci/wilayah)      → dibalik oleh N25-2
 *   - D-3 (geocode turun ke provinsi/kota salah)     → dibalik oleh N25-3
 *   - D-4 (fase "surut/tersisa" tak dikenali)        → dibalik oleh N25-4
 *   - D-5 (batas 18 butir first-come memangkas)      → dibalik oleh N25-2
 * Tes pagar (presisi: butir negatif tetap ditolak) berstatus `it` biasa sejak kartu ini.
 */
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { geocodeCleanNewsText, INDONESIA_38_PROVINCES } from "@/lib/live/indonesiaGeocoder";
import { geocodeNewsArticle } from "@/lib/live/newsGeocoder";
import { evaluateNewsRelevance } from "@/lib/live/newsFilterEngine";
import { hasHazardVocabulary } from "@/lib/live/newsGate";
import { fetchNewsIncidents } from "@/lib/live/newsScraper";
import { clearConditionalSourceCache } from "@/lib/live/singleFlight";
import { getRegistrySource, LIVE_SOURCE_REGISTRY } from "@/lib/live/sourceRegistry";

interface CoverageItem {
  id: string;
  event: string;
  title: string;
  snippet: string;
  publisher: string;
  pubDate: string;
  expect: "TERIMA" | "TOLAK";
  hazard: string;
  regionExpected?: { provinsi: string; kabupaten: string };
  kelurahanExpected?: string[];
  impactExpected?: Record<string, number | string>;
}

const FIXTURE = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "data", "fixtures", "news-coverage-n25.json"), "utf8")
) as { items: CoverageItem[]; referenceNow: string };
const ITEMS = FIXTURE.items;
const POSITIVES = ITEMS.filter((i) => i.expect === "TERIMA");
const NEGATIVES = ITEMS.filter((i) => i.expect === "TOLAK");

/** Jalur gerbang produksi: prasaring kosakata + saringan semantik (urutan identik `fetchNewsIncidents`). */
function passesGate(item: CoverageItem): boolean {
  if (!hasHazardVocabulary(`${item.title} ${item.snippet}`)) return false;
  return evaluateNewsRelevance({
    title: item.title,
    description: item.snippet,
    publisher: item.publisher,
    sourceType: "BERITA",
  }).accepted;
}

function stripAdminPrefix(name: string): string {
  return name
    .toLowerCase()
    .replace(/^(kab\.?|kabupaten|kota|kota administrasi)\s+/, "")
    .trim();
}

describe("N25-1 · fixture sintetis cakupan nasional", () => {
  it("memuat >= 60 butir, enam kejadian, >= 20 negatif, tanpa nama orang atau tautan salinan", () => {
    expect(ITEMS.length).toBeGreaterThanOrEqual(60);
    expect(NEGATIVES.length).toBeGreaterThanOrEqual(20);
    const events = new Set(POSITIVES.map((i) => i.event));
    expect([...events].sort()).toEqual(["E1", "E2", "E3", "E4", "E5", "E6"]);
    const ids = new Set(ITEMS.map((i) => i.id));
    expect(ids.size).toBe(ITEMS.length);
    const titles = new Set(ITEMS.map((i) => i.title.toLowerCase()));
    expect(titles.size).toBe(ITEMS.length);
    for (const item of POSITIVES) {
      expect(item.regionExpected, item.id).toBeDefined();
    }
    const blob = JSON.stringify(ITEMS);
    expect(blob).not.toMatch(/https?:\/\//i);
    expect(blob).not.toMatch(/\b(?:Pak|Bapak|Bu|Ibu|Dr\.|Prof\.|H\.|Hj\.)\s+[A-Z][a-z]+/);
  });

  it("variasi mencakup nominal, berverba, tanpa kata 'banjir', 'tanah bergerak/gerak/amblas', 'terancam', 'surut/tersisa', dan 'Laporan Penanganan BNPB'", () => {
    const text = POSITIVES.map((i) => `${i.title} ${i.snippet}`.toLowerCase()).join("\n");
    for (const needle of ["genangan", "luapan", "tanah bergerak", "tanah gerak", "pergerakan tanah", "amblas", "terancam", "surut", "tersisa", "laporan penanganan bnpb"]) {
      expect(text, needle).toContain(needle);
    }
    expect(POSITIVES.some((i) => !/banjir/i.test(i.title))).toBe(true);
  });
});

describe("N25-1 · pagar presisi (tetap hijau sejak kartu ini)", () => {
  it("seluruh butir negatif (anggaran, seremonial, metafora, pelatihan, luar negeri, prakiraan murni) tetap ditolak", () => {
    const leaked = NEGATIVES.filter(passesGate).map((i) => `${i.id} ${i.title}`);
    expect(leaked).toEqual([]);
  });
});

describe("N25-1 · D-1 saringan menolak kejadian nyata (dibalik oleh N25-3)", () => {
  // Sebelum N25-3, 6 dari 47 butir kejadian nyata ditolak/dibuang (DITOLAK_TANPA_BUKTI_KEJADIAN, DITOLAK_MITIGASI_PENCEGAHAN,
  // prasaring kosakata); dibalik menjadi `it` oleh N25-3 tanpa menurunkan ekspektasi.
  it("semua butir kejadian nyata fixture lolos gerbang (D-1)", () => {
    const rejected = POSITIVES.filter((i) => !passesGate(i)).map((i) => i.id);
    expect(rejected).toEqual([]);
  });

  it("pembalikan: butir pola 'genangan/luapan', 'terancam setelah retak', 'tanah gerak', 'retakan tanah', dan laporan hanya-angka kini lolos", () => {
    const byId = new Map(ITEMS.map((i) => [i.id, i] as const));
    // K002 genangan + luapan (tanpa kata kerja kejadian), K021 'terancam' setelah kerusakan nyata,
    // K022 'tanah gerak', K025 'retakan tanah' (prasaring kosakata), K010 'luapan ... masuk rumah',
    // K042 laporan penanganan yang hanya memuat angka dampak.
    for (const id of ["K002", "K010", "K021", "K022", "K025", "K042"]) {
      const item = byId.get(id);
      expect(item, id).toBeDefined();
      expect(passesGate(item as CoverageItem), `${id} harus lolos gerbang`).toBe(true);
    }
  });
});

describe("N25-1 · D-3 geocoding turun ke provinsi (dibalik oleh N25-3)", () => {
  it("kabupaten/kota yang benar ada pada kabupatenNames untuk semua butir kejadian (D-3)", () => {
    const wrong = POSITIVES.filter((item) => {
      const geo = geocodeNewsArticle(item.title, item.snippet, item.publisher);
      const expected = stripAdminPrefix(item.regionExpected?.kabupaten ?? "");
      return !geo || !geo.kabupatenNames.some((name) => stripAdminPrefix(name) === expected);
    }).map((i) => i.id);
    expect(wrong).toEqual([]);
  });

  it("geoPrecision jujur: label 'kabupaten' tidak boleh berisi nama provinsi sebagai kabupaten (D-3)", () => {
    const provinces = new Set(INDONESIA_38_PROVINCES.map((p) => p.toLowerCase()));
    const dishonest = POSITIVES.filter((item) => {
      const geo = geocodeNewsArticle(item.title, item.snippet, item.publisher);
      return !!geo && geo.geoPrecision === "kabupaten" && geo.kabupatenNames.every((n) => provinces.has(n.toLowerCase()));
    }).map((i) => i.id);
    expect(dishonest).toEqual([]);
  });

  it("bukti: geocoder DASAR (geocodeCleanNewsText) tetap jatuh ke nama provinsi; pembungkus N25-3 yang memperbaikinya", () => {
    const pick = (id: string) => {
      const item = ITEMS.find((i) => i.id === id) as CoverageItem;
      return geocodeCleanNewsText(item.title, item.snippet, item.publisher);
    };
    expect(pick("K021")?.kabupatenNames).toEqual(["Jawa Timur"]);
    expect(pick("K029")?.kabupatenNames).toEqual(["Sumatra Barat"]);
    expect(pick("K037")?.kabupatenNames).toEqual(["Nusa Tenggara Barat"]);
    expect(pick("K043")?.kabupatenNames).toEqual(["Nusa Tenggara Barat"]);
  });
});

describe("N25-1 · D-4 fase 'surut/tersisa' (dibalik oleh N25-4)", () => {
  it.fails("detectImpactPhase mengenali 'Mulai Surut, Tersisa 28 RT' sebagai SURUT (D-4)", async () => {
    const mod = (await import("@/lib/live/impact/impactExtractor" as string)) as {
      detectImpactPhase: (text: string) => string;
    };
    expect(mod.detectImpactPhase("Banjir Jakarta Selatan Mulai Surut, Tersisa 28 RT Tergenang")).toBe("SURUT");
  });
});

describe("N25-1 · D-2 kueri umpan tidak memuat keluarga kata kunci dan wilayah (dibalik oleh N25-2)", () => {
  /** Teks kueri `q=` seluruh umpan Google News terdaftar, huruf kecil, dekode URL. */
  function googleQueries(): string[] {
    return LIVE_SOURCE_REGISTRY.filter((s) => s.url.startsWith("https://news.google.com/rss/search")).map((s) =>
      decodeURIComponent(new URL(s.url).searchParams.get("q") ?? "").replace(/\+/g, " ").toLowerCase()
    );
  }

  /** Istilah muncul sebagai kata/frasa (bukan bagian frasa tepat berkutip yang lebih panjang). */
  function hasBareTerm(queries: string[], term: string): boolean {
    const unquoted = queries.map((q) => q.replace(/"[^"]*"/g, " "));
    return unquoted.some((q) => new RegExp(`(^|[^a-z])${term}([^a-z]|$)`).test(q));
  }

  it("tiap keluarga kata kunci (banjir, genangan, luapan, tanah bergerak, pergerakan tanah) ada dalam kueri (D-2)", () => {
    const queries = googleQueries();
    const missing = ["banjir", "genangan", "luapan", "tanah bergerak", "pergerakan tanah"].filter((term) => {
      const inQuoted = queries.some((q) => q.includes(`"${term}"`));
      return !(hasBareTerm(queries, term) || inQuoted);
    });
    expect(missing).toEqual([]);
  });

  it("kata wilayah Jakarta, Banten, Tangerang, dan Sumatera (ejaan resmi) tercakup oleh kueri wilayah (D-2)", () => {
    const queries = googleQueries();
    const missing = ["jakarta", "banten", "tangerang", "sumatera"].filter((term) => !queries.some((q) => q.includes(term)));
    expect(missing).toEqual([]);
  });

  it("ada kueri keluarga bahaya TANPA syarat kata wilayah (D-2)", () => {
    const regionWords = ["indonesia", "aceh", "sumatra", "kalimantan", "sulawesi", "papua", "jawa", "ntt", "ntb", "yogyakarta", "site:"];
    const regionless = googleQueries().filter((q) => /banjir|genangan|longsor/.test(q) && !regionWords.some((w) => q.includes(w)));
    expect(regionless.length).toBeGreaterThan(0);
  });

  it("bukti: kueri nasional lama mensyaratkan salah satu kata wilayah", () => {
    const national = decodeURIComponent(new URL((getRegistrySource("google_news_nasional") as { url: string }).url).searchParams.get("q") ?? "")
      .replace(/\+/g, " ")
      .toLowerCase();
    expect(national).toContain("indonesia or aceh or sumatra");
    expect(national).not.toContain("jakarta");
    expect(national).not.toContain("banten");
  });
});

describe("N25-1 · D-5 batas tampilan nasional memangkas first-come (dibalik oleh N25-2)", () => {
  const NOW = Date.parse(FIXTURE.referenceNow);

  beforeEach(() => {
    clearConditionalSourceCache();
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("MDIS_NEWS_MAX_AGE_HOURS", "");
    vi.stubEnv("MDIS_NEWS_MAX_NATIONAL", "");
  });

  function rss(): string {
    const hazards = ["Banjir Rendam Puluhan Rumah di", "Tanah Longsor Timbun Rumah Warga di"];
    const rows: string[] = [];
    INDONESIA_38_PROVINCES.forEach((province, index) => {
      const title = `${hazards[index % 2]} ${province}, Warga Mengungsi`;
      rows.push(
        `<item><title><![CDATA[${title}]]></title><link>https://contoh.invalid/n25/${index}</link><pubDate>Sun, 13 Dec 2026 02:00:00 GMT</pubDate><description><![CDATA[Petugas gabungan mengevakuasi warga di ${province}.]]></description></item>`
      );
    });
    return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Uji</title>${rows.join("")}</channel></rss>`;
  }

  async function run(maxNationalItems?: number) {
    clearConditionalSourceCache();
    const source = getRegistrySource("google_news_nasional");
    expect(source).toBeDefined();
    const body = rss();
    const fetchFn = (async () =>
      new Response(body, { status: 200, headers: { "content-type": "application/rss+xml; charset=utf-8" } })) as typeof fetch;
    return fetchNewsIncidents({
      fetchFn,
      nowMs: () => NOW,
      feedSources: [source as NonNullable<typeof source>],
      ...(maxNationalItems === undefined ? {} : { maxNationalItems }),
    });
  }

  it("bukti: dengan batas longgar banyak butir nasional valid (> 18) dari 38 provinsi", async () => {
    const result = await run(1000);
    expect(result.incidents.length).toBeGreaterThan(18);
  });

  it("batas bawaan tidak membuang butir valid: seluruh butir valid tampil (D-5)", async () => {
    const all = await run(1000);
    const bounded = await run();
    expect(bounded.incidents.length).toBe(all.incidents.length);
  });
});
