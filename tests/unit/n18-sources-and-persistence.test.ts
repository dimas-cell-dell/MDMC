import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import {
  liveCache,
  liveIncidents,
  liveIncidentTimeline,
  worldEvents,
} from "@/db/schema";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import { clearConditionalSourceCache } from "@/lib/live/singleFlight";
import {
  aggregateLiveIncidents,
  clearLiveAggregatorCache,
} from "@/lib/live/aggregator";
import {
  extractExplicitWaterLevelCm,
  parseBnpbGeoportalFeatures,
} from "@/lib/live/bnpbGeoportalSource";
import {
  PVMBG_CATALOG_RELEASE_DATE,
  PVMBG_VOLCANO_CATALOG,
  fetchPvmbgVolcanoStatus,
  parsePvmbgLivePayload,
  parsePvmbgMagmaHtml,
} from "@/lib/live/pvmbgVolcanoSource";
import {
  parseDarwinVaacPayload,
} from "@/lib/live/darwinVaacSource";
import { fetchBmkgIncidents } from "@/lib/live/bmkgQuakeSource";
import {
  clearAirQualityCache,
  computeIndonesiaIspu,
  getAirQualityReport,
} from "@/lib/live/airQuality";
import { GET as airQualityGet } from "@/app/api/v1/live/air-quality/route";
import {
  deleteLiveIncidentsByIds,
  getLiveIncidentWithTimeline,
} from "@/lib/live/livePersistence";
import { evaluateIncidentLifecycle } from "@/lib/live/lifecycleEngine";

const T0 = Date.parse("2026-12-07T08:00:00.000Z");

