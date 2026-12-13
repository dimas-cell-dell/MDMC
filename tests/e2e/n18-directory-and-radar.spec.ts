import { expect, test } from "@playwright/test";

const EXPECTED_SIM_FINGERPRINT =
  "95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920";

function makePolygon(lng: number, lat: number, d = 0.08) {
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [lng - d, lat - d],
          [lng + d, lat - d],
          [lng + d, lat + d],
          [lng - d, lat + d],
          [lng - d, lat - d],
        ],
      ],
    },
  };
}

const E2E_FIXTURE_INCIDENTS = [
  {
    id: "live_e2e_gempa_bantul",
    mode: "live",
    regionScope: "DIY",
    title: "Gempa M5,4 BaratDaya Bantul — BMKG TEWS",
    hazard: "gempa",
    severity: "siaga",
    officialStatus: "BMKG TEWS (Resmi): Gempa M5,4 — Tidak berpotensi tsunami",
    sourceType: "BMKG",
    authorityCode: "BMKG",
    sourceName: "BMKG TEWS (Resmi)",
    sourceUrl: "https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json",
    verificationStatus: "TERVERIFIKASI",
    trustTier: "TIER_1_OTORITAS",
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
    confirmationState: "CONFIRMED_BY_NEWS",
    impactVerified: true,
    occurredAt: "2026-12-07T07:15:00.000Z",
    coordinates: [110.28, -8.45],
    polygonGeoJson: makePolygon(110.28, -8.45),
    kabupatenCodes: ["3402"],
    kabupatenNames: ["Bantul"],
    kalurahanNames: ["Parangtritis", "Kretek"],
    kalurahanCount: 2,
    provinceName: "Daerah Istimewa Yogyakarta",
    geoPrecision: "kabupaten",
    areaKm2: 14.5,
    corridorKm: 0,
    affected: 1240,
    affectedLow: 1054,
    affectedHigh: 1426,
    displaced: 180,
    vulnerable: { lansia: 85, balita: 62, ibuHamil: 14, disabilitas: 12 },
    shakemapUrl: "https://data.bmkg.go.id/DataMKG/TEWS/20261207141500.mmi.jpg",
    feltReport: "IV Bantul, III Yogyakarta, III Sleman",
    corroboratingSources: [
      {
        sourceName: "BMKG TEWS (Resmi)",
        sourceType: "BMKG",
        sourceUrl: "https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json",
        title: "Gempa M5,4 BaratDaya Bantul",
        publishedAt: "2026-12-07T07:15:00.000Z",
        authority: "BMKG",
      },
    ],
    summary: "Gempa dirasakan MMI IV di Bantul dan III di Yogyakarta.",
  },
  {
    id: "live_e2e_bnpb_demak",
    mode: "live",
    regionScope: "NASIONAL",
    title: "Banjir Merendam 250 Rumah Warga di Demak",
    hazard: "banjir",
    severity: "siaga",
    officialStatus: "BNPB Geoportal (Resmi): Banjir — Kabupaten Demak",
    sourceType: "BNPB",
    authorityCode: "BNPB",
    sourceName: "BNPB Geoportal (Resmi)",
    sourceUrl: "https://gis.bnpb.go.id/",
    verificationStatus: "TERVERIFIKASI",
    trustTier: "TIER_1_OTORITAS",
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
    impactVerified: true,
    occurredAt: "2026-12-07T06:00:00.000Z",
    coordinates: [110.638, -6.894],
    polygonGeoJson: makePolygon(110.638, -6.894),
    kabupatenCodes: ["ID"],
    kabupatenNames: ["Demak"],
    kalurahanNames: ["Karanganyar"],
    kalurahanCount: 3,
    provinceName: "Jawa Tengah",
    geoPrecision: "kabupaten",
    areaKm2: 6.4,
    corridorKm: 0,
    affected: 980,
    affectedLow: 833,
    affectedHigh: 1127,
    displaced: 210,
    submergedHouses: 250,
    damagedHouses: 12,
    waterLevelCm: null,
    vulnerable: { lansia: 60, balita: 50, ibuHamil: 12, disabilitas: 10 },
    summary: "Luapan sungai merendam 250 rumah warga di Karanganyar, Demak.",
  },
  {
    id: "live_e2e_nowcast_kaltim",
    mode: "live",
    regionScope: "NASIONAL",
    title: "BMKG Nowcast Hujan Lebat — Kutai Kartanegara",
    hazard: "cuaca_ekstrem",
    severity: "awas",
    officialStatus: "BMKG Nowcast CAP (Resmi): Peringatan Dini Cuaca Kalimantan Timur",
    sourceType: "BMKG",
    authorityCode: "BMKG",
    sourceName: "BMKG Nowcast CAP (Resmi)",
    sourceUrl: "https://www.bmkg.go.id/alerts/nowcast/id",
    verificationStatus: "TERVERIFIKASI",
    trustTier: "TIER_1_OTORITAS",
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
    confirmationState: "UNCONFIRMED_EARLY_WARNING",
    impactVerified: true,
    occurredAt: "2026-12-07T08:30:00.000Z",
    coordinates: [116.99, -0.44],
    polygonGeoJson: makePolygon(116.99, -0.44),
    kabupatenCodes: ["ID"],
    kabupatenNames: ["Kutai Kartanegara"],
    kalurahanNames: ["Tenggarong"],
    kalurahanCount: 2,
    provinceName: "Kalimantan Timur",
    geoPrecision: "kabupaten",
    areaKm2: 8.1,
    corridorKm: 0,
    affected: 1600,
    affectedLow: 1360,
    affectedHigh: 1840,
    displaced: 120,
    vulnerable: { lansia: 90, balita: 70, ibuHamil: 20, disabilitas: 15 },
    summary: "Potensi hujan sedang hingga lebat disertai angin kencang.",
  },
  {
    id: "live_e2e_aceh_banjir",
    mode: "live",
    regionScope: "NASIONAL",
    title: "Banjir Bandang Terjang Lampahan Bener Meriah Aceh",
    hazard: "banjir_bandang",
    severity: "awas",
    officialStatus: null,
    sourceType: "BERITA",
    authorityCode: "MEDIA",
    sourceName: "Kompas.com + ANTARA",
    sourceUrl: "https://regional.kompas.com/",
    verificationStatus: "TERVERIFIKASI",
    trustTier: "TIER_2_TERKONFIRMASI",
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
    confirmationState: "CONFIRMED_BY_NEWS",
    impactVerified: true,
    occurredAt: "2026-12-07T08:00:00.000Z",
    coordinates: [96.861, 4.731],
    polygonGeoJson: makePolygon(96.861, 4.731),
    kabupatenCodes: ["ID"],
    kabupatenNames: ["Bener Meriah"],
    kalurahanNames: ["Lampahan"],
    kalurahanCount: 3,
    provinceName: "Aceh",
    geoPrecision: "kabupaten",
    areaKm2: 5.5,
    corridorKm: 0,
    affected: 1450,
    affectedLow: 1230,
    affectedHigh: 1670,
    displaced: 320,
    vulnerable: { lansia: 80, balita: 60, ibuHamil: 16, disabilitas: 12 },
    summary: "Banjir bandang membawa lumpur dan kayu menutup jalur nasional.",
  },
  {
    id: "live_e2e_vaac_ibu",
    mode: "live",
    regionScope: "NASIONAL",
    title: "Darwin VAAC: Sebaran Abu Vulkanik Gunung Ibu (FL150)",
    hazard: "erupsi",
    severity: "siaga",
    officialStatus: "Darwin VAAC (Resmi): Sebaran Abu Vulkanik Ibu (FL150, 2026/115)",
    sourceType: "VAAC",
    authorityCode: "VAAC",
    sourceName: "Darwin VAAC / BoM (Resmi)",
    sourceUrl: "https://www.bom.gov.au/aviation/volcanic-ash/darwin-va-advisory/",
    verificationStatus: "TERVERIFIKASI",
    trustTier: "TIER_1_OTORITAS",
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
    impactVerified: true,
    occurredAt: "2026-12-07T07:30:00.000Z",
    coordinates: [127.63, 1.488],
    polygonGeoJson: makePolygon(127.63, 1.488, 0.25),
    kabupatenCodes: ["ID"],
    kabupatenNames: ["Halmahera Barat"],
    kalurahanNames: ["Ibu"],
    kalurahanCount: 2,
    provinceName: "Maluku Utara",
    geoPrecision: "kabupaten",
    areaKm2: 18.0,
    corridorKm: 0,
    affected: 850,
    affectedLow: 720,
    affectedHigh: 980,
    displaced: 150,
    vulnerable: { lansia: 45, balita: 35, ibuHamil: 10, disabilitas: 8 },
    summary: "Buletin abu vulkanik aktif Darwin VAAC pada ketinggian FL150.",
  },
  {
    id: "live_e2e_sumbar_longsor",
    mode: "live",
    regionScope: "NASIONAL",
    title: "Tanah Longsor Tutup Jalur Agam Sumatra Barat",
    hazard: "longsor",
    severity: "siaga",
    officialStatus: "BNPB Geoportal (Resmi): Tanah Longsor — Agam",
    sourceType: "BNPB",
    authorityCode: "BNPB",
    sourceName: "BNPB Geoportal (Resmi)",
    sourceUrl: "https://gis.bnpb.go.id/",
    verificationStatus: "TERVERIFIKASI",
    trustTier: "TIER_1_OTORITAS",
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
    impactVerified: true,
    occurredAt: "2026-12-07T06:45:00.000Z",
    coordinates: [100.16, -0.22],
    polygonGeoJson: makePolygon(100.16, -0.22),
    kabupatenCodes: ["ID"],
    kabupatenNames: ["Agam"],
    kalurahanNames: ["Malalak"],
    kalurahanCount: 2,
    provinceName: "Sumatra Barat",
    geoPrecision: "kabupaten",
    areaKm2: 2.8,
    corridorKm: 0,
    affected: 420,
    affectedLow: 350,
    affectedHigh: 490,
    displaced: 85,
    vulnerable: { lansia: 25, balita: 18, ibuHamil: 5, disabilitas: 4 },
    summary: "Material longsor menimbun ruas jalan penghubung antar-kecamatan.",
  },
];

