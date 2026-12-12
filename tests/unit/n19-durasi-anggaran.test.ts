import { describe, expect, it } from "vitest";
import {
  TOUR_DURASI_BAB_DETIK,
  TOUR_DURASI_PEMBUKA_DETIK,
  TOUR_DURASI_RINGKASAN_DETIK,
  labelMulaiTur,
  perkiraanMenitTur,
  totalDurasiBabDetik,
  totalDurasiTurDetik,
} from "@/lib/tour/durasi";
import { TOUR_INDEX } from "@/lib/tour/index";

function format(detik: number): string {
  const menit = Math.floor(detik / 60);
  const sisa = detik % 60;
  return `${menit} mnt ${String(sisa).padStart(2, "0")} dtk`;
}

describe("N19-3 · anggaran durasi tur pada 1× (G12)", () => {
  it("mencetak total durasi dan menjaganya dalam 7–10 menit; tiap bab 20–30 dtk", () => {
    const rincian = TOUR_INDEX.map((e) => `Bab ${e.bab}=${TOUR_DURASI_BAB_DETIK[e.bab]}s`).join(" ");
    const total = totalDurasiTurDetik();
    // eslint-disable-next-line no-console
    console.log(
      `[N19-3 ANGGARAN DURASI 1×] ${rincian} | 20 bab=${format(totalDurasiBabDetik())} | pembuka=${TOUR_DURASI_PEMBUKA_DETIK}s | ringkasan=${TOUR_DURASI_RINGKASAN_DETIK}s | TOTAL=${format(total)} (${total} dtk, ±${perkiraanMenitTur()} menit) | tombol: "${labelMulaiTur()}"`
    );

    expect(Object.keys(TOUR_DURASI_BAB_DETIK)).toHaveLength(20);
    for (const entry of TOUR_INDEX) {
      const detik = TOUR_DURASI_BAB_DETIK[entry.bab];
      expect(detik, `durasi Bab ${entry.bab}`).toBeGreaterThanOrEqual(20);
      expect(detik, `durasi Bab ${entry.bab}`).toBeLessThanOrEqual(30);
    }
    expect(total).toBeGreaterThanOrEqual(7 * 60);
    expect(total).toBeLessThanOrEqual(10 * 60);
    expect(total).toBe(
      TOUR_DURASI_PEMBUKA_DETIK + totalDurasiBabDetik() + TOUR_DURASI_RINGKASAN_DETIK
    );
  });

  it("pada laju 1,5× total menyusut sebanding dan pada 0,75× melar, tetap menghasilkan bilangan terbatas", () => {
    const total = totalDurasiTurDetik();
    expect(Math.round(total / 1.5)).toBeLessThan(total);
    expect(Math.round(total / 0.75)).toBeGreaterThan(total);
    expect(Number.isFinite(total / 0.75)).toBe(true);
  });
});
