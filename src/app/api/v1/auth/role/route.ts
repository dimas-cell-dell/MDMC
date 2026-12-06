import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ROLE_COOKIE, resolveRequestRole } from "@/lib/auth/guard";
import {
  ALL_ROLES,
  DEFAULT_ROLE_ID,
  ROLE_MAP,
  isValidRoleId,
} from "@/lib/auth/roles";

const SetRoleSchema = z.object({
  roleId: z.string(),
});

export async function GET(request: NextRequest): Promise<NextResponse> {
  const active = resolveRequestRole(request) ?? ROLE_MAP[DEFAULT_ROLE_ID];
  return NextResponse.json({
    ok: true,
    activeRole: active,
    roles: ALL_ROLES,
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = SetRoleSchema.safeParse(rawBody);
  if (!parsed.success || !isValidRoleId(parsed.data.roleId)) {
    return NextResponse.json(
      { ok: false, error: "roleId tidak dikenali dalam daftar 16 peran MDIS." },
      { status: 400 }
    );
  }

  const role = ROLE_MAP[parsed.data.roleId];
  const response = NextResponse.json({
    ok: true,
    activeRole: role,
  });

  response.cookies.set(ROLE_COOKIE, role.id, {
    httpOnly: false,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  return response;
}
