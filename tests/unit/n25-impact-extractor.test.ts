import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { detectImpactPhase, extractImpact } from "@/lib/live/impact/impactExtractor";
import { IMPACT_FIELD_UNIT, type ExtractedImpact, type ImpactField } from "@/lib/live/impact/impactTypes";
import { detectResolutionSignal } from "@/lib/live/newsFilterEngine";

interface ExpectedItem {
  field: ImpactField;
  min: number;
  max: number;
  phase?: string;
  scope?: string;
  qualifier?: string;
}
interface GoldenCase {
  id: string;
  group: string;
  hazard: string;
  text: string;
  expected: ExpectedItem[];
}
interface GoldenFile {
  publishedAt: string;
  cases: GoldenCase[];
}

const GOLDEN = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "data", "fixtures", "impact-golden.json"), "utf8").replace(/^\uFEFF/, "")
) as GoldenFile;

function ctx(hazard: string) {
  return { publishedAt: GOLDEN.publishedAt, hazard, sourceName: "Fixture" };
}

function matches(expected: ExpectedItem, got: ExtractedImpact): boolean {
  return (
    expected.field === got.field &&
    expected.min === got.min &&
    expected.max === got.max &&
    (expected.phase === undefined || expected.phase === got.phase) &&
    (expected.scope === undefined || (got.scope ?? "").toLowerCase() === expected.scope.toLowerCase()) &&
    (expected.qualifier === undefined || expected.qualifier === got.qualifier)
  );
}

interface Tally {
  tp: number;
  fp: number;
  fn: number;
}

function evaluate() {
  const perField = new Map<ImpactField, Tally>();
  const problems: string[] = [];
  const unitErrors: string[] = [];
  const bump = (field: ImpactField, key: keyof Tally) => {
    const tally = perField.get(field) ?? { tp: 0, fp: 0, fn: 0 };
    tally[key] += 1;
    perField.set(field, tally);
  };
  for (const item of GOLDEN.cases) {
    const got = extractImpact(item.text, ctx(item.hazard));
    const remaining = [...got];
    for (const expected of item.expected) {
      const index = remaining.findIndex((candidate) => matches(expected, candidate));
      if (index >= 0) {
        bump(expected.field, "tp");
        remaining.splice(index, 1);
      } else {
        bump(expected.field, "fn");
        problems.push(`${item.id} FN ${JSON.stringify(expected)}`);
      }
    }
    for (const extra of remaining) {
      bump(extra.field, "fp");
      problems.push(`${item.id} FP ${extra.field} ${extra.min}-${extra.max} ${extra.phase} ${extra.qualifier} scope=${extra.scope}`);
      // Kesalahan satuan: angka berlabel satuan berbeda dari bidang yang diharapkan pada angka yang sama.
      const clash = item.expected.find(
        (expected) => expected.min === extra.min && expected.max === extra.max && IMPACT_FIELD_UNIT[expected.field] !== IMPACT_FIELD_UNIT[extra.field]
      );
      if (clash) unitErrors.push(`${item.id} ${extra.field} <-> ${clash.field}`);
    }
    for (const entry of got) {
      if (entry.unit !== IMPACT_FIELD_UNIT[entry.field]) unitErrors.push(`${item.id} ${entry.field} satuan ${entry.unit}`);
    }
  }
  return { perField, problems, unitErrors };
}

describe("N25-4 · golden set ekstraksi angka dampak", () => {
  it("memuat >= 80 kalimat berlabel, termasuk 6 kejadian utama (§1)", () => {
    expect(GOLDEN.cases.length).toBeGreaterThanOrEqual(80);
    const groups = new Set(GOLDEN.cases.map((item) => item.group));
    for (const group of ["utama-jaksel", "utama-tangerang", "utama-trenggalek", "utama-bnpb"]) expect(groups.has(group)).toBe(true);
    expect(new Set(GOLDEN.cases.map((item) => item.id)).size).toBe(GOLDEN.cases.length);
  });

  it("0 kesalahan satuan (rumah/KK/jiwa tidak pernah menjadi cm, dan sebaliknya)", () => {
    expect(evaluate().unitErrors).toEqual([]);
  });

  it("presisi >= 0,95 dan recall >= 0,80 per bidang serta keseluruhan", () => {
    const { perField, problems } = evaluate();
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (const [field, tally] of perField) {
      tp += tally.tp;
      fp += tally.fp;
      fn += tally.fn;
      const precision = tally.tp + tally.fp === 0 ? 1 : tally.tp / (tally.tp + tally.fp);
      const recall = tally.tp + tally.fn === 0 ? 1 : tally.tp / (tally.tp + tally.fn);
      expect(precision, `presisi ${field}: ${problems.join(" | ")}`).toBeGreaterThanOrEqual(0.95);
      expect(recall, `recall ${field}: ${problems.join(" | ")}`).toBeGreaterThanOrEqual(0.8);
    }
    expect(tp / (tp + fp), problems.join(" | ")).toBeGreaterThanOrEqual(0.95);
    expect(tp / (tp + fn), problems.join(" | ")).toBeGreaterThanOrEqual(0.8);
  });

  it("deterministik: dua putaran menghasilkan keluaran identik", () => {
    const run = () => JSON.stringify(GOLDEN.cases.map((item) => extractImpact(item.text, ctx(item.hazard))));
    expect(run()).toBe(run());
  });
});