describe("N18-1 — Persistensi Live DB, 4 Sumber Otoritas (BNPB/PVMBG/VAAC/ShakeMap), & API ISPU", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;
  const createdIncidentIds: string[] = [];

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    clearBmkgMemoryCache();
    clearConditionalSourceCache();
    clearLiveAggregatorCache();
    clearAirQualityCache();
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    await opsDb.delete(liveCache);
    await db.delete(worldEvents);
    await opsDb.delete(liveIncidentTimeline);
    await opsDb.delete(liveIncidents);
  });

  afterAll(async () => {
    try {
      if (createdIncidentIds.length > 0) {
        const { db: opsDb } = await getReadyOpsDb();
        await deleteLiveIncidentsByIds(opsDb, createdIncidentIds);
      }
    } catch {
      // Abaikan jika :memory: sudah ditutup
    }
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("1. Anti-Bug BNPB: 250 rumah terendam tanpa satuan cm/m menghasilkan submergedHouses === 250 & waterLevelCm === null (TIDAK pernah 2500), dan tidak melabeli karhutla sebagai banjir", () => {
    expect(
      extractExplicitWaterLevelCm("Banjir merendam 250 rumah warga di Demak.")
    ).toBeNull();
    expect(
      extractExplicitWaterLevelCm("Tinggi genangan air mencapai 85 cm di permukiman.")
    ).toBe(85);
    expect(
      extractExplicitWaterLevelCm("Ketinggian air banjir mencapai 1,4 m pada pagi hari.")
    ).toBe(140);

    const incidents = parseBnpbGeoportalFeatures(
      {
        features: [
          {
            attributes: {
              OBJECTID: 9001,
              kejadian: "BANJIR",
              provinsi: "Jawa Tengah",
              kabupaten: "Demak",
              tanggal: T0 - 2 * 3_600_000,
              rumah_terendam: 250,
              rumah_rusak_berat: 4,
              rumah_rusak_sedang: 6,
              rumah_rusak_ringan: 12,
              terdampak: 980,
              mengungsi: 210,
              kronologis:
                "Hujan lebat memicu luapan sungai yang merendam 250 rumah warga di Kecamatan Karanganyar.",
            },
            geometry: { x: 110.638, y: -6.894 },
          },
          {
            attributes: {
              OBJECTID: 9002,
              kejadian: "BANJIR",
              provinsi: "DKI Jakarta",
              kabupaten: "Jakarta Timur",
              tanggal: T0 - 1 * 3_600_000,
              rumah_terendam: 40,
              kronologis:
                "Luapan Kali Ciliwung merendam 40 rumah dengan tinggi genangan 120 cm.",
            },
            geometry: { x: 106.866, y: -6.225 },
          },
          {
            attributes: {
              OBJECTID: 9003,
              kejadian: "KEBAKARAN HUTAN DAN LAHAN",
              provinsi: "Kalimantan Tengah",
              kabupaten: "Palangka Raya",
              tanggal: T0 - 3 * 3_600_000,
              kronologis: "Karhutla membakar 15 hektar lahan gambut kering.",
            },
            geometry: { x: 113.921, y: -2.213 },
          },
        ],
      },
      T0
    );

    expect(incidents).toHaveLength(3);

    const demak = incidents.find((i) => i.title.includes("Demak"))!;
    expect(demak).toBeDefined();
    expect(demak.sourceType).toBe("BNPB");
    expect(demak.authorityCode).toBe("BNPB");
    expect(demak.trustTier).toBe("TIER_1_OTORITAS");
    expect(demak.officialStatus).toContain("BNPB");
    expect(demak.submergedHouses).toBe(250);
    expect(demak.damagedHouses).toBe(22);
    expect(demak.waterLevelCm).toBeNull();
    expect(demak.waterLevelCm).not.toBe(2500);

    const jaktim = incidents.find((i) => i.title.includes("Jakarta Timur"))!;
    expect(jaktim.submergedHouses).toBe(40);
    expect(jaktim.waterLevelCm).toBe(120);

    const karhutla = incidents.find((i) => i.title.includes("Palangka Raya"))!;
    expect(karhutla.hazard).toBe("karhutla");
    expect(karhutla.hazard).not.toBe("banjir");
  });

  it("2. Anti-Bug Darwin VAAC: buletin ADVISORY TERMINATED / noVaExpected: true dipetakan ke SELESAI_ARSIP, sedangkan buletin aktif mempertahankan poligon observed & forecast", () => {
    const parsed = parseDarwinVaacPayload(
      {
        advisories: [
          {
            advisoryNumber: "2026/114",
            volcanoName: "Lewotobi Laki-Laki",
            issuedAt: "2026-12-07T06:30:00.000Z",
            lat: -8.542,
            lng: 122.775,
            flightLevel: "FL180",
            noVaExpected: true,
            rawText:
              "VA ADVISORY DTG: 20261207/0630Z VAAC: DARWIN VOLCANO: LEWOTOBI LAKI-LAKI PSN: S0832 E12246 OBS VA CLD: NO VA EXP RMK: ADVISORY TERMINATED.",
          },
          {
            advisoryNumber: "2026/115",
            volcanoName: "Ibu",
            issuedAt: "2026-12-07T07:15:00.000Z",
            lat: 1.488,
            lng: 127.63,
            flightLevel: "FL150",
            noVaExpected: false,
            rawText:
              "VA ADVISORY DTG: 20261207/0715Z VAAC: DARWIN VOLCANO: IBU PSN: N0129 E12738 OBS VA CLD: SFC/FL150 N0135 E12735 - N0125 E12755 - N0115 E12740 - N0128 E12725",
            observedPolygon: [
              [127.58, 1.58],
              [127.92, 1.42],
              [127.66, 1.25],
              [127.42, 1.46],
              [127.58, 1.58],
            ],
            forecast6hPolygon: [
              [127.5, 1.65],
              [128.05, 1.4],
              [127.7, 1.15],
              [127.35, 1.45],
              [127.5, 1.65],
            ],
          },
        ],
      },
      T0
    );

    expect(parsed.advisories).toHaveLength(2);
    expect(parsed.incidents).toHaveLength(2);

    const terminatedInc = parsed.incidents.find((i) =>
      i.title.includes("Lewotobi")
    )!;
    expect(terminatedInc).toBeDefined();
    expect(terminatedInc.vaacMeta?.terminated).toBe(true);
    expect(terminatedInc.vaacMeta?.noVaExpected).toBe(true);
    expect(terminatedInc.lifecycleStatus).toBe("SELESAI_ARSIP");
    expect(terminatedInc.severity).not.toBe("awas");

    // Setelah melewati lifecycleEngine pun tetap SELESAI_ARSIP (tidak kembali aktif!)
    const lc = evaluateIncidentLifecycle(terminatedInc, {}, { nowMs: T0 });
    expect(lc.lifecycleStatus).toBe("SELESAI_ARSIP");
    expect(lc.crossCheckMeta.result).toBe("RESOLVED");

    const activeInc = parsed.incidents.find((i) => i.title.includes("Ibu"))!;
    expect(activeInc.sourceType).toBe("VAAC");
    expect(activeInc.authorityCode).toBe("VAAC");
    expect(activeInc.trustTier).toBe("TIER_1_OTORITAS");
    expect(activeInc.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(activeInc.vaacMeta?.flightLevel).toBe("FL150");
    expect(activeInc.vaacMeta?.polygons.observed?.geometry.type).toBe("Polygon");
    expect(activeInc.vaacMeta?.polygons.forecast6h?.geometry.type).toBe("Polygon");
  });

  it("3. Anti-Bug Timestamp Gunung Api PVMBG & BMKG ShakeMap: katalog 40+ gunung api ber-dataOrigin jujur tanpa timestamp sintetis, dan ShakeMap BMKG terekstrak lengkap", async () => {
    expect(PVMBG_VOLCANO_CATALOG.length).toBeGreaterThanOrEqual(40);
    const merapi = PVMBG_VOLCANO_CATALOG.find((v) =>
      v.name.toLowerCase().includes("merapi")
    );
    expect(merapi).toBeDefined();
    expect(merapi?.dataOrigin).toBe("katalog_pvmbg");
    expect(merapi?.releasedAt).toBe(PVMBG_CATALOG_RELEASE_DATE);
    expect(merapi?.dangerRadiusKm).toBeGreaterThan(0);

    // Panggil offline pada dua waktu berbeda -> releasedAt katalog TIDAK bergeser sintetis (now - 4 jam)
    const offlineT1 = await fetchPvmbgVolcanoStatus({
      fetchFn: vi.fn().mockRejectedValue(new Error("offline")),
      nowMs: () => T0,
    });
    const offlineT2 = await fetchPvmbgVolcanoStatus({
      fetchFn: vi.fn().mockRejectedValue(new Error("offline")),
      nowMs: () => T0 + 3_600_000 * 5,
    });
    expect(offlineT1.status).toBe("offline");
    expect(offlineT1.catalog.length).toBeGreaterThanOrEqual(40);
    expect(offlineT1.catalog[0].dataOrigin).toBe("katalog_pvmbg");
    expect(offlineT1.catalog[0].releasedAt).toBe(offlineT2.catalog[0].releasedAt);
    expect(offlineT1.catalog[0].releasedAt).toBe(PVMBG_CATALOG_RELEASE_DATE);

    // Parse pembaruan live PVMBG memakai tanggal rilis nyata dari payload
    const liveParsed = parsePvmbgLivePayload([
      {
        name: "Gunung Merapi",
        levelNumber: 3,
        activityLevel: "Level III Siaga",
        dangerRadiusKm: 7,
        releasedAt: "2026-12-07T06:00:00+07:00",
        summary: "Guguran lava pijar teramati ke arah Kali Bebeng sejauh 1.600 meter.",
      },
    ]);
    expect(liveParsed.incidents).toHaveLength(1);
    expect(liveParsed.incidents[0].volcanoMeta?.dataOrigin).toBe("live_magma");
    expect(liveParsed.incidents[0].volcanoMeta?.releasedAt).toBe(
      "2026-12-07T06:00:00+07:00"
    );
    expect(liveParsed.incidents[0].officialStatus).toContain("PVMBG");

    // BMKG ShakeMap & Felt Report
    const bmkgFetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("autogempa.json")) {
        return new Response(
          JSON.stringify({
            Infogempa: {
              gempa: {
                Tanggal: "07 Des 2026",
                Jam: "14:15:00 WIB",
                DateTime: "2026-12-07T07:15:00+00:00",
                Coordinates: "-8.45,110.28",
                Lintang: "8.45 LS",
                Bujur: "110.28 BT",
                Magnitude: "5.4",
                Kedalaman: "16 km",
                Wilayah: "Pusat gempa berada di laut 58 km BaratDaya Bantul",
                Potensi: "Tidak berpotensi tsunami",
                Dirasakan: "IV Bantul, III Yogyakarta, III Sleman",
                Shakemap: "20261207141500.mmi.jpg",
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ Infogempa: { gempa: [] } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const bmkgRes = await fetchBmkgIncidents({
      fetchFn: bmkgFetch,
      nowMs: () => T0,
      forceRefresh: true,
    });
    expect(bmkgRes.incidents[0].shakemapUrl).toBe(
      "https://data.bmkg.go.id/DataMKG/TEWS/20261207141500.mmi.jpg"
    );
    expect(bmkgRes.incidents[0].feltReport).toBe(
      "IV Bantul, III Yogyakarta, III Sleman"
    );
  });

  it("4. Persistensi & Isolasi: upsert live_incidents menyimpan kronologi di live_incident_timeline tanpa menulis 1 baris pun ke world_events, dan mendukung filter periode 7D/30D", async () => {
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("autogempa.json")) {
        return new Response(
          JSON.stringify({
            Infogempa: {
              gempa: {
                Tanggal: "07 Des 2026",
                Jam: "14:30:00 WIB",
                DateTime: "2026-12-07T07:30:00+00:00",
                Coordinates: "-8.45,110.28",
                Lintang: "8.45 LS",
                Bujur: "110.28 BT",
                Magnitude: "5.4",
                Kedalaman: "18 km",
                Wilayah: "Pusat gempa berada di laut 55 km BaratDaya Bantul",
                Potensi: "Tidak berpotensi tsunami",
                Dirasakan: "IV Bantul, III Yogyakarta",
                Shakemap: "20261207143000.mmi.jpg",
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("gempadirasakan.json")) {
        return new Response(JSON.stringify({ Infogempa: { gempa: [] } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("gis.bnpb.go.id")) {
        return new Response(
          JSON.stringify({
            features: [
              {
                attributes: {
                  OBJECTID: 777,
                  kejadian: "BANJIR",
                  provinsi: "Jawa Tengah",
                  kabupaten: "Demak",
                  tanggal: T0 - 3_600_000,
                  rumah_terendam: 180,
                  terdampak: 720,
                  mengungsi: 150,
                  kronologis: "Banjir merendam 180 rumah warga di Demak.",
                },
                geometry: { x: 110.638, y: -6.894 },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const res = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => T0,
      forceRefresh: true,
    });

    expect(res.ok).toBe(true);
    expect(res.incidents.length).toBeGreaterThanOrEqual(2);
    expect(res.sourcesStatus.bnpb_geoportal?.status).toBe("ok");
    expect(res.sourcesStatus.pvmbg_magma).toBeDefined();
    expect(res.sourcesStatus.darwin_vaac).toBeDefined();

    // Periksa tabel live_incidents & live_incident_timeline terisi
    const savedRows = await opsDb.select().from(liveIncidents);
    expect(savedRows.length).toBeGreaterThanOrEqual(2);

    const bnpbRow = savedRows.find((r) => r.regency.includes("Demak"));
    expect(bnpbRow).toBeDefined();
    expect(bnpbRow?.submergedHouses).toBe(180);
    expect(bnpbRow?.waterLevelCm).toBeNull();
    createdIncidentIds.push(...savedRows.map((r) => r.id));

    const bmkgRow = savedRows.find((r) => r.id.startsWith("live_bmkg_"));
    expect(bmkgRow).toBeDefined();
    expect(bmkgRow?.shakemapUrl).toContain("20261207143000.mmi.jpg");
    expect(bmkgRow?.feltReport).toContain("IV Bantul");

    const timelineRows = await opsDb
      .select()
      .from(liveIncidentTimeline)
      .where(eq(liveIncidentTimeline.incidentId, bmkgRow!.id));
    expect(timelineRows.length).toBeGreaterThanOrEqual(1);
    expect(timelineRows[0].eventType).toBe("BMKG_ALERT");

    const detail = await getLiveIncidentWithTimeline(opsDb, bmkgRow!.id);
    expect(detail?.incident.id).toBe(bmkgRow!.id);
    expect(detail?.timeline.length).toBeGreaterThanOrEqual(1);

    // Masukkan 1 arsip historis berumur 10 hari di live_incidents -> muncul di period=30D, tidak di period=7D
    const tenDaysAgoIso = new Date(T0 - 10 * 24 * 3_600_000).toISOString();
    await opsDb.insert(liveIncidents).values({
      id: "live_archive_10d_test",
      title: "Arsip Banjir 10 Hari Lalu di Kebumen",
      hazardType: "banjir",
      province: "Jawa Tengah",
      regency: "Kebumen",
      localMention: "Kebumen",
      lat: -7.67,
      lng: 109.65,
      geoPrecision: "kabupaten",
      trustTier: "TIER_1_OTORITAS",
      lifecycleStatus: "SELESAI_ARSIP",
      confirmationState: "CONFIRMED_BY_NEWS",
      officialStatus: "BNPB Geoportal: Banjir — Kebumen",
      internalAlertLevel: "waspada",
      damagedHouses: 0,
      submergedHouses: 60,
      waterLevelCm: 50,
      affectedEstimate: 240,
      displacedEstimate: 40,
      shakemapUrl: null,
      feltReport: null,
      sourcesJson: "[]",
      metadataJson: JSON.stringify({
        regionScope: "NASIONAL",
        sourceType: "BNPB",
        authorityCode: "BNPB",
        sourceName: "BNPB Geoportal (Resmi)",
        summary: "Arsip banjir 10 hari lalu.",
      }),
      firstSeenAt: tenDaysAgoIso,
      lastSeenAt: tenDaysAgoIso,
      eventTime: tenDaysAgoIso,
    });
    createdIncidentIds.push("live_archive_10d_test");

    const res7d = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => T0,
      periodFilter: "7D",
    });
    expect(res7d.incidents.some((i) => i.id === "live_archive_10d_test")).toBe(
      false
    );

    const res30d = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => T0,
      periodFilter: "30D",
    });
    expect(res30d.incidents.some((i) => i.id === "live_archive_10d_test")).toBe(
      true
    );

    // Isolasi mutlak: 0 baris di world_events!
    const simEvents = await db.select().from(worldEvents);
    expect(simEvents).toHaveLength(0);
  });

  it("5. ISPU API: konversi PM2.5/PM10 ke kategori ISPU Indonesia akurat dan mengembalikan fallback aman saat luring", async () => {
    const baik = computeIndonesiaIspu({ pm25: 10, pm10: 35 });
    expect(baik.category).toBe("Baik");
    expect(baik.score).toBeLessThanOrEqual(50);

    const sedang = computeIndonesiaIspu({ pm25: 35, pm10: 80 });
    expect(sedang.category).toBe("Sedang");
    expect(sedang.score).toBeGreaterThan(50);
    expect(sedang.score).toBeLessThanOrEqual(100);

    const tidakSehat = computeIndonesiaIspu({ pm25: 110, pm10: 140 });
    expect(tidakSehat.category).toBe("Tidak Sehat");
    expect(tidakSehat.score).toBeGreaterThan(100);
    expect(tidakSehat.score).toBeLessThanOrEqual(200);
    expect(tidakSehat.healthAdvice).toMatch(/N95/i);

    const sangatTidakSehat = computeIndonesiaIspu({ pm25: 205, pm10: 360 });
    expect(sangatTidakSehat.category).toBe("Sangat Tidak Sehat");
    expect(sangatTidakSehat.score).toBeGreaterThan(200);
    expect(sangatTidakSehat.score).toBeLessThanOrEqual(300);

    const berbahaya = computeIndonesiaIspu({ pm25: 320, pm10: 480 });
    expect(berbahaya.category).toBe("Berbahaya");
    expect(berbahaya.score).toBeGreaterThan(300);
    expect(berbahaya.healthAdvice).toMatch(/Oksigen|ISPA|N95/i);

    // Mode daring (mock Open-Meteo)
    const mockOpenMeteo = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          latitude: -7.7956,
          longitude: 110.3695,
          current: {
            time: "2026-12-07T15:00",
            pm2_5: 78.5,
            pm10: 112.0,
            carbon_monoxide: 420,
            nitrogen_dioxide: 24,
            sulphur_dioxide: 12,
            ozone: 68,
          },
          hourly: {
            time: [
              "2026-12-07T12:00",
              "2026-12-07T13:00",
              "2026-12-07T14:00",
              "2026-12-07T15:00",
            ],
            pm2_5: [42, 55, 68, 78.5],
            pm10: [70, 88, 102, 112],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    });

    const onlineReport = await getAirQualityReport({
      lat: -7.7956,
      lng: 110.3695,
      range: "24H",
      fetchFn: mockOpenMeteo,
      nowMs: () => T0,
    });
    expect(onlineReport.ok).toBe(true);
    expect(onlineReport.isOfflineFallback).toBe(false);
    expect(onlineReport.ispu.category).toBe("Tidak Sehat");
    expect(onlineReport.series.length).toBeGreaterThanOrEqual(4);

    // Mode luring pada Route Handler GET /api/v1/live/air-quality -> tetap HTTP 200 fallback aman
    clearAirQualityCache();
    clearConditionalSourceCache(["open_meteo_air_quality"]);
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("ENOTFOUND offline"));
    try {
      const apiRes = await airQualityGet(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/live/air-quality?lat=-7.7956&lng=110.3695&range=7D"
        )
      );
      expect(apiRes.status).toBe(200);
      const body = (await apiRes.json()) as {
        ok: boolean;
        isOfflineFallback: boolean;
        ispu: { category: string; score: number };
        series: unknown[];
      };
      expect(body.ok).toBe(true);
      expect(body.isOfflineFallback).toBe(true);
      expect(body.ispu.score).toBeGreaterThanOrEqual(0);
      expect(body.series.length).toBeGreaterThanOrEqual(7);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("6. Parser format nyata BoM Darwin VAAC (object map ICAO +6/+12/+18 HR) dan HTML resmi MAGMA Indonesia berjalan akurat", () => {
    const bomPayload = {
      total: 1,
      advisories: {
        "5": {
          name: "SEMERU 263300",
          graphic: "IDY65295.png",
          isBackup: false,
          text:
            '<p class="product">FVAU02 ADRM 080400<br />VA ADVISORY<br />DTG: 20261208/0400Z<br />VAAC: DARWIN<br />VOLCANO: SEMERU 263300<br />PSN: S0806 E11255<br />AREA: INDONESIA<br />ADVISORY NR: 2026/1397<br />EST VA CLD: SFC/FL150 S0802 E11303 - S0813 E11301 - S0816<br />E11149 - S0753 E11143 - S0734 E11155 MOV W 15KT<br />FCST VA CLD +6 HR: 08/0940Z SFC/FL150 S0813 E11300 - S0816<br />E11146 - S0752 E11142 - S0731 E11152 - S0800 E11302<br />FCST VA CLD +12 HR: 08/1540Z SFC/FL150 S0804 E11302 - S0814<br />E11300 - S0815 E11145 - S0749 E11141 - S0734 E11202<br />FCST VA CLD +18 HR: 08/2140Z SFC/FL150 S0804 E11302 - S0813<br />E11259 - S0755 E11145 - S0735 E11145 - S0723 E11202<br />NXT ADVISORY: NO LATER THAN 20261208/1000Z=</p>',
        },
      },
    };

    const parsedVaac = parseDarwinVaacPayload(bomPayload, T0);
    expect(parsedVaac.advisories).toHaveLength(1);
    const semeru = parsedVaac.advisories[0];
    expect(semeru.volcanoName).toBe("Gunung Semeru");
    expect(semeru.advisoryNumber).toBe("2026/1397");
    expect(semeru.flightLevel).toBe("SFC/FL150");
    expect(semeru.movementText).toBe("MOV W 15KT");
    expect(semeru.graphicUrl).toBe("https://www.bom.gov.au/fwo/IDY65295.png");
    expect(semeru.terminated).toBe(false);
    expect(semeru.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(semeru.polygons.observed?.geometry.type).toBe("Polygon");
    expect(semeru.polygons.forecast6h?.geometry.type).toBe("Polygon");
    expect(semeru.polygons.forecast12h?.geometry.type).toBe("Polygon");
    expect(semeru.polygons.forecast18h?.geometry.type).toBe("Polygon");

    const magmaHtml = `
      <table><tbody>
        <tr><td><a>Level III (Siaga)</a></td><td>2</td></tr>
        <tr><td>Merapi - Daerah Istimewa Yogyakarta dan Jawa Tengah <a href="https://magma.esdm.go.id/v1/gunung-api/laporan/332599?signature=abc">Lihat laporan</a></td></tr>
        <tr><td>Semeru - Jawa Timur <a href="https://magma.esdm.go.id/v1/gunung-api/laporan/332600?signature=def">Lihat laporan</a></td></tr>
        <tr><td><a>Level II (Waspada)</a></td><td>1</td></tr>
        <tr><td>Ibu - Maluku Utara <a href="https://magma.esdm.go.id/v1/gunung-api/laporan/332555?signature=ghi">Lihat laporan</a></td></tr>
      </tbody></table>
    `;
    const parsedMagma = parsePvmbgMagmaHtml(magmaHtml, "2026-12-08T04:00:00.000Z");
    const merapiEntry = parsedMagma.catalog.find((v) => v.id === "pvmbg_merapi");
    const ibuEntry = parsedMagma.catalog.find((v) => v.id === "pvmbg_ibu");
    expect(merapiEntry?.levelNumber).toBe(3);
    expect(merapiEntry?.dataOrigin).toBe("live_magma");
    expect(merapiEntry?.sourceUrl).toContain("/laporan/332599");
    expect(ibuEntry?.levelNumber).toBe(2);
    expect(ibuEntry?.dataOrigin).toBe("live_magma");
    expect(parsedMagma.incidents.map((i) => i.volcanoMeta?.volcanoName)).toEqual([
      "Gunung Merapi",
      "Gunung Semeru",
    ]);
  });
});
