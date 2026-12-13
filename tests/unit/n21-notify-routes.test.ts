/**
 * N21-4 — rute notifikasi: pendaftaran dengan persetujuan eksplisit, penarikan, kotak keluar per peran, siklus manual,
 * konfigurasi publik tanpa rahasia, dan pemicu penugasan ground check. Hermetik: `:memory:`, DRY_RUN, tanpa jaringan.
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import * as configRoute from "@/app/api/v1/notifications/config/route";
import * as outboxRoute from "@/app/api/v1/notifications/outbox/route";
import * as runRoute from "@/app/api/v1/notifications/run/route";
import * as subscribeRoute from "@/app/api/v1/notifications/subscribe/route";
import { POST as assignmentsPost } from "@/app/api/v1/verification-assignments/route";
import { liveSessionHeaders, ensureTestUser } from "./helpers/liveSession";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const SAVED = { db: process.env.MDIS_DB_URL, secret: process.env.MDIS_SESSION_SECRET, ops: process.env.MDIS_OPS_DB_URL, mode: process.env.MDIS_NOTIFY_MODE };
const WP = JSON.stringify({ endpoint: "https://push.contoh.test/abc123", keys: { p256dh: "BPkunciUji", auth: "authUji" } });

function req(path: string, method: string, headers: Record<string, string> = {}, body?: unknown): NextRequest {
  return new NextRequest(`http://127.0.0.1:3000${path}`, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const SUB = "/api/v1/notifications/subscribe";

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  delete process.env.MDIS_NOTIFY_MODE;
  process.env.MDIS_SESSION_SECRET = SECRET;
  await resetGlobalDbForTests();
});

afterAll(async () => {
  await resetGlobalDbForTests();
  for (const [key, value] of [
    ["MDIS_DB_URL", SAVED.db],
    ["MDIS_SESSION_SECRET", SAVED.secret],
    ["MDIS_OPS_DB_URL", SAVED.ops],
    ["MDIS_NOTIFY_MODE", SAVED.mode],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function subscribeAs(roleId: "relawan_sleman" | "operator_bantul" | "pcm_cangkringan", body: Record<string, unknown>) {
  return subscribeRoute.POST(req(SUB, "POST", await liveSessionHeaders(roleId), body));
}

describe("N21-4 · POST /notifications/subscribe", () => {
  it("tanpa sesi ⇒ 401; header peran demo tidak cukup", async () => {
    const body = { channel: "web_push", address: WP, unitLabel: "TRC MDMC PDM Bantul", consent: true };
    expect((await subscribeRoute.POST(req(SUB, "POST", {}, body))).status).toBe(401);
    expect((await subscribeRoute.POST(req(SUB, "POST", { "x-mdis-role": "operator_bantul" }, body))).status).toBe(401);
  });

  it("tanpa persetujuan eksplisit ⇒ 422 CONSENT_REQUIRED dan tidak ada titik akhir/persetujuan tersimpan", async () => {
    const res = await subscribeAs("operator_bantul", { channel: "web_push", address: WP, unitLabel: "TRC MDMC PDM Bantul", consent: false });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ ok: false, code: "CONSENT_REQUIRED" });
    const { client } = await getReadyOpsDb();
    expect(Number((await client.execute("SELECT COUNT(*) AS n FROM notification_endpoints")).rows[0].n)).toBe(0);
    expect(Number((await client.execute("SELECT COUNT(*) AS n FROM consent_records")).rows[0].n)).toBe(0);
  });

  it("dengan persetujuan ⇒ 200; titik akhir + persetujuan tersimpan; audit memuat kanal & tingkat TANPA alamat", async () => {
    const res = await subscribeAs("operator_bantul", { channel: "web_push", address: WP, unitLabel: "TRC MDMC PDM Bantul", consent: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, channel: "web_push", unitLevel: "daerah", directFromMdmc: true });
    const { client } = await getReadyOpsDb();
    expect(Number((await client.execute("SELECT COUNT(*) AS n FROM notification_endpoints")).rows[0].n)).toBe(1);
    const consent = await client.execute("SELECT channel, withdrawn_at FROM consent_records");
    expect(consent.rows[0]).toMatchObject({ channel: "web_push", withdrawn_at: null });
    const audit = JSON.stringify((await client.execute("SELECT action, detail_json FROM audit_logs_ops")).rows);
    expect(audit).toContain("notification.endpoint_registered");
    expect(audit).not.toContain("push.contoh.test");
    expect(audit).not.toContain("p256dh");
  });

  it("tingkat organisasi diambil dari peran sesi (bukan klien); PCM terdaftar tetapi tidak dijangkau langsung", async () => {
    const res = await subscribeAs("pcm_cangkringan", { channel: "telegram", address: "123456789", unitLabel: "PCM Cangkringan", consent: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ unitLevel: "cabang", directFromMdmc: false });
  });

  it("alamat tidak sah ⇒ 422 dan persetujuan tidak tersimpan", async () => {
    const res = await subscribeAs("relawan_sleman", { channel: "telegram", address: "bukan-angka", unitLabel: "Relawan Sleman", consent: true });
    expect(res.status).toBe(422);
    const { client } = await getReadyOpsDb();
    expect(Number((await client.execute("SELECT COUNT(*) AS n FROM consent_records")).rows[0].n)).toBe(0);
  });

  it("GET menampilkan kanal akun tanpa alamat; DELETE menarik persetujuan dan menghapus alamat", async () => {
    const headers = await liveSessionHeaders("operator_bantul");
    await subscribeRoute.POST(req(SUB, "POST", headers, { channel: "telegram", address: "123456789", unitLabel: "TRC MDMC PDM Bantul", consent: true }));
    const listed = await subscribeRoute.GET(req(SUB, "GET", headers));
    const listedJson = await listed.json();
    expect(listedJson.channels).toEqual([{ channel: "telegram", unitLabel: "TRC MDMC PDM Bantul", unitLevel: "daerah" }]);
    expect(JSON.stringify(listedJson)).not.toContain("123456789");

    const removed = await subscribeRoute.DELETE(req(`${SUB}?channel=telegram`, "DELETE", headers));
    expect(removed.status).toBe(200);
    const { client } = await getReadyOpsDb();
    expect(Number((await client.execute("SELECT COUNT(*) AS n FROM notification_endpoints")).rows[0].n)).toBe(0);
    expect((await client.execute("SELECT withdrawn_at FROM consent_records")).rows[0].withdrawn_at).not.toBeNull();
    expect((await subscribeRoute.DELETE(req(`${SUB}?channel=telegram`, "DELETE", headers))).status).toBe(404);
    expect((await subscribeRoute.DELETE(req(`${SUB}?channel=sms`, "DELETE", headers))).status).toBe(422);
  });
});

describe("N21-4 · GET /notifications/outbox", () => {
  it("tanpa sesi ⇒ 401; peran MDMC melihat semua, relawan hanya miliknya; alamat tidak pernah ikut", async () => {
    expect((await outboxRoute.GET(req("/api/v1/notifications/outbox", "GET"))).status).toBe(401);

    const opHeaders = await liveSessionHeaders("operator_bantul");
    const relHeaders = await liveSessionHeaders("relawan_sleman");
    await subscribeRoute.POST(req(SUB, "POST", opHeaders, { channel: "telegram", address: "123456789", unitLabel: "TRC MDMC PDM Bantul", consent: true }));
    const relId = await ensureTestUser("relawan_sleman");
    const { db } = await getReadyOpsDb();
    const { registerEndpoint } = await import("@/lib/notify/endpoints");
    await registerEndpoint(db, { recipientId: relId, channel: "telegram", address: "987654321", unitLabel: "TRC MDMC PDM Bantul", unitLevel: "daerah" }, new Date());

    // pesan ke kedua penerima lewat pemicu penugasan
    const { notifyGroundCheckAssigned } = await import("@/lib/notify/triggers");
    const { resolveNotifyConfig } = await import("@/lib/notify/config");
    await notifyGroundCheckAssigned(db, resolveNotifyConfig({}), new Date(), {
      assignmentId: "vas_x",
      assignedUnit: "TRC MDMC PDM Bantul",
      regionName: "Kabupaten Bantul",
      hazardType: "banjir",
      deadlineMinutes: 45,
    });

    const all = await (await outboxRoute.GET(req("/api/v1/notifications/outbox", "GET", opHeaders))).json();
    expect(all.scope).toBe("semua");
    expect(all.rows.length).toBe(2);
    expect(all.mode).toBe("DRY_RUN");
    const own = await (await outboxRoute.GET(req("/api/v1/notifications/outbox", "GET", relHeaders))).json();
    expect(own.scope).toBe("milik_sendiri");
    expect(own.rows.length).toBe(1);
    expect(own.rows[0].recipientId).toBe(relId);
    const dump = JSON.stringify([all, own]);
    expect(dump).not.toContain("123456789");
    expect(dump).not.toContain("987654321");

    const held = await (await outboxRoute.GET(req("/api/v1/notifications/outbox?status=DITAHAN_BELUM_SETUJU", "GET", opHeaders))).json();
    expect(held.rows.length).toBe(1); // relawan belum memberi persetujuan
  });
});

describe("N21-4 · POST /notifications/run", () => {
  it("hanya operator/admin MDMC; DRY_RUN tidak mengirim apa pun", async () => {
    expect((await runRoute.POST(req("/api/v1/notifications/run", "POST"))).status).toBe(401);
    const denied = await runRoute.POST(req("/api/v1/notifications/run", "POST", await liveSessionHeaders("relawan_sleman")));
    expect(denied.status).toBe(403);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const ok = await runRoute.POST(req("/api/v1/notifications/run", "POST", await liveSessionHeaders("operator_diy")));
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body).toMatchObject({ ok: true, mode: "DRY_RUN" });
    expect(body.dispatch.sent).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe("N21-4 · GET /notifications/config", () => {
  it("publik, tanpa rahasia, tanpa cache", async () => {
    const saved = { ...process.env };
    process.env.MDIS_VAPID_PRIVATE_KEY = "kunci-privat-uji-rahasia";
    process.env.MDIS_TELEGRAM_BOT_TOKEN = "token-uji-rahasia";
    try {
      const res = await configRoute.GET();
      expect(res.headers.get("cache-control")).toBe("no-store");
      const text = JSON.stringify(await res.json());
      expect(text).not.toContain("rahasia");
      expect(text).toContain("DRY_RUN");
    } finally {
      process.env.MDIS_VAPID_PRIVATE_KEY = saved.MDIS_VAPID_PRIVATE_KEY;
      process.env.MDIS_TELEGRAM_BOT_TOKEN = saved.MDIS_TELEGRAM_BOT_TOKEN;
      if (saved.MDIS_VAPID_PRIVATE_KEY === undefined) delete process.env.MDIS_VAPID_PRIVATE_KEY;
      if (saved.MDIS_TELEGRAM_BOT_TOKEN === undefined) delete process.env.MDIS_TELEGRAM_BOT_TOKEN;
    }
  });
});

describe("N21-4 · pemicu pada POST /verification-assignments", () => {
  it("penugasan ground check memasukkan pesan Koordinasi ke kotak keluar penerima unit tersebut (DRY_RUN)", async () => {
    const recipientHeaders = await liveSessionHeaders("operator_bantul");
    await subscribeRoute.POST(
      req(SUB, "POST", recipientHeaders, { channel: "telegram", address: "123456789", unitLabel: "TRC MDMC PDM Bantul", consent: true })
    );
    const res = await assignmentsPost(
      req("/api/v1/verification-assignments", "POST", await liveSessionHeaders("operator_diy"), {
        incidentId: "live_uji_1",
        incidentTitle: "Banjir uji Bantul",
        regionName: "Kabupaten Bantul",
        hazardType: "banjir",
        assignedUnit: "TRC MDMC PDM Bantul",
        assigneeName: "Relawan Fiktif Satu",
        deadlineMinutes: 45,
      })
    );
    expect(res.status).toBe(201);
    const { client } = await getReadyOpsDb();
    const rows = await client.execute("SELECT status, template_id, kind, payload_json FROM notification_outbox");
    expect(rows.rows.length).toBe(1);
    expect(rows.rows[0]).toMatchObject({ status: "DIANTRIKAN", template_id: "ground_check_ditugaskan", kind: "permintaan_data" });
    const payload = String(rows.rows[0].payload_json);
    expect(payload).toContain("Koordinasi");
    expect(payload).not.toContain("Relawan Fiktif Satu"); // tanpa nama petugas di pesan
  });

  it("kegagalan notifikasi tidak menggagalkan penugasan", async () => {
    const { client } = await getReadyOpsDb();
    await client.execute("DROP TABLE notification_endpoints");
    const res = await assignmentsPost(
      req("/api/v1/verification-assignments", "POST", await liveSessionHeaders("operator_diy"), {
        incidentId: "live_uji_2",
        incidentTitle: "Banjir uji Bantul",
        regionName: "Kabupaten Bantul",
        hazardType: "banjir",
        assignedUnit: "TRC MDMC PDM Bantul",
        assigneeName: "Relawan Fiktif Dua",
      })
    );
    expect(res.status).toBe(201);
  });
});
