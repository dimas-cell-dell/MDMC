import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb } from "@/db";
import { isValidHhmm, isoToHhmm } from "@/lib/time";
import { getWorldState } from "@/lib/world/clock";
import { loadManualOfficialStatuses } from "@/lib/world/simSnapshots";
import {
  BMKG_SIAGA_COLORS,
  SIAGA_LEVEL_ORDER,
  evaluateDiySiagaAt,
  evaluateSiaga,
} from "@/lib/engines/siaga";

const SiagaPostSchema = z.object({
  kabupaten: z.string().min(1).max(80).default("Sleman"),
  rainfallMmPerHour: z.number().min(0).max(500),
  probability6h: z.number().min(0).max(1),
  isSlopeCorridor: z.boolean().optional(),
  volcanoStatusManual: z
    .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
    .nullable()
    .optional(),
  thresholdExceeded: z.boolean().optional(),
  exposureWeight: z.number().min(0).max(1).optional(),
  hazardFocus: z.string().max(160).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const { db } = await getReadyDb();
    const state = await getWorldState(db);
    const atParam = request.nextUrl.searchParams.get("at");
    const hhmm =
      atParam && isValidHhmm(atParam) ? atParam : isoToHhmm(state.currentTime);
    const kabFilter = request.nextUrl.searchParams.get("kabupaten")?.trim();

    const snapshot = evaluateDiySiagaAt(hhmm, state.seed);
    const manualOfficialStatuses = await loadManualOfficialStatuses(db);

    const items = kabFilter
      ? snapshot.items.filter(
          (item) => item.kabupaten.toLowerCase() === kabFilter.toLowerCase()
        )
      : snapshot.items;

    return NextResponse.json({
      ok: true,
      worldTime: state.currentTime,
      hhmm,
      seed: state.seed,
      highestLevel: snapshot.highestLevel,
      internalLabel: snapshot.internalLabel,
      officialStatus: null,
      colorPalette: SIAGA_LEVEL_ORDER.map((lvl) => BMKG_SIAGA_COLORS[lvl]),
      items,
      manualOfficialStatuses,
      dataStatus: "SIMULASI",
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal memuat evaluasi Tingkat Siaga MDMC.",
      },
      { status: 500 }
    );
  }
}

/**
 * Simulator ambang Tingkat Siaga di memori (non-mutatif).
 * officialStatus selalu null (mesin tidak pernah mengisi status resmi pemerintah).
 */
export async function POST(request: NextRequest) {
  try {
    const raw = (await request.json()) as unknown;
    const parsed = SiagaPostSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: "Parameter simulasi Tingkat Siaga tidak valid.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const assessment = evaluateSiaga(parsed.data);
    return NextResponse.json({
      ok: true,
      sandboxOnly: true,
      mutatedWorld: false,
      assessment,
      colorPalette: SIAGA_LEVEL_ORDER.map((lvl) => BMKG_SIAGA_COLORS[lvl]),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal menghitung simulasi Tingkat Siaga.",
      },
      { status: 500 }
    );
  }
}
