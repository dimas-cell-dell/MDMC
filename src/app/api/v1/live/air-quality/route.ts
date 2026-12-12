import { NextRequest, NextResponse } from "next/server";
import {
  getAirQualityReport,
  type AirQualityRange,
} from "@/lib/live/airQuality";

export const dynamic = "force-dynamic";

function parseRange(raw: string | null): AirQualityRange {
  const upper = (raw ?? "").trim().toUpperCase();
  if (upper === "7D" || upper === "7H") return "7D";
  if (upper === "30D" || upper === "30H") return "30D";
  return "24H";
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const latParam = request.nextUrl.searchParams.get("lat");
  const lngParam = request.nextUrl.searchParams.get("lng");
  const locationLabel = request.nextUrl.searchParams.get("label") ?? undefined;
  const range = parseRange(request.nextUrl.searchParams.get("range"));
  const forceRefresh = request.nextUrl.searchParams.get("force") === "1";

  const lat = latParam !== null ? Number.parseFloat(latParam) : undefined;
  const lng = lngParam !== null ? Number.parseFloat(lngParam) : undefined;

  const report = await getAirQualityReport({
    lat: lat !== undefined && Number.isFinite(lat) ? lat : undefined,
    lng: lng !== undefined && Number.isFinite(lng) ? lng : undefined,
    locationLabel,
    range,
    forceRefresh,
  });

  return NextResponse.json(report, {
    status: 200,
    headers: {
      "cache-control": "no-store",
    },
  });
}
