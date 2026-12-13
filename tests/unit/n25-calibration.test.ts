import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildImpactAssessment, type ImpactSourceInput } from "@/lib/live/impact/impactAssessment";
import { DEFAULT_RATIOS } from "@/lib/live/impact/impactDerivation";
import { quantile } from "@/lib/live/exposure/intervalMath";
import {
  MIN_SAMPLES_PER_CATEGORY,
  applyBacktest,
  buildCalibration,
  coverageOf,
  hazardFromDibi,
  isHoldout,
  parseDibiCsv,
  type DibiRow,
} from "@/lib/live/exposure/calibration";
import { loadCalibrationFrom, ratiosForHazard } from "@/lib/live/exposure/calibrationRatios";
import { runCalibration } from "@/lib/live/exposure/calibrationRun";

const NOW = Date.parse("2026-12-13T06:00:00.000Z");
const HEADER =
  "tanggal,kabupaten,jenis_bencana,meninggal,hilang,luka,terdampak,mengungsi,rumah_rusak_berat,rumah_rusak_sedang,rumah_rusak_ringan,rumah_terendam,fasilitas,kk,penduduk_desa";

/** Fixture SINTETIS: i = 1..n; mengungsi = 10 i dari terdampak 1000 (rasio 0,01 i), korban = i (rasio 0,001 i). */
function syntheticRows(jenis: string, n: number, mengungsiStep = 10): string[] {
  const rows: string[] = [];
  for (let i = 1; i <= n; i += 1) {
    const day = String((i % 28) + 1).padStart(2, "0");
    rows.push(`2024-03-${day},Kabupaten Contoh ${i},${jenis},${i},0,0,1000,${mengungsiStep * i},${i},0,0,50,0,250,5000`);
  }
  return rows;
}

function csvOf(...blocks: string[][]): string {
  return [HEADER, ...blocks.flat()].join("\n");
}

describe("N25-6 · pemetaan jenis bencana DIBI", () => {
  it("memetakan nama jenis ke kunci bahaya aplikasi; jenis lain => null", () => {
    expect(hazardFromDibi("BANJIR")).toBe("banjir");
    expect(hazardFromDibi("Banjir Bandang")).toBe("banjir_bandang");
    expect(hazardFromDibi("TANAH LONGSOR")).toBe("longsor");
    expect(hazardFromDibi("GEMPA BUMI")).toBe("gempa");
    expect(hazardFromDibi("ERUPSI GUNUNG API")).toBe("erupsi");
    expect(hazardFromDibi("CUACA EKSTREM")).toBe("cuaca_ekstrem");
    expect(hazardFromDibi("KEBAKARAN HUTAN DAN LAHAN")).toBe("karhutla");
    expect(hazardFromDibi("KEKERINGAN")).toBe("kekeringan");
    expect(hazardFromDibi("GELOMBANG PASANG / ABRASI")).toBe("gelombang_ekstrem");
    expect(hazardFromDibi("KONFLIK SOSIAL")).toBeNull();
  });
});

describe("N25-6 · kalibrasi empiris: kuantil, n, periode (fixture SINTETIS, dihitung manual)", () => {
  it("kuantil rasio mengungsi/terdampak = persis hasil hitung manual P10/P25/P50/P75/P90 dengan n dan periode", () => {
    const parsed = parseDibiCsv(csvOf(syntheticRows("BANJIR", 40)));
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(40);
    const cal = buildCalibration(parsed.rows);
    const banjir = cal.kategori.banjir;
    expect(banjir.aktif).toBe(true);
    expect(banjir.n).toBe(40);
    const mengungsi = banjir.rasio.mengungsiPerTerdampak;
    // v[k] = 0,01 (k+1), k = 0..39 -> idx P10 3,9; P25 9,75; P50 19,5; P75 29,25; P90 35,1
    expect(mengungsi.n).toBe(40);
    expect(mengungsi.p10).toBeCloseTo(0.049, 9);
    expect(mengungsi.p25).toBeCloseTo(0.1075, 9);
    expect(mengungsi.p50).toBeCloseTo(0.205, 9);
    expect(mengungsi.p75).toBeCloseTo(0.3025, 9);
    expect(mengungsi.p90).toBeCloseTo(0.361, 9);
    // korban/terdampak: v[k] = 0,001 (k+1) -> P50 = (0,020 + 0,021)/2
    expect(banjir.rasio.korbanPerTerdampak.p50).toBeCloseTo(0.0205, 9);
    // rumah terendam per KK = 50/250, konstan
    expect(banjir.rasio.terendamPerKk.p25).toBeCloseTo(0.2, 9);
    expect(cal.periode).toEqual({ dari: "2024-03-01", sampai: "2024-03-28" });
  });

  it("n < 30 => memakai kategori induk bila ada, selain itu nonaktif + peringatan", () => {
    const parsed = parseDibiCsv(csvOf(syntheticRows("BANJIR", 40), syntheticRows("BANJIR BANDANG", 12), syntheticRows("TANAH LONGSOR", 8)));
    const cal = buildCalibration(parsed.rows);
    expect(MIN_SAMPLES_PER_CATEGORY).toBe(30);
    expect(cal.kategori.banjir_bandang.n).toBe(12);
    expect(cal.kategori.banjir_bandang.aktif).toBe(true);
    expect(cal.kategori.banjir_bandang.dariKategori).toBe("banjir");
    expect(cal.kategori.banjir_bandang.rasio.mengungsiPerTerdampak.p25).toBeCloseTo(0.1075, 9);
    expect(cal.kategori.longsor.n).toBe(8);
    expect(cal.kategori.longsor.aktif).toBe(false);
    expect(cal.kategori.longsor.peringatan).toMatch(/n < 30/);
  });

  it("baris tanpa penyebut > 0 tidak masuk rasio (0 pada DIBI sering berarti 'tidak dilaporkan')", () => {
    const rows = syntheticRows("BANJIR", 40);
    rows.push("2024-03-05,Kabupaten Nol,BANJIR,0,0,0,0,500,0,0,0,0,0,0,0");
    const cal = buildCalibration(parseDibiCsv(csvOf(rows)).rows);
    expect(cal.kategori.banjir.n).toBe(41);
    expect(cal.kategori.banjir.rasio.mengungsiPerTerdampak.n).toBe(40);
  });

  it("kolom wajib hilang => galat jelas, bukan berkas diam-diam kosong", () => {
    const bad = parseDibiCsv("tanggal,kabupaten\n2024-01-01,X\n");
    expect(bad.rows).toHaveLength(0);
    expect(bad.errors.join(" ")).toMatch(/kolom wajib/i);
  });
});

