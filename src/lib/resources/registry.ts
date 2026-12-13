/**
 * N21-5 — registri sumber daya (`resource_registry`, opsDb). Tidak memakai jam dunia simulasi: ini data Mode Live yang
 * memakai waktu nyata. `unknown` TIDAK disimpan; ia diturunkan saat dibaca dari umur entri (`effectiveStatus`).
 */
import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { orgUnits, resourceRegistry, type ResourceRegistryRow } from "@/db/schema";
import {
  MAX_RESOURCE_QTY,
  isResourceConfidence,
  isResourceKind,
  isResourceStatus,
  type ResourceConfidence,
  type ResourceKind,
  type ResourceStatus,
} from "./kinds";

export type EffectiveStatus = ResourceStatus | "unknown";

export interface ResourceEntry {
  id: string;
  unitId: string;
  kind: ResourceKind;
  qty: number;
  status: ResourceStatus;
  confidence: ResourceConfidence;
  updatedBy: string;
  updatedRole: string;
  updatedAt: string;
}

export interface ResourceActor {
  userId: string;
  roleId: string;
}

export interface UpsertResourceInput {
  unitId: string;
  kind: ResourceKind;
  qty: number;
  status: ResourceStatus;
  confidence?: ResourceConfidence;
}

const HOUR_MS = 3_600_000;

function toEntry(row: ResourceRegistryRow): ResourceEntry {
  return {
    id: row.id,
    unitId: row.unitId,
    kind: row.kind as ResourceKind,
    qty: row.qty,
    status: row.status as ResourceStatus,
    confidence: row.confidence as ResourceConfidence,
    updatedBy: row.updatedBy,
    updatedRole: row.updatedRole,
    updatedAt: row.updatedAt,
  };
}

/** Umur entri dalam jam (pecahan; negatif karena selisih jam ⇒ 0). */
export function ageHours(entry: Pick<ResourceEntry, "updatedAt">, now: Date): number {
  const updated = Date.parse(entry.updatedAt);
  if (!Number.isFinite(updated)) return Number.POSITIVE_INFINITY;
  return Math.max(0, (now.getTime() - updated) / HOUR_MS);
}

/** Lewat ambang (lebih dari `staleHours`) ⇒ `unknown`; tepat di ambang masih segar. Cap waktu rusak ⇒ `unknown`. */
export function effectiveStatus(entry: Pick<ResourceEntry, "updatedAt" | "status">, now: Date, staleHours: number): EffectiveStatus {
  return ageHours(entry, now) > staleHours ? "unknown" : entry.status;
}

export async function upsertResource(db: MdisDb, input: UpsertResourceInput, actor: ResourceActor, now: Date): Promise<ResourceEntry> {
  if (!isResourceKind(input.kind)) throw new Error("Jenis sumber daya tidak dikenal.");
  if (!isResourceStatus(input.status)) throw new Error("Status sumber daya tidak sah.");
  if (!Number.isInteger(input.qty) || input.qty < 0 || input.qty > MAX_RESOURCE_QTY) {
    throw new Error(`Jumlah harus bilangan bulat 0–${MAX_RESOURCE_QTY}.`);
  }
  const confidence = input.confidence ?? "sedang";
  if (!isResourceConfidence(confidence)) throw new Error("Tingkat keyakinan tidak sah.");
  if (!/^[a-z0-9_]{2,64}$/.test(input.unitId)) throw new Error("Id unit tidak sah.");

  const nowIso = now.toISOString();
  const existing = await db
    .select()
    .from(resourceRegistry)
    .where(and(eq(resourceRegistry.unitId, input.unitId), eq(resourceRegistry.kind, input.kind)))
    .limit(1);
  const values = {
    qty: input.qty,
    status: input.status,
    confidence,
    updatedBy: actor.userId,
    updatedRole: actor.roleId,
    updatedAt: nowIso,
  };
  if (existing[0]) {
    await db.update(resourceRegistry).set(values).where(eq(resourceRegistry.id, existing[0].id));
    return toEntry({ ...existing[0], ...values });
  }
  const row: ResourceRegistryRow = { id: `res_${randomUUID()}`, unitId: input.unitId, kind: input.kind, ...values };
  try {
    await db.insert(resourceRegistry).values(row);
  } catch (error) {
    // Balapan dua pembaruan pertama pada pasangan yang sama: batasan UNIQUE menang, lalu perbarui pemenangnya.
    const winner = await db
      .select()
      .from(resourceRegistry)
      .where(and(eq(resourceRegistry.unitId, input.unitId), eq(resourceRegistry.kind, input.kind)))
      .limit(1);
    if (!winner[0]) throw error;
    await db.update(resourceRegistry).set(values).where(eq(resourceRegistry.id, winner[0].id));
    return toEntry({ ...winner[0], ...values });
  }
  return toEntry(row);
}

