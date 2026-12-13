import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { answerWithOptionalAdapter } from "@/lib/briefing/ask";
import { loadBriefingInput, normalizeBriefingMode } from "@/lib/briefing/load";
import { createRateLimiter } from "@/lib/security/rateLimit";
import { enforceRateLimit } from "@/lib/security/rateLimitGuard";

export const dynamic = "force-dynamic";

/** N24-2: pembatas per IP (jawaban dihitung dari basis data; mencegah penyalahgunaan beban). */
const IP_LIMITER = createRateLimiter({ limit: 120, windowMs: 60_000 });

const BodySchema = z.object({
  question: z.string().trim().min(1).max(300),
  mode: z.string().optional(),
});

/**
 * N23-1 - Tanya Data (baca saja). Pertanyaan dijawab oleh parser maksud berbasis aturan dari masukan briefing yang sama;
 * jawaban selalu bersumber, atau `Belum dapat dijawab dari data yang ada` + saran. Adaptor LLM hanya bila
 * `MDIS_ASK_LLM=on` dan sebuah adaptor terdaftar (tidak ada adaptor bawaan; lihat DEVIATIONS N23-1).
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const limited = enforceRateLimit(IP_LIMITER, request);
  if (limited) return limited;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Pertanyaan wajib berupa teks 1–300 karakter." },
      { status: 422, headers: { "cache-control": "no-store" } }
    );
  }
  const mode = normalizeBriefingMode(parsed.data.mode);
  const [{ db: sim }, { db: ops }] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
  const input = await loadBriefingInput(mode, { sim, ops });
  const result = await answerWithOptionalAdapter(parsed.data.question, input, { env: process.env, adapter: null });
  return NextResponse.json({ ok: true, mode, result }, { status: 200, headers: { "cache-control": "no-store" } });
}
