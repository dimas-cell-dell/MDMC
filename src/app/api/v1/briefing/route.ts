import { NextRequest, NextResponse } from "next/server";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { composeBriefing } from "@/lib/briefing/compose";
import { loadBriefingInput, normalizeBriefingMode } from "@/lib/briefing/load";
import { ASK_TEMPLATES } from "@/lib/briefing/ask";

export const dynamic = "force-dynamic";

/**
 * N23-1 - Briefing Pagi Ketua MDMC (baca saja, publik seperti modul lain). `?mode=simulation|live` (bawaan simulasi).
 * Simulasi: angka dari fakta dunia; Live: dari opsDb tanpa jaringan. Bagian tanpa data ditahan dengan alasan.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const mode = normalizeBriefingMode(request.nextUrl.searchParams.get("mode"));
  const [{ db: sim }, { db: ops }] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
  const input = await loadBriefingInput(mode, { sim, ops });
  return NextResponse.json(
    {
      ok: true,
      briefing: composeBriefing(input),
      askExamples: ASK_TEMPLATES.map((template) => ({ id: template.id, label: template.label, example: template.example })),
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
