import { NextRequest, NextResponse } from "next/server";
import { VIOLATION_MESSAGES, type ViolationKind } from "@/lib/engines/exercise";
import { scriptOf } from "@/lib/exercise/service";
import { recordDecision } from "@/lib/exercise/store";
import { audit, guardWrite, loadOr404, NO_STORE, nowIso, readJson, simDb } from "../../_shared";

export const dynamic = "force-dynamic";

/**
 * Mencatat keputusan peserta untuk satu inject. Opsi yang melanggar aturan (instruksi atas nama MDMC, PCM/PRM langsung,
 * status resmi palsu) DITOLAK 422 dengan pesan baku, tetapi tetap dicatat sebagai kesalahan pada lembar penilaian.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ exerciseId: string }> }): Promise<NextResponse> {
  const guard = await guardWrite(request);
  if (!guard.ok) return guard.response;
  const sim = await simDb();
  const found = await loadOr404(sim, (await context.params).exerciseId);
  if (!found.ok) return found.response;
  const { exercise } = found;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400, headers: NO_STORE });
  if (exercise.status === "selesai") return NextResponse.json({ ok: false, code: "FINISHED", error: "Latihan sudah selesai." }, { status: 409, headers: NO_STORE });

  const script = scriptOf(exercise);
  const injectIndex = Number(body.injectIndex);
  const optionId = typeof body.optionId === "string" ? body.optionId : "";
  const inject = script && Number.isInteger(injectIndex) ? script.injects[injectIndex] : undefined;
  if (!script || !inject) return NextResponse.json({ ok: false, code: "INVALID_INJECT", error: "Inject tidak dikenal." }, { status: 422, headers: NO_STORE });
  if (injectIndex > exercise.currentIndex) {
    return NextResponse.json({ ok: false, code: "INJECT_NOT_RELEASED", error: "Inject ini belum dirilis." }, { status: 409, headers: NO_STORE });
  }
  const option = inject.options.find((o) => o.id === optionId);
  if (!option) return NextResponse.json({ ok: false, code: "INVALID_OPTION", error: "Pilihan tidak dikenal." }, { status: 422, headers: NO_STORE });

  const now = await nowIso(sim);
  const recorded = await recordDecision(sim, {
    exerciseId: exercise.id,
    injectIndex,
    optionId,
    decidedAtInject: exercise.currentIndex,
    viewedRule: body.viewedRule === true,
    violation: option.violation,
    nowIso: now,
  });
  if (!recorded) return NextResponse.json({ ok: false, code: "ALREADY_DECIDED", error: "Inject ini sudah diputuskan." }, { status: 409, headers: NO_STORE });
  await audit(sim, guard.role, "exercise.decision", exercise.id, { injectIndex, violation: option.violation }, now);

  if (option.violation) {
    const kind = option.violation as ViolationKind;
    return NextResponse.json({ ok: false, code: "RULE_VIOLATION", violation: kind, error: VIOLATION_MESSAGES[kind], recorded: true }, { status: 422, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true, recorded: true }, { status: 200, headers: NO_STORE });
}