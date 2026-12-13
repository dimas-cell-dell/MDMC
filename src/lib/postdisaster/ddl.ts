/**
 * N22-2 — DDL tabel pascabencana. `sim_*` ⇒ simDb (Mode Simulasi, ikut direset bersama dunia); `live_*` ⇒ opsDb
 * (Mode Live, persisten). Bukan bagian `world_events`, sehingga sidik jejak dunia tidak berubah.
 */
function statementsFor(prefix: "sim" | "live"): readonly string[] {
  return [
    `CREATE TABLE IF NOT EXISTS ${prefix}_aar (
    incident_id TEXT PRIMARY KEY,
    incident_title TEXT NOT NULL,
    hazard TEXT NOT NULL,
    closed_at TEXT NOT NULL,
    planned TEXT NOT NULL DEFAULT '',
    happened TEXT NOT NULL DEFAULT '',
    gap TEXT NOT NULL DEFAULT '',
    cause TEXT NOT NULL DEFAULT '',
    actions_json TEXT NOT NULL DEFAULT '[]',
    updated_by_role TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
    `CREATE TABLE IF NOT EXISTS ${prefix}_recovery (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'rencana',
    estimated_cost_idr INTEGER,
    lazismu_reference TEXT,
    updated_by_role TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
    `CREATE INDEX IF NOT EXISTS idx_${prefix}_recovery_incident ON ${prefix}_recovery (incident_id)`,
  ];
}

export const POSTDISASTER_SIM_STATEMENTS: readonly string[] = statementsFor("sim");
export const POSTDISASTER_OPS_STATEMENTS: readonly string[] = statementsFor("live");