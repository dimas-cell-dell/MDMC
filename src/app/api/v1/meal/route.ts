import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import {
  getMealAndHoaxSnapshot,
  submitMealFeedback,
  type FeedbackCategory,
} from "@/lib/engines/meal";

export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const snapshot = await getMealAndHoaxSnapshot(db);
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

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const category: FeedbackCategory =
    body.category === "saran" || body.category === "apresiasi"
      ? body.category
      : "keluhan";

  const vulnerableGroups = Array.isArray(body.vulnerableGroups)
    ? body.vulnerableGroups.map(String)
    : [];

  const { db } = await getReadyDb();
  const result = await submitMealFeedback(db, {
    posyanName: String(body.posyanName ?? ""),
    kabupaten: String(body.kabupaten ?? "Sleman"),
    category,
    reporterLabel: String(body.reporterLabel ?? "Warga Pengungsi Fiktif"),
    topic: String(body.topic ?? ""),
    detail: String(body.detail ?? ""),
    vulnerableGroups,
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
    { status: result.httpStatus }
  );
}
