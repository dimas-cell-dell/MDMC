import { NextRequest, NextResponse } from "next/server";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { requirePermission } from "@/lib/auth/guard";
import type { HazardType } from "@/lib/engines/impact";
import {
  approveQrdDispatch,
  type QrdCommsStatus,
  type QrdScenarioKey,
} from "@/lib/engines/qrd";
import { appendIncidentTimelineEvent } from "@/lib/live/livePersistence";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = requirePermission(request, "qrd:dispatch");
  if (!guard.ok) {
    return guard.response;
  }

  let body: {
    scenarioKey?: QrdScenarioKey;
    hazardType?: HazardType;
    targetLabel?: string;
    targetLat?: number;
    targetLng?: number;
    unitIds?: string[];
    commsStatus?: QrdCommsStatus;
    magnitude?: number;
    provinceName?: string;
    regionScope?: string;
    responseClass?: string;
    incidentId?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const { db } = await getReadyDb();
  const result = await approveQrdDispatch(db, {
    scenarioKey: body.scenarioKey,
    hazardType: body.hazardType,
    targetLabel: body.targetLabel,
    targetLat: body.targetLat,
    targetLng: body.targetLng,
    unitIds: Array.isArray(body.unitIds) ? body.unitIds.map(String) : undefined,
    commsStatus: body.commsStatus,
    magnitude: body.magnitude,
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
    actorRole: guard.role.id,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: result.httpStatus }
    );
  }

  // Catat QRD_DISPATCHED pada linimasa arsip Live jika berasal dari insiden Mode Live (0 dampak ke world_events)
  const liveIncidentId =
    typeof body.incidentId === "string" && body.incidentId.startsWith("live_")
      ? body.incidentId.trim()
      : null;
  if (liveIncidentId) {
    const firstSurat = result.issuedSuratTugas[0]?.suratTugasNumber;
    const suratNote = firstSurat
      ? `${firstSurat} · ${result.issuedSuratTugas.length} relawan`
      : `${result.issuedSuratTugas.length} draf Surat Tugas`;
    try {
      const { db: opsDb } = await getReadyOpsDb(); // linimasa arsip Live hidup di opsDb (N21-1)
      await appendIncidentTimelineEvent(opsDb, {
        incidentId: liveIncidentId,
        eventType: "QRD_DISPATCHED",
        sourceName: `${guard.role.jabatan} (${guard.role.unit})`,
        summary: `Pengerahan QRD disetujui (${suratNote}) untuk ${body.targetLabel ?? liveIncidentId}.`,
        occurredAt: new Date().toISOString(),
        dedupeKey: `qrd:${result.dispatch.id}`,
      });
    } catch {
      // Non-blocking
    }
  }

  return NextResponse.json(
    {
      ok: true,
      dispatch: result.dispatch,
      issuedSuratTugas: result.issuedSuratTugas,
      radioScript: result.radioScript,
    },
    { status: result.httpStatus }
  );
}
