import { NextRequest, NextResponse } from "next/server";
import { renderExerciseReport } from "@/lib/exercise/service";
import { listDecisions } from "@/lib/exercise/store";
import { loadOr404, NO_STORE, simDb } from "../../_shared";

export const dynamic = "force-dynamic";

/** Laporan pascalatihan (DOCX/PDF `DRAF · SIMULASI`); hanya setelah latihan selesai. */
export async function GET(request: NextRequest, context: { params: Promise<{ exerciseId: string }> }): Promise<NextResponse> {
  const sim = await simDb();
  const found = await loadOr404(sim, (await context.params).exerciseId);
  if (!found.ok) return found.response;
  if (found.exercise.status !== "selesai") {
    return NextResponse.json({ ok: false, code: "NOT_FINISHED", error: "Laporan tersedia setelah latihan diselesaikan." }, { status: 409, headers: NO_STORE });
  }
  const format = request.nextUrl.searchParams.get("format") === "docx" ? "docx" : "pdf";
  const out = await renderExerciseReport(sim, found.exercise, await listDecisions(sim, found.exercise.id), format);
  if (!out) return NextResponse.json({ ok: false, code: "SCRIPT_UNAVAILABLE", error: "Skrip latihan tidak tersedia." }, { status: 404, headers: NO_STORE });
  return new NextResponse(Buffer.from(out.buffer), {
    status: 200,
    headers: {
      "content-type": out.mimeType,
      "content-disposition": `attachment; filename="${out.filename}"`,
      "cache-control": "no-store",
      "x-mdis-watermark": out.watermark,
      "x-mdis-doc-kind": "latihan",
    },
  });
}