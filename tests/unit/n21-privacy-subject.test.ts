/**
 * N21-3 — ekspor & hapus data pribadi atas permintaan subjek data: hanya `admin_pusat` dengan sesi login nyata,
 * tercatat di audit (hanya pengenal pseudonim + hitungan). Hermetik: `:memory:`, tanpa jaringan.
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { verifyOpsAuditChain } from "@/lib/audit/opsAudit";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { ANONYMOUS_ASSIGNEE_NAME, ANONYMOUS_REPORTER_NAME, ANONYMOUS_USER_DISPLAY_NAME } from "@/lib/privacy/anonymize";
import { grantConsent } from "@/lib/privacy/consent";
import { eraseSubjectData, exportSubjectData, pseudonymizeSubject } from "@/lib/privacy/subjectData";
import { POST as erasePost } from "@/app/api/v1/privacy/erase/route";
import { POST as exportPost } from "@/app/api/v1/privacy/export/route";
import { ensureTestUser, liveSessionHeaders } from "./helpers/liveSession";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const prevEnv = {
  db: process.env.MDIS_DB_URL,
  secret: process.env.MDIS_SESSION_SECRET,
  opsDb: process.env.MDIS_OPS_DB_URL,
};
const NAME = "Budi Santoso Fiktif";
const CONTACT = "0812-0000-9999 (SIMULASI)";
const NOW = new Date("2026-12-13T05:00:00.000Z");
const ACTOR = { actorRole: "admin_pusat", actorUserId: "usr_admin-uji-0001" };

function req(path: string, headers: Record<string, string>, body: unknown): NextRequest {
  return new NextRequest(`http://127.0.0.1:3000${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  process.env.MDIS_SESSION_SECRET = SECRET;
  await resetGlobalDbForTests();
  await getReadyDb();
});

afterAll(async () => {
  await resetGlobalDbForTests();
  for (const [key, value] of [
    ["MDIS_DB_URL", prevEnv.db],
    ["MDIS_SESSION_SECRET", prevEnv.secret],
    ["MDIS_OPS_DB_URL", prevEnv.opsDb],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function seedVolunteerData(): Promise<void> {
  const { client } = await getReadyOpsDb();
  await client.execute({
    sql: `INSERT INTO verification_assignments (id, incident_id, incident_title, region_name, hazard_type, assigned_unit,
      assignee_name, assignee_contact, deadline_minutes, checklist_json, notes, status, created_at, updated_at)
      VALUES ('va_x1', 'live_x', 'Banjir uji', 'Sleman, DIY', 'banjir', 'TRC MDMC PDM Sleman', ?, ?, 45, '[]', 'catatan', 'ASSIGNED', ?, ?)`,
    args: [NAME, CONTACT, NOW.toISOString(), NOW.toISOString()],
  });
  await client.execute({
    sql: `INSERT INTO live_incident_timeline (id, incident_id, event_type, source_name, summary, occurred_at)
      VALUES ('tl_x1', 'live_x', 'GROUND_CHECK_ASSIGNED', 'Operator', ?, ?)`,
    args: [`Penugasan kepada ${NAME}`, NOW.toISOString()],
  });
  const sim = await getReadyDb();
  await sim.client.execute({
    sql: `INSERT INTO field_reports (id, kalurahan, kapanewon, kabupaten, hazard_type, reporter_name, reporter_unit, summary, severity, status,
      submitted_by_role, submitted_at_world_time, source, data_status) VALUES ('fld_x1','K','P','Bantul','banjir',?,'PRM','ringkasan lapangan uji','sedang','menunggu_verifikasi','relawan_sleman','2026-12-07T05:30:00+07:00','live_user','LIVE'),
      ('fld_x2','K','P','Bantul','banjir',?,'PRM','ringkasan simulasi uji','sedang','menunggu_verifikasi','relawan_sleman','2026-12-07T05:30:00+07:00','user','SIMULASI')`,
    args: [NAME, NAME],
  });
}

describe("N21-3 · pseudonim subjek", () => {
  it("deterministik, tidak memuat nama/kontak, dan tak peka huruf besar/spasi", () => {
    const a = pseudonymizeSubject({ kind: "relawan", name: NAME });
    const b = pseudonymizeSubject({ kind: "relawan", name: `  ${NAME.toUpperCase()} ` });
    expect(a).toBe(b);
    expect(a).toMatch(/^subj_[0-9a-f]{16}$/);
    expect(pseudonymizeSubject({ kind: "relawan", name: "Orang Lain Fiktif" })).not.toBe(a);
    expect(pseudonymizeSubject({ kind: "pengguna", userId: "usr_abc12345" })).toBe("usr_abc12345");
  });
});

describe("N21-3 · ekspor data subjek (pustaka)", () => {
  it("relawan: mengembalikan tiket (utuh), linimasa tidak termasuk, laporan Live saja; audit privacy.export tanpa nama", async () => {
    await seedVolunteerData();
    const dbs = await getReadyDbs();
    const result = await exportSubjectData(dbs, { kind: "relawan", name: NAME }, ACTOR, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.counts).toMatchObject({ assignments: 1, fieldReports: 1 });
    const data = result.data as { assignments: Array<{ assigneeName: string; assigneeContact: string }>; fieldReports: Array<{ id: string }> };
    expect(data.assignments[0]).toMatchObject({ assigneeName: NAME, assigneeContact: CONTACT });
    expect(data.fieldReports.map((r) => r.id)).toEqual(["fld_x1"]);

    const audit = (await dbs.opsClient.execute("SELECT action, entity_type, entity_id, actor_role, detail_json FROM audit_logs_ops")).rows;
    expect(audit).toHaveLength(1);
    expect(String(audit[0].action)).toBe("privacy.export");
    expect(String(audit[0].entity_id)).toMatch(/^subj_[0-9a-f]{16}$/);
    expect(JSON.stringify(audit)).not.toContain("Budi");
    expect(JSON.stringify(audit)).not.toContain("0812");
  });

  it("relawan dengan kontak saja menemukan tiket yang sama; tanpa nama/kontak memadai ⇒ INVALID_SUBJECT", async () => {
    await seedVolunteerData();
    const dbs = await getReadyDbs();
    const byContact = await exportSubjectData(dbs, { kind: "relawan", contact: CONTACT }, ACTOR, NOW);
    expect(byContact.ok && byContact.counts.assignments).toBe(1);
    for (const bad of [{}, { name: "Bu" }, { contact: "12" }, { name: "  ", contact: " " }]) {
      const res = await exportSubjectData(dbs, { kind: "relawan", ...bad }, ACTOR, NOW);
      expect(res).toMatchObject({ ok: false, code: "INVALID_SUBJECT" });
    }
  });

  it("pengguna: akun (tanpa hash), persetujuan, dan jejak audit tindakannya; tidak membocorkan password_hash", async () => {
    const userId = await ensureTestUser("relawan_sleman");
    const dbs = await getReadyDbs();
    await grantConsent(dbs.ops, { subjectRef: userId, purpose: "notifikasi_relawan", channel: "web_push", grantedVia: "antarmuka", actorRole: "relawan_sleman" }, NOW);
    await recordLiveAction(dbs.ops, { actorRole: "relawan_sleman", actorUserId: userId, action: "field_report.submitted", entityType: "field_report", entityId: "fld_q", detail: {} });
    const result = await exportSubjectData(dbs, { kind: "pengguna", userId }, ACTOR, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const data = result.data as {
      user: Record<string, unknown>;
      consents: unknown[];
      auditTrail: Array<{ action: string }>;
    };
    expect(data.user).toMatchObject({ id: userId, roleId: "relawan_sleman" });
    expect(Object.keys(data.user)).not.toContain("passwordHash");
    expect(JSON.stringify(data)).not.toContain("scrypt$");
    expect(data.consents).toHaveLength(1);
    expect(data.auditTrail.map((a) => a.action)).toContain("field_report.submitted");
    expect(await exportSubjectData(dbs, { kind: "pengguna", userId: "usr_tidak-ada-0000" }, ACTOR, NOW)).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });
  });
});

describe("N21-3 · hapus data subjek (pustaka)", () => {
  it("dry-run hanya menghitung; hapus nyata menganonimkan tiket, linimasa, dan laporan Live (bukan laporan Simulasi)", async () => {
    await seedVolunteerData();
    const dbs = await getReadyDbs();
    const preview = await eraseSubjectData(dbs, { kind: "relawan", name: NAME }, ACTOR, NOW, { dryRun: true });
    expect(preview).toMatchObject({ ok: true, dryRun: true, counts: { assignments: 1, timelineRows: 1, fieldReports: 1 } });
    expect(String((await dbs.opsClient.execute("SELECT assignee_name FROM verification_assignments")).rows[0].assignee_name)).toBe(NAME);
    expect(Number((await dbs.opsClient.execute("SELECT COUNT(*) AS n FROM audit_logs_ops")).rows[0].n)).toBe(0);

    const done = await eraseSubjectData(dbs, { kind: "relawan", name: NAME }, ACTOR, NOW, { dryRun: false });
    expect(done).toMatchObject({ ok: true, dryRun: false, counts: { assignments: 1, timelineRows: 1, fieldReports: 1 } });
    const a = (await dbs.opsClient.execute("SELECT assignee_name, assignee_contact, notes FROM verification_assignments")).rows[0];
    expect(String(a.assignee_name)).toBe(ANONYMOUS_ASSIGNEE_NAME);
    expect(a.assignee_contact).toBeNull();
    expect(a.notes).toBeNull();
    expect(String((await dbs.opsClient.execute("SELECT summary FROM live_incident_timeline")).rows[0].summary)).not.toContain(NAME);
    const reports = (await dbs.simClient.execute("SELECT id, reporter_name FROM field_reports ORDER BY id")).rows;
    expect(String(reports[0].reporter_name)).toBe(ANONYMOUS_REPORTER_NAME); // LIVE
    expect(String(reports[1].reporter_name)).toBe(NAME); // SIMULASI tidak disentuh

    const audit = (await dbs.opsClient.execute("SELECT action, detail_json FROM audit_logs_ops")).rows;
    expect(audit.map((r) => String(r.action))).toEqual(["privacy.erase"]);
    expect(JSON.stringify(audit)).not.toContain("Budi");
    expect(await verifyOpsAuditChain(dbs.ops)).toMatchObject({ intact: true });
  });

  it("pengguna: dianonimkan, sesi dicabut, persetujuan dihapus; admin_pusat aktif terakhir ditolak (LAST_ADMIN)", async () => {
    const dbs = await getReadyDbs();
    const userId = await ensureTestUser("relawan_sleman");
    await liveSessionHeaders("relawan_sleman");
    await grantConsent(dbs.ops, { subjectRef: userId, purpose: "notifikasi_relawan", channel: "telegram", grantedVia: "antarmuka", actorRole: "relawan_sleman" }, NOW);
    const done = await eraseSubjectData(dbs, { kind: "pengguna", userId }, ACTOR, NOW, { dryRun: false });
    expect(done).toMatchObject({ ok: true, counts: { users: 1, sessions: 1, consents: 1 } });
    const row = (await dbs.opsClient.execute({ sql: "SELECT display_name, password_hash, status FROM users WHERE id = ?", args: [userId] })).rows[0];
    expect(String(row.display_name)).toBe(ANONYMOUS_USER_DISPLAY_NAME);
    expect(row.password_hash).toBeNull();
    expect(String(row.status)).toBe("nonaktif");

    const adminId = await ensureTestUser("admin_pusat");
    expect(await eraseSubjectData(dbs, { kind: "pengguna", userId: adminId }, ACTOR, NOW, { dryRun: false })).toMatchObject({
      ok: false,
      code: "LAST_ADMIN",
    });
  });
});

describe("N21-3 · rute /api/v1/privacy/{export,erase} (hanya admin_pusat dengan sesi nyata)", () => {
  it("401 tanpa sesi (termasuk peran demo admin), 403 untuk peran lain — ekspor dan hapus", async () => {
    await seedVolunteerData();
    for (const handler of [exportPost, erasePost]) {
      const path = handler === exportPost ? "/api/v1/privacy/export" : "/api/v1/privacy/erase";
      const body = { kind: "relawan", name: NAME, confirm: true };
      expect((await handler(req(path, {}, body))).status).toBe(401);
      expect((await handler(req(path, { "x-mdis-role": "admin_pusat" }, body))).status).toBe(401);
      for (const role of ["operator_diy", "pimpinan_pwm", "ketua_mdmc_diy", "relawan_sleman"] as const) {
        expect((await handler(req(path, await liveSessionHeaders(role), body))).status, role).toBe(403);
      }
    }
    const { client } = await getReadyOpsDb();
    expect(String((await client.execute("SELECT assignee_name FROM verification_assignments")).rows[0].assignee_name)).toBe(NAME);
  });

  it("admin: ekspor mengembalikan data; hapus tanpa confirm ⇒ 422; dry-run aman; hapus dengan confirm menganonimkan", async () => {
    await seedVolunteerData();
    const admin = await liveSessionHeaders("admin_pusat");

    const exported = await exportPost(req("/api/v1/privacy/export", admin, { kind: "relawan", name: NAME }));
    expect(exported.status).toBe(200);
    expect(exported.headers.get("cache-control")).toBe("no-store");
    const exportedBody = (await exported.json()) as { ok: boolean; counts: { assignments: number }; data: { assignments: Array<{ assigneeName: string }> } };
    expect(exportedBody.counts.assignments).toBe(1);
    expect(exportedBody.data.assignments[0].assigneeName).toBe(NAME);

    const noConfirm = await erasePost(req("/api/v1/privacy/erase", admin, { kind: "relawan", name: NAME }));
    expect(noConfirm.status).toBe(422);
    expect(((await noConfirm.json()) as { code: string }).code).toBe("CONFIRM_REQUIRED");

    const dry = await erasePost(req("/api/v1/privacy/erase", admin, { kind: "relawan", name: NAME, dryRun: true }));
    expect(dry.status).toBe(200);
    expect(((await dry.json()) as { dryRun: boolean }).dryRun).toBe(true);
    const { client } = await getReadyOpsDb();
    expect(String((await client.execute("SELECT assignee_name FROM verification_assignments")).rows[0].assignee_name)).toBe(NAME);

    const real = await erasePost(req("/api/v1/privacy/erase", admin, { kind: "relawan", name: NAME, confirm: true }));
    expect(real.status).toBe(200);
    expect(String((await client.execute("SELECT assignee_name FROM verification_assignments")).rows[0].assignee_name)).toBe(ANONYMOUS_ASSIGNEE_NAME);

    const actions = (await client.execute("SELECT action, actor_role, detail_json FROM audit_logs_ops WHERE action LIKE 'privacy.%' ORDER BY id")).rows;
    expect(actions.map((r) => String(r.action))).toEqual(["privacy.export", "privacy.erase"]);
    expect(String(actions[0].actor_role)).toBe("admin_pusat");
    expect(typeof JSON.parse(String(actions[0].detail_json)).actorUserId).toBe("string");
    expect(JSON.stringify(actions)).not.toContain("Budi");
  });

  it("validasi: 422 untuk subjek tidak sah; 404 pengguna tidak ada; 409 admin terakhir", async () => {
    const admin = await liveSessionHeaders("admin_pusat");
    expect((await exportPost(req("/api/v1/privacy/export", admin, { kind: "relawan" }))).status).toBe(422);
    expect((await exportPost(req("/api/v1/privacy/export", admin, { kind: "apa-saja" }))).status).toBe(422);
    expect((await exportPost(req("/api/v1/privacy/export", admin, { kind: "pengguna", userId: "usr_tidak-ada-0000" }))).status).toBe(404);
    const adminId = await ensureTestUser("admin_pusat");
    const erase = await erasePost(req("/api/v1/privacy/erase", admin, { kind: "pengguna", userId: adminId, confirm: true }));
    expect(erase.status).toBe(409);
    const bad = new NextRequest("http://127.0.0.1:3000/api/v1/privacy/export", {
      method: "POST",
      headers: { "content-type": "application/json", ...admin },
      body: "{bukan json",
    });
    expect((await exportPost(bad)).status).toBe(400);
  });
});

async function getReadyDbs() {
  const sim = await getReadyDb();
  const ops = await getReadyOpsDb();
  return { sim: sim.db, ops: ops.db, simClient: sim.client, opsClient: ops.client };
}
