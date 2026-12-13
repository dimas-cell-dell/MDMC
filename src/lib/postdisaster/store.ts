import { randomUUID } from "node:crypto";
import type { MdisDb } from "@/db";
import { clientOfDb } from "@/lib/audit/opsAudit";
import {
  MAX_AAR_ACTIONS,
  MAX_RECOVERY_COST_IDR,
  MAX_TEXT_LENGTH,
  isRecoveryCategory,
  isRecoveryStatus,
  type AarAction,
  type AarRecord,
  type PostDisasterMode,
  type RecoveryCategory,
  type RecoveryItem,
  type RecoveryStatus,
} from "./types";

function tables(mode: PostDisasterMode): { aar: "sim_aar" | "live_aar"; recovery: "sim_recovery" | "live_recovery" } {
  return mode === "live" ? { aar: "live_aar", recovery: "live_recovery" } : { aar: "sim_aar", recovery: "sim_recovery" };
}

/** Penanggung jawab harus berupa JABATAN/unit (Aturan §4.8 — tanpa nama orang nyata). */
const JABATAN_PATTERN = /^(ketua|wakil|sekretaris|bendahara|koordinator|kepala|komandan|pimpinan|pengurus|penanggung jawab|operator|relawan|tim|unit|divisi|seksi|staf|lembaga|lazismu|mdmc|trc|posko|poskor)\b/i;

export function isValidOwnerTitle(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 3 && trimmed.length <= 120 && JABATAN_PATTERN.test(trimmed);
}

export const OWNER_TITLE_ERROR = "Penanggung jawab harus berupa jabatan/unit (mis. Ketua MDMC PDM Sleman), bukan nama orang.";

function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseActions(input: unknown): ParseResult<AarAction[]> {
  if (!Array.isArray(input)) return { ok: false, error: "Daftar tindakan perbaikan harus berupa larik." };
  if (input.length > MAX_AAR_ACTIONS) return { ok: false, error: `Maksimal ${MAX_AAR_ACTIONS} tindakan perbaikan.` };
  const actions: AarAction[] = [];
  for (const raw of input) {
    const item = (raw ?? {}) as Record<string, unknown>;
    const text = typeof item.text === "string" ? item.text.trim() : "";
    const ownerTitle = typeof item.ownerTitle === "string" ? item.ownerTitle.trim() : "";
    const ownerUnitRaw = typeof item.ownerUnit === "string" ? item.ownerUnit.trim() : "";
    if (text.length < 3 || text.length > 500) return { ok: false, error: "Uraian tindakan perbaikan wajib 3-500 karakter." };
    if (!isValidOwnerTitle(ownerTitle)) return { ok: false, error: OWNER_TITLE_ERROR };
    if (ownerUnitRaw.length > 80) return { ok: false, error: "Label unit penerima pengingat terlalu panjang." };
    if (!isIsoDate(item.dueDate)) return { ok: false, error: "Tenggat harus tanggal sah berformat YYYY-MM-DD." };
    const id = typeof item.id === "string" && /^act_[a-z0-9]{6,16}$/.test(item.id) ? item.id : `act_${randomUUID().slice(0, 8)}`;
    actions.push({ id, text, ownerTitle, ownerUnit: ownerUnitRaw || null, dueDate: item.dueDate, done: item.done === true });
  }
  return { ok: true, value: actions };
}

function cleanText(value: unknown): string | null {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > MAX_TEXT_LENGTH ? null : trimmed;
}

function rowToAar(row: Record<string, unknown>): AarRecord {
  let actions: AarAction[] = [];
  try {
    const parsed = JSON.parse(String(row.actions_json ?? "[]")) as unknown;
    const result = parseActions(parsed);
    if (result.ok) actions = result.value;
  } catch {
    actions = [];
  }
  return {
    incidentId: String(row.incident_id),
    incidentTitle: String(row.incident_title),
    hazard: String(row.hazard),
    closedAt: String(row.closed_at),
    planned: String(row.planned ?? ""),
    happened: String(row.happened ?? ""),
    gap: String(row.gap ?? ""),
    cause: String(row.cause ?? ""),
    actions,
    updatedByRole: String(row.updated_by_role),
    updatedAt: String(row.updated_at),
  };
}

