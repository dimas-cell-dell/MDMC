import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildImpactAssessment, type ImpactSourceInput } from "@/lib/live/impact/impactAssessment";
import { iDiv, iMul, iSum, quantile, roundAntiFalsePrecision } from "@/lib/live/exposure/intervalMath";
import { regencyKodeOf } from "@/lib/live/exposure/exposureTypes";
import { parseExposureCsv } from "@/lib/live/exposure/exposureLoader";
import { validateExposureUnit, validateExposureUnits } from "@/lib/live/exposure/exposureValidate";
import {
  MIN_UNITS_FOR_RATIO,
  buildExposureIndex,
  createExposureLookup,
  estimateJiwaFromKk,
  estimateJiwaFromVillages,
  estimateKkFromRt,
} from "@/lib/live/exposure/exposureEstimate";
import { runExposureBuild } from "@/lib/live/exposure/exposureBuild";
import { loadExposureIndexFrom } from "@/lib/live/exposure/exposureLoader";

const FIXTURE = path.join(process.cwd(), "data", "fixtures", "exposure-synthetic.csv");
const NOW = Date.parse("2026-12-13T06:00:00.000Z");
const T1 = "2026-12-13T03:00:00.000Z";

function fixtureIndex() {
  const parsed = parseExposureCsv(fs.readFileSync(FIXTURE, "utf8"));
  return { parsed, index: buildExposureIndex(parsed.units) };
}

function media(text: string): ImpactSourceInput {
  return { sourceId: "m1", sourceName: "Media M1", tier: "MEDIA", publishedAt: T1, text };
}

const opts = (hazard = "banjir") => ({ incidentId: "live_exp", hazard, nowMs: NOW, freshWindowHours: 72 });

