/**
 * Enam angka Ringkasan Hari (N19-5, G18) — satu sumber untuk layar, narasi, lembar cetak, dan PDF.
 *
 * Nilai TIDAK diketik di sini: `getTourSummary()` (`src/lib/world/facts.ts`) menghitungnya dari
 * peristiwa dunia lalu membungkusnya dengan `makeRingkasanAngka`. Berkas ini hanya memegang
 * urutan, label, satuan, dan cara memformat — murni (tanpa React/Next/DB) agar aman di klien dan
 * server. Angka yang datanya belum ada atau bukan > 0 DITAHAN (tidak masuk daftar), tidak pernah
 * tampil sebagai `0`/`NaN` (AGENTS.md §4.5).
 */

import { formatFactValue } from "./narration";

export const RINGKASAN_KEYS = [
  "lapangan",
  "warga",
  "pengungsi",
  "koordinasi",
  "hoaks",
  "donasi",
] as const;

export type RingkasanKey = (typeof RINGKASAN_KEYS)[number];

export type RingkasanFormat = "angka" | "rupiah";

export interface RingkasanAngka {
  key: RingkasanKey;
  /** Label tampil (Bahasa Indonesia, dengan penanda perkiraan/fiktif bila berlaku). */
  label: string;
  value: number;
  satuan: string;
  format: RingkasanFormat;
}

/**
 * Kunci placeholder narasi (`{{sumWarga}}`) untuk tiap angka. `sumCashIdr` memuat "cashidr"
 * supaya `formatFactValue` otomatis menambahkan awalan "Rp ".
 */
export const RINGKASAN_FACT_KEY: Readonly<Record<RingkasanKey, string>> = {
  lapangan: "sumLapangan",
  warga: "sumWarga",
  pengungsi: "sumPengungsi",
  koordinasi: "sumKoordinasi",
  hoaks: "sumHoaks",
  donasi: "sumCashIdr",
};

type RingkasanMeta = Pick<RingkasanAngka, "label" | "satuan" | "format">;

const RINGKASAN_META: Readonly<Record<RingkasanKey, RingkasanMeta>> = {
  lapangan: { label: "Laporan lapangan diverifikasi", satuan: "laporan", format: "angka" },
  warga: { label: "Warga terdampak (perkiraan)", satuan: "jiwa", format: "angka" },
  pengungsi: { label: "Warga mengungsi (perkiraan)", satuan: "jiwa", format: "angka" },
  koordinasi: { label: "Koordinasi MDMC terkirim", satuan: "pesan", format: "angka" },
  hoaks: { label: "Hoaks diklarifikasi", satuan: "klarifikasi", format: "angka" },
  donasi: { label: "Donasi Lazismu tercatat (fiktif)", satuan: "rupiah", format: "rupiah" },
};

/** Label & satuan angka (untuk petak "menunggu data" saat nilainya belum ada). */
export function ringkasanMeta(key: RingkasanKey): RingkasanMeta {
  return RINGKASAN_META[key];
}

/**
 * Membungkus nilai menjadi `RingkasanAngka`. Nilai yang bukan angka hingga atau ≤ 0
 * → `null` (angka ditahan; tidak pernah ditampilkan sebagai 0).
 */
export function makeRingkasanAngka(
  key: RingkasanKey,
  value: number | null | undefined
): RingkasanAngka | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return { key, value, ...RINGKASAN_META[key] };
}

/** Fakta datar untuk `renderNarasi` — hanya kunci yang angkanya ada. */
export function ringkasanFacts(list: readonly RingkasanAngka[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of list) {
    if (Number.isFinite(item.value)) out[RINGKASAN_FACT_KEY[item.key]] = item.value;
  }
  return out;
}

/** Format tampil id-ID: "9.187"; rupiah → "Rp 95.000.000". */
export function formatRingkasan(item: RingkasanAngka): string {
  return formatFactValue(
    RINGKASAN_FACT_KEY[item.key],
    item.value,
    item.format === "rupiah" ? "idr" : "number"
  );
}
