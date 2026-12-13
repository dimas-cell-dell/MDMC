/**
 * N21-4 — kotak keluar notifikasi (`notification_outbox`).
 *
 * Urutan pemeriksaan saat antre (setiap pelanggaran = penolakan tanpa baris, kecuali belum-setuju yang tetap tercatat):
 *  1. jenis pesan harus Koordinasi (Instruksi ⇒ penolakan dengan pesan persis; AGENTS §4.4);
 *  2. templat dirender dari parameter sah (tidak ada `0/NaN/undefined`);
 *  3. titik akhir penerima terdaftar, dan penerima BUKAN PCM/PRM (hanya lewat jalur Pimpinan);
 *  4. kunci idempotensi belum dipakai (pemicu sama ⇒ tidak ada pesan kedua);
 *  5. persetujuan aktif untuk (penerima, tujuan, kanal) — tanpa itu baris `DITAHAN_BELUM_SETUJU`, tidak pernah terkirim;
 *  6. batas laju per penerima+kanal per jam;
 *  7. jam tenang (hanya jenis non-mendesak; `peringatan` tidak pernah ditunda).
 */
import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { notificationOutbox, type NotificationOutboxRow } from "@/db/schema";
import { hasActiveConsent } from "@/lib/privacy/consent";
import type { NotifyConfig, QuietHours } from "./config";
import { getEndpoint } from "./endpoints";
import { renderTemplate, type TemplateParams } from "./templates";
import {
  COORDINATION_KINDS,
  INSTRUCTION_FORBIDDEN_MESSAGE,
  MDMC_DIRECT_UNIT_LEVELS,
  type CoordinationKind,
  type NotifyChannel,
  type OutboxStatus,
  type OutboundMessage,
  type TemplateId,
} from "./types";

export interface EnqueueInput {
  recipientId: string;
  channel: NotifyChannel;
  templateId: TemplateId;
  params: TemplateParams;
  idempotencyKey: string;
  /** Hanya untuk penjagaan: apa pun selain jenis Koordinasi ditolak. Bila kosong, jenis diambil dari templat. */
  kind?: string;
}

export type EnqueueErrorCode =
  | "INSTRUKSI_DILARANG"
  | "INVALID_KIND"
  | "INVALID_TEMPLATE_PARAMS"
  | "NO_ENDPOINT"
  | "PCM_PRM_VIA_PIMPINAN"
  | "RATE_LIMITED";

export type EnqueueResult =
  | { ok: true; id: string; status: OutboxStatus; duplicate: boolean; notBefore: string | null }
  | { ok: false; code: EnqueueErrorCode; error: string };

export interface OutboxRow {
  id: string;
  channel: NotifyChannel;
  recipientId: string;
  templateId: TemplateId;
  kind: CoordinationKind;
  status: OutboxStatus;
  attempts: number;
  lastError: string | null;
  notBefore: string | null;
  createdAt: string;
  updatedAt: string;
  sentAt: string | null;
  message: OutboundMessage;
}

const DEFAULT_URL = "/field";
const COUNTED_STATUSES: OutboxStatus[] = ["DIANTRIKAN", "TERKIRIM"];

/** Bila `now` jatuh dalam jam tenang ⇒ akhir jendela (ISO UTC); selain itu `null`. */
export function computeNotBefore(now: Date, quiet: QuietHours | null, tzOffsetMinutes: number): string | null {
  if (!quiet) return null;
  const localMinuteOfDay = ((Math.floor(now.getTime() / 60000) + tzOffsetMinutes) % 1440 + 1440) % 1440;
  const { startMinutes: start, endMinutes: end } = quiet;
  const inQuiet = start < end ? localMinuteOfDay >= start && localMinuteOfDay < end : localMinuteOfDay >= start || localMinuteOfDay < end;
  if (!inQuiet) return null;
  const delta = (end - localMinuteOfDay + 1440) % 1440;
  return new Date(Math.floor(now.getTime() / 60000) * 60000 + delta * 60000).toISOString();
}

function toRow(row: NotificationOutboxRow): OutboxRow {
  let message: OutboundMessage = { title: "", body: "", url: DEFAULT_URL };
  try {
    const parsed = JSON.parse(row.payloadJson) as Partial<OutboundMessage>;
    message = {
      title: String(parsed.title ?? ""),
      body: String(parsed.body ?? ""),
      url: typeof parsed.url === "string" ? parsed.url : DEFAULT_URL,
    };
  } catch {
    // payload rusak: tampilkan kosong, bukan placeholder palsu
  }
  return {
    id: row.id,
    channel: row.channel as NotifyChannel,
    recipientId: row.recipientId,
    templateId: row.templateId as TemplateId,
    kind: row.kind as CoordinationKind,
    status: row.status as OutboxStatus,
    attempts: row.attempts,
    lastError: row.lastError,
    notBefore: row.notBefore,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    sentAt: row.sentAt,
    message,
  };
}

async function findByKey(db: MdisDb, key: string): Promise<NotificationOutboxRow | undefined> {
  const rows = await db.select().from(notificationOutbox).where(eq(notificationOutbox.idempotencyKey, key)).limit(1);
  return rows[0];
}

