import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireLiveSession } from "@/lib/auth/guard";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import { canManageLiveLifecycleStatus } from "@/lib/live/lifecycleOverride";
import { IMPACT_FIELDS, type ImpactField } from "@/lib/live/impact/impactTypes";
import { OFFICIAL_MANUAL_NOTICE, OFFICIAL_RATIFY_BANNER } from "@/lib/live/officialImport/officialImportCore";
import { decideOfficialRow, updateOfficialRow, type OfficialRowPatch } from "@/lib/live/officialImport/officialImportStore";

export const dynamic = "force-dynamic";

const HAZARDS = [
  "banjir", "banjir_bandang", "lahar_dingin", "longsor", "gempa", "tsunami", "likuifaksi", "erupsi", "cuaca_ekstrem",
  "gelombang_ekstrem", "kekeringan", "karhutla",
] as const;

const PatchBodySchema = z
  .object({
    decision: z.enum(["DISAHKAN", "DITOLAK"]).optional(),
    values: z.record(z.string(), z.number().finite().nullable()).optional(),
    hazard: z.enum(HAZARDS).optional(),
    regency: z.string().trim().min(1).max(120).optional(),
    province: z.string().trim().max(80).nullable().optional(),
  })
  .refine((body) => body.decision !== undefined || body.values !== undefined || body.hazard !== undefined || body.regency !== undefined || body.province !== undefined, {
    message: "Tidak ada perubahan atau keputusan.",
  });

/**
 * N25-10 - koreksi nilai baris USULAN, lalu pengesahan (`DISAHKAN`) atau penolakan (`DITOLAK`) oleh MANUSIA berwenang dengan
 * sesi login nyata. Hanya baris DISAHKAN menjadi bidang RESMI (menautkan ke insiden klaster yang cocok atau membuat insiden
 * baru bersumber "BNPB (diinput manual)"). Baris DISAHKAN hanya dapat DICABUT (DITOLAK) untuk memperbaiki kesalahan manusia. Setiap keputusan dicatat pada audit berantai (id, kode, hitungan, bendera saja).
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;
  if (!canManageLiveLifecycleStatus(live.role)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN_OFFICIAL_IMPORT", error: "Hanya Admin Pusat, Koordinator, Operator Pusdalops, atau Pimpinan MDMC yang berwenang mengoreksi/mengesahkan baris impor." },
      { status: 403 }
    );
  }
  const { id } = await context.params;
  const rowId = decodeURIComponent(id ?? "").trim();
  if (!rowId || rowId.length > 80) return NextResponse.json({ ok: false, error: "ID baris tidak valid." }, { status: 422 });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400 });
  }
  const parsed = PatchBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Permintaan tidak valid.", issues: parsed.error.issues }, { status: 422 });
  }
  const body = parsed.data;
  const { db } = await getReadyOpsDb();
  const nowIso = new Date().toISOString();

  let correctedFields = 0;
  if (body.values !== undefined || body.hazard !== undefined || body.regency !== undefined || body.province !== undefined) {
    const patch: OfficialRowPatch = {
      ...(body.values ? { values: body.values as Partial<Record<ImpactField, number | null>> } : {}),
      ...(body.hazard ? { hazard: body.hazard } : {}),
      ...(body.regency ? { regency: body.regency } : {}),
      ...(body.province !== undefined ? { province: body.province } : {}),
    };
    const updated = await updateOfficialRow(db, rowId, patch);
    if (!updated.ok) return NextResponse.json({ ok: false, code: updated.code, error: updated.error }, { status: updated.status });
    correctedFields = Object.keys(body.values ?? {}).filter((key) => (IMPACT_FIELDS as readonly string[]).includes(key)).length;
    await recordLiveAction(db, {
      actorRole: live.role.id,
      actorUserId: live.user.id,
      action: "official_import.corrected",
      entityType: "official_import_row",
      entityId: rowId,
      detail: { correctedFields, hazardChanged: body.hazard !== undefined, regionChanged: body.regency !== undefined || body.province !== undefined },
    });
    if (!body.decision) {
      return NextResponse.json(
        { ok: true, row: updated.row, notice: OFFICIAL_MANUAL_NOTICE, banner: OFFICIAL_RATIFY_BANNER },
        { status: 200, headers: { "cache-control": "no-store" } }
      );
    }
  }

  if (!body.decision) return NextResponse.json({ ok: false, error: "Tidak ada keputusan." }, { status: 422 });
  const decided = await decideOfficialRow(db, rowId, body.decision, { role: live.role.id, userId: live.user.id, nowIso });
  if (!decided.ok) return NextResponse.json({ ok: false, code: decided.code, error: decided.error }, { status: decided.status });

  await recordLiveAction(db, {
    actorRole: live.role.id,
    actorUserId: live.user.id,
    action: body.decision === "DISAHKAN" ? "official_import.ratified" : decided.withdrawn ? "official_import.withdrawn" : "official_import.rejected",
    entityType: "official_import_row",
    entityId: rowId,
    detail: {
      decision: body.decision,
      fields: Object.keys(decided.row.values).length,
      ...(decided.incidentId ? { incidentId: decided.incidentId } : {}),
      createdIncident: decided.created,
      withdrawn: decided.withdrawn === true,
      demoRatification: true,
    },
  });
  if (body.decision === "DISAHKAN" || decided.withdrawn) clearLiveAggregatorCache();

  return NextResponse.json(
    {
      ok: true,
      row: decided.row,
      incidentId: decided.incidentId,
      created: decided.created,
      withdrawn: decided.withdrawn === true,
      officialStatusMutated: false,
      notice: OFFICIAL_MANUAL_NOTICE,
      banner: OFFICIAL_RATIFY_BANNER,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
