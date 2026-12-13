import { createDb, createOpsDb, ensureOpsSchema, ensureSchema, labelDbUrl } from "../src/db";
import { orgUnits } from "../src/db/schema";
import { resolveStaleHours } from "../src/lib/resources/config";
import { resolveNotifyConfig } from "../src/lib/notify/config";
import { runNotificationCycle } from "../src/lib/notify/triggers";

/**
 * N21-4 — satu siklus notifikasi dari terminal / penjadwal (mis. Task Scheduler tiap 5 menit): memindai eskalasi
 * merah (Awas ≥ 30 menit tanpa konfirmasi lapangan/pengerahan) lalu mengirim kotak keluar.
 *
 * Pakai:
 *   npm.cmd run notify:run            (mode mengikuti MDIS_NOTIFY_MODE; bawaan DRY_RUN = tidak ada pesan terkirim)
 *   npm.cmd run notify:run -- --json  (keluaran mesin)
 *
 * Kode keluar: 0 = selesai · 2 = galat. Idempoten: menjalankan berulang tidak menggandakan pesan.
 */
async function main(): Promise<void> {
  const asJson = process.argv.slice(2).includes("--json");
  const config = resolveNotifyConfig();
  const ops = createOpsDb();
  const sim = createDb();
  try {
    await ensureOpsSchema(ops.client);
    await ensureSchema(sim.client);
    const units = await sim.db.select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits);
    const unitNames = new Map(units.map((unit) => [unit.id, unit.name] as const));
    const { staleHours, warnings: staleWarnings } = resolveStaleHours();
    for (const warning of staleWarnings) console.warn(`[notify:run] PERINGATAN: ${warning}`);
    const result = await runNotificationCycle(ops.db, { now: new Date(), config, resourceReminders: { staleHours, unitNames }, aarReminders: true });
    if (asJson) {
      console.log(JSON.stringify({ mode: config.mode, warnings: config.warnings, ...result }, null, 2));
      return;
    }
    console.log(`[notify:run] opsDb: ${labelDbUrl(ops.url)} · mode: ${config.mode}`);
    for (const warning of config.warnings) console.warn(`[notify:run] PERINGATAN: ${warning}`);
    console.log(
      `[notify:run] eskalasi merah: ${result.escalation.incidents} insiden · pesan baru ${result.escalation.enqueued} (ditahan belum setuju ${result.escalation.held}, tertahan PCM/PRM ${result.escalation.blockedPcmPrm})`
    );
    console.log(
      `[notify:run] pengingat sumber daya: ${result.reminders?.units ?? 0} unit basi/hampir basi · pesan baru ${result.reminders?.enqueued ?? 0} | tindak lanjut AAR lewat tenggat: ${result.aarReminders?.actions ?? 0} | pesan baru ${result.aarReminders?.enqueued ?? 0}`
    );
    console.log(
      `[notify:run] pengiriman: terkirim ${result.dispatch.sent} · gagal ${result.dispatch.failed} · coba ulang ${result.dispatch.retrying} · menunggu ${result.dispatch.pending}${
        config.mode === "DRY_RUN" ? " (DRY_RUN: tidak ada yang dikirim)" : ""
      }`
    );
  } finally {
    ops.client.close();
    sim.client.close();
  }
}

main().catch((err: unknown) => {
  console.error("[notify:run] Gagal:", err instanceof Error ? err.message : err);
  process.exit(2);
});
