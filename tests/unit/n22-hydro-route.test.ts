/**
 * N22-1 - GET /api/v1/hydro: publik, hanya Mode Live, status resmi terpisah dari usulan internal, jatuh ke
 * "tidak tersedia" tanpa jaringan, dan tidak menyentuh dunia simulasi (sidik jejak tetap). Hermetik: fetch global disuntik.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { clearConditionalSourceCache } from "@/lib/live/singleFlight";
import { GET } from "@/app/api/v1/hydro/route";
import { GET as fingerprintGet } from "@/app/api/v1/world/fingerprint/route";

const fixture = (name: string) => readFileSync(path.join(process.cwd(), "data", "fixtures", "hydro", name), "utf8");
const SAVED = { db: process.env.MDIS_DB_URL, ops: process.env.MDIS_OPS_DB_URL };
const NOWCAST_XML = `<?xml version="1.0"?><rss version="2.0"><channel><title>Peringatan Dini Cuaca BMKG</title></channel></rss>`;

function routeFetch(mode: "ok" | "mati"): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    if (mode === "mati") throw new Error("jaringan mati");
    const url = String(input);
    if (url.includes("flood-api")) return new Response(fixture("open-meteo-flood.json"), { status: 200 });
    if (url.includes("open-meteo")) return new Response(fixture("open-meteo-precip.json"), { status: 200 });
    return new Response(NOWCAST_XML, { status: 200, headers: { "content-type": "application/xml" } });
  }) as typeof fetch;
}

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  clearConditionalSourceCache();
  await resetGlobalDbForTests();
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  await resetGlobalDbForTests();
  for (const [key, value] of [["MDIS_DB_URL", SAVED.db], ["MDIS_OPS_DB_URL", SAVED.ops]] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("N22-1 - GET /api/v1/hydro", () => {
  it("publik: 5 DAS, label LIVE, kolom Status Resmi terpisah, usulan internal berlabel", async () => {
    vi.stubGlobal("fetch", routeFetch("ok"));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, dataStatus: "LIVE" });
    expect(body.basins).toHaveLength(5);
    expect(body.official).toMatchObject({ columnTitle: "Status Resmi", source: "BMKG (CAP nowcast)" });
    for (const basin of body.basins) {
      if (basin.internal) expect(basin.internal.label).toBe("Internal MDMC (usulan)");
    }
    const gendol = body.basins.find((b: { id: string }) => b.id === "gendol");
    expect(gendol.rainStatus).toBe("live");
    expect(body.sources.some((s: { availability: string }) => s.availability === "tidak_tersedia")).toBe(true);
  });

  it("menyimpan pembacaan ke opsDb (hydro_observations) dan bukan ke world_events", async () => {
    vi.stubGlobal("fetch", routeFetch("ok"));
    await GET();
    const { client } = await getReadyOpsDb();
    expect(Number((await client.execute("SELECT COUNT(*) AS n FROM hydro_observations")).rows[0].n)).toBe(18);
    const sim = await getReadyDb();
    const events = await sim.client.execute("SELECT COUNT(*) AS n FROM world_events");
    expect(Number(events.rows[0].n)).toBe(0);
  });

  it("tanpa jaringan dan tanpa riwayat: 200 dengan 'tidak_tersedia' (bukan 0/NaN), tetap menampilkan sumber", async () => {
    vi.stubGlobal("fetch", routeFetch("mati"));
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    for (const basin of body.basins) {
      expect(basin.rainStatus).toBe("tidak_tersedia");
      expect(basin.rain).toBeNull();
      expect(basin.internal).toBeNull();
    }
    expect(JSON.stringify(body)).not.toMatch(/NaN|undefined/);
    expect(body.sources.length).toBeGreaterThan(0);
  });

  it("tidak mengubah sidik jejak dunia simulasi", async () => {
    const { db } = await getReadyDb();
    await seedDatabase(db);
    const before = await (await fingerprintGet()).text();
    vi.stubGlobal("fetch", routeFetch("ok"));
    await GET();
    const after = await (await fingerprintGet()).text();
    expect(after).toBe(before);
  });
});