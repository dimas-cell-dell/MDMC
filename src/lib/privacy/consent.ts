/**
 * N21-3 — rekam persetujuan (consent) eksplisit penerima notifikasi (dikonsumsi `N21-4`).
 *
 * Aturan: tanpa persetujuan AKTIF untuk (subjek, tujuan, kanal) tidak ada pesan yang boleh dikirim (default tertutup).
 * `subjectRef` hanyalah id pseudonim (`usr_…` akun, `rcp_…` penerima tanpa akun) — TIDAK PERNAH nomor telepon, email,
 * atau nama; kontak kanal dikelola terpisah oleh adapter notifikasi dan tidak masuk tabel ini. Setiap pemberian dan
 * penarikan masuk rantai audit (`consent.granted` / `consent.withdrawn`) hanya berisi metadata.
 */
import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { consentRecords, type ConsentRecordRow } from "@/db/schema";
import { appendOpsAudit } from "@/lib/audit/opsAudit";
import { CURRENT_PRIVACY_POLICY_VERSION } from "./classification";

export const CONSENT_PURPOSES = ["notifikasi_relawan"] as const;
export const CONSENT_CHANNELS = ["web_push", "telegram", "whatsapp"] as const;
export const CONSENT_GRANTED_VIA = ["antarmuka", "admin_atas_permintaan"] as const;

export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];
export type ConsentChannel = (typeof CONSENT_CHANNELS)[number];
export type ConsentGrantedVia = (typeof CONSENT_GRANTED_VIA)[number];

export interface ConsentRecord {
  id: string;
  subjectRef: string;
  purpose: ConsentPurpose;
  channel: ConsentChannel;
  policyVersion: string;
  grantedAt: string;
  grantedVia: ConsentGrantedVia;
  withdrawnAt: string | null;
}

export type ConsentErrorCode = "INVALID_SUBJECT" | "INVALID_PURPOSE" | "INVALID_CHANNEL" | "NOT_FOUND" | "NOT_ACTIVE";

export type GrantConsentResult =
  | { ok: true; record: ConsentRecord; created: boolean }
  | { ok: false; code: ConsentErrorCode; error: string };

export type WithdrawConsentResult =
  | { ok: true; record: ConsentRecord }
  | { ok: false; code: ConsentErrorCode; error: string };

export interface ConsentKey {
  subjectRef: string;
  purpose: ConsentPurpose;
  channel: ConsentChannel;
}

export interface ConsentActor {
  actorRole: string;
  actorUserId?: string | null;
}

const SUBJECT_REF_PATTERN = /^(?:usr|rcp)_([A-Za-z0-9][A-Za-z0-9-]{6,70})$/;

/** Id pseudonim `usr_…`/`rcp_…`; menolak nomor telepon, email, nama, dan id yang seluruhnya angka. */
export function isValidSubjectRef(value: string): boolean {
  const match = SUBJECT_REF_PATTERN.exec(value);
  if (!match) return false;
  return !/^\d+$/.test(match[1]);
}

function isPurpose(value: string): value is ConsentPurpose {
  return (CONSENT_PURPOSES as readonly string[]).includes(value);
}

function isChannel(value: string): value is ConsentChannel {
  return (CONSENT_CHANNELS as readonly string[]).includes(value);
}

function toRecord(row: ConsentRecordRow): ConsentRecord {
  return {
    id: row.id,
    subjectRef: row.subjectRef,
    purpose: row.purpose as ConsentPurpose,
    channel: row.channel as ConsentChannel,
    policyVersion: row.policyVersion,
    grantedAt: row.grantedAt,
    grantedVia: row.grantedVia === "admin_atas_permintaan" ? "admin_atas_permintaan" : "antarmuka",
    withdrawnAt: row.withdrawnAt,
  };
}

function validateKey(key: ConsentKey): { code: ConsentErrorCode; error: string } | null {
  if (!isValidSubjectRef(key.subjectRef)) {
    return {
      code: "INVALID_SUBJECT",
      error: "Rujukan subjek harus id pseudonim (usr_… atau rcp_…), bukan nomor telepon, email, atau nama.",
    };
  }
  if (!isPurpose(key.purpose)) return { code: "INVALID_PURPOSE", error: "Tujuan persetujuan tidak dikenal." };
  if (!isChannel(key.channel)) return { code: "INVALID_CHANNEL", error: "Kanal persetujuan tidak dikenal." };
  return null;
}

async function findRow(db: MdisDb, key: ConsentKey): Promise<ConsentRecordRow | undefined> {
  const rows = await db
    .select()
    .from(consentRecords)
    .where(
      and(
        eq(consentRecords.subjectRef, key.subjectRef),
        eq(consentRecords.purpose, key.purpose),
        eq(consentRecords.channel, key.channel)
      )
    )
    .limit(1);
  return rows[0];
}

