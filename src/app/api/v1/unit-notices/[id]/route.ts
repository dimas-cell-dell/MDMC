import { NextRequest, NextResponse } from "next/server";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { auditLogs, orgUnits, worldState } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireRoleForMode } from "@/lib/auth/guard";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { noticeCallerFromGuard } from "@/lib/notices/noticeCaller";
import { forwardNotice, markNotice } from "@/lib/notices/noticeStore";
import { WORLD_START_ISO } from "@/lib/time";

const BodySchema = z.object({
  scope: z.enum(["simulasi", "live"]).default("simulasi"),
  action: z.enum(["dibaca", "dikonfirmasi", "teruskan"]),
  toUnitIds: z.array(z.string().min(1).max(64)).max(20).optional(),
});

/**
 * Tindak lanjut notifikasi oleh UNIT PENERIMA: `dibaca`, `dikonfirmasi` (siap), atau `teruskan` (khusus Pimpinan, ke anak
 * langsung lewat Jalur Pimpinan). Unit lain ditolak 403. Aksi tercatat di audit (Live: rantai audit; Simulasi: audit dunia).
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await context.params;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Aksi harus dibaca, dikonfirmasi, atau teruskan." }, { status: 422 });
  }
  const body = parsed.data;
  const scope = body.scope;
  const guard = await requireRoleForMode(request, { isLive: scope === "live" });
  if (!guard.ok) return guard.response;
  const caller = await noticeCallerFromGuard(request, scope, guard);
  if (!caller) return NextResponse.json({ ok: false, code: "SESSION_REQUIRED", error: "Masuk (login) diperlukan." }, { status: 401 });

  const { db: simDb } = await getReadyDb();
  const targetDb = scope === "live" ? (await getReadyOpsDb()).db : simDb;
  const world = await simDb.select({ currentTime: worldState.currentTime }).from(worldState).where(eq(worldState.id, 1)).limit(1);
  const at = scope === "live" ? new Date().toISOString() : (world[0]?.currentTime ?? WORLD_START_ISO);

  const action = body.action;
  let outcome:
    | { ok: true; detail: Record<string, unknown>; payload: Record<string, unknown> }
    | { ok: false; httpStatus: number; code: string; error: string };

  if (action === "dibaca" || action === "dikonfirmasi") {
    const result = await markNotice(targetDb, scope, { id, unitId: caller.unitId, action, role: caller.role.id, at });
    outcome = result.ok
      ? { ok: true, detail: { noticeId: id, action }, payload: { notice: result.notice } }
      : result;
  } else if (action === "teruskan") {
    const toUnitIds = body.toUnitIds ?? [];
    const orgs = await simDb.select().from(orgUnits);
    const result = await forwardNotice(targetDb, scope, {
      noticeId: id,
      actorUnitId: caller.unitId,
      actorRole: caller.role.id,
      toUnitIds,
      at,
      orgs,
    });
    outcome = result.ok
      ? { ok: true, detail: { noticeId: id, action, forwardedCount: result.forwardedTo.length }, payload: { created: result.created, forwardedTo: result.forwardedTo } }
      : result;
  } else {
    return NextResponse.json({ ok: false, error: "Aksi tidak dikenal." }, { status: 422 });
  }

  if (!outcome.ok) {
    return NextResponse.json({ ok: false, code: outcome.code, error: outcome.error }, { status: outcome.httpStatus });
  }
  if (action !== "dibaca") {
    if (scope === "live") {
      await recordLiveAction((await getReadyOpsDb()).db, {
        actorRole: caller.role.id,
        actorUserId: caller.userId,
        action: `unit_notice.${action}`,
        entityType: "unit_notice",
        entityId: id,
        detail: outcome.detail,
      });
    } else {
      await simDb.insert(auditLogs).values({
        worldTime: at,
        actorRole: caller.role.id,
        action: `unit_notice.${action}`,
        entityType: "unit_notice",
        entityId: id,
        detailJson: JSON.stringify(outcome.detail),
        mode: "simulasi",
      });
    }
  }

  return NextResponse.json({ ok: true, ...outcome.payload }, { headers: { "cache-control": "no-store" } });
}
