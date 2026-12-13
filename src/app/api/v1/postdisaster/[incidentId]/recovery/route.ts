import { NextRequest, NextResponse } from "next/server";
import { loadWorkspace, nowIsoFor } from "@/lib/postdisaster/service";
import { upsertRecovery } from "@/lib/postdisaster/store";
import { auditPostDisaster, badId, decodeIncidentId, guardWrite, loadDbs, modeOf, NO_STORE, readJson } from "../../_shared";

export const dynamic = "force-dynamic";

/** Menambah/memperbarui satu butir rehabilitasi-rekonstruksi (biaya `null` = belum diperkirakan, bukan nol). */
export async function PUT(request: NextRequest, context: { params: Promise<{ incidentId: string }> }): Promise<NextResponse> {
  const incidentId = decodeIncidentId((await context.params).incidentId);
  if (!incidentId) return badId();
  const mode = modeOf(request);
  const guard = await guardWrite(request, mode);
  if (!guard.ok) return guard.response;
  const body = await readJson(request);
  if (!body.ok) return body.response;
  const dbs = await loadDbs();
  const nowIso = await nowIsoFor(mode, dbs.sim);
  const target = mode === "live" ? dbs.ops : dbs.sim;
  const result = await upsertRecovery(target, mode, incidentId, body.body, guard.role.id, nowIso);
  if (!result.ok) {
    const notOpened = result.error.includes("belum dibuka");
    return NextResponse.json({ ok: false, code: notOpened ? "WORKSPACE_NOT_OPEN" : "INVALID_BODY", error: result.error }, { status: notOpened ? 409 : 422, headers: NO_STORE });
  }
  await auditPostDisaster(mode, dbs, guard, "postdisaster.recovery_saved", incidentId, { itemId: result.value.id, category: result.value.category, status: result.value.status }, nowIso);
  const workspace = await loadWorkspace(mode, dbs, incidentId, nowIso);
  return NextResponse.json({ ok: true, mode, item: result.value, workspace }, { status: 200, headers: NO_STORE });
}