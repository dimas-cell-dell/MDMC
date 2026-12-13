import { NextRequest, NextResponse } from "next/server";
import { scoreExercise } from "@/lib/engines/exercise";
import { scriptOf } from "@/lib/exercise/service";
import { finishExercise, listDecisions } from "@/lib/exercise/store";
import { audit, guardWrite, loadOr404, NO_STORE, nowIso, simDb } from "../../_shared";

export const dynamic = "force-dynamic";

/** Menyelesaikan latihan (idempoten) dan mengembalikan lembar penilaian. */
export async function POST(request: NextRequest, context: { params: Promise<{ exerciseId: string }> }): Promise<NextResponse> {
  const guard = await guardWrite(request);
  if (!guard.ok) return guard.response;
  const sim = await simDb();
  const found = await loadOr404(sim, (await context.params).exerciseId);
  if (!found.ok) return found.response;
  const { exercise } = found;
  const script = scriptOf(exercise);
  if (!script) return NextResponse.json({ ok: false, code: "SCRIPT_UNAVAILABLE", error: "Skrip latihan tidak tersedia." }, { status: 404, headers: NO_STORE });
  const now = await nowIso(sim);
  if (exercise.status !== "selesai") {
    await finishExercise(sim, exercise.id, now);
    await audit(sim, guard.role, "exercise.finished", exercise.id, { scenarioId: exercise.scenarioId, variation: exercise.variation }, now);
  }
  const scorecard = scoreExercise(script, await listDecisions(sim, exercise.id));
  return NextResponse.json({ ok: true, scorecard }, { status: 200, headers: NO_STORE });
}