import { NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { getPilotReadinessSnapshot } from "@/lib/engines/pilotReadiness";

export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const snapshot = await getPilotReadinessSnapshot(db);
  return NextResponse.json(
    { ok: true, ...snapshot },
    { headers: { "cache-control": "no-store" } }
  );
}
