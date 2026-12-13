import { createDb, createOpsDb, ensureOpsSchema, ensureSchema, labelDbUrl } from "../src/db";
import { runRetention } from "../src/lib/privacy/retention";
import { resolveRetentionPolicy } from "../src/lib/privacy/retentionPolicy";

/**
 * N21-3 — menjalankan retensi data pribadi (UU PDP) dari terminal / penjadwal (mis. Task Scheduler harian).
 *
 * Pakai:
 *   npm.cmd run retention:run -- --dry-run   (hanya menghitung; tidak mengubah apa pun, tidak menulis audit)
 *   npm.cmd run retention:run                (anonimkan/hapus data lewat masa simpan; menulis audit privacy.retention_run)
 *   npm.cmd run retention:run -- --json      (keluaran mesin)
 *
 * Masa simpan diatur lewat MDIS_RETENTION_ASSIGNMENT_DAYS, MDIS_RETENTION_FIELD_REPORT_DAYS,
 * MDIS_RETENTION_INACTIVE_USER_DAYS, MDIS_RETENTION_CONSENT_WITHDRAWN_DAYS (nilai tidak sah ⇒ bawaan + peringatan).
 * Kode keluar: 0 = selesai · 2 = galat. Membuka simDb (hanya membaca hitungan laporan Live) dan opsDb dari lingkungan.
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const asJson = args.includes("--json");
  const { policy, warnings } = resolveRetentionPolicy();

  const sim = createDb();
  const ops = createOpsDb();
  try {
    await ensureSchema(sim.client);
    await ensureOpsSchema(ops.client);
    const report = await runRetention({ sim: sim.db, ops: ops.db }, { now: new Date(), policy, dryRun });

    if (asJson) {
      console.log(JSON.stringify({ policy, warnings, report }, null, 2));
      return;
    }
    console.log(`[retention:run] simDb: ${labelDbUrl(sim.url)} · opsDb: ${labelDbUrl(ops.url)}`);
    for (const warning of warnings) console.warn(`[retention:run] PERINGATAN: ${warning}`);
    console.log(
      `[retention:run] ${dryRun ? "DRY-RUN (tidak ada perubahan)" : "SELESAI"} · masa simpan: penugasan ${policy.assignmentDays} hari, akun tidak aktif ${policy.inactiveUserDays} hari, persetujuan ditarik ${policy.consentWithdrawnDays} hari`
    );
    console.log(`[retention:run] penugasan dianonimkan: ${report.assignmentsAnonymized} (baris linimasa dibersihkan: ${report.timelineRowsScrubbed})`);
    console.log(`[retention:run] akun dianonimkan: ${report.usersAnonymized} (dilewati karena admin terakhir: ${report.usersSkippedLastAdmin})`);
    console.log(
      `[retention:run] persetujuan dihapus: ${report.consentRecordsDeleted} · alamat kanal yatim dihapus: ${report.notificationEndpointsDeleted} · sesi dihapus: ${report.sessionsDeleted} · ember login dihapus: ${report.loginAttemptsDeleted}`
    );
    console.log(`[retention:run] laporan lapangan Live: ${report.liveFieldReportsTotal} — ${report.liveFieldReportsNote}`);
  } finally {
    sim.client.close();
    ops.client.close();
  }
}

main().catch((err: unknown) => {
  console.error("[retention:run] Gagal:", err instanceof Error ? err.message : err);
  process.exit(2);
});
