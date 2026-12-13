import path from "node:path";
import { createOpsDb, ensureOpsSchema, labelDbUrl } from "../src/db";
import { writeOpsBackupFile } from "../src/db/opsBackup";

/**
 * N21-1 — cadangan opsDb ke berkas JSON bertanda waktu UTC (`data/backup/ops-backup-YYYYMMDD-HHMMSS.json`,
 * git-ignored). Berkas tidak memuat URL basis data, token, maupun kolom rahasia (lihat `DEFAULT_OPS_BACKUP_POLICY`).
 *
 * Pakai: `npm.cmd run db:backup` atau `npm.cmd run db:backup -- --out=<direktori>`.
 */
function readOption(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

async function main(): Promise<void> {
  const outOption = readOption("out");
  const dir =
    outOption !== undefined && outOption.trim().length > 0
      ? path.resolve(process.cwd(), outOption.trim())
      : path.resolve(process.cwd(), "data", "backup");

  const { client, url } = createOpsDb();
  try {
    await ensureOpsSchema(client);
    const written = await writeOpsBackupFile(client, dir, new Date().toISOString());
    console.log(`[db:backup] Cadangan opsDb (${labelDbUrl(url)}) ditulis ke ${written.filePath}`);
    for (const [table, rows] of Object.entries(written.tables)) {
      console.log(`[db:backup]   ${table}: ${rows} baris`);
    }
    console.log(`[db:backup] Total ${written.totalRows} baris.`);
  } finally {
    client.close();
  }
}

main().catch((err: unknown) => {
  console.error("[db:backup] Gagal membuat cadangan:", err instanceof Error ? err.message : err);
  process.exit(1);
});
