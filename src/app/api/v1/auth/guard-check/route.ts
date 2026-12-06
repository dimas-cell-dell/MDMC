import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/guard";
import type { Permission } from "@/lib/auth/roles";

const VALID_PERMISSIONS: readonly [Permission, ...Permission[]] = [
  "rule:ratify",
  "instruksi:issue",
  "koordinasi:send",
  "kelas:approve_b",
  "kelas:approve_c",
  "qrd:dispatch",
  "sitrep:approve",
  "asesmen:submit",
  "field:report",
  "lazismu:manage",
  "meal:manage",
  "world:control",
];

const BodySchema = z.object({
  permission: z.enum(VALID_PERMISSIONS),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID_JSON", error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = BodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_PERMISSION",
        error: "Parameter permission tidak valid.",
      },
      { status: 400 }
    );
  }

  const check = requirePermission(request, parsed.data.permission);
  if (!check.ok) {
    return check.response;
  }

  return NextResponse.json({
    ok: true,
    permission: parsed.data.permission,
    role: check.role,
  });
}
