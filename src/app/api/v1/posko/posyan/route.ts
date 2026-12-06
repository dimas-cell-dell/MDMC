import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { requirePermission } from "@/lib/auth/guard";
import { openPosyan } from "@/lib/engines/posko";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const guard = requirePermission(request, "posko:manage");
  if (!guard.ok) {
    return guard.response;
  }

  let body: {
    name?: string;
    assetId?: string;
    preferredKabupaten?: string;
    customLocation?: {
      label: string;
      kabupaten: string;
      kapanewon: string;
      kalurahan: string;
      lat: number;
      lng: number;
    };
    servedKalurahan?: string[];
    childrenCount?: number;
    psychosocialTeamSize?: number;
    displacedCount?: number;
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
  const result = await openPosyan(db, {
    name: body.name,
    assetId: body.assetId,
    preferredKabupaten: body.preferredKabupaten,
    customLocation: body.customLocation,
    servedKalurahan: Array.isArray(body.servedKalurahan)
      ? body.servedKalurahan.map(String)
      : [],
    childrenCount:
      typeof body.childrenCount === "number" ? body.childrenCount : undefined,
    psychosocialTeamSize:
      typeof body.psychosocialTeamSize === "number"
        ? body.psychosocialTeamSize
        : undefined,
    displacedCount:
      typeof body.displacedCount === "number" ? body.displacedCount : undefined,
    actorRole: guard.role.id,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: result.code,
        error: result.error,
        recommendedSafeAssetId: result.recommendedSafeAssetId,
        recommendedSafeAssetName: result.recommendedSafeAssetName,
      },
      { status: result.httpStatus }
    );
  }

  return NextResponse.json(
    { ok: true, post: result.post },
    { status: result.httpStatus }
  );
}
