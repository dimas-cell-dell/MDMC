import { NextRequest, NextResponse } from "next/server";
import { getReadyOpsDb } from "@/db";
import { AUTH_CONFIG } from "./config";
import {
  INSTRUCTION_FORBIDDEN_MESSAGE,
  ROLE_MAP,
  isValidRoleId,
  type Permission,
  type RoleDefinition,
  type RoleId,
} from "./roles";
import { isSessionSecretConfigured, loadSession, type SessionUser } from "./session";

export const ROLE_HEADER = "x-mdis-role";
export const ROLE_COOKIE = "mdis_role";
/** Cookie sesi login nyata (N21-2). TIDAK sama dengan `mdis_role` (peran demo Mode Simulasi). */
export const SESSION_COOKIE = AUTH_CONFIG.sessionCookieName;

export type GuardResult =
  /** `actorUserId` hanya ada pada jalur Live (sesi login nyata) — id akun pseudonim untuk log audit. */
  | { ok: true; role: RoleDefinition; actorUserId?: string }
  | { ok: false; response: NextResponse };

/**
 * Peran DEMO (header `x-mdis-role` / cookie `mdis_role`): hanya untuk Mode Simulasi dan modul tata kelola demo.
 * TIDAK PERNAH dipakai untuk aksi tulis pada data Mode Live — gunakan {@link requireLiveSession}.
 */
export function resolveRequestRole(request: NextRequest): RoleDefinition | null {
  const headerRole = request.headers.get(ROLE_HEADER)?.trim();
  if (isValidRoleId(headerRole)) {
    return ROLE_MAP[headerRole];
  }

  const cookieRole = request.cookies.get(ROLE_COOKIE)?.value?.trim();
  if (isValidRoleId(cookieRole)) {
    return ROLE_MAP[cookieRole];
  }

  return null;
}

/** `null` bila peran memenuhi izin; selain itu respons 403/422 siap kirim. */
function evaluatePermission(role: RoleDefinition, permission: Permission): NextResponse | null {
  if (permission === "instruksi:issue" && role.orgType === "mdmc") {
    return NextResponse.json(
      {
        ok: false,
        code: "INSTITUTION_CANNOT_INSTRUCT",
        roleId: role.id,
        jabatan: role.jabatan,
        error: INSTRUCTION_FORBIDDEN_MESSAGE,
      },
      { status: 422 }
    );
  }

  if (!role.permissions.includes(permission)) {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN",
        roleId: role.id,
        jabatan: role.jabatan,
        requiredPermission: permission,
        error: `Peran '${role.jabatan}' (${role.unit}) tidak memiliki izin '${permission}'.`,
      },
      { status: 403 }
    );
  }
  return null;
}

function forbiddenRoleResponse(role: RoleDefinition, allowedRoles: readonly RoleId[]): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      code: "FORBIDDEN",
      roleId: role.id,
      jabatan: role.jabatan,
      allowedRoles,
      error: `Peran '${role.jabatan}' (${role.unit}) tidak memiliki kewenangan untuk aksi ini.`,
    },
    { status: 403 }
  );
}

export function requireRole(
  request: NextRequest,
  allowedRoles: readonly RoleId[]
): GuardResult {
  const role = resolveRequestRole(request);
  if (!role) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: "ROLE_REQUIRED",
          error:
            "Peran aktif (x-mdis-role atau cookie mdis_role) wajib disertakan dan valid.",
        },
        { status: 403 }
      ),
    };
  }

  if (!allowedRoles.includes(role.id)) {
    return { ok: false, response: forbiddenRoleResponse(role, allowedRoles) };
  }

  return { ok: true, role };
}

export function requirePermission(
  request: NextRequest,
  permission: Permission
): GuardResult {
  const role = resolveRequestRole(request);
  if (!role) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: "ROLE_REQUIRED",
          error:
            "Peran aktif (x-mdis-role atau cookie mdis_role) wajib disertakan dan valid.",
        },
        { status: 403 }
      ),
    };
  }

  const denied = evaluatePermission(role, permission);
  if (denied) return { ok: false, response: denied };

  return { ok: true, role };
}

/* -------------------------------------------------------------------------------------------------
 * Sesi login nyata untuk Mode Live (N21-2)
 * ----------------------------------------------------------------------------------------------- */

export interface LiveSession {
  user: SessionUser;
  role: RoleDefinition;
  sessionId: string;
  /** Nilai cookie sesi mentah (untuk mempertahankan sesi ini saat sesi lain dicabut). */
  signedValue: string;
}

/**
 * Sesi yang sah dari cookie `mdis_session`, atau `null`. Header/cookie peran demo diabaikan sepenuhnya di sini.
 * Tanpa `MDIS_SESSION_SECRET` di produksi ⇒ `null` (tidak ada sesi yang dapat sah).
 */
