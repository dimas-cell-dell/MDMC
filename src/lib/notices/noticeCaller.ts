import type { NextRequest } from "next/server";
import { resolveLiveSession, type GuardResult } from "@/lib/auth/guard";
import { ROLE_DEFAULT_ORG_UNIT } from "@/lib/auth/orgBinding";
import type { RoleDefinition } from "@/lib/auth/roles";
import type { NoticeScope } from "@/lib/notices/noticeStore";

export interface NoticeCaller {
  scope: NoticeScope;
  unitId: string;
  role: RoleDefinition;
  /** Pseudonim akun pada Mode Live; kosong pada peran demo Simulasi. */
  userId?: string;
}

export function parseNoticeScope(raw: string | null | undefined): NoticeScope {
  return raw === "live" ? "live" : "simulasi";
}

/**
 * Unit akun pemanggil, dihitung dari hasil pagar rute (`requireRoleForMode`). Live: sesi login nyata (unit = unit akun).
 * Simulasi: peran demo (unit = unit bawaan peran). Peran demo tidak pernah memberi akses ke notifikasi Live.
 */
export async function noticeCallerFromGuard(
  request: NextRequest,
  scope: NoticeScope,
  guard: Extract<GuardResult, { ok: true }>
): Promise<NoticeCaller | null> {
  if (scope === "live") {
    const session = await resolveLiveSession(request);
    if (!session) return null;
    return { scope, unitId: session.user.orgUnitId, role: session.role, userId: session.user.id };
  }
  return { scope, unitId: ROLE_DEFAULT_ORG_UNIT[guard.role.id], role: guard.role };
}