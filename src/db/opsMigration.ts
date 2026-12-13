/**
 * N21-1 — migrasi sekali jalan tabel Live LAMA dari `simDb` ke `opsDb` (`npm.cmd run db:migrate:ops`).
 *
 * Sebelum N21-1, riwayat insiden Live (N18), umpan balik/kamus (N20-3), dan pemantau sumber (N20-5) disimpan di
 * basis data simulasi. Setelah pemisahan, aplikasi membaca tabel yang sama di `opsDb`; fungsi ini menyalin isi lama
 * agar riwayat tidak "hilang dari pandangan". Sifatnya:
 *  - NON-DESTRUKTIF: tidak ada baris/tabel di `simDb` yang diubah atau dihapus;
 *  - IDEMPOTEN: `INSERT OR IGNORE` untuk tabel ber-kunci utama; baris audit lama (mode `live`) dilewati bila
 *    baris identik (waktu, peran, aksi, entitas, detail) sudah ada di `audit_logs_ops`;
 *  - TOLERAN skema lama: hanya kolom yang ada di kedua sisi yang disalin;
 *  - terverifikasi: laporan memuat jumlah baris lama/tersalin/sudah ada dan `verified` per tabel.
 */
import type { Client, InStatement } from "@libsql/client";
import { canonicalJson } from "../lib/audit/auditChain";
import { appendChainedAuditRow } from "../lib/audit/auditChainStore";
import { LEGACY_LIVE_TABLE_NAMES } from "./opsSchema";

export interface LegacyTableReport {
  legacyRows: number;
  copied: number;
  alreadyPresent: number;
  /** `copied + alreadyPresent = legacyRows` dan selisih jumlah baris ops = `copied`. */
  verified: boolean;
}

export interface LegacyAuditReport {
  legacyRows: number;
  copied: number;
  alreadyPresent: number;
}

export interface LegacyMigrationReport {
  ok: boolean;
  legacyTablesFound: string[];
  tables: Record<string, LegacyTableReport>;
  auditLive: LegacyAuditReport;
  totalCopied: number;
}

const CHUNK = 500;

async function listTables(client: Client): Promise<Set<string>> {
  const res = await client.execute("SELECT name FROM sqlite_master WHERE type = 'table'");
  return new Set(res.rows.map((row) => String(row.name)));
}

async function countRows(client: Client, table: string): Promise<number> {
  const res = await client.execute(`SELECT COUNT(*) AS n FROM ${table}`);
  return Number(res.rows[0]?.n ?? 0);
}

async function columnsOf(client: Client, table: string): Promise<string[]> {
  const info = await client.execute(`PRAGMA table_info(${table})`);
  return info.rows.map((row) => String(row.name));
}

async function runChunks(client: Client, statements: InStatement[]): Promise<number> {
  let affected = 0;
  for (let start = 0; start < statements.length; start += CHUNK) {
    const results = await client.batch(statements.slice(start, start + CHUNK), "write");
    for (const result of results) affected += result.rowsAffected;
  }
  return affected;
}

async function migrateTable(simClient: Client, opsClient: Client, table: string): Promise<LegacyTableReport> {
  const legacy = await simClient.execute(`SELECT * FROM ${table} ORDER BY rowid`);
  const opsColumns = new Set(await columnsOf(opsClient, table));
  const columns = legacy.columns.filter((column) => opsColumns.has(column));
  const before = await countRows(opsClient, table);

  let copied = 0;
  if (legacy.rows.length > 0 && columns.length > 0) {
    const sql = `INSERT OR IGNORE INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`;
    const statements: InStatement[] = legacy.rows.map((row) => ({
      sql,
      args: columns.map((column) => {
        const value = row[column];
        return typeof value === "bigint" ? Number(value) : (value as string | number | null);
      }),
    }));
    copied = await runChunks(opsClient, statements);
  }

  const after = await countRows(opsClient, table);
  const alreadyPresent = legacy.rows.length - copied;
  return {
    legacyRows: legacy.rows.length,
    copied,
    alreadyPresent,
    verified: after - before === copied && copied + alreadyPresent === legacy.rows.length,
  };
}

