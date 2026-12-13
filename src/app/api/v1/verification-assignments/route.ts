import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import {
  DEFAULT_VERIFICATION_CHECKLIST,
  canAssignGroundCheck,
  createVerificationAssignment,
  listVerificationAssignments,
} from "@/lib/live/verificationAssignments";

export const dynamic = "force-dynamic";

const CreateAssignmentSchema = z.object({
  incidentId: z.string().min(2).max(180),
  incidentTitle: z.string().min(3).max(300),
  regionName: z.string().min(2).max(180),
  hazardType: z.string().min(2).max(64).default("cuaca_ekstrem"),
  assignedUnit: z.string().max(180).optional(),
  assigneeName: z.string().min(2).max(140),
  assigneeContact: z.string().max(120).optional().nullable(),
  deadlineMinutes: z.coerce.number().int().min(15).max(240).optional(),
  checklist: z.array(z.string().min(1).max(120)).min(1).max(12).optional(),
  notes: z.string().max(600).optional().nullable(),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { db } = await getReadyOpsDb();
  const incidentId = request.nextUrl.searchParams.get("incidentId");
  const id = request.nextUrl.searchParams.get("id");

  const assignments = await listVerificationAssignments(db, {
    incidentId: incidentId?.trim() || undefined,
    id: id?.trim() || undefined,
  });

  return NextResponse.json(
    {
      ok: true,
      assignments,
      latest: assignments[0] ?? null,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const role = resolveRequestRole(request);
  if (!role) {
    return NextResponse.json(
      {
        ok: false,
        code: "ROLE_REQUIRED",
        error:
          "Peran aktif wajib dipilih untuk menugaskan relawan konfirmasi lapangan.",
      },
      { status: 403 }
    );
  }

  if (!canAssignGroundCheck(role)) {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN_ASSIGN_GROUND_CHECK",
        error: `Peran '${role.jabatan}' (${role.unit}) tidak memiliki kewenangan menugaskan relawan konfirmasi lapangan.`,
      },
      { status: 403 }
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON penugasan konfirmasi lapangan tidak valid." },
      { status: 400 }
    );
  }

  const parsed = CreateAssignmentSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Data penugasan konfirmasi lapangan tidak lengkap atau tidak valid.",
        issues: parsed.error.issues,
      },
      { status: 422 }
    );
  }

  const { db } = await getReadyOpsDb();
  const assignment = await createVerificationAssignment(
    db,
    {
      incidentId: parsed.data.incidentId,
      incidentTitle: parsed.data.incidentTitle,
      regionName: parsed.data.regionName,
      hazardType: parsed.data.hazardType,
      assignedUnit: parsed.data.assignedUnit,
      assigneeName: parsed.data.assigneeName,
      assigneeContact: parsed.data.assigneeContact ?? null,
      deadlineMinutes: parsed.data.deadlineMinutes ?? 45,
      checklist: parsed.data.checklist ?? [...DEFAULT_VERIFICATION_CHECKLIST],
      notes: parsed.data.notes ?? null,
    },
    role
  );

  clearLiveAggregatorCache();

  return NextResponse.json(
    {
      ok: true,
      assignment,
      whatsappMessage: assignment.whatsappMessage,
      radioScript: assignment.radioScript,
      fieldReportUrl: assignment.fieldReportUrl,
      internalLabel: "Internal MDMC (usulan)",
      officialStatusMutated: false,
    },
    { status: 201, headers: { "cache-control": "no-store" } }
  );
}
