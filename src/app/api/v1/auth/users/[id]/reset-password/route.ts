import { NextRequest, NextResponse } from "next/server";
import { getReadyOpsDb } from "@/db";
import { requireLiveSession } from "@/lib/auth/guard";
import { resetUserPassword } from "@/lib/auth/loginService";
import { toAdminUserView } from "@/lib/auth/publicUser";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" } as const;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/v1/auth/users/[id]/reset-password — setel ulang kata sandi (hanya `admin_pusat`). Kata sandi acak baru
 * tampil SEKALI pada respons ini; pemilik akun wajib menggantinya; semua sesi lama akun itu dicabut.
 */
export async function POST(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const guard = await requireLiveSession(request, { roles: ["admin_pusat"] });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const { db } = await getReadyOpsDb();
  const result = await resetUserPassword(db, { userId: id, actorRole: guard.role.id }, new Date());
  if (!result.ok) {
    return NextResponse.json({ ok: false, code: result.code, error: result.error }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.json(
    { ok: true, user: toAdminUserView(result.user), oneTimePassword: result.oneTimePassword },
    { status: 200, headers: NO_STORE }
  );
}
