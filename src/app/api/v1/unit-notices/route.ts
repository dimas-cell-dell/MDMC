import { NextRequest, NextResponse } from "next/server";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { orgUnits } from "@/db/schema";
import { requireRoleForMode } from "@/lib/auth/guard";
import { noticeCallerFromGuard, parseNoticeScope } from "@/lib/notices/noticeCaller";
import { forwardableChildren } from "@/lib/notices/noticePlan";
import { listNoticesForUnit } from "@/lib/notices/noticeStore";

/**
 * Kotak masuk notifikasi unit akun yang sedang aktif (`?scope=simulasi|live`). Hanya notifikasi yang dialamatkan ke unit
 * akun; tidak pernah milik unit lain. Live memerlukan sesi login nyata.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const scope = parseNoticeScope(request.nextUrl.searchParams.get("scope"));
  const guard = await requireRoleForMode(request, { isLive: scope === "live" });
  if (!guard.ok) return guard.response;
  const caller = await noticeCallerFromGuard(request, scope, guard);
  if (!caller) return NextResponse.json({ ok: false, code: "SESSION_REQUIRED", error: "Masuk (login) diperlukan." }, { status: 401 });

  const { db: simDb } = await getReadyDb();
  const targetDb = scope === "live" ? (await getReadyOpsDb()).db : simDb;
  const [inbox, orgs] = await Promise.all([listNoticesForUnit(targetDb, scope, caller.unitId), simDb.select().from(orgUnits)]);
  const orgMap = new Map(orgs.map((o) => [o.id, o]));
  const unit = orgMap.get(caller.unitId);
  const canForward = unit?.orgType === "pimpinan";

  return NextResponse.json(
    {
      ok: true,
      scope,
      unit: { id: caller.unitId, name: unit?.name ?? caller.unitId, level: unit?.level ?? "unknown", orgType: unit?.orgType ?? "unknown" },
      role: { id: caller.role.id, jabatan: caller.role.jabatan },
      notices: inbox.notices,
      unread: inbox.unread,
      forwardTargets: canForward
        ? forwardableChildren(orgs, caller.unitId).map((o) => ({ id: o.id, name: o.name, level: o.level }))
        : [],
      dataStatus: scope === "live" ? "LIVE" : "SIMULASI",
    },
    { headers: { "cache-control": "no-store" } }
  );
}
