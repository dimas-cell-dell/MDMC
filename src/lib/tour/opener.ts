/**
 * Logika murni Pembuka Sinematik Tur 20 Bab (N19-2, G1): proyeksi awan titik centroid,
 * sudut jarum jam analog, dan teks eyebrow. Tanpa Date/Math.random — deterministik.
 *
 * Seluruh teks dan jam dibaca dari `index.ts` (indeks tunggal); koordinat berasal dari
 * paket wilayah (`openerDots.ts`), bukan diketik di komponen.
 */

import { TOUR_INDEX, TOUR_RINGKASAN, formatWaktuTitik } from "./index";

export interface ProjectedDot {
  x: number;
  y: number;
}

export interface ProjectDotsOptions {
  /** Sisi kanvas persegi (default 100). */
  size?: number;
  /** Bagian kanvas yang diisi rentang terbesar (default 92 → margin 4 di tiap sisi). */
  fill?: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Memproyeksikan pasangan `[bujur, lintang]` ke kanvas `0..size`:
 * - lebar bujur dikoreksi `cos(lintang tengah)` agar bentuk wilayah tidak melebar;
 * - rentang terbesar (lebar/tinggi) diisi `fill` satuan dan awan dipusatkan;
 * - utara di atas (y mengecil bila lintang membesar); pembulatan 0,1.
 * Titik yang bukan bilangan hingga dibuang (urutan sisanya dipertahankan).
 */
export function projectDots(
  points: ReadonlyArray<readonly [number, number]>,
  options: ProjectDotsOptions = {}
): ProjectedDot[] {
  const size = options.size ?? 100;
  const fill = options.fill ?? 92;
  const valid = points.filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat));
  if (valid.length === 0) return [];

  let west = Number.POSITIVE_INFINITY;
  let east = Number.NEGATIVE_INFINITY;
  let south = Number.POSITIVE_INFINITY;
  let north = Number.NEGATIVE_INFINITY;
  for (const [lon, lat] of valid) {
    if (lon < west) west = lon;
    if (lon > east) east = lon;
    if (lat < south) south = lat;
    if (lat > north) north = lat;
  }

  const kx = Math.cos((((south + north) / 2) * Math.PI) / 180);
  const spanX = (east - west) * kx;
  const spanY = north - south;
  const span = Math.max(spanX, spanY);
  if (!(span > 0)) {
    return valid.map(() => ({ x: size / 2, y: size / 2 }));
  }

  const k = fill / span;
  const offsetX = (size - spanX * k) / 2;
  const offsetY = (size - spanY * k) / 2;
  return valid.map(([lon, lat]) => ({
    x: round1(offsetX + (lon - west) * kx * k),
    y: round1(offsetY + (north - lat) * k),
  }));
}

export interface ClockHandAngles {
  /** Sudut jarum jam (derajat searah jarum jam dari pukul 12). */
  hour: number;
  /** Sudut jarum menit (derajat searah jarum jam dari pukul 12). */
  minute: number;
}

/** `HH:MM` → sudut jarum analog. Melempar `RangeError` untuk format/rentang tidak valid. */
export function clockHandAngles(waktu: string): ClockHandAngles {
  const match = /^(\d{2}):(\d{2})$/.exec(waktu);
  const hours = match ? Number(match[1]) : Number.NaN;
  const minutes = match ? Number(match[2]) : Number.NaN;
  if (!match || hours > 23 || minutes > 59) {
    throw new RangeError(`Format jam tidak valid: "${waktu}" (harus HH:MM, 00:00–23:59).`);
  }
  return {
    hour: ((hours % 12) + minutes / 60) * 30,
    minute: minutes * 6,
  };
}

/** `Tur MDIS · 05.30–22.00` — dari bab pertama sampai ringkasan pada `TOUR_INDEX`. */
export function openerEyebrow(): string {
  const awal = TOUR_INDEX[0]!;
  return `Tur MDIS · ${formatWaktuTitik(awal.waktu)}–${formatWaktuTitik(TOUR_RINGKASAN.waktu)}`;
}
