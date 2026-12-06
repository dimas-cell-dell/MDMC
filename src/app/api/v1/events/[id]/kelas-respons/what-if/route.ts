import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { orgUnits } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { isValidHhmm, isoToHhmm } from "@/lib/time";
import { getWorldState } from "@/lib/world/clock";
import { runWhatIfResponseClass } from "@/lib/engines/responseClass";

const WhatIfPostSchema = z.object({
  faktor_dampak: z.number().min(1).max(5),
  tambah_provinsi: z.boolean(),
  at: z.string().optional(),
});

/**
 * Endpoint Panel "Bagaimana Jika" (What-If Kelas A) sesuai MASTER-PROMPT §4.2:
 * `POST /api/v1/events/[id]/kelas-respons/what-if`
 *
 * ATURAN MUTLAK:
 * - Dihitung 100% di memori (NON-MUTATIF).
 * - TIDAK menulis ke world_events, audit_logs, world_state, atau sim_snapshots.
 * - Sidik jejak dunia (`GET /api/v1/world/fingerprint`) tetap identik sebelum & sesudah pemanggilan.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const raw = (await request.json()) as unknown;
    const parsed = WhatIfPostSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Parameter What-If tidak valid (faktor_dampak harus 1..5, tambah_provinsi harus boolean).",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const { db } = await getReadyDb();
    const existingOrgs = await db.select({ id: orgUnits.id }).from(orgUnits).limit(1);
    if (existingOrgs.length === 0) {
      await seedDatabase(db);
    }

    const state = await getWorldState(db);
    const baseHhmm =
      parsed.data.at && isValidHhmm(parsed.data.at)
        ? parsed.data.at
        : isoToHhmm(state.currentTime);

    const result = await runWhatIfResponseClass(db, {
      faktor_dampak: parsed.data.faktor_dampak,
      tambah_provinsi: parsed.data.tambah_provinsi,
      baseHhmm,
      seed: state.seed,
    });

    return NextResponse.json({
      ok: true,
      eventId: id,
      ...result,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal menjalankan simulasi What-If Kelas Respons.",
      },
      { status: 500 }
    );
  }
}
