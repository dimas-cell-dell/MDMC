import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import {
  getAssessmentsSnapshot,
  submitAssessment,
  type AssessmentSectionsPayload,
} from "@/lib/engines/assessment";

export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const snapshot = await getAssessmentsSnapshot(db);
  return NextResponse.json(
    { ok: true, ...snapshot },
    { headers: { "cache-control": "no-store" } }
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const role = resolveRequestRole(request);
  if (!role) {
    return NextResponse.json(
      { ok: false, code: "ROLE_REQUIRED", error: "Peran aktif wajib dipilih." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const { db } = await getReadyDb();
  const result = await submitAssessment(db, {
    clientTempId:
      typeof body.clientTempId === "string" ? body.clientTempId : undefined,
    kabupaten: String(body.kabupaten ?? "Sleman"),
    originUnitId: String(body.originUnitId ?? "mdmc_pdm_sleman"),
    hazardType: String(body.hazardType ?? "lahar_dingin"),
    windowHours:
      typeof body.windowHours === "string" ? body.windowHours : "3-12 jam",
    sections: body.sections as AssessmentSectionsPayload,
    actorRole: role.id,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: result.httpStatus }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      assessment: result.assessment,
      reportUp: result.reportUp,
      deduplicated: result.deduplicated,
    },
    { status: result.httpStatus }
  );
}
