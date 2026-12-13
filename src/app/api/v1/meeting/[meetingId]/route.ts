import { NextRequest, NextResponse } from "next/server";
import { loadMeeting } from "@/lib/meeting/service";
import { badId, decodeId, loadDbs, modeOf, NO_STORE } from "../_shared";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ meetingId: string }> }): Promise<NextResponse> {
  const id = decodeId((await context.params).meetingId);
  if (!id) return badId();
  const mode = modeOf(request);
  const meeting = await loadMeeting(mode, await loadDbs(), id);
  if (!meeting) return NextResponse.json({ ok: false, code: "NOT_FOUND", error: "Rapat tidak ditemukan pada mode ini." }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ ok: true, mode, meeting }, { headers: NO_STORE });
}