describe("N25-6 · back-test deterministik (20% sisih hash id)", () => {
  it("pembagian bergantung pada id saja: stabil, ±20%, dan urutan baris tidak berpengaruh", () => {
    expect(isHoldout("2024-03-01|Kabupaten Contoh 1|banjir|0")).toBe(isHoldout("2024-03-01|Kabupaten Contoh 1|banjir|0"));
    let held = 0;
    for (let i = 0; i < 1000; i += 1) if (isHoldout(`id-${i}`)) held += 1;
    expect(held).toBeGreaterThan(150);
    expect(held).toBeLessThan(250);
    const lines = syntheticRows("BANJIR", 40);
    const forward = buildCalibration(parseDibiCsv(csvOf(lines)).rows);
    const reversed = buildCalibration(parseDibiCsv(csvOf([...lines].reverse())).rows);
    expect(JSON.stringify(reversed)).toBe(JSON.stringify(forward));
  });

  it("melaporkan jumlah latih/uji, median galat relatif, dan cakupan P10-P90 sesuai hitung ulang independen", () => {
    const parsed = parseDibiCsv(csvOf(syntheticRows("BANJIR", 40)));
    const cal = buildCalibration(parsed.rows);
    const bt = cal.kategori.banjir.backtest.mengungsiPerTerdampak;
    expect(bt).toBeDefined();
    const all = parsed.rows.map((row) => ({ id: row.id, value: row.mengungsi / row.terdampak }));
    const train = all.filter((x) => !isHoldout(x.id)).map((x) => x.value).sort((a, b) => a - b);
    const test = all.filter((x) => isHoldout(x.id)).map((x) => x.value);
    expect(bt!.nTrain).toBe(train.length);
    expect(bt!.nTest).toBe(test.length);
    expect(bt!.nTrain + bt!.nTest).toBe(40);
    expect(bt!.coverage).toBeCloseTo(coverageOf({ p10: quantile(train, 0.1), p90: quantile(train, 0.9) }, test), 10);
    expect(bt!.medianRelError).toBeGreaterThanOrEqual(0);
    // status mengikuti aturan spesifikasi, dihitung ulang secara independen
    const widenedCoverage = coverageOf({ p10: train[0], p90: train[train.length - 1] }, test);
    const expected = bt!.coverage! >= 0.7 ? "lulus" : widenedCoverage >= 0.7 ? "dilebarkan" : "nonaktif";
    expect(bt!.status).toBe(expected);
  });

  it("sampel besar (n=200): back-test lulus dengan cakupan >= 70% dan rentang tipikal tetap P25-P75", () => {
    const cal = buildCalibration(parseDibiCsv(csvOf(syntheticRows("BANJIR", 200, 5))).rows);
    const category = cal.kategori.banjir;
    const bt = category.backtest.mengungsiPerTerdampak!;
    expect(bt.status).toBe("lulus");
    expect(bt.coverage).toBeGreaterThanOrEqual(0.7);
    // v[k] = 0,005 (k+1): P25 idx 49,75 = 0,25375; P75 idx 149,25 = 0,75125
    expect(category.rasio.mengungsiPerTerdampak.rentang![0]).toBeCloseTo(0.25375, 9);
    expect(category.rasio.mengungsiPerTerdampak.rentang![1]).toBeCloseTo(0.75125, 9);
  });

  it("cakupan < 70%: rentang dilebarkan ke min-maks latih; bila tetap < 70% turunan dinonaktifkan", () => {
    const train = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    // di luar P10-P90 (1,9-9,1) tetapi di dalam min-maks latih => dilebarkan
    const widened = applyBacktest(train, [1, 10, 1, 10]);
    expect(widened.status).toBe("dilebarkan");
    expect(widened.coverage).toBeLessThan(0.7);
    expect(widened.widened).toEqual({ p10: 1, p90: 10 });
    // di luar seluruh rentang latih => nonaktif
    const off = applyBacktest(train, [100, 101, 102]);
    expect(off.status).toBe("nonaktif");
    expect(off.coverage).toBe(0);
  });
});

