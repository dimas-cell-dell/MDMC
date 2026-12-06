import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { requirePermission } from "@/lib/auth/guard";
import {
  updateVolunteerStatus,
  type VolunteerStatus,
} from "@/lib/engines/posko";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const guard = requirePermission(request, "posko:manage");
  if (!guard.ok) {
    return guard.response;
  }

  const { id } = await context.params;
  let body: {
    issueSuratTugas?: boolean;
    healthChecked?: boolean;
    oriented?: boolean;
    targetStatus?: VolunteerStatus;
    poskoId?: string | null;
    poskoName?: string | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const { db } = await getReadyDb();
  const result = await updateVolunteerStatus(db, {
    personnelId: id,
    issueSuratTugas:
      typeof body.issueSuratTugas === "boolean"
        ? body.issueSuratTugas
        : undefined,
    healthChecked:
      typeof body.healthChecked === "boolean" ? body.healthChecked : undefined,
    oriented: typeof body.oriented === "boolean" ? body.oriented : undefined,
    targetStatus: body.targetStatus,
    poskoId: body.poskoId,
    poskoName: body.poskoName,
    actorRole: guard.role.id,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: result.code,
        error: result.error,
        missingRequirements: result.missingRequirements,
      },
      { status: result.httpStatus }
    );
  }

  return NextResponse.json(
    { ok: true, volunteer: result.volunteer },
    { status: result.httpStatus }
  );
}
