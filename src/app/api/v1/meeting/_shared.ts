/**
 * N23-2 - bagian bersama rute Rapat Harian: pemilihan mode, guard tulis, dan audit. (Berawalan `_` bukan rute.)
 */
import { NextRequest, NextResponse } from "next/server";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { auditLogs } from "@/db/schema";
import { recordLiveAction } from "@/lib/audit/liveAudit";
import { requireRoleForMode } from "@/lib/auth/guard";
import type { RoleDefinition } from "@/lib/auth/roles";
import { normalizeMode, type MeetingDbs } from "@/lib/meeting/service";
import type { MeetingMode } from "@/lib/meeting/types";

export async function loadDbs(): Promise<MeetingDbs> {
  const [{ db: sim }, { db: ops }] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
  return { sim, ops };
}

export function modeOf(request: NextRequest): MeetingMode {
  return normalizeMode(request.nextUrl.searchParams.get("mode"));
}

export const NO_STORE = { "cache-control": "no-store" } as const;

export function decodeId(raw: string | undefined): string | null {
  let id = "";
  try {
    id = decodeURIComponent(raw ?? "").trim();
  } catch {
    return null;
  }
  return id && id.length <= 120 && /^[A-Za-z0-9_-]+$/.test(id) ? id : null;
}

export function badId(): NextResponse {
  return NextResponse.json({ ok: false, error: "ID tidak valid." }, { status: 422, headers: NO_STORE });
}

export type WriteGuard = { ok: true; role: RoleDefinition; actorUserId?: string } | { ok: false; response: NextResponse };

/** Tulis rapat: Live wajib sesi login nyata; Simulasi memakai peran demo. Hanya unit MDMC/Pimpinan (relawan/AUM 403). */
export async function guardWrite(request: NextRequest, mode: MeetingMode): Promise<WriteGuard> {
  const guard = await requireRoleForMode(request, { isLive: mode === "live" });
  if (!guard.ok) return guard;
  if (guard.role.orgType !== "mdmc" && guard.role.orgType !== "pimpinan") {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, code: "FORBIDDEN", error: "Hanya unit MDMC atau Pimpinan Persyarikatan yang dapat mengelola notulen rapat harian." },
        { status: 403, headers: NO_STORE }
      ),
    };
  }
  return guard;
}

/** Audit tanpa teks bebas: hanya id, kode, dan hitungan. Live masuk rantai audit ops; Simulasi masuk `audit_logs` sim. */
export async function auditMeeting(
  mode: MeetingMode,
  dbs: MeetingDbs,
  guard: { role: RoleDefinition; actorUserId?: string },
  action: string,
  entityId: string,
  detail: Record<string, unknown>,
  simWorldTime: string
): Promise<void> {
  if (mode === "live") {
    await recordLiveAction(dbs.ops, {
      actorRole: guard.role.id,
      actorUserId: guard.actorUserId ?? null,
      action,
      entityType: "meeting",
      entityId,
      detail,
    });
    return;
  }
  await dbs.sim.insert(auditLogs).values({
    worldTime: simWorldTime,
    actorRole: guard.role.id,
    action,
    entityType: "meeting",
    entityId,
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
