import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { OPS_SCHEMA_STATEMENTS, OPS_TABLE_NAMES, tableNamesFromStatements } from "./opsSchema";
import { POSTDISASTER_SIM_STATEMENTS } from "../lib/postdisaster/ddl";
import { EXERCISE_SIM_STATEMENTS } from "../lib/exercise/ddl";
import { CITIZEN_SIM_STATEMENTS } from "../lib/citizen/ddl";
import { MEETING_SIM_STATEMENTS } from "../lib/meeting/ddl";
import { SIM_NOTICE_STATEMENTS } from "../lib/notices/noticeDdl";
import * as schema from "./schema";

/**
 * Dua jalur koneksi (N21-1):
 *  - `simDb` (`getReadyDb`) — dunia simulasi & data tata kelola yang boleh dibuat ulang; deterministik, luring;
 *  - `opsDb` (`getReadyOpsDb`) — data operasional Mode Live (insiden, umpan balik, pemantau, audit ops, …) yang harus
 *    persisten. Keduanya bertipe sama; tabelnya saling lepas (lihat `opsSchema.ts`).
 */
export type MdisDb = LibSQLDatabase<typeof schema>;

export interface DbConnection {
  client: Client;
  db: MdisDb;
  url: string;
}

export function isVercelRuntime(): boolean {
  return Boolean(process.env.VERCEL && process.env.VERCEL !== "0");
}

export function getDefaultDbFilePath(): string {
  if (isVercelRuntime()) {
    return path.join(os.tmpdir(), "mdis.db");
  }
  return path.resolve(process.cwd(), "data", "mdis.db");
}

