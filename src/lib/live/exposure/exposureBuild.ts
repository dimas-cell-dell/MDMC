/**
 * N25-6 - inti skrip `npm run exposure:build` (prompt N25 §3.8.1). Membaca CSV yang diletakkan pemilik di
 * `data/exposure/input/`, memvalidasi, dan menulis `data/exposure/exposure.json`. TIDAK memakai jaringan dan tidak
 * mengarang angka; tanpa berkas masukan hasilnya jujur "belum ada data" (exit 0).
 *
 * Keluaran deterministik (tanpa cap waktu; satuan terurut menurut kode) agar build ulang identik byte.
 */
import fs from "node:fs";
import path from "node:path";
import { parseExposureCsv } from "@/lib/live/exposure/exposureLoader";
import { validateExposureUnits, type RejectedExposureUnit } from "@/lib/live/exposure/exposureValidate";
import type { ExposureCoverageRow, ExposureFile, ExposureUnit } from "@/lib/live/exposure/exposureTypes";
import { REGENCY_GAZETTEER, getSubdistricts } from "@/lib/live/regencyGazetteer";

export interface ExposureBuildOptions {
  inputDir: string;
  outFile: string;
  /** Total desa/kelurahan resmi per provinsi (kode 2 digit); bawaan dari gazetteer N25-3. */
  totalDesaOf?: (kodeProvinsi: string) => number | null;
}

export interface ExposureBuildResult {
  status: "OK" | "TIDAK_ADA_BERKAS" | "SEMUA_DITOLAK";
  message: string;
  units: number;
  files: string[];
  rejected: Array<RejectedExposureUnit & { berkas?: string }>;
  parseErrors: string[];
  coverage: ExposureCoverageRow[];
}

function defaultTotalDesa(kodeProvinsi: string): number | null {
  let total = 0;
  let any = false;
  for (const regency of REGENCY_GAZETTEER.regencies) {
    if (!regency.kode.startsWith(`${kodeProvinsi}.`)) continue;
    any = true;
    total += getSubdistricts(regency.kode).desa.length;
  }
  return any && total > 0 ? total : null;
}

function provinceName(kodeProvinsi: string): string {
  const regency = REGENCY_GAZETTEER.regencies.find((item) => item.kode.startsWith(`${kodeProvinsi}.`));
  return regency?.provinsi ?? `Provinsi ${kodeProvinsi}`;
}

export function runExposureBuild(options: ExposureBuildOptions): ExposureBuildResult {
  const totalDesaOf = options.totalDesaOf ?? defaultTotalDesa;
  const empty = (status: ExposureBuildResult["status"], message: string): ExposureBuildResult => ({
    status,
    message,
    units: 0,
    files: [],
    rejected: [],
    parseErrors: [],
    coverage: [],
  });

  const files = fs.existsSync(options.inputDir)
    ? fs
        .readdirSync(options.inputDir)
        .filter((name) => name.toLowerCase().endsWith(".csv"))
        .sort()
    : [];
  if (files.length === 0) {
    return empty(
      "TIDAK_ADA_BERKAS",
      `belum ada data paparan: letakkan berkas CSV (templat di data/exposure/input/README.md) di ${options.inputDir}, lalu jalankan ulang. Lihat docs/DATA-PAPARAN.md.`
    );
  }

  const parseErrors: string[] = [];
  const all: ExposureUnit[] = [];
  const origin = new Map<ExposureUnit, string>();
  for (const name of files) {
    const parsed = parseExposureCsv(fs.readFileSync(path.join(options.inputDir, name), "utf8"));
    for (const error of parsed.errors) parseErrors.push(`${name}: ${error}`);
    for (const unit of parsed.units) {
      all.push(unit);
      origin.set(unit, name);
    }
  }

  const { valid, rejected } = validateExposureUnits(all);
  const rejectedWithFile = rejected.map((item) => {
    const unit = all.find((candidate) => candidate.kode === item.kode && candidate.nama === item.nama);
    const berkas = unit ? origin.get(unit) : undefined;
    return berkas ? { ...item, berkas } : item;
  });
  if (valid.length === 0) {
    return {
      ...empty("SEMUA_DITOLAK", `tidak ada baris valid dari ${files.length} berkas (${rejected.length} ditolak, ${parseErrors.length} galat baca)`),
      files,
      rejected: rejectedWithFile,
      parseErrors,
    };
  }

  const units = [...valid].sort((a, b) => (a.kode < b.kode ? -1 : a.kode > b.kode ? 1 : 0));
  const perProvince = new Map<string, number>();
  for (const unit of units) {
    const kodeProvinsi = unit.kode.slice(0, 2);
    perProvince.set(kodeProvinsi, (perProvince.get(kodeProvinsi) ?? 0) + 1);
  }
  const coverage: ExposureCoverageRow[] = [...perProvince.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([kodeProvinsi, unitDenganData]) => {
      const totalDesa = totalDesaOf(kodeProvinsi);
      return {
        kodeProvinsi,
        provinsi: provinceName(kodeProvinsi),
        unitDenganData,
        totalDesa,
        persen: totalDesa ? Math.round((unitDenganData / totalDesa) * 1000) / 10 : null,
      };
    });

  const file: ExposureFile = { versi: 1, sumber: files, units, coverage };
  fs.mkdirSync(path.dirname(options.outFile), { recursive: true });
  fs.writeFileSync(options.outFile, JSON.stringify(file), "utf8");
  return {
    status: "OK",
    message: `${units.length} kelurahan/desa dimuat dari ${files.length} berkas; ${rejectedWithFile.length} baris ditolak; ${parseErrors.length} galat baca`,
    units: units.length,
    files,
    rejected: rejectedWithFile,
    parseErrors,
    coverage,
  };
}
