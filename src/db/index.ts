import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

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

export function resolveDbUrl(customUrl?: string): string {
  const configured = customUrl ?? process.env.MDIS_DB_URL;
  if (configured && configured.trim().length > 0) {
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

  const defaultPath = getDefaultDbFilePath();
  fs.mkdirSync(path.dirname(defaultPath), { recursive: true });
  return pathToFileURL(defaultPath).href;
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
  `CREATE TABLE IF NOT EXISTS live_cache (
    key TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    fetched_at INTEGER NOT NULL,
    source TEXT NOT NULL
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
  `CREATE TABLE IF NOT EXISTS osint_signals (
    id TEXT PRIMARY KEY,
    platform TEXT NOT NULL,
    post_url TEXT,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    location_text TEXT NOT NULL,
    hazard_type TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    kabupaten_codes_json TEXT NOT NULL DEFAULT '[]',
    kabupaten_names_json TEXT NOT NULL DEFAULT '[]',
    kalurahan_names_json TEXT NOT NULL DEFAULT '[]',
    osint_status TEXT NOT NULL DEFAULT 'BELUM_DIVERIFIKASI',
    actor_role TEXT NOT NULL DEFAULT 'operator_diy',
    created_at TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'live'
  )`,
  `CREATE TABLE IF NOT EXISTS verification_assignments (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL,
    incident_title TEXT NOT NULL,
    region_name TEXT NOT NULL,
    hazard_type TEXT NOT NULL,
    assigned_unit TEXT NOT NULL,
    assignee_name TEXT NOT NULL,
    assignee_contact TEXT,
    deadline_minutes INTEGER NOT NULL DEFAULT 45,
    checklist_json TEXT NOT NULL,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'ASSIGNED',
    result_summary TEXT,
    confirmed_hazard_type TEXT,
    confirmed_affected INTEGER,
    confirmed_displaced INTEGER,
    confirmed_source TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_verification_assignments_incident_id ON verification_assignments (incident_id)`,
  `CREATE TABLE IF NOT EXISTS live_incidents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    hazard_type TEXT NOT NULL,
    province TEXT NOT NULL,
    regency TEXT NOT NULL,
    local_mention TEXT,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    geo_precision TEXT NOT NULL DEFAULT 'kabupaten',
    trust_tier TEXT NOT NULL DEFAULT 'TIER_3_PERLU_VERIFIKASI',
    lifecycle_status TEXT NOT NULL DEFAULT 'AKTIF_TERKONFIRMASI',
    confirmation_state TEXT,
    official_status TEXT,
    internal_alert_level TEXT,
    damaged_houses INTEGER,
    submerged_houses INTEGER,
    water_level_cm INTEGER,
    affected_estimate INTEGER,
    displaced_estimate INTEGER,
    shakemap_url TEXT,
    felt_report TEXT,
    sources_json TEXT NOT NULL DEFAULT '[]',
    metadata_json TEXT NOT NULL DEFAULT '{}',
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    event_time TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_live_incidents_event_time ON live_incidents (event_time)`,
  `CREATE INDEX IF NOT EXISTS idx_live_incidents_lifecycle ON live_incidents (lifecycle_status)`,
  `CREATE TABLE IF NOT EXISTS live_incident_timeline (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    source_name TEXT NOT NULL,
    summary TEXT NOT NULL,
    source_url TEXT,
    occurred_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_live_incident_timeline_incident_id ON live_incident_timeline (incident_id)`,
  `CREATE TABLE IF NOT EXISTS news_feedback (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL,
    incident_title TEXT NOT NULL,
    hazard_type TEXT NOT NULL DEFAULT '',
    source_name TEXT NOT NULL DEFAULT '',
    incident_occurred_at TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL,
    reported_by_role TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_news_feedback_incident_id ON news_feedback (incident_id)`,
  `CREATE INDEX IF NOT EXISTS idx_news_feedback_reason ON news_feedback (reason)`,
  `CREATE TABLE IF NOT EXISTS news_dictionary_candidates (
    id TEXT PRIMARY KEY,
    phrase TEXT NOT NULL,
    kind TEXT NOT NULL,
    support_count INTEGER NOT NULL,
    example_titles_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'USULAN',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    decided_by_role TEXT,
    decided_by_jabatan TEXT,
    decided_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_news_dictionary_candidates_status ON news_dictionary_candidates (status)`,
  `CREATE TABLE IF NOT EXISTS source_health_state (
    source_id TEXT PRIMARY KEY,
    first_tracked_ms INTEGER NOT NULL,
    last_status TEXT NOT NULL DEFAULT 'offline',
    last_status_ms INTEGER NOT NULL,
    last_success_ms INTEGER,
    retry_marker_ms INTEGER,
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    first_failure_ms INTEGER,
    newest_item_ms INTEGER,
    paused INTEGER NOT NULL DEFAULT 0,
    paused_at_ms INTEGER,
    paused_reason TEXT,
    resumed_at_ms INTEGER,
    resumed_by_role TEXT,
    active_alerts_json TEXT NOT NULL DEFAULT '[]',
    updated_at_ms INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS source_item_log (
    source_id TEXT NOT NULL,
    item_key TEXT NOT NULL,
    first_seen_ms INTEGER NOT NULL,
    outcome TEXT NOT NULL,
    incident_id TEXT,
    PRIMARY KEY (source_id, item_key)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_source_item_log_seen ON source_item_log (first_seen_ms)`,
  `CREATE INDEX IF NOT EXISTS idx_source_item_log_incident ON source_item_log (incident_id)`,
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

const globalForDb = globalThis as unknown as {
  __mdisDbConn?: DbConnection;
  __mdisSchemaReady?: Promise<void>;
  __mdisVercelSeedReady?: Promise<void>;
};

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
