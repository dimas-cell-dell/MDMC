/**
 * N22-2 - rute pascabencana: RBAC (relawan 403, Live wajib sesi), gerbang Live (409 bila belum Selesai/Arsip),
 * alur tutup -> AAR -> pemulihan -> arsip -> ekspor, audit tanpa teks bebas. Hermetik (`:memory:`).
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { clientOfDb } from "@/lib/audit/opsAudit";
import * as listRoute from "@/app/api/v1/postdisaster/route";
import * as wsRoute from "@/app/api/v1/postdisaster/[incidentId]/route";
import * as aarRoute from "@/app/api/v1/postdisaster/[incidentId]/aar/route";
import * as recRoute from "@/app/api/v1/postdisaster/[incidentId]/recovery/route";
import * as exportRoute from "@/app/api/v1/postdisaster/[incidentId]/export/route";
import { liveSessionHeaders } from "./helpers/liveSession";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const SAVED = { db: process.env.MDIS_DB_URL, secret: process.env.MDIS_SESSION_SECRET, ops: process.env.MDIS_OPS_DB_URL };
const BASE = "http://127.0.0.1:3000";
const DEMO = { "x-mdis-role": "operator_diy" };

function req(path: string, method: string, headers: Record<string, string> = {}, body?: unknown): NextRequest {
  return new NextRequest(`${BASE}${path}`, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
}
const ctx = (id: string) => ({ params: Promise.resolve({ incidentId: id }) });

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  process.env.MDIS_SESSION_SECRET = SECRET;
  await resetGlobalDbForTests();
  const { db } = await getReadyDb();
  await seedDatabase(db);
});

afterAll(async () => {
  await resetGlobalDbForTests();
  for (const [key, value] of [["MDIS_DB_URL", SAVED.db], ["MDIS_SESSION_SECRET", SAVED.secret], ["MDIS_OPS_DB_URL", SAVED.ops]] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function simIncidentId(): Promise<string> {
  const res = await listRoute.GET(req("/api/v1/postdisaster?mode=simulation", "GET"));
  const json = (await res.json()) as { candidates: { incidentId: string }[] };
  expect(json.candidates.length).toBeGreaterThan(0);
  return json.candidates[0].incidentId;
}

async function insertLiveIncident(id: string, lifecycle: string): Promise<void> {
  const { db } = await getReadyOpsDb();
  await clientOfDb(db).execute({
    sql: `INSERT INTO live_incidents (id, title, hazard_type, province, regency, lat, lng, lifecycle_status, first_seen_at, last_seen_at, event_time)
          VALUES (?, 'Banjir uji Live', 'banjir', 'DI Yogyakarta', 'Sleman', -7.7, 110.4, ?, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')`,
    args: [id, lifecycle],
  });
}

describe("N22-2 - Simulasi", () => {
  it("alur lengkap: buka -> AAR -> pemulihan -> arsip -> ekspor DOCX/PDF berwatermark", async () => {
    const id = await simIncidentId();
    const open = await wsRoute.POST(req(`/api/v1/postdisaster/${id}?mode=simulation`, "POST", DEMO), ctx(id));
    expect(open.status).toBe(201);
    const again = await wsRoute.POST(req(`/api/v1/postdisaster/${id}?mode=simulation`, "POST", DEMO), ctx(id));
    expect(again.status).toBe(200);

    const aar = await aarRoute.PUT(
      req(`/api/v1/postdisaster/${id}/aar?mode=simulation`, "PUT", DEMO, {
        planned: "Evakuasi 2 jam", happened: "Evakuasi 3 jam", gap: "Jalur macet", cause: "Peta jalur usang",
        actions: [{ text: "Perbarui peta jalur evakuasi", ownerTitle: "Koordinator Logistik", dueDate: "2020-01-01" }],
      }),
      ctx(id)
    );
    expect(aar.status).toBe(200);
    const rec = await recRoute.PUT(
      req(`/api/v1/postdisaster/${id}/recovery?mode=simulation`, "PUT", DEMO, { category: "hunian", description: "Hunian sementara 20 KK" }),
      ctx(id)
    );
    expect(rec.status).toBe(200);
    expect(((await rec.json()) as { item: { estimatedCostIdr: number | null } }).item.estimatedCostIdr).toBeNull();

    const list = (await (await listRoute.GET(req("/api/v1/postdisaster?mode=simulation&q=", "GET"))).json()) as {
      archive: { incidentId: string; summary: { actionsOverdue: number } }[];
      overdue: { actionId: string }[];
      dataLabel: string;
    };
    expect(list.dataLabel).toBe("SIMULASI");
    expect(list.archive.map((e) => e.incidentId)).toContain(id);
    expect(list.archive[0].summary.actionsOverdue).toBe(1);
    expect(list.overdue).toHaveLength(1);

    const docx = await exportRoute.GET(req(`/api/v1/postdisaster/${id}/export?mode=simulation&format=docx`, "GET"), ctx(id));
    expect(docx.status).toBe(200);
    expect(docx.headers.get("x-mdis-watermark")).toBe("DRAF · SIMULASI");
    expect((await docx.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    const pdf = await exportRoute.GET(req(`/api/v1/postdisaster/${id}/export?mode=simulation&format=pdf`, "GET"), ctx(id));
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe("%PDF-");
  });

  it("relawan => 403; tanpa peran => 403; insiden tak dikenal => 404; AAR sebelum dibuka => 409", async () => {
    const id = await simIncidentId();
    const rel = await wsRoute.POST(req(`/api/v1/postdisaster/${id}?mode=simulation`, "POST", { "x-mdis-role": "relawan_sleman" }), ctx(id));
    expect(rel.status).toBe(403);
    const none = await wsRoute.POST(req(`/api/v1/postdisaster/${id}?mode=simulation`, "POST"), ctx(id));
    expect(none.status).toBe(403);
    const missing = await wsRoute.POST(req("/api/v1/postdisaster/tidak-ada?mode=simulation", "POST", DEMO), ctx("tidak-ada"));
    expect(missing.status).toBe(404);
    const early = await aarRoute.PUT(req(`/api/v1/postdisaster/${id}/aar?mode=simulation`, "PUT", DEMO, { planned: "x" }), ctx(id));
    expect(early.status).toBe(409);
  });

  it("penanggung jawab berupa nama orang => 422 dengan pesan jabatan", async () => {
    const id = await simIncidentId();
    await wsRoute.POST(req(`/api/v1/postdisaster/${id}?mode=simulation`, "POST", DEMO), ctx(id));
    const res = await aarRoute.PUT(
      req(`/api/v1/postdisaster/${id}/aar?mode=simulation`, "PUT", DEMO, { actions: [{ text: "Tindakan uji", ownerTitle: "Budi Santoso", dueDate: "2026-12-30" }] }),
      ctx(id)
    );
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: string }).error).toContain("jabatan");
  });

  it("audit Simulasi tercatat tanpa teks bebas", async () => {
    const id = await simIncidentId();
    await wsRoute.POST(req(`/api/v1/postdisaster/${id}?mode=simulation`, "POST", DEMO), ctx(id));
    await aarRoute.PUT(req(`/api/v1/postdisaster/${id}/aar?mode=simulation`, "PUT", DEMO, { planned: "RAHASIA-TEKS-BEBAS" }), ctx(id));
    const { db } = await getReadyDb();
    const res = await clientOfDb(db).execute("SELECT action, detail_json FROM audit_logs WHERE entity_type = 'postdisaster' ORDER BY id");
    expect(res.rows.map((r) => String(r.action))).toEqual(["postdisaster.opened", "postdisaster.aar_saved"]);
    expect(res.rows.map((r) => String(r.detail_json)).join("")).not.toContain("RAHASIA-TEKS-BEBAS");
  });
});

describe("N22-2 - Live", () => {
  it("tanpa sesi => 401 (peran demo tidak cukup)", async () => {
    await insertLiveIncident("live_a", "SELESAI_ARSIP");
    expect((await wsRoute.POST(req("/api/v1/postdisaster/live_a?mode=live", "POST"), ctx("live_a"))).status).toBe(401);
    expect((await wsRoute.POST(req("/api/v1/postdisaster/live_a?mode=live", "POST", DEMO), ctx("live_a"))).status).toBe(401);
  });

  it("insiden belum Selesai/Arsip => 409; yang sudah => 201; relawan => 403", async () => {
    await insertLiveIncident("live_aktif", "AKTIF_TERKONFIRMASI");
    await insertLiveIncident("live_selesai", "SELESAI_ARSIP");
    const headers = await liveSessionHeaders("operator_diy");
    const busy = await wsRoute.POST(req("/api/v1/postdisaster/live_aktif?mode=live", "POST", headers), ctx("live_aktif"));
    expect(busy.status).toBe(409);
    expect(await busy.json()).toMatchObject({ code: "NOT_CLOSED" });
    const done = await wsRoute.POST(req("/api/v1/postdisaster/live_selesai?mode=live", "POST", headers), ctx("live_selesai"));
    expect(done.status).toBe(201);
    const rel = await wsRoute.POST(req("/api/v1/postdisaster/live_selesai?mode=live", "POST", await liveSessionHeaders("relawan_sleman")), ctx("live_selesai"));
    expect(rel.status).toBe(403);
  });

  it("ruang kerja Live tidak muncul di arsip Simulasi; ekspor Live berwatermark DRAF · LIVE tanpa sidik jejak dunia", async () => {
    await insertLiveIncident("live_selesai", "SELESAI_ARSIP");
    const headers = await liveSessionHeaders("operator_diy");
    await wsRoute.POST(req("/api/v1/postdisaster/live_selesai?mode=live", "POST", headers), ctx("live_selesai"));
    const sim = (await (await listRoute.GET(req("/api/v1/postdisaster?mode=simulation", "GET"))).json()) as { archive: unknown[] };
    expect(sim.archive).toHaveLength(0);
    const live = (await (await listRoute.GET(req("/api/v1/postdisaster?mode=live", "GET"))).json()) as { archive: { incidentId: string }[]; dataLabel: string };
    expect(live.dataLabel).toBe("LIVE");
    expect(live.archive.map((e) => e.incidentId)).toEqual(["live_selesai"]);
    const doc = await exportRoute.GET(req("/api/v1/postdisaster/live_selesai/export?mode=live&format=docx", "GET"), ctx("live_selesai"));
    expect(doc.headers.get("x-mdis-watermark")).toBe("DRAF · LIVE");
  });

  it("audit Live masuk rantai ops dengan id pengguna pseudonim", async () => {
    await insertLiveIncident("live_selesai", "SELESAI_ARSIP");
    const headers = await liveSessionHeaders("operator_diy");
    await wsRoute.POST(req("/api/v1/postdisaster/live_selesai?mode=live", "POST", headers), ctx("live_selesai"));
    const { db } = await getReadyOpsDb();
    const res = await clientOfDb(db).execute("SELECT action, detail_json FROM audit_logs_ops WHERE action = 'postdisaster.opened'");
    expect(res.rows).toHaveLength(1);
    expect(String(res.rows[0].detail_json)).toContain("actorUserId");
  });
});

describe("N22-2 - arsip SITREP", () => {
  it("Simulasi mendaftar sitrep_reports (dengan filter); Live kosong", async () => {
    const { db } = await getReadyDb();
    await clientOfDb(db).execute({
      sql: `INSERT INTO sitrep_reports (id, sitrep_number, title, sections_json, wa_text, wa_char_count, fingerprint_ref, created_by_role, created_at_world_time)
            VALUES ('sr_1', 1, 'SITREP harian banjir Bantul', '[]', 'x', 1, 'fp', 'operator_diy', '2026-12-07T18:00:00+07:00')`,
      args: [],
    });
    const all = (await (await listRoute.GET(req("/api/v1/postdisaster?mode=simulation", "GET"))).json()) as { sitreps: { id: string; watermark: string }[] };
    expect(all.sitreps.map((s) => s.id)).toEqual(["sr_1"]);
    expect(all.sitreps[0].watermark).toBe("DRAF · SIMULASI");
    const none = (await (await listRoute.GET(req("/api/v1/postdisaster?mode=simulation&q=gempa", "GET"))).json()) as { sitreps: unknown[] };
    expect(none.sitreps).toHaveLength(0);
    const live = (await (await listRoute.GET(req("/api/v1/postdisaster?mode=live", "GET"))).json()) as { sitreps: unknown[] };
    expect(live.sitreps).toHaveLength(0);
  });
});