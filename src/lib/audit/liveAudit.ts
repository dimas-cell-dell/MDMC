/**
 * N21-3 — pencatatan audit untuk aksi tulis Mode Live yang diputuskan manusia (rute API).
 *
 * Pembungkus tipis di atas penulis tunggal berantai `appendOpsAudit`: menambahkan waktu nyata dan id pengguna
 * pseudonim (`actorUserId`) agar setiap aksi dapat dipertanggungjawabkan tanpa menyimpan nama/kontak orang.
 *
 * ATURAN ISI `detail`: hanya id, kode, hitungan, dan bendera boolean. DILARANG memasukkan nama, kontak, lokasi presisi,
 * atau teks bebas (catatan, ringkasan) — baris audit tidak dapat dianonimkan tanpa memutus rantai hash.
 */
import type { MdisDb } from "@/db";
import { appendOpsAudit } from "./opsAudit";

export interface LiveActionInput {
  actorRole: string;
  /** Id akun pengguna yang login (pseudonim); `null`/kosong bila tidak ada. */
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  detail?: Record<string, unknown>;
}

export async function recordLiveAction(opsDb: MdisDb, input: LiveActionInput): Promise<void> {
  await appendOpsAudit(opsDb, {
    at: new Date().toISOString(),
    actorRole: input.actorRole,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    detail: { ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}), ...(input.detail ?? {}) },
  });
}

/** Bentuk minimum laporan lapangan yang dipakai audit (tanpa nama pelapor maupun teks ringkasan). */
export interface AuditableFieldReport {
  id: string;
  kabupaten: string;
  hazardType: string;
  severity: string;
}

/**
 * Laporan lapangan Mode Live yang baru diajukan. Hanya wilayah tingkat kabupaten, jenis bahaya, tingkat keparahan, dan
 * bendera tautan tiket — nama pelapor, ringkasan, dan koordinat TIDAK ikut dicatat.
 */
export async function recordFieldReportSubmitted(
  opsDb: MdisDb,
  ctx: { actorRole: string; actorUserId?: string | null },
  report: AuditableFieldReport,
  linkedAssignment: boolean
): Promise<void> {
  await recordLiveAction(opsDb, {
    actorRole: ctx.actorRole,
    actorUserId: ctx.actorUserId,
    action: "field_report.submitted",
    entityType: "field_report",
    entityId: report.id,
    detail: {
      kabupaten: report.kabupaten,
      hazardType: report.hazardType,
      severity: report.severity,
      linkedAssignment,
    },
  });
}
