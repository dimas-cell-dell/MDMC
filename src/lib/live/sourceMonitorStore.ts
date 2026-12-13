/**
 * Penyimpanan & orkestrasi pemantau kesehatan sumber data Live (N20-5).
 *
 * Alur satu siklus (`recordSourceCycle`, dipanggil agregator Live sekali per siklus eksternal):
 *   1. ledger butir feed 7 hari (`source_item_log`, INSERT OR IGNORE — butir yang sama tidak dihitung dua kali);
 *   2. keadaan per sumber (`source_health_state`): status/sukses terakhir, kegagalan beruntun, butir terbaru;
 *   3. jeda otomatis sumber feed yang mati lama (hanya bila jaringan lokal tampak hidup);
 *   4. peringatan (tanpa data baru, tidak terjangkau, presisi rendah, dijeda) → audit log SEKALI per perubahan.
 *
 * Isolasi: hanya menulis tabel pemantau dan `audit_logs_ops` (mode "live"), seluruhnya di `opsDb` (N21-1). TIDAK PERNAH menyentuh `world_events`
 * (master I-6), Status Resmi BMKG/PVMBG/BNPB/BPBD, Tingkat Siaga, atau Kelas Respons (AGENTS.md §4.1).
 *
 * Fail-open: kegagalan pemantau tidak boleh mengganggu siklus Live (`recordSourceCycleSafe`). Pemantau tidak
 * memakai `Date.now()` — jam disuntikkan pemanggil.
 */

import { count, eq, gte, lt, sql } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { newsFeedback, sourceHealthState, sourceItemLog } from "@/db/schema";
import { appendOpsAudit } from "@/lib/audit/opsAudit";
import type { RoleDefinition } from "@/lib/auth/roles";
import type { LiveSourceHealthStatus, LiveSourceStatusEntry } from "@/lib/live/singleFlight";
import {
  DAY_MS,
  HOUR_MS,
  SOURCE_ALERT_CODES,
  SOURCE_ALERT_TITLES,
  SOURCE_MONITOR_CONFIG,
  computePrecision,
  decideAutoPause,
  diffAlerts,
  evaluateSourceAlerts,
  isNetworkUp,
  judgeIncidentFeedback,
  summarizeOutcomeCounts,
  type NewsSourceCycle,
  type PrecisionStat,
  type SourceAlert,
  type SourceAlertCode,
  type SourceKind,
  type SourceMonitorEntry,
  type SourceMonitorReport,
  type WindowCounts,
} from "@/lib/live/sourceMonitor";
import { getAvailableSources, getQuietThresholdHours, getRegistrySource, type LiveSourceDef } from "@/lib/live/sourceRegistry";

/** Pelaku audit untuk tindakan otomatis pemantau (bukan peran manusia). */
export const MONITOR_ACTOR_ROLE = "sistem_pemantau";

const AUDIT_ENTITY_TYPE = "live_source";
/** Pemangkasan ledger paling sering sekali per jangka ini (per proses). */
const LEDGER_PRUNE_INTERVAL_MS = 6 * HOUR_MS;
/** Baris per pernyataan INSERT (batas variabel SQLite jauh di atas ini; ukuran kecil menjaga pernyataan ringkas). */
const WRITE_CHUNK = 100;

type StateRow = typeof sourceHealthState.$inferSelect;
type LedgerInsert = typeof sourceItemLog.$inferInsert;

/* -------------------------------------------------------------------------------------------------
 * Memori proses + serialisasi
 * ----------------------------------------------------------------------------------------------- */

interface MonitorMemory {
  /** `sumber␀butir` → butir sudah punya `incident_id` di ledger. Dikosongkan tiap pemangkasan (batas memori). */
  knownItems: Map<string, boolean>;
  lastPruneMs: number | null;
  lastWarning: string | null;
}

const memory: MonitorMemory = { knownItems: new Map(), lastPruneMs: null, lastWarning: null };

/** Siklus pencatatan dan aksi "aktifkan kembali" tidak boleh saling menimpa keadaan sumber (satu proses). */
let writeChain: Promise<unknown> = Promise.resolve();

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const run = writeChain.then(task, task);
  writeChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export function resetSourceMonitorMemoryForTests(): void {
  memory.knownItems.clear();
  memory.lastPruneMs = null;
  memory.lastWarning = null;
  writeChain = Promise.resolve();
}

