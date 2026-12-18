import { POSTDISASTER_OPS_STATEMENTS } from "../lib/postdisaster/ddl";
import { CITIZEN_OPS_STATEMENTS } from "../lib/citizen/ddl";
import { MEETING_OPS_STATEMENTS } from "../lib/meeting/ddl";
import { USABILITY_OPS_STATEMENTS } from "../lib/usability/ddl";
import { IMPACT_OPS_STATEMENTS } from "../lib/live/impact/impactDdl";
import { OFFICIAL_IMPORT_OPS_STATEMENTS } from "../lib/live/officialImport/officialImportDdl";
import { ACTION_OPS_STATEMENTS } from "../lib/live/actions/actionDdl";
import { LIVE_NOTICE_STATEMENTS } from "../lib/notices/noticeDdl";

/**
 * N21-1 — Skema `opsDb`: basis data PERSISTEN untuk data operasional Mode Live dan tata kelola.
 *
 * Pemisahan dengan `simDb` (dunia simulasi: deterministik, luring, boleh dibuat ulang):
 *  - tabel di berkas ini TIDAK PERNAH dibuat di `simDb`, dan tabel simulasi tidak pernah dibuat di `opsDb`;
 *  - `world/reset`, `db:reset`, dan `/facts` hanya memakai `simDb` ⇒ tidak terpengaruh isi tabel di sini;
 *  - di Vercel `opsDb` sebaiknya menunjuk basis data jarak jauh (`MDIS_OPS_DB_URL=libsql://…`); tanpa itu berkasnya
 *    sementara dan antarmuka menampilkan spanduk "Penyimpanan sementara — riwayat insiden dapat hilang".
 *
 * `LIVE_TABLE_STATEMENTS` adalah DDL tabel Live yang sebelum N21-1 hidup di `simDb` (kolom identik, sehingga
 * `db:migrate:ops` dapat menyalinnya apa adanya). Tabel baru fase N21 (`users`, `sessions`, `notification_outbox`,
 * `resource_registry`, …) ditambahkan ke daftar ops, bukan ke `simDb`.
 */

export const LIVE_TABLE_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS live_cache (
    key TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    fetched_at INTEGER NOT NULL,
    source TEXT NOT NULL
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

/**
 * Log audit operasional (Mode Live & tata kelola). Kolom `prev_hash`/`hash` disediakan sejak N21-1 agar `N21-3`
 * (rantai hash tak-dapat-diubah) tidak memerlukan `ALTER TABLE`; selama belum dirantai keduanya `NULL`.
 * Berbeda dengan `audit_logs` simulasi, tabel ini TIDAK dihapus oleh `world/reset`.
 */
export const AUDIT_OPS_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS audit_logs_ops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    occurred_at TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    detail_json TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'live',
    prev_hash TEXT,
    hash TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_ops_entity ON audit_logs_ops (entity_type, entity_id)`,
];

/**
 * N21-2 — autentikasi Mode Live: akun, sesi, dan ember pembatasan laju. `password_hash` boleh NULL (akun yang
 * dipulihkan dari cadangan tanpa hash tidak bisa masuk sampai kata sandinya disetel ulang). `sessions` dan
 * `login_attempts` TIDAK ikut cadangan (`DEFAULT_OPS_BACKUP_POLICY`).
 */
export const AUTH_TABLE_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    role_id TEXT NOT NULL,
    org_unit_id TEXT NOT NULL,
    password_hash TEXT,
    must_change_password INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'aktif',
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_login_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    idle_expires_at TEXT NOT NULL,
    revoked_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id)`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
    key TEXT PRIMARY KEY,
    window_start TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0
  )`,
];

/**
 * N21-3 — rekam persetujuan (consent) eksplisit untuk notifikasi (dikonsumsi `N21-4`). `subject_ref` = id pseudonim
 * (mis. `usr_…`), BUKAN nomor telepon/email. Satu baris per (subjek, tujuan, kanal); penarikan mengisi `withdrawn_at`
 * dan pemberian ulang mengosongkannya kembali (riwayat lengkap ada di rantai audit `consent.granted/withdrawn`).
 */
export const PRIVACY_TABLE_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS consent_records (
    id TEXT PRIMARY KEY,
    subject_ref TEXT NOT NULL,
    purpose TEXT NOT NULL,
    channel TEXT NOT NULL,
    policy_version TEXT NOT NULL,
    granted_at TEXT NOT NULL,
    granted_via TEXT NOT NULL,
    withdrawn_at TEXT,
    UNIQUE (subject_ref, purpose, channel)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_consent_records_subject ON consent_records (subject_ref)`,
];

/**
 * N21-4 — kotak keluar notifikasi relawan + titik akhir (endpoint) penerima.
 *  - `notification_outbox`: satu baris per pesan per kanal. `status` ∈ DIANTRIKAN | TERKIRIM | GAGAL |
 *    DITAHAN_BELUM_SETUJU. `idempotency_key` UNIK (pemicu yang sama tidak pernah menghasilkan dua pesan).
 *    `payload_json` hanya berisi parameter templat tanpa data pribadi (wilayah, jenis bahaya, menit, kelas).
 *  - `notification_endpoints`: alamat kanal penerima (langganan Web Push / chat id Telegram / nomor WhatsApp).
 *    `address` adalah DATA PRIBADI (dikecualikan dari cadangan dan dihapus saat persetujuan ditarik).
 */
