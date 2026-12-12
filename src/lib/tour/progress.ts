/**
 * Progres 20 segmen Tur 20 Bab (N19-3, G6) — murni.
 *
 * Segmen bab aktif terisi menurut jam virtual bab (`ChapterClock`) dibagi durasi anggaran bab
 * (`durasi.ts`); segmen sebelum bab aktif penuh ("done"), sesudahnya kosong ("upcoming").
 * Teks `aria-valuetext` memakai nomor/jam/judul dari indeks tunggal (`index.ts`), bukan ketikan.
 */

import {
  TOUR_RINGKASAN,
  TOUR_TOTAL_BAB,
  formatWaktuTitik,
  requireTourIndexEntry,
} from "./index";

export type SegmentState = "done" | "active" | "upcoming";
export type TourProgressView = "chapter" | "summary";

/** Pecahan isian segmen aktif 0–1; durasi 0/NaN/negatif menghasilkan 0 (tanpa pembagian nol). */
export function chapterFillFraction(elapsedMs: number, durationSeconds: number): number {
  if (!Number.isFinite(elapsedMs) || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return 0;
  }
  const fraction = elapsedMs / (durationSeconds * 1000);
  return Math.min(1, Math.max(0, fraction));
}

/** Status satu segmen; layar Ringkasan menandai seluruh 20 segmen selesai. */
export function segmentState(
  bab: number,
  currentBab: number,
  view: TourProgressView
): SegmentState {
  if (view === "summary") return "done";
  if (bab < currentBab) return "done";
  if (bab === currentBab) return "active";
  return "upcoming";
}

export function progressValueText(input: { view: TourProgressView; bab: number }): string {
  if (input.view === "summary") {
    return `Ringkasan pukul ${formatWaktuTitik(TOUR_RINGKASAN.waktu)} WIB: semua ${TOUR_TOTAL_BAB} bab selesai`;
  }
  const entry = requireTourIndexEntry(input.bab);
  return `Bab ${entry.bab} dari ${TOUR_TOTAL_BAB}, pukul ${formatWaktuTitik(entry.waktu)} WIB: ${entry.judul}`;
}
