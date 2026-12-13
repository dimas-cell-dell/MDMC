/**
 * N20-4 · Registri sumber tunggal (`src/lib/live/sourceRegistry.ts`).
 *
 * Tanpa jaringan (master I-5). Yang dijaga:
 *  - invarian registri: id/URL unik, `requiresKey === false`, tidak ada kunci/token pada URL, atribusi terisi;
 *  - sumber `tidak_tersedia` dicatat jujur (alasan + tanggal verifikasi), tidak pernah `enabled`;
 *  - whitelist domain & kunci penerbit kredibel DITURUNKAN dari registri (bukan daftar manual) dan tidak
 *    menggeser perilaku lama (7 domain + 6 kunci lama tetap ada);
 *  - `MDIS_LIVE_SOURCE_CATALOG` (/sumber-data) membaca registri yang sama.
 */
import { describe, expect, it } from "vitest";
import {
  ANTARA_JOGJA_PERISTIWA_RSS,
  ANTARA_JOGJA_TERKINI_RSS,
  ANTARA_TERKINI_RSS,
  CNN_INDONESIA_NASIONAL_RSS,
  CREDIBLE_MEDIA_WHITELIST_DOMAINS,
  CREDIBLE_PUBLISHER_KEYS,
  GOOGLE_NEWS_BANJIR_LONGSOR_RSS,
  GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS,
  GOOGLE_NEWS_DIY_RSS,
  GOOGLE_NEWS_NASIONAL_RSS,
  LIVE_SOURCE_CATEGORIES,
  LIVE_SOURCE_GROUPS,
  LIVE_SOURCE_REGISTRY,
  getAvailableSources,
  getEnabledFeedSources,
  getRegistrySource,
  getUnavailableSources,
  resolvePublisherKey,
  summarizeRegistry,
} from "@/lib/live/sourceRegistry";
import { MDIS_LIVE_SOURCE_CATALOG } from "@/lib/live/sourceCatalog";
import * as newsScraper from "@/lib/live/newsScraper";
import { buildNewsQueries } from "@/lib/live/newsQueries";
import { isCredibleWhitelistMedia, normalizePublisherKey } from "@/lib/live/trustEngine";

