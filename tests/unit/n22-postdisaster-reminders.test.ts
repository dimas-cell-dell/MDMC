/**
 * N22-2 - pengingat tindak lanjut AAR: jalur Koordinasi (`informasi`), hanya tindakan lewat tenggat yang punya unit
 * penerima, idempoten per hari, hormati persetujuan, PCM/PRM tidak dihubungi langsung, DRY_RUN (tidak mengirim apa pun).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import { resolveNotifyConfig } from "@/lib/notify/config";
import { registerEndpoint } from "@/lib/notify/endpoints";
import { listOutbox } from "@/lib/notify/outbox";
import { renderTemplate } from "@/lib/notify/templates";
import { runNotificationCycle, scanAarReminders } from "@/lib/notify/triggers";
import { grantConsent } from "@/lib/privacy/consent";
import { openWorkspace, saveAar } from "@/lib/postdisaster/store";

let ops: DbConnection;
const CONFIG = resolveNotifyConfig({});
const NOW = new Date("2026-12-13T05:00:00.000Z");
const U_SLEMAN = "usr_bbbbbbbb-0a1b-4c5d-8e9f-1234567890ab";
const U_PCM = "usr_cccccccc-0a1b-4c5d-8e9f-1234567890ab";
const WP = (n: number) => JSON.stringify({ endpoint: `https://push.contoh.test/${n}`, keys: { p256dh: "BPkunciUji", auth: "authUji" } });

beforeEach(async () => {
  ops = createOpsDb(":memory:");
  await ensureOpsSchema(ops.client);
});
afterEach(() => ops.client.close());

async function recipient(id: string, unitLabel: string, level: "daerah" | "cabang", n: number, consent = true) {
  await registerEndpoint(ops.db, { recipientId: id, channel: "web_push", address: WP(n), unitLabel, unitLevel: level }, NOW);
  if (consent) {
    await grantConsent(ops.db, { subjectRef: id, purpose: "notifikasi_relawan", channel: "web_push", grantedVia: "antarmuka", actorRole: "relawan_sleman" }, NOW);
  }
}

async function aarWith(incidentId: string, actions: Array<Record<string, unknown>>) {
  await openWorkspace(ops.db, "live", { incidentId, title: "Banjir uji Live", hazard: "banjir" }, "operator_diy", NOW.toISOString());
  const saved = await saveAar(ops.db, "live", incidentId, { actions }, "operator_diy", NOW.toISOString());
  if (!saved.ok) throw new Error(saved.error);
}

const OVERDUE = { text: "Perbarui peta jalur evakuasi", ownerTitle: "Koordinator Logistik", ownerUnit: "TRC MDMC PDM Sleman", dueDate: "2026-12-01" };

describe("N22-2 - templat pengingat tindak lanjut AAR", () => {
  it("Koordinasi `informasi`; parameter kurang => ditahan", () => {
    const out = renderTemplate("pengingat_tindak_lanjut_aar", { incidentTitle: "Banjir uji", actionText: "Perbarui peta", dueDate: "2026-12-01" });
    expect(out.ok && out.kind).toBe("informasi");
    if (out.ok) expect(out.body).not.toMatch(/undefined|NaN|\.\.\./);
    expect(renderTemplate("pengingat_tindak_lanjut_aar", { incidentTitle: "Banjir uji" }).ok).toBe(false);
  });
});

describe("N22-2 - scanAarReminders", () => {
  it("mengingatkan hanya tindakan lewat tenggat, belum selesai, dan punya unit penerima", async () => {
    await aarWith("live_1", [
      OVERDUE,
      { ...OVERDUE, text: "Sudah selesai", done: true },
      { ...OVERDUE, text: "Belum jatuh tempo", dueDate: "2026-12-30" },
      { ...OVERDUE, text: "Tanpa unit penerima", ownerUnit: "" },
    ]);
    await recipient(U_SLEMAN, "TRC MDMC PDM Sleman", "daerah", 1);
    const report = await scanAarReminders(ops.db, CONFIG, NOW);
    expect(report).toMatchObject({ actions: 1, recipients: 1, enqueued: 1 });
    const rows = await listOutbox(ops.db, {});
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipientId: U_SLEMAN, templateId: "pengingat_tindak_lanjut_aar", kind: "informasi" });
  });

  it("idempoten pada hari yang sama; hari berikutnya mengingatkan lagi", async () => {
    await aarWith("live_1", [OVERDUE]);
    await recipient(U_SLEMAN, "TRC MDMC PDM Sleman", "daerah", 1);
    await scanAarReminders(ops.db, CONFIG, NOW);
    expect(await scanAarReminders(ops.db, CONFIG, NOW)).toMatchObject({ enqueued: 0, duplicates: 1 });
    expect((await scanAarReminders(ops.db, CONFIG, new Date(NOW.getTime() + 86_400_000))).enqueued).toBe(1);
  });

  it("tanpa persetujuan => ditahan; PCM => diblokir; tidak ada pesan terkirim", async () => {
    await aarWith("live_1", [OVERDUE, { ...OVERDUE, text: "Untuk PCM", ownerUnit: "PCM Cangkringan" }]);
    await recipient(U_SLEMAN, "TRC MDMC PDM Sleman", "daerah", 1, false);
    await recipient(U_PCM, "PCM Cangkringan", "cabang", 3);
    const report = await scanAarReminders(ops.db, CONFIG, NOW);
    expect(report).toMatchObject({ held: 1, blockedPcmPrm: 1, enqueued: 1 });
    const rows = await listOutbox(ops.db, {});
    expect(rows.every((row) => row.status !== "TERKIRIM")).toBe(true);
  });

  it("runNotificationCycle: aarReminders opt-in (null bila tidak diminta)", async () => {
    await aarWith("live_1", [OVERDUE]);
    await recipient(U_SLEMAN, "TRC MDMC PDM Sleman", "daerah", 1);
    const off = await runNotificationCycle(ops.db, { now: NOW, config: CONFIG });
    expect(off.aarReminders).toBeNull();
    const on = await runNotificationCycle(ops.db, { now: NOW, config: CONFIG, aarReminders: true });
    expect(on.aarReminders).toMatchObject({ actions: 1, enqueued: 1 });
    expect(on.dispatch).toBeDefined();
  });
});