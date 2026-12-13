import { NextRequest, NextResponse } from "next/server";
import { renderPostDisaster } from "@/lib/postdisaster/document";
import { loadWorkspace, nowIsoFor } from "@/lib/postdisaster/service";
import { badId, decodeIncidentId, loadDbs, modeOf, NO_STORE } from "../../_shared";

export const dynamic = "force-dynamic";

/** Ekspor draf Laporan Pascabencana (DOCX/PDF). Bacaan publik seperti ekspor dokumen lain; selalu berwatermark draf. */
export async function GET(request: NextRequest, context: { params: Promise<{ incidentId: string }> }): Promise<NextResponse> {
  const incidentId = decodeIncidentId((await context.params).incidentId);
  if (!incidentId) return badId();
  const mode = modeOf(request);
  const format = request.nextUrl.searchParams.get("format") === "pdf" ? "pdf" : "docx";
  const dbs = await loadDbs();
  const nowIso = await nowIsoFor(mode, dbs.sim);
  const workspace = await loadWorkspace(mode, dbs, incidentId, nowIso);
  if (!workspace) {
    return NextResponse.json({ ok: false, code: "WORKSPACE_NOT_OPEN", error: "Ruang kerja pascabencana belum dibuka untuk insiden ini." }, { status: 404, headers: NO_STORE });
  }
  const out = await renderPostDisaster(workspace, dbs.sim, nowIso, format);
  return new NextResponse(Buffer.from(out.buffer), {
    status: 200,
    headers: {
      "content-type": out.mimeType,
      "content-disposition": `attachment; filename="${out.filename}"`,
      "cache-control": "no-store",
      "x-mdis-watermark": out.watermark,
      "x-mdis-doc-kind": "pascabencana",
    },
  });
}