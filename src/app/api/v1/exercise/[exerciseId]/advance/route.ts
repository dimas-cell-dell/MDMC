import { NextRequest, NextResponse } from "next/server";
import { scriptOf } from "@/lib/exercise/service";
import { advanceExercise } from "@/lib/exercise/store";
import { guardWrite, loadOr404, NO_STORE, nowIso, simDb } from "../../_shared";

export const dynamic = "force-dynamic";

/** Fasilitator merilis inject berikutnya (jam latihan maju). 409 bila sudah di inject terakhir atau latihan selesai. */
export async function POST(request: NextRequest, context: { params: Promise<{ exerciseId: string }> }): Promise<NextResponse> {
  const guard = await guardWrite(request);
  if (!guard.ok) return guard.response;
  const sim = await simDb();
  const found = await loadOr404(sim, (await context.params).exerciseId);
  if (!found.ok) return found.response;
  const { exercise } = found;
  const script = scriptOf(exercise);
  if (!script || exercise.status === "selesai" || exercise.currentIndex >= script.injects.length - 1) {
    return NextResponse.json({ ok: false, code: "CANNOT_ADVANCE", error: "Tidak ada inject berikutnya atau latihan sudah selesai." }, { status: 409, headers: NO_STORE });
  }
  const next = exercise.currentIndex + 1;
  await advanceExercise(sim, exercise.id, next, await nowIso(sim));
  return NextResponse.json({ ok: true, currentIndex: next, atMinute: script.injects[next].atMinute }, { status: 200, headers: NO_STORE });
}