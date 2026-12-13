import path from "node:path";
import { createOpsDb, ensureOpsSchema, labelDbUrl } from "../src/db";
import { findLatestBackupFile, readOpsBackupFile, restoreOpsBackup } from "../src/db/opsBackup";
import { appendChainedAuditRow, verifyAuditChain } from "../src/lib/audit/auditChainStore";

/**
 * N21-1 — memulihkan opsDb dari berkas cadangan `db:backup`.
 *
 * Pakai:
 *   npm.cmd run db:restore -- --latest            (berkas terbaru di data/backup)
 *   npm.cmd run db:restore -- --file=<berkas.json>
 *   tambahkan --replace untuk MENIMPA seluruh isi tabel ops yang ada (bawaan: menolak bila basis data tidak kosong).
 * Pemulihan atomik: gagal ⇒ tidak ada perubahan.
 */
function readOption(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const fileOption = readOption("file");
  let filePath: string | null = null;
  if (fileOption !== undefined && fileOption.trim().length > 0) {
    filePath = path.resolve(process.cwd(), fileOption.trim());
  } else if (args.includes("--latest")) {
    filePath = findLatestBackupFile(path.resolve(process.cwd(), "data", "backup"));
    if (filePath === null) {
      console.error("[db:restore] Tidak ada berkas cadangan di data/backup. Jalankan `npm.cmd run db:backup` lebih dulu.");
      process.exit(2);
    }
  }
  if (filePath === null) {
    console.error("[db:restore] Tentukan berkas: --file=<berkas.json> atau --latest (tambahkan --replace untuk menimpa).");
    process.exit(2);
  }

  const backup = readOpsBackupFile(filePath);
  const { client, url } = createOpsDb();
  try {
    await ensureOpsSchema(client);
    const summary = await restoreOpsBackup(client, backup, { replace: args.includes("--replace") });
    console.log(`[db:restore] ${filePath} (dibuat ${backup.createdAt}) dipulihkan ke ${labelDbUrl(url)}`);
    for (const [table, rows] of Object.entries(summary.tables)) {
      console.log(`[db:restore]   ${table}: ${rows} baris`);
    }
    console.log(`[db:restore] Total ${summary.totalRows} baris.`);

    // N21-3: periksa rantai audit hasil pemulihan (berkas cadangan yang diubah tangan akan terdeteksi di sini).
    const chain = await verifyAuditChain(client);
    if (chain.intact) {
      console.log(`[db:restore] Rantai audit utuh (${chain.chainedRows} baris berantai, headHash ${chain.headHash ?? "-"}).`);
    } else {
      console.error(
        `[db:restore] PERINGATAN: rantai audit hasil pemulihan RUSAK — baris id=${chain.firstBroken?.id ?? "?"}, alasan=${chain.firstBroken?.reason ?? "?"}. Berkas cadangan mungkin diubah.`
      );
      process.exitCode = 3;
    }
    await appendChainedAuditRow(client, {
      at: new Date().toISOString(),
      actorRole: "sistem_cli",
      action: "ops.backup_restored",
      entityType: "backup",
      entityId: path.basename(filePath),
      detail: { totalRows: summary.totalRows, replace: args.includes("--replace"), chainIntactAfterRestore: chain.intact },
    });
  } finally {
    client.close();
  }
}

main().catch((err: unknown) => {
  console.error("[db:restore] Gagal memulihkan:", err instanceof Error ? err.message : err);
  process.exit(1);
});
