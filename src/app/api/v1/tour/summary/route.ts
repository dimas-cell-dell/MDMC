import { NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { getTourSummary } from "@/lib/world/facts";

export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const summary = await getTourSummary(db);
  return NextResponse.json({
    ok: true,
    ...summary,
  });
}
