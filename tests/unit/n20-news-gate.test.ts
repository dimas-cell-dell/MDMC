/**
 * N20-2 — Filter bencana alam berlapis, usia berita, dan deduplikasi lintas media.
 *
 * Seluruh tes deterministik dan TANPA jaringan: `fetch` global dipasang penjebak, umpan RSS berasal dari stub lokal,
 * dan semua usia berita dihitung terhadap `nowMs` yang DISUNTIKKAN (bukan jam sistem; master I-5/I-6).
 * Cakupan: (A) prasaring kosakata & frasa utuh, (B) kesegaran per jenis bahaya + keselarasan dengan siklus hidup N13,
 * (C) urutan gerbang berlapis, (D) lapisan tolak berbasis judul beserta pengecualiannya, (E) bukti kejadian bentuk
 * kata benda, (F) kamus lokasi tambahan, (G) deduplikasi lintas media (murni & lewat trustEngine), (H) kueri RSS,
 * (I) kesamaan jalur produksi dengan audit golden set, (J) determinisme.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EXTRA_MARITIME_PLACES, EXTRA_PLACE_KEYWORDS_BY_PROVINCE } from "@/lib/live/gazetteerExtra";
import {
  classifyHazardFromText,
  countGazetteerKeywords,
  geocodeCleanNewsText,
  geocodeIndonesiaText,
} from "@/lib/live/indonesiaGeocoder";
import { evaluateIncidentLifecycle } from "@/lib/live/lifecycleEngine";
import { decideGoldenItem, parseGoldenSet, type GoldenSet } from "@/lib/live/newsAudit";
import {
  compareNewsEvents,
  extractDedupeTokens,
  groupNewsDuplicates,
  hazardFamilyOf,
  type NewsDedupeCandidate,
} from "@/lib/live/newsDedupe";
import {
  matchLexiconPhrases,
  normalizeLexiconText,
  stripPublisherFromNewsText,
} from "@/lib/live/newsFilterLexicon";
import {
  NEWS_MONITOR_HORIZON_FACTOR,
  assessNewsFreshness,
  evaluateNewsGate,
  hasHazardVocabulary,
} from "@/lib/live/newsGate";
import {
  detectHazardOccurrence,
  detectNewsRejectLayers,
  extractMainClause,
  hasActualHazardNoun,
  type NewsRejectContext,
  type NewsRejectLayer,
} from "@/lib/live/newsRejectRules";
import {
  ANTARA_JOGJA_PERISTIWA_RSS,
  ANTARA_JOGJA_TERKINI_RSS,
  ANTARA_TERKINI_RSS,
  CNN_INDONESIA_NASIONAL_RSS,
  GOOGLE_NEWS_BANJIR_LONGSOR_RSS,
  GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS,
  GOOGLE_NEWS_DIY_RSS,
  GOOGLE_NEWS_NASIONAL_RSS,
  fetchNewsIncidents,
  readNewsMaxAgeHoursFromEnv,
} from "@/lib/live/newsScraper";
import { clearConditionalSourceCache } from "@/lib/live/singleFlight";
import { getEnabledFeedSources } from "@/lib/live/sourceRegistry";
import { FAST_TRACK_MEDIA_BADGE_LABEL, classifyTrustTier } from "@/lib/live/trustEngine";
import type { HazardType, IncidentRecord } from "@/lib/types/incident";

/* -------------------------------------------------------------------------------------------------
 * Perangkat bersama
 * ----------------------------------------------------------------------------------------------- */

/** "Sekarang" tetap untuk seluruh tes usia (sama dengan jam acuan golden set + 24 jam). */
const NOW = Date.parse("2026-12-13T05:00:00.000Z");
const HOUR = 3_600_000;
const isoHoursBefore = (hours: number, base: number = NOW): string =>
  new Date(base - hours * HOUR).toISOString();

let networkCalls = 0;
const realFetch = globalThis.fetch;

beforeAll(() => {
  vi.stubGlobal("fetch", (() => {
    networkCalls += 1;
    return Promise.reject(new Error("Jaringan dilarang pada tes N20-2 (master I-5)."));
  }) as typeof fetch);
});

afterAll(() => {
  vi.unstubAllGlobals();
  globalThis.fetch = realFetch;
});

interface GateCase {
  title: string;
  snippet: string;
  publisher: string;
}

function gate(item: GateCase, ageHours: number | null, maxAgeHours?: number) {
  return evaluateNewsGate(
    {
      title: item.title,
      description: item.snippet,
      publisher: item.publisher,
      pubDate: ageHours === null ? null : isoHoursBefore(ageHours),
    },
    { nowMs: NOW, maxAgeHours }
  );
}

const BANJIR_SUMEDANG: GateCase = {
  title: "Banjir Bandang Terjang Sumedang, Puluhan Rumah Terendam",
  snippet:
    "Air bah merendam permukiman warga di beberapa kecamatan di Sumedang, Jawa Barat. Sejumlah warga mengungsi ke balai desa.",
  publisher: "ANTARA News Jabar",
};

const ERUPSI_SEMERU: GateCase = {
  title: "Gunung Semeru Erupsi, Awan Panas Meluncur Sejauh Tiga Kilometer",
  snippet:
    "Pos pengamatan mencatat guguran awan panas ke arah Besuk Kobokan, Lumajang, Jawa Timur. Warga diminta menjauhi alur sungai.",
  publisher: "detikJatim",
};

const KARHUTLA_RIAU: GateCase = {
  title: "Karhutla Lahap Lahan Gambut di Riau, Kabut Asap Selimuti Pekanbaru",
  snippet: "Titik api meluas di lahan gambut dan petugas gabungan berjibaku memadamkan kobaran api.",
  publisher: "Tempo.co",
};

/* =================================================================================================
 * A. Prasaring kosakata bahaya: frasa utuh, bukan potongan kata
 * =============================================================================================== */

describe("N20-2 · A. prasaring kosakata bahaya (frasa utuh)", () => {
  it.each([
    "Banjir Bandang Terjang Sumedang",
    "Banjir Rob Rendam Pesisir Semarang",
    "Gempa Magnitudo 5,3 Guncang Bengkulu",
    "Gunung Semeru Meletus, Hujan Abu Tipis",
    "Pohon Tumbang Timpa Rumah Warga",
    "Kolom Abu Erupsi Merapi Setinggi 700 Meter",
  ])("lolos prasaring: %s", (text) => {
    expect(hasHazardVocabulary(text)).toBe(true);
  });

  it.each([
    "Wali Kota Probolinggo Resmikan Taman Kota Baru",
    "Startup Robot Pertanian Raih Pendanaan Seri A",
    "Harga Cabai Naik Jelang Natal dan Tahun Baru",
    "Persib Menang Dramatis atas Persija di Stadion Si Jalak Harupat",
    "",
  ])("tidak lolos prasaring (kata bukan bahaya / potongan kata): %s", (text) => {
    expect(hasHazardVocabulary(text)).toBe(false);
  });

  it("pencocokan frasa kamus memakai batas kata utuh (\"bom\" bukan \"bombastis\")", () => {
    expect(matchLexiconPhrases(normalizeLexiconText("Harga Bombastis Murah Meriah"), ["bom"])).toEqual([]);
    expect(matchLexiconPhrases(normalizeLexiconText("Ledakan Bom di Pasar Hewan"), ["bom"])).toEqual(["bom"]);
  });

  it("kata tunggal ambigu pada prasaring tidak menerima berita sendirian (butir tetap harus lolos saringan semantik)", () => {
    // Prasaring hanya melebarkan jangkauan analisis: "Banjir Bunga ..." lolos prasaring tetapi ditolak metafora.
    const decision = gate(
      {
        title: "Banjir Bunga Warnai Parade Mobil Hias di Yogyakarta",
        snippet: "Ribuan penonton memadati rute parade.",
        publisher: "Harian Jogja",
      },
      3
    );
    expect(decision.verdict).toBe("TOLAK");
  });
});

/* =================================================================================================
 * B. Kesegaran berita per jenis bahaya + keselarasan dengan siklus hidup N13
 * =============================================================================================== */

interface WindowCase {
  hazard: HazardType;
  title: string;
  windowHours: number;
}

const WINDOW_CASES: readonly WindowCase[] = [
  { hazard: "cuaca_ekstrem", title: "Angin Kencang Terjang Bantul", windowHours: 48 },
  { hazard: "gelombang_ekstrem", title: "Gelombang Tinggi Terjang Pantai Selatan", windowHours: 48 },
  { hazard: "gempa", title: "Gempa M5,3 Guncang Bengkulu", windowHours: 48 },
  { hazard: "gempa", title: "Gempa M6,1 Guncang Bengkulu", windowHours: 72 },
  { hazard: "banjir", title: "Banjir Rendam Kendal", windowHours: 72 },
  { hazard: "banjir_bandang", title: "Banjir Bandang Terjang Sumedang", windowHours: 72 },
  { hazard: "longsor", title: "Longsor Timbun Rumah di Bogor", windowHours: 72 },
  { hazard: "lahar_dingin", title: "Banjir Lahar Dingin Semeru", windowHours: 72 },
  { hazard: "tsunami", title: "Tsunami Kecil Terpantau di Palu", windowHours: 72 },
  { hazard: "likuifaksi", title: "Likuifaksi Landa Perumahan di Palu", windowHours: 72 },
  { hazard: "erupsi", title: "Gunung Semeru Erupsi", windowHours: 336 },
  { hazard: "kekeringan", title: "Kekeringan Landa Gunungkidul", windowHours: 336 },
  { hazard: "karhutla", title: "Karhutla Lahap Lahan di Riau", windowHours: 336 },
];

