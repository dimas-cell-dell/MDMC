import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import {
  getFieldReportsSnapshot,
  submitFieldReport,
} from "@/lib/engines/assessment";

export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const snapshot = await getFieldReportsSnapshot(db);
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

  return NextResponse.json(
    {
      ok: true,
      report: result.report,
      deduplicated: result.deduplicated,
    },
    { status: result.httpStatus }
  );
}
