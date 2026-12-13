/**
 * N21-1 — cadangan & pemulihan `opsDb` (`npm.cmd run db:backup` / `db:restore`).
 *
 * Format: satu berkas JSON bertanda waktu UTC di `data/backup/` (git-ignored) berisi tabel ops
 * (`{ columns, rows }` per tabel, urut `rowid`). Berkas TIDAK memuat URL basis data, token, maupun kata sandi:
 *  - URL/token tidak pernah masuk ke fungsi ini (hanya `Client` yang sudah terbuka);
 *  - {@link BackupPolicy} mengecualikan tabel/mengosongkan kolom rahasia. Sejak N21-2 bawaannya mengecualikan
 *    `sessions` dan `login_attempts` (keadaan sementara) dan mengosongkan `users.password_hash`: akun hasil
 *    pemulihan tidak dapat masuk sampai admin menyetel ulang kata sandinya. Kartu yang menambah tabel berisi rahasia
 *    WAJIB menambahkannya ke {@link DEFAULT_OPS_BACKUP_POLICY} beserta tesnya.
 *
 * Pemulihan bersifat atomik (satu `batch` = satu transaksi) dan menolak menimpa basis data yang sudah berisi
 * kecuali `replace: true`. Tabel sementara ({@link VOLATILE_OPS_TABLES}) TIDAK PERNAH dipulihkan dari berkas apa pun
 * dan dikosongkan saat `replace` ⇒ pemulihan selalu mencabut semua sesi.
 */
import fs from "node:fs";
import path from "node:path";
import type { Client, InStatement } from "@libsql/client";
import { OPS_TABLE_NAMES } from "./opsSchema";

export const OPS_BACKUP_FORMAT = "mdis-ops-backup";
export const OPS_BACKUP_VERSION = 1;

export type BackupValue = string | number | null;

export interface BackupTable {
  columns: string[];
  rows: Array<Record<string, BackupValue>>;
}

export interface OpsBackup {
  format: typeof OPS_BACKUP_FORMAT;
  version: number;
  /** Waktu pembuatan cadangan (ISO 8601, UTC). */
  createdAt: string;
  tables: Record<string, BackupTable>;
}

export interface BackupPolicy {
  /** Tabel yang tidak boleh ikut cadangan (mis. sesi aktif). */
  excludeTables?: readonly string[];
  /** Kolom yang nilainya dikosongkan (`null`) di cadangan (mis. hash kata sandi). */
  redactColumns?: Readonly<Record<string, readonly string[]>>;
}

/**
 * Tabel keadaan sementara/rahasia: sesi login aktif, penghitung percobaan masuk, dan alamat kanal notifikasi
 * (`notification_endpoints` — data pribadi; penerima mendaftar ulang setelah pemulihan). Tidak dicadangkan dan tidak
 * dipulihkan.
 */
export const VOLATILE_OPS_TABLES = ["sessions", "login_attempts", "notification_endpoints"] as const;

export const DEFAULT_OPS_BACKUP_POLICY: BackupPolicy = {
  excludeTables: VOLATILE_OPS_TABLES,
  redactColumns: { users: ["password_hash"] },
};

export interface RestoreSummary {
  /** Jumlah baris yang dipulihkan per tabel. */
  tables: Record<string, number>;
  totalRows: number;
}

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;
const BACKUP_FILE_PREFIX = "ops-backup-";
const BACKUP_FILE_PATTERN = /^ops-backup-\d{8}-\d{6}\.json$/;
const INSERT_CHUNK = 500;

function toBackupValue(value: unknown, table: string, column: string): BackupValue {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number") return value;
  if (typeof value === "bigint") {
    if (value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) return Number(value);
    throw new Error(`Nilai bilangan bulat terlalu besar pada ${table}.${column}.`);
  }
  throw new Error(`Tipe nilai tidak didukung pada ${table}.${column} (hanya teks, angka, dan NULL).`);
}

