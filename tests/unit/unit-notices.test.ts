import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createOpsDb, ensureOpsSchema, ensureSchema, type DbConnection } from "@/db";
import { seedDatabase } from "@/db/seed";
import { orgUnits } from "@/db/schema";
import {
  forwardableChildren,
  planUnitNotices,
  type NoticeOrg,
} from "@/lib/notices/noticePlan";
import {
  createNotices,
  forwardNotice,
  listNoticesForUnit,
  markNotice,
} from "@/lib/notices/noticeStore";

/**
 * Notifikasi pengerahan QRD per unit. Aturan domain yang diuji: MDMC hanya mengirim Koordinasi (bukan Instruksi);
 * cabang/ranting (PCM/PRM) TIDAK PERNAH dihubungi langsung oleh MDMC, hanya lewat Jalur Pimpinan (PDM -> PCM -> PRM).
 */
const ORGS: readonly NoticeOrg[] = [
  { id: "pp_muhammadiyah", name: "PP Muhammadiyah", level: "pusat", orgType: "pimpinan", parentId: null },
  { id: "mdmc_pp", name: "MDMC PP", level: "pusat", orgType: "mdmc", parentId: "pp_muhammadiyah" },
  { id: "pwm_diy", name: "PWM DIY", level: "wilayah", orgType: "pimpinan", parentId: "pp_muhammadiyah" },
  { id: "mdmc_pwm_diy", name: "MDMC PWM DIY", level: "wilayah", orgType: "mdmc", parentId: "pwm_diy" },
  { id: "pdm_bantul", name: "PDM Bantul", level: "daerah", orgType: "pimpinan", parentId: "pwm_diy" },
  { id: "mdmc_pdm_bantul", name: "MDMC PDM Bantul", level: "daerah", orgType: "mdmc", parentId: "pdm_bantul" },
  { id: "pcm_pundong", name: "PCM Pundong", level: "cabang", orgType: "pimpinan", parentId: "pdm_bantul" },
  { id: "pcm_imogiri", name: "PCM Imogiri", level: "cabang", orgType: "pimpinan", parentId: "pdm_bantul" },
  { id: "prm_srihardono", name: "PRM Srihardono", level: "ranting", orgType: "pimpinan", parentId: "pcm_pundong" },
  { id: "pdm_sleman", name: "PDM Sleman", level: "daerah", orgType: "pimpinan", parentId: "pwm_diy" },
  { id: "pcm_cangkringan", name: "PCM Cangkringan", level: "cabang", orgType: "pimpinan", parentId: "pdm_sleman" },
];

