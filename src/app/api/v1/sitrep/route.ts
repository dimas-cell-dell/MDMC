import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import {
  closeDailyMeetingAndDraftSitrep,
  getSitrepSnapshot,
} from "@/lib/engines/sitrep";

export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const snapshot = await getSitrepSnapshot(db);
  return NextResponse.json(
    { ok: true, ...snapshot },
    { headers: { "cache-control": "no-store" } }
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const role = resolveRequestRole(request);
  if (!role) {
    return NextResponse.json(
      { ok: false, code: "ROLE_REQUIRED", error: "Peran aktif wajib dipilih." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const { db } = await getReadyDb();
  const result = await closeDailyMeetingAndDraftSitrep(db, {
    actorRole: role.id,
    sitrepNumber:
      typeof body.sitrepNumber === "number" ? body.sitrepNumber : undefined,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: result.httpStatus }
    );
  }

  return NextResponse.json(
    { ok: true, sitrep: result.sitrep },
    { status: result.httpStatus }
  );
}