/* -------------------------------------------------------------------------------------------------
 * Util kecil
 * ----------------------------------------------------------------------------------------------- */

const iso = (ms: number): string => new Date(ms).toISOString();

function parseMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function maxNullable(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.max(a, b);
}

function kindOf(def: LiveSourceDef): SourceKind {
  return def.adapter === "feed" ? "feed" : "adaptor";
}

function chunked<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function rowsAffectedOf(result: unknown): number {
  const value = (result as { rowsAffected?: unknown } | null)?.rowsAffected;
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function parseActiveCodes(json: string): SourceAlertCode[] {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    const codes: SourceAlertCode[] = [];
    for (const entry of parsed) {
      const code = entry && typeof entry === "object" ? (entry as { code?: unknown }).code : undefined;
      if (typeof code === "string" && (SOURCE_ALERT_CODES as readonly string[]).includes(code)) {
        codes.push(code as SourceAlertCode);
      }
    }
    return codes;
  } catch {
    return [];
  }
}

function isHealthStatus(value: string): value is LiveSourceHealthStatus {
  return value === "ok" || value === "cached_304" || value === "backoff" || value === "offline";
}

function newState(sourceId: string, nowMs: number): StateRow {
  return {
    sourceId,
    firstTrackedMs: nowMs,
    lastStatus: "offline",
    lastStatusMs: nowMs,
    lastSuccessMs: null,
    retryMarkerMs: null,
    consecutiveFailures: 0,
    firstFailureMs: null,
    newestItemMs: null,
    paused: 0,
    pausedAtMs: null,
    pausedReason: null,
    resumedAtMs: null,
    resumedByRole: null,
    activeAlertsJson: "[]",
    updatedAtMs: nowMs,
  };
}

/** Tanda tangan kolom yang bermakna (tanpa cap waktu) — dasar "baris berubah?". */
function signature(row: StateRow): string {
  return [
    row.lastStatus,
    row.lastSuccessMs,
    row.retryMarkerMs,
    row.consecutiveFailures,
    row.firstFailureMs,
    row.newestItemMs,
    row.paused,
    row.pausedAtMs,
    row.pausedReason,
    row.resumedAtMs,
    row.resumedByRole,
    row.activeAlertsJson,
  ].join("|");
}

/* -------------------------------------------------------------------------------------------------
 * Audit
 * ----------------------------------------------------------------------------------------------- */

interface AuditEntry {
  action: string;
  actorRole: string;
  entityId: string;
  detail: Record<string, unknown>;
}

async function writeAudits(db: MdisDb, nowMs: number, entries: readonly AuditEntry[]): Promise<void> {
  for (const entry of entries) {
    await appendOpsAudit(db, {
      at: iso(nowMs),
      actorRole: entry.actorRole,
      action: entry.action,
      entityType: AUDIT_ENTITY_TYPE,
      entityId: entry.entityId,
      // Pemantau tidak pernah mengubah Status Resmi; dicatat eksplisit agar mudah diaudit.
      detail: { ...entry.detail, officialStatusMutated: false },
    });
  }
}

function alertRaisedAudit(def: LiveSourceDef, alert: SourceAlert): AuditEntry {
  return {
    action: "source_health.alert_raised",
    actorRole: MONITOR_ACTOR_ROLE,
    entityId: def.id,
    detail: {
      sourceId: def.id,
      sourceName: def.name,
      code: alert.code,
      title: SOURCE_ALERT_TITLES[alert.code],
      message: alert.message,
      sinceAt: alert.sinceMs === null ? null : iso(alert.sinceMs),
      ...alert.detail,
    },
  };
}

function alertClearedAudit(def: LiveSourceDef, code: SourceAlertCode): AuditEntry {
  return {
    action: "source_health.alert_cleared",
    actorRole: MONITOR_ACTOR_ROLE,
    entityId: def.id,
    detail: { sourceId: def.id, sourceName: def.name, code, title: SOURCE_ALERT_TITLES[code] },
  };
}

