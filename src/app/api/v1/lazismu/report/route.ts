import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import { submitLazismuAccountabilityReport } from "@/lib/engines/lazismu";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const role = resolveRequestRole(request);
  if (!role) {
    return NextResponse.json(
      { ok: false, code: "ROLE_REQUIRED", error: "Peran aktif wajib dipilih." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const { db } = await getReadyDb();
  const result = await submitLazismuAccountabilityReport(db, {
    submittedToUnit:
      typeof body.submittedToUnit === "string"
        ? body.submittedToUnit
        : "pwm_diy",
    notes: typeof body.notes === "string" ? body.notes : undefined,
    actorRole: role.id,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: result.httpStatus }
    );
  }

  return NextResponse.json(
    { ok: true, report: result.report },
    { status: result.httpStatus }
  );
}
