/**
 * N21-3 — PENULIS TUNGGAL log audit operasional berantai hash, pada tingkat klien libsql.
 *
 * Satu-satunya tempat yang boleh melakukan `INSERT` ke `audit_logs_ops` (dijaga `tests/unit/n21-audit-chain.test.ts`).
 * Tidak ada fungsi ubah/hapus: log hanya bertambah. Pembacaan untuk verifikasi memakai halaman berurutan `id`.
 *
 * Penulisan = "bandingkan-lalu-tulis" (CAS) dalam SATU pernyataan SQL, sehingga aman terhadap penulis serentak,
 * termasuk dari koneksi/proses lain ke basis data yang sama (SQLite menserialkan penulisan; Turso/libsql jarak jauh
 * menjalankan satu pernyataan secara atomik):
 *
 *   1. baca hash baris terakhir  → `prevHash` (atau genesis bila tabel kosong / baris terakhir belum berhash);
 *   2. hitung `hash = sha256(prevHash + canonicalJson(entri))`;
 *   3. `INSERT … SELECT … WHERE hash-terakhir-sekarang = prevHash` — bila penulis lain menyela, 0 baris tertulis
 *      dan langkah 1–3 diulang dengan hash terbaru.
 *
 * Di dalam satu proses, penulisan pada klien yang sama juga diantrikan agar tidak membuang pernyataan percuma.
 * Baris lama tanpa hash (sebelum N21-3) TIDAK diubah: rantai baru dimulai dari genesis tepat setelahnya, dan
 * pemverifikasi melaporkannya sebagai `legacyUnchainedRows`.
 */
import type { Client, Row } from "@libsql/client";
import {
  AUDIT_GENESIS_HASH,
  AuditChainVerifier,
  canonicalJson,
  computeAuditHash,
  type AuditChainReport,
  type AuditStoredRow,
  type AuditVerifyOptions,
} from "./auditChain";

export interface OpsAuditEntry {
  /** Waktu NYATA kejadian (ISO 8601). */
  at: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  /** TIDAK BOLEH memuat data pribadi (nama, kontak, lokasi presisi) — gunakan id/pengenal pseudonim. */
  detail: Record<string, unknown>;
  /** Bawaan `"live"`. */
  mode?: string;
}

export interface AppendedAuditRow {
  id: number;
  hash: string;
  prevHash: string;
}

const MAX_APPEND_ATTEMPTS = 200;
const DEFAULT_PAGE_SIZE = 500;
const MAX_PAGE_SIZE = 5000;

const queueTails = new WeakMap<Client, Promise<unknown>>();

function enqueue<T>(client: Client, task: () => Promise<T>): Promise<T> {
  const previous = queueTails.get(client) ?? Promise.resolve();
  const run = previous.then(task);
  queueTails.set(
    client,
    run.then(
      () => undefined,
      () => undefined
    )
  );
  return run;
}

async function appendOnce(client: Client, entry: OpsAuditEntry): Promise<AppendedAuditRow> {
  const mode = entry.mode ?? "live";
  const detailJson = canonicalJson(entry.detail);
  const detail = JSON.parse(detailJson) as unknown;

  for (let attempt = 1; attempt <= MAX_APPEND_ATTEMPTS; attempt += 1) {
    const last = await client.execute("SELECT hash FROM audit_logs_ops ORDER BY id DESC LIMIT 1");
    const lastHash = last.rows[0]?.hash;
    const prevHash = typeof lastHash === "string" && lastHash.length > 0 ? lastHash : AUDIT_GENESIS_HASH;
    const hash = computeAuditHash(prevHash, {
      at: entry.at,
      actorRole: entry.actorRole,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      mode,
      detail,
    });

    const result = await client.execute({
      sql: `INSERT INTO audit_logs_ops (occurred_at, actor_role, action, entity_type, entity_id, detail_json, mode, prev_hash, hash)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
            WHERE COALESCE((SELECT hash FROM audit_logs_ops ORDER BY id DESC LIMIT 1), ?) = ?`,
      args: [
        entry.at,
        entry.actorRole,
        entry.action,
        entry.entityType,
        entry.entityId,
        detailJson,
        mode,
        prevHash,
        hash,
        AUDIT_GENESIS_HASH,
        prevHash,
      ],
    });

    if (result.rowsAffected === 1 && result.lastInsertRowid !== undefined) {
      return { id: Number(result.lastInsertRowid), hash, prevHash };
    }
  }
  throw new Error(
    `Penulisan audit gagal: rantai terus berubah oleh penulis lain setelah ${MAX_APPEND_ATTEMPTS} percobaan.`
  );
}

/** Menambahkan satu baris audit ke ujung rantai. Melempar galat bila tabel tidak ada atau penulisan gagal. */
export function appendChainedAuditRow(client: Client, entry: OpsAuditEntry): Promise<AppendedAuditRow> {
  return enqueue(client, () => appendOnce(client, entry));
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
}

function nullableText(value: unknown): string | null {
  return value === null || value === undefined ? null : text(value);
}

function toStoredRow(row: Row): AuditStoredRow {
  return {
    id: Number(row.id),
    occurredAt: text(row.occurred_at),
    actorRole: text(row.actor_role),
    action: text(row.action),
    entityType: text(row.entity_type),
    entityId: text(row.entity_id),
    detailJson: text(row.detail_json),
    mode: text(row.mode),
    prevHash: nullableText(row.prev_hash),
    hash: nullableText(row.hash),
  };
}

export interface VerifyChainOptions extends AuditVerifyOptions {
  /** Jumlah baris per halaman baca (1–5000, bawaan 500). */
  pageSize?: number;
}

/** Membaca seluruh `audit_logs_ops` berurutan `id` per halaman dan memverifikasi rantai. Hanya membaca. */
export async function verifyAuditChain(client: Client, options: VerifyChainOptions = {}): Promise<AuditChainReport> {
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(options.pageSize ?? DEFAULT_PAGE_SIZE)));
  const verifier = new AuditChainVerifier(options);
  let afterId = Number.MIN_SAFE_INTEGER;
  for (;;) {
    const page = await client.execute({
      sql: `SELECT id, occurred_at, actor_role, action, entity_type, entity_id, detail_json, mode, prev_hash, hash
            FROM audit_logs_ops WHERE id > ? ORDER BY id LIMIT ?`,
      args: [afterId, pageSize],
    });
    for (const row of page.rows) {
      const stored = toStoredRow(row);
      verifier.push(stored);
      afterId = stored.id;
    }
    if (page.rows.length < pageSize) break;
  }
  return verifier.finish();
}