/* -------------------------------------------------------------------------------------------------
 * Kueri hitungan jendela & presisi
 * ----------------------------------------------------------------------------------------------- */

async function loadWindowCounts(db: MdisDb, nowMs: number): Promise<Map<string, WindowCounts>> {
  const windowStart = nowMs - SOURCE_MONITOR_CONFIG.windowDays * DAY_MS;
  const rows = await db
    .select({ sourceId: sourceItemLog.sourceId, outcome: sourceItemLog.outcome, n: count() })
    .from(sourceItemLog)
    .where(gte(sourceItemLog.firstSeenMs, windowStart))
    .groupBy(sourceItemLog.sourceId, sourceItemLog.outcome);
  const grouped = new Map<string, Array<{ outcome: string; count: number }>>();
  for (const row of rows) {
    const list = grouped.get(row.sourceId) ?? [];
    list.push({ outcome: row.outcome, count: row.n });
    grouped.set(row.sourceId, list);
  }
  return new Map([...grouped].map(([sourceId, list]) => [sourceId, summarizeOutcomeCounts(list)]));
}

/**
 * Presisi per sumber dari umpan balik manusia 30 hari terakhir. Atribusi: `news_feedback.incident_id` ⨝
 * `source_item_log.incident_id` (id insiden butir yang lolos). Satu insiden dinilai SEKALI (lihat
 * `judgeIncidentFeedback`); insiden tanpa catatan ledger tidak dapat diatribusikan dan diabaikan.
 */
async function loadPrecisionBySource(db: MdisDb, nowMs: number): Promise<Map<string, PrecisionStat>> {
  const cutoff = iso(nowMs - SOURCE_MONITOR_CONFIG.precisionWindowDays * DAY_MS);
  const rows = await db
    .select({
      sourceId: sourceItemLog.sourceId,
      incidentId: newsFeedback.incidentId,
      reason: newsFeedback.reason,
    })
    .from(newsFeedback)
    .innerJoin(sourceItemLog, eq(sourceItemLog.incidentId, newsFeedback.incidentId))
    .where(gte(newsFeedback.createdAt, cutoff));

  const reasonsByIncident = new Map<string, { sourceId: string; reasons: string[] }>();
  for (const row of rows) {
    const key = `${row.sourceId}\u0000${row.incidentId}`;
    const entry = reasonsByIncident.get(key) ?? { sourceId: row.sourceId, reasons: [] };
    entry.reasons.push(row.reason);
    reasonsByIncident.set(key, entry);
  }

  const tally = new Map<string, { correct: number; wrong: number }>();
  for (const { sourceId, reasons } of reasonsByIncident.values()) {
    const verdict = judgeIncidentFeedback(reasons);
    if (verdict === null) continue;
    const counts = tally.get(sourceId) ?? { correct: 0, wrong: 0 };
    if (verdict === "benar") counts.correct += 1;
    else counts.wrong += 1;
    tally.set(sourceId, counts);
  }
  return new Map([...tally].map(([sourceId, counts]) => [sourceId, computePrecision(counts)]));
}

const NO_PRECISION: PrecisionStat = computePrecision({ correct: 0, wrong: 0 });

/* -------------------------------------------------------------------------------------------------
 * Ledger butir
 * ----------------------------------------------------------------------------------------------- */

async function pruneLedger(db: MdisDb, nowMs: number): Promise<void> {
  if (memory.lastPruneMs !== null && nowMs - memory.lastPruneMs < LEDGER_PRUNE_INTERVAL_MS) return;
  await db
    .delete(sourceItemLog)
    .where(lt(sourceItemLog.firstSeenMs, nowMs - SOURCE_MONITOR_CONFIG.ledgerRetentionDays * DAY_MS));
  memory.lastPruneMs = nowMs;
  // Sesudah pemangkasan, butir dicek ulang ke DB (INSERT OR IGNORE) — memori tidak tumbuh tanpa batas.
  memory.knownItems.clear();
}

