/**
 * N25-6 - inti skrip `npm run calibrate:impact` (prompt N25 §3.8.3). Membaca ekspor DIBI yang diletakkan pemilik
 * (`data/calibration/dibi-export.csv`); TIDAK memakai jaringan. Tanpa berkas => status jujur BELUM_TERKALIBRASI (exit 0).
 * Keluaran deterministik (tanpa cap waktu).
 */
import fs from "node:fs";
import path from "node:path";
import { RATIO_KEYS, buildCalibration, parseDibiCsv, type CalibrationFile } from "@/lib/live/exposure/calibration";

export const DOC_MARKER_BEGIN = "<!-- HASIL-OTOMATIS:MULAI -->";
export const DOC_MARKER_END = "<!-- HASIL-OTOMATIS:SELESAI -->";

export interface CalibrationRunOptions {
  csvPath: string;
  outJson: string;
  /** Dokumen yang bagian antara penanda HASIL-OTOMATIS-nya diganti (opsional). */
  docPath?: string;
}

export interface CalibrationRunResult {
  status: "TERKALIBRASI" | "BELUM_TERKALIBRASI";
  message: string;
  calibration: CalibrationFile | null;
  errors: string[];
  diabaikan: number;
}

function fmt(value: number | null): string {
  return value === null ? "-" : String(Math.round(value * 10000) / 10000).replace(".", ",");
}

export function renderCalibrationMarkdown(calibration: CalibrationFile, diabaikan: number): string {
  const lines: string[] = [];
  const periode = calibration.periode ? `${calibration.periode.dari} s/d ${calibration.periode.sampai}` : "tidak diketahui";
  lines.push(`Status: **TERKALIBRASI** dari ${calibration.nTotal} kejadian (periode ${periode}; ${diabaikan} baris jenis di luar cakupan diabaikan).`);
  lines.push("");
  lines.push("| Bahaya | n | Status | Rasio | n rasio | P10 | P25 | P50 | P75 | P90 | Rentang dipakai | Back-test (cakupan P10-P90; galat median) |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const hazard of Object.keys(calibration.kategori).sort()) {
    const category = calibration.kategori[hazard];
    const status = category.aktif ? (category.dariKategori ? `aktif (induk: ${category.dariKategori})` : "aktif") : `NONAKTIF - ${category.peringatan ?? ""}`;
    for (const key of RATIO_KEYS) {
      const stats = category.rasio[key];
      if (stats.n === 0) continue;
      const bt = category.backtest[key];
      const backtest = bt
        ? `${bt.status}; ${bt.coverage === null ? "-" : `${Math.round(bt.coverage * 100)}%`}; ${fmt(bt.medianRelError)} (latih ${bt.nTrain}, uji ${bt.nTest})`
        : "-";
      const rentang = stats.rentang ? `${fmt(stats.rentang[0])}-${fmt(stats.rentang[1])}` : "tidak dipakai";
      lines.push(
        `| ${hazard} | ${category.n} | ${status} | ${key} | ${stats.n} | ${fmt(stats.p10)} | ${fmt(stats.p25)} | ${fmt(stats.p50)} | ${fmt(stats.p75)} | ${fmt(stats.p90)} | ${rentang} | ${backtest} |`
      );
    }
  }
  return lines.join("\n");
}

function replaceBetweenMarkers(doc: string, body: string): string | null {
  const begin = doc.indexOf(DOC_MARKER_BEGIN);
  const end = doc.indexOf(DOC_MARKER_END);
  if (begin < 0 || end < 0 || end < begin) return null;
  return `${doc.slice(0, begin + DOC_MARKER_BEGIN.length)}\n${body}\n${doc.slice(end)}`;
}

export function runCalibration(options: CalibrationRunOptions): CalibrationRunResult {
  const writeDoc = (body: string): void => {
    if (!options.docPath || !fs.existsSync(options.docPath)) return;
    const updated = replaceBetweenMarkers(fs.readFileSync(options.docPath, "utf8"), body);
    if (updated !== null) fs.writeFileSync(options.docPath, updated, "utf8");
  };

  if (!fs.existsSync(options.csvPath)) {
    writeDoc(
      "Status: **BELUM TERKALIBRASI** - belum ada data. Letakkan ekspor DIBI/BNPB di `data/calibration/dibi-export.csv` lalu jalankan `npm run calibrate:impact`. Sampai itu, turunan memakai konstanta ASUMSI berlabel dan spanduk BELUM TERKALIBRASI."
    );
    return {
      status: "BELUM_TERKALIBRASI",
      message: `belum ada data: ${options.csvPath} tidak ditemukan. Lihat docs/KALIBRASI-DAMPAK.md.`,
      calibration: null,
      errors: [],
      diabaikan: 0,
    };
  }

  const parsed = parseDibiCsv(fs.readFileSync(options.csvPath, "utf8"));
  if (parsed.rows.length === 0) {
    return {
      status: "BELUM_TERKALIBRASI",
      message: `tidak ada baris yang dapat dipakai dari ${options.csvPath} (${parsed.errors.length} galat, ${parsed.diabaikan} diabaikan)`,
      calibration: null,
      errors: parsed.errors,
      diabaikan: parsed.diabaikan,
    };
  }
  const calibration = buildCalibration(parsed.rows);
  fs.mkdirSync(path.dirname(options.outJson), { recursive: true });
  fs.writeFileSync(options.outJson, JSON.stringify(calibration, null, 1), "utf8");
  writeDoc(renderCalibrationMarkdown(calibration, parsed.diabaikan));
  return {
    status: "TERKALIBRASI",
    message: `${parsed.rows.length} kejadian; ${Object.keys(calibration.kategori).length} kategori bahaya; ${parsed.errors.length} galat baca`,
    calibration,
    errors: parsed.errors,
    diabaikan: parsed.diabaikan,
  };
}
