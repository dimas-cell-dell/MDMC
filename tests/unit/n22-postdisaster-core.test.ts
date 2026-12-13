/**
 * N22-2 - inti fase pascabencana: validasi penanggung jawab = jabatan, tindakan AAR, tenggat, pemulihan (biaya null != 0),
 * arsip/filter, dan pemisahan tabel Simulasi vs Live. Hermetik (`:memory:`).
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { resetWorld } from "@/lib/world/clock";
import { clientOfDb } from "@/lib/audit/opsAudit";
import {
  getAar,
  isValidOwnerTitle,
  listRecovery,
  openWorkspace,
  overdueActions,
  parseActions,
  saveAar,
  summarizeWorkspace,
  upsertRecovery,
} from "@/lib/postdisaster/store";
import { filterArchive, type ArchiveEntry } from "@/lib/postdisaster/service";

const SAVED = { db: process.env.MDIS_DB_URL, ops: process.env.MDIS_OPS_DB_URL };
const META = { incidentId: "sim_inc_uji", title: "Banjir uji", hazard: "banjir" };
const NOW = "2026-12-07T22:00:00.000Z";

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  await resetGlobalDbForTests();
});

afterAll(async () => {
  await resetGlobalDbForTests();
  if (SAVED.db === undefined) delete process.env.MDIS_DB_URL;
  else process.env.MDIS_DB_URL = SAVED.db;
  if (SAVED.ops === undefined) delete process.env.MDIS_OPS_DB_URL;
  else process.env.MDIS_OPS_DB_URL = SAVED.ops;
});

describe("N22-2 - penanggung jawab harus jabatan", () => {
  it("menerima jabatan/unit dan menolak nama orang", () => {
    expect(isValidOwnerTitle("Ketua MDMC PDM Sleman")).toBe(true);
    expect(isValidOwnerTitle("Koordinator Logistik")).toBe(true);
    expect(isValidOwnerTitle("Budi Santoso")).toBe(false);
    expect(isValidOwnerTitle("")).toBe(false);
    expect(isValidOwnerTitle("Ab")).toBe(false);
  });

  it("parseActions: nama orang => galat; tanggal tidak sah => galat; maksimal 30 tindakan", () => {
    const ok = { text: "Perbarui peta jalur evakuasi", ownerTitle: "Koordinator Logistik", dueDate: "2026-12-20" };
    expect(parseActions([ok]).ok).toBe(true);
    expect(parseActions([{ ...ok, ownerTitle: "Budi Santoso" }])).toMatchObject({ ok: false });
    expect(parseActions([{ ...ok, dueDate: "2026-02-31" }])).toMatchObject({ ok: false });
    expect(parseActions([{ ...ok, dueDate: "besok" }])).toMatchObject({ ok: false });
    expect(parseActions(Array.from({ length: 31 }, () => ok))).toMatchObject({ ok: false });
    expect(parseActions("bukan larik")).toMatchObject({ ok: false });
  });

  it("overdueActions: hanya yang belum selesai dan lewat tenggat", () => {
    const parsed = parseActions([
      { text: "Tindakan lewat", ownerTitle: "Tim Asesmen", dueDate: "2026-12-01" },
      { text: "Tindakan selesai", ownerTitle: "Tim Asesmen", dueDate: "2026-12-01", done: true },
      { text: "Tindakan masih jauh", ownerTitle: "Tim Asesmen", dueDate: "2026-12-30" },
      { text: "Tepat hari ini", ownerTitle: "Tim Asesmen", dueDate: "2026-12-07" },
    ]);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(overdueActions(parsed.value, "2026-12-07").map((a) => a.text)).toEqual(["Tindakan lewat"]);
  });
});

describe("N22-2 - penyimpanan ruang kerja", () => {
  it("openWorkspace idempoten: pemanggilan kedua tidak menimpa isi", async () => {
    const { db } = await getReadyDb();
    const first = await openWorkspace(db, "simulation", META, "operator_diy", NOW);
    expect(first.created).toBe(true);
    await saveAar(db, "simulation", META.incidentId, { planned: "Rencana A" }, "operator_diy", NOW);
    const second = await openWorkspace(db, "simulation", META, "operator_diy", NOW);
    expect(second.created).toBe(false);
    expect(second.record.planned).toBe("Rencana A");
  });

  it("saveAar menolak teks >2000 karakter dan ruang kerja yang belum dibuka", async () => {
    const { db } = await getReadyDb();
    expect(await saveAar(db, "simulation", "tidak_ada", { planned: "x" }, "operator_diy", NOW)).toMatchObject({ ok: false });
    await openWorkspace(db, "simulation", META, "operator_diy", NOW);
    expect(await saveAar(db, "simulation", META.incidentId, { gap: "x".repeat(2001) }, "operator_diy", NOW)).toMatchObject({ ok: false });
  });

  it("pemulihan: biaya kosong tersimpan null (bukan 0); biaya negatif/pecahan/rekening ditolak", async () => {
    const { db } = await getReadyDb();
    await openWorkspace(db, "simulation", META, "operator_diy", NOW);
    const noCost = await upsertRecovery(db, "simulation", META.incidentId, { category: "hunian", description: "Hunian sementara 20 KK" }, "operator_diy", NOW);
    expect(noCost.ok && noCost.value.estimatedCostIdr).toBeNull();
    const zero = await upsertRecovery(db, "simulation", META.incidentId, { category: "sanitasi", description: "Jamban darurat", estimatedCostIdr: 0 }, "operator_diy", NOW);
    expect(zero.ok && zero.value.estimatedCostIdr).toBe(0);
    for (const bad of [-1, 1.5, 10 ** 13]) {
      expect(await upsertRecovery(db, "simulation", META.incidentId, { category: "sanitasi", description: "Uji biaya", estimatedCostIdr: bad }, "operator_diy", NOW)).toMatchObject({ ok: false });
    }
    expect(await upsertRecovery(db, "simulation", META.incidentId, { category: "hunian", description: "Uji rujukan", lazismuReference: "rek 1234567890123" }, "operator_diy", NOW)).toMatchObject({ ok: false });
    expect(await upsertRecovery(db, "simulation", META.incidentId, { category: "lainnya", description: "Kategori tidak sah" }, "operator_diy", NOW)).toMatchObject({ ok: false });
  });

  it("pemulihan: pembaruan butir mengubah status; ringkasan menghitung selesai", async () => {
    const { db } = await getReadyDb();
    await openWorkspace(db, "simulation", META, "operator_diy", NOW);
    const created = await upsertRecovery(db, "simulation", META.incidentId, { category: "sekolah", description: "Perbaikan atap sekolah" }, "operator_diy", NOW);
    if (!created.ok) throw new Error(created.error);
    const updated = await upsertRecovery(db, "simulation", META.incidentId, { id: created.value.id, category: "sekolah", description: "Perbaikan atap sekolah", status: "selesai" }, "operator_diy", NOW);
    expect(updated.ok && updated.value.status).toBe("selesai");
    const aar = (await getAar(db, "simulation", META.incidentId))!;
    const summary = summarizeWorkspace(aar, await listRecovery(db, "simulation", META.incidentId), "2026-12-07");
    expect(summary).toMatchObject({ recoveryTotal: 1, recoveryDone: 1, actionsTotal: 0 });
  });

  it("tabel Live (ops) terpisah dari tabel Simulasi (sim)", async () => {
    const { db: sim } = await getReadyDb();
    const { db: ops } = await getReadyOpsDb();
    await openWorkspace(ops, "live", { incidentId: "live_1", title: "Banjir Live", hazard: "banjir" }, "operator_diy", NOW);
    expect(await getAar(sim, "simulation", "live_1")).toBeNull();
    expect(await getAar(ops, "live", "live_1")).not.toBeNull();
    const simTables = await clientOfDb(sim).execute("SELECT name FROM sqlite_master WHERE name LIKE 'live_aar'");
    expect(simTables.rows.length).toBe(0);
  });
});

describe("N22-2 - arsip dan isolasi dunia", () => {
  const entries: ArchiveEntry[] = [
    { incidentId: "a", title: "Banjir Sungai Opak", hazard: "banjir", closedAt: "2026-12-01T10:00:00.000Z", updatedAt: "x", summary: { actionsTotal: 0, actionsOpen: 0, actionsOverdue: 0, recoveryTotal: 0, recoveryDone: 0 } },
    { incidentId: "b", title: "Longsor Kulon Progo", hazard: "longsor", closedAt: "2026-12-05T10:00:00.000Z", updatedAt: "x", summary: { actionsTotal: 0, actionsOpen: 0, actionsOverdue: 0, recoveryTotal: 0, recoveryDone: 0 } },
  ];

  it("filterArchive: teks, jenis bahaya, dan rentang tanggal", () => {
    expect(filterArchive(entries, { q: "opak" }).map((e) => e.incidentId)).toEqual(["a"]);
    expect(filterArchive(entries, { hazard: "longsor" }).map((e) => e.incidentId)).toEqual(["b"]);
    expect(filterArchive(entries, { from: "2026-12-03" }).map((e) => e.incidentId)).toEqual(["b"]);
    expect(filterArchive(entries, { to: "2026-12-02" }).map((e) => e.incidentId)).toEqual(["a"]);
    expect(filterArchive(entries, { hazard: "all" })).toHaveLength(2);
    expect(filterArchive(entries, { q: "tidak ada" })).toHaveLength(0);
  });

  it("resetWorld mengosongkan sim_aar/sim_recovery dan sidik jejak tetap baseline (2 putaran)", async () => {
    const { db } = await getReadyDb();
    const fingerprints: string[] = [];
    for (let round = 0; round < 2; round += 1) {
      await seedDatabase(db);
      await openWorkspace(db, "simulation", META, "operator_diy", NOW);
      await upsertRecovery(db, "simulation", META.incidentId, { category: "hunian", description: "Hunian sementara" }, "operator_diy", NOW);
      await resetWorld(db, 2026);
      expect(await getAar(db, "simulation", META.incidentId)).toBeNull();
      expect(await listRecovery(db, "simulation")).toHaveLength(0);
      fingerprints.push((await computeFingerprint(db)).fingerprint);
    }
    expect(fingerprints[1]).toBe(fingerprints[0]);
  });

  it("menulis ruang kerja tidak menambah world_events", async () => {
    const { db } = await getReadyDb();
    await seedDatabase(db);
    const before = (await computeFingerprint(db)).eventCount;
    await openWorkspace(db, "simulation", META, "operator_diy", NOW);
    await saveAar(db, "simulation", META.incidentId, { planned: "Rencana" }, "operator_diy", NOW);
    expect((await computeFingerprint(db)).eventCount).toBe(before);
  });
});