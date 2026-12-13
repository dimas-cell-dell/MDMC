import { NextRequest, NextResponse } from "next/server";
import { getReadyLiveDbs } from "@/db";
import { requireLiveSession } from "@/lib/auth/guard";
import { eraseSubjectData } from "@/lib/privacy/subjectData";
import { SUBJECT_ERROR_STATUS, SubjectSchema, toSelector } from "../_shared";

export const dynamic = "force-dynamic";

/**
 * N21-3 — hapus (anonimkan) data pribadi satu subjek (hak penghapusan). Hanya `admin_pusat` dengan sesi login nyata.
 * `dryRun: true` hanya menghitung; hapus nyata WAJIB `confirm: true` dan tercatat sebagai `privacy.erase`.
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
  const flags = raw as { confirm?: unknown; dryRun?: unknown };
  const dryRun = flags.dryRun === true;
  if (!dryRun && flags.confirm !== true) {
    return NextResponse.json(
      {
        ok: false,
        code: "CONFIRM_REQUIRED",
        error: "Penghapusan nyata memerlukan confirm: true. Gunakan dryRun: true untuk melihat cakupannya terlebih dahulu.",
      },
      { status: 422 }
    );
  }

  const dbs = await getReadyLiveDbs();
  const result = await eraseSubjectData(
    dbs,
    toSelector(parsed.data),
    { actorRole: live.role.id, actorUserId: live.user.id },
    new Date(),
    { dryRun }
  );
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: SUBJECT_ERROR_STATUS[result.code] }
    );
  }
  return NextResponse.json(
    { ok: true, dryRun: result.dryRun, subjectRef: result.subjectRef, counts: result.counts },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
