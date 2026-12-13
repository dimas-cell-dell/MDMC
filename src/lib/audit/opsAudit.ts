/**
 * N21-1/N21-3 — penulis log audit operasional (Mode Live & tata kelola) ke `audit_logs_ops` pada `opsDb`.
 *
 * Satu-satunya pintu penulisan untuk modul aplikasi: memanggil `appendOpsAudit` alih-alih menyisipkan baris sendiri.
 * Sejak N21-3 setiap baris masuk ke RANTAI HASH (`hash = sha256(prevHash + canonicalJson(entri))`, lihat
 * `auditChain.ts`/`auditChainStore.ts`). Tidak ada fungsi ubah/hapus: log hanya bertambah.
 *
 * `at` adalah waktu NYATA kejadian (bukan jam dunia simulasi); pemanggil menyediakannya agar fungsi ini tetap murni.
 *
 * ATURAN ISI: `detail` TIDAK BOLEH memuat data pribadi (nama, kontak, lokasi presisi, alamat surel). Gunakan id
 * entitas atau pengenal pseudonim — baris audit tidak pernah dianonimkan/dihapus oleh kebijakan retensi (itu akan
 * memutus rantai), sehingga data pribadi di dalamnya tidak dapat ditarik kembali.
 */
import type { Client } from "@libsql/client";
import type { MdisDb } from "@/db";
import type { AuditChainReport } from "./auditChain";
import {
  appendChainedAuditRow,
  verifyAuditChain,
  type AppendedAuditRow,
  type OpsAuditEntry,
  type VerifyChainOptions,
} from "./auditChainStore";

export type { OpsAuditEntry, AppendedAuditRow, VerifyChainOptions };

/** Klien libsql di balik handle Drizzle (`drizzle()` menyimpannya di `$client`). */
export function clientOfDb(db: MdisDb): Client {
  const client = (db as unknown as { $client?: Client }).$client;
  if (!client || typeof client.execute !== "function") {
    throw new Error("Klien libsql tidak tersedia pada handle basis data (drizzle `$client`).");
  }
  return client;
}

export function appendOpsAudit(db: MdisDb, entry: OpsAuditEntry): Promise<AppendedAuditRow> {
  return appendChainedAuditRow(clientOfDb(db), entry);
}

/** Memverifikasi rantai `audit_logs_ops` (hanya membaca). */
export function verifyOpsAuditChain(db: MdisDb, options: VerifyChainOptions = {}): Promise<AuditChainReport> {
  return verifyAuditChain(clientOfDb(db), options);
}
