import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  TOUR_INDEX,
  TOUR_JUDUL_UTAMA,
  TOUR_RINGKASAN,
  TOUR_TOTAL_BAB,
  formatWaktuTitik,
} from "@/lib/tour/index";
import { clockHandAngles, openerEyebrow, projectDots } from "@/lib/tour/opener";
import { loadOpenerDots } from "@/lib/tour/openerDots";
import {
  TOUR_DURASI_BAB_DETIK,
  TOUR_DURASI_PEMBUKA_DETIK,
  TOUR_DURASI_RINGKASAN_DETIK,
  labelMulaiTur,
  perkiraanMenitTur,
  totalDurasiBabDetik,
  totalDurasiTurDetik,
} from "@/lib/tour/durasi";

function isOneDecimal(value: number): boolean {
  return Math.abs(value * 10 - Math.round(value * 10)) < 1e-9;
}

describe("N19-2 · projectDots() — proyeksi titik centroid ke kanvas 0–100", () => {
  it("mengembalikan larik kosong untuk masukan kosong", () => {
    expect(projectDots([])).toEqual([]);
  });

  it("memetakan seluruh titik ke 0–100 dengan pembulatan 0,1 dan deterministik", () => {
    const points: Array<[number, number]> = [
      [110.0, -8.2],
      [110.84, -7.54],
      [110.37, -7.8],
      [110.21, -7.95],
      [110.6, -7.7],
    ];
    const a = projectDots(points);
    const b = projectDots(points);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a).toHaveLength(points.length);
    for (const dot of a) {
      expect(dot.x).toBeGreaterThanOrEqual(0);
      expect(dot.x).toBeLessThanOrEqual(100);
      expect(dot.y).toBeGreaterThanOrEqual(0);
      expect(dot.y).toBeLessThanOrEqual(100);
      expect(isOneDecimal(dot.x)).toBe(true);
      expect(isOneDecimal(dot.y)).toBe(true);
    }
  });

  it("memakai rentang terbesar sebagai 92 satuan dan memusatkan awan titik", () => {
    // Persegi panjang 2° bujur × 1° lintang di khatulistiwa → rentang terbesar = bujur.
    const dots = projectDots([
      [0, 0],
      [2, 1],
      [1, 0.5],
    ]);
    const xs = dots.map((d) => d.x);
    const ys = dots.map((d) => d.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(92, 0);
    expect(Math.min(...xs)).toBeCloseTo(4, 0);
    expect(Math.max(...xs)).toBeCloseTo(96, 0);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(46, 0);
    expect((Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo(50, 0);
  });

  it("utara berada di atas: lintang lebih besar → y lebih kecil", () => {
    const [selatan, utara] = projectDots([
      [110, -8],
      [110, -7],
    ]);
    expect(utara!.y).toBeLessThan(selatan!.y);
  });

  it("mengoreksi lebar bujur dengan kosinus lintang (garis lintang tinggi lebih sempit)", () => {
    const dots = projectDots([
      [0, 60],
      [1, 60],
      [0, 61],
    ]);
    const xs = dots.map((d) => d.x);
    const ys = dots.map((d) => d.y);
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);
    expect(spanX / spanY).toBeGreaterThan(0.46);
    expect(spanX / spanY).toBeLessThan(0.54);
  });

  it("menempatkan titik tunggal atau titik kembar di tengah kanvas", () => {
    expect(projectDots([[110.37, -7.8]])).toEqual([{ x: 50, y: 50 }]);
    expect(
      projectDots([
        [110.37, -7.8],
        [110.37, -7.8],
      ])
    ).toEqual([
      { x: 50, y: 50 },
      { x: 50, y: 50 },
    ]);
  });

  it("membuang titik yang bukan bilangan hingga (NaN/Infinity)", () => {
    const dots = projectDots([
      [110, -8],
      [Number.NaN, -7.8],
      [111, Number.POSITIVE_INFINITY],
      [111, -7.5],
    ]);
    expect(dots).toHaveLength(2);
    for (const dot of dots) {
      expect(Number.isFinite(dot.x)).toBe(true);
      expect(Number.isFinite(dot.y)).toBe(true);
    }
  });
});

describe("N19-2 · jam analog dan eyebrow pembuka dibaca dari indeks tunggal", () => {
  it("clockHandAngles menghitung sudut jarum jam & menit", () => {
    expect(clockHandAngles("05:30")).toEqual({ hour: 165, minute: 180 });
    expect(clockHandAngles("12:00")).toEqual({ hour: 0, minute: 0 });
    expect(clockHandAngles("22:00")).toEqual({ hour: 300, minute: 0 });
    expect(clockHandAngles("06:15")).toEqual({ hour: 187.5, minute: 90 });
  });

  it("clockHandAngles menolak format jam yang tidak valid", () => {
    expect(() => clockHandAngles("abc")).toThrow();
    expect(() => clockHandAngles("25:00")).toThrow();
    expect(() => clockHandAngles("10:61")).toThrow();
  });

  it("openerEyebrow = `Tur MDIS · 05.30–22.00` dan diturunkan dari TOUR_INDEX + TOUR_RINGKASAN", () => {
    const expected = `Tur MDIS · ${formatWaktuTitik(TOUR_INDEX[0]!.waktu)}–${formatWaktuTitik(TOUR_RINGKASAN.waktu)}`;
    expect(openerEyebrow()).toBe(expected);
    expect(openerEyebrow()).toBe("Tur MDIS · 05.30–22.00");
    expect(TOUR_JUDUL_UTAMA).toBe("Satu Hari di MDMC DIY");
  });
});

describe("N19-2 · loadOpenerDots() — awan titik centroid kalurahan dari paket wilayah", () => {
  const geojsonPath = path.join(process.cwd(), "data", "region", "diy", "kalurahan.geojson");
  const geojson = JSON.parse(fs.readFileSync(geojsonPath, "utf8")) as {
    features: Array<{ properties: { kabupaten?: string; center?: [number, number] } }>;
  };

  it("satu titik per kalurahan pada paket wilayah dan seluruhnya berada di 0–100", () => {
    const payload = loadOpenerDots();
    expect(payload.total).toBe(geojson.features.length);
    expect(payload.dots).toHaveLength(geojson.features.length);
    expect(payload.dots.length).toBeGreaterThan(400);
    for (const [x, y, g] of payload.dots) {
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(100);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(100);
      expect(Number.isInteger(g)).toBe(true);
      expect(g).toBeGreaterThanOrEqual(0);
    }
  });

  it("awan titik mengisi kanvas dan kelompok warna = jumlah kabupaten pada paket wilayah", () => {
    const { dots } = loadOpenerDots();
    const xs = dots.map((d) => d[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(85);
    const groups = new Set(dots.map((d) => d[2]));
    const kabupaten = new Set(geojson.features.map((f) => f.properties.kabupaten));
    expect(groups.size).toBe(kabupaten.size);
  });

  it("deterministik antarpemanggilan (tanpa Date/Math.random)", () => {
    expect(JSON.stringify(loadOpenerDots())).toBe(JSON.stringify(loadOpenerDots()));
  });
});

describe("N19-2 · anggaran durasi tur (G12) menjadi dasar label `Mulai tur (±N menit)`", () => {
  it("memuat durasi untuk tepat 20 bab, masing-masing 20–30 detik", () => {
    const babs = Object.keys(TOUR_DURASI_BAB_DETIK).map(Number).sort((a, b) => a - b);
    expect(babs).toEqual(Array.from({ length: TOUR_TOTAL_BAB }, (_, i) => i + 1));
    for (const bab of babs) {
      const detik = TOUR_DURASI_BAB_DETIK[bab]!;
      expect(Number.isInteger(detik)).toBe(true);
      expect(detik).toBeGreaterThanOrEqual(20);
      expect(detik).toBeLessThanOrEqual(30);
    }
  });

  it("total tur (pembuka + 20 bab + ringkasan) berada pada 7–10 menit", () => {
    const sumBab = Object.values(TOUR_DURASI_BAB_DETIK).reduce((a, b) => a + b, 0);
    expect(totalDurasiBabDetik()).toBe(sumBab);
    expect(totalDurasiTurDetik()).toBe(
      sumBab + TOUR_DURASI_PEMBUKA_DETIK + TOUR_DURASI_RINGKASAN_DETIK
    );
    expect(totalDurasiTurDetik()).toBeGreaterThanOrEqual(7 * 60);
    expect(totalDurasiTurDetik()).toBeLessThanOrEqual(10 * 60);
    const menit = perkiraanMenitTur();
    expect(Number.isInteger(menit)).toBe(true);
    expect(menit).toBeGreaterThanOrEqual(7);
    expect(menit).toBeLessThanOrEqual(10);
  });

  it("labelMulaiTur memakai perkiraan menit dari anggaran, bukan angka ketikan", () => {
    expect(labelMulaiTur()).toBe(`Mulai tur (±${perkiraanMenitTur()} menit)`);
  });
});