/**
 * Mencatat butir pertama kali terlihat. Butir yang sudah ada tidak diubah, KECUALI butir yang kini lolos menjadi
 * insiden (punya `incidentId`) sedangkan baris lamanya belum punya — agar umpan balik dapat diatribusikan.
 * Mengembalikan jumlah baris ledger yang ditambah atau dinaikkan.
 */
async function writeLedger(
  db: MdisDb,
  nowMs: number,
  cycles: readonly NewsSourceCycle[],
  validSourceIds: ReadonlySet<string>
): Promise<number> {
  const fresh: LedgerInsert[] = [];
  const upgrades: LedgerInsert[] = [];
  const knowledge = new Map<string, boolean>();

  for (const cycle of cycles) {
    if (!validSourceIds.has(cycle.sourceId)) continue;
    for (const item of cycle.items) {
      const key = `${cycle.sourceId}\u0000${item.itemKey}`;
      const hasIncident = item.outcome === "lolos" && typeof item.incidentId === "string" && item.incidentId !== "";
      const known = knowledge.get(key) ?? memory.knownItems.get(key);
      const row: LedgerInsert = {
        sourceId: cycle.sourceId,
        itemKey: item.itemKey,
        firstSeenMs: nowMs,
        outcome: item.outcome,
        incidentId: hasIncident ? (item.incidentId as string) : null,
      };
      if (known === undefined) {
        fresh.push(row);
        if (hasIncident) upgrades.push(row);
        knowledge.set(key, hasIncident);
      } else if (!known && hasIncident) {
        upgrades.push(row);
        knowledge.set(key, true);
      }
    }
  }

  let affected = 0;
  for (const chunk of chunked(fresh, WRITE_CHUNK)) {
    affected += rowsAffectedOf(await db.insert(sourceItemLog).values(chunk).onConflictDoNothing());
  }
  for (const chunk of chunked(upgrades, WRITE_CHUNK)) {
    affected += rowsAffectedOf(
      await db
        .insert(sourceItemLog)
        .values(chunk)
        .onConflictDoUpdate({
          target: [sourceItemLog.sourceId, sourceItemLog.itemKey],
          set: { outcome: sql`excluded.outcome`, incidentId: sql`excluded.incident_id` },
          // Hanya menaikkan baris yang belum beratribusi insiden; butir yang sudah beratribusi tidak diubah.
          setWhere: sql`${sourceItemLog.incidentId} IS NULL`,
        })
    );
  }
  // Ditandai "diketahui" hanya setelah penulisan berhasil.
  for (const [key, hasIncident] of knowledge) memory.knownItems.set(key, hasIncident);
  return affected;
}

/* -------------------------------------------------------------------------------------------------
 * Keadaan sumber
 * ----------------------------------------------------------------------------------------------- */

/** Menerapkan snapshot kesehatan satu sumber ke keadaan tersimpan (kegagalan dihitung per PERCOBAAN). */
function applySnapshot(state: StateRow, snapshot: LiveSourceStatusEntry, nowMs: number): void {
  state.lastSuccessMs = maxNullable(state.lastSuccessMs, parseMs(snapshot.lastSuccessAt));
  state.lastStatus = snapshot.status;
  state.lastStatusMs = nowMs;

  if (snapshot.status === "ok" || snapshot.status === "cached_304") {
    state.consecutiveFailures = 0;
    state.firstFailureMs = null;
    state.retryMarkerMs = null;
    return;
  }

  // Gagal (backoff/offline). Selama sumber berada di jendela backoff, `nextRetryAt` TIDAK berubah dan tidak ada
  // permintaan baru ke jaringan; percobaan baru yang gagal selalu menggeser `nextRetryAt`.
  const marker = parseMs(snapshot.nextRetryAt);
  const isNewAttempt = state.consecutiveFailures === 0 || marker !== state.retryMarkerMs;
  if (isNewAttempt) {
    state.consecutiveFailures += 1;
    if (state.firstFailureMs === null) state.firstFailureMs = nowMs;
    state.retryMarkerMs = marker;
  }
}

