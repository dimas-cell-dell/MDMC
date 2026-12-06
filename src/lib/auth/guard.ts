import { NextRequest, NextResponse } from "next/server";
import {
  INSTRUCTION_FORBIDDEN_MESSAGE,
  ROLE_MAP,
  isValidRoleId,
  type Permission,
  type RoleDefinition,
  type RoleId,
} from "./roles";

export const ROLE_HEADER = "x-mdis-role";
export const ROLE_COOKIE = "mdis_role";

export type GuardResult =
  | { ok: true; role: RoleDefinition }
  | { ok: false; response: NextResponse };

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
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: "FORBIDDEN",
          roleId: role.id,
          jabatan: role.jabatan,
          allowedRoles,
          error: `Peran '${role.jabatan}' (${role.unit}) tidak memiliki kewenangan untuk aksi ini.`,
        },
        { status: 403 }
      ),
    };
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

  if (permission === "instruksi:issue" && role.orgType === "mdmc") {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: "INSTITUTION_CANNOT_INSTRUCT",
          roleId: role.id,
          jabatan: role.jabatan,
          error: INSTRUCTION_FORBIDDEN_MESSAGE,
        },
        { status: 422 }
      ),
    };
  }

  if (!role.permissions.includes(permission)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: "FORBIDDEN",
          roleId: role.id,
          jabatan: role.jabatan,
          requiredPermission: permission,
          error: `Peran '${role.jabatan}' (${role.unit}) tidak memiliki izin '${permission}'.`,
        },
        { status: 403 }
      ),
    };
  }

  return { ok: true, role };
}
