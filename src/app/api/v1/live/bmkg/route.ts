import { NextRequest, NextResponse } from "next/server";
import { getBmkgLiveData } from "@/lib/live/bmkg";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const forceRefresh =
    request.nextUrl.searchParams.get("refresh") === "1";
  const data = await getBmkgLiveData({ forceRefresh });
  return NextResponse.json(data, {
    status: 200,
    headers: {
      "cache-control": "no-store",
    },
  });
}
