import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, gt } from "drizzle-orm";
import { getReadyDb } from "@/db";
import { auditLogs } from "@/db/schema";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const sinceRaw = request.nextUrl.searchParams.get("since") ?? "0";
  const sinceId = Number.parseInt(sinceRaw, 10);
  const safeSince = Number.isNaN(sinceId) || sinceId < 0 ? 0 : sinceId;

  const { db } = await getReadyDb();
  const rows = await db
    .select()
    .from(auditLogs)
    .where(and(eq(auditLogs.mode, "simulasi"), gt(auditLogs.id, safeSince)))
    .orderBy(asc(auditLogs.id))
    .limit(500);

  return NextResponse.json({
    ok: true,
    since: safeSince,
    count: rows.length,
    items: rows.map((row) => ({
      id: row.id,
      worldTime: row.worldTime,
      actorRole: row.actorRole,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      detail: JSON.parse(row.detailJson) as unknown,
      mode: row.mode,
    })),
  });
}