async function upsertStates(db: MdisDb, rows: readonly StateRow[]): Promise<void> {
  for (const chunk of chunked(rows, WRITE_CHUNK)) {
    await db
      .insert(sourceHealthState)
      .values(chunk)
      .onConflictDoUpdate({
        target: sourceHealthState.sourceId,
        set: {
          lastStatus: sql`excluded.last_status`,
          lastStatusMs: sql`excluded.last_status_ms`,
          lastSuccessMs: sql`excluded.last_success_ms`,
          retryMarkerMs: sql`excluded.retry_marker_ms`,
          consecutiveFailures: sql`excluded.consecutive_failures`,
          firstFailureMs: sql`excluded.first_failure_ms`,
          newestItemMs: sql`excluded.newest_item_ms`,
          paused: sql`excluded.paused`,
          pausedAtMs: sql`excluded.paused_at_ms`,
          pausedReason: sql`excluded.paused_reason`,
          resumedAtMs: sql`excluded.resumed_at_ms`,
          resumedByRole: sql`excluded.resumed_by_role`,
          activeAlertsJson: sql`excluded.active_alerts_json`,
          updatedAtMs: sql`excluded.updated_at_ms`,
        },
      });
  }
}

/** Id sumber yang sedang dijeda otomatis; siklus Live tidak boleh mengambilnya. */
export async function loadPausedSourceIds(db: MdisDb): Promise<string[]> {
  const rows = await db
    .select({ sourceId: sourceHealthState.sourceId })
    .from(sourceHealthState)
    .where(eq(sourceHealthState.paused, 1));
  return rows.map((row) => row.sourceId).sort();
}

/* -------------------------------------------------------------------------------------------------
 * Pencatatan satu siklus
 * ----------------------------------------------------------------------------------------------- */

export interface RecordCycleInput {
  nowMs: number;
  /** Snapshot kesehatan seluruh sumber pada siklus ini (kunci = `LiveSourceDef.id`). */
  sourcesStatus: Record<string, LiveSourceStatusEntry>;
  /** Hasil per butir feed (dari `fetchNewsIncidents`); kosong bila siklus tidak menjalankan pengambilan berita. */
  perSource?: readonly NewsSourceCycle[];
}

export interface RecordCycleResult {
  /** Peringatan yang BARU aktif pada siklus ini (tercatat sekali di audit log). */
  raised: SourceAlert[];
  cleared: Array<{ sourceId: string; code: SourceAlertCode }>;
  newlyPaused: string[];
  /** Baris ledger yang ditambah atau dinaikkan (atribusi insiden). */
  ledgerInserted: number;
}