export async function resolveLiveSession(request: NextRequest, now: Date = new Date()): Promise<LiveSession | null> {
  if (!isSessionSecretConfigured()) return null;
  const signedValue = request.cookies.get(SESSION_COOKIE)?.value;
  if (!signedValue) return null;
  const { db } = await getReadyOpsDb();
  const loaded = await loadSession(db, signedValue, now);
  if (!loaded) return null;
  const role = ROLE_MAP[loaded.user.roleId];
  if (!role) return null;
  return { user: loaded.user, role, sessionId: loaded.sessionId, signedValue };
}

export type LiveGuardResult =
  | { ok: true; role: RoleDefinition; user: SessionUser; session: LiveSession }
  | { ok: false; response: NextResponse };

export const SESSION_REQUIRED_MESSAGE =
  "Masuk (login) diperlukan untuk aksi pada Mode Live. Peran demo tidak memberi akses tulis ke data Live.";

export interface LiveGuardOptions {
  /** Izin yang harus dimiliki peran sesi (mengikuti aturan 403/422 `requirePermission`). */
  permission?: Permission;
  /** Daftar peran yang diizinkan. */
  roles?: readonly RoleId[];
  /** Izinkan sesi yang masih wajib ganti kata sandi (hanya untuk rute ganti kata sandi/keluar). */
  allowPasswordChangePending?: boolean;
}

/**
 * Guard aksi tulis Mode Live: 401 tanpa sesi sah, 403 bila wajib ganti kata sandi / peran tak berwenang, 422 untuk
 * larangan instruksi unit MDMC (pesan persis dari `INSTRUCTION_FORBIDDEN_MESSAGE`). Peran DEMO tidak memberi akses.
 */
export async function requireLiveSession(
  request: NextRequest,
  options: LiveGuardOptions = {}
): Promise<LiveGuardResult> {
  const session = await resolveLiveSession(request);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, code: "SESSION_REQUIRED", error: SESSION_REQUIRED_MESSAGE },
        { status: 401, headers: { "cache-control": "no-store" } }
      ),
    };
  }

  if (session.user.mustChangePassword && !options.allowPasswordChangePending) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: "PASSWORD_CHANGE_REQUIRED",
          error: "Kata sandi sekali pakai wajib diganti sebelum melakukan aksi lain.",
        },
        { status: 403, headers: { "cache-control": "no-store" } }
      ),
    };
  }

  if (options.roles && !options.roles.includes(session.role.id)) {
    return { ok: false, response: forbiddenRoleResponse(session.role, options.roles) };
  }

  if (options.permission) {
    const denied = evaluatePermission(session.role, options.permission);
    if (denied) return { ok: false, response: denied };
  }

  return { ok: true, role: session.role, user: session.user, session };
}

/**
 * Guard untuk rute BERSAMA Simulasi + Live: aksi bermode Live (`isLive`) wajib sesi login nyata
 * ({@link requireLiveSession}); aksi Simulasi tetap memakai peran demo (header/cookie), seperti sebelum N21-2.
 * `permission` (opsional) diperiksa terhadap peran yang terpakai pada kedua jalur.
 */
export async function requireRoleForMode(
  request: NextRequest,
  options: { isLive: boolean; permission?: Permission }
): Promise<GuardResult> {
  if (options.isLive) {
    const live = await requireLiveSession(request, options.permission ? { permission: options.permission } : {});
    return live.ok ? { ok: true, role: live.role, actorUserId: live.user.id } : live;
  }
  return options.permission ? requirePermission(request, options.permission) : requireAnyDemoRole(request);
}

/** Peran demo apa pun yang valid (tanpa izin tertentu); 403 `ROLE_REQUIRED` bila tidak ada. */
function requireAnyDemoRole(request: NextRequest): GuardResult {
  const role = resolveRequestRole(request);
  if (!role) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, code: "ROLE_REQUIRED", error: "Peran aktif wajib dipilih." },
        { status: 403 }
      ),
    };
  }
  return { ok: true, role };
}

/**
 * Peran dari sesi login yang BOLEH bertindak sekarang (`null` bila tidak masuk atau masih wajib mengganti kata sandi
 * sekali pakai). Dipakai rute BACA Mode Live untuk bendera antarmuka (mis. `canRatify`, `canResume`) — bukan untuk
 * mengizinkan aksi tulis; aksi tulis memakai {@link requireLiveSession}.
 */
export async function resolveLiveActionRole(request: NextRequest): Promise<RoleDefinition | null> {
  const session = await resolveLiveSession(request);
  if (!session || session.user.mustChangePassword) return null;
  return session.role;
}

/** Penanda klien untuk pembatasan laju: IP pertama dari `x-forwarded-for`/`x-real-ip`, selain itu "lokal". */
export function clientKeyFromRequest(request: Pick<NextRequest, "headers">): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded.slice(0, 64);
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  return "lokal";
}
