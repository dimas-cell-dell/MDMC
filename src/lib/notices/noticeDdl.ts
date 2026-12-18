/**
 * Notifikasi pengerahan QRD per unit. Dua tabel berbentuk sama, terpisah demi isolasi Live vs Simulasi:
 * `unit_notices` (simDb; dikosongkan saat world/reset) dan `live_unit_notices` (opsDb; selamat dari world/reset).
 * Hanya id unit/peran pseudonim dan teks templat; tanpa nama orang atau kontak.
 */
export const SIM_NOTICE_TABLE = "unit_notices";
export const LIVE_NOTICE_TABLE = "live_unit_notices";

function noticeStatements(table: string): readonly string[] {
  return [
    `CREATE TABLE IF NOT EXISTS ${table} (
    id TEXT PRIMARY KEY,
    dispatch_id TEXT NOT NULL,
    incident_id TEXT,
    to_unit_id TEXT NOT NULL,
    from_unit_id TEXT NOT NULL,
    channel TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    target_label TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'baru',
    created_at TEXT NOT NULL,
    created_by_role TEXT NOT NULL,
    read_at TEXT,
    ack_at TEXT,
    ack_by_role TEXT,
    forwarded_at TEXT,
    parent_notice_id TEXT
  )`,
    `CREATE INDEX IF NOT EXISTS idx_${table}_to ON ${table} (to_unit_id, status)`,
  ];
}

export const SIM_NOTICE_STATEMENTS: readonly string[] = noticeStatements(SIM_NOTICE_TABLE);
export const LIVE_NOTICE_STATEMENTS: readonly string[] = noticeStatements(LIVE_NOTICE_TABLE);
