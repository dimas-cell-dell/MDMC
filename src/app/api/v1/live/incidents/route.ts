import { NextRequest, NextResponse } from "next/server";
import { getReadyLiveDbs } from "@/db";
import { aggregateLiveIncidents } from "@/lib/live/aggregator";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const dbs = await getReadyLiveDbs();
  const forceRefresh =
    request.nextUrl.searchParams.get("force") === "1" ||
    request.nextUrl.searchParams.get("refresh") === "1";
  const includeAudit = request.nextUrl.searchParams.get("includeAudit") === "1";
  const sourceFilter = request.nextUrl.searchParams.get("source");
  const regionFilter = request.nextUrl.searchParams.get("region");
  const tierFilter = request.nextUrl.searchParams.get("tier");
  const lifecycleFilter = request.nextUrl.searchParams.get("lifecycle");
  const periodFilter = request.nextUrl.searchParams.get("period");

  const payload = await aggregateLiveIncidents(dbs, {
    forceRefresh,
    includeAudit,
    sourceFilter,
    regionFilter,
    tierFilter,
    lifecycleFilter,
    periodFilter,
  });

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "cache-control": "no-store",
    },
  });
}