const E2E_ARCHIVE_30D_INCIDENT = {
  id: "live_e2e_archive_kebumen_30d",
  mode: "live",
  regionScope: "NASIONAL",
  title: "Arsip Banjir 10 Hari Lalu di Kebumen (30H)",
  hazard: "banjir",
  severity: "waspada",
  officialStatus: "BNPB Geoportal (Resmi): Banjir — Kebumen",
  sourceType: "BNPB",
  authorityCode: "BNPB",
  sourceName: "BNPB Geoportal (Resmi)",
  sourceUrl: "https://gis.bnpb.go.id/",
  verificationStatus: "TERVERIFIKASI",
  trustTier: "TIER_1_OTORITAS",
  lifecycleStatus: "SELESAI_ARSIP",
  impactVerified: true,
  occurredAt: "2026-11-27T07:00:00.000Z",
  coordinates: [109.65, -7.67],
  polygonGeoJson: makePolygon(109.65, -7.67),
  kabupatenCodes: ["ID"],
  kabupatenNames: ["Kebumen"],
  kalurahanNames: ["Kebumen"],
  kalurahanCount: 2,
  provinceName: "Jawa Tengah",
  geoPrecision: "kabupaten",
  areaKm2: 3.1,
  corridorKm: 0,
  affected: 240,
  affectedLow: 204,
  affectedHigh: 276,
  displaced: 40,
  submergedHouses: 60,
  waterLevelCm: 50,
  vulnerable: { lansia: 14, balita: 11, ibuHamil: 3, disabilitas: 2 },
  summary: "Arsip banjir historis 10 hari lalu yang sudah surut.",
};

