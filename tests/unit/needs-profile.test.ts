import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  createDb,
  ensureSchema,
  resetGlobalDbForTests,
  type DbConnection,
} from "@/db";
import { seedDatabase } from "@/db/seed";
import {
  ALL_HAZARD_TYPES,
  aggregateAvailableCapacity,
  computeNeedsProfile,
  loadAvailableCapacityFromDb,
  type CapacityUnitRecord,
} from "@/lib/engines/needsProfile";
import { GET as needsGet, POST as needsPost } from "@/app/api/v1/needs/route";

describe("S-04 Mesin Kebutuhan 7 Jenis Bencana (needsProfile.ts)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("menghasilkan profil kebutuhan berbeda untuk seluruh 12 jenis bencana Indonesia pada populasi terdampak sama", () => {
    expect(ALL_HAZARD_TYPES).toHaveLength(12);

    const signatures = new Set<string>();
    const results = ALL_HAZARD_TYPES.map((hazardType) => {
      const profile = computeNeedsProfile({
        hazardType,
        affectedPeople: 4000,
        kalurahanCount: 5,
        kabupatenList: ["Sleman"],
        mmi: 7,
        riverLengthKm: 10,
      });

      const sig = profile.rows
        .map((r) => `${r.key}:${r.required}`)
        .join("|");
      signatures.add(sig);
      return profile;
    });

    // Semua 12 jenis bencana harus menghasilkan profil kebutuhan unik
    expect(signatures.size).toBe(12);

    // Banjir butuh perahu karet & 0 alat berat; lahar dingin butuh alat berat & 0 perahu karet
    const banjir = results.find((r) => r.hazardType === "banjir")!;
    const lahar = results.find((r) => r.hazardType === "lahar_dingin")!;
    const kekeringan = results.find((r) => r.hazardType === "kekeringan")!;

    const banjirPerahu = banjir.rows.find((r) => r.key === "peralatan_perahu_karet")!;
    const banjirAlatBerat = banjir.rows.find((r) => r.key === "peralatan_alat_berat")!;
    const laharPerahu = lahar.rows.find((r) => r.key === "peralatan_perahu_karet")!;
    const laharAlatBerat = lahar.rows.find((r) => r.key === "peralatan_alat_berat")!;

    expect(banjirPerahu.required).toBeGreaterThan(0);
    expect(banjirAlatBerat.required).toBe(0);
    expect(laharPerahu.required).toBe(0);
    expect(laharAlatBerat.required).toBe(5); // 10 km / 2 km per unit

    // Kekeringan: displaced=0, injury=0, ambulans=0, relawan umum = ceil(4000/200) = 20, air tetap dihitung
    expect(kekeringan.inputSummary.displacedPeople).toBe(0);
    expect(kekeringan.rows.find((r) => r.key === "relawan_umum")!.required).toBe(20);
    expect(kekeringan.rows.find((r) => r.key === "peralatan_ambulans")!.required).toBe(0);
    expect(kekeringan.rows.find((r) => r.key === "spm_air_bersih")!.required).toBe(4000 * 15);
  });

  it("menegakkan batas Posyan maksimal 2 kalurahan (5 kalurahan -> minimal 3 Posyan) dan seluruh 10 kompetensi", () => {
    const profile = computeNeedsProfile({
      hazardType: "lahar_dingin",
      affectedPeople: 2200,
      displacedPeople: 660,
      injuredPeople: 9,
      kalurahanCount: 5,
      kabupatenList: ["Sleman"],
      riverLengthKm: 10,
    });

    const posyan = profile.rows.find((r) => r.key === "fasilitas_posyan")!;
    expect(posyan.required).toBeGreaterThanOrEqual(3);
    expect(posyan.formula).toContain("5");

    // 10 kompetensi wajib PDB2019 hlm. 36 lengkap
    const requiredCompetencyKeys = [
      "kompetensi_kaji_cepat",
      "kompetensi_data_info",
      "kompetensi_sar",
      "kompetensi_kesehatan",
      "kompetensi_wash",
      "kompetensi_psikososial",
      "kompetensi_logistik",
      "kompetensi_dapur_umum",
      "kompetensi_pendidikan_darurat",
      "kompetensi_manajemen_posko",
    ];
    for (const key of requiredCompetencyKeys) {
      const row = profile.rows.find((r) => r.key === key);
      expect(row, `Kompetensi ${key} harus ada`).toBeDefined();
      expect(row!.group).toBe("kompetensi");
      expect(row!.formula.length).toBeGreaterThan(5);
      expect(row!.sourceRef.length).toBeGreaterThan(2);
    }

    // 3 tab UI terisi
    expect(profile.tabs.kompetensi.length).toBeGreaterThanOrEqual(10);
    expect(profile.tabs.spm.length).toBeGreaterThanOrEqual(4);
    expect(profile.tabs.fasilitas.length).toBeGreaterThanOrEqual(4);
  });

  it("menjepit (clamp) tim psikososial tepat di rentang 8-20 relawan per Posyan", () => {
    // Kasus anak sangat sedikit (1 Posyan, 10 anak -> clamp bawah 8)
    const tiny = computeNeedsProfile({
      hazardType: "lahar_dingin",
      affectedPeople: 100,
      displacedPeople: 30,
      childrenCount: 10,
      kalurahanCount: 1,
      kabupatenList: ["Sleman"],
    });
    const tinyPsi = tiny.rows.find((r) => r.key === "kompetensi_psikososial")!;
    expect(tinyPsi.params.perPosyan).toBe(8);
    expect(tinyPsi.required).toBe(8);

    // Kasus anak sangat banyak pada 1 Posyan (1 Posyan, 2500 anak -> clamp atas 20)
    const huge = computeNeedsProfile({
      hazardType: "erupsi",
      affectedPeople: 1000,
      displacedPeople: 900,
      childrenCount: 2500,
      kalurahanCount: 1,
      kabupatenList: ["Sleman"],
    });
    const hugePsi = huge.rows.find((r) => r.key === "kompetensi_psikososial")!;
    expect(hugePsi.params.perPosyan).toBe(20);
    expect(hugePsi.required).toBe(20);

    // Kasus 3 Posyan (5 kalurahan): perPosyan tetap 8..20 dan total = perPosyan * posyanCount
    const multi = computeNeedsProfile({
      hazardType: "lahar_dingin",
      affectedPeople: 2200,
      displacedPeople: 660,
      childrenCount: 200,
      kalurahanCount: 5,
      kabupatenList: ["Sleman"],
    });
    const multiPsi = multi.rows.find((r) => r.key === "kompetensi_psikososial")!;
    const perPosyan = Number(multiPsi.params.perPosyan);
    const posyanCount = Number(multiPsi.params.posyanCount);
    expect(perPosyan).toBeGreaterThanOrEqual(8);
    expect(perPosyan).toBeLessThanOrEqual(20);
    expect(multiPsi.required).toBe(perPosyan * posyanCount);
  });

  it("menandai tepat 3 standar Sphere 2018 sebagai BERSUMBER dan parameter simulasi lainnya sebagai SIMULASI", () => {
    const profile = computeNeedsProfile({
      hazardType: "banjir",
      affectedPeople: 7000,
      displacedPeople: 1000,
      kalurahanCount: 6,
      kabupatenList: ["Bantul"],
    });

    const bersumberRows = profile.rows.filter((r) => r.dataStatus === "BERSUMBER");
    const bersumberKeys = bersumberRows.map((r) => r.key).sort();

    expect(bersumberKeys).toEqual([
      "spm_air_bersih",
      "spm_hunian_luas",
      "spm_jamban",
    ]);

    const air = profile.rows.find((r) => r.key === "spm_air_bersih")!;
    const hunian = profile.rows.find((r) => r.key === "spm_hunian_luas")!;
    const jamban = profile.rows.find((r) => r.key === "spm_jamban")!;

    expect(air.required).toBe(1000 * 15);
    expect(air.sourceRef).toContain("Sphere 2018");
    expect(hunian.required).toBe(1000 * 3.5);
    expect(hunian.sourceRef).toContain("Sphere 2018");
    expect(jamban.required).toBe(Math.ceil(1000 / 20));
    expect(jamban.sourceRef).toContain("Sphere 2018");

    // Semua baris non-Sphere berstatus SIMULASI
    const nonSphere = profile.rows.filter((r) => !bersumberKeys.includes(r.key));
    expect(nonSphere.every((r) => r.dataStatus === "SIMULASI")).toBe(true);
  });

  it("unit kapasitas unknown TIDAK PERNAH dihitung sebagai tersedia dan memunculkan penanda warning", async () => {
    const syntheticUnits: CapacityUnitRecord[] = [
      {
        id: "u_known",
        name: "Unit Terdata",
        kind: "org_unit",
        kabupaten: "Sleman",
        capacityStatus: "known",
        capacity: { relawan: 50, dokter: 4, perawat: 10, ambulans: 2, dapurUmum: 1 },
      },
      {
        id: "u_unknown_with_trap",
        name: "Unit Unknown Jebakan",
        kind: "org_unit",
        kabupaten: "Sleman",
        capacityStatus: "unknown",
        // Meskipun ada angka di objek, status unknown wajib diabaikan!
        capacity: { relawan: 999, dokter: 99, perawat: 99, ambulans: 99 },
      },
      {
        id: "u_unknown_null",
        name: "AUM Unknown",
        kind: "aum_asset",
        kabupaten: "Sleman",
        capacityStatus: "unknown",
        capacity: null,
      },
    ];

    const cap = aggregateAvailableCapacity(syntheticUnits, ["Sleman"]);
    expect(cap.totals.relawan).toBe(50);
    expect(cap.totals.dokter).toBe(4);
    expect(cap.totals.ambulans).toBe(2);
    expect(cap.unknownUnitCount).toBe(2);
    expect(cap.unknownWarning).toBe("sebagian kapasitas tidak diketahui (2 unit)");

    // Cek dari database seed nyata untuk Sleman (harus memuat unit unknown & tidak menghitungnya)
    const dbCap = await loadAvailableCapacityFromDb(conn.db, ["Sleman"]);
    expect(dbCap.unknownUnitCount).toBeGreaterThanOrEqual(3);
    expect(dbCap.unknownWarning).toBe(
      `sebagian kapasitas tidak diketahui (${dbCap.unknownUnitCount} unit)`
    );
    expect(dbCap.totals.relawan).toBeGreaterThan(0);
    expect(dbCap.totals.dokter).toBeGreaterThan(0);

    const profileWithCap = computeNeedsProfile({
      hazardType: "lahar_dingin",
      affectedPeople: 2185,
      displacedPeople: 656,
      injuredPeople: 9,
      kalurahanCount: 5,
      kabupatenList: ["Sleman"],
      capacitySummary: dbCap,
    });
    expect(profileWithCap.unknownWarning).toBe(dbCap.unknownWarning);
    const dokterRow = profileWithCap.rows.find((r) => r.key === "tenaga_dokter")!;
    expect(dokterRow.available).toBe(dbCap.totals.dokter);
  });

  it("endpoint HTTP GET & POST /api/v1/needs bekerja deterministik dan mengembalikan 3 tab serta penanda unknown", async () => {
    const prevDbUrl = process.env.MDIS_DB_URL;
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();

    try {
      const getRes = await needsGet(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/needs?hazardType=lahar_dingin&affected=2200&kalurahan=5&kabupaten=Sleman"
        )
      );
      expect(getRes.status).toBe(200);
      const getBody = (await getRes.json()) as {
        ok: boolean;
        profile: {
          hazardType: string;
          unknownWarning: string | null;
          tabs: { kompetensi: unknown[]; spm: unknown[]; fasilitas: unknown[] };
        };
      };
      expect(getBody.ok).toBe(true);
      expect(getBody.profile.hazardType).toBe("lahar_dingin");
      expect(getBody.profile.unknownWarning).toContain("sebagian kapasitas tidak diketahui");
      expect(getBody.profile.tabs.kompetensi.length).toBeGreaterThanOrEqual(10);

      const postRes = await needsPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/needs", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            hazardType: "banjir",
            affectedPeople: 7000,
            kalurahanCount: 6,
            kabupatenList: ["Bantul"],
          }),
        })
      );
      expect(postRes.status).toBe(200);
      const postBody = (await postRes.json()) as {
        ok: boolean;
        profile: {
          hazardType: string;
          rows: Array<{ key: string; required: number }>;
        };
      };
      expect(postBody.ok).toBe(true);
      expect(postBody.profile.hazardType).toBe("banjir");
      const perahu = postBody.profile.rows.find((r) => r.key === "peralatan_perahu_karet");
      expect(perahu?.required).toBeGreaterThan(0);
    } finally {
      await resetGlobalDbForTests();
      if (prevDbUrl === undefined) {
        delete process.env.MDIS_DB_URL;
      } else {
        process.env.MDIS_DB_URL = prevDbUrl;
      }
    }
  });

  it("menghitung ringkasan relawan dibutuhkan, tersedia daerah terdampak, & kekurangan yang harus diambil dari daerah lain beserta rekomendasi daerah penyangga", async () => {
    // 1. Kulon Progo (hanya 22 relawan known; MDMC PDM Kulon Progo berstatus unknown) -> defisit total tinggi, harus ambil dari daerah penyangga DIY
    const kpCap = await loadAvailableCapacityFromDb(conn.db, ["Kulon Progo"]);
    const kpProfile = computeNeedsProfile({
      hazardType: "longsor",
      affectedPeople: 920,
      kalurahanCount: 4,
      kabupatenList: ["Kulon Progo"],
      sarSites: 6,
      sitesCount: 6,
      capacitySummary: kpCap,
    });
    const kpMob = kpProfile.volunteerMobilization;
    expect(kpMob.requiredVolunteers).toBe(kpProfile.totals.totalKompetensiRelawan);
    expect(kpMob.availableLocalVolunteers).toBe(kpCap.totals.relawan);
    expect(kpMob.needFromOtherRegions).toBeGreaterThan(0);
    expect(kpMob.needFromOtherRegions).toBe(
      Math.max(kpMob.generalShortfall, kpMob.specialistShortfallTotal)
    );
    expect(kpMob.backupRegions.length).toBeGreaterThanOrEqual(2);
    expect(
      kpMob.backupRegions.some((r) => r.kabupaten === "Kulon Progo")
    ).toBe(false);
    expect(
      kpMob.backupRegions.reduce((sum, r) => sum + r.suggestedContribution, 0)
    ).toBe(kpMob.coveredByDiyBackup);

    // 2. Bencana Nasional luar DIY -> kapasitas lokal DIY = 0, seluruh kebutuhan perlu mobilisasi dari PWM setempat / luar daerah
    const nasCap = await loadAvailableCapacityFromDb(conn.db, ["DKI Jakarta"]);
    const nasProfile = computeNeedsProfile({
      hazardType: "banjir",
      affectedPeople: 12000,
      kalurahanCount: 10,
      kabupatenList: ["DKI Jakarta"],
      capacitySummary: nasCap,
    });
    expect(nasProfile.volunteerMobilization.availableLocalVolunteers).toBe(0);
    expect(nasProfile.volunteerMobilization.needFromOtherRegions).toBe(
      nasProfile.volunteerMobilization.requiredVolunteers
    );
    expect(nasProfile.volunteerMobilization.shortfallReason).toBe(
      "luar_basis_data_diy"
    );
  });
});
