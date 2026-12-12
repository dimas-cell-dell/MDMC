/**
 * Audit presisi/recall saringan berita bencana alam terhadap golden set berlabel (N20-1).
 *
 * Pemakaian:
 *   npm.cmd run audit:news                 -> laporan teks lengkap
 *   npm.cmd run audit:news -- --json       -> keluaran JSON (metrik + daftar FP/FN)
 *   npm.cmd run audit:news -- --strict     -> exit 1 bila ambang mutu belum terpenuhi
 *   npm.cmd run audit:news -- --max-list=10  -> batasi daftar FP/FN yang dicetak
 *
 * Skrip ini TIDAK memanggil jaringan dan tidak menyentuh database.
 */
import fs from "node:fs";
import path from "node:path";
import {
  checkAuditThresholds,
  formatAuditReport,
  parseGoldenSet,
  runGoldenAudit,
} from "../src/lib/live/newsAudit";

const GOLDEN_PATH = path.join(process.cwd(), "data", "fixtures", "news-golden.json");

function readOption(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

function main(): void {
  const args = process.argv.slice(2);
  const asJson = args.includes("--json");
  const strict = args.includes("--strict");
  const maxListRaw = readOption("max-list");
  const maxList = maxListRaw ? Number.parseInt(maxListRaw, 10) : undefined;
  if (maxListRaw && (!Number.isFinite(maxList) || (maxList ?? 0) < 0)) {
    console.error(`Opsi --max-list tidak valid: "${maxListRaw}"`);
    process.exit(2);
  }

  const raw: unknown = JSON.parse(fs.readFileSync(GOLDEN_PATH, "utf8"));
  const set = parseGoldenSet(raw);
  const result = runGoldenAudit(set);
  const checks = checkAuditThresholds(result.metrics);
  const failed = checks.filter((check) => !check.pass);

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          golden: { versi: set.versi, referenceNow: set.referenceNow, total: result.metrics.total },
          metrics: result.metrics,
          thresholds: checks,
          falsePositives: result.falsePositives.map((e) => ({
            id: e.id,
            kategori: e.rejectCategory,
            skor: e.score,
            sinyal: e.signals,
            judul: e.title,
          })),
          falseNegatives: result.falseNegatives.map((e) => ({
            id: e.id,
            bahaya: e.hazardExpected,
            tahap: e.stage,
            kode: e.rejectCode,
            skor: e.score,
            sinyal: e.signals,
            judul: e.title,
          })),
        },
        null,
        2
      )
    );
  } else {
    console.log(formatAuditReport(set, result, maxList === undefined ? {} : { maxList }));
    console.log("");
    console.log(
      failed.length === 0
        ? "AMBANG MUTU: SEMUA TERPENUHI"
        : `AMBANG MUTU: ${failed.length} BELUM TERPENUHI (${failed.map((c) => c.name).join("; ")})`
    );
  }

  if (strict && failed.length > 0) {
    process.exit(1);
  }
}

main();
