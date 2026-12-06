import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import {
  updateMealFeedbackStatus,
  type FeedbackStatus,
} from "@/lib/engines/meal";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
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

  const status: FeedbackStatus =
    body.status === "diproses" || body.status === "selesai"
      ? body.status
      : "diproses";

  const { id } = await context.params;
  const { db } = await getReadyDb();
  const result = await updateMealFeedbackStatus(db, {
    feedbackId: id,
    status,
    responseNote: String(body.responseNote ?? ""),
    needsAdjustment:
      typeof body.needsAdjustment === "string"
        ? body.needsAdjustment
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
    { ok: true, feedback: result.feedback },
    { status: 200 }
  );
}