describe("N20-2 · B. kesegaran berita (jendela per bahaya, horizon 2×)", () => {
  it("faktor horizon pemantauan = 2 (selaras aturan arsip otomatis N13)", () => {
    expect(NEWS_MONITOR_HORIZON_FACTOR).toBe(2);
  });

  describe.each(WINDOW_CASES)("$hazard · jendela $windowHours jam ($title)", ({ hazard, title, windowHours }) => {
    const horizon = windowHours * 2;
    const assess = (ageHours: number) =>
      assessNewsFreshness(isoHoursBefore(ageHours), NOW, { hazard, title, summary: "" });

    it("usia di dalam jendela segar ⇒ segar (batas tepat termasuk)", () => {
      expect(assess(1).status).toBe("segar");
      expect(assess(windowHours).status).toBe("segar");
      expect(assess(windowHours).windowHours).toBe(windowHours);
      expect(assess(windowHours).horizonHours).toBe(horizon);
    });

    it("lewat jendela tetapi ≤ horizon ⇒ lewat_jendela (tetap lolos gerbang, bukan aktif)", () => {
      expect(assess(windowHours + 1).status).toBe("lewat_jendela");
      expect(assess(horizon).status).toBe("lewat_jendela");
    });

    it("lewat horizon ⇒ kedaluwarsa", () => {
      expect(assess(horizon + 1).status).toBe("kedaluwarsa");
      expect(assess(horizon + 1).ageHours).toBeCloseTo(horizon + 1, 6);
    });
  });

  it("tanpa tanggal / tanggal tak terbaca ⇒ tanpa_tanggal (tidak ditolak karena usia)", () => {
    for (const raw of [undefined, null, "", "   ", "kemarin sore", "32 Desember 2026"]) {
      const result = assessNewsFreshness(raw, NOW, { hazard: "banjir", title: "Banjir Rendam Kendal" });
      expect(result.status).toBe("tanpa_tanggal");
      expect(result.ageHours).toBeNull();
    }
  });

  it("tanggal di masa depan dianggap segar (jam server/media bergeser) dan usia negatif dicatat", () => {
    const result = assessNewsFreshness(isoHoursBefore(-5), NOW, { hazard: "banjir", title: "Banjir" });
    expect(result.status).toBe("segar");
    expect(result.ageHours).toBeCloseTo(-5, 6);
  });

  it("penimpaan datar maxAgeHours (D2 \"72 jam\") menjadikan jendela = horizon; nilai tak valid diabaikan", () => {
    const base = { hazard: "banjir" as const, title: "Banjir Rendam Kendal" };
    expect(assessNewsFreshness(isoHoursBefore(70), NOW, { ...base, maxAgeHours: 72 }).status).toBe("segar");
    expect(assessNewsFreshness(isoHoursBefore(73), NOW, { ...base, maxAgeHours: 72 }).status).toBe("kedaluwarsa");
    // Erupsi lambat (336 jam) tetap diperketat oleh penimpaan datar.
    const erupsi = { hazard: "erupsi" as const, title: "Gunung Semeru Erupsi", maxAgeHours: 72 };
    expect(assessNewsFreshness(isoHoursBefore(100), NOW, erupsi).status).toBe("kedaluwarsa");
    // Nilai tak valid (0, negatif, NaN, Infinity) ⇒ kembali ke jendela per-bahaya.
    for (const invalid of [0, -5, Number.NaN]) {
      const result = assessNewsFreshness(isoHoursBefore(100), NOW, { ...base, maxAgeHours: invalid });
      expect(result.windowHours).toBe(72);
      expect(result.status).toBe("lewat_jendela");
    }
  });

  it("selaras dengan siklus hidup N13: lewat horizon ⇒ SELESAI_ARSIP; lewat jendela ⇒ PEMANTAUAN_LANJUTAN; berita tunggal tak pernah AKTIF", () => {
    for (const { hazard, title, windowHours } of WINDOW_CASES) {
      const base = (ageHours: number): IncidentRecord => ({
        id: `live_news_${hazard}_${ageHours}`,
        mode: "live",
        regionScope: "NASIONAL",
        title,
        hazard,
        severity: "waspada",
        officialStatus: null,
        sourceType: "BERITA",
        authorityCode: "MEDIA",
        sourceName: "ANTARA News",
        verificationStatus: "PERLU_VERIFIKASI",
        trustTier: "TIER_3_PERLU_VERIFIKASI",
        occurredAt: isoHoursBefore(ageHours),
        coordinates: [110.37, -7.8],
        polygonGeoJson: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [] } },
        kabupatenCodes: ["ID"],
        kabupatenNames: ["Indonesia (Nasional)"],
        kalurahanNames: [],
        kalurahanCount: 0,
        areaKm2: 0,
        corridorKm: 0,
        affected: 0,
        affectedLow: 0,
        affectedHigh: 0,
        displaced: 0,
        vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
        summary: "",
      });
      const horizon = windowHours * NEWS_MONITOR_HORIZON_FACTOR;
      const life = (ageHours: number) =>
        evaluateIncidentLifecycle(base(ageHours), {}, { nowMs: NOW }).lifecycleStatus;
      expect(life(windowHours), `${hazard}@${windowHours}`).toBe("PERLU_VERIFIKASI");
      expect(life(windowHours + 1), `${hazard}@${windowHours + 1}`).toBe("PEMANTAUAN_LANJUTAN");
      expect(life(horizon), `${hazard}@${horizon}`).toBe("PEMANTAUAN_LANJUTAN");
      expect(life(horizon + 1), `${hazard}@${horizon + 1}`).toBe("SELESAI_ARSIP");
      // Gerbang berita menolak PERSIS pada batas yang sama dengan arsip otomatis.
      expect(
        assessNewsFreshness(isoHoursBefore(horizon + 1), NOW, { hazard, title }).status,
        `gerbang ${hazard}`
      ).toBe("kedaluwarsa");
      expect(assessNewsFreshness(isoHoursBefore(horizon), NOW, { hazard, title }).status).not.toBe("kedaluwarsa");
    }
  });
});

/* =================================================================================================
 * C. Urutan gerbang berlapis
 * =============================================================================================== */

describe("N20-2 · C. urutan gerbang berlapis (prasaring → usia → relevansi → lokasi)", () => {
  it("berita segar yang memuat bahaya + kata kerja kejadian + lokasi Indonesia ⇒ LOLOS", () => {
    const decision = gate(BANJIR_SUMEDANG, 6);
    expect(decision.verdict).toBe("LOLOS");
    expect(decision.stage).toBe("lolos");
    expect(decision.rejectCode).toBeNull();
    expect(decision.freshness.status).toBe("segar");
    expect(decision.hazard).toBe("banjir_bandang");
  });

  it("tanpa kosakata bahaya ⇒ dibuang pada prasaring (tanpa kode tolak)", () => {
    const decision = gate(
      { title: "Harga Cabai Naik Jelang Natal", snippet: "Pedagang di Pasar Beringharjo mengeluh.", publisher: "Tribun Jogja" },
      2
    );
    expect(decision).toMatchObject({ verdict: "TOLAK", stage: "prefilter", rejectCode: null });
  });

  it("usia melewati horizon ⇒ DITOLAK_USANG pada tahap usia, sebelum saringan semantik", () => {
    const decision = gate(BANJIR_SUMEDANG, 200);
    expect(decision).toMatchObject({ verdict: "TOLAK", stage: "usia", rejectCode: "DITOLAK_USANG" });
    expect(decision.freshness.status).toBe("kedaluwarsa");
    expect(decision.reason).toContain("DITOLAK_USANG");
    expect(decision.signals.eventVerbs).toEqual([]);
  });

  it("lewat jendela segar tetapi ≤ horizon ⇒ tetap LOLOS dan ditandai lewat_jendela (dipantau lanjut, bukan aktif)", () => {
    const decision = gate(BANJIR_SUMEDANG, 100);
    expect(decision.verdict).toBe("LOLOS");
    expect(decision.freshness.status).toBe("lewat_jendela");
  });

  it("penimpaan datar 72 jam menolak berita 100 jam; tanpa penimpaan lolos", () => {
    expect(gate(BANJIR_SUMEDANG, 100, 72)).toMatchObject({ verdict: "TOLAK", rejectCode: "DITOLAK_USANG" });
    expect(gate(BANJIR_SUMEDANG, 100).verdict).toBe("LOLOS");
    expect(gate(BANJIR_SUMEDANG, 48, 72).verdict).toBe("LOLOS");
  });

  it("jendela lambat: erupsi/karhutla berusia 300 jam masih segar, 500 jam dipantau lanjut, 700 jam diarsipkan", () => {
    for (const item of [ERUPSI_SEMERU, KARHUTLA_RIAU]) {
      expect(gate(item, 300).freshness.status).toBe("segar");
      expect(gate(item, 500).freshness.status).toBe("lewat_jendela");
      expect(gate(item, 700)).toMatchObject({ verdict: "TOLAK", stage: "usia", rejectCode: "DITOLAK_USANG" });
    }
  });

  it("tanpa tanggal terbit ⇒ usia tidak dapat dibuktikan sehingga tidak ditolak (tanpa_tanggal)", () => {
    const decision = gate(BANJIR_SUMEDANG, null);
    expect(decision.verdict).toBe("LOLOS");
    expect(decision.freshness.status).toBe("tanpa_tanggal");
  });

  it("kata kerja kejadian tanpa lokasi Indonesia ⇒ DITOLAK_LOKASI_TIDAK_DIKENAL pada tahap lokasi", () => {
    const decision = gate(
      {
        title: "Banjir Bandang Terjang Permukiman, Puluhan Rumah Terendam",
        snippet: "Air bah merendam rumah warga dan sejumlah warga mengungsi.",
        publisher: "ANTARA News",
      },
      5
    );
    expect(decision).toMatchObject({
      verdict: "TOLAK",
      stage: "lokasi",
      rejectCode: "DITOLAK_LOKASI_TIDAK_DIKENAL",
    });
  });

  it("kejadian di luar negeri ⇒ ditolak (bukan cakupan Indonesia)", () => {
    const decision = gate(
      {
        title: "Gempa M6,4 Guncang Taiwan, Puluhan Bangunan Rusak",
        snippet: "Gempa kuat merusak sejumlah bangunan di Hualien dan warga berhamburan keluar rumah.",
        publisher: "CNN Indonesia",
      },
      5
    );
    expect(decision.verdict).toBe("TOLAK");
  });

  it("bahaya + lokasi tetapi tanpa bukti kejadian ⇒ ditolak pada tahap relevansi", () => {
    const decision = gate(
      {
        title: "Seluruh Warga Terdampak Bencana di Jayawijaya Tercatat dalam Data Pemerintah Kabupaten",
        snippet: "Pemerintah kabupaten mendata seluruh elemen masyarakat terdampak bencana untuk keperluan pendampingan.",
        publisher: "ANTARA News",
      },
      10
    );
    expect(decision).toMatchObject({
      verdict: "TOLAK",
      stage: "relevansi",
      rejectCode: "DITOLAK_TANPA_BUKTI_KEJADIAN",
    });
  });

  it("\"terdampak\" (dampak lemah) hanya dihitung bila judul memuat nama bahaya konkret", () => {
    const weakOnly = gate(
      { title: "Ratusan Warga Terdampak Bencana di Jayawijaya Butuh Bantuan", snippet: "Warga terdampak masih bertahan.", publisher: "ANTARA News" },
      10
    );
    expect(weakOnly.verdict).toBe("TOLAK");
    const withHazard = gate(
      { title: "Banjir Rendam Kendal, Ratusan Warga Terdampak", snippet: "Warga terdampak mengungsi ke balai desa di Kendal, Jawa Tengah.", publisher: "ANTARA News" },
      10
    );
    expect(withHazard.verdict).toBe("LOLOS");
  });

  it("peringatan resmi aktif (\"peringatan dini\" + bahaya + wilayah) dalam cakupan; prakiraan umum ditolak", () => {
    const official = gate(
      {
        title: "BMKG Terbitkan Peringatan Dini Banjir Rob 10–12 Desember, Sembilan Wilayah Pesisir Jawa Tengah Berpotensi Terdampak",
        snippet: "Peringatan dini dikeluarkan karena air laut pasang bersamaan dengan fase bulan baru.",
        publisher: "detikNews",
      },
      40
    );
    expect(official.verdict).toBe("LOLOS");
    const forecast = gate(
      {
        title: "Ancaman Banjir Rob di Pesisir Lampung 14–16 Desember, Ini Daftar Wilayah Terdampak",
        snippet: "Air laut pasang diprakirakan menggenangi sejumlah kawasan pesisir Lampung pada rentang tanggal tersebut.",
        publisher: "Kompas.com",
      },
      40
    );
    expect(forecast).toMatchObject({ verdict: "TOLAK", stage: "relevansi" });
  });

  it("kejadian nyata dengan imbauan susulan tetap lolos (bukti konkret mengalahkan penanda prakiraan)", () => {
    const decision = gate(
      {
        title: "Banjir Rendam Tiga Kecamatan di Kendal, BMKG Ingatkan Potensi Hujan Lebat Susulan",
        snippet: "Ratusan rumah terendam dan warga mengungsi; BMKG memprakirakan hujan lebat masih berpotensi terjadi.",
        publisher: "Suara Merdeka",
      },
      12
    );
    expect(decision.verdict).toBe("LOLOS");
  });

  it("status siaga gunung api ('Berstatus Waspada') dan istilah 'Kolom Abu' bukan prakiraan/opini", () => {
    const decision = gate(
      {
        title: "Gunung Semeru Berstatus Waspada, Erupsi Beruntun Pagi Ini dengan Kolom Abu 700 Meter",
        snippet: "Petugas pos pengamatan mencatat beberapa kali letusan dan warga diminta menjauhi alur sungai di lereng.",
        publisher: "Antara News Jatim",
      },
      28
    );
    expect(decision.verdict).toBe("LOLOS");
    expect(decision.hazard).toBe("erupsi");
  });
});

/* =================================================================================================
 * D. Lapisan tolak berbasis judul (dan pengecualiannya)
 * =============================================================================================== */