async function recordCycleUnlocked(db: MdisDb, input: RecordCycleInput): Promise<RecordCycleResult> {
  const { nowMs, sourcesStatus } = input;
  const perSource = input.perSource ?? [];
  const available = getAvailableSources();
  const defById = new Map(available.map((def) => [def.id, def]));

  await pruneLedger(db, nowMs);
  const ledgerInserted = await writeLedger(db, nowMs, perSource, new Set(defById.keys()));

  // 2. Keadaan sumber.
  const persisted = await db.select().from(sourceHealthState);
  const states = new Map<string, StateRow>(persisted.map((row) => [row.sourceId, { ...row }]));
  const before = new Map(persisted.map((row) => [row.sourceId, signature(row)]));
  const observed = new Set<string>();
  const cycleById = new Map(perSource.map((cycle) => [cycle.sourceId, cycle]));

  for (const def of available) {
    const snapshot = sourcesStatus[def.id];
    let state = states.get(def.id);
    if (!state) {
      // Tanpa snapshot kesehatan tidak ada keadaan yang dapat dicatat (butir tetap masuk ledger).
      if (!snapshot) continue;
      state = newState(def.id, nowMs);
      states.set(def.id, state);
    }
    // Sumber yang dijeda tidak diambil: snapshot basinya (cache proses) tidak boleh menambah kegagalan.
    if (state.paused === 1) continue;
    if (snapshot) {
      applySnapshot(state, snapshot, nowMs);
      observed.add(def.id);
    }
    const newestPubMs = cycleById.get(def.id)?.newestPubMs ?? null;
    if (newestPubMs !== null) state.newestItemMs = maxNullable(state.newestItemMs, newestPubMs);
  }

  // 3–4. Jeda otomatis & peringatan.
  const precisionBySource = await loadPrecisionBySource(db, nowMs);
  const successTimes = [...states.values()].map((state) => ({ sourceId: state.sourceId, ms: state.lastSuccessMs }));

  const raised: SourceAlert[] = [];
  const cleared: Array<{ sourceId: string; code: SourceAlertCode }> = [];
  const newlyPaused: string[] = [];
  const audits: AuditEntry[] = [];

  for (const state of states.values()) {
    const def = defById.get(state.sourceId);
    if (!def) continue; // baris untuk sumber yang tak lagi tersedia di registri: dibiarkan
    const kind = kindOf(def);
    const networkUp = isNetworkUp(
      successTimes.filter((entry) => entry.sourceId !== state.sourceId).map((entry) => entry.ms),
      nowMs
    );

    if (state.paused !== 1) {
      const decision = decideAutoPause({
        kind,
        paused: false,
        consecutiveFailures: state.consecutiveFailures,
        firstFailureMs: state.firstFailureMs,
        lastSuccessMs: state.lastSuccessMs,
        nowMs,
        networkUp,
      });
      if (decision.pause) {
        state.paused = 1;
        state.pausedAtMs = nowMs;
        state.pausedReason = decision.reason;
        newlyPaused.push(state.sourceId);
        audits.push({
          action: "source_health.auto_paused",
          actorRole: MONITOR_ACTOR_ROLE,
          entityId: state.sourceId,
          detail: {
            sourceId: state.sourceId,
            sourceName: def.name,
            reason: decision.reason,
            consecutiveFailures: state.consecutiveFailures,
            firstFailureAt: state.firstFailureMs === null ? null : iso(state.firstFailureMs),
            lastSuccessAt: state.lastSuccessMs === null ? null : iso(state.lastSuccessMs),
            minFailures: SOURCE_MONITOR_CONFIG.autoPauseMinFailures,
            minDeadHours: SOURCE_MONITOR_CONFIG.autoPauseMinDeadHours,
            resumableByRole: "admin_pusat",
          },
        });
      }
    }

    const alerts = evaluateSourceAlerts({
      sourceId: def.id,
      sourceName: def.name,
      kind,
      nowMs,
      status: isHealthStatus(state.lastStatus) ? state.lastStatus : null,
      lastSuccessMs: state.lastSuccessMs,
      firstTrackedMs: state.firstTrackedMs,
      newestItemMs: state.newestItemMs,
      quietThresholdHours: getQuietThresholdHours(def),
      precision: precisionBySource.get(def.id) ?? NO_PRECISION,
      paused: state.paused === 1,
      pausedReason: state.pausedReason,
      pausedAtMs: state.pausedAtMs,
      networkUp,
    });

    const diff = diffAlerts(parseActiveCodes(state.activeAlertsJson), alerts);
    for (const alert of diff.raised) {
      raised.push(alert);
      // Jeda otomatis punya aksi audit sendiri (`source_health.auto_paused` / `source_health.resumed`).
      if (alert.code !== "DIJEDA_OTOMATIS") audits.push(alertRaisedAudit(def, alert));
    }
    for (const code of diff.cleared) {
      cleared.push({ sourceId: def.id, code });
      if (code !== "DIJEDA_OTOMATIS") audits.push(alertClearedAudit(def, code));
    }
    state.activeAlertsJson = JSON.stringify(alerts.map((alert) => ({ code: alert.code, sinceMs: alert.sinceMs })));
  }

  // Audit lebih dahulu: kegagalan di tengah jalan paling buruk menggandakan baris audit, tidak menghilangkannya.
  await writeAudits(db, nowMs, audits);

  // Baris baru, baris yang berubah, dan baris yang diamati siklus ini ditulis (yang terakhir menyegarkan
  // `last_status_ms`); baris tersimpan yang tak tersentuh dibiarkan agar siklus 60 detik tidak menulis sia-sia.
  const toWrite: StateRow[] = [];
  for (const state of states.values()) {
    if (before.get(state.sourceId) === signature(state) && !observed.has(state.sourceId)) continue;
    state.updatedAtMs = nowMs;
    toWrite.push(state);
  }
  await upsertStates(db, toWrite);

  return { raised, cleared, newlyPaused, ledgerInserted };
}