describe("N25-4 · anti-bug wajib", () => {
  const c = ctx("banjir");
  it("(1) jumlah rumah/KK/jiwa tidak pernah menjadi cm", () => {
    const got = extractImpact("Banjir merendam 50 rumah, 40 KK dan 120 jiwa terdampak, 8 rumah rusak berat.", c);
    expect(got.some((item) => item.field === "tinggiAirCm" || item.unit === "cm")).toBe(false);
    expect(got.map((item) => item.field).sort()).toEqual(["jiwaTerdampak", "kkTerdampak", "rumahRusakBerat", "rumahTerendam"]);
  });

  it("(2) jam, tanggal, magnitudo, kedalaman, kode dan alamat diabaikan", () => {
    const text = "Pukul 14.30 WIB, 13 Desember 2026, gempa M5,3 kedalaman 10 km di Jl. Merdeka No. 12 RT 04/RW 02, kode pos 12430.";
    expect(extractImpact(text, c)).toEqual([]);
  });

  it("(3) satuan harus melekat pada angka tetangganya: tiap angka mendapat satuannya sendiri", () => {
    const got = extractImpact("Sebanyak 12 rumah dan 340 jiwa terdampak, genangan setinggi 90 cm.", c);
    const byField = new Map(got.map((item) => [item.field, item.min] as const));
    expect(byField.get("rumahTerdampak")).toBe(12);
    expect(byField.get("jiwaTerdampak")).toBe(340);
    expect(byField.get("tinggiAirCm")).toBe(90);
  });

  it("(4) 'x dari y' memakai x dan menyimpan y sebagai ofTotal", () => {
    const [item] = extractImpact("Banjir melanda 2 dari 8 kecamatan.", c);
    expect(item.field).toBe("kecamatanTerdampak");
    expect(item.min).toBe(2);
    expect(item.ofTotal).toBe(8);
  });

  it("(5) angka yang sama di judul dan isi dihitung sekali", () => {
    const got = extractImpact("Banjir Rendam 115 Rumah di Dompu. Banjir merendam 115 rumah warga di Dompu.", c);
    expect(got).toHaveLength(1);
  });

  it("(6) kalimat prakiraan murni tidak menghasilkan angka, kerusakan nyata sebelum 'terancam' tetap dihitung", () => {
    expect(extractImpact("Hujan lebat berpotensi merendam 500 rumah di 3 desa.", c)).toEqual([]);
    expect(extractImpact("120 rumah terancam longsor.", c)).toEqual([]);
    const real = extractImpact("Tanah Bergerak di Trenggalek, 8 Rumah Warga Retak dan Terancam Longsor", c);
    expect(real.map((item) => [item.field, item.min])).toEqual([["rumahTerdampak", 8]]);
  });

  it("nol dan 'tidak ada' tidak diekstrak; hasil selalu DILAPORKAN, tidak pernah RESMI", () => {
    expect(extractImpact("Nihil korban jiwa, 0 rumah rusak.", c)).toEqual([]);
    const got = extractImpact("BNPB mencatat 118 KK terdampak.", c);
    expect(got.every((item) => item.basis === "DILAPORKAN")).toBe(true);
  });

  it("per lokasi: nilai berbeda di lokasi berbeda tidak digabung", () => {
    const got = extractImpact("Genangan di Cipete Utara capai 108 cm, sedangkan di Pondok Labu hanya 40 cm.", c);
    expect(got.map((item) => [item.scope, item.min])).toEqual([["Cipete Utara", 108], ["Pondok Labu", 40]]);
  });
});

describe("N25-4 · fase puncak-surut (D-4)", () => {
  it("detectImpactPhase mengenali 'Mulai Surut, Tersisa 28 RT' sebagai SURUT", () => {
    expect(detectImpactPhase("Banjir Jakarta Selatan Mulai Surut, Tersisa 28 RT Tergenang")).toBe("SURUT");
  });

  it("fase lain: meningkat, puncak, pulih, tak diketahui; 'belum surut' bukan SURUT", () => {
    expect(detectImpactPhase("Banjir terus meluas ke tiga kelurahan")).toBe("MENINGKAT");
    expect(detectImpactPhase("Banjir terparah dalam sepuluh tahun")).toBe("PUNCAK");
    expect(detectImpactPhase("Aktivitas kembali normal, pengungsi pulang")).toBe("PULIH");
    expect(detectImpactPhase("Banjir belum surut dan warga bertahan di lantai dua")).not.toBe("SURUT");
    expect(detectImpactPhase("Banjir merendam permukiman")).toBe("TAK_DIKETAHUI");
  });

  it("puncak (32) dan kondisi sekarang (28) sama-sama tersimpan, tidak saling menimpa", () => {
    const got = extractImpact(
      "Sempat 32 RT terendam di Jakarta Selatan pada puncak banjir, kini air mulai surut dan tersisa 28 RT yang masih tergenang.",
      { publishedAt: GOLDEN.publishedAt, hazard: "banjir", sourceName: "Fixture" }
    );
    expect(got.map((item) => [item.field, item.max, item.phase])).toEqual([
      ["rtTerdampak", 32, "PUNCAK"],
      ["rtTerdampak", 28, "SURUT"],
    ]);
    expect(got.every((item) => item.asOf === GOLDEN.publishedAt)).toBe(true);
  });

  it("'surut/tersisa' hanya penanda fase: tidak memicu sinyal penutupan (SELESAI_ARSIP) pada N13", () => {
    const signal = detectResolutionSignal("Banjir Jakarta Selatan Mulai Surut, Tersisa 28 RT Tergenang");
    expect(signal.hasResolutionSignal).toBe(false);
  });
});