describe("planUnitNotices (murni)", () => {
  it("pengerahan ke MDMC Bantul: Koordinasi ke MDMC-nya + tembusan ke Pimpinan PDM Bantul; tidak ada ke cabang/ranting", () => {
    const drafts = planUnitNotices({
      orgs: ORGS,
      fromUnitId: "mdmc_pp",
      targetLabel: "Banjir Imogiri",
      targets: [{ unitId: "mdmc_pdm_bantul", linkedOrgUnitId: "mdmc_pdm_bantul", name: "MDMC PDM Bantul" }],
    });
    expect(drafts.map((d) => `${d.channel}:${d.toUnitId}`).sort()).toEqual([
      "koordinasi:mdmc_pdm_bantul",
      "tembusan_pimpinan:pdm_bantul",
    ]);
    const levels = new Map(ORGS.map((o) => [o.id, o.level]));
    for (const draft of drafts) expect(["cabang", "ranting"]).not.toContain(levels.get(draft.toUnitId));
  });

  it("target yang terkait unit cabang/ranting dialihkan ke tembusan Pimpinan PDM induk (Jalur Pimpinan), bukan langsung", () => {
    const drafts = planUnitNotices({
      orgs: ORGS,
      fromUnitId: "mdmc_pwm_diy",
      targetLabel: "Longsor Pundong",
      targets: [{ unitId: "aset_x", linkedOrgUnitId: "pcm_pundong", name: "AUM Pundong" }],
    });
    expect(drafts).toHaveLength(1);
    expect(drafts[0].channel).toBe("tembusan_pimpinan");
    expect(drafts[0].toUnitId).toBe("pdm_bantul");
    expect(drafts[0].body).toContain("Jalur Pimpinan");
  });

  it("pengirim tidak menerima notifikasi pengerahannya sendiri; penerima ganda digabung", () => {
    const drafts = planUnitNotices({
      orgs: ORGS,
      fromUnitId: "mdmc_pdm_bantul",
      targetLabel: "Banjir",
      targets: [
        { unitId: "mdmc_pdm_bantul", linkedOrgUnitId: "mdmc_pdm_bantul", name: "MDMC PDM Bantul" },
        { unitId: "mdmc_pwm_diy", linkedOrgUnitId: "mdmc_pwm_diy", name: "MDMC PWM DIY" },
        { unitId: "aset_pwm", linkedOrgUnitId: "mdmc_pwm_diy", name: "Aset PWM" },
      ],
    });
    const keys = drafts.map((d) => `${d.channel}:${d.toUnitId}`);
    expect(keys).not.toContain("koordinasi:mdmc_pdm_bantul");
    expect(keys.filter((k) => k === "koordinasi:mdmc_pwm_diy")).toHaveLength(1);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("bahasa Koordinasi: tidak memerintah (boleh menyebut 'bukan Instruksi' sebagai penegasan)", () => {
    const drafts = planUnitNotices({
      orgs: ORGS,
      fromUnitId: "mdmc_pp",
      targetLabel: "Banjir",
      targets: [{ unitId: "mdmc_pdm_bantul", linkedOrgUnitId: "mdmc_pdm_bantul", name: "MDMC PDM Bantul" }],
    });
    for (const draft of drafts) {
      const text = `${draft.title} ${draft.body}`.toLowerCase();
      expect(text).not.toMatch(/perintah|menginstruksikan|diinstruksikan|wajib (berangkat|bergerak)/);
      for (const m of text.matchAll(/instruksi/g)) {
        expect(text.slice(Math.max(0, (m.index ?? 0) - 8), m.index)).toContain("bukan");
      }
    }
    expect(drafts.find((d) => d.channel === "koordinasi")?.body).toContain("Koordinasi");
  });

  it("forwardableChildren: hanya anak langsung bertipe pimpinan", () => {
    expect(forwardableChildren(ORGS, "pdm_bantul").map((o) => o.id).sort()).toEqual(["pcm_imogiri", "pcm_pundong"]);
    expect(forwardableChildren(ORGS, "pcm_pundong").map((o) => o.id)).toEqual(["prm_srihardono"]);
    expect(forwardableChildren(ORGS, "mdmc_pdm_bantul")).toEqual([]);
  });
});

describe("noticeStore (simDb dan opsDb terpisah)", () => {
  let sim: DbConnection;
  let ops: DbConnection;

  beforeAll(async () => {
    sim = createDb(":memory:");
    await ensureSchema(sim.client);
    await seedDatabase(sim.db);
    ops = createOpsDb(":memory:");
    await ensureOpsSchema(ops.client);
  });

  afterAll(() => {
    sim.client.close();
    ops.client.close();
  });

  const base = {
    dispatchId: "qrd_test0001",
    incidentId: null,
    fromUnitId: "mdmc_pp",
    createdAt: "2026-12-07T10:00:00+07:00",
    createdByRole: "operator_pusat",
    targetLabel: "Banjir Imogiri",
  };

  it("membuat notifikasi idempoten per (pengerahan, unit, saluran) dan membacanya per unit", async () => {
    const orgs = await sim.db.select().from(orgUnits);
    const drafts = planUnitNotices({
      orgs,
      fromUnitId: "mdmc_pp",
      targetLabel: "Banjir Imogiri",
      targets: [{ unitId: "mdmc_pdm_bantul", linkedOrgUnitId: "mdmc_pdm_bantul", name: "MDMC PDM Bantul" }],
    });
    const first = await createNotices(sim.db, "simulasi", { ...base, drafts });
    const again = await createNotices(sim.db, "simulasi", { ...base, drafts });
    expect(first).toBe(drafts.length);
    expect(again).toBe(0);

    const bantul = await listNoticesForUnit(sim.db, "simulasi", "mdmc_pdm_bantul");
    expect(bantul.unread).toBe(1);
    expect(bantul.notices[0].channel).toBe("koordinasi");
    expect(bantul.notices[0].status).toBe("baru");

    const sleman = await listNoticesForUnit(sim.db, "simulasi", "mdmc_pdm_sleman");
    expect(sleman.notices).toEqual([]);
  });

  it("hanya unit penerima yang dapat menandai dibaca/dikonfirmasi", async () => {
    const [notice] = (await listNoticesForUnit(sim.db, "simulasi", "mdmc_pdm_bantul")).notices;
    const wrong = await markNotice(sim.db, "simulasi", {
      id: notice.id, unitId: "mdmc_pdm_sleman", action: "dikonfirmasi", role: "operator_sleman", at: "2026-12-07T10:05:00+07:00",
    });
    expect(wrong.ok).toBe(false);
    const read = await markNotice(sim.db, "simulasi", {
      id: notice.id, unitId: "mdmc_pdm_bantul", action: "dibaca", role: "operator_bantul", at: "2026-12-07T10:05:00+07:00",
    });
    expect(read.ok).toBe(true);
    const ack = await markNotice(sim.db, "simulasi", {
      id: notice.id, unitId: "mdmc_pdm_bantul", action: "dikonfirmasi", role: "operator_bantul", at: "2026-12-07T10:06:00+07:00",
    });
    expect(ack.ok).toBe(true);
    const after = await listNoticesForUnit(sim.db, "simulasi", "mdmc_pdm_bantul");
    expect(after.unread).toBe(0);
    expect(after.notices[0].status).toBe("dikonfirmasi");
    expect(after.notices[0].ackByRole).toBe("operator_bantul");
  });

  it("Jalur Pimpinan: PDM meneruskan ke PCM anak langsung, lalu PCM ke PRM; bukan anak langsung ditolak", async () => {
    const orgs = await sim.db.select().from(orgUnits);
    const [tembusan] = (await listNoticesForUnit(sim.db, "simulasi", "pdm_bantul")).notices;
    expect(tembusan.channel).toBe("tembusan_pimpinan");

    const bad = await forwardNotice(sim.db, "simulasi", {
      noticeId: tembusan.id, actorUnitId: "pdm_bantul", actorRole: "pimpinan_pdm_bantul",
      toUnitIds: ["pcm_cangkringan"], at: "2026-12-07T10:10:00+07:00", orgs,
    });
    expect(bad.ok).toBe(false);

    const notOwner = await forwardNotice(sim.db, "simulasi", {
      noticeId: tembusan.id, actorUnitId: "pdm_sleman", actorRole: "pimpinan_pdm_sleman",
      toUnitIds: ["pcm_pundong"], at: "2026-12-07T10:10:00+07:00", orgs,
    });
    expect(notOwner.ok).toBe(false);

    const good = await forwardNotice(sim.db, "simulasi", {
      noticeId: tembusan.id, actorUnitId: "pdm_bantul", actorRole: "pimpinan_pdm_bantul",
      toUnitIds: ["pcm_pundong"], at: "2026-12-07T10:10:00+07:00", orgs,
    });
    expect(good.ok).toBe(true);

    const pcm = await listNoticesForUnit(sim.db, "simulasi", "pcm_pundong");
    expect(pcm.notices).toHaveLength(1);
    expect(pcm.notices[0].channel).toBe("jalur_pimpinan");
    expect(pcm.notices[0].fromUnitId).toBe("pdm_bantul");
    expect(pcm.notices[0].body).toContain("bukan Instruksi");

    const original = (await listNoticesForUnit(sim.db, "simulasi", "pdm_bantul")).notices.find((n) => n.id === tembusan.id);
    expect(original?.status).toBe("diteruskan");

    const second = await forwardNotice(sim.db, "simulasi", {
      noticeId: pcm.notices[0].id, actorUnitId: "pcm_pundong", actorRole: "pcm_cangkringan",
      toUnitIds: ["prm_srihardono"], at: "2026-12-07T10:20:00+07:00", orgs,
    });
    expect(second.ok).toBe(true);
    expect((await listNoticesForUnit(sim.db, "simulasi", "prm_srihardono")).notices).toHaveLength(1);
  });

  it("simDb dan opsDb terpisah: notifikasi Live tidak muncul di Simulasi dan sebaliknya", async () => {
    await createNotices(ops.db, "live", {
      ...base, dispatchId: "qrd_live0001", incidentId: "live_abc",
      drafts: [{ toUnitId: "mdmc_pdm_bantul", channel: "koordinasi", title: "t", body: "b" }],
    });
    expect((await listNoticesForUnit(ops.db, "live", "mdmc_pdm_bantul")).notices).toHaveLength(1);
    const simView = await listNoticesForUnit(sim.db, "simulasi", "mdmc_pdm_bantul");
    expect(simView.notices.every((n) => n.dispatchId !== "qrd_live0001")).toBe(true);
  });
});
