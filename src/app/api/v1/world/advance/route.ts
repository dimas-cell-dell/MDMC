import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { seedDatabase } from "@/db/seed";
import { requirePermission } from "@/lib/auth/guard";
import { isValidHhmm } from "@/lib/time";
import { advanceTo, getWorldState } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";

const AdvanceBodySchema = z.object({
  to: z.string().refine(isValidHhmm, {
    message: "Parameter 'to' harus berformat HH:MM (contoh: '09:30' atau '22:00').",
  }),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = requirePermission(request, "world:control");
  if (!guard.ok) {
    return guard.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID_JSON", error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = AdvanceBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_TIME",
        error: parsed.error.issues[0]?.message ?? "Format jam 'to' tidak valid.",
      },
      { status: 400 }
    );
  }

  const { db } = await getReadyDb();
  await seedDatabase(db);
  const emitted = await advanceTo(db, parsed.data.to);
  const state = await getWorldState(db);
  const fp = await computeFingerprint(db);

  return NextResponse.json({
    ok: true,
    actorRole: guard.role.id,
    to: parsed.data.to,
    emittedCount: emitted.length,
    seed: state.seed,
    currentTime: state.currentTime,
    lastBeat: state.lastBeat,
    fingerprint: fp.fingerprint,
    eventCount: fp.eventCount,
  });
}
