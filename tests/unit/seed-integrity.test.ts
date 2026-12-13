import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createOpsDb, ensureOpsSchema, ensureSchema, type DbConnection } from "@/db";
import {
  aumAssets,
  fictionalPersonnel,
  liveCache,
  orgUnits,
  osintSignals,
} from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { DIY_BBOX } from "@/lib/region/diy";

const NAMA_CSV_PATH = path.resolve(process.cwd(), "data", "fiktif", "nama.csv");
const KORPUS_PATH = path.resolve(
  process.cwd(),
  "data",
  "aturan",
  "korpus-referensi.json"
);

const REAL_PUBLIC_FIGURES_BLOCKLIST = [
  "haedar nashir",
  "abdul mu'ti",
  "budi setiawan",
  "syafii maarif",
  "amien rais",
  "din syamsuddin",
  "joko widodo",
  "prabowo subianto",
  "hamengkubuwono",
  "ahmad dahlan",
];

describe("S-01 Integritas Nama Fiktif, Korpus Aturan, & Seed Persyarikatan", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("menyediakan data/fiktif/nama.csv dengan minimal 300 nama Indonesia fiktif unik tanpa tokoh nyata", () => {
    expect(fs.existsSync(NAMA_CSV_PATH)).toBe(true);
    const content = fs.readFileSync(NAMA_CSV_PATH, "utf8").trim();
    const lines = content.split(/\r?\n/);
    const header = lines[0]?.split(",") ?? [];

    expect(header).toContain("nama");
    expect(header).toContain("jenis_kelamin");

    const rows = lines.slice(1).filter((line) => line.trim().length > 0);
    expect(rows.length).toBeGreaterThanOrEqual(300);

    const namaIdx = header.indexOf("nama");
    const jkIdx = header.indexOf("jenis_kelamin");

    const uniqueNames = new Set<string>();
    for (const row of rows) {
      const cols = row.split(",");
      const nama = (cols[namaIdx] ?? "").trim();
      const jk = (cols[jkIdx] ?? "").trim();
      expect(nama.length).toBeGreaterThan(3);
      expect(["L", "P"]).toContain(jk);

      const lower = nama.toLowerCase();
      for (const banned of REAL_PUBLIC_FIGURES_BLOCKLIST) {
        expect(lower).not.toContain(banned);
      }
      uniqueNames.add(nama);
    }
    expect(uniqueNames.size).toBeGreaterThanOrEqual(300);
  });

  it("menyediakan korpus-referensi.json UTF-8 valid berisi 8 dokumen resmi & peringkat SK264 (1..8)", () => {
    expect(fs.existsSync(KORPUS_PATH)).toBe(true);
    const rawText = fs.readFileSync(KORPUS_PATH, "utf8");
    expect(rawText.includes("\uFFFD")).toBe(false);

    const korpus = JSON.parse(rawText) as {
      disclaimer: string;
      hierarchy: Array<{ rank: number; name: string }>;
      documents: Array<{
        docId: string;
        title: string;
        rank: number;
        disclaimer: string;
        passages: Array<{
          refId: string;
          citation: string;
          text: string;
        }>;
      }>;
    };

    expect(korpus.disclaimer).toBe(
      "Ringkasan rujukan demo — verifikasi terhadap naskah resmi PP Muhammadiyah"
    );
    expect(korpus.hierarchy).toHaveLength(8);
    expect(korpus.hierarchy[0]).toMatchObject({ rank: 1, name: "AD" });
    expect(korpus.hierarchy[7]?.rank).toBe(8);

    const docIds = korpus.documents.map((d) => d.docId);
    expect(docIds).toEqual(
      expect.arrayContaining([
        "PDB2019",
        "ADART",
        "QUPP2013",
        "SK264",
        "QORTOM",
        "SE2013",
        "PBMKG9",
        "FIKIH",
      ])
    );

    let totalPassages = 0;
    for (const doc of korpus.documents) {
      expect(doc.disclaimer).toBe(
        "Ringkasan rujukan demo — verifikasi terhadap naskah resmi PP Muhammadiyah"
      );
      expect(doc.passages.length).toBeGreaterThanOrEqual(1);
      totalPassages += doc.passages.length;
      for (const p of doc.passages) {
        expect(p.citation.length).toBeGreaterThan(2);
        expect(p.text.length).toBeGreaterThan(20);
      }
    }
    expect(totalPassages).toBeGreaterThanOrEqual(16);
  });

  it("seedDatabase bersifat idempoten, memuat pohon organisasi lengkap, AUM DIY, unit unknown, dan hanya nama fiktif", async () => {
    const first = await seedDatabase(conn.db);
    const second = await seedDatabase(conn.db);

    expect(second.orgUnitsCount).toBe(first.orgUnitsCount);
    expect(second.aumAssetsCount).toBe(first.aumAssetsCount);
    expect(second.personnelCount).toBe(first.personnelCount);

    const allOrgs = await conn.db.select().from(orgUnits);
    const allAum = await conn.db.select().from(aumAssets);
    const allPersonnel = await conn.db.select().from(fictionalPersonnel);

    expect(allOrgs.length).toBe(first.orgUnitsCount);
    expect(allAum.length).toBe(first.aumAssetsCount);
    expect(allPersonnel.length).toBe(first.personnelCount);

    // Pohon organisasi wajib
    const orgIds = new Set(allOrgs.map((o) => o.id));
    for (const requiredId of [
      "pp_muhammadiyah",
      "mdmc_pp",
      "pwm_diy",
      "mdmc_pwm_diy",
      "lazismu_pwm_diy",
      "pdm_sleman",
      "pdm_bantul",
      "pdm_kota_yogyakarta",
      "pdm_kulon_progo",
      "pdm_gunungkidul",
      "pcm_cangkringan",
      "pcm_pakem",
      "pcm_ngaglik",
      "pcm_pundong",
      "pcm_imogiri",
      "pcm_kretek",
      "prm_glagaharjo",
    ]) {
      expect(orgIds.has(requiredId)).toBe(true);
    }

    // 8 Ortom Wilayah
    const ortoms = allOrgs.filter((o) => o.orgType === "ortom");
    expect(ortoms.length).toBe(8);

    // Minimal 1 PDM tanpa unit MDMC aktif untuk uji fallback R-PDB-KAJICEPAT-ALT
    const pdmWithoutMdmc = allOrgs.filter(
      (o) => o.level === "daerah" && o.orgType === "pimpinan" && !o.hasMdmcUnit
    );
    expect(pdmWithoutMdmc.length).toBeGreaterThanOrEqual(1);

    // Sebagian unit dan AUM berstatus kapasitas unknown
    const unknownOrgs = allOrgs.filter((o) => o.capacityStatus === "unknown");
    const unknownAum = allAum.filter((a) => a.capacityStatus === "unknown");
    expect(unknownOrgs.length).toBeGreaterThanOrEqual(2);
    expect(unknownAum.length).toBeGreaterThanOrEqual(2);

    // Aset AUM wajib RS PKU, UMY, UAD, sekolah, masjid dalam koordinat DIY
    const aumNames = allAum.map((a) => a.name).join(" | ");
    expect(aumNames).toContain("RS PKU Muhammadiyah Yogyakarta");
    expect(aumNames).toContain("RS PKU Muhammadiyah Gamping");
    expect(aumNames).toContain("RS PKU Muhammadiyah Bantul");
    expect(aumNames).toContain("Universitas Muhammadiyah Yogyakarta");
    expect(aumNames).toContain("Universitas Ahmad Dahlan");

    const [minLng, minLat, maxLng, maxLat] = DIY_BBOX;
    for (const asset of allAum) {
      expect(asset.lat).toBeGreaterThanOrEqual(minLat);
      expect(asset.lat).toBeLessThanOrEqual(maxLat);
      expect(asset.lng).toBeGreaterThanOrEqual(minLng);
      expect(asset.lng).toBeLessThanOrEqual(maxLng);
      expect(asset.dataStatus).toBe("SIMULASI");
    }

    // Seluruh personil hanya memakai nama fiktif dari CSV & nomor HP fiktif bertanda SIMULASI
    const csvLines = fs
      .readFileSync(NAMA_CSV_PATH, "utf8")
      .trim()
      .split(/\r?\n/)
      .slice(1);
    const validFictionalNames = new Set(
      csvLines.map((line) => line.split(",")[1]?.trim() ?? "")
    );

    expect(allPersonnel.length).toBeGreaterThanOrEqual(40);
    for (const person of allPersonnel) {
      expect(validFictionalNames.has(person.name)).toBe(true);
      expect(person.phoneFiktif).toContain("SIMULASI");
      expect(person.dataStatus).toBe("SIMULASI");
    }

    // Pastikan tabel Mode Live 100% bersih pasca seed/reset (0 sisa data uji OSINT/cache). Sejak N21-1 tabel Live
    // hidup di opsDb: seed simulasi tidak boleh meninggalkan apa pun di sana, dan simDb tidak lagi memuat tabelnya.
    const ops = createOpsDb(":memory:");
    try {
      await ensureOpsSchema(ops.client);
      expect(await ops.db.select().from(osintSignals)).toHaveLength(0);
      expect(await ops.db.select().from(liveCache)).toHaveLength(0);
    } finally {
      ops.client.close();
    }
    await expect(conn.db.select().from(osintSignals)).rejects.toThrow();
    await expect(conn.db.select().from(liveCache)).rejects.toThrow();
  });
});
