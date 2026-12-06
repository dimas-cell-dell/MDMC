import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { simSnapshots } from "@/db/schema";
import { requirePermission } from "@/lib/auth/guard";
import { getWorldState } from "@/lib/world/clock";
import {
  MANUAL_OFFICIAL_STATUS_SNAPSHOT_KEY,
  type ManualOfficialStatusRecord,
} from "@/lib/world/simSnapshots";

const OfficialStatusInputSchema = z.object({
  kabupaten: z.enum([
    "Sleman",
    "Bantul",
    "Kota Yogyakarta",
    "Kulon Progo",
    "Gunungkidul",
  ]),
  agency: z.enum(["BMKG", "PVMBG", "BNPB", "BPBD"]).default("BMKG"),
  statusText: z.string().max(240).nullable(),
});

/**
 * Pencatatan manual oleh manusia untuk kolom terpisah "Status Resmi" pada Mode Simulasi
 * (AGENTS.md §4.1). Tersimpan terpisah di sim_snapshots (hilang saat world/reset) dan
 * TIDAK PERNAH disalin otomatis dari atau ke Tingkat Siaga Internal MDMC.
 */
export async function POST(request: NextRequest) {
  const guard = requirePermission(request, "world:control");
  if (!guard.ok) {
    return guard.response;
  }

  try {
    const raw = (await request.json()) as unknown;
    const parsed = OfficialStatusInputSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Input manual Status Resmi tidak valid.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const { db } = await getReadyDb();
    const state = await getWorldState(db);
    const existingRows = await db
      .select({ valueJson: simSnapshots.valueJson })
      .from(simSnapshots)
      .where(eq(simSnapshots.key, MANUAL_OFFICIAL_STATUS_SNAPSHOT_KEY))
      .limit(1);

    let map: Record<string, ManualOfficialStatusRecord> = {};
    if (existingRows[0]) {
      try {
        map = JSON.parse(existingRows[0].valueJson) as Record<
          string,
          ManualOfficialStatusRecord
        >;
      } catch {
        map = {};
      }
    }

    const cleanText = parsed.data.statusText?.trim() ?? "";
    if (cleanText.length === 0) {
      delete map[parsed.data.kabupaten];
    } else {
      map[parsed.data.kabupaten] = {
        kabupaten: parsed.data.kabupaten,
        agency: parsed.data.agency,
        statusText: cleanText,
        enteredByRole: guard.role.jabatan,
        enteredAtWorldTime: state.currentTime,
        sourceNote: "INPUT_MANUAL_MANUSIA",
      };
    }

    const serialized = JSON.stringify(map);
    if (existingRows.length === 0) {
      await db.insert(simSnapshots).values({
        key: MANUAL_OFFICIAL_STATUS_SNAPSHOT_KEY,
        valueJson: serialized,
        worldTime: state.currentTime,
        updatedByBeat: state.lastBeat,
      });
    } else {
      await db
        .update(simSnapshots)
        .set({
          valueJson: serialized,
          worldTime: state.currentTime,
          updatedByBeat: state.lastBeat,
        })
        .where(eq(simSnapshots.key, MANUAL_OFFICIAL_STATUS_SNAPSHOT_KEY));
    }

    return NextResponse.json({
      ok: true,
      manualOfficialStatuses: map,
      note: "Status Resmi dicatat secara manual oleh manusia di kolom terpisah (Mode Simulasi).",
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal menyimpan input manual Status Resmi.",
      },
      { status: 500 }
    );
  }
}
