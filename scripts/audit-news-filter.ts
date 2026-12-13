/**
 * Audit presisi/recall saringan berita bencana alam terhadap golden set berlabel (N20-1).
 *
 * Pemakaian:
 *   npm.cmd run audit:news                 -> laporan teks lengkap
 *   npm.cmd run audit:news -- --json       -> keluaran JSON (metrik + daftar FP/FN)
 *   npm.cmd run audit:news -- --strict     -> exit 1 bila ambang mutu belum terpenuhi
 *   npm.cmd run audit:news -- --max-list=10  -> batasi daftar FP/FN yang dicetak
 *   npm.cmd run audit:news -- --export-feedback              -> kandidat golden set dari umpan balik (JSON)
 *   npm.cmd run audit:news -- --export-feedback --out=data/backup/kandidat-golden.json
 *
 * Mode audit biasa TIDAK memanggil jaringan dan tidak menyentuh database. Hanya `--export-feedback` yang
 * MEMBACA tabel `news_feedback` (basis data lokal dari `MDIS_DB_URL`, tanpa menulis apa pun selain memastikan
 * skema) lalu menyusun KANDIDAT butir golden set: bukan butir resmi — penulis ulang wajib menulis ulang judul
 * dan cuplikan dengan kata sendiri sebelum menambahkannya ke `data/fixtures/news-golden.json`. Berkas ekspor
 * jangan di-commit (master I-19); `data/backup/` sudah diabaikan git.
 */
import fs from "node:fs";
import path from "node:path";
import {
  checkAuditThresholds,
  formatAuditReport,
  parseGoldenSet,
  runGoldenAudit,
} from "../src/lib/live/newsAudit";
import { createOpsDb, ensureOpsSchema, labelDbUrl } from "../src/db";
import { buildFeedbackExport } from "../src/lib/live/newsFeedback";
import { listNewsFeedback } from "../src/lib/live/newsFeedbackStore";

const GOLDEN_PATH = path.join(process.cwd(), "data", "fixtures", "news-golden.json");

function readOption(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

/**
 * Ekspor kandidat golden set dari umpan balik manusia (N20-3). JSON murni ke stdout (atau berkas `--out`);
 * ringkasan ke stderr agar keluaran tetap dapat dialirkan ke berkas.
 */
async function exportFeedback(): Promise<void> {
  const outOption = readOption("out");
  // Umpan balik berita Live hidup di opsDb (N21-1).
  const { client, db, url } = createOpsDb();
  try {
    await ensureOpsSchema(client);
    const entries = await listNewsFeedback(db);
    const pkg = buildFeedbackExport(entries, new Date().toISOString());
    const json = JSON.stringify(pkg, null, 2);
    if (outOption !== undefined && outOption.trim().length > 0) {
      const outPath = path.resolve(process.cwd(), outOption.trim());
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, `${json}\n`, "utf8");
      console.error(`[audit:news] Kandidat golden set ditulis ke ${outPath}`);
    } else {
      console.log(json);
    }
    console.error(
      `[audit:news] ${pkg.jumlahKandidat} kandidat (${pkg.kandidatLolos} LOLOS, ${pkg.kandidatTolak} TOLAK) dari ${pkg.jumlahUmpanBalik} umpan balik pada ${labelDbUrl(url)}.`
    );
    console.error(`[audit:news] ${pkg.catatan}`);
  } finally {
    client.close();
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("--export-feedback")) {
    await exportFeedback();
    return;
  }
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

main().catch((err: unknown) => {
  console.error("[audit:news] Gagal:", err);
  process.exit(1);
});
