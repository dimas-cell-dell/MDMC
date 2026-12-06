import { expect, test } from "@playwright/test";

function makePolygon(lng: number, lat: number) {
  return {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "Polygon" as const,
      coordinates: [
        [
          [lng - 0.015, lat - 0.015],
          [lng + 0.015, lat - 0.015],
          [lng + 0.015, lat + 0.015],
          [lng - 0.015, lat + 0.015],
          [lng - 0.015, lat - 0.015],
        ],
      ],
    },
  };
}

function buildCyclePayload(cycle: 1 | 2) {
  const fetchedAt =
    cycle === 1
      ? "2026-12-07T06:00:05.000Z" // 13:00:05 WIB
      : "2026-12-07T06:01:25.000Z"; // 13:01:25 WIB
  const nextRefreshAt = new Date(Date.parse(fetchedAt) + 60_000).toISOString();

  const banjirSources = [
    {
      sourceName: "ANTARA Yogyakarta",
      sourceType: "BERITA" as const,
      sourceUrl: "https://jogja.antaranews.com/berita/banjir-kali-code-n14",
      title: "Banjir Luapan Kali Code Merendam Permukiman Cokrodiningratan",
      publishedAt: "2026-12-07T05:30:00.000Z",
      authority: "MEDIA" as const,
    },
    ...(cycle === 2
      ? [
          {
            sourceName: "CNN Indonesia",
            sourceType: "BERITA" as const,
            sourceUrl: "https://www.cnnindonesia.com/nasional/banjir-kali-code-n14",
            title: "Debit Kali Code Meningkat, 180 Warga Dievakuasi ke Posyan",
            publishedAt: "2026-12-07T06:01:00.000Z",
            authority: "MEDIA" as const,
          },
        ]
      : []),
  ];

  const banjirIncident = {
    id: "e2e_n14_banjir_code",
    mode: "live" as const,
    regionScope: "DIY" as const,
    title: "Banjir Luapan Kali Code — Cokrodiningratan Kota Yogyakarta",
    hazard: "banjir" as const,
    severity: "siaga" as const,
    officialStatus: null,
    sourceType: "BERITA" as const,
    authorityCode: "MEDIA" as const,
    sourceName:
      cycle === 2
        ? "ANTARA Yogyakarta + CNN Indonesia (2 sumber)"
        : "ANTARA Yogyakarta",
    sourceUrl: "https://jogja.antaranews.com/berita/banjir-kali-code-n14",
    verificationStatus: "TERVERIFIKASI" as const,
    trustTier: "TIER_2_TERKONFIRMASI" as const,
    trustBadgeLabel: "Terkonfirmasi Multi-Sumber",
    impactVerified: true,
    geoPrecision: "kalurahan" as const,
    provinceName: "Daerah Istimewa Yogyakarta",
    occurredAt: "2026-12-07T05:30:00.000Z",
    coordinates: [110.3695, -7.7825] as [number, number],
    polygonGeoJson: makePolygon(110.3695, -7.7825),
    kabupatenCodes: ["3471"],
    kabupatenNames: ["Kota Yogyakarta"],
    kalurahanNames: ["Cokrodiningratan", "Gowongan"],
    kalurahanCount: 2,
    areaKm2: 2.1,
    corridorKm: 3.4,
    affected: 640,
    affectedLow: 512,
    affectedHigh: 768,
    displaced: 180,
    vulnerable: { lansia: 22, balita: 14, ibuHamil: 4, disabilitas: 5 },
    summary:
      cycle === 2
        ? "Konfirmasi 2 media kredibel: debit Kali Code naik, 180 warga mengungsi."
        : "Luapan Kali Code merendam permukiman bantaran sungai.",
    corroboratingSources: banjirSources,
    lifecycleStatus: "AKTIF_TERKONFIRMASI" as const,
    crossCheckMeta: {
      checkedAt: fetchedAt,
      checkedSources: ["BMKG Nowcast CAP", "Media Trusted (ANTARA/CNN)", "Posko/Relawan MDMC"],
      result: "CONFIRMED_ACTIVE" as const,
      summary:
        cycle === 2
          ? "Dikonfirmasi aktif oleh 2 sumber media kredibel & sinyal BMKG Nowcast."
          : "Aktif — masih dalam jendela segar 72 jam.",
      freshnessWindowHours: 72,
      ageHours: 0.5,
      confirmedBy: cycle === 2 ? ["CNN Indonesia", "BMKG Nowcast CAP"] : [],
      resolvedBy: [],
    },
  };

  const gempaBaruIncident = {
    id: "e2e_n14_gempa_bantul",
    mode: "live" as const,
    regionScope: "DIY" as const,
    title: "Gempa M5.4 — 58 km BaratDaya Bantul (BMKG TEWS)",
    hazard: "gempa" as const,
    severity: "siaga" as const,
    officialStatus: "BMKG TEWS: Gempa M5.4 — Tidak berpotensi tsunami",
    sourceType: "BMKG" as const,
    authorityCode: "BMKG" as const,
    sourceName: "BMKG TEWS (Resmi)",
    verificationStatus: "TERVERIFIKASI" as const,
    trustTier: "TIER_1_OTORITAS" as const,
    trustBadgeLabel: "Terverifikasi Otoritas",
    impactVerified: true,
    geoPrecision: "kabupaten" as const,
    provinceName: "Daerah Istimewa Yogyakarta",
    occurredAt: "2026-12-07T06:01:10.000Z",
    coordinates: [110.32, -8.35] as [number, number],
    polygonGeoJson: makePolygon(110.32, -8.35),
    kabupatenCodes: ["3402"],
    kabupatenNames: ["Bantul"],
    kalurahanNames: ["Parangtritis"],
    kalurahanCount: 2,
    areaKm2: 14.0,
    corridorKm: 0,
    affected: 1350,
    affectedLow: 1080,
    affectedHigh: 1620,
    displaced: 150,
    vulnerable: { lansia: 38, balita: 22, ibuHamil: 6, disabilitas: 9 },
    summary: "Guncangan dirasakan III-IV Bantul, III Yogyakarta, II Sleman.",
    lifecycleStatus: "AKTIF_TERKONFIRMASI" as const,
    crossCheckMeta: {
      checkedAt: fetchedAt,
      checkedSources: ["BMKG TEWS", "USGS"],
      result: "WITHIN_FRESHNESS" as const,
      summary: "Aktif — terdeteksi baru dari BMKG TEWS.",
      freshnessWindowHours: 48,
      ageHours: 0.01,
      confirmedBy: ["BMKG TEWS"],
      resolvedBy: [],
    },
  };

  const incidents =
    cycle === 1 ? [banjirIncident] : [banjirIncident, gempaBaruIncident];
  const newIncidentIds = cycle === 2 ? [gempaBaruIncident.id] : [];
  const sourcesStatus = {
    bmkg_autogempa: {
      status: cycle === 2 ? ("ok" as const) : ("cached_304" as const),
      lastSuccessAt: fetchedAt,
      nextRetryAt: null,
    },
    antara_jogja_terkini: {
      status: "ok" as const,
      lastSuccessAt: fetchedAt,
      nextRetryAt: null,
    },
  };

  return {
    ok: true,
    mode: "live",
    connectionStatus: "online",
    fetchedAt,
    nextRefreshAt,
    refreshIntervalSec: 60,
    newIncidentIds,
    sourcesStatus,
    refreshMeta: {
      fetchedAt,
      nextRefreshAt,
      refreshIntervalSec: 60,
      newIncidentIds,
      sourcesStatus,
    },
    sources: {
      bmkg: { status: "live", count: cycle === 2 ? 1 : 0 },
      bmkgNowcast: { status: "live", count: 0 },
      usgs: { status: "live", count: 0 },
      kemanusiaan: { status: "live", count: 0 },
      berita: { status: "live", count: 1 },
      relawan: { status: "db", count: 0 },
      osint: { status: "db", count: 0 },
    },
    regionCounts: { diy: incidents.length, nasional: 0 },
    tierCounts: {
      tier1: cycle === 2 ? 1 : 0,
      tier2: 1,
      tier3: 0,
    },
    lifecycleCounts: {
      aktif: incidents.length,
      perluVerifikasi: 0,
      pemantauan: 0,
      selesai: 0,
      ditolak: 0,
    },
    incidents,
    rejectedAudit: [],
  };
}

