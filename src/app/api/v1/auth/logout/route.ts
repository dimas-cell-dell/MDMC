import { NextRequest, NextResponse } from "next/server";
import { getReadyOpsDb } from "@/db";
import { SESSION_COOKIE } from "@/lib/auth/guard";
import { logoutSession } from "@/lib/auth/loginService";
import { buildClearedSessionCookie, isSecureRequest, isSessionSecretConfigured } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** POST /api/v1/auth/logout — mencabut sesi (bila ada) dan menghapus cookie. Idempoten: selalu 200. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const signedValue = request.cookies.get(SESSION_COOKIE)?.value;
  if (signedValue && isSessionSecretConfigured()) {
    try {
      const { db } = await getReadyOpsDb();
      await logoutSession(db, signedValue, new Date());
    } catch {
      // Cookie tetap dihapus walau penyimpanan sedang bermasalah.
    }
  }
  const response = NextResponse.json({ ok: true }, { status: 200, headers: { "cache-control": "no-store" } });
  response.headers.append("set-cookie", buildClearedSessionCookie({ secure: isSecureRequest(request) }));
  return response;
}
