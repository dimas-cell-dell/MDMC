/**
 * Penyimpanan notifikasi pengerahan QRD per unit. Satu implementasi untuk dua tabel terpisah (`unit_notices` di simDb,
 * `live_unit_notices` di opsDb) agar Live dan Simulasi tidak bercampur. Waktu selalu disuntikkan pemanggil (tanpa jam
 * sistem di sini).
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { LIVE_NOTICE_TABLE, SIM_NOTICE_TABLE } from "@/lib/notices/noticeDdl";
import {
  buildForwardDraft,
  forwardableChildren,
  NOTICE_LABEL,
  type NoticeChannel,
  type NoticeDraft,
  type NoticeOrg,
} from "@/lib/notices/noticePlan";

export type NoticeScope = "simulasi" | "live";
export type NoticeStatus = "baru" | "dibaca" | "dikonfirmasi" | "diteruskan";

export interface UnitNotice {
  id: string;
  dispatchId: string;
  incidentId: string | null;
  toUnitId: string;
  fromUnitId: string;
  channel: NoticeChannel;
  title: string;
  body: string;
  targetLabel: string;
  status: NoticeStatus;
  createdAt: string;
  createdByRole: string;
  readAt: string | null;
  ackAt: string | null;
  ackByRole: string | null;
  forwardedAt: string | null;
  parentNoticeId: string | null;
  internalLabel: typeof NOTICE_LABEL;
}

function tableOf(scope: NoticeScope) {
  return sql.identifier(scope === "live" ? LIVE_NOTICE_TABLE : SIM_NOTICE_TABLE);
}

const SELECT_COLUMNS = sql`id, dispatch_id AS dispatchId, incident_id AS incidentId, to_unit_id AS toUnitId,
  from_unit_id AS fromUnitId, channel, title, body, target_label AS targetLabel, status, created_at AS createdAt,
  created_by_role AS createdByRole, read_at AS readAt, ack_at AS ackAt, ack_by_role AS ackByRole,
  forwarded_at AS forwardedAt, parent_notice_id AS parentNoticeId`;

type RawRow = Omit<UnitNotice, "internalLabel">;

function toNotice(row: RawRow): UnitNotice {
  return { ...row, internalLabel: NOTICE_LABEL };
}

function noticeId(dispatchId: string, toUnitId: string, channel: string, parent: string | null): string {
  const hash = createHash("sha256").update(`${dispatchId}|${toUnitId}|${channel}|${parent ?? ""}`).digest("hex").slice(0, 12);
  return `ntc_${hash}`;
}

export interface CreateNoticesInput {
  dispatchId: string;
  incidentId: string | null;
  fromUnitId: string;
  createdAt: string;
  createdByRole: string;
  targetLabel: string;
  drafts: readonly NoticeDraft[];
  parentNoticeId?: string | null;
}

/** Idempoten per (pengerahan, unit, saluran, induk). Mengembalikan jumlah notifikasi BARU yang tersimpan. */
export async function createNotices(db: MdisDb, scope: NoticeScope, input: CreateNoticesInput): Promise<number> {
  const table = tableOf(scope);
  let created = 0;
  for (const draft of input.drafts) {
    const id = noticeId(input.dispatchId, draft.toUnitId, draft.channel, input.parentNoticeId ?? null);
    const result = await db.run(sql`INSERT OR IGNORE INTO ${table}
      (id, dispatch_id, incident_id, to_unit_id, from_unit_id, channel, title, body, target_label, status, created_at, created_by_role, parent_notice_id)
      VALUES (${id}, ${input.dispatchId}, ${input.incidentId}, ${draft.toUnitId}, ${input.fromUnitId}, ${draft.channel},
        ${draft.title}, ${draft.body}, ${input.targetLabel}, 'baru', ${input.createdAt}, ${input.createdByRole}, ${input.parentNoticeId ?? null})`);
    created += Number(result.rowsAffected ?? 0);
  }
  return created;
}

export async function listNoticesForUnit(
  db: MdisDb,
  scope: NoticeScope,
  unitId: string,
  options: { limit?: number } = {}
): Promise<{ notices: UnitNotice[]; unread: number }> {
  const table = tableOf(scope);
  const limit = Math.max(1, Math.min(options.limit ?? 100, 200));
  const rows = await db.all<RawRow>(
    sql`SELECT ${SELECT_COLUMNS} FROM ${table} WHERE to_unit_id = ${unitId} ORDER BY created_at DESC, id ASC LIMIT ${limit}`
  );
  const notices = rows.map(toNotice);
  return { notices, unread: notices.filter((n) => n.status === "baru").length };
}

async function getNotice(db: MdisDb, scope: NoticeScope, id: string): Promise<UnitNotice | null> {
  const rows = await db.all<RawRow>(sql`SELECT ${SELECT_COLUMNS} FROM ${tableOf(scope)} WHERE id = ${id} LIMIT 1`);
  return rows[0] ? toNotice(rows[0]) : null;
}

export type NoticeActionResult =
  | { ok: true; notice: UnitNotice }
  | { ok: false; httpStatus: 403 | 404 | 422; code: string; error: string };

