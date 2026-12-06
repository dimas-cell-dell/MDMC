import { NextRequest, NextResponse } from "next/server";
import { getLiveWeatherForecast } from "@/lib/live/weather";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const latRaw = request.nextUrl.searchParams.get("lat");
  const lngRaw = request.nextUrl.searchParams.get("lng");
  const forceRefresh = request.nextUrl.searchParams.get("refresh") === "1";

  const lat = latRaw !== null ? Number(latRaw) : undefined;
  const lng = lngRaw !== null ? Number(lngRaw) : undefined;

  const payload = await getLiveWeatherForecast({
    lat: lat !== undefined && Number.isFinite(lat) ? lat : undefined,
    lng: lng !== undefined && Number.isFinite(lng) ? lng : undefined,
    forceRefresh,
  });

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "cache-control": "no-store",
    },
  });
}
