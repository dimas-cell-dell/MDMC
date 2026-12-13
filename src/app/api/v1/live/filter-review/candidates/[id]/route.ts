import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getReadyOpsDb } from "@/db";
import { requireLiveSession } from "@/lib/auth/guard";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import { DICTIONARY_RATIFICATION_NOTICE } from "@/lib/live/newsFeedbackReasons";
import { decideDictionaryCandidate } from "@/lib/live/newsFeedbackStore";

export const dynamic = "force-dynamic";

const DecisionBodySchema = z.object({
  /** `USULAN` = membuka kembali kandidat yang ditolak ke antrean (tetap tidak berlaku sebelum disahkan manusia). */
  decision: z.enum(["DISAHKAN", "DITOLAK", "USULAN"]),
});

/**
 * Pengesahan/penolakan/pembukaan kembali satu kandidat frasa kamus oleh MANUSIA berwenang (izin `rule:ratify`:
 * `admin_pusat` dan `pimpinan_pwm`). Kandidat lahir USULAN dan tidak berlaku sebelum klik pengesahan ini
 * (AGENTS.md §4.3). Setiap keputusan dicatat ke audit log.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  // N21-2: pengesahan kamus Live = aksi manusia berwenang DENGAN sesi login nyata (izin `rule:ratify`).
  const guard = await requireLiveSession(request, { permission: "rule:ratify" });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const candidateId = decodeURIComponent(id ?? "").trim();
  if (!candidateId || candidateId.length > 200) {
    return NextResponse.json({ ok: false, error: "ID kandidat tidak valid." }, { status: 422 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON keputusan tidak valid." }, { status: 400 });
  }
  const parsed = DecisionBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Keputusan tidak valid. Pilihan: DISAHKAN, DITOLAK, atau USULAN (buka kembali).",
        issues: parsed.error.issues,
      },
      { status: 422 }
    );
  }

  const { db } = await getReadyOpsDb();
  const result = await decideDictionaryCandidate(db, {
    id: candidateId,
    decision: parsed.data.decision,
    role: guard.role,
  });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: result.status }
    );
  }
  clearLiveAggregatorCache();

  return NextResponse.json(
    {
      ok: true,
      candidate: result.candidate,
      removed: result.removed,
      officialStatusMutated: false,
      notice: DICTIONARY_RATIFICATION_NOTICE,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