export async function markNotice(
  db: MdisDb,
  scope: NoticeScope,
  input: { id: string; unitId: string; action: "dibaca" | "dikonfirmasi"; role: string; at: string }
): Promise<NoticeActionResult> {
  const notice = await getNotice(db, scope, input.id);
  if (!notice) return { ok: false, httpStatus: 404, code: "NOTICE_NOT_FOUND", error: "Notifikasi tidak ditemukan." };
  if (notice.toUnitId !== input.unitId) {
    return { ok: false, httpStatus: 403, code: "NOT_RECIPIENT", error: "Notifikasi ini bukan untuk unit akun Anda." };
  }
  const table = tableOf(scope);
  if (input.action === "dibaca") {
    if (notice.status === "baru") {
      await db.run(sql`UPDATE ${table} SET status = 'dibaca', read_at = ${input.at} WHERE id = ${input.id}`);
    }
  } else if (notice.status !== "dikonfirmasi") {
    await db.run(
      sql`UPDATE ${table} SET status = 'dikonfirmasi', read_at = COALESCE(read_at, ${input.at}), ack_at = ${input.at}, ack_by_role = ${input.role} WHERE id = ${input.id}`
    );
  }
  const updated = await getNotice(db, scope, input.id);
  return updated ? { ok: true, notice: updated } : { ok: false, httpStatus: 404, code: "NOTICE_NOT_FOUND", error: "Notifikasi tidak ditemukan." };
}

export type ForwardResult =
  | { ok: true; created: number; forwardedTo: string[] }
  | { ok: false; httpStatus: 403 | 404 | 422; code: string; error: string };

/**
 * Jalur Pimpinan: Pimpinan penerima meneruskan pemberitahuan ke anak langsungnya (PDM -> PCM -> PRM). Ini pemberitahuan
 * Pimpinan, bukan Instruksi; MDMC tidak pernah menjangkau PCM/PRM langsung.
 */
export async function forwardNotice(
  db: MdisDb,
  scope: NoticeScope,
  input: {
    noticeId: string;
    actorUnitId: string;
    actorRole: string;
    toUnitIds: readonly string[];
    at: string;
    orgs: readonly NoticeOrg[];
  }
): Promise<ForwardResult> {
  const notice = await getNotice(db, scope, input.noticeId);
  if (!notice) return { ok: false, httpStatus: 404, code: "NOTICE_NOT_FOUND", error: "Notifikasi tidak ditemukan." };
  if (notice.toUnitId !== input.actorUnitId) {
    return { ok: false, httpStatus: 403, code: "NOT_RECIPIENT", error: "Notifikasi ini bukan untuk unit akun Anda." };
  }
  if (notice.channel === "koordinasi") {
    return { ok: false, httpStatus: 422, code: "NOT_FORWARDABLE", error: "Koordinasi MDMC tidak diteruskan lewat Jalur Pimpinan." };
  }
  const orgMap = new Map(input.orgs.map((o) => [o.id, o]));
  const actorOrg = orgMap.get(input.actorUnitId);
  if (!actorOrg || actorOrg.orgType !== "pimpinan") {
    return { ok: false, httpStatus: 403, code: "NOT_PIMPINAN", error: "Hanya Pimpinan Persyarikatan yang dapat meneruskan lewat Jalur Pimpinan." };
  }
  const targets = [...new Set(input.toUnitIds)];
  if (targets.length === 0) {
    return { ok: false, httpStatus: 422, code: "NO_TARGET", error: "Pilih minimal satu unit tujuan." };
  }
  const allowed = new Set(forwardableChildren(input.orgs, input.actorUnitId).map((o) => o.id));
  const invalid = targets.filter((id) => !allowed.has(id));
  if (invalid.length > 0) {
    return {
      ok: false,
      httpStatus: 422,
      code: "NOT_DIRECT_CHILD",
      error: "Jalur Pimpinan hanya meneruskan ke anak langsung di pohon organisasi (PDM → PCM → PRM).",
    };
  }
  const drafts = targets.map((id) =>
    buildForwardDraft({ fromOrg: actorOrg, toOrg: orgMap.get(id) as NoticeOrg, targetLabel: notice.targetLabel })
  );
  const created = await createNotices(db, scope, {
    dispatchId: notice.dispatchId,
    incidentId: notice.incidentId,
    fromUnitId: input.actorUnitId,
    createdAt: input.at,
    createdByRole: input.actorRole,
    targetLabel: notice.targetLabel,
    drafts,
    parentNoticeId: notice.id,
  });
  await db.run(
    sql`UPDATE ${tableOf(scope)} SET status = 'diteruskan', read_at = COALESCE(read_at, ${input.at}), forwarded_at = ${input.at} WHERE id = ${notice.id}`
  );
  return { ok: true, created, forwardedTo: targets };
}

/** Mengosongkan notifikasi Simulasi (dipanggil world/reset). Hanya simDb. */
export async function clearSimNotices(db: MdisDb): Promise<void> {
  await db.run(sql`DELETE FROM ${sql.identifier(SIM_NOTICE_TABLE)}`);
}
