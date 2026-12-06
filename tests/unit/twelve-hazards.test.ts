import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import * as turf from "@turf/turf";
import { getReadyDb, resetGlobalDbForTests } from "@/db";
import { resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import {
  ALL_HAZARD_TYPES,
  HAZARD_PROFILE_META,
  computeNeedsProfile,
} from "@/lib/engines/needsProfile";
import {
  HAZARD_PRESETS,
  HAZARD_PRESET_LIST,
  getHazardPreset,
} from "@/lib/engines/hazardPresets";
import { GET as simIncidentsGet } from "@/app/api/v1/sim/incidents/route";
import { POST as needsPost } from "@/app/api/v1/needs/route";
import type { HazardType, IncidentRecord } from "@/lib/types/incident";

const EXPECTED_12_HAZARDS: readonly string[] = [
  "banjir",
  "banjir_bandang",
  "lahar_dingin",
  "longsor",
  "gempa",
  "tsunami",
  "likuifaksi",
  "erupsi",
  "cuaca_ekstrem",
  "gelombang_ekstrem",
  "kekeringan",
  "karhutla",
];

describe("N12-1 Matriks Operasional 12 Bencana Indonesia & Preset Geografis", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeAll(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("menyediakan tepat 12 jenis bencana Indonesia dengan affected, kalurahanCount, areaKm2, dan NeedRow[] yang saling unik", () => {
    expect(ALL_HAZARD_TYPES).toHaveLength(12);
    expect([...ALL_HAZARD_TYPES]).toEqual(EXPECTED_12_HAZARDS);
    expect(HAZARD_PRESET_LIST).toHaveLength(12);

    const affectedSet = new Set<number>();
    const kalurahanCountSet = new Set<number>();
    const areaKm2Set = new Set<number>();
    const presetNeedsSigSet = new Set<string>();
    const uniformInputNeedsSigSet = new Set<string>();

    for (const hazard of ALL_HAZARD_TYPES) {
      const meta = HAZARD_PROFILE_META[hazard];
      expect(meta, `Meta untuk ${hazard} wajib ada`).toBeDefined();
      expect(meta.operationDays).toBeGreaterThanOrEqual(2);
      expect(meta.primarySources.length).toBeGreaterThan(5);
      expect(["geologi", "hidrometeorologi_basah", "hidrometeorologi_kering"]).toContain(
        meta.category
      );

      const preset = getHazardPreset(hazard);
      expect(preset).toBe(HAZARD_PRESETS[hazard]);
      expect(preset.hazard).toBe(hazard);
      expect(preset.affected).toBeGreaterThan(0);
      expect(preset.kalurahanCount).toBeGreaterThanOrEqual(4);
      expect(preset.areaKm2).toBeGreaterThan(0);
      expect(preset.polygonGeoJson.geometry.type).toBe("Polygon");
      expect(turf.area(preset.polygonGeoJson)).toBeGreaterThan(100_000);

      affectedSet.add(preset.affected);
      kalurahanCountSet.add(preset.kalurahanCount);
      areaKm2Set.add(preset.areaKm2);

      // Profil berbasis preset geografis masing-masing
      const presetProfile = computeNeedsProfile({
        hazardType: hazard,
        affectedPeople: preset.affected,
        kalurahanCount: preset.kalurahanCount,
        kabupatenList: preset.kabupatenNames,
        mmi: preset.mmi,
        riverLengthKm: preset.corridorKm,
        sitesCount: preset.sitesCount,
        sarSites: preset.sarSites,
        householdsAffected: preset.householdsAffected,
      });

      presetNeedsSigSet.add(
        presetProfile.rows.map((r) => `${r.key}:${r.required}`).join("|")
      );

      // Profil pada input seragam juga harus saling berbeda untuk seluruh 12 bencana
      const uniformProfile = computeNeedsProfile({
        hazardType: hazard,
        affectedPeople: 6000,
        kalurahanCount: 6,
        kabupatenList: ["Bantul", "Kulon Progo"],
        mmi: 7,
        riverLengthKm: 12,
        sitesCount: 6,
        sarSites: 3,
      });
      uniformInputNeedsSigSet.add(
        uniformProfile.rows.map((r) => `${r.key}:${r.required}`).join("|")
      );

      // Pastikan tepat 3 standar Sphere 2018 berstatus BERSUMBER di seluruh 12 bencana
      const bersumberKeys = presetProfile.rows
        .filter((r) => r.dataStatus === "BERSUMBER")
        .map((r) => r.key)
        .sort();
      expect(bersumberKeys).toEqual([
        "spm_air_bersih",
        "spm_hunian_luas",
        "spm_jamban",
      ]);
      expect(presetProfile.officialStatus).toBeNull();
    }

    expect(affectedSet.size).toBe(12);
    expect(kalurahanCountSet.size).toBe(12);
    expect(areaKm2Set.size).toBe(12);
    expect(presetNeedsSigSet.size).toBe(12);
    expect(uniformInputNeedsSigSet.size).toBe(12);
  });

  it("tsunami menghasilkan kebutuhan SAR, perahu karet, alat berat pesisir, dan ambulans tinggi", () => {
    const preset = getHazardPreset("tsunami" as HazardType);
    expect(preset.affected).toBe(22500);
    expect(preset.kalurahanCount).toBe(14);
    expect(preset.areaKm2).toBe(38.0);
    expect(preset.corridorKm).toBe(28.0);
    expect(preset.kalurahanNames).toEqual(
      expect.arrayContaining(["Parangtritis", "Glagah", "Baron", "Kemadang"])
    );

    const profile = computeNeedsProfile({
      hazardType: "tsunami" as HazardType,
      affectedPeople: preset.affected,
      kalurahanCount: preset.kalurahanCount,
      kabupatenList: preset.kabupatenNames,
      riverLengthKm: preset.corridorKm,
      sitesCount: preset.sitesCount,
      sarSites: preset.sarSites,
    });

    const expectedDisplaced = Math.round(22500 * 0.85);
    const expectedInjured = Math.round(22500 * 0.035);
    expect(profile.inputSummary.displacedPeople).toBe(expectedDisplaced);
    expect(profile.inputSummary.injuredPeople).toBe(expectedInjured);

    const sar = profile.rows.find((r) => r.key === "kompetensi_sar")!;
    const perahu = profile.rows.find((r) => r.key === "peralatan_perahu_karet")!;
    const alatBerat = profile.rows.find((r) => r.key === "peralatan_alat_berat")!;
    const ambulans = profile.rows.find((r) => r.key === "peralatan_ambulans")!;

    expect(sar.required).toBe(25 * (preset.sarSites ?? 7));
    expect(sar.required).toBeGreaterThanOrEqual(150);
    expect(perahu.required).toBe(Math.ceil(expectedDisplaced / 120));
    expect(perahu.required).toBeGreaterThanOrEqual(100);
    expect(alatBerat.required).toBe(Math.ceil(28 / 3));
    expect(ambulans.required).toBeGreaterThanOrEqual(4);
    expect(ambulans.required).toBe(Math.max(4, Math.ceil(expectedInjured / 6)));
  });

  it("karhutla menghasilkan kebutuhan masker N95, pompa pemadam, dan layanan ISPA dengan air berbasis terdampak", () => {
    const preset = getHazardPreset("karhutla" as HazardType);
    expect(preset.affected).toBe(18000);
    expect(preset.kalurahanCount).toBe(10);
    expect(preset.areaKm2).toBe(85.0);

    const profile = computeNeedsProfile({
      hazardType: "karhutla" as HazardType,
      affectedPeople: preset.affected,
      kalurahanCount: preset.kalurahanCount,
      kabupatenList: preset.kabupatenNames,
      sitesCount: preset.sitesCount,
      sarSites: preset.sarSites,
    });

    expect(profile.inputSummary.displacedPeople).toBe(Math.round(18000 * 0.08));
    expect(profile.inputSummary.injuredPeople).toBe(Math.round(18000 * 0.005));

    const masker = profile.rows.find((r) => r.key === "peralatan_masker_n95");
    const pompa = profile.rows.find((r) => r.key === "peralatan_pompa_karhutla");
    const ispa = profile.rows.find((r) => r.key === "peralatan_oxygen_ispa");
    const dokter = profile.rows.find((r) => r.key === "tenaga_dokter")!;
    const perawat = profile.rows.find((r) => r.key === "tenaga_perawat")!;
    const air = profile.rows.find((r) => r.key === "spm_air_bersih")!;

    expect(masker).toBeDefined();
    expect(masker!.required).toBe(18000 * 2);
    expect(pompa).toBeDefined();
    expect(pompa!.required).toBeGreaterThan(0);
    expect(ispa).toBeDefined();
    expect(ispa!.required).toBeGreaterThan(0);
    expect(dokter.required).toBe(Math.ceil(18000 / 500));
    expect(perawat.required).toBe(Math.ceil(18000 / 200));
    expect(air.required).toBe(18000 * 15);
  });

  it("kekeringan menghasilkan trip truk tangki air 5.000 L dengan displaced === 0", () => {
    const preset = getHazardPreset("kekeringan");
    const profile = computeNeedsProfile({
      hazardType: "kekeringan",
      affectedPeople: preset.affected,
      kalurahanCount: preset.kalurahanCount,
      kabupatenList: preset.kabupatenNames,
    });

    expect(profile.inputSummary.displacedPeople).toBe(0);
    expect(profile.totals.waterLitersPerDay).toBe(preset.affected * 15);

    const trukTangki = profile.rows.find((r) => r.key === "peralatan_truk_tangki_air");
    expect(trukTangki).toBeDefined();
    expect(trukTangki!.required).toBe(Math.ceil((preset.affected * 15) / 5000));
    expect(trukTangki!.unit).toContain("trip");
  });

  it("banjir_bandang, likuifaksi, dan gelombang_ekstrem menghitung rumus matriks operasional secara akurat", () => {
    const bb = computeNeedsProfile({
      hazardType: "banjir_bandang" as HazardType,
      affectedPeople: 3400,
      kalurahanCount: 11,
      kabupatenList: ["Kulon Progo", "Bantul"],
      sitesCount: 6,
      sarSites: 4,
    });
    expect(bb.inputSummary.displacedPeople).toBe(Math.round(3400 * 0.45));
    expect(bb.rows.find((r) => r.key === "kompetensi_sar")!.required).toBe(18 * 4);
    expect(bb.rows.find((r) => r.key === "peralatan_alat_berat")!.required).toBe(3);
    expect(bb.rows.find((r) => r.key === "peralatan_perahu_karet")!.required).toBe(
      Math.ceil(Math.round(3400 * 0.45) / 250)
    );
    expect(bb.rows.find((r) => r.key === "peralatan_gergaji_mesin")?.required).toBeGreaterThan(0);

    const lik = computeNeedsProfile({
      hazardType: "likuifaksi" as HazardType,
      affectedPeople: 4100,
      kalurahanCount: 13,
      kabupatenList: ["Bantul", "Kulon Progo"],
      sitesCount: 5,
      sarSites: 3,
    });
    expect(lik.inputSummary.displacedPeople).toBe(Math.round(4100 * 0.8));
    expect(lik.rows.find((r) => r.key === "kompetensi_sar")!.required).toBe(20 * 3);
    expect(lik.rows.find((r) => r.key === "peralatan_alat_berat")!.required).toBe(5);
    expect(lik.rows.find((r) => r.key === "peralatan_ambulans")!.required).toBeGreaterThanOrEqual(3);

    const gel = computeNeedsProfile({
      hazardType: "gelombang_ekstrem" as HazardType,
      affectedPeople: 1650,
      kalurahanCount: 8,
      kabupatenList: ["Gunungkidul", "Bantul", "Kulon Progo"],
      sarSites: 4,
    });
    expect(gel.inputSummary.displacedPeople).toBe(Math.round(1650 * 0.1));
    expect(gel.rows.find((r) => r.key === "kompetensi_sar")!.required).toBe(8 * 4);
    expect(gel.rows.find((r) => r.key === "peralatan_perahu_penyelamat")?.required).toBe(8);
    expect(gel.rows.find((r) => r.key === "peralatan_ambulans")!.required).toBe(3);
  });

  it("API /api/v1/sim/incidents dan POST /api/v1/needs menerima seluruh 12 jenis bencana tanpa memutasi fingerprint", async () => {
    const { db } = await getReadyDb();
    await resetWorld(db, 2026);
    const fpBefore = await computeFingerprint(db);

    const simRes = await simIncidentsGet(
      new NextRequest("http://127.0.0.1:3000/api/v1/sim/incidents")
    );
    expect(simRes.status).toBe(200);
    const simBody = (await simRes.json()) as {
      ok: boolean;
      presetCount: number;
      incidents: IncidentRecord[];
    };
    expect(simBody.ok).toBe(true);
    expect(simBody.presetCount).toBe(12);

    const returnedHazards = new Set(simBody.incidents.map((i) => i.hazard));
    for (const h of EXPECTED_12_HAZARDS) {
      expect(returnedHazards.has(h as HazardType), `Simulasi harus memuat ${h}`).toBe(true);
    }

    // Pastikan Tsunami Pesisir Selatan tampil di scope DIY dan Karhutla tampil di scope NASIONAL
    const diyIncidents = simBody.incidents.filter((i) => i.regionScope === "DIY");
    const nasIncidents = simBody.incidents.filter((i) => i.regionScope === "NASIONAL");
    expect(diyIncidents.some((i) => i.hazard === ("tsunami" as HazardType))).toBe(true);
    expect(diyIncidents.some((i) => i.hazard === ("banjir_bandang" as HazardType))).toBe(true);
    expect(diyIncidents.some((i) => i.hazard === ("likuifaksi" as HazardType))).toBe(true);
    expect(diyIncidents.some((i) => i.hazard === ("gelombang_ekstrem" as HazardType))).toBe(true);
    expect(nasIncidents.some((i) => i.hazard === ("karhutla" as HazardType))).toBe(true);

    // POST /api/v1/needs untuk salah satu hazard baru (tsunami & karhutla)
    const postRes = await needsPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/needs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          hazardType: "karhutla",
          affectedPeople: 18000,
          kalurahanCount: 10,
          kabupatenList: ["Kota Palangkaraya", "Kota Pekanbaru"],
        }),
      })
    );
    expect(postRes.status).toBe(200);
    const postBody = (await postRes.json()) as {
      ok: boolean;
      hazardProfiles: unknown[];
      profile: { hazardType: string; rows: Array<{ key: string; required: number }> };
    };
    expect(postBody.ok).toBe(true);
    expect(postBody.hazardProfiles).toHaveLength(12);
    expect(postBody.profile.hazardType).toBe("karhutla");
    expect(
      postBody.profile.rows.find((r) => r.key === "peralatan_masker_n95")?.required
    ).toBe(36000);

    const fpAfter = await computeFingerprint(db);
    expect(fpAfter.fingerprint).toBe(fpBefore.fingerprint);
  });
});
