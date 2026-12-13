/**
 * N23-2 - pengingat tindak lanjut rapat harian lewat kotak keluar (Live saja, DRY_RUN, hanya butir DISAHKAN yang lewat
 * tenggat dan punya unit penerima; PCM/PRM diblokir; idempoten per hari; opt-in).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import { extractMeeting } from "@/lib/meeting/extract";
import { ratifyItemRow, saveMeeting } from "@/lib/meeting/store";
import { resolveNotifyConfig } from "@/lib/notify/config";
import { registerEndpoint } from "@/lib/notify/endpoints";
import { listOutbox } from "@/lib/notify/outbox";
import { renderTemplate } from "@/lib/notify/templates";
import { runNotificationCycle, scanMeetingReminders } from "@/lib/notify/triggers";
import { grantConsent } from "@/lib/privacy/consent";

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

async function meetingWith(text: string, ratifyAll = true) {
  const { items } = extractMeeting(text, "2026-12-01");
  const meetingId = "mtg_uji000000001";
  await saveMeeting(ops.db, "live", {
    meeting: { id: meetingId, title: "Rapat Harian uji", source: "tempel", textHash: "h", charCount: text.length, meetingDate: "2026-12-01", skippedCount: 0, createdByRole: "operator_diy", createdAt: NOW.toISOString() },
    items: items.map((item) => ({ ...item, id: `${meetingId}_${item.seq}` })),
  });
  if (ratifyAll) for (const item of items) await ratifyItemRow(ops.db, "live", `${meetingId}_${item.seq}`, "pimpinan_pwm", NOW.toISOString());
}

const OVERDUE = "Ketua MDMC PDM Sleman akan memverifikasi data pengungsi paling lambat besok.";

describe("N23-2 - templat pengingat tindak lanjut rapat", () => {
  it("Koordinasi `informasi`; parameter kurang => ditahan", () => {
    const out = renderTemplate("pengingat_tindak_lanjut_rapat", { meetingTitle: "Rapat Harian", actionText: "Verifikasi data", dueDate: "2026-12-02" });
    expect(out.ok && out.kind).toBe("informasi");
    if (out.ok) expect(out.body).not.toMatch(/undefined|NaN|\.\.\./);
    expect(renderTemplate("pengingat_tindak_lanjut_rapat", { meetingTitle: "Rapat" }).ok).toBe(false);
  });
});

describe("N23-2 - scanMeetingReminders", () => {
  it("mengingatkan hanya butir DISAHKAN, belum selesai, lewat tenggat, dan punya unit penerima", async () => {
    await meetingWith(`${OVERDUE} Sekretaris MDMC PWM DIY menyusun draf SITREP dalam 30 hari.`);
    await recipient(U_SLEMAN, "MDMC PDM Sleman", "daerah", 1);
    const report = await scanMeetingReminders(ops.db, CONFIG, NOW);
    expect(report).toMatchObject({ actions: 1, recipients: 1, enqueued: 1 });
    const rows = await listOutbox(ops.db, {});
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipientId: U_SLEMAN, templateId: "pengingat_tindak_lanjut_rapat", kind: "informasi" });
  });

  it("butir USULAN tidak diingatkan", async () => {
    await meetingWith(OVERDUE, false);
    await recipient(U_SLEMAN, "MDMC PDM Sleman", "daerah", 1);
    expect(await scanMeetingReminders(ops.db, CONFIG, NOW)).toMatchObject({ actions: 0, enqueued: 0 });
  });

  it("idempoten pada hari yang sama; hari berikutnya mengingatkan lagi", async () => {
    await meetingWith(OVERDUE);
    await recipient(U_SLEMAN, "MDMC PDM Sleman", "daerah", 1);
    await scanMeetingReminders(ops.db, CONFIG, NOW);
    expect(await scanMeetingReminders(ops.db, CONFIG, NOW)).toMatchObject({ enqueued: 0, duplicates: 1 });
    expect((await scanMeetingReminders(ops.db, CONFIG, new Date(NOW.getTime() + 86_400_000))).enqueued).toBe(1);
  });

  it("tanpa persetujuan => ditahan; PCM => diblokir; tidak ada pesan terkirim", async () => {
    await meetingWith(`${OVERDUE} Ketua MDMC PCM Cangkringan menyiapkan data warga paling lambat besok.`);
    await recipient(U_SLEMAN, "MDMC PDM Sleman", "daerah", 1, false);
    await recipient(U_PCM, "MDMC PCM Cangkringan", "cabang", 3);
    const report = await scanMeetingReminders(ops.db, CONFIG, NOW);
    expect(report).toMatchObject({ held: 1, blockedPcmPrm: 1 });
    const rows = await listOutbox(ops.db, {});
    expect(rows.every((row) => row.status !== "TERKIRIM")).toBe(true);
  });

  it("runNotificationCycle: meetingReminders opt-in (null bila tidak diminta)", async () => {
    await meetingWith(OVERDUE);
    await recipient(U_SLEMAN, "MDMC PDM Sleman", "daerah", 1);
    const off = await runNotificationCycle(ops.db, { now: NOW, config: CONFIG });
    expect(off.meetingReminders).toBeNull();
    const on = await runNotificationCycle(ops.db, { now: NOW, config: CONFIG, meetingReminders: true });
    expect(on.meetingReminders).toMatchObject({ actions: 1, enqueued: 1 });
  });
});
