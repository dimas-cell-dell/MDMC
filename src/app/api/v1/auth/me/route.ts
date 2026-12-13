import { NextRequest, NextResponse } from "next/server";
import { resolveLiveSession } from "@/lib/auth/guard";
import { toPublicUser } from "@/lib/auth/publicUser";
import { isSessionSecretConfigured } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/auth/me — keadaan sesi login Mode Live untuk antarmuka. Selalu 200; `session: null` bila tidak masuk.
 * Tidak pernah memuat hash kata sandi atau token. Peran DEMO (Mode Simulasi) tidak tercermin di sini.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authConfigured = isSessionSecretConfigured();
  const session = authConfigured ? await resolveLiveSession(request) : null;
  return NextResponse.json(
    {
      ok: true,
      authConfigured,
      session: session
        ? {
            user: toPublicUser(session.user),
            mustChangePassword: session.user.mustChangePassword,
            role: {
              id: session.role.id,
              jabatan: session.role.jabatan,
              unit: session.role.unit,
              orgType: session.role.orgType,
              tier: session.role.tier,
              permissions: session.role.permissions,
            },
          }
        : null,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