export const NOTIFICATION_TABLE_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS notification_outbox (
    id TEXT PRIMARY KEY,
    channel TEXT NOT NULL,
    recipient_id TEXT NOT NULL,
    template_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    status TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    idempotency_key TEXT NOT NULL UNIQUE,
    not_before TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    sent_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notification_outbox_status ON notification_outbox (status, not_before)`,
  `CREATE INDEX IF NOT EXISTS idx_notification_outbox_recipient ON notification_outbox (recipient_id, channel, created_at)`,
  `CREATE TABLE IF NOT EXISTS notification_endpoints (
    id TEXT PRIMARY KEY,
    recipient_id TEXT NOT NULL,
    channel TEXT NOT NULL,
    address TEXT NOT NULL,
    unit_label TEXT NOT NULL,
    unit_level TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (recipient_id, channel)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notification_endpoints_recipient ON notification_endpoints (recipient_id)`,
];

/**
 * N21-5 — registri sumber daya yang diperbarui unit sendiri (Mode Live). Satu baris per (unit, jenis). `status` ∈
 * tersedia | bertugas | tidak_tersedia; entri yang `updated_at`-nya lewat ambang (bawaan 72 jam) diperlakukan `unknown`
 * saat dibaca (tidak diubah di basis data). `updated_by` hanya id akun pseudonim (`usr_…`), bukan nama.
 */
export const RESOURCE_TABLE_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS resource_registry (
    id TEXT PRIMARY KEY,
    unit_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    qty INTEGER NOT NULL,
    status TEXT NOT NULL,
    confidence TEXT NOT NULL DEFAULT 'sedang',
    updated_by TEXT NOT NULL,
    updated_role TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (unit_id, kind)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_resource_registry_unit ON resource_registry (unit_id)`,
];

/**
 * N22-1 — pembacaan hidrologi & cuaca Mode Live (`hydro_observations`). Hanya data publik sumber luar; `level` NULL
 * berarti tidak tersedia (bukan 0); ambang hanya bila bersumber. Kunci unik (stasiun, metrik, waktu) membuat
 * penyimpanan ulang pembacaan yang sama idempoten. Bukan data pribadi dan bukan data Simulasi.
 */
export const HYDRO_TABLE_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS hydro_observations (
    id TEXT PRIMARY KEY,
    station_id TEXT NOT NULL,
    river TEXT NOT NULL,
    metric TEXT NOT NULL,
    level REAL,
    unit TEXT NOT NULL,
    threshold_siaga REAL,
    threshold_awas REAL,
    observed_at TEXT NOT NULL,
    source_name TEXT NOT NULL,
    data_origin TEXT NOT NULL,
    fetched_at TEXT NOT NULL,
    UNIQUE (station_id, metric, observed_at)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_hydro_observations_station ON hydro_observations (station_id, metric, observed_at)`,
];
/** Seluruh DDL `opsDb` (urutan = urutan pembuatan). */
export const OPS_SCHEMA_STATEMENTS: readonly string[] = [
  ...LIVE_TABLE_STATEMENTS,
  ...AUDIT_OPS_STATEMENTS,
  ...AUTH_TABLE_STATEMENTS,
  ...PRIVACY_TABLE_STATEMENTS,
  ...NOTIFICATION_TABLE_STATEMENTS,
  ...RESOURCE_TABLE_STATEMENTS,
  ...HYDRO_TABLE_STATEMENTS,
  ...POSTDISASTER_OPS_STATEMENTS,
  ...MEETING_OPS_STATEMENTS,
  ...CITIZEN_OPS_STATEMENTS,
  ...USABILITY_OPS_STATEMENTS,
  ...IMPACT_OPS_STATEMENTS,
  ...ACTION_OPS_STATEMENTS,
  ...OFFICIAL_IMPORT_OPS_STATEMENTS,
  ...LIVE_NOTICE_STATEMENTS,
];

/** Nama tabel dari daftar pernyataan `CREATE TABLE IF NOT EXISTS <nama> (`, urutan kemunculan. */
export function tableNamesFromStatements(statements: readonly string[]): string[] {
  const names: string[] = [];
  for (const statement of statements) {
    const match = /^\s*CREATE TABLE IF NOT EXISTS\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/.exec(statement);
    if (match) names.push(match[1]);
  }
  return names;
}

/** Tabel Live yang dahulu ada di `simDb` (sumber `db:migrate:ops`). */
export const LEGACY_LIVE_TABLE_NAMES: readonly string[] = tableNamesFromStatements(LIVE_TABLE_STATEMENTS);

/** Semua tabel `opsDb`. */
export const OPS_TABLE_NAMES: readonly string[] = tableNamesFromStatements(OPS_SCHEMA_STATEMENTS);
