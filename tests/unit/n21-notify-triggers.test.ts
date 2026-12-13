/**
 * N21-4 — pemicu notifikasi (penugasan ground check, eskalasi merah ≥ 30 menit, perubahan Kelas Respons):
 * idempoten, hanya jalur Koordinasi, PCM/PRM tidak dihubungi langsung, dan tidak ada pesan nyata terkirim.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import { resolveNotifyConfig } from "@/lib/notify/config";
import { registerEndpoint } from "@/lib/notify/endpoints";
import { listOutbox } from "@/lib/notify/outbox";
import {
  notifyGroundCheckAssigned,
  notifyResponseClassChanged,
  runNotificationCycle,
  scanRedEscalations,
} from "@/lib/notify/triggers";
import { grantConsent } from "@/lib/privacy/consent";
import type { ChannelAdapter } from "@/lib/notify/types";

let ops: DbConnection;
const CONFIG = resolveNotifyConfig({});
const NOON = new Date("2026-12-13T05:00:00.000Z");
const U_BANTUL = "usr_aaaaaaaa-0a1b-4c5d-8e9f-1234567890ab";
const U_SLEMAN = "usr_bbbbbbbb-0a1b-4c5d-8e9f-1234567890ab";
const U_PCM = "usr_cccccccc-0a1b-4c5d-8e9f-1234567890ab";
const WP = (n: number) => JSON.stringify({ endpoint: `https://push.contoh.test/${n}`, keys: { p256dh: "BPkunciUji", auth: "authUji" } });

beforeEach(async () => {
  ops = createOpsDb(":memory:");
  await ensureOpsSchema(ops.client);
});
afterEach(() => ops.client.close());

async function recipient(id: string, unitLabel: string, level: "daerah" | "cabang" | "wilayah", consent: boolean, n: number) {
  await registerEndpoint(ops.db, { recipientId: id, channel: "web_push", address: WP(n), unitLabel, unitLevel: level }, NOON);
  if (consent) {
    await grantConsent(
      ops.db,
      { subjectRef: id, purpose: "notifikasi_relawan", channel: "web_push", grantedVia: "antarmuka", actorRole: "relawan_sleman" },
      NOON
    );
  }
}

async function liveIncident(id: string, opts: { level?: string; firstSeen: string; lifecycle?: string }) {
  await ops.client.execute({
    sql: `INSERT INTO live_incidents (id, title, hazard_type, province, regency, lat, lng, internal_alert_level, lifecycle_status, first_seen_at, last_seen_at, event_time)
          VALUES (?, 'Banjir uji', 'banjir', 'DI Yogyakarta', 'Kabupaten Bantul', -7.9, 110.3, ?, ?, ?, ?, ?)`,
    args: [id, opts.level ?? "awas", opts.lifecycle ?? "AKTIF_TERKONFIRMASI", opts.firstSeen, opts.firstSeen, opts.firstSeen],
  });
}

describe("N21-4 · pemicu penugasan ground check", () => {
  it("memberi tahu penerima pada unit yang ditugaskan saja; sisanya tidak", async () => {
    await recipient(U_BANTUL, "TRC MDMC PDM Bantul", "daerah", true, 1);
    await recipient(U_SLEMAN, "TRC MDMC PDM Sleman", "daerah", true, 2);
    const report = await notifyGroundCheckAssigned(ops.db, CONFIG, NOON, {
      assignmentId: "vas_1",
      assignedUnit: "TRC MDMC PDM Bantul",
      regionName: "Kabupaten Bantul",
      hazardType: "banjir",
      deadlineMinutes: 45,
    });
    expect(report).toMatchObject({ recipients: 1, enqueued: 1, duplicates: 0, held: 0, blockedPcmPrm: 0 });
    const rows = await listOutbox(ops.db, {});
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ recipientId: U_BANTUL, templateId: "ground_check_ditugaskan", kind: "permintaan_data" });
  });

  it("idempoten: pemicu yang sama dua kali tidak menambah pesan", async () => {
    await recipient(U_BANTUL, "TRC MDMC PDM Bantul", "daerah", true, 1);
    const input = { assignmentId: "vas_1", assignedUnit: "TRC MDMC PDM Bantul", regionName: "Kabupaten Bantul", hazardType: "banjir", deadlineMinutes: 45 };
    await notifyGroundCheckAssigned(ops.db, CONFIG, NOON, input);
    const second = await notifyGroundCheckAssigned(ops.db, CONFIG, new Date(NOON.getTime() + 5000), input);
    expect(second).toMatchObject({ enqueued: 0, duplicates: 1 });
    expect((await listOutbox(ops.db, {})).length).toBe(1);
  });

  it("penerima tanpa persetujuan ⇒ DITAHAN_BELUM_SETUJU dan dihitung 'held'", async () => {
    await recipient(U_BANTUL, "TRC MDMC PDM Bantul", "daerah", false, 1);
    const report = await notifyGroundCheckAssigned(ops.db, CONFIG, NOON, {
      assignmentId: "vas_1",
      assignedUnit: "TRC MDMC PDM Bantul",
      regionName: "Kabupaten Bantul",
      hazardType: "banjir",
      deadlineMinutes: 45,
    });
    expect(report).toMatchObject({ enqueued: 1, held: 1 });
    expect((await listOutbox(ops.db, {}))[0].status).toBe("DITAHAN_BELUM_SETUJU");
  });

  it("penerima PCM (cabang) pada unit yang sama tidak dihubungi langsung", async () => {
    await recipient(U_PCM, "TRC MDMC PDM Bantul", "cabang", true, 3);
    const report = await notifyGroundCheckAssigned(ops.db, CONFIG, NOON, {
      assignmentId: "vas_1",
      assignedUnit: "TRC MDMC PDM Bantul",
      regionName: "Kabupaten Bantul",
      hazardType: "banjir",
      deadlineMinutes: 45,
    });
    expect(report).toMatchObject({ recipients: 1, enqueued: 0, blockedPcmPrm: 1 });
    expect((await listOutbox(ops.db, {})).length).toBe(0);
  });

  it("parameter tidak sah (tenggat 0) ⇒ pesan ditahan, tidak ada baris", async () => {
    await recipient(U_BANTUL, "TRC MDMC PDM Bantul", "daerah", true, 1);
    const report = await notifyGroundCheckAssigned(ops.db, CONFIG, NOON, {
      assignmentId: "vas_1",
      assignedUnit: "TRC MDMC PDM Bantul",
      regionName: "Kabupaten Bantul",
      hazardType: "banjir",
      deadlineMinutes: 0,
    });
    expect(report.enqueued).toBe(0);
    expect(report.invalid).toBe(1);
  });
});

describe("N21-4 · pemicu perubahan Kelas Respons", () => {
  it("memberi tahu penerima tingkat pusat/wilayah/daerah dengan label internal; tidak ke cabang", async () => {
    await recipient(U_BANTUL, "TRC MDMC PDM Bantul", "daerah", true, 1);
    await recipient(U_SLEMAN, "MDMC PWM DIY", "wilayah", true, 2);
    await recipient(U_PCM, "PCM Kretek", "cabang", true, 3);
    const report = await notifyResponseClassChanged(ops.db, CONFIG, NOON, {
      incidentId: "live_1",
      regionName: "Kabupaten Bantul",
      responseClass: "B",
    });
    expect(report).toMatchObject({ recipients: 2, enqueued: 2 });
    const rows = await listOutbox(ops.db, {});
    expect(rows.every((r) => r.message.body.includes("Internal MDMC (usulan)"))).toBe(true);
    expect(rows.every((r) => r.kind === "peringatan")).toBe(true);
  });

  it("kelas yang sama untuk insiden yang sama tidak diulang; kelas berbeda dianggap perubahan baru", async () => {
    await recipient(U_BANTUL, "TRC MDMC PDM Bantul", "daerah", true, 1);
    const base = { incidentId: "live_1", regionName: "Kabupaten Bantul" };
    await notifyResponseClassChanged(ops.db, CONFIG, NOON, { ...base, responseClass: "B" });
    const again = await notifyResponseClassChanged(ops.db, CONFIG, NOON, { ...base, responseClass: "B" });
    expect(again).toMatchObject({ enqueued: 0, duplicates: 1 });
    const changed = await notifyResponseClassChanged(ops.db, CONFIG, NOON, { ...base, responseClass: "A" });
    expect(changed.enqueued).toBe(1);
  });
});

describe("N21-4 · pemicu eskalasi merah ≥ 30 menit", () => {
  it("insiden Awas aktif ≥ 30 menit tanpa konfirmasi/pengerahan ⇒ peringatan; durasi dihitung dari data", async () => {
    await recipient(U_BANTUL, "TRC MDMC PDM Bantul", "daerah", true, 1);
    await liveIncident("live_a", { firstSeen: "2026-12-13T04:00:00.000Z" }); // 60 menit sebelum NOON
    const report = await scanRedEscalations(ops.db, CONFIG, NOON);
    expect(report).toMatchObject({ incidents: 1, enqueued: 1 });
    const rows = await listOutbox(ops.db, {});
    expect(rows[0].message.body).toContain("60");
    expect(rows[0].message.body).toContain("Kabupaten Bantul");
  });

  it("belum 30 menit, bukan Awas, sudah tidak aktif, atau sudah ada pengerahan/konfirmasi ⇒ tidak ada pesan", async () => {
    await recipient(U_BANTUL, "TRC MDMC PDM Bantul", "daerah", true, 1);
    await liveIncident("live_baru", { firstSeen: "2026-12-13T04:45:00.000Z" }); // 15 menit
    await liveIncident("live_siaga", { firstSeen: "2026-12-13T03:00:00.000Z", level: "siaga" });
    await liveIncident("live_arsip", { firstSeen: "2026-12-13T03:00:00.000Z", lifecycle: "SELESAI_ARSIP" });
    await liveIncident("live_ditangani", { firstSeen: "2026-12-13T03:00:00.000Z" });
    await ops.client.execute({
      sql: `INSERT INTO live_incident_timeline (id, incident_id, event_type, source_name, summary, occurred_at) VALUES ('t1','live_ditangani','QRD_DISPATCHED','Unit','Pengerahan', '2026-12-13T03:30:00.000Z')`,
      args: [],
    });
    const report = await scanRedEscalations(ops.db, CONFIG, NOON);
    expect(report).toMatchObject({ incidents: 0, enqueued: 0 });
  });

  it("idempoten antar-siklus: insiden yang sama tidak diperingatkan dua kali", async () => {
    await recipient(U_BANTUL, "TRC MDMC PDM Bantul", "daerah", true, 1);
    await liveIncident("live_a", { firstSeen: "2026-12-13T04:00:00.000Z" });
    await scanRedEscalations(ops.db, CONFIG, NOON);
    const second = await scanRedEscalations(ops.db, CONFIG, new Date(NOON.getTime() + 10 * 60_000));
    expect(second).toMatchObject({ enqueued: 0, duplicates: 1 });
    expect((await listOutbox(ops.db, {})).length).toBe(1);
  });
});

describe("N21-4 · siklus lengkap (pindai + kirim) tidak pernah mengirim pesan sungguhan di tes", () => {
  it("DRY_RUN: pesan masuk kotak keluar, adapter dan fetch tidak dipanggil", async () => {
    await recipient(U_BANTUL, "TRC MDMC PDM Bantul", "daerah", true, 1);
    await liveIncident("live_a", { firstSeen: "2026-12-13T04:00:00.000Z" });
    const send = vi.fn();
    const adapter: ChannelAdapter = { channel: "web_push", send };
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const result = await runNotificationCycle(ops.db, { now: NOON, config: CONFIG, adapters: { web_push: adapter } });
    expect(result.escalation.enqueued).toBe(1);
    expect(result.dispatch).toMatchObject({ mode: "DRY_RUN", sent: 0, pending: 1 });
    expect(send).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("LIVE dengan adapter tiruan: pesan terkirim sekali; siklus kedua tidak mengirim ulang", async () => {
    await recipient(U_BANTUL, "TRC MDMC PDM Bantul", "daerah", true, 1);
    await liveIncident("live_a", { firstSeen: "2026-12-13T04:00:00.000Z" });
    const send = vi.fn(async () => ({ ok: true as const }));
    const adapter: ChannelAdapter = { channel: "web_push", send };
    const config = resolveNotifyConfig({
      MDIS_NOTIFY_MODE: "LIVE",
      MDIS_VAPID_PUBLIC_KEY: "p",
      MDIS_VAPID_PRIVATE_KEY: "q",
      MDIS_VAPID_SUBJECT: "mailto:ops@contoh.test",
    });
    await runNotificationCycle(ops.db, { now: NOON, config, adapters: { web_push: adapter } });
    await runNotificationCycle(ops.db, { now: new Date(NOON.getTime() + 60_000), config, adapters: { web_push: adapter } });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
