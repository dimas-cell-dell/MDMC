import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbConnection } from "@/db";
import { worldEvents } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { resetWorld } from "@/lib/world/clock";
import {
  emitEvent,
  MAX_REACTION_DEPTH,
  type ReactionDefinition,
} from "@/lib/world/bus";

describe("S-02 Batas Kedalaman Breadth-First Event Bus (Maksimal 6)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("menetapkan MAX_REACTION_DEPTH tepat 6 dan memotong rantai berantai panjang pada depth <= 6", async () => {
    expect(MAX_REACTION_DEPTH).toBe(6);
    await resetWorld(conn.db, 2026);

    const chainReaction: ReactionDefinition = {
      id: "TEST_CHAIN",
      triggerType: "test.chain.step",
      handle: async (event) => {
        const step = Number(event.payload.step ?? 0);
        if (step >= 12) return [];
        return [
          {
            type: "test.chain.step",
            actorRole: "operator_diy",
            payload: { step: step + 1 },
            causeKey: `test:chain:step:${step + 1}`,
          },
        ];
      },
    };

    const emitted = await emitEvent(
      conn.db,
      "test.chain.step",
      { step: 0 },
      "operator_diy",
      undefined,
      {
        causeKey: "test:chain:step:0",
        reactionsOverride: [chainReaction],
      }
    );

    // Depth 0, 1, 2, 3, 4, 5, 6 = 7 event, dan tidak ada depth > 6
    expect(emitted).toHaveLength(7);
    const maxDepth = Math.max(...emitted.map((e) => e.depth));
    expect(maxDepth).toBe(6);

    const dbEvents = await conn.db.select().from(worldEvents);
    expect(dbEvents.every((e) => e.depth <= 6)).toBe(true);
  });

  it("memproses reaksi bercabang dalam urutan breadth-first (BFS) dan aman terhadap siklus", async () => {
    await resetWorld(conn.db, 2026);

    const bfsReactions: ReactionDefinition[] = [
      {
        id: "TEST_BFS_ROOT",
        triggerType: "test.bfs.root",
        handle: async () => [
          {
            type: "test.bfs.branch",
            actorRole: "operator_diy",
            payload: { label: "A" },
            causeKey: "bfs:A",
          },
          {
            type: "test.bfs.branch",
            actorRole: "operator_diy",
            payload: { label: "B" },
            causeKey: "bfs:B",
          },
        ],
      },
      {
        id: "TEST_BFS_BRANCH",
        triggerType: "test.bfs.branch",
        handle: async (event) => {
          const label = String(event.payload.label ?? "");
          return [
            {
              type: "test.bfs.leaf",
              actorRole: "operator_diy",
              payload: { label: `${label}1` },
              causeKey: `bfs:${label}1`,
            },
          ];
        },
      },
      {
        id: "TEST_CYCLE_BACK",
        triggerType: "test.bfs.leaf",
        handle: async (event) => {
          const label = String(event.payload.label ?? "");
          return [
            {
              type: "test.bfs.leaf",
              actorRole: "operator_diy",
              payload: { label: `${label}+` },
              causeKey: `bfs:cycle:${event.seq}`,
            },
          ];
        },
      },
    ];

    const emitted = await emitEvent(
      conn.db,
      "test.bfs.root",
      { label: "ROOT" },
      "operator_diy",
      undefined,
      {
        causeKey: "bfs:root",
        reactionsOverride: bfsReactions,
      }
    );

    // Urutan BFS: depth 0 (root), lalu SEMUA depth 1 (A, B), baru depth 2 (A1, B1)
    expect(emitted[0]?.depth).toBe(0);
    expect(emitted[1]?.depth).toBe(1);
    expect(emitted[2]?.depth).toBe(1);
    expect(emitted[3]?.depth).toBe(2);
    expect(emitted[4]?.depth).toBe(2);

    // Tidak pernah melampaui depth 6 meski ada siklus
    for (const ev of emitted) {
      expect(ev.depth).toBeLessThanOrEqual(MAX_REACTION_DEPTH);
    }
    for (let i = 1; i < emitted.length; i += 1) {
      expect(emitted[i]!.depth).toBeGreaterThanOrEqual(emitted[i - 1]!.depth);
    }
  });
});
