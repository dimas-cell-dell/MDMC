import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asc } from "drizzle-orm";
import { createDb, ensureSchema, type DbConnection } from "@/db";
import { seedDatabase } from "@/db/seed";
import { worldEvents } from "@/db/schema";
import { ALL_ROLES } from "@/lib/auth/roles";
import { eskalasiSkalaLine } from "@/lib/docs/eskalasiSkala";
import { emitEvent } from "@/lib/world/bus";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { getWorldOperationalFacts } from "@/lib/world/facts";

/**
 * N19-5 · Satu Dunia, Satu Angka (AGENTS.md §4.5) untuk baris "Eskalasi Skala" pada PDF
 * Ringkasan Hari. Sebelumnya baris itu mengetik `09:30`, `93%`, `2 kabupaten`, `75%`, `100%`
 * langsung di templat. Kini semua angka berasal dari peristiwa dunia (`kelas.approved` dan
 * `kelas_b.approved`) lewat `getWorldOperationalFacts().eskalasi`; bagian yang datanya tak ada
 * ditahan, bukan diisi angka karangan.
 */
let conn: DbConnection;

function hapusKarakterJam(teks: string): string {
  return teks.replace(/\b\d{2}:\d{2}\b/g, "");
}

async function payloadTerakhir(tipe: string): Promise<Record<string, unknown> | null> {
  const rows = await conn.db.select().from(worldEvents).orderBy(asc(worldEvents.seq));
  const cocok = rows.filter((r) => r.type === tipe);
  const terakhir = cocok[cocok.length - 1];
  return terakhir ? (JSON.parse(terakhir.payloadJson) as Record<string, unknown>) : null;
}

function unitPeran(id: string | null | undefined): string | undefined {
  return ALL_ROLES.find((r) => r.id === id)?.unit;
}

