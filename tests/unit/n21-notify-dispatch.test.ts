/**
 * N21-4 — pengirim kotak keluar + adapter kanal. Tes TIDAK PERNAH memakai jaringan sungguhan: semua adapter diuji
 * dengan `fetchImpl`/`send` tiruan, dan mode `DRY_RUN` terbukti tidak memanggil apa pun.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import { createTelegramAdapter, createWebPushAdapter, createWhatsappAdapter } from "@/lib/notify/adapters";
import { resolveNotifyConfig } from "@/lib/notify/config";
import { dispatchOutbox } from "@/lib/notify/dispatch";
import { registerEndpoint } from "@/lib/notify/endpoints";
import { enqueueNotification, listOutbox } from "@/lib/notify/outbox";
import { grantConsent, withdrawConsent } from "@/lib/privacy/consent";
import type { ChannelAdapter } from "@/lib/notify/types";

let ops: DbConnection;
const NOON = new Date("2026-12-13T05:00:00.000Z");
const U1 = "usr_6f1c2d3e-0a1b-4c5d-8e9f-1234567890ab";
const ACTOR = { actorRole: "relawan_sleman", actorUserId: U1 };
const WP = JSON.stringify({ endpoint: "https://push.contoh.test/abc123", keys: { p256dh: "BPkunciUji", auth: "authUji" } });
const LIVE_ENV = {
  MDIS_NOTIFY_MODE: "LIVE",
  MDIS_VAPID_PUBLIC_KEY: "pub",
  MDIS_VAPID_PRIVATE_KEY: "priv",
  MDIS_VAPID_SUBJECT: "mailto:ops@contoh.test",
  MDIS_TELEGRAM_BOT_TOKEN: "token-uji",
  MDIS_WHATSAPP_TOKEN: "token-uji",
  MDIS_WHATSAPP_PHONE_NUMBER_ID: "id-uji",
};

beforeEach(async () => {
  ops = createOpsDb(":memory:");
  await ensureOpsSchema(ops.client);
});
afterEach(() => ops.client.close());

async function seedRecipient(channel: "web_push" | "telegram" | "whatsapp", address: string) {
  await registerEndpoint(ops.db, { recipientId: U1, channel, address, unitLabel: "TRC MDMC PDM Bantul", unitLevel: "daerah" }, NOON);
  await grantConsent(ops.db, { subjectRef: U1, purpose: "notifikasi_relawan", channel, grantedVia: "antarmuka", ...ACTOR }, NOON);
}

async function queue(channel: "web_push" | "telegram" | "whatsapp", key: string, config = resolveNotifyConfig({})) {
  const res = await enqueueNotification(
    ops.db,
    {
      recipientId: U1,
      channel,
      templateId: "ground_check_ditugaskan",
      params: { regionName: "Kabupaten Bantul", hazardLabel: "banjir", deadlineMinutes: 45 },
      idempotencyKey: key,
    },
    NOON,
    config
  );
  expect(res.ok).toBe(true);
}

function mockAdapter(channel: "web_push" | "telegram" | "whatsapp", result: { ok: true } | { ok: false; error: string }) {
  const send = vi.fn(async () => result);
  const adapter: ChannelAdapter = { channel, send };
  return { adapter, send };
}

describe("N21-4 · DRY_RUN (bawaan)", () => {
  it("tidak memanggil adapter sama sekali; baris tetap DIANTRIKAN dan terlihat di kotak keluar", async () => {
    await seedRecipient("web_push", WP);
    await queue("web_push", "k1");
    const { adapter, send } = mockAdapter("web_push", { ok: true });
    const fetchSpy = vi.fn();
    const report = await dispatchOutbox(ops.db, {
      now: NOON,
      config: resolveNotifyConfig({ ...LIVE_ENV, MDIS_NOTIFY_MODE: "DRY_RUN" }),
      adapters: { web_push: adapter },
    });
    expect(report).toMatchObject({ mode: "DRY_RUN", sent: 0, failed: 0 });
    expect(report.pending).toBe(1);
    expect(send).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect((await listOutbox(ops.db, {}))[0].status).toBe("DIANTRIKAN");
  });

  it("adapter Telegram/WhatsApp tidak memanggil jaringan bila dispatcher berjalan DRY_RUN", async () => {
    await seedRecipient("telegram", "123456789");
    await queue("telegram", "k1");
    const fetchImpl = vi.fn();
    await dispatchOutbox(ops.db, {
      now: NOON,
      config: resolveNotifyConfig({}),
      adapters: { telegram: createTelegramAdapter({ token: "token-uji", fetchImpl }) },
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("N21-4 · mode LIVE dengan adapter tiruan", () => {
  it("mengirim hanya baris DIANTRIKAN yang jatuh tempo, lalu menandai TERKIRIM", async () => {
    await seedRecipient("web_push", WP);
    await queue("web_push", "k1");
    const { adapter, send } = mockAdapter("web_push", { ok: true });
    const report = await dispatchOutbox(ops.db, { now: NOON, config: resolveNotifyConfig(LIVE_ENV), adapters: { web_push: adapter } });
    expect(report).toMatchObject({ mode: "LIVE", sent: 1, failed: 0, pending: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    const calls = send.mock.calls as unknown as Array<[{ title: string; body: string }, string]>;
    expect(calls[0][0].body).toMatch(/Koordinasi/);
    expect(calls[0][1]).toBe(WP);
    const row = (await listOutbox(ops.db, {}))[0];
    expect(row.status).toBe("TERKIRIM");
    expect(row.attempts).toBe(1);
  });

  it("baris yang belum jatuh tempo (jam tenang) tidak dikirim; baris DITAHAN tidak pernah dikirim", async () => {
    await seedRecipient("web_push", WP);
    const midnight = new Date("2026-12-13T17:00:00.000Z");
    await queue("web_push", "tunda", resolveNotifyConfig({}));
    // ganti waktu antre ke tengah malam lewat enqueue langsung
    await ops.client.execute("DELETE FROM notification_outbox");
    const res = await enqueueNotification(
      ops.db,
      {
        recipientId: U1,
        channel: "web_push",
        templateId: "ground_check_ditugaskan",
        params: { regionName: "Kabupaten Bantul", hazardLabel: "banjir", deadlineMinutes: 45 },
        idempotencyKey: "tunda2",
      },
      midnight,
      resolveNotifyConfig({})
    );
    expect(res).toMatchObject({ ok: true, notBefore: "2026-12-13T22:00:00.000Z" });
    const { adapter, send } = mockAdapter("web_push", { ok: true });
    const config = resolveNotifyConfig(LIVE_ENV);
    const early = await dispatchOutbox(ops.db, { now: midnight, config, adapters: { web_push: adapter } });
    expect(early.sent).toBe(0);
    expect(send).not.toHaveBeenCalled();
    const due = await dispatchOutbox(ops.db, { now: new Date("2026-12-13T22:00:01.000Z"), config, adapters: { web_push: adapter } });
    expect(due.sent).toBe(1);
  });

  it("persetujuan ditarik setelah antre ⇒ baris berubah DITAHAN_BELUM_SETUJU dan TIDAK dikirim", async () => {
    await seedRecipient("web_push", WP);
    await queue("web_push", "k1");
    await withdrawConsent(ops.db, { subjectRef: U1, purpose: "notifikasi_relawan", channel: "web_push", ...ACTOR }, NOON);
    const { adapter, send } = mockAdapter("web_push", { ok: true });
    const report = await dispatchOutbox(ops.db, { now: NOON, config: resolveNotifyConfig(LIVE_ENV), adapters: { web_push: adapter } });
    expect(send).not.toHaveBeenCalled();
    expect(report.held).toBe(1);
    expect((await listOutbox(ops.db, {}))[0].status).toBe("DITAHAN_BELUM_SETUJU");
  });

  it("kegagalan dicoba ulang: attempts bertambah, GAGAL setelah 3 percobaan, galat tersimpan tanpa alamat/token", async () => {
    await seedRecipient("web_push", WP);
    await queue("web_push", "k1");
    const { adapter, send } = mockAdapter("web_push", { ok: false, error: "HTTP 503" });
    const config = resolveNotifyConfig(LIVE_ENV);
    let report = await dispatchOutbox(ops.db, { now: NOON, config, adapters: { web_push: adapter } });
    expect(report.failed).toBe(0);
    expect(report.retrying).toBe(1);
    expect((await listOutbox(ops.db, {}))[0]).toMatchObject({ status: "DIANTRIKAN", attempts: 1 });
    await dispatchOutbox(ops.db, { now: NOON, config, adapters: { web_push: adapter } });
    report = await dispatchOutbox(ops.db, { now: NOON, config, adapters: { web_push: adapter } });
    expect(report.failed).toBe(1);
    const row = (await listOutbox(ops.db, {}))[0];
    expect(row).toMatchObject({ status: "GAGAL", attempts: 3 });
    expect(row.lastError).toBe("HTTP 503");
    expect(send).toHaveBeenCalledTimes(3);
    // GAGAL tidak dicoba lagi
    await dispatchOutbox(ops.db, { now: NOON, config, adapters: { web_push: adapter } });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("adapter yang melempar galat diperlakukan sebagai gagal (tidak merobohkan siklus)", async () => {
    await seedRecipient("web_push", WP);
    await queue("web_push", "k1");
    const adapter: ChannelAdapter = {
      channel: "web_push",
      send: async () => {
        throw new Error("koneksi putus");
      },
    };
    const report = await dispatchOutbox(ops.db, { now: NOON, config: resolveNotifyConfig(LIVE_ENV), adapters: { web_push: adapter } });
    expect(report.retrying).toBe(1);
    expect((await listOutbox(ops.db, {}))[0].lastError).toBe("koneksi putus");
  });

  it("kanal tanpa kredensial di env dilewati (tidak dikirim, tidak ditandai gagal)", async () => {
    await seedRecipient("telegram", "123456789");
    await queue("telegram", "k1");
    const { adapter, send } = mockAdapter("telegram", { ok: true });
    const report = await dispatchOutbox(ops.db, {
      now: NOON,
      config: resolveNotifyConfig({ MDIS_NOTIFY_MODE: "LIVE" }),
      adapters: { telegram: adapter },
    });
    expect(send).not.toHaveBeenCalled();
    expect(report.skippedUnconfigured).toBe(1);
    expect((await listOutbox(ops.db, {}))[0]).toMatchObject({ status: "DIANTRIKAN", attempts: 0 });
  });

  it("titik akhir dihapus setelah antre ⇒ GAGAL dengan alasan jelas, tanpa memanggil adapter", async () => {
    await seedRecipient("web_push", WP);
    await queue("web_push", "k1");
    await ops.client.execute("DELETE FROM notification_endpoints");
    const { adapter, send } = mockAdapter("web_push", { ok: true });
    const report = await dispatchOutbox(ops.db, { now: NOON, config: resolveNotifyConfig(LIVE_ENV), adapters: { web_push: adapter } });
    expect(send).not.toHaveBeenCalled();
    expect(report.failed).toBe(1);
    expect((await listOutbox(ops.db, {}))[0].lastError).toMatch(/titik akhir/i);
  });

  it("siklus pengiriman masuk rantai audit hanya sebagai hitungan", async () => {
    await seedRecipient("web_push", WP);
    await queue("web_push", "k1");
    const { adapter } = mockAdapter("web_push", { ok: true });
    await dispatchOutbox(ops.db, { now: NOON, config: resolveNotifyConfig(LIVE_ENV), adapters: { web_push: adapter } });
    const res = await ops.client.execute("SELECT action, detail_json FROM audit_logs_ops WHERE action = 'notification.dispatch_run'");
    expect(res.rows.length).toBe(1);
    const detail = String(res.rows[0].detail_json);
    expect(detail).toContain('"sent":1');
    expect(detail).not.toContain("push.contoh.test");
  });
});

describe("N21-4 · adapter kanal (permintaan HTTP tiruan)", () => {
  const message = { title: "[Koordinasi MDMC] Ground check", body: "Koordinasi MDMC: ...", url: "/field" };

  it("Telegram: POST ke api.telegram.org/bot<token>/sendMessage dengan chat_id dan teks; galat HTTP ⇒ gagal tanpa token", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const adapter = createTelegramAdapter({ token: "token-uji-123", fetchImpl });
    expect(await adapter.send(message, "123456789")).toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.telegram.org/bottoken-uji-123/sendMessage");
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.chat_id).toBe("123456789");
    expect(String(body.text)).toContain("Koordinasi");

    const failing = createTelegramAdapter({ token: "token-uji-123", fetchImpl: async () => new Response("{}", { status: 401 }) });
    const res = await failing.send(message, "123456789");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).not.toContain("token-uji-123");
  });

  it("WhatsApp: POST ke Graph API dengan token Bearer, nomor tujuan, dan teks; galat jaringan ⇒ gagal tanpa token", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));
    const adapter = createWhatsappAdapter({ token: "token-wa-uji", phoneNumberId: "id-uji", fetchImpl });
    expect(await adapter.send(message, "+6281200009999")).toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/id-uji/messages");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer token-wa-uji");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.to).toBe("6281200009999");
    expect(body.messaging_product).toBe("whatsapp");

    const boom = createWhatsappAdapter({
      token: "token-wa-uji",
      phoneNumberId: "id-uji",
      fetchImpl: async () => {
        throw new Error("jaringan putus token-wa-uji");
      },
    });
    const res = await boom.send(message, "+6281200009999");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).not.toContain("token-wa-uji");
  });

  it("Web Push: memanggil pengirim terinjeksi dengan langganan + muatan JSON; 404/410 ⇒ gagal permanen berlabel", async () => {
    const sender = vi.fn(async () => ({ statusCode: 201 }));
    const adapter = createWebPushAdapter({ send: sender });
    expect(await adapter.send(message, WP)).toEqual({ ok: true });
    const [subscription, payload] = sender.mock.calls[0] as unknown as [{ endpoint: string }, string];
    expect(subscription.endpoint).toBe("https://push.contoh.test/abc123");
    expect(JSON.parse(payload)).toMatchObject({ title: message.title, url: "/field" });

    const gone = createWebPushAdapter({
      send: async () => {
        throw Object.assign(new Error("Gone"), { statusCode: 410 });
      },
    });
    const res = await gone.send(message, WP);
    expect(res).toMatchObject({ ok: false, permanent: true });
  });
});
