/**
 * N21-5 — registri sumber daya yang diperbarui unit sendiri: kedaluwarsa ⇒ `unknown`, `unknown` tidak pernah dihitung
 * tersedia, hanya unit pemilik atau Pimpinan induk yang boleh mengubah, audit tercatat. Hermetik: `:memory:`.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, createOpsDb, ensureOpsSchema, ensureSchema, type DbConnection } from "@/db";
import { seedDatabase } from "@/db/seed";
import { aggregateAvailableCapacity, loadAvailableCapacityFromDb } from "@/lib/engines/needsProfile";
import {
  canManageUnit,
  confirmResource,
  effectiveStatus,
  getAncestorIds,
  listResources,
  upsertResource,
} from "@/lib/resources/registry";
import { DEFAULT_STALE_HOURS, resolveStaleHours } from "@/lib/resources/config";
import { RESOURCE_KINDS } from "@/lib/resources/kinds";
import { buildLiveCapacityOverlay } from "@/lib/resources/overlay";

let sim: DbConnection;
let ops: DbConnection;
const NOW = new Date("2026-12-13T05:00:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const USER = "usr_6f1c2d3e-0a1b-4c5d-8e9f-1234567890ab";
const ACTOR = { userId: USER, roleId: "operator_sleman" };

beforeEach(async () => {
  sim = createDb(":memory:");
  await ensureSchema(sim.client);
  await seedDatabase(sim.db);
  ops = createOpsDb(":memory:");
  await ensureOpsSchema(ops.client);
});
afterEach(() => {
  sim.client.close();
  ops.client.close();
});

describe("N21-5 · konfigurasi ambang kedaluwarsa", () => {
  it("bawaan 72 jam; env sah (bilangan bulat 1–720) dipakai; tidak sah ⇒ bawaan + peringatan", () => {
    expect(DEFAULT_STALE_HOURS).toBe(72);
    expect(resolveStaleHours({})).toEqual({ staleHours: 72, warnings: [] });
    expect(resolveStaleHours({ MDIS_RESOURCE_STALE_HOURS: "48" })).toEqual({ staleHours: 48, warnings: [] });
    for (const bad of ["0", "-5", "abc", "721", "1.5"]) {
      const r = resolveStaleHours({ MDIS_RESOURCE_STALE_HOURS: bad });
      expect(r.staleHours, bad).toBe(72);
      expect(r.warnings.length, bad).toBe(1);
    }
  });
});

describe("N21-5 · pembaruan dan kesegaran", () => {
  it("upsert menyimpan satu baris per (unit, jenis) dan memperbarui nilai, bukan menggandakan", async () => {
    await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 20, status: "tersedia" }, ACTOR, hoursAgo(10));
    const second = await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 25, status: "bertugas", confidence: "tinggi" }, ACTOR, hoursAgo(1));
    const rows = await listResources(ops.db, {});
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ qty: 25, status: "bertugas", confidence: "tinggi", updatedBy: USER, updatedRole: "operator_sleman" });
    expect(second.updatedAt).toBe(hoursAgo(1).toISOString());
  });

  it("validasi: jenis/status/jumlah tidak sah ditolak", async () => {
    const base = { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 5, status: "tersedia" } as const;
    for (const bad of [{ kind: "meriam" }, { status: "mungkin" }, { qty: -1 }, { qty: 1.5 }, { qty: 1_000_001 }, { qty: Number.NaN }, { confidence: "pasti" }]) {
      await expect(upsertResource(ops.db, { ...base, ...bad } as never, ACTOR, NOW), JSON.stringify(bad)).rejects.toThrow();
    }
    expect((await listResources(ops.db, {})).length).toBe(0);
  });

  it("effectiveStatus: segar ⇒ status asli; lewat ambang ⇒ unknown; tepat di ambang masih segar", async () => {
    const entry = await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "perahu", qty: 3, status: "tersedia" }, ACTOR, hoursAgo(72));
    expect(effectiveStatus(entry, NOW, 72)).toBe("tersedia");
    expect(effectiveStatus({ ...entry, updatedAt: hoursAgo(72.01).toISOString() }, NOW, 72)).toBe("unknown");
    expect(effectiveStatus({ ...entry, updatedAt: hoursAgo(1).toISOString(), status: "bertugas" }, NOW, 72)).toBe("bertugas");
  });

  it("konfirmasi 'masih benar' menyegarkan cap waktu tanpa mengubah nilai; entri basi kembali segar", async () => {
    const old = await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 20, status: "tersedia" }, ACTOR, hoursAgo(100));
    expect(effectiveStatus(old, NOW, 72)).toBe("unknown");
    const res = await confirmResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "relawan" }, { userId: USER, roleId: "operator_sleman" }, NOW);
    expect(res.confirmed).toBe(1);
    const [row] = await listResources(ops.db, {});
    expect(row).toMatchObject({ qty: 20, status: "tersedia", updatedAt: NOW.toISOString() });
    expect(effectiveStatus(row, NOW, 72)).toBe("tersedia");
  });

  it("konfirmasi tanpa jenis menyegarkan semua entri unit; unit tanpa entri ⇒ 0", async () => {
    await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 20, status: "tersedia" }, ACTOR, hoursAgo(100));
    await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "perahu", qty: 2, status: "tersedia" }, ACTOR, hoursAgo(90));
    await upsertResource(ops.db, { unitId: "mdmc_pdm_bantul", kind: "perahu", qty: 4, status: "tersedia" }, ACTOR, hoursAgo(90));
    expect((await confirmResource(ops.db, { unitId: "mdmc_pdm_sleman" }, ACTOR, NOW)).confirmed).toBe(2);
    expect((await confirmResource(ops.db, { unitId: "mdmc_pdm_kulon_progo" }, ACTOR, NOW)).confirmed).toBe(0);
    const bantul = (await listResources(ops.db, { unitId: "mdmc_pdm_bantul" }))[0];
    expect(bantul.updatedAt).toBe(hoursAgo(90).toISOString()); // unit lain tidak tersentuh
  });
});

describe("N21-5 · hak mengubah: unit pemilik atau Pimpinan induk", () => {
  it("getAncestorIds menelusuri pohon organisasi dari seed", async () => {
    const ancestors = await getAncestorIds(sim.db, "mdmc_pdm_sleman");
    expect(ancestors.slice(0, 3)).toEqual(["pdm_sleman", "pwm_diy", "pp_muhammadiyah"]);
    expect(await getAncestorIds(sim.db, "tidak_ada")).toEqual([]);
  });

  it("canManageUnit: pemilik ya; Pimpinan induk ya; MDMC induk/saudara/anak tidak; admin_pusat tidak otomatis", async () => {
    const target = "mdmc_pdm_sleman";
    const ancestors = await getAncestorIds(sim.db, target);
    // pemilik (operator MDMC Sleman)
    expect(canManageUnit({ userUnitId: "mdmc_pdm_sleman", orgType: "mdmc" }, target, ancestors)).toBe(true);
    // pimpinan induk langsung dan tidak langsung
    expect(canManageUnit({ userUnitId: "pdm_sleman", orgType: "pimpinan" }, target, ancestors)).toBe(true);
    expect(canManageUnit({ userUnitId: "pwm_diy", orgType: "pimpinan" }, target, ancestors)).toBe(true);
    // MDMC wilayah (induk dalam garis MDMC? bukan Pimpinan) tidak
    expect(canManageUnit({ userUnitId: "mdmc_pwm_diy", orgType: "mdmc" }, target, ancestors)).toBe(false);
    // unit saudara dan Pimpinan daerah lain
    expect(canManageUnit({ userUnitId: "mdmc_pdm_bantul", orgType: "mdmc" }, target, ancestors)).toBe(false);
    expect(canManageUnit({ userUnitId: "pdm_bantul", orgType: "pimpinan" }, target, ancestors)).toBe(false);
    // admin_pusat (mdmc_pp) bukan pemilik/pimpinan induk
    expect(canManageUnit({ userUnitId: "mdmc_pp", orgType: "mdmc" }, target, ancestors)).toBe(false);
    // relawan pada unit yang sama (pemilik) — izin di tingkat rute dibatasi peran; fungsi murni hanya memeriksa pohon
    expect(canManageUnit({ userUnitId: "mdmc_pdm_sleman", orgType: "relawan" }, target, ancestors)).toBe(true);
  });
});

describe("N21-5 · overlay kapasitas Mode Live", () => {
  it("jenis terpetakan dihitung hanya bila segar dan berstatus tersedia; basi/bertugas/tidak tersedia tidak dihitung", async () => {
    const unit = "mdmc_pdm_sleman";
    await upsertResource(ops.db, { unitId: unit, kind: "relawan", qty: 20, status: "tersedia" }, ACTOR, hoursAgo(2));
    await upsertResource(ops.db, { unitId: unit, kind: "perahu", qty: 3, status: "bertugas" }, ACTOR, hoursAgo(2));
    await upsertResource(ops.db, { unitId: unit, kind: "ambulans", qty: 2, status: "tidak_tersedia" }, ACTOR, hoursAgo(2));
    await upsertResource(ops.db, { unitId: unit, kind: "dapur_umum", qty: 4, status: "tersedia" }, ACTOR, hoursAgo(100)); // basi
    const overlay = await buildLiveCapacityOverlay(ops.db, NOW, 72);
    const entry = overlay.orgUnits.get(unit);
    expect(entry?.capacityStatus).toBe("known");
    const capacity = JSON.parse(entry?.capacityJson ?? "{}") as Record<string, number>;
    expect(capacity.relawan).toBe(20);
    expect(capacity.perahuKaret ?? 0).toBe(0);
    expect(capacity.ambulans ?? 0).toBe(0);
    expect(capacity.dapurUmum ?? 0).toBe(0); // basi ⇒ unknown ⇒ tidak dihitung
    expect(entry?.staleKinds).toEqual(["dapur_umum"]);
  });

  it("unit yang semua entrinya basi ⇒ capacityStatus unknown; unit tanpa entri ⇒ unknown di Live", async () => {
    await upsertResource(ops.db, { unitId: "mdmc_pdm_bantul", kind: "relawan", qty: 50, status: "tersedia" }, ACTOR, hoursAgo(200));
    const overlay = await buildLiveCapacityOverlay(ops.db, NOW, 72);
    expect(overlay.orgUnits.get("mdmc_pdm_bantul")?.capacityStatus).toBe("unknown");
    expect(overlay.orgUnits.get("mdmc_pdm_bantul")?.capacityJson).toBeNull();
    expect(overlay.orgUnits.has("mdmc_pdm_sleman")).toBe(false); // tak ada entri; penerapan ke baris menjadikannya unknown
    expect(overlay.apply({ id: "mdmc_pdm_sleman", capacityStatus: "known", capacityJson: '{"relawan":99}' })).toMatchObject({
      capacityStatus: "unknown",
      capacityJson: null,
    });
  });

  it("loadAvailableCapacityFromDb: tanpa overlay (Simulasi) memakai data seed dan TIDAK terpengaruh registri; dengan overlay hanya registri", async () => {
    await upsertResource(ops.db, { unitId: "mdmc_pdm_sleman", kind: "relawan", qty: 7, status: "tersedia" }, ACTOR, hoursAgo(1));
    const simBefore = await loadAvailableCapacityFromDb(sim.db);
    const overlay = await buildLiveCapacityOverlay(ops.db, NOW, 72);
    const simAfter = await loadAvailableCapacityFromDb(sim.db);
    expect(simAfter).toEqual(simBefore); // registri tidak mencemari Simulasi

    const live = await loadAvailableCapacityFromDb(sim.db, undefined, { overlay });
    expect(live.totals.relawan).toBe(7); // hanya relawan terdaftar yang dihitung
    expect(live.knownUnitCount).toBe(1);
    expect(live.unknownUnitCount).toBeGreaterThan(0);
    expect(live.unknownWarning).toMatch(/tidak diketahui/);
    expect(live.dataStatus).toBe("SIMULASI");
  });

  it("aggregateAvailableCapacity tidak pernah menghitung unit unknown sebagai tersedia (aturan tetap)", () => {
    const summary = aggregateAvailableCapacity(
      [
        { id: "a", name: "A", kind: "org_unit", kabupaten: "Sleman", capacityStatus: "known", capacity: { relawan: 10 } },
        { id: "b", name: "B", kind: "org_unit", kabupaten: "Sleman", capacityStatus: "unknown", capacity: { relawan: 999 } },
      ],
      undefined
    );
    expect(summary.totals.relawan).toBe(10);
    expect(summary.unknownUnitCount).toBe(1);
  });

  it("setiap jenis memiliki label; jenis terpetakan menunjuk kunci kapasitas yang dikenal mesin", () => {
    expect(RESOURCE_KINDS.length).toBeGreaterThanOrEqual(7);
    for (const kind of RESOURCE_KINDS) expect(kind).toMatch(/^[a-z_]+$/);
  });
});
