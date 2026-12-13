/**
 * N25-8 - DDL status kartu tindakan (opsDb saja; tidak pernah di simDb). Idempoten (`IF NOT EXISTS`), dijalankan oleh
 * `ensureOpsSchema`/`npm run db:push:ops`. Hanya id peran/pengguna pseudonim; tanpa nama/kontak.
 */
export const ACTION_OPS_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS action_card_state (
    card_id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL,
    state TEXT NOT NULL,
    reason TEXT,
    by_role TEXT NOT NULL,
    by_user_id TEXT,
    outbox_status TEXT,
    assignment_id TEXT,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_action_card_state_incident ON action_card_state (incident_id)`,
];