function context(title: string, overrides: Partial<NewsRejectContext> = {}, body = ""): NewsRejectContext {
  return {
    normTitle: normalizeLexiconText(title),
    normBody: normalizeLexiconText(`${title} ${body}`),
    hasActualEventInTitle: false,
    hasStrongEventInTitle: false,
    hasConcreteEventInTitle: false,
    hasStrongEventInMainClause: false,
    ...overrides,
  };
}

function layersOf(title: string, overrides: Partial<NewsRejectContext> = {}, body = ""): NewsRejectLayer[] {
  return Array.from(new Set(detectNewsRejectLayers(context(title, overrides, body)).map((hit) => hit.layer)));
}

describe("N20-2 · D. lapisan tolak berbasis judul", () => {
  describe("D1. bukan bencana alam (kecelakaan, kebakaran bangunan, ledakan, kriminal, wabah)", () => {
    it.each([
      ["Truk Terguling di Jalur Rawan Longsor Gunungkidul, Sopir Meninggal"],
      ["Bus Pariwisata Masuk Jurang di Tanjakan Emen, Belasan Penumpang Tewas"],
      ["Rumah Makan di Tepi Sungai Code Terbakar, Warga Sekitar Mengungsi"],
      ["Ledakan Tabung Gas Hancurkan Warung di Cianjur"],
      ["Puluhan Warga Keracunan Massal Usai Hajatan di Klaten"],
      ["Polisi Tangkap Tersangka Pembunuhan di Bantul"],
      ["Kasus Demam Berdarah Meningkat di Kota Bandung"],
    ])("ditolak sebagai bukan bencana alam: %s", (title) => {
      expect(layersOf(title)).toContain("bukan_bencana_alam");
    });

    it.each([
      ["Truk Terguling Tertimpa Longsor di Jalur Gunungkidul"],
      ["Rumah Terbakar Disambar Petir saat Banjir Bandang Terjang Sumedang"],
      ["Kebakaran Hutan dan Lahan Gambut Meluas di Riau"],
      ["Erupsi Gunung Ibu Disertai Ledakan dan Awan Panas"],
    ])("pengecualian: judul memuat bahaya aktual ⇒ tidak ditolak lapisan ini: %s", (title) => {
      expect(layersOf(title)).not.toContain("bukan_bencana_alam");
    });

    it("deskriptor risiko ('jalur rawan longsor') bukan kejadian bahaya aktual", () => {
      expect(hasActualHazardNoun(normalizeLexiconText("Truk Terguling di Jalur Rawan Longsor"))).toBe(false);
      expect(hasActualHazardNoun(normalizeLexiconText("Truk Terguling Tertimpa Longsor"))).toBe(true);
      expect(hasActualHazardNoun(normalizeLexiconText("Kawasan Rawan Banjir Bandang Dipetakan"))).toBe(false);
      expect(hasActualHazardNoun("")).toBe(false);
    });
  });

  describe("D2. metafora", () => {
    it.each([
      ["Tsunami PHK Melanda Industri Tekstil, Ribuan Pekerja Kehilangan Pekerjaan"],
      ["Banjir Promo dan Diskon Akhir Tahun di Mal Yogyakarta"],
      ["Gempa Politik Jelang Pilkada: Koalisi Terguncang"],
      ["Kasus Korupsi Menerjang Partai dan Koalisi Pemerintah"],
      ["Dibanjiri Pengunjung, Wisata Pantai Parangtritis Pecahkan Rekor"],
      ["Aksi Sang Striker Bak Gempa di Lini Pertahanan Lawan"],
    ])("ditolak sebagai metafora: %s", (title) => {
      expect(layersOf(title)).toContain("metafora");
    });

    it("perbandingan nyata ('Seperti banjir tahun lalu, air kembali meluap') bukan metafora", () => {
      expect(layersOf("Seperti Banjir Tahun Lalu, Air Sungai Code Kembali Meluap")).not.toContain("metafora");
    });
  });

  describe("D3. hoaks / klarifikasi", () => {
    it.each([
      ["[HOAKS] Video Tsunami Hantam Pantai Selatan Jawa Beredar di Media Sosial"],
      ["Cek Fakta: Benarkah Gempa Besar Akan Guncang Yogyakarta Besok?"],
      ["BMKG Bantah Isu Gempa Megathrust Segera Terjadi"],
      ["Video Lama Banjir Bandang Dipakai Seolah Kejadian Terbaru di Bali"],
    ])("ditolak sebagai hoaks/klarifikasi: %s", (title) => {
      expect(layersOf(title)).toContain("hoaks");
    });

    it("penanda hoaks hanya pada lead tidak menolak bila judul sudah memuat kejadian kuat", () => {
      const withStrongTitle = layersOf(
        "Banjir Bandang Terjang Sumedang, Puluhan Rumah Rusak",
        { hasStrongEventInTitle: true },
        "Beredar pula video lama dan hoaks soal korban jiwa."
      );
      expect(withStrongTitle).not.toContain("hoaks");
      const withoutStrongTitle = layersOf(
        "Kondisi Terkini Sumedang",
        { hasStrongEventInTitle: false },
        "Beredar pula video lama dan hoaks soal korban jiwa."
      );
      expect(withoutStrongTitle).toContain("hoaks");
    });
  });

  describe("D4. genre bukan laporan (opini, advertorial, panduan)", () => {
    it.each([
      ["Opini: Mengapa Banjir Selalu Datang Setiap Musim Hujan"],
      ["Advertorial: Asuransi Rumah Lindungi Anda dari Banjir dan Gempa"],
      ["Tips Menyelamatkan Dokumen Penting saat Banjir Datang"],
      ["Paket Wisata Jeep Lava Tour Merapi Diskon Akhir Tahun"],
      ["Kisah Inspiratif Penyintas Longsor yang Bangkit Berjualan"],
    ])("ditolak sebagai genre non-laporan: %s", (title) => {
      expect(layersOf(title)).toContain("genre");
    });

    it("'Kolom Abu' (istilah vulkanologi) dan 'Analisis BMKG' (otoritas) bukan rubrik opini", () => {
      expect(layersOf("Kolom Abu Erupsi Merapi Setinggi 700 Meter")).not.toContain("genre");
      expect(layersOf("Analisis BMKG: Gempa M5,3 Bengkulu Akibat Subduksi Lempeng")).not.toContain("genre");
      expect(layersOf("Kolom: Banjir dan Tata Ruang Kota")).toContain("genre");
    });
  });

  describe("D5. prakiraan / ancaman (belum terjadi)", () => {
    it.each([
      ["Hujan Berpotensi Meluas ke Seluruh Sulawesi Tengah, Warga Diminta Waspadai Banjir"],
      ["Ancaman Banjir Rob di Pesisir Lampung, Ini Daftar Wilayah Terdampak"],
      ["BPBD Imbau Warga Waspadai Longsor di Musim Penghujan"],
      ["Gempa Besar Diprediksi Mengintai Selat Sunda"],
    ])("ditolak sebagai prakiraan: %s", (title) => {
      expect(layersOf(title)).toContain("prakiraan");
    });

    it("pengecualian: bukti kejadian konkret pada judul mengalahkan penanda prakiraan", () => {
      expect(
        layersOf("Banjir Rendam Kendal, BMKG Ingatkan Potensi Hujan Lebat Susulan", { hasConcreteEventInTitle: true })
      ).not.toContain("prakiraan");
    });

    it("pengecualian: status/level gunung api bukan prakiraan; 'peringatan dini' + bahaya = peringatan resmi aktif", () => {
      expect(layersOf("Gunung Semeru Berstatus Waspada, Warga Diminta Menjauhi Alur Sungai")).not.toContain("prakiraan");
      expect(layersOf("Gunung Lewotobi Naik ke Level III Siaga")).not.toContain("prakiraan");
      expect(layersOf("BMKG Terbitkan Peringatan Dini Banjir Rob Jawa Tengah, Wilayah Pesisir Berpotensi Terdampak")).not.toContain(
        "prakiraan"
      );
      // "peringatan dini" tanpa nama bahaya TIDAK mendapat pengecualian.
      expect(layersOf("Peringatan Dini Cuaca Besok, Masyarakat Diimbau Waspada")).toContain("prakiraan");
    });
  });

  describe("D6. respons / bantuan / kunjungan (klausa utama tanpa kejadian kuat)", () => {
    it.each([
      ["Bupati Tinjau Warga Terdampak Banjir di Kudus"],
      ["Kiai Sambangi Korban Puting Beliung di Garut"],
      ["Pemkab Salurkan Bantuan Sembako untuk Korban Longsor"],
      ["Gelar Doa Bersama untuk Korban Gempa Cianjur"],
      ["Penanganan Banjir di Kabupaten Pidie Utamakan Pertolongan bagi Warga Terisolir"],
      ["Satgas Menyatakan Penanganan Longsor Prioritaskan Bantu Warga Terisolir di Cianjur"],
      ["Pemerintah Pastikan Kebutuhan Warga Terdampak Banjir di Demak Terpenuhi"],
      ["Bupati Jamin Perhatian bagi Seluruh Warga Terdampak Bencana"],
    ])("ditolak sebagai respons/kunjungan: %s", (title) => {
      expect(layersOf(title)).toContain("respons");
    });

    it("pengecualian: judul yang memuat kejadian kuat pada klausa utama tidak ditolak karena frasa jaminan bantuan", () => {
      expect(
        layersOf("Banjir Rendam 300 Rumah di Demak, Pemerintah Pastikan Kebutuhan Warga Terpenuhi", {
          hasStrongEventInMainClause: true,
        })
      ).not.toContain("respons");
    });

    it("pengecualian: kejadian kuat pada klausa utama (kunjungan hanya latar anak kalimat)", () => {
      expect(
        layersOf("Banjir Bandang Terjang Sumedang, Bupati Tinjau Warga di Posko", { hasStrongEventInMainClause: true })
      ).not.toContain("respons");
    });

    it("klausa utama dipotong pada penanda anak kalimat (yang/akibat/usai/saat/pasca/…)", () => {
      expect(extractMainClause("bupati kudus kejar truk saat tinjau warga terdampak banjir")).toBe(
        "bupati kudus kejar truk"
      );
      expect(extractMainClause("jembatan putus akibat banjir bandang di pidie")).toBe("jembatan putus");
      // Penanda di awal (klausa utama < 2 kata) ⇒ seluruh judul dipakai.
      expect(extractMainClause("saat banjir bandang kembali menerjang sumedang")).toBe(
        "saat banjir bandang kembali menerjang sumedang"
      );
      expect(extractMainClause("banjir rendam kendal")).toBe("banjir rendam kendal");
    });
  });

  describe("D7. pemulihan / perbaikan pascakejadian", () => {
    it.each([
      ["PLN Pulihkan Jaringan Listrik Terdampak Longsor di Lumajang"],
      ["Kementerian PU Percepat Pembangunan Jembatan Gantung yang Rusak Diterjang Banjir di Pidie"],
      ["Warga dan TNI Kerja Bakti Bersihkan Puing Rumah Pascagempa"],
      ["Rehabilitasi Rumah Korban Banjir Bandang Dimulai"],
    ])("ditolak sebagai pemulihan: %s", (title) => {
      expect(layersOf(title)).toContain("pemulihan");
    });

    it("pengecualian: kejadian kuat pada klausa utama (pemulihan hanya kegiatan sampingan)", () => {
      expect(
        layersOf("Banjir Rendam 300 Rumah di Demak, Warga Perbaiki Tanggul Darurat", { hasStrongEventInMainClause: true })
      ).not.toContain("pemulihan");
    });
  });

  describe("D7b. kisah penyelamatan satwa (human-interest)", () => {
    it.each([
      ["Tiga Bulan Bertahan di Tengah Karhutla, Induk dan Anak Orangutan Dievakuasi di Palangka Raya"],
      ["Terdampak Kebakaran Lahan, Harimau Sumatra Diselamatkan Petugas Konservasi di Jambi"],
      ["Terdampak Karhutla, Orang Utan Dievakuasi ke Suaka Margasatwa"],
    ])("ditolak sebagai genre kisah satwa: %s", (title) => {
      expect(layersOf(title)).toContain("genre");
    });

    it("pengecualian: laporan kejadian yang menyebut evakuasi satwa pada klausa lain tetap lolos", () => {
      expect(
        layersOf("Banjir Rendam Kebun Binatang di Medan, Puluhan Satwa Dievakuasi", { hasStrongEventInMainClause: true })
      ).not.toContain("genre");
    });

    it("end-to-end: kisah orangutan ditolak, banjir kebun binatang lolos", () => {
      expect(
        gate(
          {
            title: "Tiga Bulan Bertahan di Tengah Karhutla, Induk dan Anak Orangutan Dievakuasi di Palangka Raya",
            snippet: "Petugas konservasi memindahkan sepasang orangutan ke pusat rehabilitasi.",
            publisher: "Kompas.com",
          },
          10
        ).verdict
      ).toBe("TOLAK");
      expect(
        gate(
          {
            title: "Banjir Rendam Kebun Binatang di Medan, Puluhan Satwa Dievakuasi",
            snippet: "Air sungai meluap dan merendam kandang; petugas mengevakuasi satwa ke tempat yang lebih tinggi.",
            publisher: "Tribun Medan",
          },
          10
        ).verdict
      ).toBe("LOLOS");
    });
  });

  describe("D8. retrospektif", () => {
    it.each([
      ["Mengenang Erupsi Merapi 2010, Warga Kenang Mbah Maridjan"],
      ["Setahun Pascabanjir Bandang, Warga Masih Tinggal di Huntara"],
      ["Dua Dekade Tsunami Aceh, Kisah Para Penyintas"],
      ["Peringatan 18 Tahun Gempa Yogyakarta Digelar di Bantul"],
    ])("ditolak sebagai retrospektif: %s", (title) => {
      expect(layersOf(title)).toContain("retrospektif");
    });
  });

  it("urutan hit stabil dan deterministik (dua putaran identik)", () => {
    const ctx = context("Opini: Tsunami PHK dan Ancaman Banjir Promo, Mengenang Setahun Pascabanjir");
    expect(detectNewsRejectLayers(ctx)).toEqual(detectNewsRejectLayers(ctx));
    expect(detectNewsRejectLayers(ctx).map((hit) => hit.layer)).toEqual(
      expect.arrayContaining(["metafora", "genre", "retrospektif"])
    );
  });

  describe("D9. kode tolak per keluarga (keluarga mitigasi vs non-kejadian)", () => {
    const codeOf = (title: string, snippet: string, publisher = "ANTARA News") =>
      gate({ title, snippet, publisher }, 10);

    it("prakiraan & pemulihan ⇒ DITOLAK_MITIGASI_PENCEGAHAN (pekerjaan/potensi, bukan kejadian)", () => {
      expect(
        codeOf(
          "Ancaman Banjir Rob di Pesisir Lampung 14–16 Desember, Ini Daftar Wilayah Terdampak",
          "Air laut pasang diprakirakan menggenangi kawasan pesisir Lampung.",
          "Kompas.com"
        )
      ).toMatchObject({ verdict: "TOLAK", rejectCode: "DITOLAK_MITIGASI_PENCEGAHAN" });
      expect(
        codeOf(
          "PLN Pulihkan Jaringan Listrik Terdampak Longsor di Desa Sumber Rejo Lumajang",
          "Petugas memperbaiki tiang dan kabel yang sebelumnya terdampak material longsor.",
          "ANTARA News Jatim"
        )
      ).toMatchObject({ verdict: "TOLAK", rejectCode: "DITOLAK_MITIGASI_PENCEGAHAN" });
    });

    it("kendaraan, metafora, dan respons ⇒ DITOLAK_NON_KEJADIAN", () => {
      expect(
        codeOf(
          "Truk Pengangkut Pasir Terguling di Jalur Rawan Longsor Gunungkidul, Sopir Meninggal",
          "Kendaraan kehilangan kendali di tikungan menurun dan masuk jurang kecil.",
          "Tempo.co"
        )
      ).toMatchObject({ verdict: "TOLAK", rejectCode: "DITOLAK_NON_KEJADIAN" });
      expect(
        codeOf(
          "Tsunami PHK Melanda Industri Tekstil, Ribuan Pekerja Kehilangan Pekerjaan",
          "Serikat pekerja menyebut gelombang pemutusan hubungan kerja menerjang pabrik di Jawa Barat.",
          "Tribun Jogja"
        )
      ).toMatchObject({ verdict: "TOLAK", rejectCode: "DITOLAK_NON_KEJADIAN" });
      expect(
        codeOf(
          "Bupati Kudus Kejar Truk Pengangkut Kayu Ilegal saat Tinjau Warga Terdampak Banjir",
          "Bupati meninjau lokasi pengungsian dan menyerahkan bantuan kepada warga.",
          "detikcom"
        )
      ).toMatchObject({ verdict: "TOLAK", rejectCode: "DITOLAK_NON_KEJADIAN" });
    });

    it("domain lapak/marketplace diblokir (tolak berdasarkan penerbit)", () => {
      const decision = gate(
        {
          title: "Penjual Bibit Tanaman di Depok Tetap Rawat Dagangan Usai Rumah Diterjang Puting Beliung",
          snippet: "Kisah pedagang tanaman hias yang tetap bertahan menjajakan bibit di halaman rumahnya.",
          publisher: "lapak.bukalapak.com",
        },
        10
      );
      expect(decision.verdict).toBe("TOLAK");
    });
  });
});