export async function enqueueNotification(db: MdisDb, input: EnqueueInput, now: Date, config: NotifyConfig): Promise<EnqueueResult> {
  if (input.kind !== undefined && !(COORDINATION_KINDS as readonly string[]).includes(input.kind)) {
    if (input.kind === "instruksi") {
      return { ok: false, code: "INSTRUKSI_DILARANG", error: INSTRUCTION_FORBIDDEN_MESSAGE };
    }
    return { ok: false, code: "INVALID_KIND", error: "Jenis pesan harus salah satu jenis Koordinasi." };
  }

  const rendered = renderTemplate(input.templateId, input.params);
  if (!rendered.ok) return { ok: false, code: "INVALID_TEMPLATE_PARAMS", error: rendered.error };

  const endpoint = await getEndpoint(db, input.recipientId, input.channel);
  if (!endpoint) return { ok: false, code: "NO_ENDPOINT", error: "Penerima belum mendaftarkan kanal ini." };
  if (!MDMC_DIRECT_UNIT_LEVELS.includes(endpoint.unitLevel)) {
    return {
      ok: false,
      code: "PCM_PRM_VIA_PIMPINAN",
      error: "PCM/PRM tidak dihubungi langsung oleh MDMC; koordinasi hanya lewat jalur Pimpinan (PDM → PCM → PRM).",
    };
  }

  const existing = await findByKey(db, input.idempotencyKey);
  if (existing) {
    return { ok: true, id: existing.id, status: existing.status as OutboxStatus, duplicate: true, notBefore: existing.notBefore };
  }

  const nowIso = now.toISOString();
  const consented = await hasActiveConsent(db, input.recipientId, "notifikasi_relawan", input.channel);
  const status: OutboxStatus = consented ? "DIANTRIKAN" : "DITAHAN_BELUM_SETUJU";
  let notBefore: string | null = null;

  if (consented) {
    const windowStart = new Date(now.getTime() - 3_600_000).toISOString();
    const counted = await db
      .select({ n: sql<number>`count(*)` })
      .from(notificationOutbox)
      .where(
        and(
          eq(notificationOutbox.recipientId, input.recipientId),
          eq(notificationOutbox.channel, input.channel),
          inArray(notificationOutbox.status, COUNTED_STATUSES),
          gt(notificationOutbox.createdAt, windowStart)
        )
      );
    if (Number(counted[0]?.n ?? 0) >= config.ratePerHour) {
      return { ok: false, code: "RATE_LIMITED", error: "Batas pesan per jam untuk penerima ini tercapai." };
    }
    if (rendered.kind !== "peringatan") {
      notBefore = computeNotBefore(now, config.quietHours, config.tzOffsetMinutes);
    }
  }

  const id = `ntf_${randomUUID()}`;
  const payload: OutboundMessage = { title: rendered.title, body: rendered.body, url: DEFAULT_URL };
  try {
    await db.insert(notificationOutbox).values({
      id,
      channel: input.channel,
      recipientId: input.recipientId,
      templateId: input.templateId,
      kind: rendered.kind,
      payloadJson: JSON.stringify(payload),
      status,
      attempts: 0,
      lastError: null,
      idempotencyKey: input.idempotencyKey,
      notBefore,
      createdAt: nowIso,
      updatedAt: nowIso,
      sentAt: null,
    });
  } catch (error) {
    // Balapan dua pemicu yang sama: batasan UNIQUE menang; kembalikan baris pemenang.
    const winner = await findByKey(db, input.idempotencyKey);
    if (!winner) throw error;
    return { ok: true, id: winner.id, status: winner.status as OutboxStatus, duplicate: true, notBefore: winner.notBefore };
  }
  return { ok: true, id, status, duplicate: false, notBefore };
}

export interface ListOutboxFilter {
  recipientId?: string;
  status?: OutboxStatus;
  limit?: number;
}

export async function listOutbox(db: MdisDb, filter: ListOutboxFilter): Promise<OutboxRow[]> {
  const conditions = [];
  if (filter.recipientId) conditions.push(eq(notificationOutbox.recipientId, filter.recipientId));
  if (filter.status) conditions.push(eq(notificationOutbox.status, filter.status));
  const limit = Math.min(Math.max(filter.limit ?? 200, 1), 500);
  const rows = await db
    .select()
    .from(notificationOutbox)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(notificationOutbox.createdAt), desc(sql`rowid`))
    .limit(limit);
  return rows.map(toRow);
}

export async function countOutboxByStatus(db: MdisDb): Promise<Record<OutboxStatus, number>> {
  const rows = await db
    .select({ status: notificationOutbox.status, n: sql<number>`count(*)` })
    .from(notificationOutbox)
    .groupBy(notificationOutbox.status);
  const result: Record<OutboxStatus, number> = { DIANTRIKAN: 0, TERKIRIM: 0, GAGAL: 0, DITAHAN_BELUM_SETUJU: 0 };
  for (const row of rows) {
    if (row.status in result) result[row.status as OutboxStatus] = Number(row.n);
  }
  return result;
}