test.describe("Fase N14 — Satelit Hujan HD Smooth & Auto-Refresh Berita 60 Detik", () => {
  test("1. Layer Satelit Hujan (NASA IMERG) memasang smooth-imerg-layer di style MapLibre tanpa console error dan RainViewer memakai tile HD 512px", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // Verifikasi kontrak endpoint /api/v1/live/radar HD 512px & TTL 5 menit
    const radarRes = await request.get("/api/v1/live/radar");
    expect(radarRes.status()).toBe(200);
    const radarBody = (await radarRes.json()) as {
      status: "live" | "cached" | "offline";
      cacheTtlSeconds: number;
      frames: Array<{ tileUrl: string }>;
    };
    expect(["live", "cached", "offline"]).toContain(radarBody.status);
    expect(radarBody.cacheTtlSeconds).toBe(300);
    for (const frame of radarBody.frames) {
      expect(frame.tileUrl).toContain("/512/{z}/{x}/{y}/2/1_1.png");
      expect(frame.tileUrl).not.toContain("/256/");
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });

    const mapEl = page.getByTestId("radar-command-map");
    await expect(mapEl).toHaveAttribute("data-map-ready", "true", {
      timeout: 20_000,
    });

    // Aktifkan layer Satelit Hujan (NASA IMERG)
    const satToggle = page.getByTestId("toggle-layer-sat-precip");
    await expect(satToggle).toBeVisible();
    await satToggle.click();

    await expect(satToggle).toContainText("ON");
    await expect(page.getByTestId("imerg-hd-caption")).toContainText(
      "NASA GIBS IMERG (Resolusi 10 km · Dihaluskan HD)"
    );

    // Pastikan layer smooth-imerg-layer benar-benar terdaftar di style MapLibre
    await expect
      .poll(async () => (await mapEl.getAttribute("data-registered-layers")) ?? "", {
        timeout: 10_000,
      })
      .toContain("smooth-imerg-layer");

    // Buka MapLegend dan pastikan keterangan NASA IMERG HD tampil di Bagian D
    await page.getByTestId("map-legend-toggle-btn").click();
    await expect(page.getByTestId("map-legend-panel")).toBeVisible();
    await expect(page.getByTestId("map-legend-imerg-note")).toContainText(
      "NASA GIBS IMERG (Resolusi 10 km · Dihaluskan HD)"
    );

    // Geser slider Opasitas — pastikan layer tetap halus & tidak menimbulkan error konsol
    const opacitySlider = page.getByRole("slider", {
      name: "Opasitas layer radar",
    });
    if (await opacitySlider.isVisible()) {
      await opacitySlider.fill("75");
    }
    await expect(mapEl).toHaveAttribute(
      "data-registered-layers",
      /smooth-imerg-layer/
    );

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. Pil indikator LIVE & hitung mundur tampil; klik Segarkan memperbarui jam & isi drawer tanpa menutup MapLegend/CommandDrawer atau mereset zoom peta", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    const requestedUrls: string[] = [];
    await page.route("**/api/v1/live/incidents*", async (route) => {
      const url = route.request().url();
      requestedUrls.push(url);
      const isForce = url.includes("force=1") || url.includes("refresh=1");
      const payload = buildCyclePayload(isForce ? 2 : 1);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });

    const mapEl = page.getByTestId("radar-command-map");
    await expect(mapEl).toHaveAttribute("data-map-ready", "true", {
      timeout: 20_000,
    });

    // 1. Verifikasi pil indikator LIVE, jam pembaruan awal, dan hitung mundur
    const statusPill = page.getByTestId("live-polling-status-pill");
    await expect(statusPill).toBeVisible();
    await expect(page.getByTestId("live-polling-badge")).toContainText("LIVE");
    await expect(page.getByTestId("live-last-updated-time")).toContainText(
      "Diperbarui 13:00:05 WIB"
    );
    await expect(page.getByTestId("live-refresh-countdown")).toHaveText(
      /Segarkan \d+ dtk/
    );

    // 2. Pilih kejadian Banjir Kali Code untuk membuka CommandDrawer & zoom ke lokasi
    const banjirCard = page.getByTestId("incident-card-e2e_n14_banjir_code");
    await expect(banjirCard).toBeVisible({ timeout: 10_000 });
    await banjirCard.click();

    const drawer = page.getByTestId("command-drawer");
    await expect(drawer).toBeVisible();
    await expect(page.getByTestId("drawer-incident-title")).toContainText(
      "Banjir Luapan Kali Code"
    );

    // Tunggu animasi flyTo ke lokasi kejadian selesai (zoom meningkat >= 11.0)
    await expect
      .poll(async () => Number((await mapEl.getAttribute("data-zoom")) ?? "0"), {
        timeout: 10_000,
      })
      .toBeGreaterThanOrEqual(11.0);
    await page.waitForTimeout(350);

    // 3. Buka MapLegend secara bersamaan
    await page.getByTestId("map-legend-toggle-btn").click();
    const legendPanel = page.getByTestId("map-legend-panel");
    await expect(legendPanel).toBeVisible();

    // Catat posisi zoom, center, dan ID instance peta sebelum klik Segarkan
    const zoomBefore = await mapEl.getAttribute("data-zoom");
    const centerBefore = await mapEl.getAttribute("data-map-center");
    const instanceBefore = await mapEl.getAttribute("data-map-instance-id");

    // 4. Klik tombol Segarkan pada pil LIVE -> memicu ?force=1 (Siklus 2)
    await page.getByTestId("btn-live-refresh-now").click();

    // Jam pembaruan wajib berubah ke 13:01:25 WIB
    await expect(page.getByTestId("live-last-updated-time")).toContainText(
      "Diperbarui 13:01:25 WIB",
      { timeout: 10_000 }
    );
    expect(requestedUrls.some((u) => u.includes("force=1"))).toBe(true);

    // MapLegend & CommandDrawer WAJIB tetap terbuka, isi drawer terbarui senyap di tempat!
    await expect(legendPanel).toBeVisible();
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText("CNN Indonesia");

    // Zoom, center, dan instance peta TIDAK boleh ter-reset atau me-remount!
    await page.waitForTimeout(250);
    expect(await mapEl.getAttribute("data-zoom")).toBe(zoomBefore);
    expect(await mapEl.getAttribute("data-map-center")).toBe(centerBefore);
    expect(await mapEl.getAttribute("data-map-instance-id")).toBe(instanceBefore);

    // 5. Toggle Auto-Refresh ON <-> Jeda
    const toggleAutoBtn = page.getByTestId("btn-live-autorefresh-toggle");
    await expect(toggleAutoBtn).toContainText("ON");
    await toggleAutoBtn.click();
    await expect(statusPill).toHaveAttribute("data-auto-refresh", "paused");
    await expect(toggleAutoBtn).toContainText("Jeda");
    await toggleAutoBtn.click();
    await expect(statusPill).toHaveAttribute("data-auto-refresh", "on");
    await expect(toggleAutoBtn).toContainText("ON");

    // 6. Toast kejadian aktif baru tampil dan bila diklik langsung memfokuskan kejadian baru di drawer
    const newToast = page.getByTestId("live-new-incidents-toast");
    await expect(newToast).toBeVisible();
    await expect(newToast).toContainText(
      "1 kejadian bencana baru terdeteksi — Klik untuk lihat"
    );
    await page.getByTestId("btn-focus-new-incident").click();
    await expect(newToast).toHaveCount(0);
    await expect(page.getByTestId("drawer-incident-title")).toContainText(
      "Gempa M5.4"
    );

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("3. Beralih ke Mode Simulasi menyembunyikan indikator polling Live sepenuhnya dan mengirim 0 request ke /api/v1/live/incidents", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("radar-command-map")).toHaveAttribute(
      "data-map-ready",
      "true",
      { timeout: 20_000 }
    );
    await expect(page.getByTestId("live-polling-status-pill")).toBeVisible();

    // Beralih ke Mode Simulasi
    await page.getByTestId("mode-switch-simulasi").click();
    await expect(page.getByTestId("banner-simulation-mode")).toBeVisible();
    await expect(page.getByTestId("live-polling-status-pill")).toHaveCount(0);
    await expect(page.getByTestId("live-new-incidents-toast")).toHaveCount(0);

    // Rekam seluruh panggilan jaringan ke /api/v1/live/incidents setelah masuk Mode Simulasi (termasuk pasca reload)
    const liveIncidentRequestsAfterSim: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/v1/live/incidents")) {
        liveIncidentRequestsAfterSim.push(req.url());
      }
    });

    await page.waitForTimeout(1_200);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-simulation-mode")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("live-polling-status-pill")).toHaveCount(0);
    await page.waitForTimeout(1_200);

    expect(
      liveIncidentRequestsAfterSim,
      `Mode Simulasi tidak boleh memanggil /api/v1/live/incidents: ${liveIncidentRequestsAfterSim.join(", ")}`
    ).toEqual([]);

    // Verifikasi endpoint fingerprint dunia simulasi tetap sehat dan terisolasi
    const fpRes = await request.get("/api/v1/world/fingerprint");
    expect(fpRes.status()).toBe(200);
    const fpBody = (await fpRes.json()) as { ok: boolean; fingerprint: string };
    expect(fpBody.ok).toBe(true);
    expect(fpBody.fingerprint).toMatch(/^[a-f0-9]{64}$/);

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
