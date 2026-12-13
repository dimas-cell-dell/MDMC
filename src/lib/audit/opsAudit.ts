/**
 * N21-1 — penulis log audit operasional (Mode Live & tata kelola) ke `audit_logs_ops` pada `opsDb`.
 *
 * Satu-satunya pintu penulisan: modul Live memanggil `appendOpsAudit` alih-alih menyisipkan baris sendiri, sehingga
 * `N21-3` cukup menambahkan rantai hash (`prev_hash`/`hash`) di sini tanpa menyentuh pemanggil. Sampai saat itu kolom
 * hash `NULL`. Tidak ada fungsi ubah/hapus: log hanya bertambah.
 *
 * `at` adalah waktu NYATA kejadian (bukan jam dunia simulasi); pemanggil menyediakannya agar fungsi ini tetap murni.
 */
import type { MdisDb } from "@/db";
import { auditLogsOps } from "@/db/schema";

export interface OpsAuditEntry {
  /** Waktu nyata kejadian (ISO 8601). */
  at: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  detail: Record<string, unknown>;
  /** Bawaan `"live"`. */
  mode?: string;
}

export async function appendOpsAudit(db: MdisDb, entry: OpsAuditEntry): Promise<void> {
  await db.insert(auditLogsOps).values({
    occurredAt: entry.at,
    actorRole: entry.actorRole,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    detailJson: JSON.stringify(entry.detail),
    mode: entry.mode ?? "live",
  });
}
