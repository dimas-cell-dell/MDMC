import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { requireLiveSession } from "@/lib/auth/guard";
import { changeOwnPassword } from "@/lib/auth/loginService";

export const dynamic = "force-dynamic";

const BodySchema = z.object({
  currentPassword: z.string().min(1).max(500),
  newPassword: z.string().min(1).max(500),
});

const NO_STORE = { "cache-control": "no-store" } as const;

/** POST /api/v1/auth/password — ganti kata sandi sendiri (juga untuk kata sandi sekali pakai). Sesi lain dicabut. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = await requireLiveSession(request, { allowPasswordChangePending: true });
  if (!guard.ok) return guard.response;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400, headers: NO_STORE });
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Kata sandi saat ini dan kata sandi baru wajib diisi." },
      { status: 400, headers: NO_STORE }
    );
  }

  const { db } = await getReadyOpsDb();
  const result = await changeOwnPassword(
    db,
    {
      userId: guard.user.id,
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
      keepSessionValue: guard.session.signedValue,
    },
    new Date()
  );

  if (!result.ok) {
    const status = result.code === "INVALID_CREDENTIALS" ? 403 : result.code === "USER_NOT_FOUND" ? 404 : 422;
    return NextResponse.json({ ok: false, code: result.code, error: result.error }, { status, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
}
