import { createOpsDb, ensureOpsSchema, labelDbUrl } from "../src/db";
import { verifyAuditChain } from "../src/lib/audit/auditChainStore";

/**
 * N21-3 — memverifikasi rantai hash log audit operasional (`audit_logs_ops`) dari terminal.
 *
 * Pakai:
 *   npm.cmd run audit:verify
 *   npm.cmd run audit:verify -- --expect-head=<sha256>   (jangkar headHash yang dicatat sebelumnya di luar basis data)
 *   npm.cmd run audit:verify -- --json                   (keluaran mesin)
 *
 * Kode keluar: 0 = rantai utuh · 1 = rantai RUSAK (baris pertama yang rusak dilaporkan) · 2 = galat/argumen salah.
 * Hanya MEMBACA; tidak menulis apa pun ke basis data. Hanya `opsDb` yang dibuka (URL/token dari variabel lingkungan).
 */
function readOption(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const expectHead = readOption("expect-head")?.trim().toLowerCase();
  if (expectHead !== undefined && !/^[0-9a-f]{64}$/.test(expectHead)) {
    console.error("[audit:verify] --expect-head harus berupa hash SHA-256 heksa (64 karakter).");
    process.exit(2);
  }

  const { client, url } = createOpsDb();
  try {
    await ensureOpsSchema(client);
    const report = await verifyAuditChain(client, expectHead ? { expectedHeadHash: expectHead } : {});

    if (args.includes("--json")) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`[audit:verify] opsDb: ${labelDbUrl(url)}`);
      console.log(
        `[audit:verify] Baris: ${report.totalRows} (berantai ${report.chainedRows}, lama tanpa hash ${report.legacyUnchainedRows}) · id terakhir: ${report.lastId ?? "-"}`
      );
      console.log(`[audit:verify] headHash: ${report.headHash ?? "(belum ada baris berantai)"}`);
      if (report.intact) {
        console.log("[audit:verify] LULUS — rantai utuh.");
        console.log("[audit:verify] Catat headHash di luar basis data lalu berikan sebagai --expect-head pada pemeriksaan berikutnya.");
      } else if (report.firstBroken) {
        console.error(
          `[audit:verify] GAGAL — baris pertama yang rusak: id=${report.firstBroken.id}, alasan=${report.firstBroken.reason}. ${report.firstBroken.message}`
        );
      }
    }
    process.exitCode = report.intact ? 0 : 1;
  } finally {
    client.close();
  }
}

main().catch((err: unknown) => {
  console.error("[audit:verify] Gagal memeriksa:", err instanceof Error ? err.message : err);
  process.exit(2);
});
