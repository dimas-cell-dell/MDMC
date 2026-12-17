/**
 * N22-2 - layanan fase pascabencana: gerbang pembukaan ruang kerja per mode, daftar kandidat, arsip dengan filter,
 * dan penyaji ringkasan. Simulasi dan Live disimpan di tabel terpisah (`sim_*` di simDb, `live_*` di opsDb).
 */
import type { MdisDb } from "@/db";
import { clientOfDb } from "@/lib/audit/opsAudit";
import { buildAllSimulationIncidentsWithCases } from "@/lib/engines/syntheticCases";
import { readCoordinatorLifecycleOverride } from "@/lib/live/lifecycleOverride";
import { getWorldState } from "@/lib/world/clock";
import { getAar, listAar, listRecovery, openWorkspace, overdueActions, summarizeWorkspace, type ClosedIncidentMeta, type WorkspaceSummary } from "./store";
import type { AarRecord, PostDisasterMode, RecoveryItem } from "./types";

export type GateResult =
  | { ok: true; meta: ClosedIncidentMeta }
  | { ok: false; code: "NOT_FOUND" | "NOT_CLOSED"; error: string };

export const NOT_CLOSED_MESSAGE = "Insiden Live ini belum ditandai Selesai/Arsip oleh koordinator; ruang kerja pascabencana belum dapat dibuka.";
export const NOT_FOUND_MESSAGE = "Insiden tidak ditemukan pada mode ini.";

export function normalizeMode(raw: string | null | undefined): PostDisasterMode {
  return raw === "live" ? "live" : "simulation";
}

/** Gerbang pembukaan ruang kerja. Simulasi: insiden preset yang ada pada dunia; Live: wajib berstatus SELESAI_ARSIP. */
export async function gateIncident(mode: PostDisasterMode, dbs: { sim: MdisDb; ops: MdisDb }, incidentId: string): Promise<GateResult> {
  if (mode === "simulation") {
    const state = await getWorldState(dbs.sim);
    const found = buildAllSimulationIncidentsWithCases(state.currentTime, state.seed).find((incident) => incident.id === incidentId);
    if (!found) return { ok: false, code: "NOT_FOUND", error: NOT_FOUND_MESSAGE };
    return { ok: true, meta: { incidentId: found.id, title: found.title, hazard: found.hazard } };
  }
  const res = await clientOfDb(dbs.ops).execute({ sql: "SELECT id, title, hazard_type, lifecycle_status FROM live_incidents WHERE id = ?", args: [incidentId] });
  const row = res.rows[0];
  if (!row) return { ok: false, code: "NOT_FOUND", error: NOT_FOUND_MESSAGE };
  const override = await readCoordinatorLifecycleOverride(dbs.ops, incidentId);
  const status = override ? override.lifecycleStatus : String(row.lifecycle_status);
  if (status !== "SELESAI_ARSIP") return { ok: false, code: "NOT_CLOSED", error: NOT_CLOSED_MESSAGE };
  return { ok: true, meta: { incidentId: String(row.id), title: String(row.title), hazard: String(row.hazard_type) } };
}

export async function nowIsoFor(mode: PostDisasterMode, sim: MdisDb): Promise<string> {
  if (mode === "simulation") return (await getWorldState(sim)).currentTime;
  return new Date().toISOString();
}

/** Tanggal acuan (`YYYY-MM-DD`) untuk menilai tenggat: jam dunia pada Simulasi, jam nyata pada Live. */
export function todayOf(nowIso: string): string {
  return nowIso.slice(0, 10);
}

export async function openIncidentWorkspace(mode: PostDisasterMode, dbs: { sim: MdisDb; ops: MdisDb }, incidentId: string, actorRole: string) {
  const gate = await gateIncident(mode, dbs, incidentId);
  if (!gate.ok) return gate;
  const target = mode === "live" ? dbs.ops : dbs.sim;
  const nowIso = await nowIsoFor(mode, dbs.sim);
  const opened = await openWorkspace(target, mode, gate.meta, actorRole, nowIso);
  return { ok: true as const, ...opened, meta: gate.meta };
}

export interface Candidate {
  incidentId: string;
  title: string;
  hazard: string;
  opened: boolean;
}

/** Insiden yang dapat dibuka ruang kerjanya: seluruh insiden preset (Simulasi) / insiden Live berstatus Selesai-Arsip. */
export async function listCandidates(mode: PostDisasterMode, dbs: { sim: MdisDb; ops: MdisDb }): Promise<Candidate[]> {
  const target = mode === "live" ? dbs.ops : dbs.sim;
  const openedIds = new Set((await listAar(target, mode)).map((aar) => aar.incidentId));
  if (mode === "simulation") {
    const state = await getWorldState(dbs.sim);
    return buildAllSimulationIncidentsWithCases(state.currentTime, state.seed).map((incident) => ({
      incidentId: incident.id,
      title: incident.title,
      hazard: incident.hazard,
      opened: openedIds.has(incident.id),
    }));
  }
  const res = await clientOfDb(dbs.ops).execute("SELECT id, title, hazard_type, lifecycle_status FROM live_incidents ORDER BY id LIMIT 500");
  const out: Candidate[] = [];
  for (const row of res.rows) {
    const id = String(row.id);
    const override = await readCoordinatorLifecycleOverride(dbs.ops, id);
    const status = override ? override.lifecycleStatus : String(row.lifecycle_status);
    if (status === "SELESAI_ARSIP") out.push({ incidentId: id, title: String(row.title), hazard: String(row.hazard_type), opened: openedIds.has(id) });
  }
  return out;
}