describe("N25-6 · rasio dibaca turunan §3.5; berkas hilang => BELUM TERKALIBRASI", () => {
  it("berkas kalibrasi hilang => status BELUM_TERKALIBRASI dan rasio bawaan berlabel ASUMSI", () => {
    const loaded = loadCalibrationFrom(path.join(os.tmpdir(), "mdis-tidak-ada", "impact-ratios.json"));
    expect(loaded.status).toBe("BELUM_TERKALIBRASI");
    expect(ratiosForHazard(loaded.calibration, "banjir")).toEqual(DEFAULT_RATIOS);
  });

  it("runCalibration: tanpa CSV => 'belum ada data' dan tidak menulis impact-ratios.json; dengan CSV => menulis + memperbarui dokumen", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mdis-calib-"));
    const csvPath = path.join(dir, "dibi-export.csv");
    const outJson = path.join(dir, "impact-ratios.json");
    const docPath = path.join(dir, "KALIBRASI-DAMPAK.md");
    fs.writeFileSync(docPath, "# Judul\n\nteks tetap\n\n<!-- HASIL-OTOMATIS:MULAI -->\nlama\n<!-- HASIL-OTOMATIS:SELESAI -->\n\nekor\n", "utf8");
    const none = runCalibration({ csvPath, outJson, docPath });
    expect(none.status).toBe("BELUM_TERKALIBRASI");
    expect(none.message).toMatch(/belum ada data/i);
    expect(fs.existsSync(outJson)).toBe(false);

    fs.writeFileSync(csvPath, csvOf(syntheticRows("BANJIR", 40)), "utf8");
    const done = runCalibration({ csvPath, outJson, docPath });
    expect(done.status).toBe("TERKALIBRASI");
    expect(JSON.parse(fs.readFileSync(outJson, "utf8")).kategori.banjir.n).toBe(40);
    const doc = fs.readFileSync(docPath, "utf8");
    expect(doc).toContain("teks tetap");
    expect(doc).toContain("ekor");
    expect(doc).not.toContain("\nlama\n");
    expect(doc).toMatch(/banjir/);
    // dijalankan ulang => byte identik
    const first = fs.readFileSync(outJson, "utf8");
    runCalibration({ csvPath, outJson, docPath });
    expect(fs.readFileSync(outJson, "utf8")).toBe(first);
  });

  it("rasio terkalibrasi menggantikan model: mengungsi = P25-P75 empiris, basis TURUNAN, tidak lagi BELUM TERKALIBRASI", () => {
    const cal = buildCalibration(parseDibiCsv(csvOf(syntheticRows("BANJIR", 200, 5))).rows);
    const ratios = ratiosForHazard(cal, "banjir");
    expect(ratios.displacedFraction).toEqual([cal.kategori.banjir.rasio.mengungsiPerTerdampak.p25, cal.kategori.banjir.rasio.mengungsiPerTerdampak.p75]);
    expect(ratios.calibration?.n).toBe(200);
    const source: ImpactSourceInput = {
      sourceId: "m1",
      sourceName: "Media M1",
      tier: "MEDIA",
      publishedAt: "2026-12-13T03:00:00.000Z",
      text: "Banjir di Kabupaten Contoh, 1.000 warga terdampak.",
    };
    const a = buildImpactAssessment([source], { incidentId: "x", hazard: "banjir", nowMs: NOW, freshWindowHours: 72, ratios });
    const mengungsi = a.fields.mengungsiJiwa;
    expect(mengungsi?.basis).toBe("TURUNAN");
    expect({ min: mengungsi?.min, max: mengungsi?.max }).toEqual({ min: 253, max: 752 }); // floor(1000 x 0,25375), ceil(1000 x 0,75125)
    expect(mengungsi?.assumption).toMatch(/n=200/);
    expect(a.uncalibrated).toBe(false);
    // kategori nonaktif => kembali ke konstanta bawaan
    const longsor = ratiosForHazard(buildCalibration(parseDibiCsv(csvOf(syntheticRows("TANAH LONGSOR", 8))).rows), "longsor");
    expect(longsor).toEqual(DEFAULT_RATIOS);
  });

  it("DibiRow memuat id deterministik berbasis isi baris (bukan nomor baris)", () => {
    const rows: DibiRow[] = parseDibiCsv(csvOf(syntheticRows("BANJIR", 3))).rows;
    expect(rows[0].id).toContain("2024-03-02");
    expect(new Set(rows.map((row) => row.id)).size).toBe(3);
  });
});
