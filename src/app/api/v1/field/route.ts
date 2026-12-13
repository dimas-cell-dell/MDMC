import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { fieldReports } from "@/db/schema";
import { recordFieldReportSubmitted, recordLiveAction } from "@/lib/audit/liveAudit";
import {
  requireLiveSession,
  requireRoleForMode,
  resolveLiveActionRole,
  resolveRequestRole,
} from "@/lib/auth/guard";
import {
  getFieldReportsSnapshot,
  submitFieldReport,
} from "@/lib/engines/assessment";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import {
  canAssignGroundCheck,
  updateVerificationAssignment,
} from "@/lib/live/verificationAssignments";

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

  const { db } = await getReadyDb();
  const result = await submitFieldReport(db, {
    clientTempId:
      typeof body.clientTempId === "string" ? body.clientTempId : undefined,
    kalurahan: String(body.kalurahan ?? ""),
    kapanewon: String(body.kapanewon ?? ""),
    kabupaten: String(body.kabupaten ?? ""),
    hazardType: String(body.hazardType ?? "lahar_dingin"),
    reporterName: String(body.reporterName ?? ""),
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

  // Sinkronisasi otomatis dengan tiket penugasan konfirmasi lapangan bila assignmentId disertakan (N17-2)
  const assignmentId =
    typeof body.assignmentId === "string" ? body.assignmentId.trim() : "";
  let linkedAssignment = null;
  if (assignmentId) {
    const nextStatus =
      body.confirmationStatus === "CONFIRMED_SAFE"
        ? ("CONFIRMED_SAFE" as const)
        : ("CONFIRMED_DISASTER" as const);
    const affectedVal =
      typeof body.confirmedAffected === "number" &&
      Number.isFinite(body.confirmedAffected)
        ? body.confirmedAffected
        : undefined;
    const displacedVal =
      typeof body.confirmedDisplaced === "number" &&
      Number.isFinite(body.confirmedDisplaced)
        ? body.confirmedDisplaced
        : undefined;
    const { db: opsDb } = await getReadyOpsDb(); // tiket penugasan hidup di opsDb (N21-1)
    linkedAssignment = await updateVerificationAssignment(
      opsDb,
      assignmentId,
      {
        status: nextStatus,
        resultSummary: result.report.summary,
        confirmedHazardType:
          nextStatus === "CONFIRMED_DISASTER"
            ? String(body.hazardType ?? result.report.hazardType)
            : null,
        confirmedAffected:
          nextStatus === "CONFIRMED_DISASTER" ? affectedVal : 0,
        confirmedDisplaced:
          nextStatus === "CONFIRMED_DISASTER" ? displacedVal : 0,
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
    },
    { status: result.httpStatus }
  );
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  // Peran demo cukup untuk laporan Simulasi; laporan Live (`dataStatus: LIVE`) memerlukan sesi login nyata (N21-2).
  const demoRole = resolveRequestRole(request);
  const sessionRole = await resolveLiveActionRole(request);
  const role = sessionRole ?? demoRole;
  if (!role || !canAssignGroundCheck(role)) {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN_DELETE_FIELD_REPORT",
        error:
          "Hanya Koordinator atau Operator Pusdalops yang berwenang menghapus laporan lapangan uji.",
      },
      { status: 403 }
    );
  }

  const id = request.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json(
      { ok: false, error: "Parameter ?id wajib diisi." },
      { status: 422 }
    );
  }

  const { db } = await getReadyDb();
  const existing = await db
    .select({ id: fieldReports.id, dataStatus: fieldReports.dataStatus })
    .from(fieldReports)
    .where(eq(fieldReports.id, id))
    .limit(1);

  if (existing.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Laporan lapangan tidak ditemukan." },
      { status: 404 }
    );
  }

  let liveActor: { roleId: string; userId: string } | null = null;
  if (existing[0].dataStatus === "LIVE") {
    const live = await requireLiveSession(request);
    if (!live.ok) return live.response;
    if (!canAssignGroundCheck(live.role)) {
      return NextResponse.json(
        {
          ok: false,
          code: "FORBIDDEN_DELETE_FIELD_REPORT",
          error:
            "Hanya Koordinator atau Operator Pusdalops yang berwenang menghapus laporan lapangan uji.",
        },
        { status: 403 }
      );
    }
    liveActor = { roleId: live.role.id, userId: live.user.id };
  }

  await db.delete(fieldReports).where(eq(fieldReports.id, id));

  // N21-3: penghapusan laporan Live (memuat nama pelapor) tercatat di rantai audit; hanya id laporan.
  if (liveActor) {
    const { db: auditDb } = await getReadyOpsDb();
    await recordLiveAction(auditDb, {
      actorRole: liveActor.roleId,
      actorUserId: liveActor.userId,
      action: "field_report.deleted",
      entityType: "field_report",
      entityId: id,
      detail: {},
    });
  }
  clearLiveAggregatorCache();

  return NextResponse.json(
    { ok: true, id, deleted: true },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