const LEGACY_DEDICATED_IDS = [
  "bmkg_autogempa",
  "bmkg_dirasakan",
  "bmkg_nowcast",
  "bnpb_geoportal",
  "pvmbg_magma",
  "darwin_vaac",
  "usgs",
  "gdacs",
  "reliefweb",
  "open_meteo_air_quality",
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

/** Feed baru N20-4 yang BENAR-BENAR terbukti dapat diakses tanpa API key pada probe 2026-12-13. */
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

/** Kandidat yang diperiksa tetapi tidak dapat diakses / tidak punya feed valid: dicatat jujur, tidak dipaksakan. */
/** N25-2: kueri Google News keluarga bahaya + gelombang wilayah dibangkitkan fungsi murni dan didaftarkan sebagai umpan terpisah. */
const NEWS_QUERY_FEED_COUNT = buildNewsQueries().length;

const UNAVAILABLE_IDS = [
  "tribun_jogja",
  "kr_jogja",
  "detik_com",
  "kompas_regional",
  "suara_com",
  "merdeka",
  "republika",
  "bnpb_siaran_pers",
  "bpbd_sleman",
  "bpbd_kota_yogyakarta",
  "bpptkg",
  "bmkg_web_berita",
  "basarnas",
  "sipongi",
  "suara_muhammadiyah",
  "petabencana",
] as const;

const LEGACY_WHITELIST_DOMAINS = [
  "regional.kompas.com",
  "kompas.com",
  "antaranews.com",
  "detik.com",
  "cnnindonesia.com",
  "tempo.co",
  "republika.co.id",
] as const;

const LEGACY_CREDIBLE_KEYS = ["kompas", "antara", "detik", "cnn", "tempo", "republika"] as const;

describe("N20-4 · A. invarian registri", () => {
  it("id unik, berformat snake_case, dan URL unik (https)", () => {
    const ids = LIVE_SOURCE_REGISTRY.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9_]*$/);

    const urls = LIVE_SOURCE_REGISTRY.map((s) => s.url);
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of urls) expect(url).toMatch(/^https:\/\//);
  });

  it("semua sumber requiresKey === false dan URL tidak memuat kunci/token", () => {
    for (const s of LIVE_SOURCE_REGISTRY) {
      expect(s.requiresKey, s.id).toBe(false);
      expect(s.url, s.id).not.toMatch(/[?&](api[_-]?key|apikey|key|token|access_token|appid|app_id|secret)=/i);
    }
  });

  it("field wajib terisi: nama, penyedia, kelompok, kategori, label tier, interval ≥ 60 dtk, deskripsi, atribusi", () => {
    for (const s of LIVE_SOURCE_REGISTRY) {
      expect(s.name.trim().length, s.id).toBeGreaterThan(2);
      expect(s.provider.trim().length, s.id).toBeGreaterThan(2);
      expect(LIVE_SOURCE_GROUPS, s.id).toContain(s.group);
      expect(LIVE_SOURCE_CATEGORIES, s.id).toContain(s.category);
      expect(s.trustTierLabel.trim().length, s.id).toBeGreaterThan(3);
      expect(Number.isInteger(s.intervalSec) && s.intervalSec >= 60, s.id).toBe(true);
      expect(s.refreshCadence.trim().length, s.id).toBeGreaterThan(3);
      expect(s.description.trim().length, s.id).toBeGreaterThan(10);
      expect(s.attribution.trim().length, s.id).toBeGreaterThan(10);
      expect(typeof s.enabled, s.id).toBe("boolean");
    }
  });

  it("mencakup seluruh sumber lama (10 adaptor khusus + 8 feed berita) tanpa kehilangan satu pun", () => {
    const ids = new Set(LIVE_SOURCE_REGISTRY.map((s) => s.id));
    for (const id of [...LEGACY_DEDICATED_IDS, ...LEGACY_FEED_IDS]) expect(ids.has(id), id).toBe(true);
    for (const id of LEGACY_DEDICATED_IDS) expect(getRegistrySource(id)?.adapter, id).toBe("dedicated");
    for (const id of LEGACY_FEED_IDS) expect(getRegistrySource(id)?.adapter, id).toBe("feed");
  });

  it("URL lama tidak berubah (konstanta diekspor dari registri dan dipakai ulang oleh newsScraper)", () => {
    expect(getRegistrySource("antara_terkini")?.url).toBe(ANTARA_TERKINI_RSS);
    expect(getRegistrySource("antara_jogja_terkini")?.url).toBe(ANTARA_JOGJA_TERKINI_RSS);
    expect(getRegistrySource("antara_jogja_peristiwa")?.url).toBe(ANTARA_JOGJA_PERISTIWA_RSS);
    expect(getRegistrySource("cnn_indonesia")?.url).toBe(CNN_INDONESIA_NASIONAL_RSS);
    expect(getRegistrySource("google_news_diy")?.url).toBe(GOOGLE_NEWS_DIY_RSS);
    expect(getRegistrySource("google_news_nasional")?.url).toBe(GOOGLE_NEWS_NASIONAL_RSS);
    expect(getRegistrySource("google_news_banjir_longsor")?.url).toBe(GOOGLE_NEWS_BANJIR_LONGSOR_RSS);
    expect(getRegistrySource("google_news_credible_regional")?.url).toBe(GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS);
    // newsScraper tetap menyediakan konstanta yang sama (kompatibilitas tes/konsumen lama).
    expect(newsScraper.ANTARA_TERKINI_RSS).toBe(ANTARA_TERKINI_RSS);
    expect(newsScraper.GOOGLE_NEWS_DIY_RSS).toBe(GOOGLE_NEWS_DIY_RSS);
    expect(newsScraper.CNN_INDONESIA_NASIONAL_RSS).toBe(CNN_INDONESIA_NASIONAL_RSS);
  });

  it("sumber feed memiliki spesifikasi feed (cakupan + penerbit bawaan); adaptor khusus tidak", () => {
    for (const s of LIVE_SOURCE_REGISTRY) {
      if (s.adapter === "feed") {
        expect(s.feed, s.id).toBeDefined();
        expect(["DIY", "NASIONAL"], s.id).toContain(s.feed?.scope);
        expect(s.feed?.defaultPublisher.trim().length, s.id).toBeGreaterThan(2);
      } else {
        expect(s.feed, s.id).toBeUndefined();
      }
    }
  });
});

