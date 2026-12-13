import { NextRequest, NextResponse } from "next/server";
import type { Feature, Polygon } from "geojson";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { recordFieldReportSubmitted } from "@/lib/audit/liveAudit";
import { requireRoleForMode } from "@/lib/auth/guard";
import {
  getFieldReportsSnapshot,
  submitFieldReport,
} from "@/lib/engines/assessment";
import { computeNeedsProfile } from "@/lib/engines/needsProfile";
import {
  DEFAULT_QRD_ORIGINS_DIY,
  buildLogisticArcsGeoJson,
} from "@/lib/map/logisticArcs";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import { updateVerificationAssignment } from "@/lib/live/verificationAssignments";
import type { HazardType } from "@/lib/types/incident";

const VALID_HAZARDS: ReadonlySet<HazardType> = new Set<HazardType>([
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

function normalizeHazard(raw: unknown): HazardType {
  const s = String(raw ?? "lahar_dingin").trim() as HazardType;
  return VALID_HAZARDS.has(s) ? s : "lahar_dingin";
}

function buildApproxPolygon(
  coords: [number, number],
  areaKm2: number
): Feature<Polygon> {
  const radiusDeg = Math.max(0.012, Math.min(0.055, Math.sqrt(Math.max(1, areaKm2)) * 0.008));
  const ring: [number, number][] = [];
  for (let i = 0; i <= 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    ring.push([
      Number((coords[0] + Math.cos(a) * radiusDeg).toFixed(5)),
      Number((coords[1] + Math.sin(a) * radiusDeg * 0.85).toFixed(5)),
    ]);
  }
  return {
    type: "Feature",
    properties: { dataStatus: "SIMULASI" },
    geometry: { type: "Polygon", coordinates: [ring] },
  };
}

export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const snapshot = await getFieldReportsSnapshot(db);
  return NextResponse.json(
    { ok: true, ...snapshot },
    { headers: { "cache-control": "no-store" } }
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  // N21-2: laporan bermode Live (atau yang menautkan tiket konfirmasi Live) memerlukan sesi login nyata; laporan
  // Simulasi tetap memakai peran demo.
  const linksLiveAssignment = typeof body.assignmentId === "string" && body.assignmentId.trim().length > 0;
  const isLiveSubmission = body.mode === "live" || linksLiveAssignment;
  const guard = await requireRoleForMode(request, { isLive: isLiveSubmission });
  if (!guard.ok) return guard.response;
  const role = guard.role;

  const hazardType = normalizeHazard(body.hazardType);
  const { db } = await getReadyDb();
  const result = await submitFieldReport(db, {
    clientTempId:
      typeof body.clientTempId === "string" ? body.clientTempId : undefined,
    kalurahan: String(body.kalurahan ?? ""),
    kapanewon: String(body.kapanewon ?? ""),
    kabupaten: String(body.kabupaten ?? ""),
    hazardType,
    reporterName: String(body.reporterName ?? "Relawan Fiktif MDMC"),
    reporterUnit: String(body.reporterUnit ?? role.unit),
    summary: String(body.summary ?? ""),
    severity:
      body.severity === "rendah" || body.severity === "tinggi"
        ? body.severity
        : "sedang",
    actorRole: role.id,
    mode: body.mode === "live" ? "live" : "simulation",
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: result.httpStatus }
    );
  }

  // N21-3: laporan Live yang baru (bukan kiriman ulang idempoten) masuk rantai audit tanpa nama pelapor.
  if (isLiveSubmission && !result.deduplicated) {
    const { db: auditDb } = await getReadyOpsDb();
    await recordFieldReportSubmitted(
      auditDb,
      { actorRole: role.id, actorUserId: guard.actorUserId },
      result.report,
      linksLiveAssignment
    );
  }

  // Hitung reaksi komando non-mutatif (TIDAK pernah menyentuh world_events / fingerprint)
  const rawCoords = Array.isArray(body.coordinates) ? body.coordinates : null;
  const coordinates: [number, number] =
    rawCoords &&
    rawCoords.length === 2 &&
    typeof rawCoords[0] === "number" &&
    typeof rawCoords[1] === "number"
      ? [rawCoords[0], rawCoords[1]]
      : [110.445, -7.638];

  const affected = Math.max(
    50,
    Math.round(Number(body.affectedEstimate ?? 2185))
  );
  const displaced = Math.max(
    0,
    Math.round(Number(body.displacedEstimate ?? Math.round(affected * 0.3)))
  );
  const areaKm2 = Math.max(0.8, Number(body.areaKm2 ?? 4.62));
  const kalurahanCount = Math.max(1, Math.round(Number(body.kalurahanCount ?? 5)));
  const offlineSignalMode = Boolean(body.offlineSignalMode);

  const needs = computeNeedsProfile({
    hazardType,
    affectedPeople: affected,
    displacedPeople: displaced,
    kalurahanCount,
  });

  const waterRow = needs.rows.find((r) => r.key === "spm_air_bersih");
  const posyanRow = needs.rows.find((r) => r.key === "fas_posyan");
  const totalVolunteers = needs.rows
    .filter((r) => r.group === "kompetensi" || r.group === "tenaga_medis")
    .reduce((sum, r) => sum + r.required, 0);

  const proposedClass: "C" | "B" | "A" =
    affected >= 14000 ? "A" : affected >= 4200 ? "B" : "C";

  // Seleksi 4 hub terdekat secara deterministik untuk arc logistik QRD
  const scoredOrigins = DEFAULT_QRD_ORIGINS_DIY.map((hub) => {
    const dLat = (hub.lat - coordinates[1]) * 111;
    const dLng = (hub.lng - coordinates[0]) * 109;
    const distKm = Math.max(0.6, Math.round(Math.hypot(dLat, dLng) * 10) / 10);
    return {
      ...hub,
      distanceKm: distKm,
      estimatedMinutes: Math.max(5, Math.round((distKm / 34) * 60 + 3)),
      kind: offlineSignalMode && hub.kind === "posko" ? ("radio" as const) : hub.kind,
    };
  })
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 4);

  const logisticArcs = buildLogisticArcsGeoJson(coordinates, scoredOrigins);

  // Sinkronisasi otomatis dengan tiket penugasan konfirmasi lapangan bila ?assignmentId disertakan (N17-2)
  const assignmentId =
    typeof body.assignmentId === "string" ? body.assignmentId.trim() : "";
  let linkedAssignment = null;
  if (assignmentId) {
    const nextStatus =
      body.confirmationStatus === "CONFIRMED_SAFE"
        ? ("CONFIRMED_SAFE" as const)
        : ("CONFIRMED_DISASTER" as const);
    const { db: opsDb } = await getReadyOpsDb(); // tiket penugasan hidup di opsDb (N21-1)
    linkedAssignment = await updateVerificationAssignment(
      opsDb,
      assignmentId,
      {
        status: nextStatus,
        resultSummary: result.report.summary,
        confirmedHazardType:
          nextStatus === "CONFIRMED_DISASTER" ? hazardType : null,
        confirmedAffected:
          nextStatus === "CONFIRMED_DISASTER" ? affected : 0,
        confirmedDisplaced:
          nextStatus === "CONFIRMED_DISASTER" ? displaced : 0,
        confirmedSource: "RELAWAN",
      },
      role
    );
    clearLiveAggregatorCache();
  }

  return NextResponse.json(
    {
      ok: true,
      report: result.report,
      deduplicated: result.deduplicated,
      linkedAssignment,
      commandReaction: {
        reportId: result.report.id,
        title: `${result.report.kalurahan}, ${result.report.kabupaten}`,
        kalurahan: result.report.kalurahan,
        kapanewon: result.report.kapanewon,
        kabupaten: result.report.kabupaten,
        hazardType,
        reporterUnit: result.report.reporterUnit,
        summary: result.report.summary,
        coordinates,
        polygonGeoJson: buildApproxPolygon(coordinates, areaKm2),
        affected,
        displaced,
        areaKm2,
        kalurahanCount,
        totalVolunteers,
        posyanCount: posyanRow?.required ?? Math.ceil(kalurahanCount / 2),
        waterLitersPerDay: waterRow?.required ?? displaced * 15,
        proposedClass,
        internalLabel: "Internal MDMC (usulan)",
        officialStatus: null,
        radioAlertActive: offlineSignalMode,
        radioChannel: "VHF 145.500 MHz (ORARI/RAPI DIY · SIMULASI)",
        qrdUnits: scoredOrigins,
        logisticArcs,
      },
    },
    { status: result.httpStatus, headers: { "cache-control": "no-store" } }
  );
}
