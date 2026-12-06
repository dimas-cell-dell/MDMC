import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getReadyDb } from "@/db";
import { worldEvents } from "@/db/schema";
import { getWorldState } from "@/lib/world/clock";
import { WORLD_TIMELINE } from "@/lib/world/timeline";

export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const state = await getWorldState(db);
  const countRows = await db
    .select({ total: sql<number>`count(*)` })
    .from(worldEvents);

  return NextResponse.json({
    ok: true,
    seed: state.seed,
    currentTime: state.currentTime,
    lastBeat: state.lastBeat,
    mode: state.mode,
    eventCount: Number(countRows[0]?.total ?? 0),
    timelineCount: WORLD_TIMELINE.length,
  });
}
