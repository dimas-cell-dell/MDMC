import { desc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import {
  auditLogs,
  worldEvents,
  worldState,
  type WorldEventRow,
} from "@/db/schema";
import { WORLD_START_ISO } from "@/lib/time";
import {
  WORLD_REACTIONS,
  type EmittedEventContext,
  type ReactionDefinition,
} from "./reactions";

export const MAX_REACTION_DEPTH = 6;

export type { ReactionDefinition } from "./reactions";

export interface EmitEventOptions {
  causeKey?: string;
  worldTimeOverride?: string;
  reactionsOverride?: readonly ReactionDefinition[];
}

export function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const sortedKeys = Object.keys(obj).sort();
    const result: Record<string, unknown> = {};
    for (const key of sortedKeys) {
      const val = obj[key];
      if (val !== undefined) {
        result[key] = canonicalizeValue(val);
      }
    }
    return result;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalizeValue(value));
}

async function getCurrentWorldTime(db: MdisDb): Promise<string> {
  const rows = await db
    .select({ currentTime: worldState.currentTime })
    .from(worldState)
    .where(eq(worldState.id, 1))
    .limit(1);
  return rows[0]?.currentTime ?? WORLD_START_ISO;
}

async function getNextSeq(db: MdisDb): Promise<number> {
  const rows = await db
    .select({ seq: worldEvents.seq })
    .from(worldEvents)
    .orderBy(desc(worldEvents.seq))
    .limit(1);
  return (rows[0]?.seq ?? 0) + 1;
}

async function causeKeyExists(db: MdisDb, causeKey: string): Promise<boolean> {
  const rows = await db
    .select({ id: worldEvents.id })
    .from(worldEvents)
    .where(eq(worldEvents.causeKey, causeKey))
    .limit(1);
  return rows.length > 0;
}

interface QueueItem {
  type: string;
  payload: Record<string, unknown>;
  actorRole: string;
  causeId: number | null;
  causeKey: string | null;
  depth: number;
}

export async function emitEvent(
  db: MdisDb,
  type: string,
  payload: Record<string, unknown>,
  actor: string,
  causeId?: number,
  options: EmitEventOptions = {}
): Promise<WorldEventRow[]> {
  const worldTime = options.worldTimeOverride ?? (await getCurrentWorldTime(db));
  const reactions = options.reactionsOverride ?? WORLD_REACTIONS;
  const emittedRows: WorldEventRow[] = [];

  const queue: QueueItem[] = [
    {
      type,
      payload,
      actorRole: actor,
      causeId: causeId ?? null,
      causeKey: options.causeKey ?? null,
      depth: 0,
    },
  ];

  let nextSeq = await getNextSeq(db);

  while (queue.length > 0) {
    const current = queue.shift() as QueueItem;

    if (current.depth > MAX_REACTION_DEPTH) {
      continue;
    }

    if (current.causeKey && (await causeKeyExists(db, current.causeKey))) {
      continue;
    }

    const payloadJson = canonicalJson(current.payload);
    const seq = nextSeq;
    nextSeq += 1;

    const insertedList = await db
      .insert(worldEvents)
      .values({
        seq,
        type: current.type,
        actorRole: current.actorRole,
        payloadJson,
        causeId: current.causeId,
        causeKey: current.causeKey,
        depth: current.depth,
        worldTime,
      })
      .returning();

    const inserted = insertedList[0];
    if (!inserted) {
      continue;
    }

    await db.insert(auditLogs).values({
      worldTime,
      actorRole: current.actorRole,
      action: current.type,
      entityType: "world_event",
      entityId: `seq:${seq}`,
      detailJson: payloadJson,
      mode: "simulasi",
    });

    emittedRows.push(inserted);

    // Batas kedalaman maksimal 6: event pada depth 6 tidak boleh menelurkan depth 7
    if (current.depth >= MAX_REACTION_DEPTH) {
      continue;
    }

    const eventCtx: EmittedEventContext = {
      id: inserted.id,
      seq: inserted.seq,
      type: inserted.type,
      actorRole: inserted.actorRole,
      payload: current.payload,
      causeId: inserted.causeId,
      causeKey: inserted.causeKey,
      depth: inserted.depth,
      worldTime: inserted.worldTime,
    };

    const matchingReactions = reactions.filter(
      (r) => r.triggerType === current.type
    );

    for (const reaction of matchingReactions) {
      const derived = await reaction.handle(eventCtx, db);
      for (const item of derived) {
        queue.push({
          type: item.type,
          payload: item.payload,
          actorRole: item.actorRole,
          causeId: inserted.id,
          causeKey: item.causeKey,
          depth: current.depth + 1,
        });
      }
    }
  }

  return emittedRows;
}