describe("N20-4 · B. sumber baru terverifikasi vs tidak tersedia", () => {
  it("14 feed baru terdaftar, tersedia, aktif, tanpa kunci, dan terverifikasi 2026-12-13", () => {
    for (const id of NEW_FEED_IDS) {
      const s = getRegistrySource(id);
      expect(s, id).toBeDefined();
      expect(s?.adapter, id).toBe("feed");
      expect(s?.availability, id).toBe("tersedia");
      expect(s?.enabled, id).toBe(true);
      expect(s?.verifiedAt, id).toBe("2026-12-13");
      expect(["mengizinkan", "tidak_ada"], id).toContain(s?.robots);
    }
    expect(getEnabledFeedSources().map((s) => s.id)).toEqual(
      expect.arrayContaining([...LEGACY_FEED_IDS, ...NEW_FEED_IDS])
    );
  });

  it("feed baru memakai interval sopan (≥ 300 dtk), cuplikan dibatasi, dan atribusi memuat nama penerbit", () => {
    for (const id of NEW_FEED_IDS) {
      const s = getRegistrySource(id);
      expect(s?.intervalSec, id).toBeGreaterThanOrEqual(300);
      expect(s?.feed?.snippetMaxChars, id).toBeGreaterThan(100);
      expect(s?.feed?.snippetMaxChars, id).toBeLessThanOrEqual(600);
      // Penerbit bawaan SELALU dipakai sebagai atribusi (judul feed langsung tidak diparse sebagai " - Penerbit").
      expect(s?.feed?.titleSuffixPublisher, id).toBe(false);
      expect(s?.attribution, id).toContain(s?.feed?.defaultPublisher ?? "§");
    }
    // Sumber lama: perilaku tidak berubah (60 dtk, tanpa batas cuplikan, akhiran penerbit pada judul dibaca).
    for (const id of LEGACY_FEED_IDS) {
      const s = getRegistrySource(id);
      expect(s?.intervalSec, id).toBe(60);
      expect(s?.feed?.snippetMaxChars, id).toBeUndefined();
      expect(s?.feed?.titleSuffixPublisher, id).toBe(true);
    }
  });

  it("kandidat tidak tersedia dicatat jujur: tidak aktif, alasan nyata, tanggal verifikasi, tetap tanpa kunci", () => {
    const unavailable = getUnavailableSources();
    expect(unavailable.map((s) => s.id).sort()).toEqual([...UNAVAILABLE_IDS].sort());
    for (const s of unavailable) {
      expect(s.availability, s.id).toBe("tidak_tersedia");
      expect(s.enabled, s.id).toBe(false);
      expect(s.requiresKey, s.id).toBe(false);
      expect((s.unavailableReason ?? "").trim().length, s.id).toBeGreaterThanOrEqual(25);
      expect(s.verifiedAt, s.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    // Sumber tersedia tidak boleh membawa alasan "tidak tersedia".
    for (const s of getAvailableSources()) expect(s.unavailableReason, s.id).toBeUndefined();
    // Tidak ada sumber tidak-tersedia yang ikut diambil Mode Live.
    const enabledIds = new Set(getEnabledFeedSources().map((s) => s.id));
    for (const id of UNAVAILABLE_IDS) expect(enabledIds.has(id), id).toBe(false);
  });

  it("alasan tidak tersedia tidak mengarang: menyebut kegagalan yang teramati (HTTP/koneksi/tanpa feed/izin)", () => {
    for (const s of getUnavailableSources()) {
      expect(s.unavailableReason, s.id).toMatch(/HTTP|koneksi|feed|izin|RSS|robots|blokir|tidak/i);
    }
    // Catatan penting agar pengguna tidak mengira data resmi hilang: sumber pengganti yang aktif disebut.
    expect(getRegistrySource("bnpb_siaran_pers")?.unavailableReason).toMatch(/bnpb_geoportal/);
    expect(getRegistrySource("bpptkg")?.unavailableReason).toMatch(/pvmbg_magma/);
    expect(getRegistrySource("bmkg_web_berita")?.unavailableReason).toMatch(/bmkg_nowcast/);
  });

  it("ringkasan registri konsisten dengan daftar", () => {
    const summary = summarizeRegistry();
    expect(summary.total).toBe(LIVE_SOURCE_REGISTRY.length);
    expect(summary.tersedia).toBe(getAvailableSources().length);
    expect(summary.tidakTersedia).toBe(getUnavailableSources().length);
    expect(summary.tersedia + summary.tidakTersedia).toBe(summary.total);
    expect(summary.feedAktif).toBe(getEnabledFeedSources().length);
    expect(summary.feedAktif).toBe(LEGACY_FEED_IDS.length + NEW_FEED_IDS.length + NEWS_QUERY_FEED_COUNT);
    expect(summary.adaptorKhusus).toBe(LEGACY_DEDICATED_IDS.length);
  });
});

describe("N20-4 · C. whitelist dan kunci penerbit diturunkan dari registri", () => {
  it("CREDIBLE_MEDIA_WHITELIST_DOMAINS = gabungan domain semua sumber berkelas KREDIBEL (tanpa duplikat)", () => {
    const derived = new Set<string>();
    for (const s of LIVE_SOURCE_REGISTRY) {
      if (s.trustClass === "KREDIBEL") for (const d of s.domains) derived.add(d);
    }
    expect([...CREDIBLE_MEDIA_WHITELIST_DOMAINS].sort()).toEqual([...derived].sort());
    expect(new Set(CREDIBLE_MEDIA_WHITELIST_DOMAINS).size).toBe(CREDIBLE_MEDIA_WHITELIST_DOMAINS.length);
    // newsScraper masih mengekspor daftar yang sama (kompatibilitas) — bukan salinan manual.
    expect([...newsScraper.CREDIBLE_MEDIA_WHITELIST_DOMAINS]).toEqual([...CREDIBLE_MEDIA_WHITELIST_DOMAINS]);
    for (const d of CREDIBLE_MEDIA_WHITELIST_DOMAINS) expect(d).toMatch(/^[a-z0-9.-]+\.[a-z]{2,}$/);
  });

  it("perilaku lama dipertahankan: 7 domain lama + 6 kunci penerbit lama tetap kredibel", () => {
    for (const d of LEGACY_WHITELIST_DOMAINS) expect(CREDIBLE_MEDIA_WHITELIST_DOMAINS, d).toContain(d);
    for (const k of LEGACY_CREDIBLE_KEYS) expect(CREDIBLE_PUBLISHER_KEYS.has(k), k).toBe(true);
  });

  it("siaran pers BPBD dan kanal Persyarikatan kredibel (Tier-2 maksimum); media umum baru TIDAK", () => {
    for (const host of [
      "bpbd.jogjaprov.go.id",
      "bpbd.kulonprogokab.go.id",
      "bpbd.bantulkab.go.id",
      "bpbd.gunungkidulkab.go.id",
      "muhammadiyah.or.id",
      "mdmc.or.id",
      "lazismu.org",
      "tempo.co",
    ]) {
      expect(CREDIBLE_MEDIA_WHITELIST_DOMAINS, host).toContain(host);
    }
    for (const host of ["harianjogja.com", "radarjogja.jawapos.com", "liputan6.com", "okezone.com", "sindonews.com", "kumparan.com"]) {
      expect(CREDIBLE_MEDIA_WHITELIST_DOMAINS, host).not.toContain(host);
    }
    expect(isCredibleWhitelistMedia("BPBD Kulon Progo", "https://bpbd.kulonprogokab.go.id/publikasi/detail/x")).toBe(true);
    expect(isCredibleWhitelistMedia("Teks bebas", "https://bpbd.bantulkab.go.id/berita-x/")).toBe(true);
    expect(isCredibleWhitelistMedia("MDMC", "https://mdmc.or.id/berita/x/")).toBe(true);
    expect(isCredibleWhitelistMedia("Harian Jogja", "https://www.harianjogja.com/read/x")).toBe(false);
    expect(isCredibleWhitelistMedia("Liputan6.com", "https://www.liputan6.com/news/read/1/x")).toBe(false);
    expect(isCredibleWhitelistMedia("Kumparan", "https://kumparan.com/x")).toBe(false);
    // Domain terblokir tetap menang atas whitelist.
    expect(isCredibleWhitelistMedia("Tempo.co", "https://tempo.co.tokopedia.com/x")).toBe(false);
  });

  it("kunci penerbit stabil lintas varian penulisan (tidak ada penerbit yang terhitung ganda)", () => {
    const sameKey = (names: readonly string[]) => new Set(names.map((n) => normalizePublisherKey(n))).size === 1;
    expect(sameKey(["Harian Jogja", "harianjogja.com", "HarianJogja.com", "Harian Jogja (harianjogja.com)"])).toBe(true);
    expect(sameKey(["Radar Jogja", "radarjogja.jawapos.com", "RadarJogja.com"])).toBe(true);
    expect(sameKey(["BPBD DIY", "BPBD Daerah Istimewa Yogyakarta", "bpbd.jogjaprov.go.id"])).toBe(true);
    expect(sameKey(["MDMC", "MDMC PP Muhammadiyah", "mdmc.or.id", "Official MDMC"])).toBe(true);
    expect(sameKey(["Lazismu", "lazismu.org"])).toBe(true);
    expect(sameKey(["Tempo.co", "Tempo", "tempo.co"])).toBe(true);
    // Penerbit berbeda harus berkunci berbeda.
    const distinct = new Set(
      ["BPBD DIY", "BPBD Bantul", "BPBD Kulon Progo", "BPBD Gunungkidul", "Muhammadiyah", "MDMC", "Lazismu", "Harian Jogja", "Radar Jogja"].map(
        (n) => normalizePublisherKey(n)
      )
    );
    expect(distinct.size).toBe(9);
  });

  it("perilaku lama normalizePublisherKey tidak bergeser untuk nama yang sudah dikenal", () => {
    const expected: Array<[string, string]> = [
      ["ANTARA News Yogyakarta", "antara"],
      ["CNN Indonesia", "cnn"],
      ["Kompas.com", "kompas"],
      ["detikJogja", "detik"],
      ["Tribun Jogja", "tribun"],
      ["Tempo.co", "tempo"],
      ["Republika Online", "republika"],
      ["Kedaulatan Rakyat", "krjogja"],
      ["krjogja.com", "krjogja"],
      ["Liputan6.com", "liputan6"],
      ["Okezone", "okezone"],
      ["Sindonews.com", "sindonews"],
      ["Kumparan", "kumparan"],
      ["Suara.com", "suara"],
      ["Metro TV News", "metrotv"],
      ["tvOne", "tvone"],
    ];
    for (const [name, key] of expected) expect(normalizePublisherKey(name), name).toBe(key);
    // Nama tak dikenal tetap jatuh ke teks bersih (perilaku lama).
    expect(normalizePublisherKey("Portal Berita Lokal Fiktif")).toBe("portal berita lokal fiktif");
  });

  it("'Suara Muhammadiyah' tidak bertabrakan dengan 'Suara.com' (alias terpanjang diperiksa lebih dulu)", () => {
    expect(normalizePublisherKey("Suara Muhammadiyah")).not.toBe(normalizePublisherKey("Suara.com"));
    expect(resolvePublisherKey("suara muhammadiyah")).toBe("suaramuhammadiyah");
    expect(resolvePublisherKey("suara com")).toBe("suara");
    expect(resolvePublisherKey("zzz tidak dikenal")).toBeNull();
  });
});

describe("N20-4 · D. katalog /sumber-data membaca registri yang sama", () => {
  it("MDIS_LIVE_SOURCE_CATALOG = sumber tersedia pada urutan registri (tanpa sumber tidak tersedia)", () => {
    expect(MDIS_LIVE_SOURCE_CATALOG.map((c) => c.key)).toEqual(getAvailableSources().map((s) => s.id));
    expect(MDIS_LIVE_SOURCE_CATALOG.length).toBe(
      LEGACY_DEDICATED_IDS.length + LEGACY_FEED_IDS.length + NEW_FEED_IDS.length + NEWS_QUERY_FEED_COUNT
    );
    const catalogKeys = new Set(MDIS_LIVE_SOURCE_CATALOG.map((c) => c.key));
    for (const id of UNAVAILABLE_IDS) expect(catalogKeys.has(id), id).toBe(false);
    for (const c of MDIS_LIVE_SOURCE_CATALOG) {
      const src = getRegistrySource(c.key);
      expect(c.name).toBe(src?.name);
      // URL tampilan ringkas (Google News tanpa kueri panjang) bila ada; selain itu URL sebenarnya.
      expect(c.endpointUrl).toBe(src?.displayUrl ?? src?.url);
      expect(c.category).toBe(src?.category);
      expect(c.attribution).toBe(src?.attribution);
      expect(c.group).toBe(src?.group);
      expect(c.trustTierLabel).toBe(src?.trustTierLabel);
      expect(c.refreshCadence).toBe(src?.refreshCadence);
    }
  });

  it("feed Google News tetap tampil dengan URL ringkas tanpa kueri panjang (tampilan lama dipertahankan)", () => {
    for (const id of ["google_news_diy", "google_news_nasional", "google_news_banjir_longsor", "google_news_credible_regional"]) {
      const row = MDIS_LIVE_SOURCE_CATALOG.find((c) => c.key === id);
      expect(row?.endpointUrl, id).toBe("https://news.google.com/rss/search");
      // URL yang benar-benar diambil tetap memuat kueri lengkap.
      expect(getRegistrySource(id)?.url, id).toContain("?q=");
    }
  });

  it("sumber lama mempertahankan label/kategori/urutan yang dilihat pengguna sebelum N20-4", () => {
    const firstEighteen = MDIS_LIVE_SOURCE_CATALOG.slice(0, 18).map((c) => c.key);
    expect(firstEighteen).toEqual([...LEGACY_DEDICATED_IDS, ...LEGACY_FEED_IDS]);
    expect(MDIS_LIVE_SOURCE_CATALOG.find((c) => c.key === "bmkg_autogempa")).toMatchObject({
      name: "BMKG TEWS Autogempa",
      category: "Otoritas Resmi Indonesia",
      trustTierLabel: "Tier 1 · Otoritas",
      refreshCadence: "60 detik (ETag/304)",
    });
    expect(MDIS_LIVE_SOURCE_CATALOG.find((c) => c.key === "open_meteo_air_quality")).toMatchObject({
      category: "Kualitas Udara & Lingkungan",
      trustTierLabel: "Sensor Lingkungan",
      refreshCadence: "15 menit (cache + fallback luring)",
    });
    expect(MDIS_LIVE_SOURCE_CATALOG.find((c) => c.key === "antara_terkini")).toMatchObject({
      category: "Media Kredibel Terverifikasi",
      trustTierLabel: "Tier 2/3 · Media",
    });
  });

  it("tier otoritas hanya untuk adaptor terstruktur; siaran pers & Persyarikatan tidak pernah berlabel Tier 1", () => {
    for (const s of getAvailableSources()) {
      if (s.trustClass === "OTORITAS") expect(s.adapter, s.id).toBe("dedicated");
      if (s.group === "persyarikatan" || s.category === "Siaran Pers Otoritas Daerah") {
        expect(s.trustTierLabel, s.id).not.toMatch(/Tier 1/);
        expect(s.trustClass, s.id).toBe("KREDIBEL");
      }
    }
    expect(getRegistrySource("bpbd_diy")?.category).toBe("Siaran Pers Otoritas Daerah");
    expect(getRegistrySource("mdmc_pp")?.category).toBe("Kanal Persyarikatan");
    expect(getRegistrySource("harian_jogja")?.category).toBe("Media Lokal & Nasional Tambahan");
    expect(getRegistrySource("tempo_nasional")?.category).toBe("Media Kredibel Terverifikasi");
  });
});