/* =================================================================================================
 * E. Bukti kejadian berbentuk kata benda
 * =============================================================================================== */

describe("N20-2 · E. bukti kejadian aktual tanpa kata kerja", () => {
  const occ = (title: string) => detectHazardOccurrence(normalizeLexiconText(title));

  it("gempa bermagnitudo, gempa dirasakan, bahaya dilaporkan terjadi, erupsi disertai fenomena, titik panas", () => {
    expect(occ("Gempa M5,3 Bengkulu")).toContain("gempa bermagnitudo");
    expect(occ("Gempa Magnitudo 6,1 di Laut Banda")).toContain("gempa bermagnitudo");
    expect(occ("Gempa Dirasakan Warga Pacitan Hingga Bantul")).toContain("gempa dirasakan");
    expect(occ("Karhutla Terjadi di Riau")).toContain("bahaya dilaporkan terjadi");
    expect(occ("Terjadi Longsor di Jalur Puncak")).toContain("bahaya dilaporkan terjadi");
    expect(occ("Erupsi Semeru Disertai Awan Panas Guguran")).toContain("erupsi disertai fenomena vulkanik");
    expect(occ("Titik Panas Meningkat di Kalimantan Barat")).toContain("titik panas terdeteksi");
  });

  it("tanpa bukti ⇒ larik kosong (judul umum, deskriptor risiko, teks kosong)", () => {
    expect(occ("Harga Cabai Naik Jelang Natal")).toEqual([]);
    expect(occ("Pemkab Gelar Sosialisasi Mitigasi Banjir")).toEqual([]);
    expect(occ("Gempa Bumi Dipelajari Siswa di Museum")).toEqual([]);
    expect(detectHazardOccurrence("")).toEqual([]);
  });

  it("label stabil dan terurut (dua putaran identik)", () => {
    const text = normalizeLexiconText("Gempa M5,3 Dirasakan di Bengkulu, Gempa Terjadi Pagi Ini");
    expect(detectHazardOccurrence(text)).toEqual(detectHazardOccurrence(text));
    expect(detectHazardOccurrence(text)).toEqual(["gempa bermagnitudo", "gempa dirasakan", "bahaya dilaporkan terjadi"]);
  });

  it("gempa bermagnitudo cukup sebagai bukti kejadian pada gerbang (berita tersingkat tetap lolos)", () => {
    const decision = gate(
      {
        title: "Gempa M5,3 Guncang Bengkulu Selatan",
        snippet: "BMKG mencatat gempa berkedalaman 10 kilometer dan dirasakan warga di beberapa kecamatan di Bengkulu.",
        publisher: "ANTARA News",
      },
      6
    );
    expect(decision.verdict).toBe("LOLOS");
    expect(decision.hazard).toBe("gempa");
  });

  it("pencarian korban yang sedang berlangsung ('cari korban') cukup sebagai bukti kejadian bila ada bahaya", () => {
    // Pola nyata Google News: deskripsi RSS hanya mengulang judul, jadi seluruh bukti harus ada pada judul.
    const pencarian = gate(
      {
        title: "Alat Berat dan K9 Dikerahkan Cari Korban Longsor di Cipaku Ciamis",
        snippet: "Tim gabungan bekerja di Kecamatan Cipaku.",
        publisher: "detikJabar",
      },
      6
    );
    expect(pencarian.verdict).toBe("LOLOS");
    expect(pencarian.hazard).toBe("longsor");

    const mencari = gate(
      {
        title: "Tim SAR Mencari Korban Banjir Bandang yang Hanyut di Sungai Cisadane Tangerang",
        snippet: "",
        publisher: "ANTARA News Banten",
      },
      6
    );
    expect(mencari.verdict).toBe("LOLOS");
  });

  it("frasa 'cari korban' TIDAK meloloskan berita tanpa bahaya alam, latihan, maupun hoaks", () => {
    const tanpaBahaya = gate(
      { title: "Polisi Cari Korban Penipuan Investasi di Sleman", snippet: "", publisher: "ANTARA News" },
      6
    );
    expect(tanpaBahaya.verdict).toBe("TOLAK");

    const latihan = gate(
      { title: "BPBD Gelar Simulasi Cari Korban Longsor di Sekolah Dasar Bantul", snippet: "", publisher: "ANTARA News" },
      6
    );
    expect(latihan.verdict).toBe("TOLAK");

    const hoaks = gate(
      { title: "[HOAKS] Video Tim SAR Cari Korban Longsor di Gunungkidul Ternyata Rekayasa", snippet: "", publisher: "Kominfo" },
      6
    );
    expect(hoaks.verdict).toBe("TOLAK");
  });
});

/* =================================================================================================
 * F. Klasifikasi bahaya & kamus lokasi tambahan
 * =============================================================================================== */

