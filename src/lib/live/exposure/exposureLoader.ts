/**
 * N25-6 - pemuat data paparan wilayah. MODUL SISI-SERVER (memakai `fs`): jangan diimpor dari komponen klien.
 *
 * `parseExposureCsv` (murni) membaca templat CSV pemilik; `loadExposureIndex*` membaca `data/exposure/exposure.json`
 * hasil `npm run exposure:build`. Berkas tidak ada atau rusak => `null` (kemampuan menurun, tidak melempar):
 * turunan jatuh ke konstanta ASUMSI berlabel BELUM TERKALIBRASI.
 */
import fs from "node:fs";
import path from "node:path";
import { normalizeHeader, parseCsvNumber, parseCsvText } from "@/lib/live/exposure/csv";
import { buildExposureIndex } from "@/lib/live/exposure/exposureEstimate";
import type { ExposureFile, ExposureIndex, ExposureUnit } from "@/lib/live/exposure/exposureTypes";

const REQUIRED_COLUMNS = ["kode", "nama", "penduduk", "kk"] as const;

export interface ParsedExposureCsv {
  units: ExposureUnit[];
  errors: string[];
}

export function parseExposureCsv(text: string): ParsedExposureCsv {
  const rows = parseCsvText(text);
  const units: ExposureUnit[] = [];
  const errors: string[] = [];
  if (rows.length === 0) return { units, errors: ["berkas kosong"] };
  const header = rows[0].map(normalizeHeader);
  const missing = REQUIRED_COLUMNS.filter((column) => !header.includes(column));
  if (missing.length > 0) return { units, errors: [`kolom wajib hilang: ${missing.join(", ")}`] };
  const at = (cells: string[], column: string): string | undefined => {
    const position = header.indexOf(column);
    return position < 0 ? undefined : cells[position];
  };

  for (let r = 1; r < rows.length; r += 1) {
    const cells = rows[r];
    const line = r + 1;
    const penduduk = parseCsvNumber(at(cells, "penduduk"));
    const kk = parseCsvNumber(at(cells, "kk"));
    const rt = parseCsvNumber(at(cells, "rt"));
    const rw = parseCsvNumber(at(cells, "rw"));
    const luas = parseCsvNumber(at(cells, "luas_km2"));
    const rumah = parseCsvNumber(at(cells, "rumah"));
    const invalid = [
      ["penduduk", penduduk],
      ["kk", kk],
      ["rt", rt],
      ["rw", rw],
      ["luas_km2", luas],
      ["rumah", rumah],
    ].filter(([, value]) => value === undefined);
    if (invalid.length > 0 || penduduk === null || kk === null || penduduk === undefined || kk === undefined) {
      errors.push(`baris ${line}: angka tidak valid/kosong pada kolom ${invalid.map(([name]) => name).join(", ") || "penduduk/kk"}`);
      continue;
    }
    units.push({
      kode: (at(cells, "kode") ?? "").trim(),
      nama: (at(cells, "nama") ?? "").trim(),
      penduduk,
      kk,
      rt: rt ?? null,
      rw: rw ?? null,
      luasKm2: luas ?? null,
      rumah: rumah ?? null,
    });
  }
  return { units, errors };
}

export const DEFAULT_EXPOSURE_FILE = path.join(process.cwd(), "data", "exposure", "exposure.json");

export function loadExposureIndexFrom(file: string): ExposureIndex | null {
  try {
    if (!fs.existsSync(file)) return null;
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<ExposureFile>;
    if (!parsed || !Array.isArray(parsed.units) || parsed.units.length === 0) return null;
    return buildExposureIndex(parsed.units);
  } catch {
    return null;
  }
}

let cached: { file: string; index: ExposureIndex | null } | null = null;

/** Indeks paparan bawaan aplikasi (dimuat sekali per proses; `resetExposureCache` untuk tes). */
export function loadExposureIndex(file: string = DEFAULT_EXPOSURE_FILE): ExposureIndex | null {
  if (!cached || cached.file !== file) cached = { file, index: loadExposureIndexFrom(file) };
  return cached.index;
}

export function resetExposureCache(): void {
  cached = null;
}
