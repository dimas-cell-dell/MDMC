import { NextRequest, NextResponse } from "next/server";
import { getReadyOpsDb } from "@/db";
import { aggregateUsability, countSessions, insertSession, MAX_USABILITY_SESSIONS } from "@/lib/usability/store";
import { parseSubmission } from "@/lib/usability/sus";
import { createRateLimiter } from "@/lib/security/rateLimit";
import { enforceRateLimit } from "@/lib/security/rateLimitGuard";

export const dynamic = "force-dynamic";
const NO_STORE = { "cache-control": "no-store" } as const;
/** N24-2: pembatas per IP (longgar; satu kelas peserta dapat berbagi satu IP). */
const IP_LIMITER = createRateLimiter({ limit: 60, windowMs: 60_000 });

/** N22-4 - ringkasan agregat uji pengguna (publik; hanya angka, tanpa identitas). Kosong => `null`, bukan 0. */
export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyOpsDb();
  return NextResponse.json({ ok: true, ...(await aggregateUsability(db)) }, { status: 200, headers: NO_STORE });
}

/**
 * Mengirim satu sesi uji ANONIM (butuh persetujuan). Tidak memerlukan login karena tidak ada data pribadi: hanya
 * kelompok kasar, 10 jawaban SUS, dan waktu/keberhasilan tugas. Kolom lain (nama, kontak) dibuang sebelum disimpan.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const limited = enforceRateLimit(IP_LIMITER, request);
  if (limited) return limited;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400, headers: NO_STORE });
  }
  const parsed = parseSubmission(raw);
  if (!parsed.ok) return NextResponse.json({ ok: false, code: "INVALID_BODY", error: parsed.error }, { status: 422, headers: NO_STORE });
  const { db } = await getReadyOpsDb();
  if ((await countSessions(db)) >= MAX_USABILITY_SESSIONS) {
    return NextResponse.json({ ok: false, code: "CAPACITY", error: "Kapasitas penyimpanan sesi uji penuh." }, { status: 429, headers: NO_STORE });
  }
  const { susScore } = await insertSession(db, parsed.value);
  return NextResponse.json({ ok: true, susScore }, { status: 201, headers: NO_STORE });
}