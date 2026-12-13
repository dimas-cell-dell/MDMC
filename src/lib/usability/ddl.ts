/** N22-4 - tabel sesi uji pengguna (opsDb). ANONIM: tanpa nama, kontak, IP, atau id pengguna. */
export const USABILITY_OPS_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS usability_sessions (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    group_label TEXT NOT NULL,
    sus_score REAL NOT NULL,
    answers_json TEXT NOT NULL,
    tasks_json TEXT NOT NULL
  )`,
];