import { NextRequest, NextResponse } from "next/server";
import { buildExerciseScript, EXERCISE_VARIATIONS, listScenarios } from "@/lib/engines/exercise";
import { createExercise, listExercises } from "@/lib/exercise/store";
import { audit, guardWrite, NO_STORE, nowIso, readJson, seedOf, simDb } from "./_shared";

export const dynamic = "force-dynamic";

/** N22-3 - daftar skenario latihan (publik, baca saja) dan latihan terbaru. Hanya Mode Simulasi. */
export async function GET(): Promise<NextResponse> {
  const sim = await simDb();
  return NextResponse.json(
    { ok: true, mode: "simulation", dataLabel: "SIMULASI", scenarios: listScenarios(), variations: [...EXERCISE_VARIATIONS], exercises: await listExercises(sim) },
    { status: 200, headers: NO_STORE }
  );
}

/** Memulai latihan baru: `{ scenarioId, variation }`. Skrip inject ditentukan seed dunia + skenario + variasi. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = await guardWrite(request);
  if (!guard.ok) return guard.response;
  const body = await readJson(request);
  if (!body) return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400, headers: NO_STORE });
  const scenarioId = typeof body.scenarioId === "string" ? body.scenarioId : "";
  const variation = Number(body.variation ?? 1);
  if (!listScenarios().some((s) => s.scenarioId === scenarioId)) {
    return NextResponse.json({ ok: false, code: "SCENARIO_NOT_FOUND", error: "Skenario latihan tidak ditemukan." }, { status: 404, headers: NO_STORE });
  }
  const sim = await simDb();
  const seed = await seedOf(sim);
  if (!Number.isInteger(variation) || !buildExerciseScript(seed, scenarioId, variation)) {
    return NextResponse.json({ ok: false, code: "INVALID_VARIATION", error: "Variasi harus 1, 2, atau 3." }, { status: 422, headers: NO_STORE });
  }
  const now = await nowIso(sim);
  const exercise = await createExercise(sim, { scenarioId, variation, seed, role: guard.role.id, nowIso: now });
  await audit(sim, guard.role, "exercise.created", exercise.id, { scenarioId, variation }, now);
  return NextResponse.json({ ok: true, exercise }, { status: 201, headers: NO_STORE });
}