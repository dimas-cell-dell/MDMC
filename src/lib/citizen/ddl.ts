/**
 * N23-3 - DDL tabel Laporan Warga. `sim_*` => simDb (Mode Simulasi, ikut direset bersama dunia); `live_*` => opsDb
 * (Mode Live, persisten). Bukan bagian `world_events`, sehingga sidik jejak dunia tidak berubah. Tidak ada kolom id
 * pengguna: pelapor hanya diwakili sidik perangkat (pseudonim). Kolom pribadi dikatalogkan di `privacy/classification.ts`.
 */
function statementsFor(prefix: "sim" | "live"): readonly string[] {
  return [
    `CREATE TABLE IF NOT EXISTS ${prefix}_citizen_report (
    id TEXT PRIMARY KEY,
    client_ref TEXT NOT NULL UNIQUE,
    hazard TEXT NOT NULL,
    lat REAL,
    lng REAL,
    place_label TEXT NOT NULL DEFAULT '',
    kabupaten TEXT NOT NULL DEFAULT '',
    detail_text TEXT NOT NULL,
    input_mode TEXT NOT NULL DEFAULT 'ketik',
    photo_b64 TEXT,
    illustration INTEGER NOT NULL DEFAULT 0,
    contact_info TEXT,
    device_hash TEXT NOT NULL,
    consent_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    assignment_id TEXT
  )`,
    `CREATE INDEX IF NOT EXISTS idx_${prefix}_citizen_report_created ON ${prefix}_citizen_report (created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_${prefix}_citizen_report_device ON ${prefix}_citizen_report (device_hash, created_at)`,
  ];
}

export const CITIZEN_SIM_STATEMENTS: readonly string[] = statementsFor("sim");
export const CITIZEN_OPS_STATEMENTS: readonly string[] = statementsFor("live");
