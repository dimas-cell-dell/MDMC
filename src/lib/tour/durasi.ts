/**
 * Anggaran durasi Tur 20 Bab pada kecepatan 1× (N19-2, G12).
 *
 * Satu-satunya tabel durasi: label `Mulai tur (±N menit)` pada pembuka dibaca dari sini,
 * dan DSL langkah bab (N19-4) memakai angka yang sama sebagai `duration`. Total harus
 * 7–10 menit (D4); bila audit menunjukkan lebih panjang, pangkas `wait`, bukan isi bab.
 * Sumber anggaran: `docs/TUR-20-BAB-SPEC.md`.
 */

import { TOUR_TOTAL_BAB } from "./index";

/** Pembuka sinematik (awan titik → jam berputar → tombol mulai). */
export const TOUR_DURASI_PEMBUKA_DETIK = 12;

/** Layar Ringkasan penutup (hitung-naik 6 angka + konstelasi). */
export const TOUR_DURASI_RINGKASAN_DETIK = 20;

/** Durasi tayang per bab (detik) pada 1×; tiap bab ±20–30 detik. */
export const TOUR_DURASI_BAB_DETIK: Readonly<Record<number, number>> = {
  1: 22,
  2: 22,
  3: 26,
  4: 24,
  5: 22,
  6: 28,
  7: 24,
  8: 24,
  9: 26,
  10: 24,
  11: 24,
  12: 22,
  13: 22,
  14: 24,
  15: 26,
  16: 22,
  17: 22,
  18: 22,
  19: 30,
  20: 28,
};

export function totalDurasiBabDetik(): number {
  let total = 0;
  for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
    total += TOUR_DURASI_BAB_DETIK[bab] ?? 0;
  }
  return total;
}

/** Pembuka + 20 bab + ringkasan, dalam detik. */
export function totalDurasiTurDetik(): number {
  return (
    TOUR_DURASI_PEMBUKA_DETIK + totalDurasiBabDetik() + TOUR_DURASI_RINGKASAN_DETIK
  );
}

/** Perkiraan lama tur dalam menit bulat (untuk label tombol pembuka). */
export function perkiraanMenitTur(): number {
  return Math.round(totalDurasiTurDetik() / 60);
}

/** `Mulai tur (±9 menit)` — angka menit diturunkan dari anggaran, bukan diketik. */
export function labelMulaiTur(): string {
  return `Mulai tur (±${perkiraanMenitTur()} menit)`;
}
