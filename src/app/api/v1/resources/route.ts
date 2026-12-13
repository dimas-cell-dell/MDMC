import { NextRequest, NextResponse } from "next/server";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireLiveSession, resolveLiveSession } from "@/lib/auth/guard";
import { resolveStaleHours } from "@/lib/resources/config";
import { RESOURCE_KIND_LABEL } from "@/lib/resources/kinds";
import { ageHours, canManageUnit, effectiveStatus, listResources, upsertResource } from "@/lib/resources/registry";
import { UpsertSchema, ancestorsOf, forbiddenUnitResponse, loadOrgTree, roleMayEditRegistry } from "./_shared";

export const dynamic = "force-dynamic";

/**
 * N21-5 — registri sumber daya Live. GET publik (baca saja; tanpa nama orang): entri per unit dengan status efektif
 * (`unknown` bila lewat ambang) dan "diperbarui X jam lalu". Bila ada sesi, `editableUnits` memuat unit yang boleh
 * diubah akun itu (unit pemilik atau Pimpinan induk).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const now = new Date();
  const { staleHours } = resolveStaleHours();
  const [{ db: sim }, { db: ops }] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
  const [tree, entries, live] = await Promise.all([loadOrgTree(sim), listResources(ops, {}), resolveLiveSession(request, now)]);

  const role = live ? live.role : null;
  const mayEdit = Boolean(live && role && roleMayEditRegistry(role));
  const editableUnits =
    live && role && mayEdit
      ? [...tree.values()]
          .filter((node) => canManageUnit({ userUnitId: live.user.orgUnitId, orgType: role.orgType }, node.id, ancestorsOf(tree, node.id)))
          .map((node) => ({ id: node.id, name: node.name, level: node.level }))
      : [];
  const editableIds = new Set(editableUnits.map((unit) => unit.id));

  const byUnit = new Map<string, typeof entries>();
  for (const entry of entries) byUnit.set(entry.unitId, [...(byUnit.get(entry.unitId) ?? []), entry]);

  const units = [...byUnit.entries()].map(([unitId, items]) => {
    const node = tree.get(unitId);
    return {
      unitId,
      unitName: node?.name ?? unitId,
      level: node?.level ?? "",
      editable: editableIds.has(unitId),
      items: items.map((item) => ({
        kind: item.kind,
        label: RESOURCE_KIND_LABEL[item.kind],
        qty: item.qty,
        status: item.status,
        effectiveStatus: effectiveStatus(item, now, staleHours),
        confidence: item.confidence,
        updatedAt: item.updatedAt,
        ageHours: Math.floor(ageHours(item, now)),
        updatedByRole: item.updatedRole,
      })),
    };
  });

  return NextResponse.json(
    { ok: true, dataStatus: "LIVE", staleHours, units, editableUnits, signedIn: Boolean(live) },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}

/** Menyimpan satu entri (unit, jenis). Wajib sesi; hanya unit pemilik atau Pimpinan induk (403 selain itu). */
export async function PUT(request: NextRequest): Promise<NextResponse> {
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;
  if (!roleMayEditRegistry(live.role)) {
    return NextResponse.json({ ok: false, code: "FORBIDDEN", error: "Peran ini hanya dapat membaca registri sumber daya." }, { status: 403 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400 });
  }
  const parsed = UpsertSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, code: "INVALID_BODY", error: "Data sumber daya tidak valid.", issues: parsed.error.issues }, { status: 422 });
  }

  const [{ db: sim }, { db: ops }] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
  const tree = await loadOrgTree(sim);
  if (!tree.has(parsed.data.unitId)) {
    return NextResponse.json({ ok: false, code: "UNIT_NOT_FOUND", error: "Unit organisasi tidak ditemukan." }, { status: 404 });
  }
  if (!canManageUnit({ userUnitId: live.user.orgUnitId, orgType: live.role.orgType }, parsed.data.unitId, ancestorsOf(tree, parsed.data.unitId))) {
    return forbiddenUnitResponse();
  }

  const before = (await listResources(ops, { unitId: parsed.data.unitId })).find((item) => item.kind === parsed.data.kind);
  const entry = await upsertResource(ops, parsed.data, { userId: live.user.id, roleId: live.role.id }, new Date());
  await recordLiveAction(ops, {
    actorRole: live.role.id,
    actorUserId: live.user.id,
    action: "resource.updated",
    entityType: "resource_registry",
    entityId: entry.id,
    detail: {
      unitId: entry.unitId,
      kind: entry.kind,
      qty: entry.qty,
      status: entry.status,
      previousQty: before?.qty ?? null,
      previousStatus: before?.status ?? null,
    },
  });
  return NextResponse.json({ ok: true, entry }, { status: 200, headers: { "cache-control": "no-store" } });
}