describe("N25-6 · aritmetika interval (intervalMath)", () => {
  it("jumlah, kali, dan bagi merambatkan min/max", () => {
    expect(iSum({ min: 1, max: 2 }, { min: 3, max: 4 })).toEqual({ min: 4, max: 6 });
    expect(iSum({ min: 1, max: 2 }, { min: 3, max: 4 }, { min: 10, max: 10 })).toEqual({ min: 14, max: 16 });
    expect(iMul({ min: 2, max: 3 }, { min: 4, max: 5 })).toEqual({ min: 8, max: 15 });
    expect(iDiv({ min: 8, max: 12 }, { min: 2, max: 4 })).toEqual({ min: 2, max: 6 });
  });

  it("pembagi yang mencakup nol tidak menghasilkan angka (null), bukan Infinity/NaN", () => {
    expect(iDiv({ min: 1, max: 2 }, { min: 0, max: 3 })).toBeNull();
    expect(iDiv({ min: 1, max: 2 }, { min: -1, max: 3 })).toBeNull();
  });

  it("kuantil interpolasi linier (tipe 7), dihitung manual", () => {
    const v = [1, 2, 3, 4, 5];
    expect(quantile(v, 0.25)).toBe(2);
    expect(quantile(v, 0.5)).toBe(3);
    expect(quantile(v, 0.75)).toBe(4);
    expect(quantile(v, 0.1)).toBeCloseTo(1.4, 10);
    expect(Number.isNaN(quantile([], 0.5))).toBe(true);
  });

  it("pembulatan anti-presisi-semu: langkah mengikuti lebar rentang, selalu melingkupi nilai asli", () => {
    expect(roundAntiFalsePrecision({ min: 495.6, max: 542.8 })).toEqual({ min: 495, max: 545 });
    expect(roundAntiFalsePrecision({ min: 1120, max: 1440 })).toEqual({ min: 1100, max: 1450 });
    expect(roundAntiFalsePrecision({ min: 413, max: 531 })).toEqual({ min: 400, max: 550 });
    expect(roundAntiFalsePrecision({ min: 80, max: 104 })).toEqual({ min: 80, max: 105 });
    // nilai tunggal tidak diubah
    expect(roundAntiFalsePrecision({ min: 1440, max: 1440 })).toEqual({ min: 1440, max: 1440 });
    // rentang sempit pada angka kecil tetap bilangan bulat
    expect(roundAntiFalsePrecision({ min: 3, max: 5 })).toEqual({ min: 3, max: 5 });
    for (let a = 0; a < 3000; a += 137) {
      for (let w = 0; w < 4000; w += 211) {
        const input = { min: a + 0.4, max: a + w + 0.7 };
        const out = roundAntiFalsePrecision(input);
        expect(out.min).toBeLessThanOrEqual(input.min);
        expect(out.max).toBeGreaterThanOrEqual(input.max);
        expect(Number.isInteger(out.min) && Number.isInteger(out.max)).toBe(true);
        expect(out.min).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe("N25-6 · pemuat dan validator data paparan (fixture SINTETIS)", () => {
  it("mem-parse CSV templat: 10 satuan, 0 galat, kode kabupaten diturunkan dari kode desa", () => {
    const { parsed } = fixtureIndex();
    expect(parsed.errors).toEqual([]);
    expect(parsed.units).toHaveLength(10);
    expect(regencyKodeOf("13.05.01.2001")).toBe("13.05");
    expect(parsed.units[0]).toMatchObject({ kode: "13.05.01.2001", penduduk: 4600, kk: 1000, rt: 20, rw: 5 });
  });

  it("kolom wajib hilang atau baris cacat dilaporkan sebagai galat, bukan diam-diam dilewati", () => {
    const bad = parseExposureCsv("kode,nama,penduduk\n13.05.01.2001,X,100\n");
    expect(bad.units).toHaveLength(0);
    expect(bad.errors.join(" ")).toMatch(/kolom wajib/i);
    const partial = parseExposureCsv("kode,nama,penduduk,kk\n13.05.01.2001,X,abc,10\n13.05.01.2002,Y,100,30\n");
    expect(partial.units).toHaveLength(1);
    expect(partial.errors.join(" ")).toMatch(/baris 2/i);
  });

  it("validator: kode wilayah, rentang wajar, KK <= penduduk, rasio jiwa/KK wajar", () => {
    const ok = { kode: "13.05.01.2001", nama: "A", penduduk: 4000, kk: 1000, rt: 20, rw: 5, luasKm2: 10, rumah: 900 };
    expect(validateExposureUnit(ok)).toEqual([]);
    expect(validateExposureUnit({ ...ok, kk: 5000 }).join(" ")).toMatch(/KK.*penduduk/i);
    expect(validateExposureUnit({ ...ok, kode: "1305" }).join(" ")).toMatch(/kode/i);
    expect(validateExposureUnit({ ...ok, penduduk: -1 }).join(" ")).toMatch(/penduduk/i);
    expect(validateExposureUnit({ ...ok, penduduk: 4000, kk: 100 }).join(" ")).toMatch(/jiwa per KK/i);
    expect(validateExposureUnit({ ...ok, rt: 100000 }).join(" ")).toMatch(/RT/i);
    expect(validateExposureUnit({ ...ok, luasKm2: 0 }).join(" ")).toMatch(/luas/i);
  });

  it("kode ganda ditolak pada kemunculan kedua", () => {
    const { parsed } = fixtureIndex();
    const result = validateExposureUnits([...parsed.units, parsed.units[0]]);
    expect(result.valid).toHaveLength(10);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].reasons.join(" ")).toMatch(/ganda/i);
  });
});

describe("N25-6 · rumus paparan (deterministik, interval)", () => {
  it("banjir-RT tanpa kelurahan: KK = RT x median-kuartil KK/RT kota (P25-P75), keyakinan rendah", () => {
    const { index } = fixtureIndex();
    // KK/RT per kelurahan: 45,30,50,40,35 -> terurut 30,35,40,45,50 -> P25 = 35, P75 = 45
    const r = estimateKkFromRt(index, { regencyKode: "31.74", regencyName: "Jakarta Selatan", kelurahanNames: [] }, { min: 32, max: 32 });
    expect(r.status).toBe("OK");
    if (r.status !== "OK") return;
    expect(r.level).toBe("kabupaten");
    expect({ min: r.min, max: r.max }).toEqual({ min: 1100, max: 1450 }); // 1120-1440 dibulatkan anti-presisi-semu
    expect(r.confidenceCap).toBeLessThanOrEqual(0.3);
    expect(r.uncertaintyDrivers.join(" ")).toContain("RT per kelurahan tidak diketahui");
    expect(r.sourceLabel).toContain("Jakarta Selatan");
  });

  it("banjir-RT dengan kelurahan disebut: KK = RT x KK_kel / RT_kel (nilai tunggal, keyakinan lebih tinggi)", () => {
    const { index } = fixtureIndex();
    const r = estimateKkFromRt(
      index,
      { regencyKode: "31.74", regencyName: "Jakarta Selatan", kelurahanNames: ["Kelurahan Contoh JS-3"] },
      { min: 32, max: 32 }
    );
    expect(r.status).toBe("OK");
    if (r.status !== "OK") return;
    expect(r.level).toBe("kelurahan");
    expect({ min: r.min, max: r.max }).toEqual({ min: 1600, max: 1600 }); // 32 x 1000 / 20
    expect(r.confidenceCap).toBeGreaterThan(0.3);
  });

  it("KK -> jiwa memakai rasio penduduk/KK LOKAL kabupaten (P25-P75), bukan konstanta 3,5-4,5", () => {
    const { index } = fixtureIndex();
    // penduduk/KK: 4,6; 4,0; 4,8; 4,2; 4,4 -> terurut 4,0 4,2 4,4 4,6 4,8 -> P25 = 4,2; P75 = 4,6
    const r = estimateJiwaFromKk(index, { regencyKode: "13.05", regencyName: "Padang Pariaman", kelurahanNames: [] }, { min: 118, max: 118 });
    expect(r.status).toBe("OK");
    if (r.status !== "OK") return;
    expect({ min: r.min, max: r.max }).toEqual({ min: 495, max: 545 }); // 495,6-542,8 dibulatkan
    expect(r.sourceLabel).toContain("Padang Pariaman");
    expect(r.sourceLabel).toMatch(/n=5/);
  });

  it("KK -> jiwa pada kelurahan disebut memakai rasio kelurahan itu", () => {
    const { index } = fixtureIndex();
    const r = estimateJiwaFromKk(
      index,
      { regencyKode: "13.05", regencyName: "Padang Pariaman", kelurahanNames: ["Desa Contoh PP-2"] },
      { min: 118, max: 118 }
    );
    expect(r.status).toBe("OK");
    if (r.status !== "OK") return;
    expect({ min: r.min, max: r.max }).toEqual({ min: 472, max: 472 }); // 118 x 4000 / 1000
    expect(r.level).toBe("kelurahan");
  });

  it("wilayah tanpa data (atau data terlalu sedikit) => TIDAK_ADA + pesan 'butuh data paparan <wilayah>'", () => {
    const { index } = fixtureIndex();
    const none = estimateKkFromRt(index, { regencyKode: "52.05", regencyName: "Dompu", kelurahanNames: [] }, { min: 5, max: 5 });
    expect(none).toEqual({ status: "TIDAK_ADA", message: "butuh data paparan Dompu" });
    const tiny = buildExposureIndex(fixtureIndex().parsed.units.slice(0, MIN_UNITS_FOR_RATIO - 1));
    const r = estimateJiwaFromKk(tiny, { regencyKode: "13.05", regencyName: "Padang Pariaman", kelurahanNames: [] }, { min: 10, max: 10 });
    expect(r.status).toBe("TIDAK_ADA");
    if (r.status === "TIDAK_ADA") expect(r.message).toContain("butuh data paparan Padang Pariaman");
  });

  it("'desa terdampak' tanpa RT: jiwa = penduduk desa x f (f dari kalibrasi); tanpa f => TIDAK_ADA", () => {
    const { index } = fixtureIndex();
    const ctx = { regencyKode: "13.05", regencyName: "Padang Pariaman", kelurahanNames: ["Desa Contoh PP-1"] };
    const r = estimateJiwaFromVillages(index, ctx, [0.1, 0.3]);
    expect(r.status).toBe("OK");
    if (r.status !== "OK") return;
    expect({ min: r.min, max: r.max }).toEqual({ min: 450, max: 1400 }); // 460-1380 dibulatkan
    expect(r.confidenceCap).toBeLessThanOrEqual(0.2);
    expect(r.uncertaintyDrivers.join(" ")).toMatch(/fraksi terdampak/i);
    const noF = estimateJiwaFromVillages(index, ctx, null);
    expect(noF.status).toBe("TIDAK_ADA");
    if (noF.status === "TIDAK_ADA") expect(noF.message).toMatch(/kalibrasi/i);
    const unknownVillage = estimateJiwaFromVillages(index, { ...ctx, kelurahanNames: ["Desa Tidak Ada"] }, [0.1, 0.3]);
    expect(unknownVillage.status).toBe("TIDAK_ADA");
  });
});

describe("N25-6 · kasus emas pada ImpactAssessment (turunan membaca data paparan)", () => {
  it("118 KK Padang Pariaman + data paparan fixture => jiwa rentang LOKAL berlabel sumber paparan (bukan 413-531)", () => {
    const { index } = fixtureIndex();
    const exposure = createExposureLookup(index, { regencyKode: "13.05", regencyName: "Padang Pariaman", kelurahanNames: [] });
    const a = buildImpactAssessment(
      [media("Banjir bandang di Padang Pariaman, 118 KK terdampak dan tiga jembatan putus.")],
      { ...opts("banjir_bandang"), exposure }
    );
    const jiwa = a.fields.jiwaTerdampak;
    expect(jiwa?.basis).toBe("TURUNAN");
    expect({ min: jiwa?.min, max: jiwa?.max }).toEqual({ min: 495, max: 545 });
    expect(jiwa?.assumption).toContain("Padang Pariaman");
    expect(a.fields.kkTerdampak?.basis).toBe("DILAPORKAN");
    expect(a.uncalibrated).toBe(false); // rasio dari data lokal, bukan konstanta asumsi
  });

  it("tanpa data paparan, 118 KK tetap memakai konstanta ASUMSI 3,5-4,5 dan menandai BELUM TERKALIBRASI", () => {
    const a = buildImpactAssessment([media("Banjir di Padang Pariaman, 118 KK terdampak.")], opts());
    expect({ min: a.fields.jiwaTerdampak?.min, max: a.fields.jiwaTerdampak?.max }).toEqual({ min: 413, max: 531 });
    expect(a.uncalibrated).toBe(true);
  });

  it("Jakarta Selatan '32 RT' tanpa kelurahan => KK rentang dari median kota, keyakinan rendah, uncertaintyDrivers jujur", () => {
    const { index } = fixtureIndex();
    const exposure = createExposureLookup(index, { regencyKode: "31.74", regencyName: "Jakarta Selatan", kelurahanNames: [] });
    const a = buildImpactAssessment([media("Sempat 32 RT terendam di Jakarta Selatan akibat luapan kali.")], { ...opts(), exposure });
    const kk = a.fields.kkTerdampak;
    expect(kk?.basis).toBe("TURUNAN");
    expect({ min: kk?.min, max: kk?.max }).toEqual({ min: 1100, max: 1450 });
    expect(kk?.confidence).toBeLessThanOrEqual(0.3);
    expect(a.uncertaintyDrivers?.join(" ")).toContain("RT per kelurahan tidak diketahui");
    expect(a.uncalibrated).toBe(false);
  });

  it("wilayah tanpa data paparan: turunan jatuh ke konstanta ASUMSI dan alasan 'butuh data paparan' dicatat", () => {
    const { index } = fixtureIndex();
    const exposure = createExposureLookup(index, { regencyKode: "52.05", regencyName: "Dompu", kelurahanNames: [] });
    const a = buildImpactAssessment([media("Banjir di Dompu, 23 KK terdampak.")], { ...opts(), exposure });
    expect({ min: a.fields.jiwaTerdampak?.min, max: a.fields.jiwaTerdampak?.max }).toEqual({ min: 80, max: 104 });
    expect(a.uncalibrated).toBe(true);
    expect(a.uncertaintyDrivers?.join(" ")).toContain("butuh data paparan Dompu");
  });
});

describe("N25-6 · exposure:build (inti skrip, tanpa jaringan)", () => {
  function tmpDir(): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), "mdis-exposure-"));
  }

  it("tanpa berkas masukan => keluaran jujur 'belum ada data' dan tidak menulis berkas keluaran", () => {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, "README.md"), "# bukan csv", "utf8");
    const out = path.join(dir, "out", "exposure.json");
    const result = runExposureBuild({ inputDir: dir, outFile: out });
    expect(result.status).toBe("TIDAK_ADA_BERKAS");
    expect(result.message).toMatch(/belum ada data/i);
    expect(fs.existsSync(out)).toBe(false);
  });

  it("membangun exposure.json dari CSV, menolak baris cacat, dan melaporkan cakupan per provinsi", () => {
    const dir = tmpDir();
    fs.copyFileSync(FIXTURE, path.join(dir, "a.csv"));
    fs.writeFileSync(path.join(dir, "b.csv"), "kode,nama,penduduk,kk\n13.05.09.2001,Cacat,100,500\n", "utf8");
    const out = path.join(dir, "out", "exposure.json");
    const result = runExposureBuild({ inputDir: dir, outFile: out, totalDesaOf: () => 100 });
    expect(result.status).toBe("OK");
    expect(result.units).toBe(10);
    expect(result.rejected).toHaveLength(1);
    const sumbar = result.coverage.find((c) => c.kodeProvinsi === "13");
    expect(sumbar).toMatchObject({ unitDenganData: 5 });
    expect(sumbar?.persen).toBeGreaterThan(0);
    const written = JSON.parse(fs.readFileSync(out, "utf8")) as { units: unknown[] };
    expect(written.units).toHaveLength(10);
    // dibangun ulang => byte identik (deterministik, tanpa cap waktu)
    const again = path.join(dir, "out2", "exposure.json");
    runExposureBuild({ inputDir: dir, outFile: again, totalDesaOf: () => 100 });
    expect(fs.readFileSync(again, "utf8")).toBe(fs.readFileSync(out, "utf8"));
    const index = loadExposureIndexFrom(out);
    expect(index?.byRegency.get("31.74")).toHaveLength(5);
  });

  it("loadExposureIndexFrom: berkas hilang => null (kemampuan menurun tanpa melempar)", () => {
    expect(loadExposureIndexFrom(path.join(os.tmpdir(), "mdis-tidak-ada", "exposure.json"))).toBeNull();
  });
});