function auditKey(parts: readonly unknown[]): string {
  return JSON.stringify(parts.map((part) => (part === null || part === undefined ? null : String(part))));
}

/** Detail dalam bentuk kanonik (kunci terurut) agar kunci dedupe sama untuk teks lama dan baris berantai. */
function canonicalDetailText(text: unknown): string {
  const raw = text === null || text === undefined ? "" : String(text);
  try {
    return canonicalJson(JSON.parse(raw) as unknown);
  } catch {
    return raw;
  }
}

/** Detail lama → objek untuk penulis berantai (teks yang bukan objek JSON dibungkus, tidak dibuang). */
function legacyDetailObject(text: unknown): Record<string, unknown> {
  const raw = text === null || text === undefined ? "" : String(text);
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    return { legacyValue: parsed };
  } catch {
    return { legacyRaw: raw };
  }
}

/**
 * Baris audit Live lama masuk lewat PENULIS BERANTAI (N21-3) — bukan `INSERT` langsung — sehingga rantai hash di
 * `audit_logs_ops` tidak terputus walau migrasi dijalankan setelah penulisan baru dimulai.
 */
async function migrateLiveAudit(simClient: Client, opsClient: Client): Promise<LegacyAuditReport> {
  const legacy = await simClient.execute("SELECT * FROM audit_logs WHERE mode = 'live' ORDER BY id");
  if (legacy.rows.length === 0) return { legacyRows: 0, copied: 0, alreadyPresent: 0 };

  const existing = await opsClient.execute(
    "SELECT occurred_at, actor_role, action, entity_type, entity_id, detail_json FROM audit_logs_ops"
  );
  const seen = new Set(
    existing.rows.map((row) =>
      auditKey([
        row.occurred_at,
        row.actor_role,
        row.action,
        row.entity_type,
        row.entity_id,
        canonicalDetailText(row.detail_json),
      ])
    )
  );

  let copied = 0;
  for (const row of legacy.rows) {
    const key = auditKey([
      row.world_time,
      row.actor_role,
      row.action,
      row.entity_type,
      row.entity_id,
      canonicalDetailText(row.detail_json),
    ]);
    if (seen.has(key)) continue;
    seen.add(key);
    await appendChainedAuditRow(opsClient, {
      at: String(row.world_time),
      actorRole: String(row.actor_role),
      action: String(row.action),
      entityType: String(row.entity_type),
      entityId: String(row.entity_id),
      detail: legacyDetailObject(row.detail_json),
      mode: "live",
    });
    copied += 1;
  }
  return { legacyRows: legacy.rows.length, copied, alreadyPresent: legacy.rows.length - copied };
}

/**
 * Menyalin tabel Live lama di `simClient` ke `opsClient` (skema ops harus sudah dibuat). Mengembalikan laporan;
 * `ok=false` bila ada tabel yang tidak lolos verifikasi hitungan.
 */
export async function migrateLegacyLiveTables(simClient: Client, opsClient: Client): Promise<LegacyMigrationReport> {
  const present = await listTables(simClient);
  const legacyTablesFound = LEGACY_LIVE_TABLE_NAMES.filter((name) => present.has(name));

  const tables: Record<string, LegacyTableReport> = {};
  for (const table of legacyTablesFound) {
    tables[table] = await migrateTable(simClient, opsClient, table);
  }

  const auditLive = present.has("audit_logs")
    ? await migrateLiveAudit(simClient, opsClient)
    : { legacyRows: 0, copied: 0, alreadyPresent: 0 };

  const totalCopied =
    Object.values(tables).reduce((sum, report) => sum + report.copied, 0) + auditLive.copied;
  const ok = Object.values(tables).every((report) => report.verified);
  return { ok, legacyTablesFound, tables, auditLive, totalCopied };
}