/** Menormalkan URL yang disetel pengguna: `:memory:` apa adanya, `file:` relatif → absolut, selain itu (libsql://, https://) apa adanya. */
function normalizeConfiguredDbUrl(configured: string): string {
  const trimmed = configured.trim();
  if (trimmed === ":memory:") {
    return trimmed;
  }
  if (trimmed.startsWith("file:")) {
    const rawPath = trimmed.slice(5);
    if (rawPath.startsWith("//")) {
      return trimmed;
    }
    const absPath = path.resolve(process.cwd(), rawPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    return pathToFileURL(absPath).href;
  }
  return trimmed;
}

export function resolveDbUrl(customUrl?: string): string {
  const configured = customUrl ?? process.env.MDIS_DB_URL;
  if (configured && configured.trim().length > 0) {
    return normalizeConfiguredDbUrl(configured);
  }

  const defaultPath = getDefaultDbFilePath();
  fs.mkdirSync(path.dirname(defaultPath), { recursive: true });
  return pathToFileURL(defaultPath).href;
}

/* -------------------------------------------------------------------------------------------------
 * opsDb — penyimpanan operasional persisten (N21-1)
 * ----------------------------------------------------------------------------------------------- */

export type OpsStorageKind = "remote" | "file" | "memory";

export interface OpsDbTarget {
  url: string;
  /** Hanya untuk basis data jarak jauh; TIDAK PERNAH boleh ditulis ke log, respons API, atau cadangan. */
  authToken?: string;
  kind: OpsStorageKind;
}

/** Teks spanduk jujur saat riwayat operasional tidak dijamin selamat dari daur ulang instans. */
export const OPS_STORAGE_TEMPORARY_BANNER = "Penyimpanan sementara — riwayat insiden dapat hilang";

export interface OpsStorageInfo {
  kind: OpsStorageKind;
  persistent: boolean;
  temporary: boolean;
  /** Teks spanduk untuk antarmuka; `null` bila penyimpanan persisten. Tidak memuat URL ataupun token. */
  banner: string | null;
}

function classifyDbUrl(url: string): OpsStorageKind {
  if (url === ":memory:") return "memory";
  if (url.startsWith("file:")) return "file";
  return "remote";
}

/** Berkas bawaan opsDb: `data/mdis-ops.db` (Vercel: `os.tmpdir()/mdis-ops.db`, tidak persisten). */
export function getDefaultOpsDbFilePath(): string {
  const dir = isVercelRuntime() ? os.tmpdir() : path.resolve(process.cwd(), "data");
  return path.join(dir, "mdis-ops.db");
}

/** `file:///…/data/mdis.db` → `file:///…/data/mdis-ops.db` (berkas saudara simDb; `verify.db` → `verify-ops.db`). */
function deriveOpsFileUrl(simFileUrl: string): string {
  let opsPath: string;
  try {
    const parsed = path.parse(fileURLToPath(simFileUrl));
    opsPath = path.join(parsed.dir, `${parsed.name}-ops${parsed.ext}`);
  } catch {
    opsPath = getDefaultOpsDbFilePath();
  }
  fs.mkdirSync(path.dirname(opsPath), { recursive: true });
  return pathToFileURL(opsPath).href;
}

function resolveOpsAuthToken(url: string, kind: OpsStorageKind): string | undefined {
  if (kind !== "remote") return undefined;
  const own = process.env.MDIS_OPS_DB_AUTH_TOKEN?.trim();
  if (own) return own;
  // Kompatibel mundur: satu basis data jarak jauh untuk semuanya (MDIS_DB_URL=libsql://…) ⇒ pakai token yang sama.
  if (url === resolveDbUrl()) {
    return process.env.MDIS_DB_AUTH_TOKEN?.trim() || undefined;
  }
  return undefined;
}

/**
 * Menentukan sasaran opsDb TANPA membuka koneksi (aman untuk tes; tidak ada jaringan):
 *  1. `customUrl` / `MDIS_OPS_DB_URL` (`libsql://…` ⇒ jarak jauh dengan `MDIS_OPS_DB_AUTH_TOKEN`; `file:`/`:memory:` ⇒ lokal);
 *  2. tanpa itu: simDb `:memory:` ⇒ memori tersendiri; simDb jarak jauh ⇒ basis data yang sama (nama tabel tidak
 *     bertabrakan, kompatibel dengan penyebaran lama); simDb berkas ⇒ berkas saudara `<nama>-ops<ekstensi>`.
 */
export function resolveOpsDbTarget(customUrl?: string): OpsDbTarget {
  const configured = customUrl ?? process.env.MDIS_OPS_DB_URL;
  let url: string;
  if (configured && configured.trim().length > 0) {
    url = normalizeConfiguredDbUrl(configured);
  } else {
    const simUrl = resolveDbUrl();
    const simKind = classifyDbUrl(simUrl);
    url = simKind === "file" ? deriveOpsFileUrl(simUrl) : simUrl;
  }
  const kind = classifyDbUrl(url);
  const authToken = resolveOpsAuthToken(url, kind);
  return authToken ? { url, authToken, kind } : { url, kind };
}

export function resolveOpsDbUrl(customUrl?: string): string {
  return resolveOpsDbTarget(customUrl).url;
}

/** Label URL basis data yang aman untuk log/skrip: berkas ⇒ path; jarak jauh ⇒ hanya skema + host (tanpa kredensial/query). */
export function labelDbUrl(url: string): string {
  if (url === ":memory:") return url;
  if (url.startsWith("file:")) {
    try {
      return fileURLToPath(url);
    } catch {
      return url;
    }
  }
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return "(URL basis data tidak dikenal)";
  }
}

/**
 * Ringkasan keadaan penyimpanan ops untuk antarmuka. Persisten = basis data jarak jauh, atau berkas pada disk
 * lokal non-Vercel. Di Vercel tanpa basis data jarak jauh (dan basis data memori) riwayat bisa hilang ⇒ spanduk.
 */
export function describeOpsStorage(): OpsStorageInfo {
  const { kind } = resolveOpsDbTarget();
  const persistent = kind === "remote" || (kind === "file" && !isVercelRuntime());
  return {
    kind,
    persistent,
    temporary: !persistent,
    banner: persistent ? null : OPS_STORAGE_TEMPORARY_BANNER,
  };
}

