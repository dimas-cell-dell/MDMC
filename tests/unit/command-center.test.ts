import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { getHazardPreset } from "@/lib/engines/hazardPresets";
import { POST as kelasResponsPost } from "@/app/api/v1/kelas-respons/route";
import {
  buildQrdRouteGeoJson,
  shouldBlockTourRouteForLiveMode,
  shouldShowTourNavItem,
} from "@/lib/radar/commandHelpers";

describe("RUX-3 Pusat Komando Beranda Terpadu & Navbar Kondisional", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeAll(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    const { db } = await getReadyDb();
    await seedDatabase(db);
    await resetWorld(db, 2026);
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("menampilkan menu Tur 20 Bab HANYA di Mode Simulasi dan menjaga guard rute /tur di Mode Live", () => {
    expect(shouldShowTourNavItem("live")).toBe(false);
    expect(shouldShowTourNavItem("simulation")).toBe(true);

    // Akses langsung /tur saat Mode Live -> tampilkan kartu transisi ramah
    expect(
      shouldBlockTourRouteForLiveMode({
        mode: "live",
        pathname: "/tur",
        autoplayParam: false,
        tourStageParam: false,
        urlModeParam: null,
        hasExplicitSavedLive: false,
      })
    ).toBe(true);

    // Akses /tur/8 dengan ?mode=live atau live tersimpan eksplisit -> tampilkan kartu transisi
    expect(
      shouldBlockTourRouteForLiveMode({
        mode: "live",
        pathname: "/tur/8",
        autoplayParam: false,
        tourStageParam: false,
        urlModeParam: "live",
        hasExplicitSavedLive: false,
      })
    ).toBe(true);
    expect(
      shouldBlockTourRouteForLiveMode({
        mode: "live",
        pathname: "/tur/8",
        autoplayParam: false,
        tourStageParam: false,
        urlModeParam: null,
        hasExplicitSavedLive: true,
      })
    ).toBe(true);

    // Autoplay / TourStage / Mode Simulasi / deep-link baru tanpa live eksplisit -> tidak diblokir
    expect(
      shouldBlockTourRouteForLiveMode({
        mode: "live",
        pathname: "/tur",
        autoplayParam: true,
        tourStageParam: false,
        urlModeParam: null,
        hasExplicitSavedLive: true,
      })
    ).toBe(false);
    expect(
      shouldBlockTourRouteForLiveMode({
        mode: "live",
        pathname: "/tur/14",
        autoplayParam: false,
        tourStageParam: false,
        urlModeParam: null,
        hasExplicitSavedLive: false,
      })
    ).toBe(false);
    expect(
      shouldBlockTourRouteForLiveMode({
        mode: "simulation",
        pathname: "/tur",
        autoplayParam: false,
        tourStageParam: false,
        urlModeParam: null,
        hasExplicitSavedLive: false,
      })
    ).toBe(false);
  });

  it("buildQrdRouteGeoJson membangun rute LineString GeoJSON valid dari tiap unit ke titik bencana", () => {
    const target: [number, number] = [110.371, -7.798];
    const fc = buildQrdRouteGeoJson(target, [
      {
        unitId: "u-1",
        name: "RS PKU Muhammadiyah Yogyakarta",
        categoryLabel: "RS PKU Muhammadiyah",
        lat: -7.8004,
        lng: 110.3623,
        distanceKm: 1.0,
        estimatedMinutes: 6,
      },
      {
        unitId: "u-2",
        name: "MDMC PDM Kota Yogyakarta",
        categoryLabel: "Unit MDMC",
        lat: -7.7955,
        lng: 110.3782,
        distanceKm: 0.9,
        estimatedMinutes: 7,
      },
    ]);

    expect(fc.type).toBe("FeatureCollection");
    expect(fc.features).toHaveLength(2);
    for (const f of fc.features) {
      expect(f.geometry.type).toBe("LineString");
      expect(f.geometry.coordinates.length).toBeGreaterThanOrEqual(2);
      const last = f.geometry.coordinates[f.geometry.coordinates.length - 1];
      expect(last).toEqual(target);
      expect(typeof f.properties?.unitName).toBe("string");
    }
  });

  it("POST /api/v1/kelas-respons mengevaluasi insiden spesifik (Banjir Kali Code -> B, Lahar Sleman -> C, Lintas Provinsi -> A) tanpa mutasi fingerprint", async () => {
    const { db } = await getReadyDb();
    const fpBefore = await computeFingerprint(db);

    // 1. Banjir Kali Code (3 kabupaten: Kota Yogyakarta, Sleman, Bantul -> Kelas B)
    const banjir = getHazardPreset("banjir");
    const resBanjir = await kelasResponsPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/kelas-respons", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          eventId: banjir.id,
          hazardType: banjir.hazard,
          affectedPeople: banjir.affected,
          kalurahanCount: banjir.kalurahanCount,
          kabupatenList: banjir.kabupatenNames,
          riverLengthKm: banjir.corridorKm,
        }),
      })
    );
    expect(resBanjir.status).toBe(200);
    const bodyBanjir = (await resBanjir.json()) as {
      ok: boolean;
      internalLabel: string;
      officialStatus: null;
      evaluation: {
        proposedClass: string;
        kabupatenCount: number;
        rasioCukupDaerah: number;
        rasioCukupWilayah: number;
      };
    };
    expect(bodyBanjir.ok).toBe(true);
    expect(bodyBanjir.internalLabel).toBe("Internal MDMC (usulan)");
    expect(bodyBanjir.officialStatus).toBeNull();
    expect(bodyBanjir.evaluation.kabupatenCount).toBe(3);
    expect(bodyBanjir.evaluation.proposedClass).toBe("B");

    // 2. Lahar Dingin Sleman (1 kabupaten, dampak sedang -> Kelas C)
    const resLahar = await kelasResponsPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/kelas-respons", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          eventId: "sim_lahar_sleman_test",
          hazardType: "lahar_dingin",
          affectedPeople: 2185,
          kalurahanCount: 5,
          kabupatenList: ["Sleman"],
          riverLengthKm: 10.6,
        }),
      })
    );
    expect(resLahar.status).toBe(200);
    const bodyLahar = (await resLahar.json()) as {
      ok: boolean;
      evaluation: { proposedClass: string; rasioCukupDaerah: number };
    };
    expect(bodyLahar.ok).toBe(true);
    expect(bodyLahar.evaluation.proposedClass).toBe("C");
    expect(bodyLahar.evaluation.rasioCukupDaerah).toBeGreaterThanOrEqual(0.8);

    // 3. Gempa Lintas Provinsi (provinsiCount >= 2 -> Kelas A)
    const gempa = getHazardPreset("gempa");
    const resGempa = await kelasResponsPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/kelas-respons", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          eventId: gempa.id,
          hazardType: gempa.hazard,
          affectedPeople: gempa.affected,
          kalurahanCount: gempa.kalurahanCount,
          kabupatenList: gempa.kabupatenNames,
          provinsiCount: 2,
          mmi: gempa.mmi,
        }),
      })
    );
    expect(resGempa.status).toBe(200);
    const bodyGempa = (await resGempa.json()) as {
      ok: boolean;
      evaluation: { proposedClass: string };
    };
    expect(bodyGempa.ok).toBe(true);
    expect(bodyGempa.evaluation.proposedClass).toBe("A");

    // Pastikan fingerprint tidak berubah sama sekali
    const fpAfter = await computeFingerprint(db);
    expect(fpAfter.fingerprint).toBe(fpBefore.fingerprint);
  });
});
