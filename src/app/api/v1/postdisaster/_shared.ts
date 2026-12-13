/**
 * N22-2 - bagian bersama rute pascabencana: pemilihan mode, guard tulis, dan audit. (Berawalan `_` bukan rute.)
 */
import { NextRequest, NextResponse } from "next/server";
import { getReadyDb, getReadyOpsDb, type MdisDb } from "@/db";
import { auditLogs } from "@/db/schema";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireRoleForMode } from "@/lib/auth/guard";
import type { RoleDefinition } from "@/lib/auth/roles";
import { normalizeMode } from "@/lib/postdisaster/service";
import type { PostDisasterMode } from "@/lib/postdisaster/types";

export interface Dbs {
  sim: MdisDb;
  ops: MdisDb;
}

export async function loadDbs(): Promise<Dbs> {
  const [{ db: sim }, { db: ops }] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
  return { sim, ops };
}

export function modeOf(request: NextRequest): PostDisasterMode {
  return normalizeMode(request.nextUrl.searchParams.get("mode"));
}

export function decodeIncidentId(raw: string | undefined): string | null {
  const id = decodeURIComponent(raw ?? "").trim();
  return id && id.length <= 180 ? id : null;
}

export const NO_STORE = { "cache-control": "no-store" } as const;

export function badId(): NextResponse {
  return NextResponse.json({ ok: false, error: "ID insiden tidak valid." }, { status: 422, headers: NO_STORE });
}

export type WriteGuard =
  | { ok: true; role: RoleDefinition; actorUserId?: string }
  | { ok: false; response: NextResponse };

/** Tulis pascabencana: Live wajib sesi login nyata; Simulasi memakai peran demo. Relawan/AUM hanya membaca (403). */
export async function guardWrite(request: NextRequest, mode: PostDisasterMode): Promise<WriteGuard> {
  const guard = await requireRoleForMode(request, { isLive: mode === "live" });
  if (!guard.ok) return guard;
  if (guard.role.orgType !== "mdmc" && guard.role.orgType !== "pimpinan") {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, code: "FORBIDDEN", error: "Hanya unit MDMC atau Pimpinan Persyarikatan yang dapat menyusun AAR dan rencana pemulihan." },
        { status: 403, headers: NO_STORE }
      ),
    };
  }
  return guard;
}

/** Audit tanpa teks bebas: hanya id, kode, dan hitungan. Live masuk rantai audit ops; Simulasi masuk `audit_logs` sim. */
export async function auditPostDisaster(
  mode: PostDisasterMode,
  dbs: Dbs,
  guard: { role: RoleDefinition; actorUserId?: string },
  action: string,
  incidentId: string,
  detail: Record<string, unknown>,
  simWorldTime: string
): Promise<void> {
  if (mode === "live") {
    await recordLiveAction(dbs.ops, {
      actorRole: guard.role.id,
      actorUserId: guard.actorUserId ?? null,
      action,
      entityType: "postdisaster",
      entityId: incidentId,
      detail,
    });
    return;
  }
  await dbs.sim.insert(auditLogs).values({
    worldTime: simWorldTime,
    actorRole: guard.role.id,
    action,
    entityType: "postdisaster",
    entityId: incidentId,
    detailJson: JSON.stringify(detail),
    mode: "simulasi",
  });
}

export async function readJson(request: NextRequest): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; response: NextResponse }> {
  try {
    const body = (await request.json()) as unknown;
    if (body && typeof body === "object" && !Array.isArray(body)) return { ok: true, body: body as Record<string, unknown> };
  } catch {
    // jatuh ke respons 400
  }
  return { ok: false, response: NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400, headers: NO_STORE }) };
}