import { NextRequest, NextResponse } from "next/server";
import { getReadyLiveDbs } from "@/db";
import { requireLiveSession } from "@/lib/auth/guard";
import { exportSubjectData } from "@/lib/privacy/subjectData";
import { SUBJECT_ERROR_STATUS, SubjectSchema, toSelector } from "../_shared";

export const dynamic = "force-dynamic";

/**
 * N21-3 — ekspor data pribadi satu subjek (hak akses). Hanya `admin_pusat` dengan sesi login nyata; tercatat di
 * rantai audit (`privacy.export`) dengan pengenal pseudonim subjek + hitungan saja.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const live = await requireLiveSession(request, { roles: ["admin_pusat"] });
  if (!live.ok) return live.response;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400 });
  }
  const parsed = SubjectSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, code: "INVALID_SUBJECT", error: "Subjek tidak valid (kind: pengguna|relawan).", issues: parsed.error.issues },
      { status: 422 }
    );
  }

  const dbs = await getReadyLiveDbs();
  const result = await exportSubjectData(
    dbs,
    toSelector(parsed.data),
    { actorRole: live.role.id, actorUserId: live.user.id },
    new Date()
  );
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: SUBJECT_ERROR_STATUS[result.code] }
    );
  }
  return NextResponse.json(
    { ok: true, subjectRef: result.subjectRef, counts: result.counts, data: result.data },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
