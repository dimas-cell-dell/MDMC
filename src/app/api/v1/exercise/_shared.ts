/** N22-3 - bagian bersama rute Mode Latihan (hanya Mode Simulasi; berkas berawalan `_` bukan rute). */
import { NextRequest, NextResponse } from "next/server";
import { getReadyDb, type MdisDb } from "@/db";
import { auditLogs } from "@/db/schema";
import { requireRoleForMode } from "@/lib/auth/guard";
import type { RoleDefinition } from "@/lib/auth/roles";
import { getExercise, type ExerciseRow } from "@/lib/exercise/store";
import { getWorldState } from "@/lib/world/clock";

export const NO_STORE = { "cache-control": "no-store" } as const;

export type WriteGuard = { ok: true; role: RoleDefinition } | { ok: false; response: NextResponse };

/** Latihan selalu Mode Simulasi: peran demo MDMC/Pimpinan; relawan/AUM/Lazismu hanya melihat (403). */
export async function guardWrite(request: NextRequest): Promise<WriteGuard> {
  const guard = await requireRoleForMode(request, { isLive: false });
  if (!guard.ok) return guard;
  if (guard.role.orgType !== "mdmc" && guard.role.orgType !== "pimpinan") {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, code: "FORBIDDEN", error: "Hanya unit MDMC atau Pimpinan Persyarikatan yang dapat menjalankan latihan." },
        { status: 403, headers: NO_STORE }
      ),
    };
  }
  return guard;
}

export async function nowIso(sim: MdisDb): Promise<string> {
  return (await getWorldState(sim)).currentTime;
}

export async function seedOf(sim: MdisDb): Promise<number> {
  return (await getWorldState(sim)).seed;
}

export async function audit(sim: MdisDb, role: RoleDefinition, action: string, exerciseId: string, detail: Record<string, unknown>, worldTime: string): Promise<void> {
  await sim.insert(auditLogs).values({
    worldTime,
    actorRole: role.id,
    action,
    entityType: "exercise",
    entityId: exerciseId,
    detailJson: JSON.stringify(detail),
    mode: "simulasi",
  });
}

export async function loadOr404(sim: MdisDb, rawId: string): Promise<{ ok: true; exercise: ExerciseRow } | { ok: false; response: NextResponse }> {
  const id = decodeURIComponent(rawId ?? "").trim();
  const exercise = id && id.length <= 80 ? await getExercise(sim, id) : null;
  if (!exercise) {
    return { ok: false, response: NextResponse.json({ ok: false, code: "NOT_FOUND", error: "Latihan tidak ditemukan." }, { status: 404, headers: NO_STORE }) };
  }
  return { ok: true, exercise };
}

export async function simDb(): Promise<MdisDb> {
  return (await getReadyDb()).db;
}

export async function readJson(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body = (await request.json()) as unknown;
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}