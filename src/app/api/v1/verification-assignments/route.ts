import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { requireLiveSession, resolveLiveActionRole } from "@/lib/auth/guard";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import {
  DEFAULT_VERIFICATION_CHECKLIST,
  canAssignGroundCheck,
  createVerificationAssignment,
  listVerificationAssignments,
} from "@/lib/live/verificationAssignments";
import { resolveNotifyConfig } from "@/lib/notify/config";
import { notifyGroundCheckAssigned } from "@/lib/notify/triggers";
import { canViewPersonalData, redactVerificationAssignment } from "@/lib/privacy/access";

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

  // N21-3: nama/kontak/catatan petugas hanya untuk peran berwenang dengan sesi login nyata (peran demo/anonim ⇒ tersamar).
  const canView = canViewPersonalData(await resolveLiveActionRole(request));
  const assignments = (
    await listVerificationAssignments(db, {
      incidentId: incidentId?.trim() || undefined,
      id: id?.trim() || undefined,
    })
  ).map((assignment) => redactVerificationAssignment(assignment, canView));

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
  // N21-2: penugasan konfirmasi lapangan (data Live) memerlukan sesi login nyata; peran demo tidak cukup.
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;
  const role = live.role;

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
  const created = await createVerificationAssignment(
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
  // Peran yang boleh menugaskan selalu berwenang; penyamaran tetap diterapkan lewat fungsi yang sama agar seragam.
  const assignment = redactVerificationAssignment(created, canViewPersonalData(role));

  clearLiveAggregatorCache();

  // N21-4: kabari penerima unit yang ditugaskan lewat kotak keluar (Koordinasi, hanya dengan persetujuan; DRY_RUN
  // bawaan tidak mengirim apa pun). Gagal memberi tahu TIDAK boleh menggagalkan penugasan yang sudah tersimpan.
  try {
    await notifyGroundCheckAssigned(db, resolveNotifyConfig(), new Date(), {
      assignmentId: created.id,
      assignedUnit: created.assignedUnit,
      regionName: created.regionName,
      hazardType: created.hazardType,
      deadlineMinutes: created.deadlineMinutes,
    });
  } catch {
    // sengaja ditelan: notifikasi adalah tambahan, bukan bagian dari transaksi penugasan
  }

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
