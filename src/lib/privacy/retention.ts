/**
 * N21-3 — penjalan retensi data pribadi (`npm run retention:run [--dry-run]`).
 *
 * Mengubah hanya data pribadi yang melewati masa simpan (lihat `retentionPolicy.ts`); baris audit tidak pernah
 * disentuh. Waktu disuntikkan (`now`) agar deterministik. Proses nyata menulis satu audit `privacy.retention_run`
 * berisi HITUNGAN saja. Laporan lapangan Live belum memiliki cap waktu nyata sehingga hanya dilaporkan jumlahnya.
 */
import type { MdisDb } from "@/db";
import { appendOpsAudit, clientOfDb } from "@/lib/audit/opsAudit";
import { anonymizeAssignmentById, anonymizeUserById, countOtherActiveAdmins, ANONYMOUS_USER_DISPLAY_NAME } from "./anonymize";
import type { RetentionPolicy } from "./retentionPolicy";

const DAY_MS = 86_400_000;

export interface RetentionDbs {
  sim: MdisDb;
  ops: MdisDb;
}

export interface RetentionOptions {
  now: Date;
  policy: RetentionPolicy;
  dryRun: boolean;
}

export interface RetentionReport {
  dryRun: boolean;
  at: string;
  assignmentsAnonymized: number;
  timelineRowsScrubbed: number;
  usersAnonymized: number;
  usersSkippedLastAdmin: number;
  consentRecordsDeleted: number;
  /** N21-4: alamat kanal notifikasi yang tidak lagi punya persetujuan aktif (yatim) dihapus. */
  notificationEndpointsDeleted: number;
  sessionsDeleted: number;
  loginAttemptsDeleted: number;
  liveFieldReportsTotal: number;
  /** N23-3: laporan warga Live yang melewati masa simpan dianonimkan (kontak, foto, uraian, sidik perangkat dibersihkan). */
  citizenReportsAnonymized: number;
  liveFieldReportsNote: string;
}

export const LIVE_FIELD_REPORT_RETENTION_NOTE =
  "Laporan lapangan Live belum memiliki cap waktu nyata (hanya jam dunia simulasi), sehingga tidak dapat dihapus otomatis menurut usia; gunakan hapus data subjek atas permintaan (manual).";

function cutoff(now: Date, days: number): string {
  return new Date(now.getTime() - days * DAY_MS).toISOString();
}