describe("N19-5 · Eskalasi Skala PDF bersumber fakta dunia", () => {
  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  beforeEach(async () => {
    await resetWorld(conn.db, 2026);
  });

  it("22:00: fakta eskalasi Kelas C dan Kelas B identik dengan payload peristiwa dunia", async () => {
    await advanceTo(conn.db, "22:00");
    const facts = await getWorldOperationalFacts(conn.db);
    const c = await payloadTerakhir("kelas.approved");
    const b = await payloadTerakhir("kelas_b.approved");
    expect(c).not.toBeNull();
    expect(b).not.toBeNull();

    expect(facts.eskalasi.kelasC?.jam).toMatch(/^\d{2}:\d{2}$/);
    expect(facts.eskalasi.kelasC?.rasioDaerahPct).toBe(Math.round(Number(c?.rasioCukupDaerah) * 100));
    expect(facts.eskalasi.kelasC?.approverRole).toBe(c?.approverRole);
    expect(facts.eskalasi.kelasC?.kabupatenList).toEqual(c?.kabupatenList);

    expect(facts.eskalasi.kelasB?.jam).toMatch(/^\d{2}:\d{2}$/);
    expect(facts.eskalasi.kelasB?.kabupatenCount).toBe(Number(b?.kabupatenCount));
    expect(facts.eskalasi.kelasB?.rasioDaerahPct).toBe(Math.round(Number(b?.rasioCukupDaerah) * 100));
    expect(facts.eskalasi.kelasB?.rasioWilayahPct).toBe(Math.round(Number(b?.rasioCukupWilayah) * 100));
    expect(facts.eskalasi.kelasB?.approverRole).toBe(b?.approverRole);
    expect((facts.eskalasi.kelasB?.jam ?? "") > (facts.eskalasi.kelasC?.jam ?? "")).toBe(true);
  });

  it("22:00: baris PDF memuat tepat angka fakta, jam peristiwa, dan unit penyetuju dari peran", async () => {
    await advanceTo(conn.db, "22:00");
    const { eskalasi } = await getWorldOperationalFacts(conn.db);
    const baris = eskalasiSkalaLine(eskalasi);
    const c = eskalasi.kelasC;
    const b = eskalasi.kelasB;
    expect(c).not.toBeNull();
    expect(b).not.toBeNull();

    expect(baris.startsWith("- Eskalasi Skala: ")).toBe(true);
    expect(baris).toContain(`${c?.jam} Kelas C`);
    expect(baris).toContain(`rasio daerah ${c?.rasioDaerahPct}%`);
    expect(baris).toContain(`disetujui ${unitPeran(c?.approverRole)}`);
    expect(baris).toContain(`naik ${b?.jam} menjadi Kelas B`);
    expect(baris).toContain(`${b?.kabupatenCount} kabupaten`);
    expect(baris).toContain(`rasio daerah ${b?.rasioDaerahPct}%`);
    expect(baris).toContain(`rasio wilayah ${b?.rasioWilayahPct}%`);
    expect(baris).toContain(`disetujui ${unitPeran(b?.approverRole)}`);
    expect(eskalasi.asistensiPp).toBe(true);
    expect(baris).toContain("koordinasi tawaran asistensi ke MDMC PP");
    expect(baris).not.toMatch(/undefined|NaN|null|\.\.\.|\{\{/);
  });

  it("09:45: Kelas C sudah disahkan, Kelas B belum, sehingga PDF tidak mengaku eskalasi yang belum terjadi", async () => {
    await advanceTo(conn.db, "09:45");
    const { eskalasi } = await getWorldOperationalFacts(conn.db);
    expect(eskalasi.kelasC).not.toBeNull();
    expect(eskalasi.kelasB).toBeNull();
    const baris = eskalasiSkalaLine(eskalasi);
    expect(baris).toContain("Kelas C");
    expect(baris).toContain("belum naik ke Kelas B");
    expect(baris).not.toMatch(/menjadi Kelas B|rasio wilayah/);
  });

  it("05:30: belum ada Kelas C/B, baris menyatakan belum ada eskalasi tanpa angka rasio", async () => {
    const { eskalasi } = await getWorldOperationalFacts(conn.db);
    expect(eskalasi.kelasC).toBeNull();
    expect(eskalasi.kelasB).toBeNull();
    const baris = eskalasiSkalaLine(eskalasi);
    expect(baris).toContain("belum ada eskalasi");
    expect(baris).not.toMatch(/\d/);
  });

  it("peristiwa sintetis tanpa kolom rasio/kabupaten/penyetuju: bagian itu hilang (tanpa cadangan 93/75/100/2)", async () => {
    await emitEvent(conn.db, "kelas.approved", { kelas: "C" }, "pimpinan_pdm_sleman", undefined, {
      causeKey: "n19-5:eskalasi-c-kosong",
      reactionsOverride: [],
    });
    await emitEvent(conn.db, "kelas_b.approved", { kelas: "B" }, "pimpinan_pwm", undefined, {
      causeKey: "n19-5:eskalasi-b-kosong",
      reactionsOverride: [],
    });
    const { eskalasi } = await getWorldOperationalFacts(conn.db);
    for (const k of [eskalasi.kelasC, eskalasi.kelasB]) {
      expect(k).not.toBeNull();
      expect(k?.skala).toBeNull();
      expect(k?.kabupatenCount).toBeNull();
      expect(k?.rasioDaerahPct).toBeNull();
      expect(k?.rasioWilayahPct).toBeNull();
      expect(k?.approverRole).toBeNull();
      expect(k?.kabupatenList).toEqual([]);
    }
    expect(eskalasi.asistensiPp).toBe(false);
    const baris = hapusKarakterJam(eskalasiSkalaLine(eskalasi));
    expect(baris).not.toMatch(/\d/);
    expect(baris).not.toContain("%");
    expect(baris).not.toContain("disetujui");
    expect(baris).not.toContain("asistensi");
    expect(baris).toContain("Kelas C");
    expect(baris).toContain("Kelas B");
  });

  it("peristiwa sintetis dengan angka lain: baris mengikuti payload, bukan 93/75/100/2", async () => {
    await emitEvent(
      conn.db,
      "kelas.approved",
      {
        kelas: "C",
        skala: "Daerah",
        kabupatenList: ["Alfa"],
        rasioCukupDaerah: 0.81,
        approverRole: "pimpinan_pdm_bantul",
      },
      "pimpinan_pdm_bantul",
      undefined,
      { causeKey: "n19-5:eskalasi-c-lain", reactionsOverride: [] }
    );
    await emitEvent(
      conn.db,
      "kelas_b.approved",
      {
        kelas: "B",
        skala: "Wilayah",
        kabupatenCount: 4,
        rasioCukupDaerah: 0.62,
        rasioCukupWilayah: 0.88,
        approverRole: "pimpinan_pwm",
      },
      "pimpinan_pwm",
      undefined,
      { causeKey: "n19-5:eskalasi-b-lain", reactionsOverride: [] }
    );
    const { eskalasi } = await getWorldOperationalFacts(conn.db);
    const baris = eskalasiSkalaLine(eskalasi);
    expect(baris).toContain("rasio daerah 81%");
    expect(baris).toContain("Daerah Alfa");
    expect(baris).toContain("4 kabupaten");
    expect(baris).toContain("rasio daerah 62%");
    expect(baris).toContain("rasio wilayah 88%");
    expect(baris).not.toMatch(/93%|75%|100%|\b2 kabupaten/);
  });

  it("membaca fakta eskalasi tidak mengubah sidik jejak dunia", async () => {
    await advanceTo(conn.db, "22:00");
    const sebelum = await computeFingerprint(conn.db);
    await getWorldOperationalFacts(conn.db);
    const sesudah = await computeFingerprint(conn.db);
    expect(sesudah.fingerprint).toBe(sebelum.fingerprint);
  });

  it("generator PDF tidak lagi mengetik angka eskalasi di templat (memanggil eskalasiSkalaLine)", () => {
    const sumber = fs.readFileSync(path.join(process.cwd(), "src", "lib", "docs", "generator.ts"), "utf8");
    expect(sumber).toContain("eskalasiSkalaLine(");
    expect(sumber).not.toMatch(/rasio (daerah|wilayah) \d+%/);
    expect(sumber).not.toMatch(/Eskalasi Skala: \d/);
  });
});
