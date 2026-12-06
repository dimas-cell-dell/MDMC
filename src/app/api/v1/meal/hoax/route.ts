import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import { createHoaxReport } from "@/lib/engines/meal";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const role = resolveRequestRole(request);
  if (!role) {
    return NextResponse.json(
      { ok: false, code: "ROLE_REQUIRED", error: "Peran aktif wajib dipilih." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const { db } = await getReadyDb();
  const result = await createHoaxReport(db, {
    rumorTitle: String(body.rumorTitle ?? ""),
    channel: String(body.channel ?? "Grup pesan warga (SIMULASI)"),
    rumorExcerpt: String(body.rumorExcerpt ?? ""),
    verificationRef: String(
      body.verificationRef ?? "Cek silang Poskor & status resmi PVMBG/BMKG"
    ),
    clarificationDraft:
      typeof body.clarificationDraft === "string"
        ? body.clarificationDraft
        : undefined,
    actorRole: role.id,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: result.httpStatus }
    );
  }

  return NextResponse.json(
    { ok: true, hoax: result.hoax },
    { status: result.httpStatus }
  );
}
