/**
 * Aksen warna chip modul pada laci bab, poster, dan kartu modul (N19-2, G3).
 *
 * Kelompok fungsi (bukan palet Tingkat Siaga — AGENTS.md §4.9 melarang meminjam warna Siaga):
 * pemantauan = cyan · tata kelola = violet · lapangan = amber-sky · respons = emerald · pelaporan = rose.
 * Seluruh pasangan teks/latar dipilih agar kontras teks ≥ 4,5:1 pada latar gelap #0B1222.
 */

import type { TourModulId } from "./index";

export interface ModulAksen {
  /** Kelas chip (batas + latar tipis + teks terang). */
  chip: string;
  /** Kelas titik/penanda kecil. */
  dot: string;
}

const PEMANTAUAN: ModulAksen = {
  chip: "border-cyan-400/45 bg-cyan-500/15 text-cyan-100",
  dot: "bg-cyan-400",
};
const TATA_KELOLA: ModulAksen = {
  chip: "border-violet-400/45 bg-violet-500/15 text-violet-100",
  dot: "bg-violet-400",
};
const LAPANGAN: ModulAksen = {
  chip: "border-sky-400/45 bg-sky-500/15 text-sky-100",
  dot: "bg-sky-400",
};
const RESPONS: ModulAksen = {
  chip: "border-emerald-400/45 bg-emerald-500/15 text-emerald-100",
  dot: "bg-emerald-400",
};
const PELAPORAN: ModulAksen = {
  chip: "border-rose-400/45 bg-rose-500/15 text-rose-100",
  dot: "bg-rose-400",
};

export const TOUR_MODUL_AKSEN: Readonly<Record<TourModulId, ModulAksen>> = {
  peta: PEMANTAUAN,
  siaga: PEMANTAUAN,
  aturan: TATA_KELOLA,
  jalur: TATA_KELOLA,
  field: LAPANGAN,
  asesmen: LAPANGAN,
  dampak: LAPANGAN,
  kebutuhan: RESPONS,
  kelas: RESPONS,
  qrd: RESPONS,
  posko: RESPONS,
  lazismu: PELAPORAN,
  meal: PELAPORAN,
  sitrep: PELAPORAN,
};