export function recordSourceCycle(db: MdisDb, input: RecordCycleInput): Promise<RecordCycleResult> {
  return serialized(() => recordCycleUnlocked(db, input));
}

/** Seperti `recordSourceCycle`, tetapi tidak pernah melempar: `null` bila gagal (siklus Live tetap berjalan). */
export async function recordSourceCycleSafe(
  db: MdisDb,
  input: RecordCycleInput
): Promise<RecordCycleResult | null> {
  try {
    return await recordSourceCycle(db, input);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Satu peringatan per pesan berbeda — bukan setiap siklus 60 detik.
    if (memory.lastWarning !== message) {
      memory.lastWarning = message;
      console.warn(`[pemantau-sumber] pencatatan siklus dilewati: ${message}`);
    }
    return null;
  }
}

/* -------------------------------------------------------------------------------------------------
 * Aktifkan kembali (manual)
 * ----------------------------------------------------------------------------------------------- */

export type ResumeSourceResult =
  | { ok: true; sourceId: string; sourceName: string; resumedAt: string; previousReason: string | null }
  | { ok: false; status: 404 | 409; code: "SUMBER_TIDAK_DITEMUKAN" | "SUMBER_TIDAK_DIJEDA"; error: string };

/**
 * Mengaktifkan kembali sumber yang dijeda otomatis. Pemanggil (rute) WAJIB sudah memastikan perannya `admin_pusat`.
 * Hitungan kegagalan direset: sumber dapat dijeda lagi hanya jika kembali memenuhi seluruh syarat dari nol.
 */
export function resumeSource(
  db: MdisDb,
  input: { sourceId: string; role: Pick<RoleDefinition, "id">; nowMs: number }
): Promise<ResumeSourceResult> {
  return serialized(async () => {
    const def = getRegistrySource(input.sourceId);
    if (!def || def.availability !== "tersedia") {
      return {
        ok: false,
        status: 404,
        code: "SUMBER_TIDAK_DITEMUKAN",
        error: "Sumber data tidak ditemukan di registri.",
      } as const;
    }
    const [row] = await db
      .select()
      .from(sourceHealthState)
      .where(eq(sourceHealthState.sourceId, def.id))
      .limit(1);
    if (!row || row.paused !== 1) {
      return {
        ok: false,
        status: 409,
        code: "SUMBER_TIDAK_DIJEDA",
        error: "Sumber ini tidak sedang dijeda.",
      } as const;
    }

    const resumedAt = iso(input.nowMs);
    await writeAudits(db, input.nowMs, [
      {
        action: "source_health.resumed",
        actorRole: input.role.id,
        entityId: def.id,
        detail: {
          sourceId: def.id,
          sourceName: def.name,
          previousReason: row.pausedReason,
          pausedAt: row.pausedAtMs === null ? null : iso(row.pausedAtMs),
          resumedAt,
          resumedByRole: input.role.id,
        },
      },
    ]);
    await db
      .update(sourceHealthState)
      .set({
        paused: 0,
        pausedAtMs: null,
        pausedReason: null,
        resumedAtMs: input.nowMs,
        resumedByRole: input.role.id,
        consecutiveFailures: 0,
        firstFailureMs: null,
        retryMarkerMs: null,
        activeAlertsJson: "[]",
        updatedAtMs: input.nowMs,
      })
      .where(eq(sourceHealthState.sourceId, def.id));
    return { ok: true, sourceId: def.id, sourceName: def.name, resumedAt, previousReason: row.pausedReason } as const;
  });
}

/* -------------------------------------------------------------------------------------------------
 * Laporan
 * ----------------------------------------------------------------------------------------------- */

interface SourceView {
  def: LiveSourceDef;
  state: StateRow | undefined;
  status: LiveSourceHealthStatus | null;
  origin: "langsung" | "tersimpan";
  lastSuccessMs: number | null;
}

