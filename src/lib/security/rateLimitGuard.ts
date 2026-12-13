import { NextResponse } from "next/server";
import { clientIpOf, type RateLimiter } from "./rateLimit";

/** N24-2 - `null` bila diizinkan; selain itu respons 429 berbahasa Indonesia dengan `retry-after`. */
export function enforceRateLimit(limiter: RateLimiter, request: { headers: Pick<Headers, "get"> }): NextResponse | null {
  const decision = limiter.check(clientIpOf(request));
  if (decision.allowed) return null;
  return NextResponse.json(
    { ok: false, code: "RATE_LIMITED", error: "Terlalu banyak permintaan dari alamat ini. Coba lagi sebentar lagi." },
    { status: 429, headers: { "cache-control": "no-store", "retry-after": String(decision.retryAfterSeconds) } }
  );
}