describe("N20-2 · F. klasifikasi bahaya dan kamus lokasi", () => {
  it.each<[string, HazardType]>([
    ["Gunung Semeru Meletus, Hujan Abu Tipis Guyur Lumajang", "erupsi"],
    ["Lava Pijar Meluncur dari Kawah Gunung Ibu", "erupsi"],
    ["Gelombang 4 Meter Hantam Pantai Selatan Jawa", "gelombang_ekstrem"],
    ["Waduk Menyusut, Petani di Indramayu Gagal Panen", "kekeringan"],
    ["Hujan Angin Robohkan Puluhan Pohon di Semarang", "cuaca_ekstrem"],
    ["Angin Ribut Terjang Pesisir Kupang", "cuaca_ekstrem"],
    ["Rumah Terendam Banjir Rob di Pekalongan", "banjir"],
    ["Air Bah Terjang Kampung di Bener Meriah", "banjir"],
    ["Karhutla Lahap Lahan Gambut di Riau", "karhutla"],
  ])("klasifikasi: %s ⇒ %s", (title, expected) => {
    expect(classifyHazardFromText(title)).toBe(expected);
  });

  const KAMUS_SAMPEL: ReadonlyArray<[string, string]> = [
    ["Banjir Bandang Terjang Humbang Hasundutan, Jalan Terputus", "Sumatra Utara"],
    ["Longsor Timbun Rumah di Sijunjung, Dua Warga Hilang", "Sumatra Barat"],
    ["Banjir Rendam Ratusan Rumah di Jeneponto", "Sulawesi Selatan"],
    ["Banjir Rendam Persawahan di Ngawi", "Jawa Timur"],
    ["Kebakaran Lahan di Lereng Gunung Arjuno Meluas", "Jawa Timur"],
    ["Puting Beliung Terjang Mengwi, Belasan Rumah Rusak", "Bali"],
    ["Puting Beliung Terjang Rancakalong, Puluhan Rumah Rusak", "Jawa Barat"],
  ];

  it.each(KAMUS_SAMPEL)("kamus tambahan memetakan %s ⇒ %s", (title, province) => {
    const geo = geocodeCleanNewsText(title, "", "ANTARA News");
    expect(geo).not.toBeNull();
    expect(geo?.provinceName).toBe(province);
  });

  it("lokasi maritim 'selatan Jawa' dipetakan ke entri perairan (presisi provinsi, bukan titik pusat kejadian)", () => {
    const geo = geocodeCleanNewsText("Gempa M6,0 di Selatan Jawa, BMKG Minta Warga Pesisir Tenang", "", "ANTARA News");
    expect(geo?.provinceName).toBe("Jawa");
    expect(geo?.geoPrecision).toBe("provinsi");
    expect(EXTRA_MARITIME_PLACES.length).toBeGreaterThan(0);
  });

  it("tsunami yang dinegasikan ('tak berisiko tsunami') adalah gempa biasa; peringatan/kejadian tsunami tetap tsunami", () => {
    expect(classifyHazardFromText("Gempa M5,0 Guncang Maluku Barat Daya, BMKG: Tak Berisiko Tsunami")).toBe("gempa");
    expect(classifyHazardFromText("Gempa M5,2 Guncang Bengkulu, Tidak Berpotensi Tsunami")).toBe("gempa");
    expect(classifyHazardFromText("Gempa M5,2 Guncang Sulawesi Utara, Tanpa Ancaman Tsunami")).toBe("gempa");
    expect(classifyHazardFromText("BMKG Terbitkan Peringatan Dini Tsunami Usai Gempa M7,0 di Selatan Jawa")).toBe("tsunami");
    expect(classifyHazardFromText("Tsunami Kecil Terpantau di Palu Setelah Gempa")).toBe("tsunami");
  });

  it("'serang' sebagai kata kerja setelah fenomena cuaca bukan kota Serang (Banten); 'Banjir Serang' tetap kota Serang", () => {
    expect(geocodeIndonesiaText("Angin Puting Beliung Serang Desa di Badung Bali, Garasi Warga Roboh", "NASIONAL")).toMatchObject({
      matched: true,
      provinceName: "Bali",
    });
    expect(geocodeIndonesiaText("Badai Serang Pesisir Pacitan, Perahu Nelayan Rusak", "NASIONAL").provinceName).toBe("Jawa Timur");
    expect(geocodeIndonesiaText("Banjir Serang, Ratusan Rumah Terendam", "NASIONAL").provinceName).toBe("Banten");
    expect(geocodeIndonesiaText("Puting Beliung Hantam Kota Serang", "NASIONAL").provinceName).toBe("Banten");
  });

  it("homonim sehari-hari ('nasib malang', 'batang pohon') tidak dipetakan ke Malang/Batang", () => {
    expect(geocodeIndonesiaText("Nasib Malang Menimpa Pedagang Kecil", "NASIONAL").matched).toBe(false);
    expect(geocodeIndonesiaText("Sebatang Pohon Tumbang di Jalan Raya", "NASIONAL").provinceName).not.toBe("Jawa Tengah");
    // Toponim sungguhan tetap dikenali.
    expect(geocodeIndonesiaText("Banjir Rendam Kota Malang", "NASIONAL")).toMatchObject({
      matched: true,
      provinceName: "Jawa Timur",
    });
  });

  it("setiap kata kunci tambahan menunjuk provinsi kuncinya dan tidak ada kata kunci ganda antar-provinsi", () => {
    const owner = new Map<string, string>();
    const problems: string[] = [];
    for (const [province, keywords] of Object.entries(EXTRA_PLACE_KEYWORDS_BY_PROVINCE)) {
      for (const keyword of keywords) {
        if (keyword !== keyword.toLowerCase()) problems.push(`${province}: "${keyword}" bukan huruf kecil`);
        if (keyword.trim().length <= 2) problems.push(`${province}: "${keyword}" terlalu pendek`);
        const previous = owner.get(keyword);
        if (previous) problems.push(`"${keyword}" ganda: ${previous} dan ${province}`);
        owner.set(keyword, province);
        const geo = geocodeIndonesiaText(keyword, "NASIONAL");
        if (!geo.matched) problems.push(`"${keyword}" (${province}) tidak dikenali`);
        else if (geo.provinceName !== province) {
          problems.push(`"${keyword}" salah provinsi: ${geo.provinceName}, seharusnya ${province}`);
        }
      }
    }
    // Semua masalah dilaporkan sekaligus agar perbaikan kamus cepat.
    expect(problems).toEqual([]);
    expect(owner.size).toBeGreaterThan(300);
    expect(countGazetteerKeywords()).toBeGreaterThan(owner.size);
  });

  it("toponim majemuk yang memuat nama tempat provinsi lain dialihkan ke provinsi yang benar", () => {
    expect(geocodeIndonesiaText("Banjir Rendam Tanjung Balai Karimun", "NASIONAL").provinceName).toBe("Kepulauan Riau");
    expect(geocodeIndonesiaText("Banjir Rendam Barito Kuala", "NASIONAL").provinceName).toBe("Kalimantan Selatan");
    // Nama induknya tetap dipetakan ke provinsi asalnya.
    expect(geocodeIndonesiaText("Banjir Rendam Tanjung Balai Asahan", "NASIONAL").provinceName).toBe("Sumatra Utara");
    expect(geocodeIndonesiaText("Banjir Rendam Barito Utara", "NASIONAL").provinceName).toBe("Kalimantan Tengah");
    expect(geocodeIndonesiaText("Banjir Rendam Karimunjawa", "NASIONAL").provinceName).not.toBe("Kepulauan Riau");
  });
});

/* =================================================================================================
 * G. Deduplikasi lintas media
 * =============================================================================================== */

const T0 = Date.parse("2026-12-12T03:00:00.000Z");
function cand(
  id: string,
  title: string,
  hazard: HazardType,
  hoursAfter: number,
  provinceName: string | null = "Jawa Barat"
): NewsDedupeCandidate {
  return { id, title, hazard, occurredAt: new Date(T0 + hoursAfter * HOUR).toISOString(), provinceName };
}

describe("N20-2 · G1. deduplikasi lintas media (murni)", () => {
  it("token pembeda = nama tempat/objek; kata umum, angka, dan nama provinsi dibuang; terurut & unik", () => {
    expect(extractDedupeTokens("Puting Beliung Terjang Sumedang, 25 Rumah Rusak", "Jawa Barat")).toEqual(["sumedang"]);
    // Istilah dampak ("jalur nasional terputus") dan lembaga ("BPBD") berasal dari kamus saringan ⇒ bukan pembeda.
    expect(extractDedupeTokens("BPBD: Banjir Bandang Terjang Lampahan, Jalur Nasional Terputus", "Aceh")).toEqual([
      "lampahan",
    ]);
    const tokens = extractDedupeTokens("Banjir Banjir Rendam Kendal Kendal", "Jawa Tengah");
    expect(tokens).toEqual(["kendal"]);
    expect(extractDedupeTokens("", null)).toEqual([]);
  });

  it("keluarga bahaya: hidro (banjir/bandang/longsor/lahar dingin) dan gempa (gempa/tsunami/likuifaksi) digabung", () => {
    expect(hazardFamilyOf("banjir")).toBe(hazardFamilyOf("banjir_bandang"));
    expect(hazardFamilyOf("banjir")).toBe(hazardFamilyOf("longsor"));
    expect(hazardFamilyOf("banjir")).toBe(hazardFamilyOf("lahar_dingin"));
    expect(hazardFamilyOf("gempa")).toBe(hazardFamilyOf("tsunami"));
    expect(hazardFamilyOf("gempa")).toBe(hazardFamilyOf("likuifaksi"));
    expect(hazardFamilyOf("erupsi")).not.toBe(hazardFamilyOf("gempa"));
    expect(hazardFamilyOf("cuaca_ekstrem")).not.toBe(hazardFamilyOf("banjir"));
  });

  it("judul berbeda tentang kejadian yang sama (token tempat sama) ⇒ sama", () => {
    const a = cand("a", "Puting Beliung Terjang Sumedang, 25 Rumah Rusak", "cuaca_ekstrem", 0);
    const b = cand("b", "Angin Puting Beliung Hantam Rancakalong Sumedang, Puluhan Rumah Rusak", "cuaca_ekstrem", 5);
    const result = compareNewsEvents(a, b);
    expect(result.same).toBe(true);
    expect(result.sharedTokens).toEqual(["sumedang"]);
  });

  it("kejadian berbeda pada bahaya + provinsi yang sama (tempat berbeda) ⇒ tidak digabung", () => {
    const sumedang = cand("a", "Puting Beliung Terjang Sumedang, 25 Rumah Rusak", "cuaca_ekstrem", 0);
    const sukabumi = cand("b", "Puting Beliung Terjang Sukabumi, Atap Rumah Beterbangan", "cuaca_ekstrem", 2);
    expect(compareNewsEvents(sumedang, sukabumi)).toMatchObject({ same: false, reason: "tidak ada token pembeda yang sama" });
  });

  it("provinsi berbeda ⇒ tidak pernah digabung (kecuali keluarga gempa)", () => {
    const a = cand("a", "Banjir Bandang Terjang Kota Bima", "banjir_bandang", 0, "Nusa Tenggara Barat");
    const b = cand("b", "Banjir Bandang Terjang Kota Bima", "banjir_bandang", 1, "Nusa Tenggara Timur");
    expect(compareNewsEvents(a, b)).toMatchObject({ same: false, reason: "provinsi berbeda" });
  });

  it("provinsi tidak diketahui ⇒ tidak digabung (fail-closed: jangan menyatukan kejadian tanpa bukti lokasi)", () => {
    const a = cand("a", "Banjir Rendam Kendal", "banjir", 0, null);
    const b = cand("b", "Banjir Rendam Kendal", "banjir", 1, "Jawa Tengah");
    expect(compareNewsEvents(a, b).same).toBe(false);
  });

  it("keluarga bahaya berbeda ⇒ tidak digabung walau berbagi nama tempat", () => {
    const a = cand("a", "Banjir Rendam Pacitan", "banjir", 0, "Jawa Timur");
    const b = cand("b", "Gempa M5,1 Guncang Pacitan", "gempa", 1, "Jawa Timur");
    expect(compareNewsEvents(a, b)).toMatchObject({ same: false, reason: "keluarga bahaya berbeda" });
  });

  it("gempa 'dirasakan hingga' provinsi lain tetap satu kejadian bila berbagi nama pusat gempa", () => {
    const pusat = cand("a", "Gempa M5,1 Guncang Pacitan, Warga Berhamburan", "gempa", 0, "Jawa Timur");
    const dirasakan = cand("b", "Gempa Pacitan Magnitudo 5,1 Terasa hingga Bantul", "gempa", 1, "Daerah Istimewa Yogyakarta");
    expect(compareNewsEvents(pusat, dirasakan)).toMatchObject({ same: true, sharedTokens: ["pacitan"] });
    // Bahaya selain gempa tidak mendapat kelonggaran lintas-provinsi.
    const banjirA = cand("c", "Banjir Rendam Pacitan", "banjir", 0, "Jawa Timur");
    const banjirB = cand("d", "Banjir Rendam Pacitan Terasa hingga Bantul", "banjir", 1, "Daerah Istimewa Yogyakarta");
    expect(compareNewsEvents(banjirA, banjirB).same).toBe(false);
  });

  it("jendela waktu: ≤ 48 jam sama; > 48 jam tidak; jendela dapat diatur", () => {
    const a = cand("a", "Banjir Rendam Grobogan", "banjir", 0, "Jawa Tengah");
    expect(compareNewsEvents(a, cand("b", "Banjir Rendam Grobogan Hari Kedua", "banjir", 40, "Jawa Tengah")).same).toBe(true);
    expect(compareNewsEvents(a, cand("c", "Banjir Rendam Grobogan Hari Ketiga", "banjir", 60, "Jawa Tengah")).same).toBe(false);
    expect(
      compareNewsEvents(a, cand("d", "Banjir Rendam Grobogan Pagi", "banjir", 40, "Jawa Tengah"), { windowHours: 24 }).same
    ).toBe(false);
  });

  it("ambang token minimum dapat dinaikkan (minSharedTokens)", () => {
    const a = cand("a", "Banjir Rendam Kendal dan Demak", "banjir", 0, "Jawa Tengah");
    const b = cand("b", "Banjir Rendam Kendal", "banjir", 1, "Jawa Tengah");
    expect(compareNewsEvents(a, b, { minSharedTokens: 1 }).same).toBe(true);
    expect(compareNewsEvents(a, b, { minSharedTokens: 2 }).same).toBe(false);
  });

  it("pengelompokan transitif (A~B, B~C ⇒ satu kelompok) dan butir tunggal menjadi kelompok sendiri", () => {
    const a = cand("a", "Banjir Rendam Grobogan", "banjir", 0, "Jawa Tengah");
    const b = cand("b", "Banjir Rendam Grobogan dan Demak", "banjir", 30, "Jawa Tengah");
    const c = cand("c", "Banjir Rendam Demak", "banjir", 60, "Jawa Tengah");
    const z = cand("z", "Banjir Rendam Kendal", "banjir", 61, "Jawa Tengah");
    const groups = groupNewsDuplicates([c, z, a, b]);
    expect(groups.map((group) => group.map((item) => item.id))).toEqual([["a", "b", "c"], ["z"]]);
  });

  it("deterministik: urutan masukan apa pun menghasilkan kelompok & urutan anggota identik", () => {
    const items = [
      cand("i1", "Puting Beliung Terjang Sumedang, 25 Rumah Rusak", "cuaca_ekstrem", 0),
      cand("i2", "Angin Puting Beliung Hantam Rancakalong Sumedang", "cuaca_ekstrem", 3),
      cand("i3", "Puting Beliung Terjang Sukabumi, Atap Beterbangan", "cuaca_ekstrem", 4),
      cand("i4", "Banjir Bandang Terjang Sumedang", "banjir_bandang", 5),
      cand("i5", "Sumedang Dilanda Puting Beliung, Warga Mengungsi", "cuaca_ekstrem", 9),
    ];
    const baseline = JSON.stringify(groupNewsDuplicates(items).map((g) => g.map((i) => i.id)));
    expect(baseline).toBe(JSON.stringify([["i1", "i2", "i5"], ["i3"], ["i4"]]));
    const rotations = items.map((_, shift) => [...items.slice(shift), ...items.slice(0, shift)]);
    for (const permutation of [...rotations, [...items].reverse()]) {
      expect(JSON.stringify(groupNewsDuplicates(permutation).map((g) => g.map((i) => i.id)))).toBe(baseline);
    }
  });
});

