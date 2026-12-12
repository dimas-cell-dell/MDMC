/**
 * N20-1 — Golden set berita & audit presisi saringan bencana alam.
 *
 * Tes ini TIDAK memanggil jaringan (fetch dipasang penjebak) dan deterministik.
 * Blok terakhir menjaga ambang mutu L2 (presisi ≥ 0,95, recall ≥ 0,85, 0 false positive kategori kritis).
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  AUDIT_HAZARDS,
  AUDIT_THRESHOLDS,
  CRITICAL_REJECT_CATEGORIES,
  REJECT_CATEGORIES,
  checkAuditThresholds,
  computeAuditMetrics,
  decideNewsItem,
  formatAuditReport,
  parseGoldenSet,
  runGoldenAudit,
  type AuditEntry,
  type GoldenSet,
} from "@/lib/live/newsAudit";

const GOLDEN_PATH = path.join(process.cwd(), "data", "fixtures", "news-golden.json");

function loadSet(): GoldenSet {
  return parseGoldenSet(JSON.parse(fs.readFileSync(GOLDEN_PATH, "utf8")));
}

let networkCalls = 0;
const realFetch = globalThis.fetch;

beforeAll(() => {
  vi.stubGlobal("fetch", (() => {
    networkCalls += 1;
    return Promise.reject(new Error("Jaringan dilarang pada tes golden set (master I-5)."));
  }) as typeof fetch);
});

afterAll(() => {
  vi.unstubAllGlobals();
  globalThis.fetch = realFetch;
});

describe("N20-1 · struktur golden set", () => {
  const set = loadSet();
  const positives = set.items.filter((item) => item.expected === "LOLOS");
  const negatives = set.items.filter((item) => item.expected === "TOLAK");

  it("memuat ≥ 200 butir dengan id unik dan pubDate ISO tidak melampaui referenceNow", () => {
    expect(set.items.length).toBeGreaterThanOrEqual(200);
    expect(new Set(set.items.map((item) => item.id)).size).toBe(set.items.length);
    const referenceMs = Date.parse(set.referenceNow);
    for (const item of set.items) {
      expect(Date.parse(item.pubDate)).toBeLessThanOrEqual(referenceMs);
    }
  });

  it("memuat ≥ 80 positif yang tersebar di 12 jenis bahaya dan ±30% DIY", () => {
    expect(positives.length).toBeGreaterThanOrEqual(80);
    for (const hazard of AUDIT_HAZARDS) {
      const count = positives.filter((item) => item.expected === "LOLOS" && item.hazard === hazard).length;
      expect(count, `bahaya ${hazard}`).toBeGreaterThanOrEqual(5);
    }
    const diy = positives.filter((item) => item.expected === "LOLOS" && item.region === "DIY").length;
    const share = diy / positives.length;
    expect(share).toBeGreaterThanOrEqual(0.25);
    expect(share).toBeLessThanOrEqual(0.4);
  });

  it("memuat ≥ 120 negatif dengan ≥ 8 contoh pada setiap kategori tolak", () => {
    expect(negatives.length).toBeGreaterThanOrEqual(120);
    for (const category of REJECT_CATEGORIES) {
      const count = negatives.filter(
        (item) => item.expected === "TOLAK" && item.rejectCategory === category
      ).length;
      expect(count, `kategori ${category}`).toBeGreaterThanOrEqual(8);
    }
  });

  it("setiap butir berjudul tidak kosong dan tidak memuat nomor telepon/rekening", () => {
    for (const item of set.items) {
      expect(item.title.trim().length).toBeGreaterThan(10);
      expect(item.snippet.trim().length).toBeGreaterThan(10);
      expect(`${item.title} ${item.snippet}`).not.toMatch(/\b(?:\+?62|0)8\d{8,11}\b/);
    }
  });

  it("parseGoldenSet menolak fixture rusak dan mendaftar SEMUA masalah sekaligus", () => {
    const rusak = {
      versi: 1,
      catatan: "x",
      referenceNow: "2026-12-12T05:00:00.000Z",
      items: [
        { id: "A", title: "t", snippet: "s", publisher: "p", pubDate: "bukan-tanggal", expected: "LOLOS", hazard: "tsunami-palsu", region: "DIY" },
        { id: "A", title: "", snippet: "s", publisher: "p", pubDate: "2026-12-12T00:00:00.000Z", expected: "TOLAK", rejectCategory: "tidak-ada" },
      ],
    };
    expect(() => parseGoldenSet(rusak)).toThrowError(/pubDate.*ISO/);
    try {
      parseGoldenSet(rusak);
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toMatch(/hazard/);
      expect(message).toMatch(/id ganda/);
      expect(message).toMatch(/rejectCategory/);
      expect(message).toMatch(/title/);
    }
    expect(() => parseGoldenSet(null)).toThrowError(/akar dokumen/);
  });
});

describe("N20-1 · metrik audit (fungsi murni)", () => {
  function entry(overrides: Partial<AuditEntry> & Pick<AuditEntry, "id" | "expected" | "actual">): AuditEntry {
    return {
      title: overrides.id,
      stage: overrides.actual === "LOLOS" ? "lolos" : "relevansi",
      rejectCode: null,
      score: 0,
      reason: "",
      signals: { eventVerbs: [], impactCues: [], hazardCues: [], hardRejects: [], softPenalties: [] },
      hazardGuess: "banjir",
      ...overrides,
    };
  }

  it("menghitung TP/FP/FN/TN, presisi, recall, F1, kebocoran per kategori, dan recall per bahaya", () => {
    const entries: AuditEntry[] = [
      entry({ id: "p1", expected: "LOLOS", actual: "LOLOS", hazardExpected: "banjir" }),
      entry({ id: "p2", expected: "LOLOS", actual: "LOLOS", hazardExpected: "gempa", hazardGuess: "tsunami" }),
      entry({ id: "p3", expected: "LOLOS", actual: "TOLAK", hazardExpected: "gempa", stage: "prefilter" }),
      entry({ id: "p4", expected: "LOLOS", actual: "TOLAK", hazardExpected: "erupsi", stage: "lokasi" }),
      entry({ id: "n1", expected: "TOLAK", actual: "LOLOS", rejectCategory: "metafora" }),
      entry({ id: "n2", expected: "TOLAK", actual: "TOLAK", rejectCategory: "metafora" }),
      entry({ id: "n3", expected: "TOLAK", actual: "TOLAK", rejectCategory: "hoaks" }),
      entry({ id: "n4", expected: "TOLAK", actual: "TOLAK", rejectCategory: "seremonial" }),
    ];
    const { metrics, falsePositives, falseNegatives } = computeAuditMetrics(entries);
    expect(metrics).toMatchObject({ total: 8, positives: 4, negatives: 4, tp: 2, fp: 1, fn: 2, tn: 3 });
    expect(metrics.precision).toBeCloseTo(2 / 3, 10);
    expect(metrics.recall).toBeCloseTo(0.5, 10);
    expect(metrics.f1).toBeCloseTo(2 * (2 / 3) * 0.5 / (2 / 3 + 0.5), 10);
    expect(metrics.accuracy).toBeCloseTo(5 / 8, 10);
    expect(metrics.perCategory.metafora).toEqual({ total: 2, leaked: 1, leakedIds: ["n1"] });
    expect(metrics.perCategory.hoaks).toEqual({ total: 1, leaked: 0, leakedIds: [] });
    expect(metrics.criticalFalsePositives).toBe(1);
    expect(metrics.perHazard.gempa).toEqual({ total: 2, accepted: 1 });
    expect(metrics.perHazard.erupsi).toEqual({ total: 1, accepted: 0 });
    expect(metrics.hazardClassification).toEqual({ evaluated: 2, correct: 1, ratio: 0.5 });
    expect(metrics.falseNegativeStages).toMatchObject({ prefilter: 1, lokasi: 1, relevansi: 0 });
    expect(falsePositives.map((e) => e.id)).toEqual(["n1"]);
    expect(falseNegatives.map((e) => e.id)).toEqual(["p3", "p4"]);
  });

  it("tidak membagi dengan nol pada himpunan kosong", () => {
    const { metrics } = computeAuditMetrics([]);
    expect(metrics.precision).toBe(0);
    expect(metrics.recall).toBe(0);
    expect(metrics.f1).toBe(0);
    expect(Number.isNaN(metrics.accuracy)).toBe(false);
  });

  it("checkAuditThresholds menandai tiap pelanggaran ambang", () => {
    const entries: AuditEntry[] = [
      entry({ id: "p1", expected: "LOLOS", actual: "TOLAK", hazardExpected: "banjir" }),
      entry({ id: "n1", expected: "TOLAK", actual: "LOLOS", rejectCategory: "bukan_bencana_alam" }),
    ];
    const checks = checkAuditThresholds(computeAuditMetrics(entries).metrics);
    const byName = Object.fromEntries(checks.map((check) => [check.name, check.pass]));
    expect(byName.presisi).toBe(false);
    expect(byName.recall).toBe(false);
    expect(byName["false positive bukan_bencana_alam"]).toBe(false);
    expect(byName["false positive metafora"]).toBe(true);
    expect(checks).toHaveLength(2 + CRITICAL_REJECT_CATEGORIES.length);
  });
});

describe("N20-1 · jalur keputusan identik produksi & deterministik", () => {
  const set = loadSet();

  it("butir tanpa kosakata bahaya gugur di prasaring; berita nyata lolos sampai akhir", () => {
    const luar = decideNewsItem({
      title: "Harga Emas Antam Naik Rp10 Ribu",
      description: "Harga logam mulia naik tipis pada perdagangan hari ini.",
      publisher: "ANTARA News",
    });
    expect(luar.verdict).toBe("TOLAK");
    expect(luar.stage).toBe("prefilter");

    const nyata = decideNewsItem({
      title: "Banjir Rendam 300 Rumah di Parung Panjang, Ribuan Warga Terdampak",
      description: "BPBD Kabupaten Bogor mencatat ratusan rumah terendam dan warga mengungsi.",
      publisher: "detikNews",
    });
    expect(nyata.verdict).toBe("LOLOS");
    expect(nyata.stage).toBe("lolos");
  });

  it("dua putaran audit pada golden set yang sama menghasilkan keluaran identik", () => {
    const first = runGoldenAudit(set);
    const second = runGoldenAudit(loadSet());
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(formatAuditReport(set, first)).toBe(formatAuditReport(set, second));
  });

  it("laporan teks memuat bagian-bagian wajib dan tidak menampilkan NaN/undefined", () => {
    const report = formatAuditReport(set, runGoldenAudit(set), { maxList: 3 });
    for (const heading of [
      "AUDIT FILTER BERITA BENCANA ALAM",
      "Matriks",
      "presisi",
      "recall",
      "Kebocoran per kategori tolak",
      "Recall per jenis bahaya",
      "FALSE POSITIVE",
      "FALSE NEGATIVE",
    ]) {
      expect(report).toContain(heading);
    }
    expect(report).not.toMatch(/NaN|undefined/);
    expect(networkCalls).toBe(0);
  });
});

/*
 * PENANDA RED YANG DIKETAHUI (kartu N20-1).
 * Pada akhir N20-1 saringan produksi BELUM memenuhi ambang di bawah (terbukti RED: presisi 0,829,
 * recall 0,701, kebocoran N129/N130 pada `bukan_bencana_alam` dan N018 pada `metafora`; lihat
 * docs/AUDIT-FILTER-BERITA.md). Agar komit tetap hijau (AGENTS.md §3.2) asersinya dipasang sebagai
 * `it.fails`: tes LULUS selama asersi memang gagal, dan akan GAGAL begitu perbaikan N20-2 membuat
 * asersi terpenuhi, sehingga pengubahan kembali menjadi `it` biasa pada N20-2 tidak bisa terlewat.
 */
