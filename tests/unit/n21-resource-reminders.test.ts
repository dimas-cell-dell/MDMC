/**
 * N21-5 - pengingat pembaruan registri sumber daya: hanya jalur Koordinasi (`permintaan_data`), idempoten per hari,
 * hormati persetujuan, PCM/PRM tidak dihubungi langsung, dan tidak ada pesan nyata terkirim (DRY_RUN).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import { exportOpsBackup } from "@/db/opsBackup";
import { resolveNotifyConfig } from "@/lib/notify/config";
import { registerEndpoint } from "@/lib/notify/endpoints";
import { listOutbox } from "@/lib/notify/outbox";
import { renderTemplate } from "@/lib/notify/templates";
import { runNotificationCycle, scanResourceReminders } from "@/lib/notify/triggers";
import { grantConsent } from "@/lib/privacy/consent";
import { upsertResource } from "@/lib/resources/registry";

let ops: DbConnection;
const CONFIG = resolveNotifyConfig({});
const NOW = new Date("2026-12-13T05:00:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const ACTOR = { userId: "usr_aaaaaaaa-0a1b-4c5d-8e9f-1234567890ab", roleId: "operator_sleman" };
const U_SLEMAN = "usr_bbbbbbbb-0a1b-4c5d-8e9f-1234567890ab";
const U_PCM = "usr_cccccccc-0a1b-4c5d-8e9f-1234567890ab";
const UNIT_NAMES = new Map([
  ["mdmc_pdm_sleman", "TRC MDMC PDM Sleman"],
  ["mdmc_pdm_bantul", "TRC MDMC PDM Bantul"],
  ["pcm_cangkringan", "PCM Cangkringan"],
]);
const WP = (n: number) => JSON.stringify({ endpoint: `https://push.contoh.test/${n}`, keys: { p256dh: "BPkunciUji", auth: "authUji" } });

beforeEach(async () => {
  ops = createOpsDb(":memory:");
  await ensureOpsSchema(ops.client);
});
afterEach(() => ops.client.close());

async function recipient(id: string, unitLabel: string, level: "daerah" | "cabang", n: number, consent = true) {
  await registerEndpoint(ops.db, { recipientId: id, channel: "web_push", address: WP(n), unitLabel, unitLevel: level }, NOW);
  if (consent) {
    await grantConsent(
      ops.db,
      { subjectRef: id, purpose: "notifikasi_relawan", channel: "web_push", grantedVia: "antarmuka", actorRole: "relawan_sleman" },
      NOW
    );
  }
}

describe("N21-5 - templat pengingat", () => {
  it("merender Koordinasi (permintaan_data) tanpa kata perintah dan tanpa angka tertinggal tak terisi", () => {
    const out = renderTemplate("pengingat_sumber_daya", { unitName: "TRC MDMC PDM Sleman", hoursSinceUpdate: 50, staleHours: 72 });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.kind).toBe("permintaan_data");
    expect(out.body).toContain("TRC MDMC PDM Sleman");
    expect(out.body).toContain("50 jam");
    expect(out.body).toContain("72 jam");
    expect(out.body).not.toMatch(/undefined|NaN|\.\.\./);
  });

  it("tanpa nama unit => ditahan (bukan placeholder kosong)", () => {
    expect(renderTemplate("pengingat_sumber_daya", { hoursSinceUpdate: 50, staleHours: 72 }).ok).toBe(false);
  });
});

describe("N21-5 - scanResourceReminders", () => {
  const OPTIONS = { staleHours: 72, unitNames: UNIT_NAMES };

  it("mengingatkan unit yang entri terbarunya >= 48 jam; unit segar tidak diingatkan", async () => {
    await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 20, status: "tersedia" }, ACTOR, hoursAgo(50));
    await upsertResource(ops.db, { unitId: "mdmc_pdm_bantul", kind: "relawan", qty: 9, status: "tersedia" }, ACTOR, hoursAgo(5));
    await recipient(U_SLEMAN, "TRC MDMC PDM Sleman", "daerah", 1);
    const report = await scanResourceReminders(ops.db, CONFIG, NOW, OPTIONS);
    expect(report).toMatchObject({ units: 1, recipients: 1, enqueued: 1, duplicates: 0, held: 0 });
    const rows = await listOutbox(ops.db, {});
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipientId: U_SLEMAN, templateId: "pengingat_sumber_daya", kind: "permintaan_data" });
  });

  it("entri terbaru unit menentukan: satu entri segar membuat unit tidak diingatkan", async () => {
    await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 20, status: "tersedia" }, ACTOR, hoursAgo(60));
    await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "perahu", qty: 2, status: "tersedia" }, ACTOR, hoursAgo(2));
    await recipient(U_SLEMAN, "TRC MDMC PDM Sleman", "daerah", 1);
    expect((await scanResourceReminders(ops.db, CONFIG, NOW, OPTIONS)).units).toBe(0);
  });

  it("idempoten pada hari yang sama; hari berikutnya mengingatkan lagi", async () => {
    await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 20, status: "tersedia" }, ACTOR, hoursAgo(50));
    await recipient(U_SLEMAN, "TRC MDMC PDM Sleman", "daerah", 1);
    await scanResourceReminders(ops.db, CONFIG, NOW, OPTIONS);
    const again = await scanResourceReminders(ops.db, CONFIG, NOW, OPTIONS);
    expect(again).toMatchObject({ enqueued: 0, duplicates: 1 });
    expect((await listOutbox(ops.db, {})).length).toBe(1);
    const tomorrow = new Date(NOW.getTime() + 24 * 3_600_000);
    expect((await scanResourceReminders(ops.db, CONFIG, tomorrow, OPTIONS)).enqueued).toBe(1);
  });

  it("tanpa persetujuan aktif => ditahan, bukan terkirim", async () => {
    await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 20, status: "tersedia" }, ACTOR, hoursAgo(50));
    await recipient(U_SLEMAN, "TRC MDMC PDM Sleman", "daerah", 1, false);
    const report = await scanResourceReminders(ops.db, CONFIG, NOW, OPTIONS);
    expect(report.held).toBe(1);
    expect((await listOutbox(ops.db, {}))[0].status).toBe("DITAHAN_BELUM_SETUJU");
  });

  it("penerima tingkat cabang (PCM) tidak dihubungi langsung", async () => {
    await upsertResource(ops.db, { unitId: "pcm_cangkringan", kind: "relawan", qty: 4, status: "tersedia" }, ACTOR, hoursAgo(60));
    await recipient(U_PCM, "PCM Cangkringan", "cabang", 3);
    const report = await scanResourceReminders(ops.db, CONFIG, NOW, OPTIONS);
    expect(report.blockedPcmPrm).toBe(1);
    expect(report.enqueued).toBe(0);
    expect((await listOutbox(ops.db, {})).length).toBe(0);
  });

  it("runNotificationCycle menyertakan pengingat bila diminta, dan DRY_RUN tidak mengirim apa pun", async () => {
    await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 20, status: "tersedia" }, ACTOR, hoursAgo(50));
    await recipient(U_SLEMAN, "TRC MDMC PDM Sleman", "daerah", 1);
    const without = await runNotificationCycle(ops.db, { now: NOW, config: CONFIG });
    expect(without.reminders).toBeNull();
    const withRem = await runNotificationCycle(ops.db, { now: NOW, config: CONFIG, resourceReminders: OPTIONS });
    expect(withRem.reminders).toMatchObject({ units: 1, enqueued: 1 });
    expect(withRem.dispatch.sent).toBe(0);
  });
});

describe("N21-5 - cadangan", () => {
  it("resource_registry ikut cadangan (data kerja unit, bukan tabel volatil) dan tanpa nama orang", async () => {
    await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 20, status: "tersedia" }, ACTOR, hoursAgo(1));
    const backup = await exportOpsBackup(ops.client, NOW.toISOString());
    expect(Object.keys(backup.tables)).toContain("resource_registry");
    expect(backup.tables.resource_registry.rows.length).toBe(1);
  });
});
