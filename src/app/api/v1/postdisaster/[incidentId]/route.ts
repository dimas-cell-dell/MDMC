import { NextRequest, NextResponse } from "next/server";
import { gateIncident, loadWorkspace, nowIsoFor, openIncidentWorkspace } from "@/lib/postdisaster/service";
import { auditPostDisaster, badId, decodeIncidentId, guardWrite, loadDbs, modeOf, NO_STORE } from "../_shared";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ incidentId: string }> };

/** Ruang kerja satu insiden: `opened=false` bila belum dibuka (dengan info apakah insiden boleh dibuka). */
export async function GET(request: NextRequest, context: Ctx): Promise<NextResponse> {
  const incidentId = decodeIncidentId((await context.params).incidentId);
  if (!incidentId) return badId();
  const mode = modeOf(request);
  const dbs = await loadDbs();
  const nowIso = await nowIsoFor(mode, dbs.sim);
  const workspace = await loadWorkspace(mode, dbs, incidentId, nowIso);
  if (workspace) {
    return NextResponse.json({ ok: true, mode, dataLabel: mode === "live" ? "LIVE" : "SIMULASI", opened: true, workspace }, { status: 200, headers: NO_STORE });
  }
  const gate = await gateIncident(mode, dbs, incidentId);
  if (!gate.ok && gate.code === "NOT_FOUND") return NextResponse.json({ ok: false, code: gate.code, error: gate.error }, { status: 404, headers: NO_STORE });
  return NextResponse.json(
    {
      ok: true,
      mode,
      dataLabel: mode === "live" ? "LIVE" : "SIMULASI",
      opened: false,
      canOpen: gate.ok,
      reason: gate.ok ? null : gate.error,
      incident: gate.ok ? gate.meta : null,
    },
    { status: 200, headers: NO_STORE }
  );
}

/** Tutup insiden dan buka ruang kerja pascabencana (idempoten). Live hanya untuk insiden berstatus Selesai/Arsip (409). */
export async function POST(request: NextRequest, context: Ctx): Promise<NextResponse> {
  const incidentId = decodeIncidentId((await context.params).incidentId);
  if (!incidentId) return badId();
  const mode = modeOf(request);
  const guard = await guardWrite(request, mode);
  if (!guard.ok) return guard.response;
  const dbs = await loadDbs();
  const result = await openIncidentWorkspace(mode, dbs, incidentId, guard.role.id);
  if (!result.ok) {
    return NextResponse.json({ ok: false, code: result.code, error: result.error }, { status: result.code === "NOT_FOUND" ? 404 : 409, headers: NO_STORE });
  }
  const nowIso = await nowIsoFor(mode, dbs.sim);
  if (result.created) {
    await auditPostDisaster(mode, dbs, guard, "postdisaster.opened", incidentId, { hazard: result.meta.hazard }, nowIso);
  }
  const workspace = await loadWorkspace(mode, dbs, incidentId, nowIso);
  return NextResponse.json({ ok: true, mode, created: result.created, workspace }, { status: result.created ? 201 : 200, headers: NO_STORE });
}