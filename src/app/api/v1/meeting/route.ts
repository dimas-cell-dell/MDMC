import { NextRequest, NextResponse } from "next/server";
import { listMeetings } from "@/lib/meeting/store";
import { createMeeting, dbOf, nowIsoFor } from "@/lib/meeting/service";
import { SAMPLE_MEETING_SCRIPT } from "@/lib/meeting/sample";
import { auditMeeting, guardWrite, loadDbs, modeOf, NO_STORE, readJson } from "./_shared";

export const dynamic = "force-dynamic";

/** Daftar rapat per mode. Skrip contoh hanya disediakan pada Mode Simulasi. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const mode = modeOf(request);
  const dbs = await loadDbs();
  const meetings = await listMeetings(dbOf(mode, dbs), mode);
  return NextResponse.json(
    {
      ok: true,
      mode,
      dataLabel: mode === "live" ? "LIVE" : "SIMULASI",
      mainBadge: "Internal MDMC (usulan)",
      sampleScript: mode === "simulation" ? SAMPLE_MEETING_SCRIPT : null,
      meetings,
    },
    { headers: NO_STORE }
  );
}

/** Membuat rapat dari teks (tempel/ketik/dikte/skrip). Idempoten: teks yang sama pada hari acuan yang sama => rapat yang sama. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const mode = modeOf(request);
  const guard = await guardWrite(request, mode);
  if (!guard.ok) return guard.response;
  const body = await readJson(request);
  if (!body.ok) return body.response;
  const dbs = await loadDbs();
  const result = await createMeeting(mode, dbs, { text: body.body.text, source: body.body.source, actorRole: guard.role.id });
  if (!result.ok) return NextResponse.json({ ok: false, code: result.code, error: result.error }, { status: result.status, headers: NO_STORE });
  if (result.created) {
    await auditMeeting(mode, dbs, guard, "meeting.created", result.meeting.id, { items: result.meeting.items.length, skipped: result.meeting.skippedCount, source: result.meeting.source }, await nowIsoFor(mode, dbs.sim));
  }
  return NextResponse.json(
    { ok: true, mode, created: result.created, meeting: result.meeting, skipped: result.skipped },
    { status: result.created ? 201 : 200, headers: NO_STORE }
  );
}
