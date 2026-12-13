import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireLiveSession } from "@/lib/auth/guard";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import { canManageLiveLifecycleStatus } from "@/lib/live/lifecycleOverride";
import { CORRECTION_LABEL, CORRECTION_REASON_MAX, validateCorrectionRequest } from "@/lib/live/impact/impactCorrection";
import { loadLatestSnapshot, recordImpactCorrection } from "@/lib/live/impact/impactStore";
import { IMPACT_FIELDS, type ImpactField } from "@/lib/live/impact/impactTypes";

export const dynamic = "force-dynamic";

const FieldEnum = z.enum(IMPACT_FIELDS as [ImpactField, ...ImpactField[]]);

const CorrectionBodySchema = z.object({
  field: FieldEnum,
  action: z.enum(["setujui", "koreksi", "tolak"]),
  min: z.number().finite().optional(),
  max: z.number().finite().optional(),
  reason: z.string().trim().min(1).max(CORRECTION_REASON_MAX),
});

const NOTICE =
  "Koreksi dampak berstatus Internal MDMC (usulan): bukan Status Resmi BMKG/BNPB/BPBD dan bukan Instruksi. Tindak lanjut hanya berupa Koordinasi.";

/**
 * N25-7 - koordinator MDMC menyetujui, mengoreksi, atau menolak SATU bidang angka dampak Mode Live. Sesi login nyata
 * (N21-2), validasi zod, alasan wajib, nilai sumber tidak dihapus, tercatat pada audit berantai hash (N21-3; teks alasan
 * TIDAK disalin ke audit). Hasil tidak pernah berbasis RESMI.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;
  const role = live.role;
  if (!canManageLiveLifecycleStatus(role)) {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN_IMPACT_CORRECTION",
        error: "Hanya Koordinator, Operator Pusdalops, atau Pimpinan MDMC yang berwenang mengoreksi angka dampak kejadian Live.",
      },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const incidentId = decodeURIComponent(id ?? "").trim();
  if (!incidentId || incidentId.length > 180) {
    return NextResponse.json({ ok: false, error: "ID kejadian tidak valid." }, { status: 422 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON koreksi dampak tidak valid." }, { status: 400 });
  }
  const parsed = CorrectionBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Koreksi dampak tidak valid.", issues: parsed.error.issues }, { status: 422 });
  }
  const body = parsed.data;

  const { db } = await getReadyOpsDb();
  const latest = await loadLatestSnapshot(db, incidentId);
  const current = latest?.fields[body.field];
  const verdict = validateCorrectionRequest(body, current);
  if (!verdict.ok) {
    return NextResponse.json({ ok: false, code: "IMPACT_CORRECTION_REJECTED", error: verdict.message }, { status: 422 });
  }

  const at = new Date().toISOString();
  const correction = await recordImpactCorrection(db, {
    incidentId,
    field: body.field,
    action: body.action,
    min: body.action === "koreksi" ? (body.min ?? null) : null,
    max: body.action === "koreksi" ? (body.max ?? null) : null,
    reason: body.reason,
    actorRole: role.id,
    actorUserId: live.user.id,
    original: current
      ? { min: current.min, max: current.max, basis: current.basis, phase: current.phase, sourceName: current.evidence[0]?.sourceName ?? "penilaian" }
      : null,
    at,
  });

  // Audit berantai: hanya id, kode, angka, dan bendera (teks alasan bebas TIDAK disalin).
  await recordLiveAction(db, {
    actorRole: role.id,
    actorUserId: live.user.id,
    action: "live.impact_correction",
    entityType: "live_incident",
    entityId: incidentId,
    detail: {
      field: body.field,
      impactAction: body.action,
      ...(body.action === "koreksi" ? { min: body.min, max: body.max } : {}),
      hasReason: true,
    },
  });

  clearLiveAggregatorCache();

  return NextResponse.json(
    {
      ok: true,
      incidentId,
      correctionId: correction.id,
      field: correction.field,
      action: correction.action,
      label: `${CORRECTION_LABEL}: ${body.action === "koreksi" ? "dikoreksi" : body.action === "setujui" ? "disetujui" : "ditolak"} koordinator MDMC`,
      officialStatusMutated: false,
      notice: NOTICE,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}