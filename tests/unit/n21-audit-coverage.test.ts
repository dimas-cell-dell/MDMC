/**
 * N21-3 — cakupan log audit berantai: setiap aksi tulis Mode Live yang diputuskan manusia tercatat di
 * `audit_logs_ops` (aktor = peran + id pengguna pseudonim), aksi Mode Simulasi TIDAK mencemari rantai Live, dan isi
 * audit tidak pernah memuat data pribadi. Hermetik: `:memory:`, tanpa jaringan.
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { verifyOpsAuditChain } from "@/lib/audit/opsAudit";
import { resetWorld } from "@/lib/world/clock";
import { POST as fieldPost } from "@/app/api/v1/field/route";
import { POST as fieldVerifyPost } from "@/app/api/v1/field/[id]/verify/route";
import { POST as fieldReportsPost } from "@/app/api/v1/field-reports/route";
import { POST as liveVerifyPost } from "@/app/api/v1/live/verify/route";
import { DELETE as osintDelete, POST as osintPost } from "@/app/api/v1/live/osint/route";
import { PATCH as statusPatch } from "@/app/api/v1/live/incidents/[id]/status/route";
import { POST as qrdDispatchPost } from "@/app/api/v1/qrd/dispatch/route";
import { POST as assignmentsPost } from "@/app/api/v1/verification-assignments/route";
import { DELETE as assignmentDelete } from "@/app/api/v1/verification-assignments/[id]/route";
import { DELETE as fieldDelete } from "@/app/api/v1/field/route";
import { liveSessionHeaders } from "./helpers/liveSession";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const prevEnv = {
  db: process.env.MDIS_DB_URL,
  secret: process.env.MDIS_SESSION_SECRET,
  opsDb: process.env.MDIS_OPS_DB_URL,
};

const PII_NAME = "Budi Santoso Fiktif";
const PII_CONTACT = "0812-0000-9999 (SIMULASI)";
const PII_REPORTER = "Siti Rahayu Fiktif";

function jsonReq(path: string, method: string, headers: Record<string, string>, body?: unknown): NextRequest {
  return new NextRequest(`http://127.0.0.1:3000${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

interface AuditRow {
  id: number;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  mode: string;
  detail: Record<string, unknown>;
}

async function auditRows(afterId = 0): Promise<AuditRow[]> {
  const { client } = await getReadyOpsDb();
  const res = await client.execute({
    sql: "SELECT id, actor_role, action, entity_type, entity_id, mode, detail_json FROM audit_logs_ops WHERE id > ? ORDER BY id",
    args: [afterId],
  });
  return res.rows.map((r) => ({
    id: Number(r.id),
    actor_role: String(r.actor_role),
    action: String(r.action),
    entity_type: String(r.entity_type),
    entity_id: String(r.entity_id),
    mode: String(r.mode),
    detail: JSON.parse(String(r.detail_json)) as Record<string, unknown>,
  }));
}

async function maxAuditId(): Promise<number> {
  const rows = await auditRows(0);
  return rows.length === 0 ? 0 : rows[rows.length - 1].id;
}

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  process.env.MDIS_SESSION_SECRET = SECRET;
  await resetGlobalDbForTests();
  const sim = await getReadyDb();
  await seedDatabase(sim.db);
  await resetWorld(sim.db, 2026);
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

describe("N21-3 · aksi tulis Mode Live tercatat di rantai audit", () => {
  it("override status siklus hidup (termasuk penolakan 'bukan bencana') ⇒ live.lifecycle_override_set tanpa isi catatan", async () => {
    const headers = await liveSessionHeaders("operator_diy");
    const before = await maxAuditId();
    const res = await statusPatch(
      jsonReq("/api/v1/live/incidents/live_uji_1/status", "PATCH", headers, {
        lifecycleStatus: "DITOLAK_NON_KEJADIAN",
        note: "Catatan koordinator rahasia-uji-123",
      }),
      { params: Promise.resolve({ id: "live_uji_1" }) }
    );
    expect(res.status).toBe(200);
    const rows = (await auditRows(before)).filter((r) => r.action === "live.lifecycle_override_set");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor_role: "operator_diy", entity_type: "live_incident", entity_id: "live_uji_1", mode: "live" });
    expect(rows[0].detail).toMatchObject({ lifecycleStatus: "DITOLAK_NON_KEJADIAN", hasNote: true });
    expect(typeof rows[0].detail.actorUserId).toBe("string");
    expect(JSON.stringify(rows[0].detail)).not.toContain("rahasia-uji-123");
  });

  it("sinyal OSINT dibuat dan dihapus ⇒ osint.signal_created / osint.signal_deleted", async () => {
    const headers = await liveSessionHeaders("operator_diy");
    const before = await maxAuditId();
    const created = await osintPost(
      jsonReq("/api/v1/live/osint", "POST", headers, {
        platform: "X/Twitter",
        title: "Uji audit banjir Sleman",
        summary: "Ringkasan uji audit: banjir setinggi lutut di Sleman",
        locationText: "Sleman",
        hazardType: "banjir",
        lat: -7.7,
        lng: 110.4,
      })
    );
    expect(created.status).toBe(201);
    const incident = (await created.json()) as { incident: { id: string } };

    const del = await osintDelete(
      jsonReq(`/api/v1/live/osint?id=${encodeURIComponent(incident.incident.id)}`, "DELETE", headers)
    );
    expect(del.status).toBe(200);

    const rows = await auditRows(before);
    const createdRow = rows.find((r) => r.action === "osint.signal_created");
    const deletedRow = rows.find((r) => r.action === "osint.signal_deleted");
    expect(createdRow).toMatchObject({ entity_type: "osint_signal", entity_id: incident.incident.id, actor_role: "operator_diy" });
    expect(deletedRow).toMatchObject({ entity_type: "osint_signal", entity_id: incident.incident.id, actor_role: "operator_diy" });
    // Judul/ringkasan sinyal tidak disalin ke audit.
    expect(JSON.stringify(createdRow?.detail)).not.toContain("Uji audit banjir");
  });

  it("verifikasi koordinator sinyal Tier 3 ⇒ live.verification_confirmed", async () => {
    const headers = await liveSessionHeaders("operator_diy");
    const before = await maxAuditId();
    const res = await liveVerifyPost(
      jsonReq("/api/v1/live/verify", "POST", headers, { incidentId: "live_uji_2", sourceType: "BERITA", note: "dikonfirmasi tim" })
    );
    expect(res.status).toBe(200);
    const rows = (await auditRows(before)).filter((r) => r.action === "live.verification_confirmed");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entity_type: "live_incident", entity_id: "live_uji_2", actor_role: "operator_diy" });
    expect(rows[0].detail).toMatchObject({ sourceType: "BERITA", hasNote: true });
  });

  it("pengerahan QRD tertaut insiden Live ⇒ qrd.dispatch_approved; pengerahan Simulasi (peran demo) TIDAK menulis ke rantai Live", async () => {
    const before = await maxAuditId();
    const sim = await qrdDispatchPost(
      jsonReq("/api/v1/qrd/dispatch", "POST", { "x-mdis-role": "operator_diy" }, {
        scenarioKey: "gempa_bantul",
        unitIds: ["mdmc_pdm_bantul"],
        commsStatus: "sinyal_putus",
      })
    );
    expect(sim.status).toBe(201);
    expect((await auditRows(before)).filter((r) => r.action.startsWith("qrd."))).toHaveLength(0);

    const headers = await liveSessionHeaders("operator_diy");
    const live = await qrdDispatchPost(
      jsonReq("/api/v1/qrd/dispatch", "POST", headers, {
        scenarioKey: "gempa_bantul",
        unitIds: ["mdmc_pdm_bantul"],
        commsStatus: "sinyal_putus",
        incidentId: "live_uji_3",
      })
    );
    expect(live.status).toBe(201);
    const body = (await live.json()) as { dispatch: { id: string } };
    const rows = (await auditRows(before)).filter((r) => r.action === "qrd.dispatch_approved");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ entity_type: "qrd_dispatch", entity_id: body.dispatch.id, actor_role: "operator_diy" });
    expect(rows[0].detail).toMatchObject({ incidentId: "live_uji_3" });
  });

  it("laporan lapangan Live diajukan dan diverifikasi ⇒ field_report.submitted / field_report.verified (tanpa nama pelapor); laporan Simulasi tidak", async () => {
    const before = await maxAuditId();
    const simReport = await fieldPost(
      jsonReq("/api/v1/field", "POST", { "x-mdis-role": "relawan_sleman" }, {
        kalurahan: "Umbulharjo",
        kapanewon: "Cangkringan",
        kabupaten: "Sleman",
        hazardType: "lahar_dingin",
        reporterName: "Pelapor Simulasi (Fiktif)",
        reporterUnit: "PRM Umbulharjo",
        summary: "Air sungai keruh pekat membawa batu pasir di jembatan barat",
        severity: "tinggi",
      })
    );
    expect(simReport.status).toBe(201);
    expect((await auditRows(before)).filter((r) => r.action.startsWith("field_report."))).toHaveLength(0);

    const relawan = await liveSessionHeaders("relawan_sleman");
    const liveReport = await fieldPost(
      jsonReq("/api/v1/field", "POST", relawan, {
        mode: "live",
        kalurahan: "Wukirsari",
        kapanewon: "Imogiri",
        kabupaten: "Bantul",
        hazardType: "banjir",
        reporterName: PII_REPORTER,
        reporterUnit: "PRM Wukirsari",
        summary: "Genangan setinggi betis di jalan desa, warga mengungsi ke balai",
        severity: "sedang",
      })
    );
    expect(liveReport.status).toBe(201);
    const created = (await liveReport.json()) as { report: { id: string } };

    const koordinator = await liveSessionHeaders("koordinator_sleman");
    const verified = await fieldVerifyPost(
      jsonReq(`/api/v1/field/${created.report.id}/verify`, "POST", koordinator),
      { params: Promise.resolve({ id: created.report.id }) }
    );
    expect(verified.status).toBe(200);

    const rows = await auditRows(before);
    const submitted = rows.find((r) => r.action === "field_report.submitted");
    const verifiedRow = rows.find((r) => r.action === "field_report.verified");
    expect(submitted).toMatchObject({ entity_type: "field_report", entity_id: created.report.id, actor_role: "relawan_sleman" });
    expect(submitted?.detail).toMatchObject({ kabupaten: "Bantul", hazardType: "banjir" });
    expect(verifiedRow).toMatchObject({ entity_type: "field_report", entity_id: created.report.id, actor_role: "koordinator_sleman" });
    expect(JSON.stringify(rows)).not.toContain(PII_REPORTER);
  });

  it("laporan Live lewat /field-reports ⇒ field_report.submitted (satu kali; kiriman ulang idempoten tidak menggandakan)", async () => {
    const headers = await liveSessionHeaders("relawan_sleman");
    const before = await maxAuditId();
    const body = {
      mode: "live",
      clientTempId: "tmp-uji-audit-1",
      kalurahan: "Sidomulyo",
      kapanewon: "Pundong",
      kabupaten: "Bantul",
      hazardType: "banjir",
      reporterName: PII_REPORTER,
      reporterUnit: "PRM Sidomulyo",
      summary: "Luapan sungai merendam sawah dan jalan kampung sedalam semata kaki",
      severity: "sedang",
    };
    const first = await fieldReportsPost(jsonReq("/api/v1/field-reports", "POST", headers, body));
    expect(first.status).toBe(201);
    const second = await fieldReportsPost(jsonReq("/api/v1/field-reports", "POST", headers, body));
    expect(second.status).toBe(200); // dideduplikasi lewat clientTempId
    const rows = (await auditRows(before)).filter((r) => r.action === "field_report.submitted");
    expect(rows).toHaveLength(1);
  });
});

describe("N21-3 · isi audit bebas data pribadi dan rantai tetap utuh", () => {
  it("penugasan relawan: nama dan kontak tidak pernah masuk audit; rantai utuh", async () => {
    const headers = await liveSessionHeaders("operator_diy");
    const before = await maxAuditId();
    const res = await assignmentsPost(
      jsonReq("/api/v1/verification-assignments", "POST", headers, {
        incidentId: "live_uji_4",
        incidentTitle: "Banjir uji audit",
        regionName: "Sleman, DIY",
        hazardType: "banjir",
        assigneeName: PII_NAME,
        assigneeContact: PII_CONTACT,
        notes: `Hubungi ${PII_NAME} dahulu`,
      })
    );
    expect(res.status).toBe(201);

    const rows = await auditRows(before);
    expect(rows.some((r) => r.action === "verification_assignment.created")).toBe(true);
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain(PII_NAME);
    expect(dump).not.toContain("0812-0000-9999");

    const { db } = await getReadyOpsDb();
    expect(await verifyOpsAuditChain(db)).toMatchObject({ intact: true, firstBroken: null });
  });

  it("penghapusan tiket penugasan dan laporan Live tercatat (verification_assignment.deleted / field_report.deleted)", async () => {
    const headers = await liveSessionHeaders("operator_diy");
    const created = await assignmentsPost(
      jsonReq("/api/v1/verification-assignments", "POST", headers, {
        incidentId: "live_uji_6",
        incidentTitle: "Banjir uji hapus",
        regionName: "Bantul, DIY",
        hazardType: "banjir",
        assigneeName: PII_NAME,
      })
    );
    expect(created.status).toBe(201);
    const assignmentId = ((await created.json()) as { assignment: { id: string } }).assignment.id;

    const relawan = await liveSessionHeaders("relawan_sleman");
    const reportRes = await fieldPost(
      jsonReq("/api/v1/field", "POST", relawan, {
        mode: "live",
        kalurahan: "Parangtritis",
        kapanewon: "Kretek",
        kabupaten: "Bantul",
        hazardType: "gelombang_ekstrem",
        reporterName: PII_REPORTER,
        reporterUnit: "PRM Parangtritis",
        summary: "Gelombang tinggi menyapu warung pantai selatan sore ini",
        severity: "tinggi",
      })
    );
    expect(reportRes.status).toBe(201);
    const reportId = ((await reportRes.json()) as { report: { id: string } }).report.id;

    const before = await maxAuditId();
    const delAssignment = await assignmentDelete(
      jsonReq(`/api/v1/verification-assignments/${assignmentId}`, "DELETE", headers),
      { params: Promise.resolve({ id: assignmentId }) }
    );
    expect(delAssignment.status).toBe(200);
    const delReport = await fieldDelete(jsonReq(`/api/v1/field?id=${reportId}`, "DELETE", headers));
    expect(delReport.status).toBe(200);

    const rows = await auditRows(before);
    expect(rows.find((r) => r.action === "verification_assignment.deleted")).toMatchObject({
      entity_type: "verification_assignment",
      entity_id: assignmentId,
      actor_role: "operator_diy",
    });
    expect(rows.find((r) => r.action === "field_report.deleted")).toMatchObject({
      entity_type: "field_report",
      entity_id: reportId,
      actor_role: "operator_diy",
    });
    expect(JSON.stringify(rows)).not.toContain(PII_NAME);
    expect(JSON.stringify(rows)).not.toContain(PII_REPORTER);
  });

  it("setelah semua aksi di atas, rantai audit utuh dan seluruh baris berantai", async () => {
    const headers = await liveSessionHeaders("operator_diy");
    await statusPatch(
      jsonReq("/api/v1/live/incidents/live_uji_5/status", "PATCH", headers, { lifecycleStatus: "SELESAI_ARSIP" }),
      { params: Promise.resolve({ id: "live_uji_5" }) }
    );
    await liveVerifyPost(jsonReq("/api/v1/live/verify", "POST", headers, { incidentId: "live_uji_5", sourceType: "BERITA" }));
    const { db } = await getReadyOpsDb();
    const report = await verifyOpsAuditChain(db);
    expect(report.intact).toBe(true);
    expect(report.chainedRows).toBe(report.totalRows);
    expect(report.legacyUnchainedRows).toBe(0);
  });
});
