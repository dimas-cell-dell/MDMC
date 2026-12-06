import { NextRequest, NextResponse } from "next/server";
import { getLiveRadarData } from "@/lib/live/radar";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const forceRefresh = request.nextUrl.searchParams.get("refresh") === "1";
  const payload = await getLiveRadarData({ forceRefresh });
  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "cache-control": "no-store",
    },
  });
}
