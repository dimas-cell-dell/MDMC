/**
 * Audit dampak N25-11: menjalankan golden set ekstraksi angka dampak + fusi lalu mengekspor `docs/AUDIT-DAMPAK.md`.
 *
 * Pemakaian:
 *   npm.cmd run audit:impact                 -> cetak ringkasan dan tulis docs/AUDIT-DAMPAK.md
 *   npm.cmd run audit:impact -- --no-write   -> hanya cetak (tidak menulis berkas)
 *   npm.cmd run audit:impact -- --strict     -> exit 1 bila ada kesalahan satuan atau ambang mutu tak terpenuhi
 *
 * Tidak memanggil jaringan dan tidak menyentuh database.
 */
import fs from "node:fs";
import path from "node:path";
import { formatImpactAuditMarkdown, runImpactAudit, type ImpactGoldenFile } from "../src/lib/live/impact/impactAudit";

const GOLDEN_PATH = path.join(process.cwd(), "data", "fixtures", "impact-golden.json");
const REPORT_PATH = path.join(process.cwd(), "docs", "AUDIT-DAMPAK.md");

function main(): void {
  const args = process.argv.slice(2);
  const golden = JSON.parse(fs.readFileSync(GOLDEN_PATH, "utf8").replace(/^\uFEFF/, "")) as ImpactGoldenFile;
  const result = runImpactAudit(golden);
  const pct = (value: number): string => `${(value * 100).toFixed(1)}%`;

  console.log(`[audit:impact] kalimat golden: ${result.cases}`);
  console.log(`[audit:impact] presisi ${pct(result.overall.precision)} | recall ${pct(result.overall.recall)} (TP ${result.overall.tp}, FP ${result.overall.fp}, FN ${result.overall.fn})`);
  for (const row of result.perField) {
    console.log(`  - ${row.field.padEnd(18)} presisi ${pct(row.precision).padStart(7)} | recall ${pct(row.recall).padStart(7)} | TP ${row.tp} FP ${row.fp} FN ${row.fn}`);
  }
  console.log(`[audit:impact] kesalahan satuan: ${result.unitErrors.length}`);
  console.log(`[audit:impact] distribusi basis: ${JSON.stringify(result.basis)}; TURUNAN/MODEL tanpa label: ${result.unlabelledDerived}`);
  console.log(`[audit:impact] ${result.calibrationNote}`);

  if (!args.includes("--no-write")) {
    fs.writeFileSync(REPORT_PATH, `${formatImpactAuditMarkdown(result)}\n`, "utf8");
    console.log(`[audit:impact] laporan ditulis ke ${path.relative(process.cwd(), REPORT_PATH)}`);
  }

  const failures: string[] = [];
  if (result.unitErrors.length > 0) failures.push(`${result.unitErrors.length} kesalahan satuan`);
  if (result.overall.precision < 0.95) failures.push(`presisi ${pct(result.overall.precision)} < 95%`);
  if (result.overall.recall < 0.8) failures.push(`recall ${pct(result.overall.recall)} < 80%`);
  if (result.unlabelledDerived > 0) failures.push(`${result.unlabelledDerived} angka turunan tanpa label`);
  if (failures.length > 0) {
    console.error(`[audit:impact] GAGAL - ${failures.join("; ")}`);
    if (args.includes("--strict")) process.exit(1);
  } else {
    console.log("[audit:impact] LULUS - 0 kesalahan satuan, ambang presisi/recall terpenuhi.");
  }
}

main();