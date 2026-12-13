import type { MdisDb } from "@/db";
import { clientOfDb } from "@/lib/audit/opsAudit";
import type {
  ExtractedItem,
  MeetingItemFlag,
  MeetingItemRecord,
  MeetingItemStatus,
  MeetingItemType,
  MeetingMode,
  MeetingRecord,
  MeetingSource,
} from "./types";

function tables(mode: MeetingMode): { meeting: "sim_meeting" | "live_meeting"; item: "sim_meeting_item" | "live_meeting_item" } {
  return mode === "live" ? { meeting: "live_meeting", item: "live_meeting_item" } : { meeting: "sim_meeting", item: "sim_meeting_item" };
}

function rowToMeeting(row: Record<string, unknown>): MeetingRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    source: String(row.source) as MeetingSource,
    textHash: String(row.text_hash),
    charCount: Number(row.char_count),
    meetingDate: String(row.meeting_date),
    skippedCount: Number(row.skipped_count),
    createdByRole: String(row.created_by_role),
    createdAt: String(row.created_at),
  };
}

function nullableString(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function rowToItem(row: Record<string, unknown>): MeetingItemRecord {
  return {
    id: String(row.id),
    meetingId: String(row.meeting_id),
    seq: Number(row.seq),
    type: String(row.type) as MeetingItemType,
    text: String(row.text),
    ownerTitle: nullableString(row.owner_title),
    ownerUnit: nullableString(row.owner_unit),
    dueDate: nullableString(row.due_date),
    flag: nullableString(row.flag) as MeetingItemFlag | null,
    status: String(row.status) as MeetingItemStatus,
    ratifiedByRole: nullableString(row.ratified_by_role),
    ratifiedAt: nullableString(row.ratified_at),
    done: Number(row.done) === 1,
    dispatchedKind: nullableString(row.dispatched_kind),
    dispatchedAt: nullableString(row.dispatched_at),
  };
}

export interface SaveMeetingInput {
  meeting: MeetingRecord;
  items: Array<ExtractedItem & { id: string }>;
}

/** Idempoten: rapat dengan id yang sama tidak ditimpa (status pengesahan dipertahankan). */
export async function saveMeeting(db: MdisDb, mode: MeetingMode, input: SaveMeetingInput): Promise<{ created: boolean }> {
  const t = tables(mode);
  const client = clientOfDb(db);
  const m = input.meeting;
  const inserted = await client.execute({
    sql: `INSERT OR IGNORE INTO ${t.meeting} (id, title, source, text_hash, char_count, meeting_date, skipped_count, created_by_role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [m.id, m.title, m.source, m.textHash, m.charCount, m.meetingDate, m.skippedCount, m.createdByRole, m.createdAt],
  });
  if (inserted.rowsAffected === 0) return { created: false };
  for (const item of input.items) {
    await client.execute({
      sql: `INSERT OR IGNORE INTO ${t.item} (id, meeting_id, seq, type, text, owner_title, owner_unit, due_date, flag) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [item.id, m.id, item.seq, item.type, item.text, item.ownerTitle, item.ownerUnit, item.dueDate, item.flag],
    });
  }
  return { created: true };
}

export async function getMeeting(db: MdisDb, mode: MeetingMode, id: string): Promise<{ meeting: MeetingRecord; items: MeetingItemRecord[] } | null> {
  const t = tables(mode);
  const client = clientOfDb(db);
  const res = await client.execute({ sql: `SELECT * FROM ${t.meeting} WHERE id = ?`, args: [id] });
  if (!res.rows[0]) return null;
  const items = await client.execute({ sql: `SELECT * FROM ${t.item} WHERE meeting_id = ? ORDER BY seq ASC`, args: [id] });
  return {
    meeting: rowToMeeting(res.rows[0] as unknown as Record<string, unknown>),
    items: items.rows.map((row) => rowToItem(row as unknown as Record<string, unknown>)),
  };
}

export interface MeetingSummary extends MeetingRecord {
  itemCount: number;
  ratifiedCount: number;
  openActionCount: number;
}

