/**
 * N21-3 — retensi data pribadi: anonimisasi/hapus lewat masa simpan yang dapat diatur (`npm run retention:run`).
 * Hermetik: `:memory:`, tanpa jaringan, waktu disuntikkan.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, createOpsDb, ensureOpsSchema, ensureSchema, type DbConnection } from "@/db";
import { verifyOpsAuditChain } from "@/lib/audit/opsAudit";
import { grantConsent, withdrawConsent } from "@/lib/privacy/consent";
import { ANONYMOUS_ASSIGNEE_NAME, ANONYMOUS_USER_DISPLAY_NAME } from "@/lib/privacy/anonymize";
import { runRetention } from "@/lib/privacy/retention";
import { DEFAULT_RETENTION_POLICY } from "@/lib/privacy/retentionPolicy";

const NOW = new Date("2026-12-13T00:00:00.000Z");
const DAY = 86_400_000;
const ago = (days: number): string => new Date(NOW.getTime() - days * DAY).toISOString();

let sim: DbConnection;
let ops: DbConnection;

beforeEach(async () => {
  sim = createDb(":memory:");
  await ensureSchema(sim.client);
  ops = createOpsDb(":memory:");
  await ensureOpsSchema(ops.client);
});

afterEach(() => {
  sim.client.close();
  ops.client.close();
});

async function addAssignment(id: string, incidentId: string, name: string, updatedAt: string): Promise<void> {
  await ops.client.execute({
    sql: `INSERT INTO verification_assignments (id, incident_id, incident_title, region_name, hazard_type, assigned_unit,
      assignee_name, assignee_contact, deadline_minutes, checklist_json, notes, status, created_at, updated_at)
      VALUES (?, ?, 'Banjir uji', 'Sleman, DIY', 'banjir', 'TRC MDMC PDM Sleman', ?, '0812-0000-1111 (SIMULASI)', 45, '[]', ?, 'ASSIGNED', ?, ?)`,
    args: [id, incidentId, name, `Hubungi ${name}`, updatedAt, updatedAt],
  });
  await ops.client.execute({
    sql: `INSERT INTO live_incident_timeline (id, incident_id, event_type, source_name, summary, occurred_at) VALUES (?, ?, 'GROUND_CHECK_ASSIGNED', ?, ?, ?)`,
    args: [`tl_${id}`, incidentId, `Operator → TRC (${name})`, `Penugasan Ground Check kepada ${name} (TRC MDMC PDM Sleman)`, updatedAt],
  });
  await ops.client.execute({
    sql: `INSERT INTO live_incident_timeline (id, incident_id, event_type, source_name, summary, occurred_at) VALUES (?, ?, 'BMKG_ALERT', 'BMKG', ?, ?)`,
    args: [`tlb_${id}`, incidentId, `Peringatan menyebut ${name} secara kebetulan`, updatedAt],
  });
}

async function addUser(id: string, username: string, roleId: string, lastLoginAt: string | null, createdAt: string): Promise<void> {
  await ops.client.execute({
    sql: `INSERT INTO users (id, username, display_name, role_id, org_unit_id, password_hash, must_change_password, status,
      failed_attempts, created_at, created_by, updated_at, last_login_at)
      VALUES (?, ?, ?, ?, 'mdmc_pdm_sleman', 'scrypt$x', 0, 'aktif', 0, ?, 'sistem_uji', ?, ?)`,
    args: [id, username, `Nama ${username}`, roleId, createdAt, createdAt, lastLoginAt],
  });
}

async function scalar(sql: string, args: Array<string | number> = []): Promise<number> {
  const res = await ops.client.execute({ sql, args });
  return Number(res.rows[0][0]);
}

describe("N21-3 · retensi penugasan konfirmasi lapangan", () => {
  it("anonimkan penugasan lewat batas (nama, kontak, catatan) dan bersihkan salinan nama di linimasa GROUND_CHECK_*", async () => {
    await addAssignment("va_lama", "live_a", "Budi Santoso Fiktif", ago(200));
    await addAssignment("va_baru", "live_b", "Siti Rahayu Fiktif", ago(10));

    const report = await runRetention({ sim: sim.db, ops: ops.db }, { now: NOW, policy: DEFAULT_RETENTION_POLICY, dryRun: false });
    expect(report.assignmentsAnonymized).toBe(1);
    expect(report.timelineRowsScrubbed).toBe(1);

    const old = (await ops.client.execute("SELECT assignee_name, assignee_contact, notes FROM verification_assignments WHERE id='va_lama'")).rows[0];
    expect(String(old.assignee_name)).toBe(ANONYMOUS_ASSIGNEE_NAME);
    expect(old.assignee_contact).toBeNull();
    expect(old.notes).toBeNull();
    const fresh = (await ops.client.execute("SELECT assignee_name, assignee_contact FROM verification_assignments WHERE id='va_baru'")).rows[0];
    expect(String(fresh.assignee_name)).toBe("Siti Rahayu Fiktif");
    expect(String(fresh.assignee_contact)).toContain("0812");

    const tl = (await ops.client.execute("SELECT id, source_name, summary FROM live_incident_timeline WHERE incident_id='live_a' ORDER BY id")).rows;
    const dump = JSON.stringify(tl);
    const assigned = tl.find((r) => String(r.id) === "tl_va_lama");
    expect(String(assigned?.summary)).not.toContain("Budi Santoso Fiktif");
    expect(String(assigned?.summary)).toContain("TRC MDMC PDM Sleman");
    // Baris linimasa non-GROUND_CHECK tidak disentuh (tidak ada penggantian di luar cakupan).
    expect(dump).toContain("Peringatan menyebut Budi Santoso Fiktif secara kebetulan");
    // Linimasa kejadian lain utuh (dua baris milik penugasan baru: GROUND_CHECK_ASSIGNED + BMKG_ALERT).
    expect(await scalar("SELECT COUNT(*) FROM live_incident_timeline WHERE summary LIKE '%Siti Rahayu Fiktif%'")).toBe(2);
  });

  it("idempoten: menjalankan ulang tidak mengubah apa pun dan tidak menghitung ulang", async () => {
    await addAssignment("va_lama", "live_a", "Budi Santoso Fiktif", ago(200));
    const opts = { now: NOW, policy: DEFAULT_RETENTION_POLICY, dryRun: false };
    await runRetention({ sim: sim.db, ops: ops.db }, opts);
    const again = await runRetention({ sim: sim.db, ops: ops.db }, opts);
    expect(again.assignmentsAnonymized).toBe(0);
    expect(again.timelineRowsScrubbed).toBe(0);
  });

  it("masa simpan dapat diatur: 400 hari ⇒ penugasan 200 hari tidak disentuh", async () => {
    await addAssignment("va_lama", "live_a", "Budi Santoso Fiktif", ago(200));
    const report = await runRetention(
      { sim: sim.db, ops: ops.db },
      { now: NOW, policy: { ...DEFAULT_RETENTION_POLICY, assignmentDays: 400 }, dryRun: false }
    );
    expect(report.assignmentsAnonymized).toBe(0);
    expect(await scalar("SELECT COUNT(*) FROM verification_assignments WHERE assignee_name = 'Budi Santoso Fiktif'")).toBe(1);
  });

  it("dry-run melaporkan hitungan tetapi tidak mengubah data maupun menulis audit", async () => {
    await addAssignment("va_lama", "live_a", "Budi Santoso Fiktif", ago(200));
    await addUser("usr_lama", "lama@mdmc.test", "relawan_sleman", ago(900), ago(1000));
    const report = await runRetention({ sim: sim.db, ops: ops.db }, { now: NOW, policy: DEFAULT_RETENTION_POLICY, dryRun: true });
    expect(report.dryRun).toBe(true);
    expect(report.assignmentsAnonymized).toBe(1);
    expect(report.usersAnonymized).toBe(1);
    expect(await scalar("SELECT COUNT(*) FROM verification_assignments WHERE assignee_name = 'Budi Santoso Fiktif'")).toBe(1);
    expect(await scalar("SELECT COUNT(*) FROM users WHERE display_name = 'Nama lama@mdmc.test'")).toBe(1);
    expect(await scalar("SELECT COUNT(*) FROM audit_logs_ops")).toBe(0);
  });
});

describe("N21-3 · retensi akun tidak aktif", () => {
  it("menganonimkan akun yang tidak masuk melewati batas (nama, hash, sesi, persetujuan) dan menyisakan id pseudonim", async () => {
    await addUser("usr_00000000-0000-4000-8000-000000000001", "tua@mdmc.test", "relawan_sleman", ago(800), ago(900));
    await addUser("usr_00000000-0000-4000-8000-000000000002", "aktif@mdmc.test", "relawan_sleman", ago(5), ago(900));
    await addUser("usr_00000000-0000-4000-8000-000000000003", "belumpernah@mdmc.test", "relawan_sleman", null, ago(800));
    await ops.client.execute({
      sql: "INSERT INTO sessions (id, user_id, created_at, last_seen_at, expires_at, idle_expires_at) VALUES ('s1','usr_00000000-0000-4000-8000-000000000001',?,?,?,?)",
      args: [ago(1), ago(1), ago(-1), ago(-1)],
    });
    await grantConsent(
      ops.db,
      { subjectRef: "usr_00000000-0000-4000-8000-000000000001", purpose: "notifikasi_relawan", channel: "web_push", grantedVia: "antarmuka", actorRole: "relawan_sleman" },
      NOW
    );

    const report = await runRetention({ sim: sim.db, ops: ops.db }, { now: NOW, policy: DEFAULT_RETENTION_POLICY, dryRun: false });
    expect(report.usersAnonymized).toBe(2); // yang tua + yang belum pernah masuk dan dibuat 800 hari lalu

    const row = (await ops.client.execute("SELECT username, display_name, password_hash, status FROM users WHERE id='usr_00000000-0000-4000-8000-000000000001'")).rows[0];
    expect(String(row.display_name)).toBe(ANONYMOUS_USER_DISPLAY_NAME);
    expect(String(row.username)).toBe("anon-usr_00000000-0000-4000-8000-000000000001");
    expect(row.password_hash).toBeNull();
    expect(String(row.status)).toBe("nonaktif");
    expect(await scalar("SELECT COUNT(*) FROM sessions WHERE user_id='usr_00000000-0000-4000-8000-000000000001'")).toBe(0);
    expect(await scalar("SELECT COUNT(*) FROM consent_records WHERE subject_ref='usr_00000000-0000-4000-8000-000000000001'")).toBe(0);
    const active = (await ops.client.execute("SELECT display_name FROM users WHERE id='usr_00000000-0000-4000-8000-000000000002'")).rows[0];
    expect(String(active.display_name)).toBe("Nama aktif@mdmc.test");
  });

  it("tidak pernah menganonimkan admin_pusat aktif terakhir (dilewati dan dilaporkan)", async () => {
    await addUser("usr_00000000-0000-4000-8000-0000000000aa", "admin@mdmc.test", "admin_pusat", ago(900), ago(1000));
    const report = await runRetention({ sim: sim.db, ops: ops.db }, { now: NOW, policy: DEFAULT_RETENTION_POLICY, dryRun: false });
    expect(report.usersAnonymized).toBe(0);
    expect(report.usersSkippedLastAdmin).toBe(1);
    expect(await scalar("SELECT COUNT(*) FROM users WHERE display_name = 'Nama admin@mdmc.test'")).toBe(1);
  });
});

describe("N21-3 · retensi persetujuan, sesi, dan percobaan masuk", () => {
  it("menghapus persetujuan ditarik lewat batas, sesi kedaluwarsa >30 hari, dan ember login >1 hari", async () => {
    const subject = "usr_00000000-0000-4000-8000-000000000009";
    await grantConsent(ops.db, { subjectRef: subject, purpose: "notifikasi_relawan", channel: "telegram", grantedVia: "antarmuka", actorRole: "x" }, new Date(ago(500)));
    await withdrawConsent(ops.db, { subjectRef: subject, purpose: "notifikasi_relawan", channel: "telegram", actorRole: "x" }, new Date(ago(400)));
    await grantConsent(ops.db, { subjectRef: subject, purpose: "notifikasi_relawan", channel: "web_push", grantedVia: "antarmuka", actorRole: "x" }, new Date(ago(500)));
    await withdrawConsent(ops.db, { subjectRef: subject, purpose: "notifikasi_relawan", channel: "whatsapp", actorRole: "x" }, new Date(ago(1))); // tidak ada ⇒ NOT_FOUND
    await ops.client.execute({
      sql: "INSERT INTO sessions (id, user_id, created_at, last_seen_at, expires_at, idle_expires_at) VALUES ('s_old','u',?,?,?,?), ('s_ok','u',?,?,?,?)",
      args: [ago(60), ago(60), ago(40), ago(40), ago(1), ago(1), ago(-1), ago(-1)],
    });
    await ops.client.execute({ sql: "INSERT INTO login_attempts (key, window_start, count) VALUES ('k_old', ?, 3), ('k_new', ?, 1)", args: [ago(3), ago(0)] });

    const report = await runRetention({ sim: sim.db, ops: ops.db }, { now: NOW, policy: DEFAULT_RETENTION_POLICY, dryRun: false });
    expect(report.consentRecordsDeleted).toBe(1);
    expect(report.sessionsDeleted).toBe(1);
    expect(report.loginAttemptsDeleted).toBe(1);
    expect(await scalar("SELECT COUNT(*) FROM consent_records WHERE channel='web_push'")).toBe(1); // masih aktif
    expect(await scalar("SELECT COUNT(*) FROM sessions WHERE id='s_ok'")).toBe(1);
    expect(await scalar("SELECT COUNT(*) FROM login_attempts WHERE key='k_new'")).toBe(1);
  });
});

describe("N21-3 · laporan lapangan Live dan audit retensi", () => {
  it("melaporkan jumlah laporan Live (tak dapat dikenai usia otomatis) tanpa mengubahnya", async () => {
    await sim.client.execute({
      sql: `INSERT INTO field_reports (id, kalurahan, kapanewon, kabupaten, hazard_type, reporter_name, reporter_unit, summary, severity, status,
        submitted_by_role, submitted_at_world_time, source, data_status) VALUES ('fld_l','K','P','Bantul','banjir','Siti Rahayu Fiktif','PRM','ringkasan lapangan uji','sedang','menunggu_verifikasi','relawan_sleman','2026-12-07T05:30:00+07:00','live_user','LIVE')`,
      args: [],
    });
    const report = await runRetention({ sim: sim.db, ops: ops.db }, { now: NOW, policy: DEFAULT_RETENTION_POLICY, dryRun: false });
    expect(report.liveFieldReportsTotal).toBe(1);
    expect(report.liveFieldReportsNote).toMatch(/manual|permintaan/i);
    const row = (await sim.client.execute("SELECT reporter_name FROM field_reports WHERE id='fld_l'")).rows[0];
    expect(String(row.reporter_name)).toBe("Siti Rahayu Fiktif");
  });

  it("proses nyata menulis satu audit privacy.retention_run berisi hitungan saja; rantai utuh", async () => {
    await addAssignment("va_lama", "live_a", "Budi Santoso Fiktif", ago(200));
    await runRetention({ sim: sim.db, ops: ops.db }, { now: NOW, policy: DEFAULT_RETENTION_POLICY, dryRun: false });
    const rows = (await ops.client.execute("SELECT actor_role, action, detail_json FROM audit_logs_ops")).rows;
    expect(rows).toHaveLength(1);
    expect(String(rows[0].action)).toBe("privacy.retention_run");
    expect(String(rows[0].actor_role)).toBe("sistem_retensi");
    expect(String(rows[0].detail_json)).not.toContain("Budi");
    expect(JSON.parse(String(rows[0].detail_json))).toMatchObject({ assignmentsAnonymized: 1 });
    expect(await verifyOpsAuditChain(ops.db)).toMatchObject({ intact: true });
  });
});
