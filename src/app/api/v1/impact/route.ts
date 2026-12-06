import { NextRequest, NextResponse } from "next/server";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { getReadyDb } from "@/db";
import { isoToHhmm } from "@/lib/time";
import { getWorldState } from "@/lib/world/clock";
import {
  computeScenarioImpactsAt,
  computeScenarioLahar,
  computeScenarioOpakFlood,
  getRainfallStateAt,
} from "@/lib/world/scenario";

export async function GET(request: NextRequest) {
  try {
    const { db } = await getReadyDb();
    const state = await getWorldState(db);
    const atParam = request.nextUrl.searchParams.get("at");
    const hhmm =
      atParam && /^\d{2}:\d{2}$/.test(atParam)
        ? atParam
        : isoToHhmm(state.currentTime);

    const rainfall = getRainfallStateAt(hhmm, state.seed);
    const snapshot = computeScenarioImpactsAt(hhmm, state.seed);
    const lahar = snapshot.sleman ? computeScenarioLahar(state.seed) : null;
    const flood = snapshot.bantul ? computeScenarioOpakFlood(state.seed) : null;

    const features: Array<Feature<Polygon | MultiPolygon>> = [];
    if (lahar) features.push(lahar.polygon);
    if (flood) features.push(flood.polygon);

    const hazardOverlay: FeatureCollection<Polygon | MultiPolygon> = {
      type: "FeatureCollection",
      features,
    };

    return NextResponse.json({
      ok: true,
      seed: state.seed,
      worldTime: state.currentTime,
      hhmm,
      rainfall,
      sleman: snapshot.sleman,
      bantul: snapshot.bantul,
      combined: snapshot.combined,
      laharModel: lahar
        ? {
            modelName: lahar.modelName,
            conceptualModel: lahar.conceptualModel,
            probability_validated: lahar.probability_validated,
            modelDisclaimer: lahar.modelDisclaimer,
            rivers: lahar.rivers,
            bufferUpstreamMeters: lahar.bufferUpstreamMeters,
            bufferDownstreamMeters: lahar.bufferDownstreamMeters,
            activeReachKm: lahar.activeReachKm,
            hazardAreaKm2: lahar.hazardAreaKm2,
            dataStatus: lahar.dataStatus,
            officialStatus: lahar.officialStatus,
          }
        : null,
      floodModel: flood
        ? {
            modelName: flood.modelName,
            conceptualModel: flood.conceptualModel,
            probability_validated: flood.probability_validated,
            modelDisclaimer: flood.modelDisclaimer,
            rivers: flood.rivers,
            targetKapanewon: flood.targetKapanewon,
            bufferUpstreamMeters: flood.bufferUpstreamMeters,
            bufferDownstreamMeters: flood.bufferDownstreamMeters,
            activeReachKm: flood.activeReachKm,
            hazardAreaKm2: flood.hazardAreaKm2,
            dataStatus: flood.dataStatus,
            officialStatus: flood.officialStatus,
          }
        : null,
      hazardOverlay,
      dataStatus: "SIMULASI",
      officialStatus: null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Gagal menghitung dampak simulasi.",
      },
      { status: 500 }
    );
  }
}