export async function listMeetings(db: MdisDb, mode: MeetingMode): Promise<MeetingSummary[]> {
  const t = tables(mode);
  const res = await clientOfDb(db).execute(
    `SELECT m.*,
       (SELECT COUNT(*) FROM ${t.item} i WHERE i.meeting_id = m.id) AS item_count,
       (SELECT COUNT(*) FROM ${t.item} i WHERE i.meeting_id = m.id AND i.status = 'DISAHKAN') AS ratified_count,
       (SELECT COUNT(*) FROM ${t.item} i WHERE i.meeting_id = m.id AND i.status = 'DISAHKAN' AND i.done = 0 AND i.type = 'tindak_lanjut') AS open_count
     FROM ${t.meeting} m ORDER BY m.created_at DESC, m.id ASC LIMIT 200`
  );
  return res.rows.map((row) => {
    const r = row as unknown as Record<string, unknown>;
    return { ...rowToMeeting(r), itemCount: Number(r.item_count), ratifiedCount: Number(r.ratified_count), openActionCount: Number(r.open_count) };
  });
}

export async function getItem(db: MdisDb, mode: MeetingMode, meetingId: string, itemId: string): Promise<MeetingItemRecord | null> {
  const t = tables(mode);
  const res = await clientOfDb(db).execute({ sql: `SELECT * FROM ${t.item} WHERE id = ? AND meeting_id = ?`, args: [itemId, meetingId] });
  return res.rows[0] ? rowToItem(res.rows[0] as unknown as Record<string, unknown>) : null;
}

export async function ratifyItemRow(db: MdisDb, mode: MeetingMode, itemId: string, actorRole: string, nowIso: string): Promise<void> {
  const t = tables(mode);
  await clientOfDb(db).execute({
    sql: `UPDATE ${t.item} SET status = 'DISAHKAN', ratified_by_role = ?, ratified_at = ? WHERE id = ? AND status = 'USULAN'`,
    args: [actorRole, nowIso, itemId],
  });
}

export async function setItemDone(db: MdisDb, mode: MeetingMode, itemId: string, done: boolean): Promise<void> {
  const t = tables(mode);
  await clientOfDb(db).execute({ sql: `UPDATE ${t.item} SET done = ? WHERE id = ?`, args: [done ? 1 : 0, itemId] });
}

export async function markDispatched(db: MdisDb, mode: MeetingMode, itemId: string, kind: string, nowIso: string): Promise<void> {
  const t = tables(mode);
  await clientOfDb(db).execute({ sql: `UPDATE ${t.item} SET dispatched_kind = ?, dispatched_at = ? WHERE id = ?`, args: [kind, nowIso, itemId] });
}

export interface OpenFollowUp {
  itemId: string;
  meetingId: string;
  meetingTitle: string;
  text: string;
  ownerTitle: string | null;
  ownerUnit: string | null;
  dueDate: string | null;
}

/** Tindak lanjut yang sudah DISAHKAN dan belum selesai (butir USULAN tidak berlaku). */
export async function listOpenFollowUps(db: MdisDb, mode: MeetingMode): Promise<OpenFollowUp[]> {
  const t = tables(mode);
  const res = await clientOfDb(db).execute(
    `SELECT i.id, i.meeting_id, m.title, i.text, i.owner_title, i.owner_unit, i.due_date
     FROM ${t.item} i JOIN ${t.meeting} m ON m.id = i.meeting_id
     WHERE i.status = 'DISAHKAN' AND i.done = 0 AND i.type = 'tindak_lanjut' AND i.flag IS NULL
     ORDER BY COALESCE(i.due_date, '9999-12-31') ASC, i.id ASC LIMIT 200`
  );
  return res.rows.map((row) => {
    const r = row as unknown as Record<string, unknown>;
    return {
      itemId: String(r.id),
      meetingId: String(r.meeting_id),
      meetingTitle: String(r.title),
      text: String(r.text),
      ownerTitle: nullableString(r.owner_title),
      ownerUnit: nullableString(r.owner_unit),
      dueDate: nullableString(r.due_date),
    };
  });
}
