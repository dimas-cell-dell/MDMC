import { NextRequest, NextResponse } from "next/server";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireLiveSession } from "@/lib/auth/guard";
import { canManageUnit, confirmResource } from "@/lib/resources/registry";
import { ConfirmSchema, ancestorsOf, forbiddenUnitResponse, loadOrgTree, roleMayEditRegistry } from "../_shared";

export const dynamic = "force-dynamic";

/**
 * N21-5 — aksi satu ketukan "Konfirmasi masih benar": menyegarkan cap waktu entri (satu jenis, atau semua entri unit
 * bila `kind` kosong) tanpa mengubah nilai. Hak sama dengan pembaruan: unit pemilik atau Pimpinan induk.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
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
  const parsed = ConfirmSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, code: "INVALID_BODY", error: "Data konfirmasi tidak valid.", issues: parsed.error.issues }, { status: 422 });
  }

  const [{ db: sim }, { db: ops }] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
  const tree = await loadOrgTree(sim);
  if (!tree.has(parsed.data.unitId)) {
    return NextResponse.json({ ok: false, code: "UNIT_NOT_FOUND", error: "Unit organisasi tidak ditemukan." }, { status: 404 });
  }
  if (!canManageUnit({ userUnitId: live.user.orgUnitId, orgType: live.role.orgType }, parsed.data.unitId, ancestorsOf(tree, parsed.data.unitId))) {
    return forbiddenUnitResponse();
  }

  const result = await confirmResource(ops, parsed.data, { userId: live.user.id, roleId: live.role.id }, new Date());
  if (result.confirmed === 0) {
    return NextResponse.json({ ok: false, code: "NOT_FOUND", error: "Belum ada entri sumber daya untuk dikonfirmasi." }, { status: 404 });
  }
  await recordLiveAction(ops, {
    actorRole: live.role.id,
    actorUserId: live.user.id,
    action: "resource.confirmed",
    entityType: "resource_registry",
    entityId: parsed.data.unitId,
    detail: { unitId: parsed.data.unitId, kind: parsed.data.kind ?? null, confirmed: result.confirmed },
  });
  return NextResponse.json({ ok: true, confirmed: result.confirmed }, { status: 200, headers: { "cache-control": "no-store" } });
}
