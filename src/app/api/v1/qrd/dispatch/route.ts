import { NextRequest, NextResponse } from "next/server";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireRoleForMode, resolveLiveSession } from "@/lib/auth/guard";
import { ROLE_DEFAULT_ORG_UNIT } from "@/lib/auth/orgBinding";
import { publishDispatchNotices } from "@/lib/notices/noticeDispatch";
import type { HazardType } from "@/lib/engines/impact";
import {
  approveQrdDispatch,
  type QrdCommsStatus,
  type QrdScenarioKey,
} from "@/lib/engines/qrd";
import { appendIncidentTimelineEvent } from "@/lib/live/livePersistence";
import { resolveNotifyConfig } from "@/lib/notify/config";
import { notifyResponseClassChanged } from "@/lib/notify/triggers";

export async function POST(request: NextRequest): Promise<NextResponse> {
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

  // N21-2: pengerahan yang menaut ke insiden Mode Live (`live_…`) memerlukan sesi login nyata; pengerahan Simulasi
  // tetap memakai peran demo.
  const liveIncidentId =
    typeof body.incidentId === "string" && body.incidentId.startsWith("live_")
      ? body.incidentId.trim()
      : null;
  const guard = await requireRoleForMode(request, { isLive: liveIncidentId !== null, permission: "qrd:dispatch" });
  if (!guard.ok) {
    return guard.response;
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

  // Notifikasi per unit yang dikerahkan (Koordinasi ke unit MDMC + tembusan Pimpinan; cabang/ranting hanya lewat Jalur
  // Pimpinan). Simulasi -> simDb, Live -> opsDb. Kegagalan notifikasi tidak membatalkan pengerahan.
  const fromUnitId =
    liveIncidentId !== null
      ? ((await resolveLiveSession(request))?.user.orgUnitId ?? ROLE_DEFAULT_ORG_UNIT[guard.role.id])
      : ROLE_DEFAULT_ORG_UNIT[guard.role.id];
  const opsForNotices = liveIncidentId !== null ? (await getReadyOpsDb()).db : null;
  const notices = await publishDispatchNotices({
    scope: liveIncidentId !== null ? "live" : "simulasi",
    simDb: db,
    targetDb: opsForNotices ?? db,
    fromUnitId,
    dispatchId: result.dispatch.id,
    incidentId: liveIncidentId,
    createdAt: liveIncidentId !== null ? new Date().toISOString() : result.dispatch.dispatchedAtWorldTime,
    createdByRole: guard.role.id,
    targetLabel: (body.targetLabel ?? "").trim() || result.dispatch.targetLabel,
    targets: result.notifyTargets,
  });

  // Catat QRD_DISPATCHED pada linimasa arsip Live jika berasal dari insiden Mode Live (0 dampak ke world_events)
  if (liveIncidentId) {
    const firstSurat = result.issuedSuratTugas[0]?.suratTugasNumber;
    const suratNote = firstSurat
      ? `${firstSurat} · ${result.issuedSuratTugas.length} relawan`
      : `${result.issuedSuratTugas.length} draf Surat Tugas`;
    const { db: opsDb } = await getReadyOpsDb(); // linimasa arsip Live hidup di opsDb (N21-1)
    // N21-3: persetujuan pengerahan Live masuk rantai audit (di luar try/catch linimasa agar kegagalan audit tidak
    // tersembunyi). Hanya id/hitungan; tidak ada nama relawan atau nomor Surat Tugas bebas.
    await recordLiveAction(opsDb, {
      actorRole: guard.role.id,
      actorUserId: guard.actorUserId,
      action: "qrd.dispatch_approved",
      entityType: "qrd_dispatch",
      entityId: result.dispatch.id,
      detail: { incidentId: liveIncidentId, suratTugasCount: result.issuedSuratTugas.length },
    });
    // N21-4: usulan Kelas Respons untuk insiden Live dikabarkan lewat kotak keluar (Koordinasi, berlabel
    // "Internal MDMC (usulan)"; hanya dengan persetujuan; DRY_RUN bawaan tidak mengirim apa pun). Tidak boleh
    // menggagalkan pengerahan yang sudah disetujui.
    if (body.responseClass === "A" || body.responseClass === "B" || body.responseClass === "C") {
      try {
        await notifyResponseClassChanged(opsDb, resolveNotifyConfig(), new Date(), {
          incidentId: liveIncidentId,
          regionName: (body.targetLabel ?? "").trim() || liveIncidentId,
          responseClass: body.responseClass,
        });
      } catch {
        // sengaja ditelan
      }
    }
    try {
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
      notices,
    },
    { status: result.httpStatus }
  );
}
