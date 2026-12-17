import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { getWorldState } from "@/lib/world/clock";
import {
  buildAllSimulationIncidentsWithCases,
  buildSyntheticCaseIncidents,
} from "@/lib/engines/syntheticCases";
import {
  buildNationalSimulationIncidents,
  buildSimulationIncidents,
  HAZARD_PRESET_LIST,
} from "@/lib/engines/hazardPresets";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const state = await getWorldState(db);
  const hazardFilter = request.nextUrl.searchParams.get("hazard");
  const regionFilter = (request.nextUrl.searchParams.get("region") ?? "all")
    .trim()
    .toLowerCase();

  let incidents =
    regionFilter === "diy"
      ? buildSimulationIncidents(state.currentTime)
      : regionFilter === "nasional"
        ? buildNationalSimulationIncidents(state.currentTime)
        : regionFilter === "kasus"
          ? buildSyntheticCaseIncidents(state.currentTime, state.seed)
          : buildAllSimulationIncidentsWithCases(state.currentTime, state.seed);

  if (hazardFilter && hazardFilter !== "all") {
    incidents = incidents.filter((inc) => inc.hazard === hazardFilter);
  }

  return NextResponse.json(
    {
      ok: true,
      mode: "simulation",
      region: regionFilter,
      worldTime: state.currentTime,
      seed: state.seed,
      presetCount: HAZARD_PRESET_LIST.length,
      incidents,
    },
    {
      status: 200,
      headers: {
        "cache-control": "no-store",
      },
    }
  );
}
