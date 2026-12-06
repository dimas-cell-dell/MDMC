import { NextRequest, NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { getPoskoSnapshot } from "@/lib/engines/posko";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const at = request.nextUrl.searchParams.get("at")?.trim() || undefined;
  const snapshot = await getPoskoSnapshot(db, { at });

  return NextResponse.json({
    ok: true,
    ...snapshot,
  });
}