export async function runRetention(dbs: RetentionDbs, options: RetentionOptions): Promise<RetentionReport> {
  const { now, policy, dryRun } = options;
  const nowIso = now.toISOString();
  const ops = clientOfDb(dbs.ops);
  const sim = clientOfDb(dbs.sim);

  // 1. Penugasan konfirmasi lapangan lewat batas.
  const staleAssignments = await ops.execute({
    sql: `SELECT id FROM verification_assignments WHERE updated_at < ?`,
    args: [cutoff(now, policy.assignmentDays)],
  });
  let assignmentsAnonymized = 0;
  let timelineRowsScrubbed = 0;
  for (const row of staleAssignments.rows) {
    const result = await anonymizeAssignmentById(ops, String(row.id), dryRun);
    if (result.changed) assignmentsAnonymized += 1;
    timelineRowsScrubbed += result.timelineRows;
  }

  // 2. Akun tidak aktif (tanpa masuk melewati batas; akun belum pernah masuk dihitung dari tanggal dibuat).
  const staleUsers = await ops.execute({
    sql: `SELECT id, role_id, status FROM users WHERE display_name != ? AND COALESCE(last_login_at, created_at) < ? ORDER BY created_at`,
    args: [ANONYMOUS_USER_DISPLAY_NAME, cutoff(now, policy.inactiveUserDays)],
  });
  let usersAnonymized = 0;
  let usersSkippedLastAdmin = 0;
  let consentRecordsDeleted = 0;
  const handled: string[] = [];
  for (const row of staleUsers.rows) {
    const id = String(row.id);
    if (String(row.role_id) === "admin_pusat" && String(row.status) === "aktif") {
      const others = await countOtherActiveAdmins(ops, [id, ...handled]);
      if (others === 0) {
        usersSkippedLastAdmin += 1;
        continue;
      }
    }
    const result = await anonymizeUserById(ops, id, nowIso, dryRun);
    if (result.changed) {
      usersAnonymized += 1;
      consentRecordsDeleted += result.consents;
      handled.push(id);
    }
  }

  // 3. Persetujuan yang sudah ditarik lewat batas.
  const withdrawnCutoff = cutoff(now, policy.consentWithdrawnDays);
  const withdrawnWhere = `withdrawn_at IS NOT NULL AND withdrawn_at < ?`;
  if (dryRun) {
    const counted = await ops.execute({ sql: `SELECT COUNT(*) AS n FROM consent_records WHERE ${withdrawnWhere}`, args: [withdrawnCutoff] });
    consentRecordsDeleted += Number(counted.rows[0].n);
  } else {
    const deleted = await ops.execute({ sql: `DELETE FROM consent_records WHERE ${withdrawnWhere}`, args: [withdrawnCutoff] });
    consentRecordsDeleted += deleted.rowsAffected;
  }

  // 3b. Alamat kanal notifikasi (data pribadi) yang tidak lagi punya persetujuan aktif. Penarikan lewat API sudah
  // menghapusnya; ini membersihkan sisa yatim (mis. persetujuan dihapus admin atau rekam lama).
  const orphanEndpointWhere = `NOT EXISTS (
    SELECT 1 FROM consent_records c
    WHERE c.subject_ref = notification_endpoints.recipient_id AND c.channel = notification_endpoints.channel
      AND c.purpose = 'notifikasi_relawan' AND c.withdrawn_at IS NULL
  )`;
  const notificationEndpointsDeleted = dryRun
    ? Number((await ops.execute(`SELECT COUNT(*) AS n FROM notification_endpoints WHERE ${orphanEndpointWhere}`)).rows[0].n)
    : (await ops.execute(`DELETE FROM notification_endpoints WHERE ${orphanEndpointWhere}`)).rowsAffected;

  // 4. Sesi lama dan ember pembatasan laju lama.
  const sessionCutoff = cutoff(now, policy.sessionDays);
  const sessionWhere = `expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)`;
  const attemptWhere = `window_start < ?`;
  let sessionsDeleted: number;
  let loginAttemptsDeleted: number;
  if (dryRun) {
    sessionsDeleted = Number(
      (await ops.execute({ sql: `SELECT COUNT(*) AS n FROM sessions WHERE ${sessionWhere}`, args: [sessionCutoff, sessionCutoff] })).rows[0].n
    );
    loginAttemptsDeleted = Number(
      (await ops.execute({ sql: `SELECT COUNT(*) AS n FROM login_attempts WHERE ${attemptWhere}`, args: [cutoff(now, policy.loginAttemptDays)] })).rows[0].n
    );
  } else {
    sessionsDeleted = (await ops.execute({ sql: `DELETE FROM sessions WHERE ${sessionWhere}`, args: [sessionCutoff, sessionCutoff] })).rowsAffected;
    loginAttemptsDeleted = (
      await ops.execute({ sql: `DELETE FROM login_attempts WHERE ${attemptWhere}`, args: [cutoff(now, policy.loginAttemptDays)] })
    ).rowsAffected;
  }

  // 5. Laporan lapangan Live: hanya dilaporkan.
  const liveReports = await sim.execute(`SELECT COUNT(*) AS n FROM field_reports WHERE data_status = 'LIVE'`);
  const liveFieldReportsTotal = Number(liveReports.rows[0].n);

  // 5b. Laporan warga Live (N23-3): anonimkan kontak, foto, uraian, dan sidik perangkat setelah masa simpan laporan lapangan.
  const citizenWhere = `created_at < ? AND NOT (contact_info IS NULL AND photo_b64 IS NULL AND detail_text = '[dianonimkan]' AND device_hash = 'anon')`;
  const citizenCutoff = cutoff(now, policy.fieldReportDays);
  const citizenReportsAnonymized = dryRun
    ? Number((await ops.execute({ sql: `SELECT COUNT(*) AS n FROM live_citizen_report WHERE ${citizenWhere}`, args: [citizenCutoff] })).rows[0].n)
    : (
        await ops.execute({
          sql: `UPDATE live_citizen_report SET contact_info = NULL, photo_b64 = NULL, detail_text = '[dianonimkan]', device_hash = 'anon' WHERE ${citizenWhere}`,
          args: [citizenCutoff],
        })
      ).rowsAffected;

  const report: RetentionReport = {
    dryRun,
    at: nowIso,
    assignmentsAnonymized,
    timelineRowsScrubbed,
    usersAnonymized,
    usersSkippedLastAdmin,
    consentRecordsDeleted,
    notificationEndpointsDeleted,
    sessionsDeleted,
    loginAttemptsDeleted,
    liveFieldReportsTotal,
    citizenReportsAnonymized,
    liveFieldReportsNote: LIVE_FIELD_REPORT_RETENTION_NOTE,
  };

  if (!dryRun) {
    await appendOpsAudit(dbs.ops, {
      at: nowIso,
      actorRole: "sistem_retensi",
      action: "privacy.retention_run",
      entityType: "retention",
      entityId: nowIso.slice(0, 10),
      detail: {
        assignmentsAnonymized,
        timelineRowsScrubbed,
        usersAnonymized,
        usersSkippedLastAdmin,
        consentRecordsDeleted,
        notificationEndpointsDeleted,
        sessionsDeleted,
        loginAttemptsDeleted,
        liveFieldReportsTotal,
        citizenReportsAnonymized,
        assignmentDays: policy.assignmentDays,
        inactiveUserDays: policy.inactiveUserDays,
        consentWithdrawnDays: policy.consentWithdrawnDays,
      },
    });
  }
  return report;
}
