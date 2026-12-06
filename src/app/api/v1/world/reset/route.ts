import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { seedDatabase } from "@/db/seed";
import { requirePermission } from "@/lib/auth/guard";
import { getWorldState, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";

const ResetBodySchema = z.object({
  seed: z.number().int().min(1).max(2_147_483_647).optional(),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = requirePermission(request, "world:control");
  if (!guard.ok) {
    return guard.response;
  }

  let seed = 2026;
  const contentLength = request.headers.get("content-length");
  if (contentLength !== "0") {
    try {
      const raw = (await request.json()) as unknown;
      if (raw !== null && raw !== undefined) {
        const parsed = ResetBodySchema.safeParse(raw);
        if (!parsed.success) {
          return NextResponse.json(
            {
              ok: false,
              code: "INVALID_SEED",
              error: "Parameter seed harus berupa bilangan bulat positif.",
            },
            { status: 400 }
          );
        }
        if (parsed.data.seed !== undefined) {
          seed = parsed.data.seed;
        }
      }
    } catch {
      // Body kosong diperbolehkan, gunakan seed bawaan 2026
    }
  }

  const { db } = await getReadyDb();
  await seedDatabase(db);
  await resetWorld(db, seed);
  const state = await getWorldState(db);
  const fp = await computeFingerprint(db);

  return NextResponse.json({
    ok: true,
    actorRole: guard.role.id,
    seed: state.seed,
    currentTime: state.currentTime,
    lastBeat: state.lastBeat,
    fingerprint: fp.fingerprint,
    eventCount: fp.eventCount,
  });
}
