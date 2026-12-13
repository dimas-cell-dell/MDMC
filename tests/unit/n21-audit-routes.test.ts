/**
 * N21-3 — `GET /api/v1/audit/verify` (hanya admin_pusat dengan sesi nyata) dan kenyataan bahwa audit tidak dapat
 * diubah lewat API. Hermetik: basis data `:memory:`, tanpa jaringan.
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import * as verifyRoute from "@/app/api/v1/audit/verify/route";
import { liveSessionHeaders } from "./helpers/liveSession";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const prevEnv = {
  db: process.env.MDIS_DB_URL,
  secret: process.env.MDIS_SESSION_SECRET,
  opsDb: process.env.MDIS_OPS_DB_URL,
};

function req(path: string, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`http://127.0.0.1:3000${path}`, { method: "GET", headers });
}

async function auditCount(): Promise<number> {
  const { client } = await getReadyOpsDb();
  const res = await client.execute("SELECT COUNT(*) AS n FROM audit_logs_ops");
  return Number(res.rows[0]?.n ?? 0);
}

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  process.env.MDIS_SESSION_SECRET = SECRET;
  await resetGlobalDbForTests();
});

afterAll(async () => {
  await resetGlobalDbForTests();
  for (const [key, value] of [
    ["MDIS_DB_URL", prevEnv.db],
    ["MDIS_SESSION_SECRET", prevEnv.secret],
    ["MDIS_OPS_DB_URL", prevEnv.opsDb],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("N21-3 · GET /api/v1/audit/verify — akses", () => {
  it("tanpa sesi ⇒ 401 SESSION_REQUIRED", async () => {
    const res = await verifyRoute.GET(req("/api/v1/audit/verify"));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ ok: false, code: "SESSION_REQUIRED" });
  });

  it("header peran demo admin_pusat TIDAK cukup ⇒ 401", async () => {
    const res = await verifyRoute.GET(req("/api/v1/audit/verify", { "x-mdis-role": "admin_pusat" }));
    expect(res.status).toBe(401);
  });

  it.each(["operator_diy", "pimpinan_pwm", "ketua_mdmc_diy", "relawan_sleman"] as const)(
    "sesi peran %s ⇒ 403 FORBIDDEN (hanya admin_pusat)",
    async (roleId) => {
      const res = await verifyRoute.GET(req("/api/v1/audit/verify", await liveSessionHeaders(roleId)));
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
  );
});

describe("N21-3 · GET /api/v1/audit/verify — hasil", () => {
  it("admin_pusat: 200, rantai utuh, tanpa isi baris, tanpa cache", async () => {
    const headers = await liveSessionHeaders("admin_pusat");
    const res = await verifyRoute.GET(req("/api/v1/audit/verify", headers));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, intact: true });
    expect(body.report).toMatchObject({ intact: true, firstBroken: null, anchor: null });
    expect(body.report.totalRows).toBeGreaterThan(0);
    expect(body.report.chainedRows).toBe(body.report.totalRows);
    expect(body.report.headHash).toMatch(/^[0-9a-f]{64}$/);
    expect(typeof body.checkedAt).toBe("string");
    // Ringkasan metadata saja: tidak ada detail/aktor/entitas baris audit.
    expect(JSON.stringify(body)).not.toMatch(/detail_json|detailJson|actor_role|actorRole|username/);
  });

  it("verifikasi hanya membaca: jumlah baris audit tidak bertambah", async () => {
    const headers = await liveSessionHeaders("admin_pusat");
    const before = await auditCount();
    await verifyRoute.GET(req("/api/v1/audit/verify", headers));
    await verifyRoute.GET(req("/api/v1/audit/verify", headers));
    expect(await auditCount()).toBe(before);
  });

  it("baris diubah lewat SQL ⇒ 200 dengan intact=false dan id baris pertama yang rusak", async () => {
    const headers = await liveSessionHeaders("admin_pusat");
    const { client } = await getReadyOpsDb();
    const rows = await client.execute("SELECT id FROM audit_logs_ops ORDER BY id");
    expect(rows.rows.length).toBeGreaterThanOrEqual(1);
    const targetId = Number(rows.rows[0].id);
    await client.execute({ sql: "UPDATE audit_logs_ops SET action = ? WHERE id = ?", args: ["uji.dipalsukan", targetId] });

    const res = await verifyRoute.GET(req("/api/v1/audit/verify", headers));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.intact).toBe(false);
    expect(body.report.firstBroken).toMatchObject({ id: targetId, reason: "HASH_TIDAK_COCOK" });
  });

  it("expectHead: headHash yang dicatat ditemukan ⇒ utuh; hash asing ⇒ JANGKAR_TIDAK_DITEMUKAN", async () => {
    const headers = await liveSessionHeaders("admin_pusat");
    const first = await (await verifyRoute.GET(req("/api/v1/audit/verify", headers))).json();
    const head = first.report.headHash as string;

    const ok = await (await verifyRoute.GET(req(`/api/v1/audit/verify?expectHead=${head}`, headers))).json();
    expect(ok.intact).toBe(true);
    expect(ok.report.anchor).toEqual({ expectedHeadHash: head, found: true });

    const foreign = "f".repeat(64);
    const bad = await (await verifyRoute.GET(req(`/api/v1/audit/verify?expectHead=${foreign}`, headers))).json();
    expect(bad.intact).toBe(false);
    expect(bad.report.firstBroken).toMatchObject({ reason: "JANGKAR_TIDAK_DITEMUKAN" });
  });

  it("expectHead tidak berbentuk sha256 heksa ⇒ 422", async () => {
    const headers = await liveSessionHeaders("admin_pusat");
    const res = await verifyRoute.GET(req("/api/v1/audit/verify?expectHead=bukan-hash", headers));
    expect(res.status).toBe(422);
  });
});

describe("N21-3 · audit tidak dapat diubah lewat API", () => {
  it("modul rute /audit/verify hanya mengekspor GET (tidak ada POST/PUT/PATCH/DELETE)", () => {
    const exported = Object.keys(verifyRoute).filter((name) => /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(name));
    expect(exported).toEqual(["GET"]);
  });
});