function viewOf(
  def: LiveSourceDef,
  state: StateRow | undefined,
  snapshot: LiveSourceStatusEntry | undefined
): SourceView {
  // Sumber yang dijeda tidak diambil; snapshot proses (jika ada) basi ⇒ pakai keadaan tersimpan.
  const live = snapshot !== undefined && state?.paused !== 1;
  if (live && snapshot) {
    return {
      def,
      state,
      status: snapshot.status,
      origin: "langsung",
      lastSuccessMs: maxNullable(state?.lastSuccessMs ?? null, parseMs(snapshot.lastSuccessAt)),
    };
  }
  return {
    def,
    state,
    status: state && isHealthStatus(state.lastStatus) ? state.lastStatus : null,
    origin: "tersimpan",
    lastSuccessMs: state?.lastSuccessMs ?? null,
  };
}

/**
 * Laporan kesehatan & mutu seluruh sumber TERSEDIA di registri. `sourcesStatus` = snapshot proses ini (boleh kosong
 * saat luring atau server baru dimulai — laporan memakai keadaan tersimpan sehingga status terakhir tetap tampil).
 */
export async function buildMonitorReport(
  db: MdisDb,
  input: { nowMs: number; sourcesStatus: Record<string, LiveSourceStatusEntry> }
): Promise<SourceMonitorReport> {
  const { nowMs, sourcesStatus } = input;
  const [rows, windows, precisionBySource] = await Promise.all([
    db.select().from(sourceHealthState),
    loadWindowCounts(db, nowMs),
    loadPrecisionBySource(db, nowMs),
  ]);
  const stateById = new Map(rows.map((row) => [row.sourceId, row]));
  const views = getAvailableSources().map((def) => viewOf(def, stateById.get(def.id), sourcesStatus[def.id]));
  const networkUp = isNetworkUp(
    views.map((view) => view.lastSuccessMs),
    nowMs
  );

  const sources: Record<string, SourceMonitorEntry> = {};
  const alerts: SourceAlert[] = [];
  for (const view of views) {
    const { def, state } = view;
    const kind = kindOf(def);
    const precision = precisionBySource.get(def.id) ?? NO_PRECISION;
    const sourceAlerts = evaluateSourceAlerts({
      sourceId: def.id,
      sourceName: def.name,
      kind,
      nowMs,
      status: view.status,
      lastSuccessMs: view.lastSuccessMs,
      firstTrackedMs: state?.firstTrackedMs ?? null,
      newestItemMs: state?.newestItemMs ?? null,
      quietThresholdHours: getQuietThresholdHours(def),
      precision,
      paused: state?.paused === 1,
      pausedReason: state?.pausedReason ?? null,
      pausedAtMs: state?.pausedAtMs ?? null,
      networkUp: isNetworkUp(
        views.filter((other) => other.def.id !== def.id).map((other) => other.lastSuccessMs),
        nowMs
      ),
    });
    alerts.push(...sourceAlerts);

    const counts = windows.get(def.id) ?? summarizeOutcomeCounts([]);
    const newestItemMs = state?.newestItemMs ?? null;
    sources[def.id] = {
      sourceId: def.id,
      kind,
      status: view.status,
      statusOrigin: view.origin,
      lastSuccessAt: view.lastSuccessMs === null ? null : iso(view.lastSuccessMs),
      consecutiveFailures: state?.consecutiveFailures ?? 0,
      newestItemAt: newestItemMs === null ? null : iso(newestItemMs),
      silentForHours:
        kind === "feed" && newestItemMs !== null ? Math.max(0, Math.floor((nowMs - newestItemMs) / HOUR_MS)) : null,
      quietThresholdHours: getQuietThresholdHours(def),
      window: {
        days: SOURCE_MONITOR_CONFIG.windowDays,
        observedSince: state ? iso(state.firstTrackedMs) : null,
        ...counts,
      },
      precision,
      paused: {
        paused: state?.paused === 1,
        pausedAt: state?.pausedAtMs == null ? null : iso(state.pausedAtMs),
        reason: state?.pausedReason ?? null,
        resumedAt: state?.resumedAtMs == null ? null : iso(state.resumedAtMs),
        resumedByRole: state?.resumedByRole ?? null,
      },
      alerts: sourceAlerts,
    };
  }

  return { generatedAt: iso(nowMs), windowDays: SOURCE_MONITOR_CONFIG.windowDays, networkUp, alerts, sources };
}