export async function getAar(db: MdisDb, mode: PostDisasterMode, incidentId: string): Promise<AarRecord | null> {
  const t = tables(mode);
  const res = await clientOfDb(db).execute({ sql: `SELECT * FROM ${t.aar} WHERE incident_id = ?`, args: [incidentId] });
  return res.rows[0] ? rowToAar(res.rows[0] as unknown as Record<string, unknown>) : null;
}

export async function listAar(db: MdisDb, mode: PostDisasterMode): Promise<AarRecord[]> {
  const t = tables(mode);
  const res = await clientOfDb(db).execute(`SELECT * FROM ${t.aar} ORDER BY closed_at DESC, incident_id ASC`);
  return res.rows.map((row) => rowToAar(row as unknown as Record<string, unknown>));
}

export interface ClosedIncidentMeta {
  incidentId: string;
  title: string;
  hazard: string;
}

/** Membuka ruang kerja pascabencana (idempoten): baris AAR kosong dibuat sekali; pemanggilan ulang tidak menimpa isi. */
export async function openWorkspace(db: MdisDb, mode: PostDisasterMode, meta: ClosedIncidentMeta, actorRole: string, nowIso: string): Promise<{ record: AarRecord; created: boolean }> {
  const existing = await getAar(db, mode, meta.incidentId);
  if (existing) return { record: existing, created: false };
  const t = tables(mode);
  await clientOfDb(db).execute({
    sql: `INSERT OR IGNORE INTO ${t.aar} (incident_id, incident_title, hazard, closed_at, updated_by_role, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
    args: [meta.incidentId, meta.title.slice(0, 300), meta.hazard.slice(0, 60), nowIso, actorRole, nowIso],
  });
  const record = (await getAar(db, mode, meta.incidentId)) as AarRecord;
  return { record, created: true };
}

export interface AarFieldsInput {
  planned?: unknown;
  happened?: unknown;
  gap?: unknown;
  cause?: unknown;
  actions?: unknown;
}

export async function saveAar(db: MdisDb, mode: PostDisasterMode, incidentId: string, input: AarFieldsInput, actorRole: string, nowIso: string): Promise<ParseResult<AarRecord>> {
  const existing = await getAar(db, mode, incidentId);
  if (!existing) return { ok: false, error: "Ruang kerja pascabencana belum dibuka untuk insiden ini." };
  const planned = input.planned === undefined ? existing.planned : cleanText(input.planned);
  const happened = input.happened === undefined ? existing.happened : cleanText(input.happened);
  const gap = input.gap === undefined ? existing.gap : cleanText(input.gap);
  const cause = input.cause === undefined ? existing.cause : cleanText(input.cause);
  if (planned === null || happened === null || gap === null || cause === null) {
    return { ok: false, error: `Isian AAR harus teks maksimal ${MAX_TEXT_LENGTH} karakter.` };
  }
  let actions = existing.actions;
  if (input.actions !== undefined) {
    const parsed = parseActions(input.actions);
    if (!parsed.ok) return parsed;
    actions = parsed.value;
  }
  const t = tables(mode);
  await clientOfDb(db).execute({
    sql: `UPDATE ${t.aar} SET planned = ?, happened = ?, gap = ?, cause = ?, actions_json = ?, updated_by_role = ?, updated_at = ? WHERE incident_id = ?`,
    args: [planned, happened, gap, cause, JSON.stringify(actions), actorRole, nowIso, incidentId],
  });
  return { ok: true, value: (await getAar(db, mode, incidentId)) as AarRecord };
}

function rowToRecovery(row: Record<string, unknown>): RecoveryItem {
  const cost = row.estimated_cost_idr;
  return {
    id: String(row.id),
    incidentId: String(row.incident_id),
    category: row.category as RecoveryCategory,
    description: String(row.description),
    status: row.status as RecoveryStatus,
    estimatedCostIdr: cost === null || cost === undefined ? null : Number(cost),
    lazismuReference: row.lazismu_reference === null || row.lazismu_reference === undefined ? null : String(row.lazismu_reference),
    updatedByRole: String(row.updated_by_role),
    updatedAt: String(row.updated_at),
  };
}

export async function listRecovery(db: MdisDb, mode: PostDisasterMode, incidentId?: string): Promise<RecoveryItem[]> {
  const t = tables(mode);
  const res = incidentId
    ? await clientOfDb(db).execute({ sql: `SELECT * FROM ${t.recovery} WHERE incident_id = ? ORDER BY updated_at ASC, id ASC`, args: [incidentId] })
    : await clientOfDb(db).execute(`SELECT * FROM ${t.recovery} ORDER BY updated_at ASC, id ASC`);
  return res.rows.map((row) => rowToRecovery(row as unknown as Record<string, unknown>));
}

export interface RecoveryInput {
  id?: unknown;
  category?: unknown;
  description?: unknown;
  status?: unknown;
  estimatedCostIdr?: unknown;
  lazismuReference?: unknown;
}

export async function upsertRecovery(db: MdisDb, mode: PostDisasterMode, incidentId: string, input: RecoveryInput, actorRole: string, nowIso: string): Promise<ParseResult<RecoveryItem>> {
  if (!(await getAar(db, mode, incidentId))) return { ok: false, error: "Ruang kerja pascabencana belum dibuka untuk insiden ini." };
  if (!isRecoveryCategory(input.category)) return { ok: false, error: "Kategori rehabilitasi-rekonstruksi tidak sah." };
  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (description.length < 3 || description.length > 500) return { ok: false, error: "Uraian kebutuhan pemulihan wajib 3-500 karakter." };
  const status = input.status === undefined ? "rencana" : input.status;
  if (!isRecoveryStatus(status)) return { ok: false, error: "Status pemulihan tidak sah." };
  let cost: number | null = null;
  if (input.estimatedCostIdr !== undefined && input.estimatedCostIdr !== null && input.estimatedCostIdr !== "") {
    const n = Number(input.estimatedCostIdr);
    if (!Number.isInteger(n) || n < 0 || n > MAX_RECOVERY_COST_IDR) return { ok: false, error: `Perkiraan biaya harus bilangan bulat rupiah 0-${MAX_RECOVERY_COST_IDR}.` };
    cost = n;
  }
  let lazismu: string | null = null;
  if (typeof input.lazismuReference === "string" && input.lazismuReference.trim() !== "") {
    lazismu = input.lazismuReference.trim();
    if (lazismu.length > 120) return { ok: false, error: "Rujukan Lazismu maksimal 120 karakter." };
    if (/\d{8,}/.test(lazismu)) return { ok: false, error: "Jangan mengisi nomor rekening atau telepon pada rujukan Lazismu." };
  }
  const t = tables(mode);
  const client = clientOfDb(db);
  const id = typeof input.id === "string" && /^rec_[a-z0-9]{6,16}$/.test(input.id) ? input.id : null;
  if (id) {
    const found = await client.execute({ sql: `SELECT id FROM ${t.recovery} WHERE id = ? AND incident_id = ?`, args: [id, incidentId] });
    if (!found.rows[0]) return { ok: false, error: "Butir pemulihan tidak ditemukan pada insiden ini." };
    await client.execute({
      sql: `UPDATE ${t.recovery} SET category = ?, description = ?, status = ?, estimated_cost_idr = ?, lazismu_reference = ?, updated_by_role = ?, updated_at = ? WHERE id = ?`,
      args: [input.category, description, status, cost, lazismu, actorRole, nowIso, id],
    });
    return { ok: true, value: (await listRecovery(db, mode, incidentId)).find((row) => row.id === id) as RecoveryItem };
  }
  const newId = `rec_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  await client.execute({
    sql: `INSERT INTO ${t.recovery} (id, incident_id, category, description, status, estimated_cost_idr, lazismu_reference, updated_by_role, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [newId, incidentId, input.category, description, status, cost, lazismu, actorRole, nowIso],
  });
  return { ok: true, value: (await listRecovery(db, mode, incidentId)).find((row) => row.id === newId) as RecoveryItem };
}

/** Tindakan yang belum selesai dan lewat tenggat (`dueDate` < `todayIso` `YYYY-MM-DD`). */
export function overdueActions(actions: readonly AarAction[], todayIso: string): AarAction[] {
  return actions.filter((action) => !action.done && action.dueDate < todayIso);
}

export interface WorkspaceSummary {
  actionsTotal: number;
  actionsOpen: number;
  actionsOverdue: number;
  recoveryTotal: number;
  recoveryDone: number;
}

export function summarizeWorkspace(aar: AarRecord, recovery: readonly RecoveryItem[], todayIso: string): WorkspaceSummary {
  return {
    actionsTotal: aar.actions.length,
    actionsOpen: aar.actions.filter((a) => !a.done).length,
    actionsOverdue: overdueActions(aar.actions, todayIso).length,
    recoveryTotal: recovery.length,
    recoveryDone: recovery.filter((r) => r.status === "selesai").length,
  };
}