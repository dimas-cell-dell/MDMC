/**
 * N25-7 - persistensi riwayat dampak (puncak-sekarang) dan koreksi manusia pada `opsDb`. MODUL SISI-SERVER.
 *
 * Snapshot ditulis hanya bila penilaian berubah bermakna (selisih > 10% pada bidang mana pun, fase berganti, bidang
 * muncul/hilang, atau basis berganti), dengan `asOf`, daftar sumber, dan hash isi. Tidak pernah menyentuh `world_events`
 * atau `simDb` (I-6). Pembacaan/penulisan tahan galat: pemanggil di agregator membungkusnya try/catch (fail-open).
 */
import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { liveImpactCorrection, liveImpactSnapshot } from "@/db/schema";
import { appendIncidentTimelineEvent } from "@/lib/live/livePersistence";
import {
  IMPACT_FIELDS,
  type ImpactAssessment,
  type ImpactCorrection,
  type ImpactCorrectionAction,
  type ImpactCorrectionOriginal,
  type ImpactField,
  type ImpactPhase,
  type ImpactSnapshot,
  type ImpactValue,
} from "@/lib/live/impact/impactTypes";
import type { IncidentRecord } from "@/lib/types/incident";

export const MEANINGFUL_CHANGE_RATIO = 0.1;

const FIELD_SET: ReadonlySet<string> = new Set(IMPACT_FIELDS);

