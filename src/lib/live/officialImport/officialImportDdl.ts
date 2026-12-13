/**
 * N25-10 - DDL baris impor laporan resmi BNPB/BPBD (opsDb saja; tidak pernah di simDb). Idempoten (`IF NOT EXISTS`),
 * dijalankan oleh `ensureOpsSchema`. Baris lahir `USULAN`; hanya `DISAHKAN` oleh manusia berwenang yang menjadi bidang
 * `RESMI`. Tidak ada kolom nama/kontak (pagar privasi I-12: teks tempelan yang berisi nomor/kontak disamarkan sebelum disimpan).
 */
export const OFFICIAL_IMPORT_OPS_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS official_import_row (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL,
    row_index INTEGER NOT NULL,
    status TEXT NOT NULL,
    hazard TEXT NOT NULL,
    hazards_json TEXT NOT NULL,
    province TEXT,
    regency TEXT NOT NULL,
    source_label TEXT NOT NULL,
    doc_title TEXT,
    publisher TEXT,
    doc_date TEXT,
    period_label TEXT,
    values_json TEXT NOT NULL,
    raw_line TEXT NOT NULL,
    warnings_json TEXT NOT NULL,
    incident_id TEXT,
    created_incident INTEGER NOT NULL DEFAULT 0,
    decided_by_role TEXT,
    decided_by_user TEXT,
    decided_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_official_import_row_status ON official_import_row (status, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_official_import_row_incident ON official_import_row (incident_id)`,
];
