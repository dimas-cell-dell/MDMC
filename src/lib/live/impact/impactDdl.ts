/**
 * N25-7 - DDL riwayat dampak dan koreksi manusia (opsDb saja; tidak pernah di simDb). Idempoten (`IF NOT EXISTS`) dan
 * dijalankan oleh `ensureOpsSchema`/`npm run db:push:ops`. Payload JSON disimpan di tabel ini; `live_incident_timeline`
 * hanya memuat baris ringkas (IMPACT_SNAPSHOT/IMPACT_CORRECTION) untuk tampilan linimasa. Tidak ada kolom nama/kontak.
 */
export const IMPACT_OPS_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS live_impact_snapshot (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL,
    as_of TEXT NOT NULL,
    phase TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    headline_basis TEXT NOT NULL,
    sources_json TEXT NOT NULL,
    snapshot_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_live_impact_snapshot_incident ON live_impact_snapshot (incident_id, as_of)`,
  `CREATE TABLE IF NOT EXISTS live_impact_correction (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL,
    field TEXT NOT NULL,
    action TEXT NOT NULL,
    min_value REAL,
    max_value REAL,
    reason TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    actor_user_id TEXT,
    original_json TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_live_impact_correction_incident ON live_impact_correction (incident_id, created_at)`,
];