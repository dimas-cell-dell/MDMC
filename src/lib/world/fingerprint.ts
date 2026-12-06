import { createHash } from "node:crypto";
import { asc } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { worldEvents } from "@/db/schema";
import { canonicalJson } from "./bus";
import { getWorldState } from "./clock";

export interface WorldFingerprint {
  fingerprint: string;
  seed: number;
  currentTime: string;
  lastBeat: string;
  eventCount: number;
}

export async function computeFingerprint(db: MdisDb): Promise<WorldFingerprint> {
  const state = await getWorldState(db);
  const rows = await db
    .select({
      seq: worldEvents.seq,
      worldTime: worldEvents.worldTime,
      type: worldEvents.type,
      actorRole: worldEvents.actorRole,
      depth: worldEvents.depth,
      causeKey: worldEvents.causeKey,
      payloadJson: worldEvents.payloadJson,
    })
    .from(worldEvents)
    .orderBy(
      asc(worldEvents.seq),
      asc(worldEvents.worldTime),
      asc(worldEvents.type),
      asc(worldEvents.causeKey)
    );

  // Tanpa ID auto-increment dan tanpa waktu dinding (AGENTS.md §4.6)
  const canonicalPayload = canonicalJson({
    seed: state.seed,
    currentTime: state.currentTime,
    lastBeat: state.lastBeat,
    events: rows.map((row) => ({
      seq: row.seq,
      worldTime: row.worldTime,
      type: row.type,
      actorRole: row.actorRole,
      depth: row.depth,
      causeKey: row.causeKey,
      payload: JSON.parse(row.payloadJson) as unknown,
    })),
  });

  const fingerprint = createHash("sha256")
    .update(canonicalPayload, "utf8")
    .digest("hex");

  return {
    fingerprint,
    seed: state.seed,
    currentTime: state.currentTime,
    lastBeat: state.lastBeat,
    eventCount: rows.length,
  };
}
