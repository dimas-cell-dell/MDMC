import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createDb, createOpsDb, ensureOpsSchema, labelDbUrl, resolveDbUrl } from "../src/db";
import { migrateLegacyLiveTables } from "../src/db/opsMigration";

/**
 * N21-1 — memindahkan riwayat Live LAMA (insiden, linimasa, umpan balik, kamus, pemantau, OSINT, cache, tiket
 * verifikasi, dan audit mode live) dari simDb ke opsDb. Dijalankan SEKALI setelah memperbarui ke N21-1 bila basis
 * data lokal pernah dipakai Mode Live. Non-destruktif & idempoten: tidak ada baris di simDb yang diubah/dihapus,
 * menjalankannya lagi tidak menggandakan data.
 */
async function main(): Promise<void> {
  // Periksa berkas SEBELUM membuka koneksi agar skrip ini tidak membuat berkas simDb kosong.
  const simUrl = resolveDbUrl();
  if (simUrl.startsWith("file:")) {
    let simPath: string | null = null;
    try {
      simPath = fileURLToPath(simUrl);
    } catch {
      simPath = null;
    }
    if (simPath !== null && !fs.existsSync(simPath)) {
      console.log(`[db:migrate:ops] simDb ${simPath} belum ada — tidak ada riwayat Live lama untuk dipindahkan.`);
      return;
    }
  }

  const sim = createDb(simUrl);
  const ops = createOpsDb();
  try {
    await ensureOpsSchema(ops.client);
    const report = await migrateLegacyLiveTables(sim.client, ops.client);
    console.log(`[db:migrate:ops] Sumber (simDb): ${labelDbUrl(sim.url)} → tujuan (opsDb): ${labelDbUrl(ops.url)}`);
    if (report.legacyTablesFound.length === 0 && report.auditLive.legacyRows === 0) {
      console.log("[db:migrate:ops] Tidak ada tabel/baris Live lama di simDb — tidak ada yang dipindahkan.");
      return;
    }
    for (const table of report.legacyTablesFound) {
      const row = report.tables[table];
      console.log(
        `[db:migrate:ops]   ${table}: lama ${row.legacyRows} · disalin ${row.copied} · sudah ada ${row.alreadyPresent}${row.verified ? "" : " · TIDAK TERVERIFIKASI"}`
      );
    }
    console.log(
      `[db:migrate:ops]   audit (mode live) → audit_logs_ops: lama ${report.auditLive.legacyRows} · disalin ${report.auditLive.copied} · sudah ada ${report.auditLive.alreadyPresent}`
    );
    console.log(`[db:migrate:ops] Total disalin: ${report.totalCopied}. simDb tidak diubah.`);
    if (!report.ok) {
      console.error("[db:migrate:ops] Ada tabel yang tidak lolos verifikasi hitungan — periksa keluaran di atas.");
      process.exitCode = 1;
    }
  } finally {
    sim.client.close();
    ops.client.close();
  }
}

main().catch((err: unknown) => {
  console.error("[db:migrate:ops] Gagal memigrasi:", err instanceof Error ? err.message : err);
  process.exit(1);
});