function auditDetail(record: ConsentRecord, actor: ConsentActor, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    subjectRef: record.subjectRef,
    purpose: record.purpose,
    channel: record.channel,
    policyVersion: record.policyVersion,
    ...extra,
    ...(actor.actorUserId ? { actorUserId: actor.actorUserId } : {}),
  };
}

export async function grantConsent(
  db: MdisDb,
  input: ConsentKey & ConsentActor & { grantedVia: ConsentGrantedVia },
  now: Date
): Promise<GrantConsentResult> {
  const invalid = validateKey(input);
  if (invalid) return { ok: false, ...invalid };

  const nowIso = now.toISOString();
  const existing = await findRow(db, input);
  if (existing && existing.withdrawnAt === null) {
    return { ok: true, record: toRecord(existing), created: false };
  }

  let record: ConsentRecord;
  let created = false;
  if (existing) {
    await db
      .update(consentRecords)
      .set({
        policyVersion: CURRENT_PRIVACY_POLICY_VERSION,
        grantedAt: nowIso,
        grantedVia: input.grantedVia,
        withdrawnAt: null,
      })
      .where(eq(consentRecords.id, existing.id));
    record = toRecord({
      ...existing,
      policyVersion: CURRENT_PRIVACY_POLICY_VERSION,
      grantedAt: nowIso,
      grantedVia: input.grantedVia,
      withdrawnAt: null,
    });
  } else {
    const row: ConsentRecordRow = {
      id: `cns_${randomUUID()}`,
      subjectRef: input.subjectRef,
      purpose: input.purpose,
      channel: input.channel,
      policyVersion: CURRENT_PRIVACY_POLICY_VERSION,
      grantedAt: nowIso,
      grantedVia: input.grantedVia,
      withdrawnAt: null,
    };
    try {
      await db.insert(consentRecords).values(row);
      record = toRecord(row);
      created = true;
    } catch (error) {
      // Balapan dua pemberian yang sama: batasan UNIQUE basis data menang; baca rekam pemenangnya.
      const winner = await findRow(db, input);
      if (!winner) throw error;
      return { ok: true, record: toRecord(winner), created: false };
    }
  }

  await appendOpsAudit(db, {
    at: nowIso,
    actorRole: input.actorRole,
    action: "consent.granted",
    entityType: "consent",
    entityId: record.id,
    detail: auditDetail(record, input, { grantedVia: record.grantedVia }),
  });
  return { ok: true, record, created };
}

export async function withdrawConsent(
  db: MdisDb,
  input: ConsentKey & ConsentActor,
  now: Date
): Promise<WithdrawConsentResult> {
  const invalid = validateKey(input);
  if (invalid) return { ok: false, ...invalid };

  const existing = await findRow(db, input);
  if (!existing) return { ok: false, code: "NOT_FOUND", error: "Tidak ada persetujuan yang tercatat untuk subjek ini." };
  if (existing.withdrawnAt !== null) {
    return { ok: false, code: "NOT_ACTIVE", error: "Persetujuan ini sudah ditarik sebelumnya." };
  }

  const nowIso = now.toISOString();
  await db.update(consentRecords).set({ withdrawnAt: nowIso }).where(eq(consentRecords.id, existing.id));
  const record = toRecord({ ...existing, withdrawnAt: nowIso });
  await appendOpsAudit(db, {
    at: nowIso,
    actorRole: input.actorRole,
    action: "consent.withdrawn",
    entityType: "consent",
    entityId: record.id,
    detail: auditDetail(record, input),
  });
  return { ok: true, record };
}

/** `true` hanya bila ada rekam yang belum ditarik. Rujukan/tujuan/kanal tidak sah ⇒ `false` (default tertutup). */
export async function hasActiveConsent(
  db: MdisDb,
  subjectRef: string,
  purpose: ConsentPurpose,
  channel: ConsentChannel
): Promise<boolean> {
  if (validateKey({ subjectRef, purpose, channel })) return false;
  const rows = await db
    .select({ id: consentRecords.id })
    .from(consentRecords)
    .where(
      and(
        eq(consentRecords.subjectRef, subjectRef),
        eq(consentRecords.purpose, purpose),
        eq(consentRecords.channel, channel),
        isNull(consentRecords.withdrawnAt)
      )
    )
    .limit(1);
  return rows.length > 0;
}

export async function listConsents(db: MdisDb, subjectRef: string): Promise<ConsentRecord[]> {
  const rows = await db
    .select()
    .from(consentRecords)
    .where(eq(consentRecords.subjectRef, subjectRef))
    .orderBy(consentRecords.purpose, consentRecords.channel);
  return rows.map(toRecord);
}