function makeLivePayload(period: string) {
  const incidents =
    period === "30D"
      ? [...E2E_FIXTURE_INCIDENTS, E2E_ARCHIVE_30D_INCIDENT]
      : [...E2E_FIXTURE_INCIDENTS];

  return {
    ok: true,
    mode: "live",
    period,
    connectionStatus: "online",
    fetchedAt: "2026-12-07T08:45:00.000Z",
    nextRefreshAt: "2026-12-07T08:46:00.000Z",
    refreshIntervalSec: 60,
    newIncidentIds: [],
    sourcesStatus: {
      bmkg_autogempa: {
        status: "ok",
        lastSuccessAt: "2026-12-07T08:45:00.000Z",
        nextRetryAt: null,
      },
      bnpb_geoportal: {
        status: "cached_304",
        lastSuccessAt: "2026-12-07T08:45:00.000Z",
        nextRetryAt: null,
      },
    },
    refreshMeta: {
      fetchedAt: "2026-12-07T08:45:00.000Z",
      nextRefreshAt: "2026-12-07T08:46:00.000Z",
      refreshIntervalSec: 60,
      newIncidentIds: [],
      sourcesStatus: {},
    },
    sources: {
      bmkg: { status: "live", count: 1 },
      bmkgNowcast: { status: "live", count: 1 },
      usgs: { status: "live", count: 0 },
      bnpb: { status: "live", count: 2 },
      pvmbg: { status: "live", count: 0 },
      vaac: { status: "live", count: 1 },
      kemanusiaan: { status: "live", count: 0 },
      berita: { status: "live", count: 1 },
      relawan: { status: "db", count: 0 },
      osint: { status: "db", count: 0 },
    },
    vaacAdvisories: [
      {
        id: "live_e2e_vaac_ibu",
        advisoryNumber: "2026/115",
        volcanoName: "Ibu",
        provinceName: "Maluku Utara",
        regionScope: "NASIONAL",
        coordinates: [127.63, 1.488],
        flightLevel: "FL150",
        issuedAt: "2026-12-07T07:30:00.000Z",
        noVaExpected: false,
        terminated: false,
        lifecycleStatus: "AKTIF_TERKONFIRMASI",
        rawIcaoText:
          "VA ADVISORY DTG: 20261207/0730Z VAAC: DARWIN VOLCANO: IBU OBS VA CLD: SFC/FL150",
        polygons: {
          observed: makePolygon(127.63, 1.488, 0.25),
          forecast6h: makePolygon(127.7, 1.45, 0.35),
          forecast12h: null,
          forecast18h: null,
        },
        sourceUrl:
          "https://www.bom.gov.au/aviation/volcanic-ash/darwin-va-advisory/",
      },
    ],
    regionCounts: {
      diy: incidents.filter((i) => i.regionScope === "DIY").length,
      nasional: incidents.filter((i) => i.regionScope === "NASIONAL").length,
    },
    tierCounts: {
      tier1: incidents.filter((i) => i.trustTier === "TIER_1_OTORITAS").length,
      tier2: incidents.filter((i) => i.trustTier === "TIER_2_TERKONFIRMASI").length,
      tier3: 0,
    },
    lifecycleCounts: {
      aktif: incidents.filter((i) => i.lifecycleStatus === "AKTIF_TERKONFIRMASI")
        .length,
      perluVerifikasi: 0,
      pemantauan: 0,
      selesai: incidents.filter((i) => i.lifecycleStatus === "SELESAI_ARSIP")
        .length,
      ditolak: 0,
    },
    incidents,
  };
}

