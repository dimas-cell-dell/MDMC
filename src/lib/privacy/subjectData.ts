/**
 * N21-3 — ekspor dan hapus data pribadi atas permintaan subjek data (hak akses & penghapusan).
 *
 * Pemanggil (rute `/api/v1/privacy/*`) WAJIB sudah memastikan peran `admin_pusat` dengan sesi login nyata. Setiap
 * ekspor/hapus nyata tercatat di rantai audit hanya dengan pengenal PSEUDONIM subjek + hitungan + id akun pelaksana;
 * nama/kontak tidak pernah masuk audit. Hapus = anonimisasi (lihat `anonymize.ts`), bukan penghapusan baris audit.
 *
 * Pencocokan subjek tanpa akun ("relawan") memakai nama (tak peka huruf) ATAU kontak persis; dua orang bernama sama
 * akan ikut tercakup — gunakan `dryRun` dan baca hitungannya sebelum menghapus.
 */
import { createHmac } from "node:crypto";
import type { MdisDb } from "@/db";
import { appendOpsAudit, clientOfDb } from "@/lib/audit/opsAudit";
import {
  ANONYMOUS_ASSIGNEE_NAME,
  ANONYMOUS_REPORTER_NAME,
  anonymizeAssignmentById,
  anonymizeUserById,
  countOtherActiveAdmins,
} from "./anonymize";
import { listConsents } from "./consent";

export type SubjectSelector =
  | { kind: "pengguna"; userId: string }
  | { kind: "relawan"; name?: string; contact?: string };

export interface SubjectActor {
  actorRole: string;
  actorUserId?: string | null;
}

export interface SubjectDbs {
  sim: MdisDb;
  ops: MdisDb;
}

export type SubjectErrorCode = "INVALID_SUBJECT" | "NOT_FOUND" | "LAST_ADMIN";

export type SubjectExportResult =
  | { ok: true; subjectRef: string; counts: Record<string, number>; data: Record<string, unknown> }
  | { ok: false; code: SubjectErrorCode; error: string };

export type SubjectEraseResult =
  | { ok: true; dryRun: boolean; subjectRef: string; counts: Record<string, number> }
  | { ok: false; code: SubjectErrorCode; error: string };

const USER_ID_PATTERN = /^usr_[A-Za-z0-9][A-Za-z0-9-]{3,70}$/;
const MIN_NAME_LENGTH = 3;
const MIN_CONTACT_LENGTH = 6;
const AUDIT_TRAIL_LIMIT = 1000;