function entriesOf(fields: ImpactSnapshot["fields"]): Array<[ImpactField, ImpactValue]> {
  return (Object.entries(fields) as Array<[ImpactField, ImpactValue | undefined]>)
    .filter((entry): entry is [ImpactField, ImpactValue] => entry[1] !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Snapshot dari penilaian; `null` bila tidak ada satu pun angka. Fase = fase bidang dengan `asOf` terbaru. */
export function snapshotOf(assessment: ImpactAssessment | undefined): ImpactSnapshot | null {
  if (!assessment) return null;
  const entries = entriesOf(assessment.fields);
  if (entries.length === 0) return null;
  let asOf = "";
  let phase: ImpactPhase = "TAK_DIKETAHUI";
  for (const [, value] of entries) {
    if (value.asOf > asOf || (value.asOf === asOf && phase === "TAK_DIKETAHUI")) {
      asOf = value.asOf;
      phase = value.phase;
    }
  }
  return { asOf, phase, fields: assessment.fields };
}

/** Hash isi: fase + (bidang, basis, min, max). Tidak memuat keyakinan/asOf agar derau tidak menghasilkan snapshot baru. */
export function snapshotHash(snapshot: ImpactSnapshot): string {
  const canonical = `${snapshot.phase}|${entriesOf(snapshot.fields)
    .map(([field, value]) => `${field}:${value.basis}:${value.min}:${value.max}`)
    .join(";")}`;
  return createHash("sha256").update(canonical).digest("hex");
}

function relativeChange(previous: number, next: number): number {
  return Math.abs(next - previous) / Math.max(previous, 1);
}

export function isMeaningfulChange(previous: ImpactSnapshot | null, next: ImpactSnapshot): boolean {
  if (!previous) return true;
  if (previous.phase !== next.phase) return true;
  const keys = new Set<string>([...Object.keys(previous.fields), ...Object.keys(next.fields)]);
  for (const key of keys) {
    const before = previous.fields[key as ImpactField];
    const after = next.fields[key as ImpactField];
    if (!before || !after) return true;
    if (before.basis !== after.basis) return true;
    if (relativeChange(before.min, after.min) > MEANINGFUL_CHANGE_RATIO) return true;
    if (relativeChange(before.max, after.max) > MEANINGFUL_CHANGE_RATIO) return true;
  }
  return false;
}

function sourcesOf(snapshot: ImpactSnapshot): string[] {
  const names = new Set<string>();
  for (const [, value] of entriesOf(snapshot.fields)) for (const evidence of value.evidence) names.add(evidence.sourceName);
  return [...names].sort();
}

export interface StoredImpactSnapshot extends ImpactSnapshot {
  id: string;
  hash: string;
  sources: string[];
  createdAt: string;
}

function parseSnapshot(row: typeof liveImpactSnapshot.$inferSelect): StoredImpactSnapshot | null {
  try {
    const parsed = JSON.parse(row.snapshotJson) as ImpactSnapshot;
    const sources = JSON.parse(row.sourcesJson) as string[];
    return {
      id: row.id,
      asOf: row.asOf,
      phase: row.phase as ImpactPhase,
      fields: parsed.fields ?? {},
      hash: row.contentHash,
      sources: Array.isArray(sources) ? sources : [],
      createdAt: row.createdAt,
    };
  } catch {
    return null;
  }
}

/** Snapshot terbaru per insiden (satu kueri). */
async function latestByIncident(db: MdisDb, ids: readonly string[]): Promise<Map<string, StoredImpactSnapshot>> {
  const latest = new Map<string, StoredImpactSnapshot>();
  if (ids.length === 0) return latest;
  const rows = await db
    .select()
    .from(liveImpactSnapshot)
    .where(inArray(liveImpactSnapshot.incidentId, [...ids]))
    .orderBy(desc(liveImpactSnapshot.asOf), desc(liveImpactSnapshot.createdAt));
  for (const row of rows) {
    if (latest.has(row.incidentId)) continue;
    const parsed = parseSnapshot(row);
    if (parsed) latest.set(row.incidentId, parsed);
  }
  return latest;
}

export interface PersistImpactResult {
  written: number;
  skipped: number;
}

export async function persistImpactSnapshots(
  db: MdisDb,
  incidents: ReadonlyArray<Pick<IncidentRecord, "id" | "mode" | "impactAssessment">>,
  options: { nowIso: string }
): Promise<PersistImpactResult> {
  const live = incidents.filter((incident) => incident.mode === "live" && incident.impactAssessment);
  const previous = await latestByIncident(db, live.map((incident) => incident.id));
  let written = 0;
  let skipped = incidents.length - live.length;
  for (const incident of live) {
    const assessment = incident.impactAssessment as ImpactAssessment;
    const snapshot = snapshotOf(assessment);
    if (!snapshot || !isMeaningfulChange(previous.get(incident.id) ?? null, snapshot)) {
      skipped += 1;
      continue;
    }
    const hash = snapshotHash(snapshot);
    const id = `imp_${createHash("sha256").update(`${incident.id}|${hash}|${snapshot.asOf}`).digest("hex").slice(0, 16)}`;
    await db
      .insert(liveImpactSnapshot)
      .values({
        id,
        incidentId: incident.id,
        asOf: snapshot.asOf,
        phase: snapshot.phase,
        contentHash: hash,
        headlineBasis: assessment.headline.basis,
        sourcesJson: JSON.stringify(sourcesOf(snapshot)),
        snapshotJson: JSON.stringify({ asOf: snapshot.asOf, phase: snapshot.phase, fields: snapshot.fields }),
        createdAt: options.nowIso,
      })
      .onConflictDoNothing({ target: liveImpactSnapshot.id });
    await appendIncidentTimelineEvent(db, {
      incidentId: incident.id,
      eventType: "IMPACT_SNAPSHOT",
      sourceName: "Penilaian dampak (Internal MDMC usulan)",
      summary: `${assessment.headline.label}; fase ${snapshot.phase.toLowerCase().replace("_", " ")}; hash ${hash.slice(0, 8)}`.slice(0, 280),
      occurredAt: snapshot.asOf,
      dedupeKey: `impact|${hash}|${snapshot.asOf}`,
    });
    written += 1;
  }
  return { written, skipped };
}

export interface ImpactHistory {
  snapshots: StoredImpactSnapshot[];
  /** Puncak historis per bidang (nilai dengan batas atas tertinggi di seluruh snapshot). */
  peaks: Partial<Record<ImpactField, ImpactValue>>;
}

export async function loadImpactHistory(db: MdisDb, incidentId: string): Promise<ImpactHistory> {
  const rows = await db
    .select()
    .from(liveImpactSnapshot)
    .where(eq(liveImpactSnapshot.incidentId, incidentId))
    .orderBy(asc(liveImpactSnapshot.asOf), asc(liveImpactSnapshot.createdAt));
  const snapshots = rows.map(parseSnapshot).filter((item): item is StoredImpactSnapshot => item !== null);
  const peaks: Partial<Record<ImpactField, ImpactValue>> = {};
  for (const snapshot of snapshots) {
    for (const [field, value] of entriesOf(snapshot.fields)) {
      const current = peaks[field];
      if (!current || value.max > current.max) peaks[field] = value;
    }
  }
  return { snapshots, peaks };
}

export async function loadLatestSnapshot(db: MdisDb, incidentId: string): Promise<StoredImpactSnapshot | null> {
  return (await latestByIncident(db, [incidentId])).get(incidentId) ?? null;
}

// --- koreksi manusia -------------------------------------------------------------------------------------------------

function parseCorrection(row: typeof liveImpactCorrection.$inferSelect): ImpactCorrection | null {
  if (!FIELD_SET.has(row.field)) return null;
  let original: ImpactCorrectionOriginal | null = null;
  try {
    original = row.originalJson ? (JSON.parse(row.originalJson) as ImpactCorrectionOriginal) : null;
  } catch {
    original = null;
  }
  return {
    id: row.id,
    incidentId: row.incidentId,
    field: row.field as ImpactField,
    action: row.action as ImpactCorrectionAction,
    min: row.minValue,
    max: row.maxValue,
    reason: row.reason,
    actorRole: row.actorRole,
    at: row.createdAt,
    original,
  };
}

export interface RecordCorrectionInput {
  incidentId: string;
  field: ImpactField;
  action: ImpactCorrectionAction;
  min: number | null;
  max: number | null;
  reason: string;
  actorRole: string;
  actorUserId?: string | null;
  original: ImpactCorrectionOriginal | null;
  at: string;
}

export async function recordImpactCorrection(db: MdisDb, input: RecordCorrectionInput): Promise<ImpactCorrection> {
  const id = `ic_${createHash("sha256")
    .update(`${input.incidentId}|${input.field}|${input.action}|${input.at}|${input.actorUserId ?? input.actorRole}`)
    .digest("hex")
    .slice(0, 16)}`;
  await db
    .insert(liveImpactCorrection)
    .values({
      id,
      incidentId: input.incidentId,
      field: input.field,
      action: input.action,
      minValue: input.min,
      maxValue: input.max,
      reason: input.reason,
      actorRole: input.actorRole,
      actorUserId: input.actorUserId ?? null,
      originalJson: input.original ? JSON.stringify(input.original) : null,
      createdAt: input.at,
    })
    .onConflictDoNothing({ target: liveImpactCorrection.id });
  // Linimasa: hanya jenis dan bidang (tanpa teks alasan; baris linimasa tampil kepada semua pengguna).
  await appendIncidentTimelineEvent(db, {
    incidentId: input.incidentId,
    eventType: "IMPACT_CORRECTION",
    sourceName: "Koordinator MDMC (Internal MDMC usulan)",
    summary: `Angka ${input.field} ${input.action === "koreksi" ? "dikoreksi" : input.action === "setujui" ? "disetujui" : "ditolak"} koordinator MDMC`,
    occurredAt: input.at,
    dedupeKey: `impact-correction|${id}`,
  });
  return {
    id,
    incidentId: input.incidentId,
    field: input.field,
    action: input.action,
    min: input.min,
    max: input.max,
    reason: input.reason,
    actorRole: input.actorRole,
    at: input.at,
    original: input.original,
  };
}

export async function loadImpactCorrections(
  db: MdisDb,
  incidentIds: readonly string[]
): Promise<Map<string, ImpactCorrection[]>> {
  const byIncident = new Map<string, ImpactCorrection[]>();
  if (incidentIds.length === 0) return byIncident;
  const rows = await db
    .select()
    .from(liveImpactCorrection)
    .where(and(inArray(liveImpactCorrection.incidentId, [...incidentIds])))
    .orderBy(asc(liveImpactCorrection.createdAt), asc(liveImpactCorrection.id));
  for (const row of rows) {
    const parsed = parseCorrection(row);
    if (!parsed) continue;
    const list = byIncident.get(parsed.incidentId);
    if (list) list.push(parsed);
    else byIncident.set(parsed.incidentId, [parsed]);
  }
  return byIncident;
}