test.describe("Fase N18 — Direktori Bencana (/kejadian), Kronologi, Gunung Api, Sumber Data, & Upgrade Radar", () => {
  test("1. /kejadian (4 KPI, pencarian, filter bahaya/provinsi, CSV) -> /kejadian/[id] (kronologi persisten, ShakeMap, & panduan evakuasi)", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.route("**/api/v1/live/incidents?*", async (route) => {
      const url = new URL(route.request().url());
      const period = (url.searchParams.get("period") ?? "LIVE").toUpperCase();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(makeLivePayload(period)),
      });
    });

    await page.route(
      "**/api/v1/live/incidents/live_e2e_gempa_bantul",
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            incident: E2E_FIXTURE_INCIDENTS[0],
            timeline: [
              {
                id: "tl_e2e_1",
                incidentId: "live_e2e_gempa_bantul",
                eventType: "BMKG_ALERT",
                sourceName: "BMKG TEWS (Resmi)",
                summary:
                  "BMKG TEWS (Resmi): Gempa M5,4 BaratDaya Bantul — Tidak berpotensi tsunami.",
                sourceUrl: "https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json",
                occurredAt: "2026-12-07T07:15:00.000Z",
              },
              {
                id: "tl_e2e_2",
                incidentId: "live_e2e_gempa_bantul",
                eventType: "GROUND_CHECK_ASSIGNED",
                sourceName: "Operator Pusdalops DIY → TRC MDMC PDM Bantul",
                summary: "Relawan TRC ditugaskan memverifikasi dampak fisik di Bantul.",
                sourceUrl: null,
                occurredAt: "2026-12-07T07:22:00.000Z",
              },
              {
                id: "tl_e2e_3",
                incidentId: "live_e2e_gempa_bantul",
                eventType: "QRD_DISPATCHED",
                sourceName: "Ketua MDMC PWM DIY",
                summary: "Pengerahan QRD disetujui (000/TGS/III.0/H/2026 · 3 relawan).",
                sourceUrl: null,
                occurredAt: "2026-12-07T07:35:00.000Z",
              },
            ],
            assignment: null,
            assignments: [],
            firstSeenAt: "2026-12-07T07:15:00.000Z",
            lastSeenAt: "2026-12-07T08:45:00.000Z",
          }),
        });
      }
    );

    // N25-9 (setup saja): detail memuat Kartu Tindakan dari rute `.../actions`; kejadian tiruan ini tidak ada di basis
    // data uji, sehingga rute nyata menjawab 404. Tanpa tiruan, 404 muncul sebagai galat konsol yang bukan bagian uji ini.
    await page.route("**/api/v1/live/incidents/live_e2e_gempa_bantul/actions", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, closed: false, cards: [], generatedAt: new Date().toISOString(), thresholdNotice: "Ambang usulan" }),
      });
    });

    // Pastikan gambar ShakeMap eksternal tidak memicu error jaringan saat E2E luring
    await page.route("https://data.bmkg.go.id/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "image/png",
        body: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
          "base64"
        ),
      });
    });

    await page.goto("/kejadian?mode=live", { waitUntil: "domcontentloaded" });

    // 1. 4 Kartu KPI tampil akurat
    await expect(page.getByTestId("directory-kpi-grid")).toBeVisible();
    await expect(page.getByTestId("kpi-active-incidents")).toContainText("6");
    await expect(page.getByTestId("kpi-awas-siaga")).toContainText("6");
    await expect(page.getByTestId("kpi-awaiting-ground-check")).toContainText("1");
    await expect(page.getByTestId("kpi-confirmed")).toContainText("5");

    // 2. Uji pemisahan Status Resmi vs Internal MDMC & Anti-Bug BNPB (250 rumah, bukan 2500 cm)
    const demakRow = page.getByTestId("directory-row-live_e2e_bnpb_demak");
    await expect(demakRow).toBeVisible();
    await expect(demakRow).toContainText("250");
    await expect(demakRow).not.toContainText("2500 cm");

    // 3. Uji pencarian & filter Provinsi + Jenis Bahaya
    await page.getByTestId("directory-filter-province").selectOption("Jawa Tengah");
    await expect(page.getByTestId("directory-result-count")).toContainText(
      "Menampilkan 1 dari 6"
    );
    await expect(demakRow).toBeVisible();

    await page.getByTestId("directory-reset-filters").click();
    await page.getByTestId("directory-filter-hazard").selectOption("gempa");
    await page.getByTestId("directory-search-input").fill("Bantul");
    await expect(
      page.getByTestId("directory-row-live_e2e_gempa_bantul")
    ).toBeVisible();

    // Uji Ekspor CSV
    await page.getByTestId("directory-export-csv").click();
    await expect(page.getByTestId("directory-csv-feedback")).toContainText(
      "Berhasil mengekspor"
    );

    // 4. Klik "Lihat Kronologi" ke /kejadian/[id]
    await page.getByTestId("btn-view-timeline-live_e2e_gempa_bantul").click();
    await page.waitForURL("**/kejadian/live_e2e_gempa_bantul");

    await expect(page.getByTestId("incident-detail-page")).toBeVisible();
    await expect(page.getByTestId("detail-official-status-column")).toContainText(
      "BMKG TEWS (Resmi)"
    );
    await expect(page.getByTestId("detail-internal-status-column")).toContainText(
      "Internal MDMC (usulan)"
    );
    await expect(page.getByTestId("detail-bmkg-shakemap-card")).toBeVisible();
    await expect(page.getByTestId("detail-bmkg-shakemap-card")).toContainText(
      "IV Bantul"
    );

    // Linimasa kronologi persisten tampil lengkap
    const timeline = page.getByTestId("incident-timeline-section");
    await expect(timeline).toBeVisible();
    await expect(page.getByTestId("timeline-item-BMKG_ALERT")).toBeVisible();
    await expect(
      page.getByTestId("timeline-item-GROUND_CHECK_ASSIGNED")
    ).toBeVisible();
    await expect(page.getByTestId("timeline-item-QRD_DISPATCHED")).toBeVisible();

    // Panduan Evakuasi, 4 Hotline Darurat (112/115/117/119), & Checklist Tas Siaga 72 Jam
    await expect(page.getByTestId("evacuation-guide-section")).toContainText(
      "Panduan Keselamatan Gempa Bumi"
    );
    await expect(page.getByTestId("hotline-112")).toHaveAttribute("href", "tel:112");
    await expect(page.getByTestId("hotline-115")).toHaveAttribute("href", "tel:115");
    await expect(page.getByTestId("hotline-117")).toHaveAttribute("href", "tel:117");
    await expect(page.getByTestId("hotline-119")).toHaveAttribute("href", "tel:119");

    const maskerBtn = page.getByTestId("tas-siaga-item-masker_peluit");
    await expect(maskerBtn).toHaveAttribute("aria-pressed", "false");
    await maskerBtn.click();
    await expect(maskerBtn).toHaveAttribute("aria-pressed", "true");

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. / Mode Live cakupan Nasional: clustering peta, pencarian lokal Merapi + flyTo, filter periode 7H/30H, & panel ISPU mutually exclusive dengan MapLegend", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const requestedPeriods: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.route("**/api/v1/live/incidents?*", async (route) => {
      const url = new URL(route.request().url());
      const period = (url.searchParams.get("period") ?? "LIVE").toUpperCase();
      requestedPeriods.push(period);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(makeLivePayload(period)),
      });
    });

    await page.route("**/api/v1/live/air-quality*", async (route) => {
      const url = new URL(route.request().url());
      const range = url.searchParams.get("range") ?? "24H";
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          source: "open_meteo",
          isOfflineFallback: false,
          locationLabel: "Yogyakarta (DIY)",
          lat: -7.8014,
          lng: 110.3695,
          range,
          fetchedAt: "2026-12-07T08:45:00.000Z",
          readings: {
            pm25: 62.4,
            pm10: 94.0,
            co: 410,
            no2: 21,
            so2: 11,
            o3: 58,
          },
          ispu: {
            score: 112,
            category: "Tidak Sehat",
            dominantPollutant: "PM2.5",
            colorHex: "#f59e0b",
            textColorHex: "#0f172a",
            healthAdvice: "Gunakan Masker N95 saat beraktivitas di luar ruangan.",
            mdmcLogisticsNote: "Siagakan stok Masker N95 dan pantauan ISPA.",
          },
          series: [
            { label: "06:00", timestamp: "2026-12-07T06:00:00Z", pm25: 44, pm10: 70, ispu: 88 },
            { label: "09:00", timestamp: "2026-12-07T09:00:00Z", pm25: 55, pm10: 84, ispu: 101 },
            { label: "12:00", timestamp: "2026-12-07T12:00:00Z", pm25: 62, pm10: 94, ispu: 112 },
          ],
          sourceStatus: {
            status: "ok",
            lastSuccessAt: "2026-12-07T08:45:00.000Z",
            nextRetryAt: null,
          },
          notice: "Data kualitas udara Open-Meteo (uji E2E N18).",
        }),
      });
    });

    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    const radarMap = page.getByTestId("radar-command-map");
    await expect(radarMap).toBeVisible();
    await expect(radarMap).toHaveAttribute("data-map-ready", "true", {
      timeout: 15_000,
    });

    // 1. Beralih ke cakupan Nasional -> Clustering Native MapLibre aktif
    await page.getByTestId("btn-zoom-nasional").click();
    await expect(radarMap).toHaveAttribute("data-region-scope", "NASIONAL");
    await expect(radarMap).toHaveAttribute("data-clustering-active", "true");
    const layersAttr = (await radarMap.getAttribute("data-registered-layers")) ?? "";
    expect(layersAttr).toContain("incident-clusters");
    expect(layersAttr).toContain("incident-cluster-count");
    expect(layersAttr).toContain("incident-cluster-unclustered-pin");
    expect(layersAttr).toContain("pvmbg-volcanoes-pin");
    expect(layersAttr).toContain("vaac-observed-fill");
    expect(layersAttr).toContain("vaac-forecast-fill");
    expect(layersAttr).toContain("vaac-forecast-line");
    expect(layersAttr).toContain("vaac-ash-label");

    // 2. Uji Filter Periode 7H & 30H meneruskan parameter ?period=7D & ?period=30D
    await page.getByTestId("filter-period-7D").click();
    await expect.poll(() => requestedPeriods.includes("7D")).toBe(true);

    await page.getByTestId("filter-period-30D").click();
    await expect.poll(() => requestedPeriods.includes("30D")).toBe(true);

    // 3. Uji Kotak Pencarian Lokal ("Merapi") 100% luring + flyTo
    const searchInput = page.getByTestId("map-search-input");
    await searchInput.click();
    await searchInput.fill("Merapi");
    const searchResults = page.getByTestId("map-search-results");
    await expect(searchResults).toBeVisible();
    await expect(searchResults).toContainText("Gunung Merapi");
    await searchResults.getByRole("option", { name: /Gunung Merapi/i }).first().click();

    // Tunggu peta selesai flyTo mendekati koordinat Merapi (lng ~110.4457, lat ~-7.5407)
    await expect
      .poll(
        async () => {
          const centerAfterFly =
            (await radarMap.getAttribute("data-map-center")) ?? "";
          const [lngStr, latStr] = centerAfterFly.split(",");
          const lng = Number(lngStr);
          const lat = Number(latStr);
          return lng > 109 && lng < 112 && lat < -6 && lat > -9;
        },
        { timeout: 6_000 }
      )
      .toBe(true);

    // 4. Uji Anti-Bug #4: Panel ISPU mutually exclusive dengan MapLegend
    const legendBtn = page.getByTestId("map-legend-toggle-btn");
    const ispuBtn = page.getByTestId("map-ispu-toggle-btn");

    // Buka Legenda -> ISPU tetap tertutup
    await legendBtn.click();
    await expect(page.getByTestId("map-legend-panel")).toBeVisible();
    await expect(page.getByTestId("map-ispu-panel")).toHaveCount(0);

    // Buka ISPU -> Legenda otomatis melipat (0 tumpang-tindih!)
    await ispuBtn.click();
    await expect(page.getByTestId("map-ispu-panel")).toBeVisible();
    await expect(page.getByTestId("map-legend-panel")).toHaveCount(0);
    await expect(page.getByTestId("ispu-score-value")).toContainText("112");
    await expect(page.getByTestId("ispu-category-badge")).toContainText("Tidak Sehat");

    // Ganti rentang ISPU ke 7H lalu buka kembali Legenda -> ISPU otomatis tertutup
    await page.getByTestId("ispu-range-7D").click();
    await legendBtn.click();
    await expect(page.getByTestId("map-legend-panel")).toBeVisible();
    await expect(page.getByTestId("map-ispu-panel")).toHaveCount(0);
    await page.getByTestId("map-legend-close-btn").click();

    // 5. Uji tombol Cek Lokasi Saya (GPS) aman pada browser headless (0 crash/error)
    await page.getByTestId("map-gps-check-btn").click();
    await expect(page.getByTestId("map-gps-panel")).toBeVisible();

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("3. /gunung-api & /sumber-data bersih tanpa error, 0 data uji tertinggal di DB, & fingerprint Simulasi tetap identik", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Uji navigasi melalui Navbar dropdown Direktori -> /gunung-api
    await page.goto("/gunung-api", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("volcano-directory-page")).toBeVisible();
    await expect(page.getByTestId("volcano-merapi-spotlight")).toContainText(
      "Gunung Merapi"
    );
    await expect(page.getByTestId("volcano-merapi-spotlight")).toContainText(
      "7 km"
    );
    await expect(page.getByTestId("volcano-catalog-table")).toBeVisible();

    // Filter pencarian "Semeru" & filter Level III Siaga -> Gunung Merapi & Semeru (konsisten baik saat Live MAGMA ESDM maupun luring)
    await page.getByTestId("volcano-search-input").fill("Semeru");
    await expect(page.getByTestId("volcano-row-pvmbg_semeru")).toBeVisible();
    await page.getByTestId("volcano-search-input").fill("");
    await page.getByTestId("volcano-level-filter").selectOption("3");
    await expect(
      page.getByTestId("volcano-row-pvmbg_merapi")
    ).toBeVisible();
    await expect(
      page.getByTestId("volcano-row-pvmbg_semeru")
    ).toBeVisible();
    await expect(page.getByTestId("vaac-history-section")).toBeVisible();

    // 2. Uji /sumber-data
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sources-health-page")).toBeVisible();
    await expect(page.getByTestId("sources-summary-grid")).toBeVisible();
    await expect(page.getByTestId("sources-policy-card")).toContainText(
      "Single-Flight Lock"
    );
    await expect(page.getByTestId("sources-governance-banner")).toContainText(
      "Internal MDMC (usulan)"
    );
    const sourceRows = page.locator('[data-testid^="source-row-"]');
    expect(await sourceRows.count()).toBeGreaterThanOrEqual(15);
    await expect(page.getByTestId("source-row-bmkg_autogempa")).toBeVisible();
    await expect(page.getByTestId("source-row-bnpb_geoportal")).toBeVisible();
    await expect(page.getByTestId("source-row-pvmbg_magma")).toBeVisible();
    await expect(page.getByTestId("source-row-darwin_vaac")).toBeVisible();
    await expect(
      page.getByTestId("source-row-open_meteo_air_quality")
    ).toBeVisible();

    // Uji tombol filter kategori
    await page
      .getByTestId("sources-cat-otoritas-resmi-indonesia")
      .click();
    await expect(page.getByTestId("source-row-bmkg_autogempa")).toBeVisible();

    // 3. Verifikasi endpoint real backend tahan luring (HTTP 200) & 0 baris data uji tertinggal
    const volcApi = await request.get("/api/v1/live/volcanoes");
    expect(volcApi.status()).toBe(200);
    const srcApi = await request.get("/api/v1/live/sources?probe=0");
    expect(srcApi.status()).toBe(200);
    const aqiApi = await request.get(
      "/api/v1/live/air-quality?lat=-7.8014&lng=110.3695&range=24H"
    );
    expect(aqiApi.status()).toBe(200);

    // Pastikan 0 baris live_e2e_* di DB & 0 tiket uji tersisa di verification_assignments
    const checkGhost = await request.get(
      "/api/v1/live/incidents/live_e2e_gempa_bantul"
    );
    expect(checkGhost.status()).toBe(404);
    const ticketsRes = await request.get("/api/v1/verification-assignments");
    expect(ticketsRes.status()).toBe(200);
    const ticketsBody = (await ticketsRes.json()) as {
      assignments: Array<{ incidentId: string }>;
    };
    expect(
      ticketsBody.assignments.filter((a) =>
        a.incidentId.startsWith("live_e2e_")
      )
    ).toHaveLength(0);

    // 4. Verifikasi sidik jejak Simulasi seed=2026 jam 22:00 tetap identik secara byte
    await request.post("/api/v1/world/reset", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { seed: 2026 },
    });
    await request.post("/api/v1/world/advance", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { to: "22:00" },
    });
    const fpRes = await request.get("/api/v1/world/fingerprint");
    expect(fpRes.status()).toBe(200);
    const fpBody = (await fpRes.json()) as { fingerprint: string };
    expect(fpBody.fingerprint).toBe(EXPECTED_SIM_FINGERPRINT);

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