/** Mengekspor seluruh tabel ops ke struktur cadangan (deterministik: tabel urut skema, baris urut `rowid`). */
export async function exportOpsBackup(
  client: Client,
  nowIso: string,
  options: { policy?: BackupPolicy } = {}
): Promise<OpsBackup> {
  const policy = options.policy ?? DEFAULT_OPS_BACKUP_POLICY;
  const excluded = new Set(policy.excludeTables ?? []);
  const tables: Record<string, BackupTable> = {};
  for (const name of OPS_TABLE_NAMES) {
    if (excluded.has(name)) continue;
    const res = await client.execute(`SELECT * FROM ${name} ORDER BY rowid`);
    const columns = [...res.columns];
    const redacted = new Set(policy.redactColumns?.[name] ?? []);
    const rows = res.rows.map((row) => {
      const out: Record<string, BackupValue> = {};
      for (const column of columns) {
        out[column] = redacted.has(column) ? null : toBackupValue(row[column], name, column);
      }
      return out;
    });
    tables[name] = { columns, rows };
  }
  return { format: OPS_BACKUP_FORMAT, version: OPS_BACKUP_VERSION, createdAt: nowIso, tables };
}

export function serializeOpsBackup(backup: OpsBackup): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Memvalidasi teks cadangan: format, versi, nama tabel (hanya tabel ops), nama kolom (identifier aman), dan tipe nilai. */
export function parseOpsBackup(text: string): OpsBackup {
  const raw: unknown = JSON.parse(text);
  if (!isRecord(raw) || raw.format !== OPS_BACKUP_FORMAT) {
    throw new Error(`Berkas bukan cadangan opsDb MDIS (format harus "${OPS_BACKUP_FORMAT}").`);
  }
  if (raw.version !== OPS_BACKUP_VERSION) {
    throw new Error(`Versi cadangan ${String(raw.version)} tidak didukung (didukung: ${OPS_BACKUP_VERSION}).`);
  }
  if (typeof raw.createdAt !== "string" || !isRecord(raw.tables)) {
    throw new Error("Cadangan rusak: createdAt/tables tidak valid.");
  }
  const known = new Set<string>(OPS_TABLE_NAMES);
  const tables: Record<string, BackupTable> = {};
  for (const [name, table] of Object.entries(raw.tables)) {
    if (!known.has(name)) {
      throw new Error(`Tabel "${name}" bukan tabel opsDb sehingga tidak dapat dipulihkan.`);
    }
    if (!isRecord(table) || !Array.isArray(table.columns) || !Array.isArray(table.rows)) {
      throw new Error(`Cadangan rusak pada tabel ${name}: columns/rows tidak valid.`);
    }
    const columns: string[] = [];
    for (const column of table.columns) {
      if (typeof column !== "string" || !IDENTIFIER.test(column)) {
        throw new Error(`Nama kolom tidak valid pada tabel ${name}.`);
      }
      columns.push(column);
    }
    const rows: Array<Record<string, BackupValue>> = [];
    for (const row of table.rows) {
      if (!isRecord(row)) throw new Error(`Cadangan rusak pada tabel ${name}: baris bukan objek.`);
      const out: Record<string, BackupValue> = {};
      for (const column of columns) {
        const value = row[column];
        if (value !== null && typeof value !== "string" && typeof value !== "number") {
          throw new Error(`Nilai tidak valid pada ${name}.${column}.`);
        }
        out[column] = value === undefined ? null : value;
      }
      rows.push(out);
    }
    tables[name] = { columns, rows };
  }
  return { format: OPS_BACKUP_FORMAT, version: OPS_BACKUP_VERSION, createdAt: raw.createdAt, tables };
}

