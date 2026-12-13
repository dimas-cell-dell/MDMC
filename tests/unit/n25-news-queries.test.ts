/**
 * N25-2 · Gelombang kueri nasional (`buildNewsQueries`) — murni, tanpa jaringan (master I-5).
 * Menjaga: kueri per keluarga bahaya TANPA kata wilayah, gelombang wilayah yang menutup 38 provinsi (dua ejaan Sumatera/Sumatra),
 * URL ter-encode benar dan pendek, id stabil, dan keterdaftaran di registri tunggal agar dinilai pemantau N20-5.
 */
import { describe, expect, it } from "vitest";
import { INDONESIA_38_PROVINCES } from "@/lib/live/indonesiaGeocoder";
import {
  NEWS_QUERY_MAX_URL_LENGTH,
  NEWS_REGION_WAVES,
  buildNewsQueries,
} from "@/lib/live/newsQueries";
import { LIVE_SOURCE_REGISTRY, getRegistrySource } from "@/lib/live/sourceRegistry";

const queries = buildNewsQueries();
const hazardQueries = queries.filter((q) => q.kind === "keluarga_bahaya");
const waveQueries = queries.filter((q) => q.kind === "gelombang_wilayah");

function decodedQ(url: string): string {
  return decodeURIComponent(new URL(url).searchParams.get("q") ?? "").replace(/\+/g, " ");
}

describe("N25-2 · buildNewsQueries", () => {
  it("deterministik: dua panggilan menghasilkan daftar identik, id unik dan stabil", () => {
    expect(buildNewsQueries()).toEqual(queries);
    const ids = queries.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^google_news_q_(bahaya|wilayah)_[a-z0-9_]+$/);
  });

  it("memuat delapan keluarga bahaya TANPA satu pun kata wilayah", () => {
    expect(hazardQueries.length).toBeGreaterThanOrEqual(8);
    const regionWords = ["indonesia", "aceh", "sumatra", "sumatera", "jakarta", "banten", "kalimantan", "sulawesi", "papua", "jawa", "ntt", "ntb", "site:"];
    for (const q of hazardQueries) {
      const text = decodedQ(q.url).toLowerCase();
      for (const word of regionWords) expect(text, `${q.id} memuat ${word}`).not.toContain(word);
    }
  });

  it("keluarga banjir memuat banjir, genangan, luapan, 'air meluap', 'rumah terendam', 'warga mengungsi'; longsor memuat 'tanah bergerak', 'tanah gerak', 'pergerakan tanah', amblas", () => {
    const text = hazardQueries.map((q) => decodedQ(q.url).toLowerCase()).join("\n");
    for (const term of ["banjir", "genangan", "luapan", '"air meluap"', '"rumah terendam"', '"warga mengungsi"', "longsor", '"tanah bergerak"', '"tanah gerak"', '"pergerakan tanah"', "amblas", "gempa", '"angin kencang"', '"puting beliung"', '"pohon tumbang"', "erupsi", '"awan panas"', "karhutla", '"gelombang tinggi"', "abrasi", "kekeringan"]) {
      expect(text, term).toContain(term);
    }
  });

  it("gelombang wilayah: >= 6 kelompok yang bersama-sama menutup seluruh 38 provinsi", () => {
    expect(NEWS_REGION_WAVES.length).toBeGreaterThanOrEqual(6);
    const covered = new Set(NEWS_REGION_WAVES.flatMap((w) => w.provinces));
    for (const province of INDONESIA_38_PROVINCES) expect(covered.has(province), province).toBe(true);
    for (const wave of NEWS_REGION_WAVES) expect(wave.provinces.length).toBeGreaterThan(0);
  });

  it("tiap provinsi disebut pada kueri gelombangnya dalam ejaan resmi DAN ejaan 'Sumatra/Sumatera' bila berlaku", () => {
    for (const wave of NEWS_REGION_WAVES) {
      const text = waveQueries
        .filter((q) => q.wave === wave.id)
        .map((q) => decodedQ(q.url).toLowerCase())
        .join("\n");
      expect(text.length, wave.id).toBeGreaterThan(0);
      for (const province of wave.provinces) {
        const variants = new Set([province.toLowerCase(), province.toLowerCase().replace("sumatra", "sumatera"), province.toLowerCase().replace("sumatera", "sumatra")]);
        expect([...variants].some((v) => text.includes(v)), `${wave.id}:${province}`).toBe(true);
      }
    }
    const all = waveQueries.map((q) => decodedQ(q.url).toLowerCase()).join("\n");
    for (const word of ["jakarta", "banten", "tangerang", "sumatera", "sumatra", "trenggalek", "bima", "dompu", "padang pariaman"]) {
      expect(all, word).toContain(word);
    }
  });

  it("tiap gelombang digabung dengan keluarga banjir/longsor DAN keluarga bahaya lain (dua kueri per gelombang)", () => {
    for (const wave of NEWS_REGION_WAVES) {
      const mine = waveQueries.filter((q) => q.wave === wave.id);
      expect(mine.length, wave.id).toBe(2);
      const joined = mine.map((q) => decodedQ(q.url).toLowerCase());
      expect(joined.some((t) => t.includes("banjir") && t.includes("longsor")), wave.id).toBe(true);
      expect(joined.some((t) => t.includes("gempa") && t.includes("erupsi")), wave.id).toBe(true);
    }
  });

  it("URL: ter-encode benar (bulat balik), memakai jendela when:2d, <= batas panjang, dan tidak memuat spasi mentah", () => {
    for (const q of queries) {
      expect(q.url.startsWith("https://news.google.com/rss/search?q=")).toBe(true);
      expect(q.url.length, q.id).toBeLessThanOrEqual(NEWS_QUERY_MAX_URL_LENGTH);
      expect(q.url).not.toMatch(/\s/);
      expect(decodedQ(q.url)).toBe(q.query);
      expect(q.query).toContain("when:2d");
      expect(q.url).toContain("hl=id");
      expect(q.url).toContain("gl=ID");
    }
  });

  it("terdaftar di registri sebagai umpan terpisah (id stabil), aktif, bebas kunci, interval sopan >= 300 dtk, kelas MEDIA (Tier-3)", () => {
    for (const q of queries) {
      const def = getRegistrySource(q.id);
      expect(def, q.id).toBeDefined();
      expect(def?.url).toBe(q.url);
      expect(def?.adapter).toBe("feed");
      expect(def?.enabled).toBe(true);
      expect(def?.availability).toBe("tersedia");
      expect(def?.requiresKey).toBe(false);
      expect(def?.trustClass).toBe("MEDIA");
      expect(def?.intervalSec ?? 0).toBeGreaterThanOrEqual(300);
    }
    const registryIds = LIVE_SOURCE_REGISTRY.map((s) => s.id);
    expect(new Set(registryIds).size).toBe(registryIds.length);
  });
});
