import { NextRequest, NextResponse } from "next/server";
import { dispatchItem, nowIsoFor, ratifyItem, setDone } from "@/lib/meeting/service";
import { RATIFY_BANNER } from "@/lib/meeting/types";
import { auditMeeting, badId, decodeId, guardWrite, loadDbs, modeOf, NO_STORE, readJson } from "../../../_shared";

export const dynamic = "force-dynamic";

const ACTIONS = ["ratify", "done", "reopen", "dispatch"] as const;

/**
 * Aksi atas satu butir rapat: `ratify` (hanya peran berwenang; banner demo + audit), `done`/`reopen`, `dispatch`
 * (Koordinasi dengan dasarPersetujuan; jenis `instruksi` atau butir instruksi atas nama MDMC => 422 pesan persis).
 */
export async function POST(request: NextRequest, context: { params: Promise<{ meetingId: string; itemId: string }> }): Promise<NextResponse> {
  const params = await context.params;
  const meetingId = decodeId(params.meetingId);
  const itemId = decodeId(params.itemId);
  if (!meetingId || !itemId) return badId();
  const mode = modeOf(request);
  const guard = await guardWrite(request, mode);
  if (!guard.ok) return guard.response;
  const body = await readJson(request);
  if (!body.ok) return body.response;
  const action = body.body.action;
  if (typeof action !== "string" || !(ACTIONS as readonly string[]).includes(action)) {
    return NextResponse.json({ ok: false, code: "INVALID_ACTION", error: "Aksi harus salah satu dari: ratify, done, reopen, dispatch." }, { status: 422, headers: NO_STORE });
  }
  const dbs = await loadDbs();
  const nowIso = await nowIsoFor(mode, dbs.sim);
  const reply = (result: { ok: false; status: number; code: string; error: string }) =>
    NextResponse.json({ ok: false, code: result.code, error: result.error }, { status: result.status, headers: NO_STORE });

  if (action === "ratify") {
    const result = await ratifyItem(mode, dbs, meetingId, itemId, guard.role.id);
    if (!result.ok) return reply(result);
    if (!result.already) await auditMeeting(mode, dbs, guard, "meeting.item_ratified", itemId, { meetingId, type: result.item.type }, nowIso);
    return NextResponse.json({ ok: true, mode, item: result.item, banner: RATIFY_BANNER }, { headers: NO_STORE });
  }
  if (action === "dispatch") {
    const result = await dispatchItem(mode, dbs, meetingId, itemId, { kind: body.body.kind, dasar: body.body.dasar, toUnit: body.body.toUnit, actorRole: guard.role.id });
    if (!result.ok) return reply(result);
    await auditMeeting(mode, dbs, guard, "meeting.item_dispatched", itemId, { meetingId, kind: result.kind, toUnit: result.toUnit }, nowIso);
    return NextResponse.json({ ok: true, mode, item: result.item, kind: result.kind }, { headers: NO_STORE });
  }
  const done = action === "done";
  const result = await setDone(mode, dbs, meetingId, itemId, done);
  if (!result.ok) return reply(result);
  await auditMeeting(mode, dbs, guard, done ? "meeting.item_done" : "meeting.item_reopened", itemId, { meetingId }, nowIso);
  return NextResponse.json({ ok: true, mode, item: result.item }, { headers: NO_STORE });
}