/* -------------------------------------------------------------------------------------------------
 * Umpan RSS lokal (stub) — dipakai G2, I, dan J
 * ----------------------------------------------------------------------------------------------- */

interface FeedItem {
  title: string;
  description: string;
  publisher: string;
  pubDate: string;
  link?: string;
}

function buildRss(items: readonly FeedItem[]): string {
  const body = items
    .map(
      (item, index) => `  <item>
    <title><![CDATA[${item.title}]]></title>
    <link>${item.link ?? `https://berita.example.test/${index}`}</link>
    <pubDate>${item.pubDate}</pubDate>
    <description><![CDATA[${item.description}]]></description>
    <source url="https://berita.example.test">${item.publisher}</source>
  </item>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Umpan Uji</title>\n${body}\n</channel></rss>`;
}

/** Delapan umpan berita yang sudah ada sebelum N20-4 — wajib tetap diambil. */
const LEGACY_FEED_URLS: readonly string[] = [
  ANTARA_JOGJA_TERKINI_RSS,
  ANTARA_JOGJA_PERISTIWA_RSS,
  GOOGLE_NEWS_DIY_RSS,
  ANTARA_TERKINI_RSS,
  CNN_INDONESIA_NASIONAL_RSS,
  GOOGLE_NEWS_NASIONAL_RSS,
  GOOGLE_NEWS_BANJIR_LONGSOR_RSS,
  GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS,
];

/**
 * Sejak N20-4 daftar umpan hidup di registri sumber tunggal (8 lama + 14 baru; dicatat di docs/DEVIATIONS.md).
 * Satu putaran Live meminta setiap umpan aktif tepat sekali dan tidak ada permintaan lain.
 */
const ALL_FEED_URLS: readonly string[] = getEnabledFeedSources().map((source) => source.url);

interface StubFetch {
  fetchFn: typeof fetch;
  calls: () => string[];
}

/** Stub fetch: hanya satu URL umpan yang berisi XML; URL lain 404. Mencatat setiap URL yang diminta. */
function stubFeeds(xmlByUrl: ReadonlyMap<string, string>): StubFetch {
  const requested: string[] = [];
  const fetchFn = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    requested.push(url);
    const xml = xmlByUrl.get(url);
    if (xml === undefined) return new Response("Not Found", { status: 404 });
    return new Response(xml, { status: 200, headers: { "content-type": "application/rss+xml; charset=utf-8" } });
  }) as typeof fetch;
  return { fetchFn, calls: () => [...requested] };
}

beforeEach(() => {
  clearConditionalSourceCache();
  // Hermetik: tidak ada kunci AI maupun penimpaan usia dari lingkungan pengembang.
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("MDIS_NEWS_MAX_AGE_HOURS", "");
});

afterEach(() => {
  clearConditionalSourceCache();
  vi.unstubAllEnvs();
});

/** Insiden hasil jalur produksi (stub) lalu diklasifikasi tingkat kepercayaannya. */
async function scrapeAndClassify(items: readonly FeedItem[], nowMs: number = NOW) {
  const { fetchFn } = stubFeeds(new Map([[ANTARA_TERKINI_RSS, buildRss(items)]]));
  const scraped = await fetchNewsIncidents({
    fetchFn,
    nowMs: () => nowMs,
    maxDiyItems: 1000,
    maxNationalItems: 1000,
  });
  return { scraped, classified: classifyTrustTier(scraped.incidents) };
}

describe("N20-2 · G2. deduplikasi lintas media lewat jalur produksi (fetchNewsIncidents → classifyTrustTier)", () => {
  const PUTING_BELIUNG: FeedItem[] = [
    {
      title: "Puting Beliung Terjang Sumedang, 25 Rumah Rusak",
      description: "Angin puting beliung menerjang Kecamatan Rancakalong, Kabupaten Sumedang, Jawa Barat; puluhan rumah rusak dan warga mengungsi.",
      publisher: "ANTARA News Jabar",
      pubDate: "Sat, 12 Dec 2026 23:00:00 GMT",
      link: "https://jabar.antaranews.com/berita/1",
    },
    {
      title: "Angin Puting Beliung Porak-porandakan Rumah Warga di Sumedang",
      description: "Puluhan rumah rusak akibat angin puting beliung di Sumedang, Jawa Barat.",
      publisher: "Kompas.com",
      pubDate: "Sun, 13 Dec 2026 00:30:00 GMT",
      link: "https://regional.kompas.com/read/2026/12/13/sumedang",
    },
    {
      title: "Puting Beliung Hantam Rancakalong Sumedang, Puluhan Rumah Rusak",
      description: "Warga Rancakalong, Sumedang, mengungsi setelah puting beliung merusak rumah mereka.",
      publisher: "detikJabar",
      pubDate: "Sun, 13 Dec 2026 02:00:00 GMT",
      link: "https://www.detik.com/jabar/berita/sumedang",
    },
    {
      title: "Puting Beliung Terjang Sukabumi, Atap Rumah Warga Beterbangan",
      description: "Angin puting beliung menerjang sejumlah desa di Sukabumi, Jawa Barat; atap rumah warga rusak.",
      publisher: "Tribun Jabar",
      pubDate: "Sun, 13 Dec 2026 03:00:00 GMT",
      link: "https://jabar.tribunnews.com/sukabumi",
    },
    {
      title: "Gempa M5,1 Guncang Pacitan, Warga Berhamburan Keluar Rumah",
      description: "BMKG mencatat gempa berkedalaman 10 kilometer di selatan Pacitan, Jawa Timur, dan dirasakan warga.",
      publisher: "ANTARA News",
      pubDate: "Sun, 13 Dec 2026 01:00:00 GMT",
      link: "https://www.antaranews.com/berita/pacitan",
    },
    {
      title: "Gempa Pacitan Magnitudo 5,1 Terasa hingga Bantul, Warga Panik",
      description: "Gempa di selatan Pacitan dirasakan warga di Bantul, Daerah Istimewa Yogyakarta, dan membuat warga panik.",
      publisher: "Harian Jogja",
      pubDate: "Sun, 13 Dec 2026 01:30:00 GMT",
      link: "https://www.harianjogja.com/pacitan",
    },
  ];

  it("tiga media melaporkan puting beliung Sumedang ⇒ SATU insiden Tier 2 dengan tiga sumber; kejadian Sukabumi terpisah", async () => {
    const { scraped, classified } = await scrapeAndClassify(PUTING_BELIUNG);
    // N25-2: tiga artikel Sumedang digabung pada tahap klaster (satu insiden, tiga sumber penguat); tahap klasifikasi
    // kepercayaan menghitung penerbit berbeda dari sumber penguat itu.
    expect(scraped.incidents.length).toBe(PUTING_BELIUNG.length - (scraped.stats?.clusterMerged ?? 0));
    const sumedangRaw = scraped.incidents
      .filter((incident) => /sumedang/i.test(incident.title))
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    expect(sumedangRaw).toHaveLength(1);
    expect(sumedangRaw[0].corroboratingSources).toHaveLength(3);

    const sumedang = classified.filter((incident) => /sumedang/i.test(incident.title));
    expect(sumedang).toHaveLength(1);
    expect(sumedang[0].trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(sumedang[0].corroboratingSources).toHaveLength(3);
    expect(sumedang[0].corroboratingSources?.map((s) => s.sourceName).sort()).toEqual(
      ["ANTARA News Jabar", "Kompas.com", "detikJabar"].sort()
    );
    // Identitas pin stabil: id anggota TERAWAL dipertahankan.
    expect(sumedang[0].id).toBe(sumedangRaw[0].id);
    expect(sumedang[0].officialStatus).toBeNull();
    expect(sumedang[0].authorityCode).toBe("MEDIA");

    const sukabumi = classified.filter((incident) => /sukabumi/i.test(incident.title));
    expect(sukabumi).toHaveLength(1);
    expect(sukabumi[0].trustTier).toBe("TIER_3_PERLU_VERIFIKASI");
    expect(sukabumi[0].corroboratingSources).toHaveLength(1);
  });

  it("gempa Pacitan yang juga terbit sebagai berita 'DIY' (dirasakan di Bantul) ⇒ satu insiden, dua sumber, Tier 2", async () => {
    const { classified } = await scrapeAndClassify(PUTING_BELIUNG);
    const pacitan = classified.filter((incident) => /pacitan/i.test(incident.title));
    expect(pacitan).toHaveLength(1);
    expect(pacitan[0].hazard).toBe("gempa");
    expect(pacitan[0].corroboratingSources).toHaveLength(2);
    expect(pacitan[0].trustTier).toBe("TIER_2_TERKONFIRMASI");
  });

  it("dua kejadian berbeda di provinsi yang sama TIDAK lagi saling menguatkan hanya karena satu ember wilayah", async () => {
    const [sumedang, , , sukabumi] = PUTING_BELIUNG;
    const { classified } = await scrapeAndClassify([sumedang, sukabumi]);
    expect(classified).toHaveLength(2);
    expect(classified.every((incident) => incident.trustTier === "TIER_3_PERLU_VERIFIKASI")).toBe(true);
    expect(classified.every((incident) => incident.corroboratingSources?.length === 1)).toBe(true);
  });

  it("entri gazetteer provinsi-lebar ('kabupaten semu') tidak menyatukan kejadian berbeda: banjir Kota Bima ≠ banjir Dompu", async () => {
    const { scraped, classified } = await scrapeAndClassify([
      {
        title: "Banjir Merendam Empat Kecamatan di Kota Bima, Ratusan Rumah Terendam",
        description: "Hujan deras membuat sungai meluap dan merendam permukiman warga di Kota Bima, Nusa Tenggara Barat.",
        publisher: "ANTARA News Mataram",
        pubDate: "Sun, 13 Dec 2026 00:00:00 GMT",
        link: "https://mataram.antaranews.com/berita/bima",
      },
      {
        title: "Banjir Terjang Delapan Kelurahan di Kota Bima, Ribuan Jiwa Terdampak",
        description: "Banjir merendam rumah warga di Kota Bima, NTB, dan warga mengungsi.",
        publisher: "detikcom",
        pubDate: "Sun, 13 Dec 2026 01:00:00 GMT",
        link: "https://www.detik.com/bali/berita/bima",
      },
      {
        title: "Banjir Rendam 115 Rumah di Dompu NTB, Dua Ruas Jalan Sempat Terganggu",
        description: "Banjir merendam permukiman di Dompu, Nusa Tenggara Barat, dan warga mengungsi.",
        publisher: "Kompas.com",
        pubDate: "Sun, 13 Dec 2026 02:00:00 GMT",
        link: "https://regional.kompas.com/read/2026/12/13/dompu",
      },
    ]);
    // N25-2: dua artikel Kota Bima digabung pada tahap klaster; Dompu tetap insiden terpisah (token lokasi berbeda).
    // N25-3: pemetaan lama ke entri provinsi-lebar "Nusa Tenggara Barat" (kabupaten semu) diganti nama kabupaten/kota
    // sebenarnya dari data wilayah resmi; Kota Bima dan Dompu tetap dua kejadian berbeda.
    expect(scraped.incidents.map((incident) => incident.kabupatenNames[0])).toEqual(["Kota Bima", "Dompu"]);
    const bima = classified.filter((incident) => /bima/i.test(incident.title));
    expect(bima).toHaveLength(1);
    expect(bima[0].corroboratingSources).toHaveLength(2);
    expect(bima[0].trustTier).toBe("TIER_2_TERKONFIRMASI");
    const dompu = classified.filter((incident) => /dompu/i.test(incident.title));
    expect(dompu).toHaveLength(1);
    expect(dompu[0].id).not.toBe(bima[0].id);
    expect(dompu[0].corroboratingSources).toHaveLength(1);
  });

  it("satu media tidak menguatkan dirinya sendiri: dua judul dari penerbit yang sama tetap satu sumber (Tier 3)", async () => {
    const [first, second] = PUTING_BELIUNG;
    const { classified } = await scrapeAndClassify([
      first,
      { ...second, publisher: first.publisher, link: "https://jabar.antaranews.com/berita/2" },
    ]);
    const sumedang = classified.filter((incident) => /sumedang/i.test(incident.title));
    expect(sumedang).toHaveLength(1);
    expect(sumedang[0].corroboratingSources).toHaveLength(1);
    expect(sumedang[0].trustTier).toBe("TIER_3_PERLU_VERIFIKASI");
  });

  it("tingkat kepercayaan tidak pernah turun: Fast-Track Media Kredibel digabung dengan judul lemah dari media yang sama tetap Tier 2", async () => {
    const strong: FeedItem = {
      title: "Banjir Bandang Terjang Lampahan Aceh, Jalur Nasional Terputus, Dua Warga Meninggal",
      description: "BENER MERIAH, KOMPAS.com — Banjir bandang menerjang Lampahan, Bener Meriah, Aceh. Kayu dan lumpur tutup jalur nasional.",
      publisher: "Kompas.com",
      pubDate: "Sun, 13 Dec 2026 01:00:00 GMT",
      link: "https://regional.kompas.com/read/2026/12/13/lampahan-1",
    };
    const weak: FeedItem = {
      title: "Banjir Kembali Genangi Lampahan Aceh, Warga Waspada",
      description: "Air sungai meluap dan menggenangi sejumlah titik di Lampahan, Aceh.",
      publisher: "Kompas.com",
      pubDate: "Sun, 13 Dec 2026 03:30:00 GMT",
      link: "https://regional.kompas.com/read/2026/12/13/lampahan-2",
    };
    const { scraped, classified } = await scrapeAndClassify([strong, weak]);
    // N25-2: dua artikel Lampahan (penerbit sama) digabung pada tahap klaster menjadi satu insiden, satu sumber.
    expect(scraped.incidents).toHaveLength(1);
    expect(scraped.stats?.clusterMerged).toBe(1);
    const lampahan = classified.filter((incident) => /lampahan/i.test(incident.title));
    expect(lampahan).toHaveLength(1);
    expect(lampahan[0].trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(lampahan[0].trustBadgeLabel).toBe(FAST_TRACK_MEDIA_BADGE_LABEL);
    expect(lampahan[0].corroboratingSources).toHaveLength(1);
    const earliest = [...scraped.incidents].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))[0];
    expect(lampahan[0].id).toBe(earliest.id);
  });

  it("identitas pin stabil: duplikat baru yang lebih baru tidak mengganti id insiden", async () => {
    const idsAfter: string[] = [];
    for (const upTo of [1, 2, 3]) {
      const { classified } = await scrapeAndClassify(PUTING_BELIUNG.slice(0, upTo));
      const sumedang = classified.filter((incident) => /sumedang/i.test(incident.title));
      expect(sumedang).toHaveLength(1);
      expect(sumedang[0].corroboratingSources).toHaveLength(upTo);
      idsAfter.push(sumedang[0].id);
    }
    expect(new Set(idsAfter).size).toBe(1);
  });

  it("penggabungan lintas-klaster memakai waktu terbit MENTAH terawal sebagai jangkar id (bukan waktu terbaru klaster)", () => {
    const base = {
      mode: "live" as const,
      regionScope: "NASIONAL" as const,
      hazard: "banjir" as const,
      severity: "siaga" as const,
      officialStatus: null,
      sourceType: "BERITA" as const,
      authorityCode: "MEDIA" as const,
      verificationStatus: "PERLU_VERIFIKASI" as const,
      trustTier: "TIER_3_PERLU_VERIFIKASI" as const,
      provinceName: "Jawa Tengah",
      coordinates: [110.64, -6.89] as [number, number],
      polygonGeoJson: {
        type: "Feature" as const,
        properties: {},
        geometry: { type: "Polygon" as const, coordinates: [] as number[][][] },
      },
      kalurahanNames: [] as string[],
      kalurahanCount: 0,
      areaKm2: 0,
      corridorKm: 0,
      affected: 0,
      affectedLow: 0,
      affectedHigh: 0,
      displaced: 0,
      vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
      summary: "",
    };
    const t0 = Date.parse("2026-12-12T03:00:00.000Z");
    const at = (hours: number): string => new Date(t0 + hours * HOUR).toISOString();
    // Klaster halus (kabupaten) A+B berjarak 20 jam; butir kasar C (provinsi) jatuh DI ANTARA keduanya.
    const a: IncidentRecord = {
      ...base,
      id: "n_a",
      title: "Banjir Rendam Permukiman di Demak, Warga Mengungsi",
      sourceName: "ANTARA News",
      occurredAt: at(0),
      geoPrecision: "kabupaten",
      kabupatenCodes: ["3321"],
      kabupatenNames: ["Demak"],
    };
    const b: IncidentRecord = {
      ...base,
      id: "n_b",
      title: "Banjir Demak Meluas, Ribuan Warga Mengungsi",
      sourceName: "Kompas.com",
      occurredAt: at(20),
      geoPrecision: "kabupaten",
      kabupatenCodes: ["3321"],
      kabupatenNames: ["Demak"],
    };
    const c: IncidentRecord = {
      ...base,
      id: "n_c",
      title: "Banjir Rendam Demak, Rumah Warga Terendam",
      sourceName: "detikcom",
      occurredAt: at(10),
      geoPrecision: "provinsi",
      kabupatenCodes: ["33"],
      kabupatenNames: ["Jawa Tengah"],
    };
    const result = classifyTrustTier([c, b, a]);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("n_a");
    expect(result[0].trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(result[0].corroboratingSources).toHaveLength(3);
    // Urutan masukan tidak mengubah hasil.
    expect(classifyTrustTier([a, b, c])[0].id).toBe("n_a");
  });

  it("hasil identik antar-putaran dan tidak bergantung pada urutan masukan", async () => {
    const { scraped } = await scrapeAndClassify(PUTING_BELIUNG);
    const normalize = (list: readonly IncidentRecord[]) =>
      JSON.stringify(
        list.map((incident) => ({
          id: incident.id,
          title: incident.title,
          tier: incident.trustTier,
          sources: incident.corroboratingSources?.map((s) => s.sourceName).sort(),
          occurredAt: incident.occurredAt,
        }))
      );
    const forward = normalize(classifyTrustTier(scraped.incidents));
    expect(normalize(classifyTrustTier(scraped.incidents))).toBe(forward);
    expect(normalize(classifyTrustTier([...scraped.incidents].reverse()))).toBe(forward);
  });
});

/* =================================================================================================
 * H. Kueri RSS Google News dipersempit
 * =============================================================================================== */

describe("N20-2 · H. kueri RSS dipersempit (hanya struktur kueri yang dapat diuji tanpa jaringan)", () => {
  const QUERIES: ReadonlyArray<[string, string]> = [
    ["DIY", GOOGLE_NEWS_DIY_RSS],
    ["NASIONAL", GOOGLE_NEWS_NASIONAL_RSS],
    ["BANJIR_LONGSOR", GOOGLE_NEWS_BANJIR_LONGSOR_RSS],
    ["CREDIBLE_REGIONAL", GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS],
  ];
  const queryOf = (url: string): string => new URL(url).searchParams.get("q") ?? "";

  it.each(QUERIES)("kueri %s memakai operator when: (jendela waktu eksplisit) dan bahasa/negara Indonesia", (_name, url) => {
    expect(queryOf(url)).toMatch(/\bwhen:\d+d\b/);
    const params = new URL(url).searchParams;
    expect(params.get("hl")).toBe("id");
    expect(params.get("gl")).toBe("ID");
  });

  it.each(QUERIES)("kueri %s: kata tunggal ambigu hanya muncul di dalam frasa berkutip", (_name, url) => {
    const withoutQuoted = queryOf(url).replace(/"[^"]*"/g, " ");
    expect(withoutQuoted).not.toMatch(/\b(?:banjir|longsor|gempa|tsunami|merapi|lahar)\b/i);
    expect(queryOf(url)).toMatch(/"[a-z ]+"/i);
  });

  it("jendela waktu: DIY 7 hari (kekeringan/erupsi lambat), kueri nasional 3 hari (selaras uji N17)", () => {
    expect(queryOf(GOOGLE_NEWS_DIY_RSS)).toContain("when:7d");
    for (const url of [GOOGLE_NEWS_NASIONAL_RSS, GOOGLE_NEWS_BANJIR_LONGSOR_RSS, GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS]) {
      expect(url).toContain("when:3d");
    }
  });

  it("kueri DIY tetap mencakup lima kabupaten/kota DIY dan Kali Code; kueri media kredibel tetap membatasi situs", () => {
    const diy = queryOf(GOOGLE_NEWS_DIY_RSS);
    for (const place of ["Yogyakarta", "Sleman", "Bantul", "Kulon Progo", "Gunungkidul", "Kali Code"]) {
      expect(diy).toContain(place);
    }
    const credible = queryOf(GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS);
    for (const domain of ["regional.kompas.com", "antaranews.com", "detik.com", "cnnindonesia.com", "tempo.co", "republika.co.id"]) {
      expect(credible).toContain(`site:${domain}`);
    }
  });

  it("kueri tidak lagi memuat kata tunggal luas yang menyedot berita non-kejadian ('gempa' sebagai frasa kejadian saja)", () => {
    for (const [, url] of QUERIES) {
      expect(queryOf(url)).not.toMatch(/(?:^|\(|\sOR\s)(?:banjir|longsor|gempa)(?:\sOR\s|\))/i);
    }
  });
});

/* =================================================================================================
 * I. Jalur produksi == audit golden set
 * =============================================================================================== */

describe("N20-2 · I. kesamaan jalur produksi dengan audit (satu gerbang, dua pemakai)", () => {
  const goldenPath = path.join(process.cwd(), "data", "fixtures", "news-golden.json");
  const golden: GoldenSet = parseGoldenSet(JSON.parse(fs.readFileSync(goldenPath, "utf8")));
  const referenceMs = Date.parse(golden.referenceNow);

  const titleKey = (title: string): string =>
    title
      .toLowerCase()
      .replace(/\s+-\s+[^-]+$/, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  it("himpunan berita yang dibuat produksi dari umpan RSS = himpunan LOLOS audit golden set (tanpa panggilan jaringan nyata)", async () => {
    const feedItems: FeedItem[] = golden.items.map((item) => ({
      title: item.title,
      description: item.snippet,
      publisher: item.publisher,
      pubDate: item.pubDate,
      link: `https://berita.example.test/${item.id}`,
    }));
    const stub = stubFeeds(new Map([[ANTARA_TERKINI_RSS, buildRss(feedItems)]]));
    const result = await fetchNewsIncidents({
      fetchFn: stub.fetchFn,
      nowMs: () => referenceMs,
      maxDiyItems: 1000,
      maxNationalItems: 1000,
      maxRejectedItems: 1000,
    });

    // Sisi audit: gerbang yang sama, diterapkan pada butir yang sama dengan aturan dedup judul identik produksi.
    const seen = new Set<string>();
    const expectedTitles: string[] = [];
    for (const item of golden.items) {
      const cleanTitle = stripPublisherFromNewsText(item.title, item.publisher) || item.title;
      const key = titleKey(cleanTitle);
      if (seen.has(key)) continue;
      seen.add(key);
      if (decideGoldenItem(item, referenceMs).verdict === "LOLOS") expectedTitles.push(cleanTitle);
    }
    const producedTitles = result.incidents.map((incident) => incident.title);

    // N25-2: kejadian yang sama digabung menjadi satu insiden (klaster) — kesamaan gerbang diuji sebagai: tidak ada
    // judul "ekstra" di luar himpunan LOLOS audit, dan insiden + butir tergabung = seluruh himpunan LOLOS audit.
    const extra = producedTitles.filter((title) => !expectedTitles.includes(title));
    expect(extra).toEqual([]);
    expect(producedTitles.length + (result.stats?.clusterMerged ?? 0)).toBe(expectedTitles.length);
    expect(expectedTitles.length).toBeGreaterThan(80);

    // Buku besar statistik putaran konsisten dan semua butir tercatat.
    const stats = result.stats;
    expect(stats).toBeDefined();
    expect(stats?.fetched).toBe(golden.items.length);
    expect((stats?.prefilterDropped ?? 0) + (stats?.staleDropped ?? 0) + (stats?.duplicateDropped ?? 0) + (stats?.evaluated ?? 0)).toBe(
      golden.items.length
    );
    expect(stats?.maxAgeHours).toBeNull();
    expect(stats?.staleDropped).toBeGreaterThanOrEqual(2); // N076 & N079 berusia 800 jam pada jam acuan.

    // Hanya URL umpan yang diminta (seluruh umpan aktif registri: 8 lama + 14 baru, masing-masing sekali); tidak ada
    // panggilan lain (mis. Gemini) dan tidak ada jaringan nyata.
    for (const url of LEGACY_FEED_URLS) expect(ALL_FEED_URLS).toContain(url);
    expect(ALL_FEED_URLS.length).toBeGreaterThanOrEqual(LEGACY_FEED_URLS.length);
    expect(stub.calls().sort()).toEqual([...ALL_FEED_URLS].sort());
    expect(networkCalls).toBe(0);
  });

  it("penimpaan datar maxAgeHours mengalir ke produksi dan audit secara identik", async () => {
    const feedItems: FeedItem[] = [
      {
        title: BANJIR_SUMEDANG.title,
        description: BANJIR_SUMEDANG.snippet,
        publisher: BANJIR_SUMEDANG.publisher,
        pubDate: isoHoursBefore(100),
        link: "https://berita.example.test/banjir-sumedang",
      },
    ];
    const run = async (maxAgeHours?: number) => {
      clearConditionalSourceCache();
      const { fetchFn } = stubFeeds(new Map([[ANTARA_TERKINI_RSS, buildRss(feedItems)]]));
      return fetchNewsIncidents({ fetchFn, nowMs: () => NOW, maxAgeHours });
    };
    const defaultRun = await run();
    expect(defaultRun.incidents).toHaveLength(1);
    expect(defaultRun.stats).toMatchObject({ staleDropped: 0, maxAgeHours: null });

    const strictRun = await run(72);
    expect(strictRun.incidents).toHaveLength(0);
    expect(strictRun.stats).toMatchObject({ staleDropped: 1, maxAgeHours: 72 });
    // Audit memakai gerbang yang sama dan menjatuhkan keputusan identik.
    expect(gate(BANJIR_SUMEDANG, 100, 72).rejectCode).toBe("DITOLAK_USANG");
    expect(gate(BANJIR_SUMEDANG, 100).verdict).toBe("LOLOS");
  });

  it("MDIS_NEWS_MAX_AGE_HOURS (D2 dapat dikonfigurasi): bilangan positif saja; opsi eksplisit mengalahkan lingkungan", async () => {
    expect(readNewsMaxAgeHoursFromEnv({ MDIS_NEWS_MAX_AGE_HOURS: "72" })).toBe(72);
    expect(readNewsMaxAgeHoursFromEnv({ MDIS_NEWS_MAX_AGE_HOURS: " 36.5 " })).toBe(36.5);
    for (const invalid of ["", "   ", "abc", "0", "-5", "Infinity", "NaN"]) {
      expect(readNewsMaxAgeHoursFromEnv({ MDIS_NEWS_MAX_AGE_HOURS: invalid }), `"${invalid}"`).toBeUndefined();
    }
    expect(readNewsMaxAgeHoursFromEnv({})).toBeUndefined();

    const feedItems: FeedItem[] = [
      {
        title: BANJIR_SUMEDANG.title,
        description: BANJIR_SUMEDANG.snippet,
        publisher: BANJIR_SUMEDANG.publisher,
        pubDate: isoHoursBefore(100),
        link: "https://berita.example.test/banjir-sumedang",
      },
    ];
    const run = async (options: { maxAgeHours?: number } = {}) => {
      clearConditionalSourceCache();
      const { fetchFn } = stubFeeds(new Map([[ANTARA_TERKINI_RSS, buildRss(feedItems)]]));
      return fetchNewsIncidents({ fetchFn, nowMs: () => NOW, ...options });
    };
    vi.stubEnv("MDIS_NEWS_MAX_AGE_HOURS", "72");
    const fromEnv = await run();
    expect(fromEnv.incidents).toHaveLength(0);
    expect(fromEnv.stats).toMatchObject({ staleDropped: 1, maxAgeHours: 72 });
    // Opsi eksplisit menang atas lingkungan.
    const explicit = await run({ maxAgeHours: 200 });
    expect(explicit.incidents).toHaveLength(1);
    expect(explicit.stats?.maxAgeHours).toBe(200);
  });

  it("statistik putaran menghitung prasaring, usang, duplikat, dan dievaluasi", async () => {
    const items: FeedItem[] = [
      { ...itemFrom(BANJIR_SUMEDANG), pubDate: isoHoursBefore(5), link: "https://berita.example.test/a" },
      { ...itemFrom(BANJIR_SUMEDANG), pubDate: isoHoursBefore(6), link: "https://berita.example.test/b" }, // judul identik ⇒ duplikat
      { ...itemFrom(BANJIR_SUMEDANG), title: "Banjir Bandang Terjang Garut, Puluhan Rumah Terendam", pubDate: isoHoursBefore(400), link: "https://berita.example.test/c" }, // usang
      {
        title: "Harga Cabai Naik Jelang Natal",
        description: "Pedagang mengeluh.",
        publisher: "Tribun Jogja",
        pubDate: isoHoursBefore(2),
        link: "https://berita.example.test/d",
      }, // prasaring
      { ...itemFrom(ERUPSI_SEMERU), pubDate: isoHoursBefore(3), link: "https://berita.example.test/e" },
    ];
    const { fetchFn } = stubFeeds(new Map([[ANTARA_TERKINI_RSS, buildRss(items)]]));
    const result = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW });
    expect(result.stats).toEqual({
      fetched: 5,
      prefilterDropped: 1,
      staleDropped: 1,
      duplicateDropped: 1,
      evaluated: 2,
      clusterMerged: 0, // N25-2: dua kejadian berbeda (banjir bandang vs erupsi) tidak digabung
      capHeld: 0,
      maxAgeHours: null,
    });
    expect(result.incidents.map((incident) => incident.hazard).sort()).toEqual(["banjir_bandang", "erupsi"]);
  });
});

