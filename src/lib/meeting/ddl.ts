/**
 * N23-2 - DDL tabel Rapat Harian. `sim_*` => simDb (Mode Simulasi, ikut direset bersama dunia); `live_*` => opsDb
 * (Mode Live, persisten). Bukan bagian `world_events`, sehingga sidik jejak dunia tidak berubah. Teks mentah rapat
 * TIDAK disimpan: hanya sidik (hash) dan jumlah karakter; butir hasil ekstraksi menyimpan kalimat butirnya saja.
 */
function statementsFor(prefix: "sim" | "live"): readonly string[] {
  return [
    `CREATE TABLE IF NOT EXISTS ${prefix}_meeting (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    source TEXT NOT NULL,
    text_hash TEXT NOT NULL,
    char_count INTEGER NOT NULL,
    meeting_date TEXT NOT NULL,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    created_by_role TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
    `CREATE TABLE IF NOT EXISTS ${prefix}_meeting_item (
    id TEXT PRIMARY KEY,
    meeting_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    type TEXT NOT NULL,
    text TEXT NOT NULL,
    owner_title TEXT,
    owner_unit TEXT,
    due_date TEXT,
    flag TEXT,
    status TEXT NOT NULL DEFAULT 'USULAN',
    ratified_by_role TEXT,
    ratified_at TEXT,
    done INTEGER NOT NULL DEFAULT 0,
    dispatched_kind TEXT,
    dispatched_at TEXT
  )`,
    `CREATE INDEX IF NOT EXISTS idx_${prefix}_meeting_item_meeting ON ${prefix}_meeting_item (meeting_id, seq)`,
  ];
}

export const MEETING_SIM_STATEMENTS: readonly string[] = statementsFor("sim");
export const MEETING_OPS_STATEMENTS: readonly string[] = statementsFor("live");
