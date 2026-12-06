import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  createDb,
  ensureSchema,
  resetGlobalDbForTests,
  type DbConnection,
} from "@/db";
import { auditLogs, worldEvents } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { createStream } from "@/lib/world/prng";
import { advanceTo, resetWorld, worldNow } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { getChapterFacts, getTourSummary, isChapterDone } from "@/lib/world/facts";
import { WORLD_REACTIONS } from "@/lib/world/reactions";
import { POST as worldResetPost } from "@/app/api/v1/world/reset/route";
import { POST as worldAdvancePost } from "@/app/api/v1/world/advance/route";
import { GET as worldStateGet } from "@/app/api/v1/world/state/route";
import { GET as worldAuditGet } from "@/app/api/v1/world/audit/route";
import { GET as worldFingerprintGet } from "@/app/api/v1/world/fingerprint/route";
import { GET as tourFactsGet } from "@/app/api/v1/tour/facts/[bab]/route";
import { GET as tourSummaryGet } from "@/app/api/v1/tour/summary/route";

describe("S-02 Dunia Simulasi Deterministik (PRNG, Clock, Reactions, Fingerprint, API)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("createStream (FNV-1a + Mulberry32) bersifat deterministik dan independen antar-stream", () => {
    const a1 = createStream(2026, "rain.cell");
    const a2 = createStream(2026, "rain.cell");
    const b1 = createStream(2026, "lahar.flow");

    const seqA1 = Array.from({ length: 10 }, () => a1.next());
    // Maju stream B di tengah tidak memengaruhi a2
    const seqB1 = Array.from({ length: 10 }, () => b1.next());
    const seqA2 = Array.from({ length: 10 }, () => a2.next());

    expect(seqA1).toEqual(seqA2);
    expect(seqA1).not.toEqual(seqB1);

    for (const v of seqA1) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }

    const intStream = createStream(2026, "int-test");
    for (let i = 0; i < 20; i += 1) {
      const n = intStream.int(10, 25);
      expect(n).toBeGreaterThanOrEqual(10);
      expect(n).toBeLessThanOrEqual(25);
      expect(Number.isInteger(n)).toBe(true);
    }
  });

  it("mendaftarkan seluruh 20 reaksi berantai wajib (W01-W20)", () => {
    expect(WORLD_REACTIONS).toHaveLength(20);
    const ids = WORLD_REACTIONS.map((r) => r.id);
    for (let i = 1; i <= 20; i += 1) {
      expect(ids).toContain(`W${String(i).padStart(2, "0")}`);
    }
  });

  it("dua putaran penuh seed=2026 sampai 22:00 menghasilkan fingerprint SHA-256 identik secara byte", async () => {
    await resetWorld(conn.db, 2026);
    const startNow = await worldNow(conn.db);
    expect(startNow.toISOString()).toBe("2026-12-06T22:30:00.000Z"); // 2026-12-07T05:30:00+07:00

    await advanceTo(conn.db, "22:00");
    const fp1 = await computeFingerprint(conn.db);
    const events1 = await conn.db.select().from(worldEvents);
    const audits1 = await conn.db.select().from(auditLogs);

    expect(fp1.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(fp1.seed).toBe(2026);
    expect(fp1.currentTime).toBe("2026-12-07T22:00:00+07:00");
    expect(events1.length).toBeGreaterThanOrEqual(30);
    expect(audits1.length).toBe(events1.length);

    // Putaran kedua langsung ke 22:00
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const fp2 = await computeFingerprint(conn.db);

    expect(fp2.fingerprint).toBe(fp1.fingerprint);
    expect(fp2.eventCount).toBe(fp1.eventCount);

    // Putaran ketiga bertahap (lompat per bab) harus menghasilkan fingerprint sama persis
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "05:45");
    await advanceTo(conn.db, "09:00");
    await advanceTo(conn.db, "13:20");
    await advanceTo(conn.db, "19:00");
    await advanceTo(conn.db, "22:00");
    const fpStepped = await computeFingerprint(conn.db);
    expect(fpStepped.fingerprint).toBe(fp1.fingerprint);

    // Seed berbeda menghasilkan fingerprint berbeda
    await resetWorld(conn.db, 2027);
    await advanceTo(conn.db, "22:00");
    const fpDiffSeed = await computeFingerprint(conn.db);
    expect(fpDiffSeed.fingerprint).not.toBe(fp1.fingerprint);
  });

  it("facts.ts menahan fakta yang belum terjadi (masuk missing, bukan 0/NaN/undefined)", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "06:05");

    const bab1 = await getChapterFacts(conn.db, 1);
    expect(bab1.done).toBe(true);
    expect(bab1.missing).toHaveLength(0);
    expect(await isChapterDone(conn.db, 1)).toBe(true);

    // Bab 14 (13:00 Banjir Opak) belum terjadi pada 06:05
    const bab14Early = await getChapterFacts(conn.db, 14);
    expect(bab14Early.done).toBe(false);
    expect(bab14Early.missing.length).toBeGreaterThan(0);
    for (const val of Object.values(bab14Early.facts)) {
      expect(val).not.toBeUndefined();
      expect(Number.isNaN(val)).toBe(false);
    }

    // Setelah maju ke 22:00, Bab 14 dan summary terisi lengkap
    await advanceTo(conn.db, "22:00");
    const bab14Done = await getChapterFacts(conn.db, 14);
    expect(bab14Done.done).toBe(true);
    expect(bab14Done.missing).toHaveLength(0);

    const summary = await getTourSummary(conn.db);
    expect(summary.seed).toBe(2026);
    expect(summary.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(summary.totalEvents).toBeGreaterThanOrEqual(30);
  });

  it("endpoint HTTP /api/v1/world/* dan /api/v1/tour/* berfungsi deterministik dengan penjaga peran", async () => {
    const prevDbUrl = process.env.MDIS_DB_URL;
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();

    try {
      // Reset tanpa header peran ditolak HTTP 403
      const unauthReq = new NextRequest("http://127.0.0.1:3000/api/v1/world/reset", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ seed: 2026 }),
      });
      const unauthRes = await worldResetPost(unauthReq);
      expect(unauthRes.status).toBe(403);

      // Reset dengan peran sah berhasil
      const resetReq = new NextRequest("http://127.0.0.1:3000/api/v1/world/reset", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-mdis-role": "operator_diy",
        },
        body: JSON.stringify({ seed: 2026 }),
      });
      const resetRes = await worldResetPost(resetReq);
      expect(resetRes.status).toBe(200);

      // Advance ke 22:00
      const advReq = new NextRequest("http://127.0.0.1:3000/api/v1/world/advance", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-mdis-role": "operator_diy",
        },
        body: JSON.stringify({ to: "22:00" }),
      });
      const advRes = await worldAdvancePost(advReq);
      expect(advRes.status).toBe(200);
      const advBody = (await advRes.json()) as {
        ok: boolean;
        emittedCount: number;
        fingerprint: string;
      };
      expect(advBody.ok).toBe(true);
      expect(advBody.emittedCount).toBeGreaterThanOrEqual(30);

      // GET state
      const stateRes = await worldStateGet();
      expect(stateRes.status).toBe(200);
      const stateBody = (await stateRes.json()) as {
        seed: number;
        currentTime: string;
        lastBeat: string;
      };
      expect(stateBody.seed).toBe(2026);
      expect(stateBody.currentTime).toBe("2026-12-07T22:00:00+07:00");

      // GET fingerprint cocok
      const fpRes = await worldFingerprintGet();
      expect(fpRes.status).toBe(200);
      const fpBody = (await fpRes.json()) as { fingerprint: string };
      expect(fpBody.fingerprint).toBe(advBody.fingerprint);

      // GET audit dengan since=0
      const auditReq = new NextRequest(
        "http://127.0.0.1:3000/api/v1/world/audit?since=0"
      );
      const auditRes = await worldAuditGet(auditReq);
      expect(auditRes.status).toBe(200);
      const auditBody = (await auditRes.json()) as {
        items: Array<{ id: number; worldTime: string }>;
      };
      expect(auditBody.items.length).toBeGreaterThanOrEqual(30);

      // GET tour facts bab 20
      const factsRes = await tourFactsGet(
        new NextRequest("http://127.0.0.1:3000/api/v1/tour/facts/20"),
        { params: Promise.resolve({ bab: "20" }) }
      );
      expect(factsRes.status).toBe(200);
      const factsBody = (await factsRes.json()) as {
        bab: number;
        done: boolean;
        missing: string[];
      };
      expect(factsBody.bab).toBe(20);
      expect(factsBody.done).toBe(true);
      expect(factsBody.missing).toHaveLength(0);

      // GET tour summary
      const sumRes = await tourSummaryGet();
      expect(sumRes.status).toBe(200);
      const sumBody = (await sumRes.json()) as { fingerprint: string };
      expect(sumBody.fingerprint).toBe(fpBody.fingerprint);
    } finally {
      await resetGlobalDbForTests();
      if (prevDbUrl === undefined) {
        delete process.env.MDIS_DB_URL;
      } else {
        process.env.MDIS_DB_URL = prevDbUrl;
      }
    }
  });
});
