import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireLiveSession, resolveLiveActionRole } from "@/lib/auth/guard";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import {
  canAssignGroundCheck,
  canUpdateGroundCheck,
  deleteVerificationAssignment,
  getVerificationAssignmentById,
  updateVerificationAssignment,
} from "@/lib/live/verificationAssignments";
import { canViewPersonalData, redactVerificationAssignment } from "@/lib/privacy/access";

export const dynamic = "force-dynamic";

const UpdateAssignmentSchema = z.object({
  status: z.enum([
    "ASSIGNED",
    "IN_PROGRESS",
    "CONFIRMED_DISASTER",
    "CONFIRMED_SAFE",
    "EXPIRED",
  ]),
  resultSummary: z.string().max(1000).optional().nullable(),
  confirmedHazardType: z.string().max(64).optional().nullable(),
  confirmedAffected: z.coerce.number().int().min(0).max(5_000_000).optional().nullable(),
  confirmedDisplaced: z.coerce.number().int().min(0).max(5_000_000).optional().nullable(),
  confirmedSource: z
    .enum(["RELAWAN", "BERITA_RESMI", "OTORITAS"])
    .optional()
    .nullable(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await context.params;
  const cleanId = decodeURIComponent(id ?? "").trim();
  if (!cleanId) {
    return NextResponse.json(
      { ok: false, error: "ID tiket konfirmasi tidak valid." },
      { status: 422 }
    );
  }

  const { db } = await getReadyOpsDb();
  const found = await getVerificationAssignmentById(db, cleanId);
  if (!found) {
    return NextResponse.json(
      { ok: false, error: "Tiket penugasan konfirmasi tidak ditemukan." },
      { status: 404 }
    );
  }
  // N21-3: nama/kontak/catatan petugas hanya untuk peran berwenang dengan sesi login nyata.
  const assignment = redactVerificationAssignment(found, canViewPersonalData(await resolveLiveActionRole(request)));

  return NextResponse.json(
    {
      ok: true,
      assignment,
      whatsappMessage: assignment.whatsappMessage,
      radioScript: assignment.radioScript,
      fieldReportUrl: assignment.fieldReportUrl,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  // N21-2: pembaruan hasil konfirmasi lapangan (data Live) memerlukan sesi login nyata.
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;
  const role = live.role;

  if (!canUpdateGroundCheck(role)) {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN_UPDATE_GROUND_CHECK",
        error: `Peran '${role.jabatan}' (${role.unit}) tidak berwenang memperbarui status konfirmasi lapangan.`,
      },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const cleanId = decodeURIComponent(id ?? "").trim();
  if (!cleanId || cleanId.length > 180) {
    return NextResponse.json(
      { ok: false, error: "ID tiket konfirmasi tidak valid." },
      { status: 422 }
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON pembaruan tiket tidak valid." },
      { status: 400 }
    );
  }

  const parsed = UpdateAssignmentSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Payload pembaruan konfirmasi lapangan tidak valid.",
        issues: parsed.error.issues,
      },
      { status: 422 }
    );
  }

  const { db } = await getReadyOpsDb();
  const result = await updateVerificationAssignment(
    db,
    cleanId,
    parsed.data,
    role
  );

  if (!result) {
    return NextResponse.json(
      { ok: false, error: "Tiket penugasan konfirmasi tidak ditemukan." },
      { status: 404 }
    );
  }
  // N21-3: relawan boleh memperbarui hasil konfirmasi, tetapi respons tidak membuka data pribadi bila tak berwenang.
  const updated = redactVerificationAssignment(result, canViewPersonalData(role));

  clearLiveAggregatorCache();

  return NextResponse.json(
    {
      ok: true,
      assignment: updated,
      whatsappMessage: updated.whatsappMessage,
      radioScript: updated.radioScript,
      fieldReportUrl: updated.fieldReportUrl,
      officialStatusMutated: false,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;
  const role = live.role;
  if (!canAssignGroundCheck(role)) {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN_DELETE_GROUND_CHECK",
        error:
          "Hanya Koordinator atau Operator Pusdalops yang berwenang menghapus tiket konfirmasi.",
      },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const cleanId = decodeURIComponent(id ?? "").trim();
  if (!cleanId) {
    return NextResponse.json(
      { ok: false, error: "ID tiket tidak valid." },
      { status: 422 }
    );
  }

  const { db } = await getReadyOpsDb();
  const deleted = await deleteVerificationAssignment(db, cleanId);
  if (!deleted) {
    return NextResponse.json(
      { ok: false, error: "Tiket penugasan konfirmasi tidak ditemukan." },
      { status: 404 }
    );
  }

  // N21-3: penghapusan tiket (yang memuat data pribadi petugas) wajib terjejak; hanya id tiket yang dicatat.
  await recordLiveAction(db, {
    actorRole: role.id,
    actorUserId: live.user.id,
    action: "verification_assignment.deleted",
    entityType: "verification_assignment",
    entityId: cleanId,
    detail: {},
  });

  clearLiveAggregatorCache();

  return NextResponse.json(
    { ok: true, id: cleanId, deleted: true },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
