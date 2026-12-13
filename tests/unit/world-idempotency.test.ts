import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createOpsDb, ensureOpsSchema, ensureSchema, type DbConnection } from "@/db";
import { auditLogs, liveCache, worldEvents } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { advanceTo, getWorldState, resetWorld } from "@/lib/world/clock";
import { emitEvent } from "@/lib/world/bus";
import { computeFingerprint } from "@/lib/world/fingerprint";

describe("S-02 Idempotensi Dunia Simulasi & Isolasi Mode Live", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("advanceTo ke jam yang sama dua kali tidak menduplikasi event dan menjaga fingerprint identik", async () => {
    await resetWorld(conn.db, 2026);
    const firstBatch = await advanceTo(conn.db, "09:30");
    expect(firstBatch.length).toBeGreaterThan(0);

    const fpAfterFirst = await computeFingerprint(conn.db);
    const eventsAfterFirst = await conn.db.select().from(worldEvents);
    const auditsAfterFirst = await conn.db.select().from(auditLogs);

    // Panggilan kedua ke jam sama harus idempoten
    const secondBatch = await advanceTo(conn.db, "09:30");
    expect(secondBatch).toHaveLength(0);

    const fpAfterSecond = await computeFingerprint(conn.db);
    const eventsAfterSecond = await conn.db.select().from(worldEvents);
    const auditsAfterSecond = await conn.db.select().from(auditLogs);

    expect(fpAfterSecond.fingerprint).toBe(fpAfterFirst.fingerprint);
    expect(eventsAfterSecond.length).toBe(eventsAfterFirst.length);
    expect(auditsAfterSecond.length).toBe(auditsAfterFirst.length);
  });

  it("advanceTo ke jam yang sudah lewat tidak memundurkan jam dunia dan tidak memicu ulang beat", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "13:20");
    const fp1320 = await computeFingerprint(conn.db);

    const backwardBatch = await advanceTo(conn.db, "06:20");
    expect(backwardBatch).toHaveLength(0);

    const state = await getWorldState(conn.db);
    expect(state.currentTime).toBe("2026-12-07T13:20:00+07:00");

    const fpAfterBackward = await computeFingerprint(conn.db);
    expect(fpAfterBackward.fingerprint).toBe(fp1320.fingerprint);
  });

  it("emitEvent dengan causeKey identik tidak menduplikasi baris world_events", async () => {
    await resetWorld(conn.db, 2026);
    const first = await emitEvent(
      conn.db,
      "hoax.detected",
      { rumor: "Uji duplikasi causeKey", source: "simulasi" },
      "operator_sleman",
      undefined,
      { causeKey: "manual:hoax:unique-1" }
    );
    expect(first.length).toBeGreaterThanOrEqual(2); // hoax.detected + W12 klarifikasi.drafted

    const second = await emitEvent(
      conn.db,
      "hoax.detected",
      { rumor: "Uji duplikasi causeKey", source: "simulasi" },
      "operator_sleman",
      undefined,
      { causeKey: "manual:hoax:unique-1" }
    );
    expect(second).toHaveLength(0);
  });

  it("resetWorld tidak mencemari atau menghapus cache Mode Pantau Live (isolasi mutlak)", async () => {
    // Sejak N21-1 cache Live hidup di opsDb (basis data terpisah dari dunia simulasi).
    const ops = createOpsDb(":memory:");
    try {
      await ensureOpsSchema(ops.client);
      await ops.db
        .insert(liveCache)
        .values({
          key: "bmkg_live_test_isolation",
          payloadJson: JSON.stringify({ official: true }),
          fetchedAt: 1700000000000,
          source: "bmkg_live",
        })
        .onConflictDoNothing();

      await resetWorld(conn.db, 2026);
      await advanceTo(conn.db, "09:00");
      await resetWorld(conn.db, 2026);

      const remainingCache = await ops.db.select().from(liveCache);
      expect(
        remainingCache.some((row) => row.key === "bmkg_live_test_isolation")
      ).toBe(true);
    } finally {
      ops.client.close();
    }
  });
});
