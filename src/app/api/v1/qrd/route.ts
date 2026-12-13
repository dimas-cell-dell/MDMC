import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import type { HazardType } from "@/lib/engines/impact";
import {
  QRD_SCENARIO_PRESETS,
  computeQrdPlan,
  listQrdDispatches,
  type QrdCommsStatus,
  type QrdScenarioKey,
} from "@/lib/engines/qrd";
import { loadLiveCapacityOverlay } from "@/lib/resources/overlayLoader";

const VALID_SCENARIOS = new Set<string>([
  "lahar_sleman",
  "banjir_bantul",
  "gempa_bantul",
  "custom",
]);

const VALID_HAZARDS = new Set<string>([
  "banjir",
  "banjir_bandang",
  "lahar_dingin",
  "longsor",
  "gempa",
  "tsunami",
  "likuifaksi",
  "erupsi",
  "cuaca_ekstrem",
  "gelombang_ekstrem",
  "kekeringan",
  "karhutla",
]);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t0 = performance.now();
  const { db } = await getReadyDb();
  const url = request.nextUrl;

  const rawScenario = url.searchParams.get("scenario")?.trim();
  const rawComms = url.searchParams.get("comms")?.trim();
  const rawHazard = url.searchParams.get("hazard")?.trim();
  const rawLat = url.searchParams.get("lat");
  const rawLng = url.searchParams.get("lng");
  const rawLabel = url.searchParams.get("label")?.trim();
  const rawProvince = url.searchParams.get("province")?.trim();
  const rawScope = url.searchParams.get("regionScope")?.trim().toUpperCase();
  const rawClass = url.searchParams.get("responseClass")?.trim().toUpperCase();
  // N21-5: `live=1` ⇒ kapasitas unit dari registri sumber daya Live (Mode Simulasi tetap data seed).
  const overlay = url.searchParams.get("live") === "1" ? await loadLiveCapacityOverlay() : undefined;

  const scenarioKey =
    rawScenario && VALID_SCENARIOS.has(rawScenario)
      ? (rawScenario as QrdScenarioKey)
      : undefined;
  const commsStatus: QrdCommsStatus | undefined =
    rawComms === "sinyal_putus" || rawComms === "normal" ? rawComms : undefined;
  const hazardType =
    rawHazard && VALID_HAZARDS.has(rawHazard)
      ? (rawHazard as HazardType)
      : undefined;
  const targetLat = rawLat !== null ? Number(rawLat) : undefined;
  const targetLng = rawLng !== null ? Number(rawLng) : undefined;

  const [plan, dispatches] = await Promise.all([
    computeQrdPlan(db, {
      scenarioKey,
      hazardType,
      targetLabel: rawLabel || undefined,
      targetLat:
        targetLat !== undefined && Number.isFinite(targetLat)
          ? targetLat
          : undefined,
      targetLng:
        targetLng !== undefined && Number.isFinite(targetLng)
          ? targetLng
          : undefined,
      commsStatus,
      provinceName: rawProvince || undefined,
      regionScope:
        rawScope === "DIY" || rawScope === "NASIONAL" ? rawScope : undefined,
      responseClass:
        rawClass === "A" || rawClass === "B" || rawClass === "C"
          ? rawClass
          : undefined,
    }, { overlay }),
    listQrdDispatches(db),
  ]);

  const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;

  return NextResponse.json({
    ok: true,
    elapsedMs,
    presets: QRD_SCENARIO_PRESETS,
    plan,
    dispatches,
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t0 = performance.now();
  const { db } = await getReadyDb();

  let body: {
    scenarioKey?: string;
    hazardType?: string;
    targetLabel?: string;
    targetLat?: number;
    targetLng?: number;
    commsStatus?: string;
    magnitude?: number;
    maxUnits?: number;
    provinceName?: string;
    regionScope?: string;
    responseClass?: string;
    /** N21-5: true ⇒ kapasitas dari registri sumber daya Live. */
    live?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const scenarioKey =
    body.scenarioKey && VALID_SCENARIOS.has(body.scenarioKey)
      ? (body.scenarioKey as QrdScenarioKey)
      : undefined;
  const hazardType =
    body.hazardType && VALID_HAZARDS.has(body.hazardType)
      ? (body.hazardType as HazardType)
      : undefined;
  const commsStatus: QrdCommsStatus | undefined =
    body.commsStatus === "sinyal_putus" || body.commsStatus === "normal"
      ? body.commsStatus
      : undefined;

  const overlay = body.live === true ? await loadLiveCapacityOverlay() : undefined;
  const [plan, dispatches] = await Promise.all([
    computeQrdPlan(db, {
      scenarioKey,
      hazardType,
      targetLabel: body.targetLabel,
      targetLat:
        typeof body.targetLat === "number" && Number.isFinite(body.targetLat)
          ? body.targetLat
          : undefined,
      targetLng:
        typeof body.targetLng === "number" && Number.isFinite(body.targetLng)
          ? body.targetLng
          : undefined,
      commsStatus,
      magnitude: typeof body.magnitude === "number" ? body.magnitude : undefined,
      maxUnits: typeof body.maxUnits === "number" ? body.maxUnits : undefined,
      provinceName:
        typeof body.provinceName === "string" && body.provinceName.trim()
          ? body.provinceName.trim()
          : undefined,
      regionScope:
        body.regionScope === "DIY" || body.regionScope === "NASIONAL"
          ? body.regionScope
          : undefined,
      responseClass:
        body.responseClass === "A" ||
        body.responseClass === "B" ||
        body.responseClass === "C"
          ? body.responseClass
          : undefined,
    }, { overlay }),
    listQrdDispatches(db),
  ]);

  const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;

  return NextResponse.json({
    ok: true,
    elapsedMs,
    presets: QRD_SCENARIO_PRESETS,
    plan,
    dispatches,
  });
}