export interface ArchiveEntry {
  incidentId: string;
  title: string;
  hazard: string;
  closedAt: string;
  updatedAt: string;
  summary: WorkspaceSummary;
}

export interface ArchiveFilter {
  q?: string;
  hazard?: string;
  /** `YYYY-MM-DD` inklusif. */
  from?: string;
  to?: string;
}

export function filterArchive(entries: readonly ArchiveEntry[], filter: ArchiveFilter): ArchiveEntry[] {
  const q = filter.q?.trim().toLowerCase() ?? "";
  return entries.filter((entry) => {
    if (q && !`${entry.title} ${entry.hazard}`.toLowerCase().includes(q)) return false;
    if (filter.hazard && filter.hazard !== "all" && entry.hazard !== filter.hazard) return false;
    const day = entry.closedAt.slice(0, 10);
    if (filter.from && day < filter.from) return false;
    if (filter.to && day > filter.to) return false;
    return true;
  });
}

export async function listArchive(mode: PostDisasterMode, dbs: { sim: MdisDb; ops: MdisDb }, nowIso: string, filter: ArchiveFilter = {}): Promise<ArchiveEntry[]> {
  const target = mode === "live" ? dbs.ops : dbs.sim;
  const today = todayOf(nowIso);
  const aars = await listAar(target, mode);
  const recovery = await listRecovery(target, mode);
  const entries = aars.map((aar) => ({
    incidentId: aar.incidentId,
    title: aar.incidentTitle,
    hazard: aar.hazard,
    closedAt: aar.closedAt,
    updatedAt: aar.updatedAt,
    summary: summarizeWorkspace(aar, recovery.filter((item) => item.incidentId === aar.incidentId), today),
  }));
  return filterArchive(entries, filter);
}

export interface OverdueFollowUp {
  incidentId: string;
  incidentTitle: string;
  actionId: string;
  text: string;
  ownerTitle: string;
  dueDate: string;
}

export async function listOverdueFollowUps(mode: PostDisasterMode, dbs: { sim: MdisDb; ops: MdisDb }, nowIso: string): Promise<OverdueFollowUp[]> {
  const target = mode === "live" ? dbs.ops : dbs.sim;
  const today = todayOf(nowIso);
  const out: OverdueFollowUp[] = [];
  for (const aar of await listAar(target, mode)) {
    for (const action of overdueActions(aar.actions, today)) {
      out.push({ incidentId: aar.incidentId, incidentTitle: aar.incidentTitle, actionId: action.id, text: action.text, ownerTitle: action.ownerTitle, dueDate: action.dueDate });
    }
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.actionId.localeCompare(b.actionId));
}

export interface Workspace {
  mode: PostDisasterMode;
  aar: AarRecord;
  recovery: RecoveryItem[];
  summary: WorkspaceSummary;
  overdueActionIds: string[];
}

export async function loadWorkspace(mode: PostDisasterMode, dbs: { sim: MdisDb; ops: MdisDb }, incidentId: string, nowIso: string): Promise<Workspace | null> {
  const target = mode === "live" ? dbs.ops : dbs.sim;
  const aar = await getAar(target, mode, incidentId);
  if (!aar) return null;
  const recovery = await listRecovery(target, mode, incidentId);
  const today = todayOf(nowIso);
  return { mode, aar, recovery, summary: summarizeWorkspace(aar, recovery, today), overdueActionIds: overdueActions(aar.actions, today).map((a) => a.id) };
}
export interface SitrepArchiveEntry {
  id: string;
  sitrepNumber: number;
  title: string;
  status: string;
  createdAtWorldTime: string;
  watermark: string;
}

/**
 * Arsip SITREP lintas kejadian (hanya Simulasi: tabel `sitrep_reports` ada di simDb). Mode Live belum memiliki SITREP
 * tersimpan, sehingga daftarnya kosong (dicatat di LIMITATIONS). Filter: teks judul dan rentang tanggal dunia.
 */
export async function listSitrepArchive(mode: PostDisasterMode, sim: MdisDb, filter: ArchiveFilter = {}): Promise<SitrepArchiveEntry[]> {
  if (mode === "live") return [];
  const res = await clientOfDb(sim).execute("SELECT id, sitrep_number, title, status, created_at_world_time, watermark FROM sitrep_reports ORDER BY sitrep_number DESC, id ASC LIMIT 200");
  const q = filter.q?.trim().toLowerCase() ?? "";
  return res.rows
    .map((row) => ({
      id: String(row.id),
      sitrepNumber: Number(row.sitrep_number),
      title: String(row.title),
      status: String(row.status),
      createdAtWorldTime: String(row.created_at_world_time),
      watermark: String(row.watermark),
    }))
    .filter((entry) => {
      if (q && !entry.title.toLowerCase().includes(q)) return false;
      const day = entry.createdAtWorldTime.slice(0, 10);
      if (filter.from && day < filter.from) return false;
      if (filter.to && day > filter.to) return false;
      return true;
    });
}
