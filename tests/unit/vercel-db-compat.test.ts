import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  getDefaultDbFilePath,
  isVercelRuntime,
  resolveDbUrl,
} from "@/db";

describe("Kompatibilitas Database Serverless Vercel & Turso (libSQL)", () => {
  const prevVercel = process.env.VERCEL;
  const prevDbUrl = process.env.MDIS_DB_URL;

  afterEach(() => {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;

    if (prevDbUrl === undefined) delete process.env.MDIS_DB_URL;
    else process.env.MDIS_DB_URL = prevDbUrl;
  });

  it("mengarahkan default SQLite ke os.tmpdir()/mdis.db ketika VERCEL=1 tanpa MDIS_DB_URL", () => {
    process.env.VERCEL = "1";
    delete process.env.MDIS_DB_URL;

    expect(isVercelRuntime()).toBe(true);
    const expectedPath = path.join(os.tmpdir(), "mdis.db");
    expect(getDefaultDbFilePath()).toBe(expectedPath);
    expect(resolveDbUrl()).toBe(pathToFileURL(expectedPath).href);
  });

  it("menghormati URL Turso (libsql://...) saat MDIS_DB_URL disetel pada Vercel maupun lokal", () => {
    process.env.VERCEL = "1";
    process.env.MDIS_DB_URL = "libsql://mdis-demo-org.turso.io";

    expect(resolveDbUrl()).toBe("libsql://mdis-demo-org.turso.io");
  });

  it("tetap memakai data/mdis.db pada runtime lokal non-Vercel", () => {
    delete process.env.VERCEL;
    delete process.env.MDIS_DB_URL;

    expect(isVercelRuntime()).toBe(false);
    expect(getDefaultDbFilePath()).toBe(
      path.resolve(process.cwd(), "data", "mdis.db")
    );
  });
});