const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS world_state (
    id INTEGER PRIMARY KEY,
    seed INTEGER NOT NULL DEFAULT 2026,
    current_time TEXT NOT NULL DEFAULT '2026-12-07T05:30:00+07:00',
    last_beat TEXT NOT NULL DEFAULT 'init',
    mode TEXT NOT NULL DEFAULT 'simulasi',
    updated_at TEXT NOT NULL DEFAULT '2026-12-07T05:30:00+07:00'
  )`,
  `CREATE TABLE IF NOT EXISTS world_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seq INTEGER NOT NULL,
    type TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    cause_id INTEGER,
    cause_key TEXT UNIQUE,
    depth INTEGER NOT NULL DEFAULT 0,
    world_time TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    world_time TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    detail_json TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'simulasi'
  )`,
  `CREATE TABLE IF NOT EXISTS org_units (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    level TEXT NOT NULL,
    org_type TEXT NOT NULL,
    parent_id TEXT,
    kabupaten TEXT,
    kapanewon TEXT,
    kalurahan TEXT,
    lat REAL,
    lng REAL,
    capacity_status TEXT NOT NULL DEFAULT 'unknown',
    capacity_json TEXT,
    has_mdmc_unit INTEGER NOT NULL DEFAULT 1,
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS aum_assets (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    org_unit_id TEXT NOT NULL,
    kabupaten TEXT NOT NULL,
    kapanewon TEXT NOT NULL,
    kalurahan TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    capacity_status TEXT NOT NULL DEFAULT 'unknown',
    capacity_json TEXT,
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS fictional_personnel (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    jenis_kelamin TEXT NOT NULL,
    role_type TEXT NOT NULL,
    org_unit_id TEXT NOT NULL,
    kabupaten TEXT NOT NULL,
    competencies_json TEXT NOT NULL,
    phone_fiktif TEXT NOT NULL,
    health_checked INTEGER NOT NULL DEFAULT 0,
    oriented INTEGER NOT NULL DEFAULT 0,
    assignment_status TEXT NOT NULL DEFAULT 'siaga',
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS sim_snapshots (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    world_time TEXT NOT NULL,
    updated_by_beat TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rule_documents (
    id TEXT PRIMARY KEY,
    doc_id TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    short_title TEXT NOT NULL,
    rank INTEGER NOT NULL,
    category TEXT NOT NULL,
    raw_text TEXT NOT NULL,
    disclaimer TEXT NOT NULL,
    uploaded_by_role TEXT NOT NULL,
    uploaded_at_world_time TEXT NOT NULL,
    is_seed INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS governance_rules (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    doc_id TEXT NOT NULL,
    doc_title TEXT NOT NULL,
    ref_id TEXT,
    citation TEXT NOT NULL,
    quote_text TEXT NOT NULL,
    source_rank INTEGER NOT NULL,
    source_category TEXT NOT NULL,
    decision_types_json TEXT NOT NULL,
    levels_json TEXT NOT NULL,
    norm_key TEXT,
    norm_polarity TEXT,
    status TEXT NOT NULL DEFAULT 'USULAN',
    citation_status TEXT NOT NULL DEFAULT 'ok',
    conflict_with_rule_id TEXT,
    conflict_reason TEXT,
    origin TEXT NOT NULL DEFAULT 'seed',
    ratified_by_role TEXT,
    ratified_by_jabatan TEXT,
    ratified_at_world_time TEXT,
    created_at_world_time TEXT NOT NULL DEFAULT '2026-12-07T05:30:00+07:00',
    is_seed INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS lane_coordinations (
    id TEXT PRIMARY KEY,
    from_unit_id TEXT NOT NULL,
    to_unit_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    dasar_persetujuan TEXT NOT NULL,
    rule_ref TEXT NOT NULL DEFAULT 'QUPP2013-PS7-2',
    actor_role TEXT NOT NULL,
    sent_at_world_time TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'terkirim',
    source TEXT NOT NULL DEFAULT 'user',
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS lane_instructions (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL,
    from_unit_id TEXT NOT NULL,
    to_unit_id TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    rule_ref TEXT NOT NULL DEFAULT 'SK264-INSTRUKSI; ADART-PS9',
    actor_role TEXT NOT NULL,
    sent_at_world_time TEXT NOT NULL,
    ack_deadline_minutes INTEGER NOT NULL DEFAULT 30,
    status TEXT NOT NULL DEFAULT 'menunggu',
    acked_at_world_time TEXT,
    acked_by_role TEXT,
    escalated_to_parent_id TEXT,
    escalated_at_world_time TEXT,
    source TEXT NOT NULL DEFAULT 'user',
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS lane_report_ups (
    id TEXT PRIMARY KEY,
    report_type TEXT NOT NULL,
    origin_unit_id TEXT NOT NULL,
    executor_unit_id TEXT NOT NULL,
    subject TEXT NOT NULL,
    summary TEXT NOT NULL,
    route_json TEXT NOT NULL,
    reached_pusat INTEGER NOT NULL DEFAULT 1,
    fallback_triggered INTEGER NOT NULL DEFAULT 0,
    fallback_rule_code TEXT,
    fallback_reason TEXT,
    actor_role TEXT NOT NULL,
    submitted_at_world_time TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'user',
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS qrd_dispatches (
    id TEXT PRIMARY KEY,
    scenario_key TEXT NOT NULL,
    hazard_type TEXT NOT NULL,
    target_label TEXT NOT NULL,
    target_lat REAL NOT NULL,
    target_lng REAL NOT NULL,
    selected_units_json TEXT NOT NULL,
    comms_status TEXT NOT NULL DEFAULT 'normal',
    radio_script TEXT,
    status TEXT NOT NULL DEFAULT 'disetujui',
    actor_role TEXT NOT NULL,
    dispatched_at_world_time TEXT NOT NULL,
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS command_posts (
    id TEXT PRIMARY KEY,
    post_type TEXT NOT NULL,
    name TEXT NOT NULL,
    kelas TEXT NOT NULL DEFAULT 'C',
    asset_id TEXT NOT NULL,
    asset_name TEXT NOT NULL,
    kabupaten TEXT NOT NULL,
    kapanewon TEXT NOT NULL,
    kalurahan TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    safe_from_hazard INTEGER NOT NULL DEFAULT 1,
    distance_to_hazard_km REAL NOT NULL DEFAULT 0,
    served_kalurahan_json TEXT NOT NULL DEFAULT '[]',
    psychosocial_team_size INTEGER,
    dapur_umum_teams INTEGER NOT NULL DEFAULT 1,
    structure_json TEXT NOT NULL,
    sk_number TEXT,
    rule_ref TEXT NOT NULL DEFAULT 'PDB2019-P24',
    actor_role TEXT NOT NULL,
    opened_at_world_time TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'aktif',
    source TEXT NOT NULL DEFAULT 'user',
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS volunteer_assignments (
    id TEXT PRIMARY KEY,
    personnel_id TEXT NOT NULL UNIQUE,
    posko_id TEXT,
    posko_name TEXT,
    dispatch_id TEXT,
    surat_tugas_number TEXT,
    surat_tugas_issued INTEGER NOT NULL DEFAULT 0,
    health_checked INTEGER NOT NULL DEFAULT 0,
    oriented INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'siaga',
    updated_by_role TEXT NOT NULL,
    updated_at_world_time TEXT NOT NULL,
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS field_reports (
    id TEXT PRIMARY KEY,
    client_temp_id TEXT,
    kalurahan TEXT NOT NULL,
    kapanewon TEXT NOT NULL,
    kabupaten TEXT NOT NULL,
    hazard_type TEXT NOT NULL,
    reporter_name TEXT NOT NULL,
    reporter_unit TEXT NOT NULL,
    summary TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'sedang',
    status TEXT NOT NULL DEFAULT 'menunggu_verifikasi',
    verified_by_role TEXT,
    verified_at_world_time TEXT,
    submitted_by_role TEXT NOT NULL,
    submitted_at_world_time TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'user',
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS assessments (
    id TEXT PRIMARY KEY,
    client_temp_id TEXT,
    kabupaten TEXT NOT NULL,
    origin_unit_id TEXT NOT NULL DEFAULT 'mdmc_pdm_sleman',
    hazard_type TEXT NOT NULL,
    window_hours TEXT NOT NULL DEFAULT '3-12 jam',
    sections_json TEXT NOT NULL,
    report_up_id TEXT,
    status TEXT NOT NULL DEFAULT 'terkirim',
    actor_role TEXT NOT NULL,
    submitted_at_world_time TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'user',
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS sitrep_reports (
    id TEXT PRIMARY KEY,
    sitrep_number INTEGER NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draf',
    sections_json TEXT NOT NULL,
    wa_text TEXT NOT NULL,
    wa_char_count INTEGER NOT NULL,
    fingerprint_ref TEXT NOT NULL,
    report_up_id TEXT,
    created_by_role TEXT NOT NULL,
    approved_by_role TEXT,
    approved_by_jabatan TEXT,
    created_at_world_time TEXT NOT NULL,
    approved_at_world_time TEXT,
    watermark TEXT NOT NULL DEFAULT 'DRAF · SIMULASI',
    source TEXT NOT NULL DEFAULT 'user',
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS hoax_reports (
    id TEXT PRIMARY KEY,
    rumor_title TEXT NOT NULL,
    channel TEXT NOT NULL,
    rumor_excerpt TEXT NOT NULL,
    fact_status TEXT NOT NULL DEFAULT 'HOAKS',
    verification_ref TEXT NOT NULL,
    clarification_draft TEXT NOT NULL,
    published_clarification TEXT,
    published_by_role TEXT,
    published_at_world_time TEXT,
    detected_at_world_time TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'user',
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS meal_feedbacks (
    id TEXT PRIMARY KEY,
    posyan_name TEXT NOT NULL,
    kabupaten TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'keluhan',
    reporter_label TEXT NOT NULL,
    topic TEXT NOT NULL,
    detail TEXT NOT NULL,
    vulnerable_groups_json TEXT NOT NULL DEFAULT '[]',
    fikih_ref TEXT NOT NULL DEFAULT 'FIKIH-RENTAN',
    needs_adjustment TEXT,
    status TEXT NOT NULL DEFAULT 'masuk',
    response_note TEXT,
    handled_by_role TEXT,
    handled_at_world_time TEXT,
    submitted_at_world_time TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'user',
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS lazismu_donations (
    id TEXT PRIMARY KEY,
    donation_type TEXT NOT NULL,
    donor_label TEXT NOT NULL,
    account_number TEXT NOT NULL,
    amount_idr INTEGER NOT NULL DEFAULT 0,
    item_name TEXT,
    quantity INTEGER NOT NULL DEFAULT 0,
    unit TEXT,
    notes TEXT,
    actor_role TEXT NOT NULL,
    received_at_world_time TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'user',
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS lazismu_distributions (
    id TEXT PRIMARY KEY,
    posyan_name TEXT NOT NULL,
    kabupaten TEXT NOT NULL,
    spm_sector TEXT NOT NULL DEFAULT 'pangan',
    amount_idr INTEGER NOT NULL DEFAULT 0,
    item_name TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'paket',
    beneficiaries_count INTEGER NOT NULL DEFAULT 0,
    vulnerable_prioritized INTEGER NOT NULL DEFAULT 1,
    actor_role TEXT NOT NULL,
    distributed_at_world_time TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'user',
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  `CREATE TABLE IF NOT EXISTS lazismu_reports (
    id TEXT PRIMARY KEY,
    report_date TEXT NOT NULL,
    submitted_to_unit TEXT NOT NULL DEFAULT 'pwm_diy',
    cc_units_json TEXT NOT NULL DEFAULT '["mdmc_pp","lazismu_pp"]',
    total_cash_in_idr INTEGER NOT NULL DEFAULT 0,
    total_cash_out_idr INTEGER NOT NULL DEFAULT 0,
    total_natura_in INTEGER NOT NULL DEFAULT 0,
    total_natura_out INTEGER NOT NULL DEFAULT 0,
    audit_lppk_status TEXT NOT NULL DEFAULT 'Belum',
    notes TEXT,
    actor_role TEXT NOT NULL,
    submitted_at_world_time TEXT NOT NULL,
    data_status TEXT NOT NULL DEFAULT 'SIMULASI'
  )`,
  // N22-2: tabel pascabencana Mode Simulasi (sim_aar, sim_recovery); bukan world_events.
  ...POSTDISASTER_SIM_STATEMENTS,
  ...EXERCISE_SIM_STATEMENTS,
  // N23-2: tabel rapat harian Mode Simulasi (sim_meeting, sim_meeting_item); bukan world_events.
  ...MEETING_SIM_STATEMENTS,
  // N23-3: laporan warga Mode Simulasi (sim_citizen_report); bukan world_events.
  ...CITIZEN_SIM_STATEMENTS,
  // Notifikasi pengerahan QRD per unit (Simulasi); versi Live ada di opsDb (`live_unit_notices`).
  ...SIM_NOTICE_STATEMENTS,
];

export async function ensureSchema(client: Client): Promise<void> {
  try {
    await client.execute("PRAGMA busy_timeout = 5000");
  } catch {
    // Abaikan pada driver/lingkungan yang tidak mendukung PRAGMA
  }
  for (const sql of SCHEMA_STATEMENTS) {
    await client.execute(sql);
  }
}

export function createDb(customUrl?: string): DbConnection {
  const url = resolveDbUrl(customUrl);
  const authToken = process.env.MDIS_DB_AUTH_TOKEN?.trim() || undefined;
  const client = createClient(authToken ? { url, authToken } : { url });
  const db = drizzle(client, { schema });
  return { client, db, url };
}

/** Nama tabel simDb (simulasi & tata kelola) — saling lepas dengan {@link getOpsTableNames}. */
export function getSimTableNames(): readonly string[] {
  return tableNamesFromStatements(SCHEMA_STATEMENTS);
}

/** Nama tabel opsDb (operasional Mode Live) — tidak pernah dibuat di simDb. */
export function getOpsTableNames(): readonly string[] {
  return OPS_TABLE_NAMES;
}

/**
 * Membuat skema opsDb (idempoten). Satu `batch` = satu perjalanan jaringan untuk basis data jarak jauh (tanpanya
 * puluhan pernyataan DDL berurutan memperlambat permintaan pertama di Vercel); bila `batch` ditolak, jatuh ke
 * eksekusi berurutan (DDL `IF NOT EXISTS` aman diulang).
 */
export async function ensureOpsSchema(client: Client): Promise<void> {
  try {
    await client.execute("PRAGMA busy_timeout = 5000");
  } catch {
    // Abaikan pada driver/lingkungan yang tidak mendukung PRAGMA
  }
  try {
    await client.batch([...OPS_SCHEMA_STATEMENTS], "write");
  } catch {
    for (const sql of OPS_SCHEMA_STATEMENTS) {
      await client.execute(sql);
    }
  }
}

/** Membuka koneksi opsDb. `customUrl` mengalahkan `MDIS_OPS_DB_URL` (mis. `:memory:` pada tes). */
export function createOpsDb(customUrl?: string): DbConnection {
  const target = resolveOpsDbTarget(customUrl);
  const client = createClient(
    target.authToken ? { url: target.url, authToken: target.authToken } : { url: target.url }
  );
  const db = drizzle(client, { schema });
  return { client, db, url: target.url };
}

const globalForDb = globalThis as unknown as {
  __mdisDbConn?: DbConnection;
  __mdisSchemaReady?: Promise<void>;
  __mdisVercelSeedReady?: Promise<void>;
  __mdisOpsDbConn?: DbConnection;
  __mdisOpsSchemaReady?: Promise<void>;
};

export function getGlobalOpsDb(): DbConnection {
  const target = resolveOpsDbTarget();
  if (!globalForDb.__mdisOpsDbConn || globalForDb.__mdisOpsDbConn.url !== target.url) {
    if (globalForDb.__mdisOpsDbConn) {
      try {
        globalForDb.__mdisOpsDbConn.client.close();
      } catch {
        // Abaikan
      }
    }
    globalForDb.__mdisOpsDbConn = createOpsDb(target.url);
    globalForDb.__mdisOpsSchemaReady = undefined;
  }
  return globalForDb.__mdisOpsDbConn;
}

/** opsDb siap pakai (skema terbentuk). Kegagalan tidak di-cache: permintaan berikutnya mencoba lagi. */
export async function getReadyOpsDb(): Promise<DbConnection> {
  const conn = getGlobalOpsDb();
  if (!globalForDb.__mdisOpsSchemaReady) {
    globalForDb.__mdisOpsSchemaReady = ensureOpsSchema(conn.client).catch((err: unknown) => {
      globalForDb.__mdisOpsSchemaReady = undefined;
      throw err;
    });
  }
  await globalForDb.__mdisOpsSchemaReady;
  return conn;
}

/** Pasangan handle untuk modul Live yang membaca KEDUA basis data (mis. agregator: laporan relawan di sim, insiden di ops). */
export interface LiveDbHandles {
  sim: MdisDb;
  ops: MdisDb;
}

export async function getReadyLiveDbs(): Promise<LiveDbHandles> {
  const [sim, ops] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
  return { sim: sim.db, ops: ops.db };
}

export function getGlobalDb(): DbConnection {
  const targetUrl = resolveDbUrl();
  if (!globalForDb.__mdisDbConn || globalForDb.__mdisDbConn.url !== targetUrl) {
    if (globalForDb.__mdisDbConn) {
      try {
        globalForDb.__mdisDbConn.client.close();
      } catch {
        // Abaikan
      }
    }
    globalForDb.__mdisDbConn = createDb(targetUrl);
    globalForDb.__mdisSchemaReady = undefined;
    globalForDb.__mdisVercelSeedReady = undefined;
  }
  return globalForDb.__mdisDbConn;
}

async function ensureVercelColdStartSeed(conn: DbConnection): Promise<void> {
  if (!isVercelRuntime() || process.env.NODE_ENV === "test") {
    return;
  }
  const res = await conn.client.execute("SELECT COUNT(*) AS cnt FROM org_units");
  const count = Number(res.rows[0]?.cnt ?? 0);
  if (count === 0) {
    const { seedDatabase } = await import("./seed");
    await seedDatabase(conn.db);
  }
}

export async function getReadyDb(): Promise<DbConnection> {
  const conn = getGlobalDb();
  if (!globalForDb.__mdisSchemaReady) {
    globalForDb.__mdisSchemaReady = ensureSchema(conn.client);
  }
  await globalForDb.__mdisSchemaReady;

  if (isVercelRuntime() && process.env.NODE_ENV !== "test") {
    if (!globalForDb.__mdisVercelSeedReady) {
      globalForDb.__mdisVercelSeedReady = ensureVercelColdStartSeed(conn).catch(
        (err) => {
          globalForDb.__mdisVercelSeedReady = undefined;
          throw err;
        }
      );
    }
    await globalForDb.__mdisVercelSeedReady;
  }

  return conn;
}

export async function resetGlobalDbForTests(): Promise<void> {
  if (globalForDb.__mdisOpsDbConn) {
    try {
      globalForDb.__mdisOpsDbConn.client.close();
    } catch {
      // Abaikan
    }
    globalForDb.__mdisOpsDbConn = undefined;
    globalForDb.__mdisOpsSchemaReady = undefined;
  }
  if (globalForDb.__mdisDbConn) {
    try {
      globalForDb.__mdisDbConn.client.close();
    } catch {
      // Abaikan
    }
    globalForDb.__mdisDbConn = undefined;
    globalForDb.__mdisSchemaReady = undefined;
    globalForDb.__mdisVercelSeedReady = undefined;
  }
}
