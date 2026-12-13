/**
 * `npm.cmd run calibrate:impact` - kalibrasi empiris rasio dampak dari ekspor DIBI/BNPB yang diunduh pemilik ke
 * `data/calibration/dibi-export.csv` (N25-6, Track G). TIDAK memakai jaringan dan tidak mengarang isi ekspor. Tanpa berkas:
 * status jujur BELUM TERKALIBRASI dan exit 0. Menulis `data/calibration/impact-ratios.json` dan memperbarui bagian
 * HASIL-OTOMATIS pada `docs/KALIBRASI-DAMPAK.md`. Metode: docs/KALIBRASI-DAMPAK.md.
 */
import path from "node:path";
import { runCalibration } from "../src/lib/live/exposure/calibrationRun";

const root = process.cwd();
const result = runCalibration({
  csvPath: path.join(root, "data", "calibration", "dibi-export.csv"),
  outJson: path.join(root, "data", "calibration", "impact-ratios.json"),
  docPath: path.join(root, "docs", "KALIBRASI-DAMPAK.md"),
});

console.log(`[calibrate:impact] ${result.status}: ${result.message}`);
for (const error of result.errors.slice(0, 20)) console.log(`[calibrate:impact] galat baca - ${error}`);
if (result.calibration) {
  for (const hazard of Object.keys(result.calibration.kategori).sort()) {
    const category = result.calibration.kategori[hazard];
    console.log(
      `  ${hazard}: n=${category.n} ${category.aktif ? `aktif${category.dariKategori ? ` (induk ${category.dariKategori})` : ""}` : `NONAKTIF - ${category.peringatan ?? ""}`}`
    );
  }
} else {
  console.log("[calibrate:impact] turunan tetap memakai konstanta ASUMSI berlabel 'BELUM TERKALIBRASI'.");
}
process.exit(0);