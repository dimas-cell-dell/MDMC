/**
 * N21-5 — bagian bersama rute registri sumber daya: skema, pemeriksaan hak, dan pemuatan pohon organisasi.
 * (Berkas berawalan `_` tidak menjadi rute Next.js.)
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import type { MdisDb } from "@/db";
import { orgUnits } from "@/db/schema";
import type { RoleDefinition } from "@/lib/auth/roles";
import { RESOURCE_CONFIDENCE, RESOURCE_KINDS, RESOURCE_STATUSES, MAX_RESOURCE_QTY } from "@/lib/resources/kinds";

export const UpsertSchema = z.object({
  unitId: z.string().regex(/^[a-z0-9_]{2,64}$/),
  kind: z.enum(RESOURCE_KINDS),
  qty: z.number().int().min(0).max(MAX_RESOURCE_QTY),
  status: z.enum(RESOURCE_STATUSES),
  confidence: z.enum(RESOURCE_CONFIDENCE).optional(),
});

export const ConfirmSchema = z.object({
  unitId: z.string().regex(/^[a-z0-9_]{2,64}$/),
  kind: z.enum(RESOURCE_KINDS).optional(),
});

export interface OrgNode {
  id: string;
  name: string;
  level: string;
  orgType: string;
  parentId: string | null;
}

export async function loadOrgTree(sim: MdisDb): Promise<Map<string, OrgNode>> {
  const rows = await sim
    .select({ id: orgUnits.id, name: orgUnits.name, level: orgUnits.level, orgType: orgUnits.orgType, parentId: orgUnits.parentId })
    .from(orgUnits);
  return new Map(rows.map((row) => [row.id, row] as const));
}

export function ancestorsOf(tree: ReadonlyMap<string, OrgNode>, unitId: string): string[] {
  const ancestors: string[] = [];
  let cursor = tree.get(unitId)?.parentId ?? null;
  while (cursor && ancestors.length < 12 && !ancestors.includes(cursor)) {
    ancestors.push(cursor);
    cursor = tree.get(cursor)?.parentId ?? null;
  }
  return ancestors;
}

/** Relawan membaca registri tetapi tidak mengubahnya (pembaruan dilakukan unit/koordinator dan Pimpinan induk). */
export function roleMayEditRegistry(role: RoleDefinition): boolean {
  return role.orgType !== "relawan";
}

export function forbiddenUnitResponse(): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      code: "FORBIDDEN_UNIT",
      error: "Hanya unit pemilik atau Pimpinan induk yang dapat memperbarui sumber daya unit ini.",
    },
    { status: 403 }
  );
}
