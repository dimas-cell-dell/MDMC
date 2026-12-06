import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetGlobalDbForTests } from "@/db";
import { GET } from "@/app/api/v1/health/route";

describe("GET /api/v1/health", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeAll(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("mengembalikan HTTP 200 dengan status basis data @libsql/client sehat", async () => {
    const response = await GET();
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      ok: boolean;
      service: string;
      version: string;
      mode: string;
      database: { ok: boolean; driver: string };
      timestamp: string;
    };

    expect(body.ok).toBe(true);
    expect(body.service).toBe("mdis");
    expect(body.version).toBeTruthy();
    expect(body.mode).toBe("hybrid");
    expect(body.database).toEqual({
      ok: true,
      driver: "@libsql/client",
    });
    expect(Date.parse(body.timestamp)).not.toBeNaN();
  });
});
