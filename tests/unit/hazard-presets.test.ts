import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import * as turf from "@turf/turf";
import { getReadyDb, resetGlobalDbForTests } from "@/db";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { resetWorld } from "@/lib/world/clock";
import { ALL_HAZARD_TYPES, computeNeedsProfile } from "@/lib/engines/needsProfile";
import {
  HAZARD_PRESETS,
  buildSimulationIncidents,
  getHazardPreset,
} from "@/lib/engines/hazardPresets";
import { GET as simIncidentsGet } from "@/app/api/v1/sim/incidents/route";
import type { IncidentRecord } from "@/lib/types/incident";

describe("RUX-2 7 Preset Skenario Bencana DIY & /api/v1/sim/incidents", () => {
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

  it("menyediakan tepat 12 preset bencana Indonesia dengan nilai affected, kalurahanCount, areaKm2, dan kabupatenCodes yang saling berbeda", () => {
    expect(ALL_HAZARD_TYPES).toHaveLength(12);

    const affectedSet = new Set<number>();
    const kalCountSet = new Set<number>();
    const areaSet = new Set<number>();
    const kabSignatureSet = new Set<string>();
    const needsSignatureSet = new Set<string>();

    for (const hazard of ALL_HAZARD_TYPES) {
      const preset = getHazardPreset(hazard);
      expect(preset).toBe(HAZARD_PRESETS[hazard]);
      expect(preset.hazard).toBe(hazard);
      expect(preset.scenarioName.length).toBeGreaterThan(5);
      expect(preset.affected).toBeGreaterThan(0);
      expect(preset.kalurahanCount).toBeGreaterThan(0);
      expect(preset.areaKm2).toBeGreaterThan(0);
      expect(preset.kabupatenCodes.length).toBeGreaterThan(0);
      expect(preset.kabupatenNames.length).toBe(preset.kabupatenCodes.length);
      expect(preset.kalurahanNames.length).toBeGreaterThanOrEqual(4);

      affectedSet.add(preset.affected);
      kalCountSet.add(preset.kalurahanCount);
      areaSet.add(preset.areaKm2);
      kabSignatureSet.add(preset.kabupatenCodes.slice().sort().join(","));

      // Validasi poligon GeoJSON preset lewat Turf.js
      expect(preset.polygonGeoJson.geometry.type).toBe("Polygon");
      expect(turf.area(preset.polygonGeoJson)).toBeGreaterThan(100_000);

      // Pastikan hasil needsProfile dari masing-masing preset berbeda total
      const profile = computeNeedsProfile({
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

      const sig = [
        profile.inputSummary.affectedPeople,
        profile.inputSummary.displacedPeople,
        profile.totals.posyanCount,
        profile.totals.waterLitersPerDay,
        ...profile.rows.map((r) => `${r.key}:${r.required}`),
      ].join("|");
      needsSignatureSet.add(sig);
    }

    // Seluruh 12 bencana punya angka affected, kalurahanCount, areaKm2, dan profil kebutuhan unik
    expect(affectedSet.size).toBe(12);
    expect(kalCountSet.size).toBe(12);
    expect(areaSet.size).toBe(12);
    expect(kabSignatureSet.size).toBeGreaterThanOrEqual(6);
    expect(needsSignatureSet.size).toBe(12);
  });

  it("menegakkan karakteristik unik: banjir butuh perahu karet, lahar dingin butuh alat berat, gempa MMI VII, kekeringan displaced=0 & air bersih besar", () => {
    const banjirPreset = getHazardPreset("banjir");
    expect(banjirPreset.affected).toBe(4850);
    expect(banjirPreset.kalurahanCount).toBe(7);
    expect(banjirPreset.areaKm2).toBe(6.4);
    expect(banjirPreset.corridorKm).toBe(14.2);
    expect(banjirPreset.kabupatenNames).toEqual(
      expect.arrayContaining(["Kota Yogyakarta", "Sleman", "Bantul"])
    );
    const banjirNeeds = computeNeedsProfile({
      hazardType: "banjir",
      affectedPeople: banjirPreset.affected,
      kalurahanCount: banjirPreset.kalurahanCount,
      kabupatenList: banjirPreset.kabupatenNames,
      riverLengthKm: banjirPreset.corridorKm,
    });
    expect(
      banjirNeeds.rows.find((r) => r.key === "peralatan_perahu_karet")!.required
    ).toBeGreaterThan(0);
    expect(
      banjirNeeds.rows.find((r) => r.key === "peralatan_alat_berat")!.required
    ).toBe(0);

    const laharPreset = getHazardPreset("lahar_dingin");
    expect(laharPreset.affected).toBe(2450);
    expect(laharPreset.kalurahanCount).toBe(5);
    expect(laharPreset.areaKm2).toBe(3.2);
    expect(laharPreset.corridorKm).toBe(10.6);
    const laharNeeds = computeNeedsProfile({
      hazardType: "lahar_dingin",
      affectedPeople: laharPreset.affected,
      kalurahanCount: laharPreset.kalurahanCount,
      kabupatenList: laharPreset.kabupatenNames,
      riverLengthKm: laharPreset.corridorKm,
    });
    expect(
      laharNeeds.rows.find((r) => r.key === "peralatan_alat_berat")!.required
    ).toBeGreaterThan(0);
    expect(
      laharNeeds.rows.find((r) => r.key === "peralatan_perahu_karet")!.required
    ).toBe(0);

    const gempaPreset = getHazardPreset("gempa");
    expect(gempaPreset.affected).toBe(16400);
    expect(gempaPreset.kalurahanCount).toBe(18);
    expect(gempaPreset.areaKm2).toBe(42.0);
    expect(gempaPreset.mmi).toBe(7);
    expect(gempaPreset.damagedHouses).toBe(450);

    const kekeringanPreset = getHazardPreset("kekeringan");
    expect(kekeringanPreset.affected).toBe(14500);
    expect(kekeringanPreset.kalurahanCount).toBe(12);
    expect(kekeringanPreset.areaKm2).toBe(65.0);
    expect(kekeringanPreset.kabupatenNames).toEqual(
      expect.arrayContaining(["Gunungkidul", "Kulon Progo"])
    );
    const kekeringanNeeds = computeNeedsProfile({
      hazardType: "kekeringan",
      affectedPeople: kekeringanPreset.affected,
      kalurahanCount: kekeringanPreset.kalurahanCount,
      kabupatenList: kekeringanPreset.kabupatenNames,
      riverLengthKm: kekeringanPreset.corridorKm,
    });
    expect(kekeringanNeeds.inputSummary.displacedPeople).toBe(0);
    expect(kekeringanNeeds.totals.waterLitersPerDay).toBe(14500 * 15);
  });

  it("GET /api/v1/sim/incidents mengembalikan katalog simulasi fiktif deterministik termasuk Banjir Kali Code tanpa memutasi fingerprint dunia", async () => {
    const { db } = await getReadyDb();
    await resetWorld(db, 2026);
    const fpBefore = await computeFingerprint(db);

    const res = await simIncidentsGet(
      new NextRequest("http://127.0.0.1:3000/api/v1/sim/incidents")
    );
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      ok: boolean;
      mode: string;
      worldTime: string;
      incidents: IncidentRecord[];
    };

    expect(body.ok).toBe(true);
    expect(body.mode).toBe("simulation");
    expect(body.incidents.length).toBeGreaterThanOrEqual(7);

    // Wajib ada pin Banjir Kali Code dan seluruh 7 jenis bencana
    expect(
      body.incidents.some(
        (i) => i.hazard === "banjir" && i.title.toLowerCase().includes("kali code")
      )
    ).toBe(true);
    const hazardsReturned = new Set(body.incidents.map((i) => i.hazard));
    for (const h of ALL_HAZARD_TYPES) {
      expect(hazardsReturned.has(h)).toBe(true);
    }

    // Semua insiden simulasi mematuhi isolasi & aturan domain MDMC
    for (const inc of body.incidents) {
      expect(inc.mode).toBe("simulation");
      expect(inc.sourceType).toBe("SIMULASI");
      expect(inc.verificationStatus).toBe("SIMULASI");
      expect(inc.officialStatus).toBeNull();
      expect(inc.affectedLow).toBeLessThan(inc.affected);
      expect(inc.affectedHigh).toBeGreaterThan(inc.affected);
      expect(inc.vulnerable.lansia).toBeGreaterThan(0);
    }

    // Deterministik penuh & fingerprint tidak berubah
    const det1 = buildSimulationIncidents("2026-12-07T09:00:00+07:00");
    const det2 = buildSimulationIncidents("2026-12-07T09:00:00+07:00");
    expect(JSON.stringify(det1)).toBe(JSON.stringify(det2));

    const fpAfter = await computeFingerprint(db);
    expect(fpAfter.fingerprint).toBe(fpBefore.fingerprint);
  });

  it("GET /api/v1/sim/incidents mendukung filter ?region=diy (12 skenario DIY) dan ?region=nasional (12 skenario Nasional)", async () => {
    const diyRes = await simIncidentsGet(
      new NextRequest("http://127.0.0.1:3000/api/v1/sim/incidents?region=diy")
    );
    expect(diyRes.status).toBe(200);
    const diyBody = (await diyRes.json()) as {
      ok: boolean;
      incidents: IncidentRecord[];
    };
    expect(diyBody.ok).toBe(true);
    expect(diyBody.incidents).toHaveLength(12);
    expect(diyBody.incidents.every((i) => i.regionScope === "DIY")).toBe(true);
    expect(
      diyBody.incidents.some((i) => i.id === "sim_banjir_kali_code")
    ).toBe(true);

    const nasRes = await simIncidentsGet(
      new NextRequest("http://127.0.0.1:3000/api/v1/sim/incidents?region=nasional")
    );
    expect(nasRes.status).toBe(200);
    const nasBody = (await nasRes.json()) as {
      ok: boolean;
      incidents: IncidentRecord[];
    };
    expect(nasBody.ok).toBe(true);
    expect(nasBody.incidents).toHaveLength(12);
    expect(nasBody.incidents.every((i) => i.regionScope === "NASIONAL")).toBe(true);
    expect(
      nasBody.incidents.some((i) => i.id === "sim_nas_banjir_jabodetabek")
    ).toBe(true);
    expect(
      nasBody.incidents.some((i) => i.id === "sim_banjir_kali_code")
    ).toBe(false);
    const nasHazards = new Set(nasBody.incidents.map((i) => i.hazard));
    for (const h of ALL_HAZARD_TYPES) {
      expect(nasHazards.has(h)).toBe(true);
    }
  });
});
