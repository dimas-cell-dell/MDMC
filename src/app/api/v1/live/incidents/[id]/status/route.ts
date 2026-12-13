import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireLiveSession } from "@/lib/auth/guard";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import {
  buildOverrideCrossCheckMeta,
  canManageLiveLifecycleStatus,
  persistCoordinatorLifecycleOverride,
  type CoordinatorAssignableLifecycleStatus,
} from "@/lib/live/lifecycleOverride";

export const dynamic = "force-dynamic";

const AssignableStatusEnum = z.enum([
  "AKTIF_TERKONFIRMASI",
  "PERLU_VERIFIKASI",
  "PEMANTAUAN_LANJUTAN",
  "SELESAI_ARSIP",
  "DITOLAK_NON_KEJADIAN",
]);

const PatchLifecycleBodySchema = z
  .object({
    lifecycleStatus: AssignableStatusEnum.optional(),
    status: AssignableStatusEnum.optional(),
    note: z.string().max(400).optional(),
  })
  .refine(
    (data) => Boolean(data.lifecycleStatus || data.status),
    "Field lifecycleStatus wajib diisi (AKTIF_TERKONFIRMASI | PERLU_VERIFIKASI | PEMANTAUAN_LANJUTAN | SELESAI_ARSIP | DITOLAK_NON_KEJADIAN)."
  );

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  // N21-2: aksi tulis Mode Live memerlukan sesi login nyata; peran demo (header/cookie) tidak cukup.
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;
  const role = live.role;

  if (!canManageLiveLifecycleStatus(role)) {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN_LIFECYCLE_OVERRIDE",
        error:
          "Hanya Koordinator, Operator Pusdalops, atau Pimpinan MDMC yang berwenang memperbarui status siklus hidup kejadian Live.",
      },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const incidentId = decodeURIComponent(id ?? "").trim();
  if (!incidentId || incidentId.length > 180) {
    return NextResponse.json(
      { ok: false, error: "ID kejadian tidak valid." },
      { status: 422 }
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON pembaruan status tidak valid." },
      { status: 400 }
    );
  }

  const parsed = PatchLifecycleBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Status siklus hidup tidak valid.",
        issues: parsed.error.issues,
      },
      { status: 422 }
    );
  }

  const nextStatus: CoordinatorAssignableLifecycleStatus = (parsed.data
    .lifecycleStatus ?? parsed.data.status)!;

  const { db } = await getReadyOpsDb();
  const record = await persistCoordinatorLifecycleOverride(db, {
    incidentId,
    lifecycleStatus: nextStatus,
    role,
    note: parsed.data.note,
  });

  // N21-3: setiap perubahan status siklus hidup (termasuk penolakan "bukan bencana") masuk rantai audit; isi catatan
  // bebas TIDAK disalin (hanya bendera `hasNote`).
  await recordLiveAction(db, {
    actorRole: role.id,
    actorUserId: live.user.id,
    action: "live.lifecycle_override_set",
    entityType: "live_incident",
    entityId: record.incidentId,
    detail: { lifecycleStatus: record.lifecycleStatus, hasNote: Boolean(parsed.data.note?.trim()) },
  });

  clearLiveAggregatorCache();

  return NextResponse.json(
    {
      ok: true,
      incidentId: record.incidentId,
      lifecycleStatus: record.lifecycleStatus,
      crossCheckMeta: buildOverrideCrossCheckMeta(record),
      updatedByRole: record.updatedByRole,
      updatedByJabatan: record.updatedByJabatan,
      updatedAt: record.updatedAt,
      note: record.note,
      officialStatusMutated: false,
      notice:
        "Status siklus hidup internal MDMC — tidak mengubah Status Resmi BMKG/BNPB/BPBD.",
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
