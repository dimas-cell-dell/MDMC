/**
 * N21-4 — titik akhir (alamat kanal) penerima notifikasi. `address` adalah DATA PRIBADI: tidak pernah dimasukkan ke
 * kotak keluar, audit, atau log; dikecualikan dari cadangan; dihapus saat persetujuan ditarik atau akun dianonimkan.
 */
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { notificationEndpoints, type NotificationEndpointRow } from "@/db/schema";
import { isValidSubjectRef } from "@/lib/privacy/consent";
import { isNotifyChannel, isUnitLevel, type NotifyChannel, type UnitLevel } from "./types";

export interface NotificationEndpoint {
  id: string;
  recipientId: string;
  channel: NotifyChannel;
  address: string;
  unitLabel: string;
  unitLevel: UnitLevel;
}

export type EndpointErrorCode = "INVALID_RECIPIENT" | "INVALID_CHANNEL" | "INVALID_ADDRESS" | "INVALID_UNIT";

export type RegisterEndpointResult =
  | { ok: true; endpoint: NotificationEndpoint; created: boolean }
  | { ok: false; code: EndpointErrorCode; error: string };

export interface RegisterEndpointInput {
  recipientId: string;
  channel: string;
  address: string;
  unitLabel: string;
  unitLevel: string;
}

function validWebPushAddress(address: string): boolean {
  if (address.length > 2000) return false;
  try {
    const parsed = JSON.parse(address) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
    if (typeof parsed.endpoint !== "string" || !parsed.endpoint.startsWith("https://")) return false;
    new URL(parsed.endpoint);
    return (
      typeof parsed.keys?.p256dh === "string" &&
      parsed.keys.p256dh.length > 0 &&
      typeof parsed.keys?.auth === "string" &&
      parsed.keys.auth.length > 0
    );
  } catch {
    return false;
  }
}

export function isValidAddress(channel: NotifyChannel, address: string): boolean {
  if (channel === "web_push") return validWebPushAddress(address);
  if (channel === "telegram") return /^-?\d{5,20}$/.test(address);
  return /^\+?\d{8,15}$/.test(address);
}

function toEndpoint(row: NotificationEndpointRow): NotificationEndpoint {
  return {
    id: row.id,
    recipientId: row.recipientId,
    channel: row.channel as NotifyChannel,
    address: row.address,
    unitLabel: row.unitLabel,
    unitLevel: row.unitLevel as UnitLevel,
  };
}

export async function registerEndpoint(db: MdisDb, input: RegisterEndpointInput, now: Date): Promise<RegisterEndpointResult> {
  if (!isValidSubjectRef(input.recipientId)) {
    return { ok: false, code: "INVALID_RECIPIENT", error: "Penerima harus id pseudonim (usr_… atau rcp_…)." };
  }
  if (!isNotifyChannel(input.channel)) return { ok: false, code: "INVALID_CHANNEL", error: "Kanal notifikasi tidak dikenal." };
  const unitLabel = input.unitLabel.trim();
  if (unitLabel.length < 2 || unitLabel.length > 80 || !isUnitLevel(input.unitLevel)) {
    return { ok: false, code: "INVALID_UNIT", error: "Unit dan tingkat organisasi penerima wajib diisi dengan benar." };
  }
  if (!isValidAddress(input.channel, input.address)) {
    return { ok: false, code: "INVALID_ADDRESS", error: "Alamat kanal tidak sah untuk kanal yang dipilih." };
  }
  const nowIso = now.toISOString();
  const existing = await db
    .select()
    .from(notificationEndpoints)
    .where(and(eq(notificationEndpoints.recipientId, input.recipientId), eq(notificationEndpoints.channel, input.channel)))
    .limit(1);
  if (existing[0]) {
    await db
      .update(notificationEndpoints)
      .set({ address: input.address, unitLabel, unitLevel: input.unitLevel, updatedAt: nowIso })
      .where(eq(notificationEndpoints.id, existing[0].id));
    return {
      ok: true,
      created: false,
      endpoint: toEndpoint({ ...existing[0], address: input.address, unitLabel, unitLevel: input.unitLevel, updatedAt: nowIso }),
    };
  }
  const row: NotificationEndpointRow = {
    id: `nep_${randomUUID()}`,
    recipientId: input.recipientId,
    channel: input.channel,
    address: input.address,
    unitLabel,
    unitLevel: input.unitLevel,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await db.insert(notificationEndpoints).values(row);
  return { ok: true, created: true, endpoint: toEndpoint(row) };
}

export async function getEndpoint(db: MdisDb, recipientId: string, channel: NotifyChannel): Promise<NotificationEndpoint | null> {
  const rows = await db
    .select()
    .from(notificationEndpoints)
    .where(and(eq(notificationEndpoints.recipientId, recipientId), eq(notificationEndpoints.channel, channel)))
    .limit(1);
  return rows[0] ? toEndpoint(rows[0]) : null;
}

export async function listEndpointsByRecipient(db: MdisDb, recipientId: string): Promise<NotificationEndpoint[]> {
  const rows = await db.select().from(notificationEndpoints).where(eq(notificationEndpoints.recipientId, recipientId));
  return rows.map(toEndpoint);
}

export async function removeEndpoint(db: MdisDb, recipientId: string, channel: NotifyChannel): Promise<boolean> {
  const existing = await getEndpoint(db, recipientId, channel);
  if (!existing) return false;
  await db.delete(notificationEndpoints).where(eq(notificationEndpoints.id, existing.id));
  return true;
}

/** Menghapus semua titik akhir seorang penerima (anonimisasi/hapus data). Mengembalikan jumlah baris. */
export async function removeEndpointsForRecipient(db: MdisDb, recipientId: string): Promise<number> {
  const rows = await db.select({ id: notificationEndpoints.id }).from(notificationEndpoints).where(eq(notificationEndpoints.recipientId, recipientId));
  if (rows.length === 0) return 0;
  await db.delete(notificationEndpoints).where(eq(notificationEndpoints.recipientId, recipientId));
  return rows.length;
}

/** Kunci perbandingan label unit: huruf kecil, spasi dirapatkan, awalan "TRC " (tim reaksi cepat) diabaikan. */
export function normalizeUnitLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^trc /, "");
}

/** Penerima yang bertugas pada unit (label dibandingkan lewat `normalizeUnitLabel`). */
export async function listEndpointsForUnit(db: MdisDb, unitLabel: string): Promise<NotificationEndpoint[]> {
  const wanted = normalizeUnitLabel(unitLabel);
  if (!wanted) return [];
  const rows = await db.select().from(notificationEndpoints);
  return rows.filter((row) => normalizeUnitLabel(row.unitLabel) === wanted).map(toEndpoint);
}

export async function listEndpointsByLevels(db: MdisDb, levels: readonly UnitLevel[]): Promise<NotificationEndpoint[]> {
  if (levels.length === 0) return [];
  const rows = await db.select().from(notificationEndpoints).where(inArray(notificationEndpoints.unitLevel, [...levels]));
  return rows.map(toEndpoint);
}
