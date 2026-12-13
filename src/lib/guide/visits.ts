/**
 * N23-4 - pencatat kunjungan halaman untuk deteksi Misi Terpandu. Hanya jalur (tanpa query/hash) di localStorage
 * perangkat ini; kecil dan sinkron agar tetap tercatat walau pengguna cepat berpindah halaman.
 */
import { GUIDE_MANUAL_KEY, GUIDE_VISITS_KEY, normalizeVisitPath } from "./missions";

const MAX_STORED = 80;

export function readStoredList(key: string): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string").slice(0, MAX_STORED) : [];
  } catch {
    return [];
  }
}

export function writeStoredList(key: string, values: readonly string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(values.slice(0, MAX_STORED)));
  } catch {
    /* penyimpanan penuh/diblokir: kemajuan hanya untuk sesi ini */
  }
}

export function recordVisit(pathname: string): void {
  const path = normalizeVisitPath(pathname);
  const visited = readStoredList(GUIDE_VISITS_KEY);
  if (!visited.includes(path)) writeStoredList(GUIDE_VISITS_KEY, [...visited, path]);
}

export { GUIDE_MANUAL_KEY, GUIDE_VISITS_KEY };