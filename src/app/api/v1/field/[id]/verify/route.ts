import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getReadyDb } from "@/db";
import { fieldReports } from "@/db/schema";
import { requireRoleForMode } from "@/lib/auth/guard";
import { verifyFieldReport } from "@/lib/engines/assessment";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await context.params;
  const { db } = await getReadyDb();

  // N21-2: verifikasi laporan Live (`dataStatus: LIVE`) memerlukan sesi login nyata; laporan Simulasi tetap peran demo.
  const target = await db
    .select({ dataStatus: fieldReports.dataStatus })
    .from(fieldReports)
    .where(eq(fieldReports.id, id))
    .limit(1);
  const guard = await requireRoleForMode(request, { isLive: target[0]?.dataStatus === "LIVE" });
  if (!guard.ok) return guard.response;
  const role = guard.role;

  const result = await verifyFieldReport(db, {
    reportId: id,
    actorRole: role.id,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: result.httpStatus }
    );
  }

  return NextResponse.json({ ok: true, report: result.report }, { status: 200 });
}