/** Memulihkan cadangan ke opsDb. Tanpa `replace`, menolak bila ada tabel tujuan yang sudah berisi. Atomik. */
export async function restoreOpsBackup(
  client: Client,
  backup: OpsBackup,
  options: { replace?: boolean } = {}
): Promise<RestoreSummary> {
  const volatile = new Set<string>(VOLATILE_OPS_TABLES);
  const names = OPS_TABLE_NAMES.filter((name) => backup.tables[name] !== undefined && !volatile.has(name));

  for (const name of names) {
    const info = await client.execute(`PRAGMA table_info(${name})`);
    const actual = new Set(info.rows.map((row) => String(row.name)));
    for (const column of backup.tables[name].columns) {
      if (!actual.has(column)) {
        throw new Error(`Kolom "${column}" tidak ada pada tabel ${name} di basis data tujuan (skema berbeda).`);
      }
    }
  }

  if (!options.replace) {
    for (const name of names) {
      const res = await client.execute(`SELECT COUNT(*) AS n FROM ${name}`);
      const count = Number(res.rows[0]?.n ?? 0);
      if (count > 0) {
        throw new Error(
          `Basis data ops tidak kosong: tabel ${name} berisi ${count} baris. Gunakan replace untuk menimpa seluruh isi.`
        );
      }
    }
  }

  const statements: InStatement[] = [];
  if (options.replace) {
    for (const name of names) statements.push(`DELETE FROM ${name}`);
    // Pemulihan mengganti dasar akun ⇒ semua sesi dan penghitung percobaan masuk lama dicabut.
    for (const name of VOLATILE_OPS_TABLES) statements.push(`DELETE FROM ${name}`);
  }
  const summary: RestoreSummary = { tables: {}, totalRows: 0 };
  for (const name of names) {
    const { columns, rows } = backup.tables[name];
    summary.tables[name] = rows.length;
    summary.totalRows += rows.length;
    if (columns.length === 0) continue;
    const sql = `INSERT INTO ${name} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`;
    for (const row of rows) {
      statements.push({ sql, args: columns.map((column) => row[column] ?? null) });
    }
  }
  if (statements.length > 0) {
    await client.batch(statements, "write");
  }
  return summary;
}

/** `ops-backup-YYYYMMDD-HHMMSS.json` (UTC; urutan nama = urutan waktu). */
export function buildBackupFileName(nowIso: string): string {
  const time = new Date(nowIso);
  if (Number.isNaN(time.getTime())) {
    throw new Error(`Waktu cadangan tidak valid: ${nowIso}`);
  }
  const stamp = time.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  return `${BACKUP_FILE_PREFIX}${stamp}.json`;
}

export interface WrittenBackup {
  filePath: string;
  tables: Record<string, number>;
  totalRows: number;
}

/** Mengekspor lalu menulis berkas cadangan baru ke `dir` (tidak menimpa berkas yang sudah ada). */
export async function writeOpsBackupFile(
  client: Client,
  dir: string,
  nowIso: string,
  options: { policy?: BackupPolicy } = {}
): Promise<WrittenBackup> {
  const backup = await exportOpsBackup(client, nowIso, options);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, buildBackupFileName(nowIso));
  fs.writeFileSync(filePath, serializeOpsBackup(backup), { encoding: "utf8", flag: "wx" });
  const tables: Record<string, number> = {};
  let totalRows = 0;
  for (const [name, table] of Object.entries(backup.tables)) {
    tables[name] = table.rows.length;
    totalRows += table.rows.length;
  }
  return { filePath, tables, totalRows };
}

export function readOpsBackupFile(filePath: string): OpsBackup {
  return parseOpsBackup(fs.readFileSync(filePath, "utf8"));
}

/** Berkas cadangan terbaru di `dir` (berdasarkan nama bertanda waktu) atau `null`. */
export function findLatestBackupFile(dir: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const names = fs
    .readdirSync(dir)
    .filter((name) => BACKUP_FILE_PATTERN.test(name))
    .sort();
  const latest = names[names.length - 1];
  return latest === undefined ? null : path.join(dir, latest);
}
