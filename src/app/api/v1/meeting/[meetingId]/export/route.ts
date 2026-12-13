import { NextRequest, NextResponse } from "next/server";
import { renderMeeting } from "@/lib/meeting/document";
import { loadMeeting, nowIsoFor } from "@/lib/meeting/service";
import { badId, decodeId, loadDbs, modeOf, NO_STORE } from "../../_shared";

export const dynamic = "force-dynamic";

/** Ekspor notulen (DOCX/PDF). Bacaan publik seperti ekspor dokumen lain; selalu berwatermark draf. */
export async function GET(request: NextRequest, context: { params: Promise<{ meetingId: string }> }): Promise<NextResponse> {
  const id = decodeId((await context.params).meetingId);
  if (!id) return badId();
  const mode = modeOf(request);
  const format = request.nextUrl.searchParams.get("format") === "pdf" ? "pdf" : "docx";
  const dbs = await loadDbs();
  const meeting = await loadMeeting(mode, dbs, id);
  if (!meeting) return NextResponse.json({ ok: false, code: "NOT_FOUND", error: "Rapat tidak ditemukan pada mode ini." }, { status: 404, headers: NO_STORE });
  const out = await renderMeeting(meeting, dbs.sim, await nowIsoFor(mode, dbs.sim), format);
  return new NextResponse(Buffer.from(out.buffer), {
    status: 200,
    headers: {
      "content-type": out.mimeType,
      "content-disposition": `attachment; filename="${out.filename}"`,
      "cache-control": "no-store",
      "x-mdis-watermark": out.watermark,
      "x-mdis-doc-kind": "notulen",
    },
  });
}