function normalizeName(value: string | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeContact(value: string | undefined): string {
  return (value ?? "").trim();
}

/** Pengenal pseudonim subjek untuk audit: id akun apa adanya, atau HMAC terpotong dari nama/kontak ternormalisasi. */
export function pseudonymizeSubject(subject: SubjectSelector): string {
  if (subject.kind === "pengguna") return subject.userId;
  const key = process.env.MDIS_SESSION_SECRET || "mdis-privacy-subject-ref";
  const material = `n:${normalizeName(subject.name)}|c:${normalizeContact(subject.contact)}`;
  return `subj_${createHmac("sha256", key).update(material).digest("hex").slice(0, 16)}`;
}

interface ResolvedRelawan {
  name: string | null;
  contact: string | null;
}

function resolveRelawan(subject: { name?: string; contact?: string }): ResolvedRelawan | null {
  const name = normalizeName(subject.name);
  const contact = normalizeContact(subject.contact);
  const labels = [ANONYMOUS_ASSIGNEE_NAME, ANONYMOUS_REPORTER_NAME].map((l) => l.toLowerCase());
  const nameOk = name.length >= MIN_NAME_LENGTH && !labels.includes(name);
  const contactOk = contact.length >= MIN_CONTACT_LENGTH;
  if (!nameOk && !contactOk) return null;
  return { name: nameOk ? name : null, contact: contactOk ? contact : null };
}

const INVALID_RELAWAN = {
  ok: false as const,
  code: "INVALID_SUBJECT" as const,
  error: `Isi nama (min. ${MIN_NAME_LENGTH} karakter) dan/atau kontak (min. ${MIN_CONTACT_LENGTH} karakter) subjek.`,
};
const INVALID_USER = {
  ok: false as const,
  code: "INVALID_SUBJECT" as const,
  error: "Id pengguna harus berbentuk usr_… yang sah.",
};

function assignmentMatch(r: ResolvedRelawan): { where: string; args: string[] } {
  const parts: string[] = [];
  const args: string[] = [];
  if (r.name) {
    parts.push("lower(assignee_name) = ?");
    args.push(r.name);
  }
  if (r.contact) {
    parts.push("assignee_contact = ?");
    args.push(r.contact);
  }
  return { where: parts.join(" OR "), args };
}

async function relawanAssignmentIds(ops: ReturnType<typeof clientOfDb>, r: ResolvedRelawan): Promise<string[]> {
  const m = assignmentMatch(r);
  const res = await ops.execute({ sql: `SELECT id FROM verification_assignments WHERE ${m.where} ORDER BY created_at`, args: m.args });
  return res.rows.map((row) => String(row.id));
}

async function auditSubjectAction(
  dbs: SubjectDbs,
  action: "privacy.export" | "privacy.erase",
  subject: SubjectSelector,
  subjectRef: string,
  counts: Record<string, number>,
  actor: SubjectActor,
  now: Date
): Promise<void> {
  await appendOpsAudit(dbs.ops, {
    at: now.toISOString(),
    actorRole: actor.actorRole,
    action,
    entityType: "data_subject",
    entityId: subjectRef,
    detail: { subjectKind: subject.kind, counts, ...(actor.actorUserId ? { actorUserId: actor.actorUserId } : {}) },
  });
}

export async function exportSubjectData(
  dbs: SubjectDbs,
  subject: SubjectSelector,
  actor: SubjectActor,
  now: Date
): Promise<SubjectExportResult> {
  const ops = clientOfDb(dbs.ops);
  const sim = clientOfDb(dbs.sim);
  let counts: Record<string, number>;
  let data: Record<string, unknown>;

  if (subject.kind === "pengguna") {
    if (!USER_ID_PATTERN.test(subject.userId)) return INVALID_USER;
    const found = await ops.execute({
      sql: `SELECT id, username, display_name, role_id, org_unit_id, status, created_at, created_by, last_login_at FROM users WHERE id = ?`,
      args: [subject.userId],
    });
    const u = found.rows[0];
    if (!u) return { ok: false, code: "NOT_FOUND", error: "Pengguna tidak ditemukan." };
    const consents = await listConsents(dbs.ops, subject.userId);
    const trail = await ops.execute({
      sql: `SELECT occurred_at, action, entity_type, entity_id FROM audit_logs_ops WHERE detail_json LIKE ? ORDER BY id LIMIT ${AUDIT_TRAIL_LIMIT}`,
      args: [`%"actorUserId":"${subject.userId}"%`],
    });
    const auditTrail = trail.rows.map((r) => ({
      occurredAt: String(r.occurred_at),
      action: String(r.action),
      entityType: String(r.entity_type),
      entityId: String(r.entity_id),
    }));
    data = {
      user: {
        id: String(u.id),
        username: String(u.username),
        displayName: String(u.display_name),
        roleId: String(u.role_id),
        orgUnitId: String(u.org_unit_id),
        status: String(u.status),
        createdAt: String(u.created_at),
        createdBy: String(u.created_by),
        lastLoginAt: u.last_login_at === null ? null : String(u.last_login_at),
      },
      consents,
      auditTrail,
    };
    counts = { users: 1, consents: consents.length, auditEntries: auditTrail.length };
  } else {
    const r = resolveRelawan(subject);
    if (!r) return INVALID_RELAWAN;
    const m = assignmentMatch(r);
    const rows = await ops.execute({
      sql: `SELECT id, incident_id, region_name, assigned_unit, assignee_name, assignee_contact, notes, status, created_at, updated_at
            FROM verification_assignments WHERE ${m.where} ORDER BY created_at`,
      args: m.args,
    });
    const assignments = rows.rows.map((x) => ({
      id: String(x.id),
      incidentId: String(x.incident_id),
      regionName: String(x.region_name),
      assignedUnit: String(x.assigned_unit),
      assigneeName: String(x.assignee_name),
      assigneeContact: x.assignee_contact === null ? null : String(x.assignee_contact),
      notes: x.notes === null ? null : String(x.notes),
      status: String(x.status),
      createdAt: String(x.created_at),
      updatedAt: String(x.updated_at),
    }));
    const fieldReports = r.name
      ? (
          await sim.execute({
            sql: `SELECT id, kalurahan, kabupaten, hazard_type, reporter_name, reporter_unit, summary, severity, status
                  FROM field_reports WHERE data_status = 'LIVE' AND lower(reporter_name) = ? ORDER BY id`,
            args: [r.name],
          })
        ).rows.map((x) => ({
          id: String(x.id),
          kalurahan: String(x.kalurahan),
          kabupaten: String(x.kabupaten),
          hazardType: String(x.hazard_type),
          reporterName: String(x.reporter_name),
          reporterUnit: String(x.reporter_unit),
          summary: String(x.summary),
          severity: String(x.severity),
          status: String(x.status),
        }))
      : [];
    data = { assignments, fieldReports };
    counts = { assignments: assignments.length, fieldReports: fieldReports.length };
  }

  const subjectRef = pseudonymizeSubject(subject);
  await auditSubjectAction(dbs, "privacy.export", subject, subjectRef, counts, actor, now);
  return { ok: true, subjectRef, counts, data };
}

export async function eraseSubjectData(
  dbs: SubjectDbs,
  subject: SubjectSelector,
  actor: SubjectActor,
  now: Date,
  options: { dryRun: boolean }
): Promise<SubjectEraseResult> {
  const ops = clientOfDb(dbs.ops);
  const sim = clientOfDb(dbs.sim);
  const { dryRun } = options;
  const nowIso = now.toISOString();
  let counts: Record<string, number>;

  if (subject.kind === "pengguna") {
    if (!USER_ID_PATTERN.test(subject.userId)) return INVALID_USER;
    const found = await ops.execute({ sql: `SELECT role_id, status FROM users WHERE id = ?`, args: [subject.userId] });
    const u = found.rows[0];
    if (!u) return { ok: false, code: "NOT_FOUND", error: "Pengguna tidak ditemukan." };
    if (String(u.role_id) === "admin_pusat" && String(u.status) === "aktif") {
      if ((await countOtherActiveAdmins(ops, [subject.userId])) === 0) {
        return {
          ok: false,
          code: "LAST_ADMIN",
          error: "Akun admin_pusat aktif terakhir tidak boleh dihapus; buat/aktifkan admin lain terlebih dahulu.",
        };
      }
    }
    const result = await anonymizeUserById(ops, subject.userId, nowIso, dryRun);
    counts = { users: result.changed ? 1 : 0, sessions: result.sessions, consents: result.consents };
  } else {
    const r = resolveRelawan(subject);
    if (!r) return INVALID_RELAWAN;
    let assignments = 0;
    let timelineRows = 0;
    for (const id of await relawanAssignmentIds(ops, r)) {
      const result = await anonymizeAssignmentById(ops, id, dryRun);
      if (result.changed) assignments += 1;
      timelineRows += result.timelineRows;
    }
    let fieldReports = 0;
    if (r.name) {
      const where = `data_status = 'LIVE' AND lower(reporter_name) = ?`;
      if (dryRun) {
        fieldReports = Number((await sim.execute({ sql: `SELECT COUNT(*) AS n FROM field_reports WHERE ${where}`, args: [r.name] })).rows[0].n);
      } else {
        fieldReports = (
          await sim.execute({ sql: `UPDATE field_reports SET reporter_name = ? WHERE ${where}`, args: [ANONYMOUS_REPORTER_NAME, r.name] })
        ).rowsAffected;
      }
    }
    counts = { assignments, timelineRows, fieldReports };
  }

  const subjectRef = pseudonymizeSubject(subject);
  if (!dryRun) await auditSubjectAction(dbs, "privacy.erase", subject, subjectRef, counts, actor, now);
  return { ok: true, dryRun, subjectRef, counts };
}