function itemFrom(source: GateCase): Omit<FeedItem, "pubDate" | "link"> {
  return { title: source.title, description: source.snippet, publisher: source.publisher };
}

/* =================================================================================================
 * J. Determinisme & tanpa jaringan
 * =============================================================================================== */

describe("N20-2 · J. determinisme", () => {
  const goldenPath = path.join(process.cwd(), "data", "fixtures", "news-golden.json");
  const golden: GoldenSet = parseGoldenSet(JSON.parse(fs.readFileSync(goldenPath, "utf8")));
  const referenceMs = Date.parse(golden.referenceNow);

  it("dua putaran gerbang pada seluruh golden set menghasilkan keputusan identik byte-per-byte", () => {
    const run = (): string =>
      JSON.stringify(golden.items.map((item) => ({ id: item.id, decision: decideGoldenItem(item, referenceMs) })));
    expect(run()).toBe(run());
  });

  it("keputusan tidak bergantung pada jam sistem: tanggal tetap, hasil sama pada dua 'sekarang' yang berbeda bila usia relatif sama", () => {
    const shifted = NOW + 400 * 24 * HOUR;
    const a = evaluateNewsGate(
      { ...{ title: BANJIR_SUMEDANG.title, description: BANJIR_SUMEDANG.snippet, publisher: BANJIR_SUMEDANG.publisher }, pubDate: isoHoursBefore(10) },
      { nowMs: NOW }
    );
    const b = evaluateNewsGate(
      { ...{ title: BANJIR_SUMEDANG.title, description: BANJIR_SUMEDANG.snippet, publisher: BANJIR_SUMEDANG.publisher }, pubDate: isoHoursBefore(10, shifted) },
      { nowMs: shifted }
    );
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("tidak ada panggilan jaringan sepanjang berkas ini", () => {
    expect(networkCalls).toBe(0);
  });
});
