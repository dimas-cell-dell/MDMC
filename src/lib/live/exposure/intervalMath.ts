/**
 * N25-6 - aritmetika interval untuk perhitungan paparan (prompt N25 §3.8). Modul daun murni: tanpa fs, tanpa jam.
 *
 * Aturan: setiap hasil membawa batas bawah dan atas (propagasi min/max); angka tunggal ("32 RT") adalah interval
 * lebar nol. Pembulatan anti-presisi-semu memastikan hasil tidak tampak lebih teliti daripada ketidakpastiannya.
 */

export interface Interval {
  min: number;
  max: number;
}

export function iSum(...items: Interval[]): Interval {
  return items.reduce((acc, item) => ({ min: acc.min + item.min, max: acc.max + item.max }), { min: 0, max: 0 });
}

export function iMul(a: Interval, b: Interval): Interval {
  const products = [a.min * b.min, a.min * b.max, a.max * b.min, a.max * b.max];
  return { min: Math.min(...products), max: Math.max(...products) };
}

/** `null` bila pembagi dapat bernilai <= 0 (tidak ada hasil yang bermakna; bukan Infinity/NaN). */
export function iDiv(a: Interval, b: Interval): Interval | null {
  if (!(b.min > 0)) return null;
  const quotients = [a.min / b.min, a.min / b.max, a.max / b.min, a.max / b.max];
  return { min: Math.min(...quotients), max: Math.max(...quotients) };
}

/** Kuantil interpolasi linier (tipe 7) dari larik TERURUT naik. Larik kosong => NaN. */
export function quantile(sortedAscending: readonly number[], p: number): number {
  const n = sortedAscending.length;
  if (n === 0) return Number.NaN;
  if (n === 1) return sortedAscending[0];
  const position = Math.min(1, Math.max(0, p)) * (n - 1);
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const fraction = position - lower;
  return sortedAscending[lower] + (sortedAscending[upper] - sortedAscending[lower]) * fraction;
}

/**
 * Pembulatan anti-presisi-semu: langkah = setengah orde besar LEBAR rentang (minimal 1). Batas bawah dibulatkan ke
 * bawah dan batas atas ke atas, sehingga hasil selalu melingkupi rentang asli dan berupa bilangan bulat.
 * Nilai tunggal (lebar nol) tidak diubah.
 */
export function roundAntiFalsePrecision(interval: Interval): Interval {
  const width = interval.max - interval.min;
  if (!(width > 0)) return { min: Math.max(0, interval.min), max: Math.max(0, interval.max) };
  const magnitude = 10 ** Math.floor(Math.log10(width));
  const step = Math.max(1, magnitude / 2);
  return {
    min: Math.max(0, Math.floor(interval.min / step) * step),
    max: Math.max(0, Math.ceil(interval.max / step) * step),
  };
}
