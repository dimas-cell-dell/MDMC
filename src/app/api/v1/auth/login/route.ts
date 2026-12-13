import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { clientKeyFromRequest } from "@/lib/auth/guard";
import { attemptLogin } from "@/lib/auth/loginService";
import { toPublicUser } from "@/lib/auth/publicUser";
import { buildSessionCookie, isSecureRequest, isSessionSecretConfigured } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

const LoginBodySchema = z.object({
  username: z.string().min(1).max(200),
  password: z.string().min(1).max(500),
});

const NO_STORE = { "cache-control": "no-store" } as const;

/**
 * POST /api/v1/auth/login — masuk ke Mode Live (N21-2). Sukses ⇒ cookie sesi `HttpOnly; SameSite=Lax` (+`Secure` bila
 * HTTPS). Gagal ⇒ pesan generik (tanpa enumerasi pengguna); terkunci ⇒ 423; dibatasi laju ⇒ 429; keduanya
 * membawa `Retry-After`. Mode Simulasi tidak memakai rute ini (tetap tanpa login).
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!isSessionSecretConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        code: "AUTH_NOT_CONFIGURED",
        error:
          "Login Mode Live belum dikonfigurasi di server ini (MDIS_SESSION_SECRET belum diatur). Mode Simulasi tetap dapat dipakai tanpa login.",
      },
      { status: 503, headers: NO_STORE }
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400, headers: NO_STORE });
  }
  const parsed = LoginBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Nama pengguna dan kata sandi wajib diisi." },
      { status: 400, headers: NO_STORE }
    );
  }

  const { db } = await getReadyOpsDb();
  const now = new Date();
  const result = await attemptLogin(
    db,
    { username: parsed.data.username, password: parsed.data.password, clientKey: clientKeyFromRequest(request) },
    now
  );

  if (!result.ok) {
    if (result.code === "INVALID_CREDENTIALS") {
      return NextResponse.json({ ok: false, code: result.code, error: result.error }, { status: 401, headers: NO_STORE });
    }
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error, retryAfterSeconds: result.retryAfterSeconds },
      {
        status: result.code === "ACCOUNT_LOCKED" ? 423 : 429,
        headers: { ...NO_STORE, "retry-after": String(result.retryAfterSeconds) },
      }
    );
  }

  const maxAgeSeconds = Math.max(1, Math.floor((Date.parse(result.expiresAt) - now.getTime()) / 1000));
  const response = NextResponse.json(
    {
      ok: true,
      user: toPublicUser(result.user),
      mustChangePassword: result.mustChangePassword,
      expiresAt: result.expiresAt,
    },
    { status: 200, headers: NO_STORE }
  );
  response.headers.append(
    "set-cookie",
    buildSessionCookie(result.signedSession, { secure: isSecureRequest(request), maxAgeSeconds })
  );
  return response;
}
