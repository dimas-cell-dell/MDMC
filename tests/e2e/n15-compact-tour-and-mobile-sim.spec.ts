import { expect, test } from "@playwright/test";

test.describe("Fase N15 — Tur Compact 100vh, Split-Screen HP Relawan, Palet Command, & 4 Modul Animasi", () => {
  test("1. Tur 20 Bab Compact 100vh Zero-Scroll pada viewport 1366x768 dengan progress 20 segmen & alur sebab-akibat", async ({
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

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/tur/3?play=1", { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("tour-player-root")).toBeVisible();
    await expect(page.getByTestId("tour-top-bar")).toBeVisible();
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 3 / 20"
    );
    await expect(page.getByTestId("tour-segment-progress")).toBeVisible();
    await expect(
      page.getByTestId("tour-segment-progress").locator("button")
    ).toHaveCount(20);
    await expect(page.getByTestId("tour-cause-effect-card")).toBeVisible();
    await expect(page.getByTestId("tour-stage-container")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("tour-bottom-dock")).toBeVisible();

    // Verifikasi Zero-Scroll: tinggi dokumen tidak melebihi tinggi viewport (toleransi <= 4px)
    const dims = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      bodyScrollHeight: document.body.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(dims.scrollHeight).toBeLessThanOrEqual(dims.innerHeight + 4);
    expect(dims.bodyScrollHeight).toBeLessThanOrEqual(dims.innerHeight + 4);

    // Uji lompat langsung via klik segmen ke-8 pada progress bar 20 segmen
    await page.getByTestId("tour-segment-8").click();
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 8 / 20"
    );
    await expect(page.getByTestId("tour-cause-effect-card")).toBeVisible();

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. Simulasi Split-Screen HP Relawan (Kiri) <-> Sistem Utama MDIS (Kanan) pada /tur/6 & /simulasi-relawan", async ({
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

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/tur/6?play=1", { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 6 / 20"
    );
    await expect(page.getByTestId("volunteer-mobile-split")).toBeVisible({
      timeout: 15_000,
    });

    // Pastikan /tur/6 juga tetap Zero-Scroll di 1366x768
    const dims = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(dims.scrollHeight).toBeLessThanOrEqual(dims.innerHeight + 4);

    // Catat fingerprint dunia sebelum aksi kirim laporan (tidak boleh berubah)
    const fpBeforeRes = await request.get("/api/v1/world/fingerprint");
    const fpBefore = ((await fpBeforeRes.json()) as { fingerprint: string }).fingerprint;

    // Pastikan mockup HP Relawan di kiri dan Sistem Utama di kanan
    const phoneEl = page.getByTestId("mobile-volunteer-phone");
    const cmdEl = page.getByTestId("split-command-panel");
    await expect(phoneEl).toBeVisible();
    await expect(cmdEl).toBeVisible();
    const phoneBox = await phoneEl.boundingBox();
    const cmdBox = await cmdEl.boundingBox();
    expect(phoneBox).not.toBeNull();
    expect(cmdBox).not.toBeNull();
    expect(phoneBox!.x).toBeLessThan(cmdBox!.x);

    // Klik tombol Kirim Laporan di HP Relawan kiri
    await page.getByTestId("mobile-submit-report-btn").click();

    // Status HP berubah terkirim + notifikasi masuk di Sistem Utama kanan
    await expect(page.getByTestId("phone-delivery-status")).toHaveAttribute(
      "data-status",
      "sent",
      { timeout: 10_000 }
    );
    await expect(page.getByTestId("split-pusdalops-notification")).toBeVisible();
    await expect(page.getByTestId("split-arcs-active-badge")).toBeVisible();

    // Peta Command Center kanan memakai mode Gelap & menggambar arc QRD
    const splitMap = cmdEl.getByTestId("radar-command-map");
    await expect(splitMap).toHaveAttribute("data-basemap-mode", "dark");
    await expect
      .poll(async () => Number((await splitMap.getAttribute("data-qrd-routes-count")) ?? "0"), {
        timeout: 10_000,
      })
      .toBeGreaterThanOrEqual(3);

    // Angka Dampak & Usulan Kelas Respons ter-update dengan pemisahan Status Resmi
    await expect(page.getByTestId("split-counter-affected")).toContainText("2.185");
    await expect(page.getByTestId("split-proposed-class")).toContainText("KELAS C");
    await expect(page.getByTestId("split-metric-class")).toContainText(
      "Internal MDMC (usulan)"
    );

    // Klik 1-klik Verifikasi Koordinator di panel kanan
    await page.getByTestId("split-verify-coordinator-btn").click();
    await expect(page.getByTestId("split-verified-badge")).toBeVisible({
      timeout: 10_000,
    });

    // Pastikan fingerprint dunia tetap 100% identik secara byte
    const fpAfterRes = await request.get("/api/v1/world/fingerprint");
    const fpAfter = ((await fpAfterRes.json()) as { fingerprint: string }).fingerprint;
    expect(fpAfter).toBe(fpBefore);

    // Verifikasi rute standalone /simulasi-relawan juga berjalan bersih
    const standaloneRes = await page.goto("/simulasi-relawan", {
      waitUntil: "domcontentloaded",
    });
    expect(standaloneRes?.status()).toBe(200);
    await expect(page.getByTestId("simulasi-relawan-page")).toBeVisible();
    await expect(page.getByTestId("mobile-volunteer-phone")).toBeVisible();

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("3. Upgrade 4 Modul Animasi: Peta Dark Mode & Arc QRD, SITREP Scrollytelling, Portal Bento & MissionGlobe, dan Edukasi Mitigasi", async ({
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

    await page.setViewportSize({ width: 1440, height: 900 });

    // A. Modul 2 — Command Center Dark Mode + Pulsing Beacon + Animated Logistic Arcs + Time Playback + Tombol Simulasi HP Relawan
    await page.goto("/?mode=simulation", { waitUntil: "domcontentloaded" });
    const homeMap = page.getByTestId("radar-command-map");
    await expect(homeMap).toHaveAttribute("data-map-ready", "true", {
      timeout: 20_000,
    });

    await expect(page.getByTestId("btn-open-mobile-sim")).toBeVisible();
    await expect(page.getByTestId("radar-time-scrubber")).toBeVisible();

    // Beralih ke basemap Gelap (Command)
    await page.getByTestId("basemap-btn-dark").click();
    await expect(homeMap).toHaveAttribute("data-basemap-mode", "dark");

    // Pastikan layer pulsing beacon dan arc particles terdaftar di style MapLibre
    const layers = (await homeMap.getAttribute("data-registered-layers")) ?? "";
    expect(layers).toContain("incident-beacon-pulse");
    expect(layers).toContain("qrd-arc-pulses-layer");

    // B. Modul 3 — SITREP Scrollytelling Map (fly-to) & Grafik Animasi Halus
    await page.goto("/sitrep", { waitUntil: "domcontentloaded" });
    const scrollyMap = page.getByTestId("sitrep-scrolly-map");
    await expect(scrollyMap).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("sitrep-animated-chart")).toBeVisible();

    await page.getByTestId("scrolly-jump-C").click();
    await expect(scrollyMap).toHaveAttribute("data-active-section", "C");

    // C. Modul 1 — Portal Publik & Profil: Bento Grid, Animated Counters, & MissionGlobeMap 38 PWM
    await page.goto("/kesiapan-pilot", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("pilot-bento-grid")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("pilot-counter-pwm")).toContainText("38 PWM");
    await expect(page.getByTestId("mission-globe-map")).toBeVisible();
    await expect(page.getByTestId("mission-globe-map")).toContainText(
      "DIY (PILOT)"
    );

    // D. Modul 4 — Edukasi Mitigasi & Relawan: Vektor SVG Interaktif di /siaga
    await page.goto("/siaga", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("evacuation-steps-widget")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByTestId("evac-step-btn-2").click();
    await expect(page.getByTestId("evac-active-step-detail")).toContainText("02");

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
