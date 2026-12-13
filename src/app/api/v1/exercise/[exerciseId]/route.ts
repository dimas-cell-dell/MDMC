import { NextRequest, NextResponse } from "next/server";
import { buildView } from "@/lib/exercise/service";
import { listDecisions } from "@/lib/exercise/store";
import { loadOr404, NO_STORE, simDb } from "../_shared";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ exerciseId: string }> };

/** Keadaan latihan: inject yang sudah dirilis; kunci jawaban baru terbuka setelah latihan selesai. */
export async function GET(_request: NextRequest, context: Ctx): Promise<NextResponse> {
  const sim = await simDb();
  const found = await loadOr404(sim, (await context.params).exerciseId);
  if (!found.ok) return found.response;
  const view = buildView(found.exercise, await listDecisions(sim, found.exercise.id));
  if (!view) return NextResponse.json({ ok: false, code: "SCRIPT_UNAVAILABLE", error: "Skrip latihan tidak tersedia." }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ ok: true, mode: "simulation", dataLabel: "SIMULASI", ...view }, { status: 200, headers: NO_STORE });
}