/** "Konfirmasi masih benar": menyegarkan cap waktu (dan pelaku) tanpa mengubah nilai. Tanpa `kind` ⇒ semua entri unit. */
export async function confirmResource(
  db: MdisDb,
  target: { unitId: string; kind?: ResourceKind },
  actor: ResourceActor,
  now: Date
): Promise<{ confirmed: number }> {
  const rows = await db
    .select({ id: resourceRegistry.id })
    .from(resourceRegistry)
    .where(
      target.kind
        ? and(eq(resourceRegistry.unitId, target.unitId), eq(resourceRegistry.kind, target.kind))
        : eq(resourceRegistry.unitId, target.unitId)
    );
  if (rows.length === 0) return { confirmed: 0 };
  await db
    .update(resourceRegistry)
    .set({ updatedAt: now.toISOString(), updatedBy: actor.userId, updatedRole: actor.roleId })
    .where(
      target.kind
        ? and(eq(resourceRegistry.unitId, target.unitId), eq(resourceRegistry.kind, target.kind))
        : eq(resourceRegistry.unitId, target.unitId)
    );
  return { confirmed: rows.length };
}

export async function listResources(db: MdisDb, filter: { unitId?: string }): Promise<ResourceEntry[]> {
  const rows = await db
    .select()
    .from(resourceRegistry)
    .where(filter.unitId ? eq(resourceRegistry.unitId, filter.unitId) : undefined)
    .orderBy(asc(resourceRegistry.unitId), asc(resourceRegistry.kind));
  return rows.map(toEntry);
}

/** Id leluhur unit (induk → … → akar) dari `org_units` simDb; unit tidak ada ⇒ `[]`. */
export async function getAncestorIds(sim: MdisDb, unitId: string): Promise<string[]> {
  const all = await sim.select({ id: orgUnits.id, parentId: orgUnits.parentId }).from(orgUnits);
  const parentOf = new Map(all.map((row) => [row.id, row.parentId] as const));
  if (!parentOf.has(unitId)) return [];
  const ancestors: string[] = [];
  let cursor = parentOf.get(unitId) ?? null;
  while (cursor && ancestors.length < 12 && !ancestors.includes(cursor)) {
    ancestors.push(cursor);
    cursor = parentOf.get(cursor) ?? null;
  }
  return ancestors;
}

export async function unitExists(sim: MdisDb, unitId: string): Promise<boolean> {
  const rows = await sim.select({ id: orgUnits.id }).from(orgUnits).where(eq(orgUnits.id, unitId)).limit(1);
  return rows.length > 0;
}

/**
 * Hanya UNIT PEMILIK (unit akun = unit sasaran) atau PIMPINAN INDUK (akun berjenis `pimpinan` yang unitnya leluhur
 * unit sasaran) yang boleh mengubah. Unit MDMC induk, saudara, dan `admin_pusat` TIDAK otomatis berhak.
 */
export function canManageUnit(
  subject: { userUnitId: string; orgType: string },
  targetUnitId: string,
  targetAncestors: readonly string[]
): boolean {
  if (subject.userUnitId === targetUnitId) return true;
  return subject.orgType === "pimpinan" && targetAncestors.includes(subject.userUnitId);
}