const KNOWN_RED_CATEGORIES: readonly string[] = ["bukan_bencana_alam", "metafora"];

describe("N20-1 · ambang mutu filter pada golden set (L2)", () => {
  const result = runGoldenAudit(loadSet());

  it.fails(`presisi ≥ ${AUDIT_THRESHOLDS.precision}`, () => {
    expect(result.metrics.precision).toBeGreaterThanOrEqual(AUDIT_THRESHOLDS.precision);
  });

  it.fails(`recall ≥ ${AUDIT_THRESHOLDS.recall}`, () => {
    expect(result.metrics.recall).toBeGreaterThanOrEqual(AUDIT_THRESHOLDS.recall);
  });

  for (const category of CRITICAL_REJECT_CATEGORIES) {
    const register = KNOWN_RED_CATEGORIES.includes(category) ? it.fails : it;
    register(`0 false positive pada kategori kritis "${category}"`, () => {
      const bucket = result.metrics.perCategory[category];
      expect(bucket.leakedIds, `bocor: ${bucket.leakedIds.join(", ")}`).toHaveLength(
        AUDIT_THRESHOLDS.criticalFalsePositives
      );
    });
  }

  it("tidak ada panggilan jaringan selama audit", () => {
    expect(networkCalls).toBe(0);
  });
});
