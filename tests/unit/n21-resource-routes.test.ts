/**
 * N21-5 - rute registri sumber daya: GET publik, PUT/konfirmasi wajib sesi + hak unit, audit tanpa data pribadi,
 * entri basi => unknown, dan integrasi overlay Live ke QRD/kebutuhan tanpa menyentuh Simulasi. Hermetik (`:memory:`).
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import * as resourcesRoute from "@/app/api/v1/resources/route";
import * as confirmRoute from "@/app/api/v1/resources/confirm/route";
import * as qrdRoute from "@/app/api/v1/qrd/route";
import { liveSessionHeaders } from "./helpers/liveSession";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const SAVED = { db: process.env.MDIS_DB_URL, secret: process.env.MDIS_SESSION_SECRET, ops: process.env.MDIS_OPS_DB_URL, stale: process.env.MDIS_RESOURCE_STALE_HOURS };
const URL_BASE = "http://127.0.0.1:3000";
const P = "/api/v1/resources";

function req(path: string, method: string, headers: Record<string, string> = {}, body?: unknown): NextRequest {
  return new NextRequest(`${URL_BASE}${path}`, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const SLEMAN = { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 18, status: "tersedia", confidence: "tinggi" };

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  delete process.env.MDIS_RESOURCE_STALE_HOURS;
  process.env.MDIS_SESSION_SECRET = SECRET;
  await resetGlobalDbForTests();
  const { db } = await getReadyDb();
  await seedDatabase(db);
});

afterAll(async () => {
  await resetGlobalDbForTests();
  for (const [key, value] of [
    ["MDIS_DB_URL", SAVED.db],
    ["MDIS_SESSION_SECRET", SAVED.secret],
    ["MDIS_OPS_DB_URL", SAVED.ops],
    ["MDIS_RESOURCE_STALE_HOURS", SAVED.stale],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function put(roleId: Parameters<typeof liveSessionHeaders>[0], body: Record<string, unknown>) {
  return resourcesRoute.PUT(req(P, "PUT", await liveSessionHeaders(roleId), body));
}

describe("N21-5 - PUT /resources", () => {
  it("tanpa sesi => 401; header peran demo tidak cukup", async () => {
    expect((await resourcesRoute.PUT(req(P, "PUT", {}, SLEMAN))).status).toBe(401);
    expect((await resourcesRoute.PUT(req(P, "PUT", { "x-mdis-role": "operator_sleman" }, SLEMAN))).status).toBe(401);
  });

  it("relawan hanya membaca => 403 FORBIDDEN", async () => {
    const res = await put("relawan_sleman", SLEMAN);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "FORBIDDEN" });
  });

  it("unit pemilik => 200 dan entri tersimpan; audit memuat nilai tanpa data pribadi", async () => {
    const res = await put("operator_sleman", SLEMAN);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, entry: { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 18 } });
    const { client } = await getReadyOpsDb();
    const audit = (await client.execute("SELECT detail_json FROM audit_logs_ops WHERE action = 'resource.updated'")).rows;
    expect(audit).toHaveLength(1);
    expect(JSON.parse(String(audit[0].detail_json))).toMatchObject({ unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 18, previousQty: null });
  });

  it("memperbarui entri yang sama mencatat nilai sebelumnya", async () => {
    await put("operator_sleman", SLEMAN);
    await put("operator_sleman", { ...SLEMAN, qty: 25 });
    const { client } = await getReadyOpsDb();
    expect(Number((await client.execute("SELECT COUNT(*) AS n FROM resource_registry")).rows[0].n)).toBe(1);
    const rows = (await client.execute("SELECT detail_json FROM audit_logs_ops WHERE action = 'resource.updated' ORDER BY id")).rows;
    expect(JSON.parse(String(rows[1].detail_json))).toMatchObject({ qty: 25, previousQty: 18 });
  });

  it("Pimpinan induk (PDM Sleman) boleh memperbarui unit MDMC di bawahnya", async () => {
    expect((await put("pimpinan_pdm_sleman", SLEMAN)).status).toBe(200);
  });

  it("unit lain / admin pusat tanpa hubungan induk => 403 FORBIDDEN_UNIT dan tidak tersimpan", async () => {
    for (const role of ["operator_bantul", "admin_pusat"] as const) {
      const res = await put(role, SLEMAN);
      expect(res.status, role).toBe(403);
      expect(await res.json()).toMatchObject({ code: "FORBIDDEN_UNIT" });
    }
    const { client } = await getReadyOpsDb();
    expect(Number((await client.execute("SELECT COUNT(*) AS n FROM resource_registry")).rows[0].n)).toBe(0);
  });

  it("unit tidak dikenal => 404; isi tidak valid => 422; JSON rusak => 400", async () => {
    expect((await put("operator_sleman", { ...SLEMAN, unitId: "unit_tak_ada" })).status).toBe(404);
    expect((await put("operator_sleman", { ...SLEMAN, qty: -1 })).status).toBe(422);
    expect((await put("operator_sleman", { ...SLEMAN, kind: "tank" })).status).toBe(422);
    const bad = new NextRequest(`${URL_BASE}${P}`, { method: "PUT", headers: { ...(await liveSessionHeaders("operator_sleman")), "content-type": "application/json" }, body: "{rusak" });
    expect((await resourcesRoute.PUT(bad)).status).toBe(400);
  });
});

describe("N21-5 - POST /resources/confirm", () => {
  const C = `${P}/confirm`;

  it("wajib sesi, bukan relawan, dan hanya unit yang berhak", async () => {
    await put("operator_sleman", SLEMAN);
    const body = { unitId: "mdmc_pdm_sleman" };
    expect((await confirmRoute.POST(req(C, "POST", {}, body))).status).toBe(401);
    expect((await confirmRoute.POST(req(C, "POST", await liveSessionHeaders("relawan_sleman"), body))).status).toBe(403);
    const other = await confirmRoute.POST(req(C, "POST", await liveSessionHeaders("operator_bantul"), body));
    expect(other.status).toBe(403);
    expect(await other.json()).toMatchObject({ code: "FORBIDDEN_UNIT" });
  });

  it("unit pemilik => 200, mengaudit resource.confirmed; tanpa entri => 404", async () => {
    const none = await confirmRoute.POST(req(C, "POST", await liveSessionHeaders("operator_sleman"), { unitId: "mdmc_pdm_sleman" }));
    expect(none.status).toBe(404);
    await put("operator_sleman", SLEMAN);
    const ok = await confirmRoute.POST(req(C, "POST", await liveSessionHeaders("operator_sleman"), { unitId: "mdmc_pdm_sleman", kind: "relawan" }));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, confirmed: 1 });
    const { client } = await getReadyOpsDb();
    expect(Number((await client.execute("SELECT COUNT(*) AS n FROM audit_logs_ops WHERE action = 'resource.confirmed'")).rows[0].n)).toBe(1);
  });
});

describe("N21-5 - GET /resources", () => {
  it("publik tanpa sesi: daftar unit, editableUnits kosong, dataStatus LIVE", async () => {
    await put("operator_sleman", SLEMAN);
    const res = await resourcesRoute.GET(req(P, "GET"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, dataStatus: "LIVE", signedIn: false, staleHours: 72, editableUnits: [] });
    expect(body.units).toHaveLength(1);
    expect(body.units[0]).toMatchObject({ unitId: "mdmc_pdm_sleman", editable: false });
    expect(body.units[0].items[0]).toMatchObject({ kind: "relawan", qty: 18, effectiveStatus: "tersedia" });
  });

  it("dengan sesi unit pemilik: editableUnits memuat unitnya", async () => {
    const res = await resourcesRoute.GET(req(P, "GET", await liveSessionHeaders("operator_sleman")));
    const body = await res.json();
    expect(body.signedIn).toBe(true);
    expect(body.editableUnits.map((u: { id: string }) => u.id)).toContain("mdmc_pdm_sleman");
    expect(body.editableUnits.map((u: { id: string }) => u.id)).not.toContain("mdmc_pdm_bantul");
  });

  it("entri lewat ambang basi => effectiveStatus unknown", async () => {
    process.env.MDIS_RESOURCE_STALE_HOURS = "24";
    await put("operator_sleman", SLEMAN);
    const { client } = await getReadyOpsDb();
    await client.execute({ sql: "UPDATE resource_registry SET updated_at = ?", args: [new Date(Date.now() - 30 * 3_600_000).toISOString()] });
    const body = await (await resourcesRoute.GET(req(P, "GET"))).json();
    expect(body.staleHours).toBe(24);
    expect(body.units[0].items[0]).toMatchObject({ status: "tersedia", effectiveStatus: "unknown" });
    expect(body.units[0].items[0].ageHours).toBeGreaterThanOrEqual(29);
  });
});

describe("N21-5 - overlay Live pada QRD", () => {
  async function plan(live: boolean) {
    const res = await qrdRoute.GET(req(`/api/v1/qrd?scenario=banjir_bantul${live ? "&live=1" : ""}`, "GET"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { plan: { selectedUnits: unknown[]; unknownUnitCount: number } };
    return JSON.stringify(body.plan);
  }

  it("Simulasi (tanpa live) tidak berubah oleh registri; Live memakai registri (unit tanpa entri = unknown)", async () => {
    const before = await plan(false);
    await put("operator_sleman", SLEMAN);
    expect(await plan(false)).toBe(before);
    const live = await plan(true);
    expect(live).not.toBe(before);
    const parsed = JSON.parse(live) as { selectedUnits: unknown[]; unknownUnitCount: number };
    expect(parsed.unknownUnitCount).toBeGreaterThan(0);
  });
});