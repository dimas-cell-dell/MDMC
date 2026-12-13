/**
 * N21-3 — pembulatan lokasi (minimisasi) untuk tampilan peran yang tidak berwenang.
 *
 * Dua desimal derajat ≈ 1,1 km: cukup untuk gambaran wilayah, tidak cukup untuk menunjuk rumah/orang.
 * Catatan jujur: saat ini aplikasi TIDAK menyimpan lokasi presisi relawan (laporan lapangan hanya memuat wilayah
 * tingkat kalurahan; koordinat perangkat hanya dipakai sesaat untuk menghitung reaksi komando pada respons). Bila
 * fitur yang menyimpan/menampilkan posisi relawan ditambahkan, tampilan non-berwenang WAJIB melewati fungsi ini.
 */

export const LOCATION_COARSEN_DECIMALS = 2;

export interface GeoPoint {
  lat: number;
  lng: number;
}

/** Membulatkan satu koordinat; `null` bila bukan bilangan hingga. Tidak pernah menambah presisi. */
export function coarsenCoordinate(value: number, decimals: number = LOCATION_COARSEN_DECIMALS): number | null {
  if (!Number.isFinite(value)) return null;
  const places = Math.max(0, Math.min(6, Math.trunc(decimals)));
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/** Membulatkan sepasang koordinat; `null` bila salah satunya tidak sah. */
export function coarsenPoint(point: GeoPoint, decimals: number = LOCATION_COARSEN_DECIMALS): GeoPoint | null {
  const lat = coarsenCoordinate(point.lat, decimals);
  const lng = coarsenCoordinate(point.lng, decimals);
  if (lat === null || lng === null) return null;
  return { lat, lng };
}
