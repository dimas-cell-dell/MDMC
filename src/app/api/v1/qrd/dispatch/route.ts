import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { requirePermission } from "@/lib/auth/guard";
import type { HazardType } from "@/lib/engines/impact";
import {
  approveQrdDispatch,
  type QrdCommsStatus,
  type QrdScenarioKey,
} from "@/lib/engines/qrd";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = requirePermission(request, "qrd:dispatch");
  if (!guard.ok) {
    return guard.response;
  }

  let body: {
    scenarioKey?: QrdScenarioKey;
    hazardType?: HazardType;
    targetLabel?: string;
    targetLat?: number;
    targetLng?: number;
    unitIds?: string[];
    commsStatus?: QrdCommsStatus;
    magnitude?: number;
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
  const result = await approveQrdDispatch(db, {
    scenarioKey: body.scenarioKey,
    hazardType: body.hazardType,
    targetLabel: body.targetLabel,
    targetLat: body.targetLat,
    targetLng: body.targetLng,
    unitIds: Array.isArray(body.unitIds) ? body.unitIds.map(String) : undefined,
    commsStatus: body.commsStatus,
    magnitude: body.magnitude,
    actorRole: guard.role.id,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: result.httpStatus }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      dispatch: result.dispatch,
      issuedSuratTugas: result.issuedSuratTugas,
      radioScript: result.radioScript,
    },
    { status: result.httpStatus }
  );
}
