import { expect, test } from "@playwright/test";

test.describe("Fase R-UX (RUX-4) — Peta Radar Interaktif, Pusat Komando Terpadu, & 7 Skenario Dinamis", () => {
  test("1. Beranda Peta Real & Batas Bertingkat: MapLibre dirender 0 console error + layer kabupaten & kalurahan terdaftar di style", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.goto("/", { waitUntil: "domcontentloaded" });

    const mapRoot = page.getByTestId("radar-command-map");
    await expect(mapRoot).toBeVisible();

    // Tunggu MapLibre siap dan memuat seluruh style layer
    await expect(mapRoot).toHaveAttribute("data-map-ready", "true", {
      timeout: 20_000,
    });

    const canvas = mapRoot.locator("canvas.maplibregl-canvas");
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(300);
    expect(box?.height ?? 0).toBeGreaterThan(300);

    // Pastikan layer batas provinsi, kabupaten, kalurahan, sungai, dan rute QRD terdaftar di style peta
    const registeredLayers =
      (await mapRoot.getAttribute("data-registered-layers")) ?? "";
    expect(registeredLayers).toContain("diy-province-outline");
    expect(registeredLayers).toContain("diy-kabupaten-line");
    expect(registeredLayers).toContain("diy-kabupaten-label");
    expect(registeredLayers).toContain("diy-kalurahan-line");
    expect(registeredLayers).toContain("diy-kalurahan-label");
    expect(registeredLayers).toContain("diy-rivers-line");
    expect(registeredLayers).toContain("qrd-routes-layer");

    // Kontrol layer & atribusi wajib tampil
    await expect(page.getByTestId("radar-layer-controls")).toBeVisible();
    await expect(page.getByTestId("radar-map-attribution")).toContainText(
      "OpenStreetMap"
    );

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. Isolasi Mode Live vs. Simulasi & Visibilitas Kondisional Tur 20 Bab di Navbar", async ({
    page,
  }) => {
    const liveRequestsDuringSim: string[] = [];
    let isSimActive = false;

    page.on("request", (req) => {
      const url = req.url();
      if (
        isSimActive &&
        (url.includes("/api/v1/live/incidents") || url.includes("/api/v1/live/radar"))
      ) {
        liveRequestsDuringSim.push(url);
      }
    });

    await page.goto("/", { waitUntil: "domcontentloaded" });

    // Mode Live bawaan: banner Live tampil, menu Tur 20 Bab TIDAK ada di DOM navbar
    await expect(page.getByTestId("banner-live-mode")).toBeVisible();
    await expect(page.getByTestId("nav-tur-20-bab")).toHaveCount(0);
    await expect(
      page.getByTestId("main-navbar").getByText("Tur 20 Bab")
    ).toHaveCount(0);
    await expect(page.getByTestId("btn-open-osint-modal")).toBeVisible();

    // Uji dropdown 1 baris navbar (Tata Kelola) berfungsi
    await page.getByTestId("nav-dropdown-tata-kelola").click();
    await expect(page.getByTestId("nav-menu-tata-kelola")).toBeVisible();
    await expect(
      page.getByTestId("nav-menu-tata-kelola").getByText("Pustaka Aturan")
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("nav-menu-tata-kelola")).toHaveCount(0);

    // Uji akses langsung /tur saat Mode Live -> tampil kartu transisi ramah
    await page.goto("/tur", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-live-guard-card")).toBeVisible();
    await expect(page.getByTestId("tour-live-guard-card")).toContainText(
      "Tur 20 Bab hanya tersedia pada Mode Simulasi"
    );

    // Kembali ke Beranda dan klik sakelar ke Mode Simulasi
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("nav-tur-20-bab")).toHaveCount(0);

    await page.getByTestId("mode-switch-simulasi").click();

    // Banner MODE SIMULASI muncul, link Tur 20 Bab muncul di navbar, dan daftar insiden berganti ke fiktif (termasuk Banjir Kali Code)
    await expect(page.getByTestId("banner-simulation-mode")).toBeVisible();
    await expect(page.getByTestId("banner-simulation-mode")).toContainText(
      "MODE SIMULASI"
    );
    await expect(page.getByTestId("nav-tur-20-bab")).toBeVisible();
    await expect(page.getByTestId("nav-tur-20-bab")).toContainText("Tur 20 Bab");

    await expect(
      page.getByTestId("incident-card-sim_banjir_kali_code")
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("active-incidents-list")).toContainText(
      "Banjir Luapan Kali Code"
    );

    // Uji isolasi ketat saat reload penuh di Mode Simulasi: ZERO request ke API Live
    isSimActive = true;
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-simulation-mode")).toBeVisible();
    await expect(
      page.getByTestId("incident-card-sim_banjir_kali_code")
    ).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(400);
    expect(liveRequestsDuringSim).toEqual([]);
  });

  test("3. Klik Banjir Kali Code di Beranda Simulasi -> Command Drawer 4 Tab valid & Tampilkan Rute di Peta bekerja", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.goto("/?mode=simulation", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-simulation-mode")).toBeVisible();

    const kaliCodeCard = page.getByTestId("incident-card-sim_banjir_kali_code");
    await expect(kaliCodeCard).toBeVisible({ timeout: 10_000 });
    await kaliCodeCard.click();

    // Command Drawer terbuka di sisi kanan
    const drawer = page.getByTestId("command-drawer");
    await expect(drawer).toBeVisible();
    await expect(page.getByTestId("drawer-incident-title")).toContainText(
      "Kali Code"
    );

    // Pemisahan Status Resmi vs Internal MDMC wajib tampil
    await expect(page.getByTestId("drawer-official-status")).toContainText(
      "Status Resmi"
    );
    await expect(page.getByTestId("drawer-internal-status")).toContainText(
      "Internal MDMC (usulan)"
    );

    // Tab 1: Dampak & Sumber
    await expect(page.getByTestId("drawer-panel-dampak")).toBeVisible();
    await expect(page.getByTestId("drawer-metric-affected")).toContainText(
      "4.850"
    );
    await expect(page.getByTestId("drawer-metric-area")).toContainText("6,4");
    await expect(page.getByTestId("drawer-metric-kalurahan")).toContainText("7");

    // Tab 2: Kebutuhan (10 Kompetensi, 4 SPM, Fasilitas + tombol Rumus)
    await page.getByTestId("drawer-tab-kebutuhan").click();
    await expect(page.getByTestId("drawer-panel-kebutuhan")).toBeVisible();
    await expect(page.getByTestId("drawer-needs-pill-kompetensi")).toBeVisible();
    await expect(page.getByTestId("drawer-needs-pill-spm")).toBeVisible();
    await expect(page.getByTestId("drawer-needs-pill-fasilitas")).toBeVisible();

    const firstFormulaBtn = drawer
      .locator('[data-testid^="drawer-formula-btn-"]')
      .first();
    await expect(firstFormulaBtn).toBeVisible();
    await firstFormulaBtn.click();
    await expect(
      drawer.locator('[data-testid^="drawer-formula-detail-"]').first()
    ).toContainText("Rumus Terisi");

    // Tab 3: Kelas C/B/A (evaluasi, rasio, DasarAturan, What-If Kelas A)
    await page.getByTestId("drawer-tab-kelas").click();
    await expect(page.getByTestId("drawer-panel-kelas")).toBeVisible();
    await expect(page.getByTestId("drawer-kelas-badge")).toContainText("KELAS B");
    await expect(page.getByTestId("drawer-rasio-daerah")).toContainText("%");
    await expect(page.getByTestId("drawer-rasio-wilayah")).toContainText("%");
    await expect(drawer.getByTestId("dasar-aturan-panel")).toBeVisible();

    await page.getByTestId("drawer-whatif-btn").click();
    await expect(page.getByTestId("drawer-whatif-result")).toContainText("KELAS A");

    // Tab 4: QRD & Rute (5 unit terdekat + panel Mengapa + Tampilkan Rute di Peta)
    await page.getByTestId("drawer-tab-qrd").click();
    await expect(page.getByTestId("drawer-panel-qrd")).toBeVisible();
    await expect(page.getByTestId("drawer-qrd-unit-1")).toBeVisible();
    await expect(page.getByTestId("drawer-qrd-why-panel")).toContainText(
      "Mengapa unit ini?"
    );

    const routesBtn = page.getByTestId("drawer-toggle-routes-btn");
    await expect(routesBtn).toContainText("Tampilkan Rute di Peta");
    await routesBtn.click();

    await expect(routesBtn).toContainText("Sembunyikan Rute");
    const routesCount = Number(
      await page.getByTestId("radar-command-map").getAttribute("data-qrd-routes-count")
    );
    expect(routesCount).toBeGreaterThanOrEqual(4);

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("4. Dinamika 7 Profil Bencana di /kebutuhan: klik Banjir, Gempa Bumi, dan Kekeringan benar-benar mengubah angka & kebutuhan", async ({
    page,
  }) => {
    await page.goto("/kebutuhan", { waitUntil: "domcontentloaded" });

    const affectedInput = page.getByTestId("needs-input-affected");
    const kalurahanInput = page.getByTestId("needs-input-kalurahan");
    const areaInput = page.getByTestId("needs-input-area");
    const activeScenarioCard = page.getByTestId("active-scenario-card");

    // 1. Klik kartu Banjir
    await page.getByTestId("hazard-btn-banjir").click();
    await expect(affectedInput).toHaveValue("4850");
    await expect(kalurahanInput).toHaveValue("7");
    await expect(areaInput).toHaveValue("6.4");
    await expect(activeScenarioCard).toContainText("Kali Code");

    const banjirAffected = await affectedInput.inputValue();
    const banjirKalurahan = await kalurahanInput.inputValue();

    // 2. Klik kartu Gempa Bumi -> angka dampak, kalurahan, luas, dan skenario harus berubah
    await page.getByTestId("hazard-btn-gempa").click();
    await expect(affectedInput).toHaveValue("16400");
    await expect(kalurahanInput).toHaveValue("18");
    await expect(areaInput).toHaveValue("42");
    await expect(activeScenarioCard).toContainText("Sesar Opak");

    const gempaAffected = await affectedInput.inputValue();
    const gempaKalurahan = await kalurahanInput.inputValue();
    expect(gempaAffected).not.toBe(banjirAffected);
    expect(gempaKalurahan).not.toBe(banjirKalurahan);

    // 3. Klik kartu Kekeringan -> angka berubah lagi, pengungsi = 0, dan air bersih besar (Sphere 2018)
    await page.getByTestId("hazard-btn-kekeringan").click();
    await expect(affectedInput).toHaveValue("14500");
    await expect(kalurahanInput).toHaveValue("12");
    await expect(areaInput).toHaveValue("65");
    await expect(activeScenarioCard).toContainText("Karst Selatan");
    await expect(activeScenarioCard).toContainText("0 jiwa");

    const kekeringanAffected = await affectedInput.inputValue();
    const kekeringanKalurahan = await kalurahanInput.inputValue();
    expect(kekeringanAffected).not.toBe(gempaAffected);
    expect(kekeringanAffected).not.toBe(banjirAffected);
    expect(kekeringanKalurahan).not.toBe(gempaKalurahan);

    // Verifikasi hasil kebutuhan SPM berubah ke 217.500 L/hari (14.500 × 15 L Sphere 2018)
    await page.getByTestId("needs-tab-spm").click();
    await expect(page.getByText("217.500").first()).toBeVisible();
  });

  test("5. Buka Tampilan Penuh (/dampak) dari Command Drawer Gempa menampilkan dampak Gempa yang sesuai & peta radar detail", async ({
    page,
  }) => {
    await page.goto("/?mode=simulation", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-simulation-mode")).toBeVisible();

    const gempaCard = page.getByTestId("incident-card-sim_gempa_sesar_opak");
    await expect(gempaCard).toBeVisible({ timeout: 10_000 });
    await gempaCard.click();

    await expect(page.getByTestId("drawer-incident-title")).toContainText(
      "Gempa Bumi M5,9 Sesar Opak"
    );

    const openFullLink = page.getByTestId("drawer-open-full-dampak");
    await expect(openFullLink).toBeVisible();
    await openFullLink.click();

    await expect(page).toHaveURL(/\/dampak\?incident=sim_gempa_sesar_opak/);
    await expect(page.getByTestId("impact-incident-detail")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId("impact-incident-title")).toContainText(
      "Gempa Bumi M5,9 Sesar Opak"
    );
    await expect(page.getByTestId("impact-affected")).toContainText("16.400");
    await expect(page.getByTestId("impact-area-km2")).toContainText("42");

    // Pastikan peta di /dampak menggunakan RadarCommandMap baru dengan batas kabupaten & kalurahan real
    const detailMap = page.getByTestId("radar-command-map");
    await expect(detailMap).toBeVisible();
    await expect(detailMap).toHaveAttribute("data-map-ready", "true", {
      timeout: 20_000,
    });
    const layers = (await detailMap.getAttribute("data-registered-layers")) ?? "";
    expect(layers).toContain("diy-kabupaten-line");
    expect(layers).toContain("diy-kalurahan-line");
  });

  test("6. Alur Instan ke QRD (Simulasi & Mode Live): /kebutuhan -> /qrd dan Radar Live -> /dampak -> /kebutuhan -> /qrd", async ({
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

    // A. Alur Simulasi: /kebutuhan -> Gempa -> tombol instan Kerahkan Relawan (QRD) -> /qrd
    await page.goto("/kebutuhan?mode=simulation", { waitUntil: "domcontentloaded" });
    await page.getByTestId("hazard-btn-gempa").click();
    await expect(page.getByTestId("active-scenario-card")).toContainText(
      "Gempa Bumi M5,9 Sesar Opak"
    );

    const simQrdBtn = page.getByTestId("needs-goto-qrd-btn");
    await expect(simQrdBtn).toBeVisible();
    await simQrdBtn.click();

    await expect(page).toHaveURL(/\/qrd\?.*hazard=gempa/);
    await expect(page.getByTestId("qrd-active-target-banner")).toContainText(
      "MODE SIMULASI"
    );
    await expect(page.getByTestId("qrd-target-title")).toContainText(
      "Gempa Bumi M5,9 Sesar Opak"
    );
    await expect(page.getByTestId("qrd-why-panel")).toBeVisible();

    // B. Alur Mode Live End-to-End: Beranda Live -> Drawer -> /dampak -> /kebutuhan -> /qrd
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-live-mode")).toBeVisible();

    // Tunggu payload live selesai dimuat; jika DIY aman (0 kejadian aktif terkonfirmasi), beralih ke Nasional
    await page.waitForTimeout(800);
    let firstLiveCard = page
      .locator('[data-testid="active-incidents-list"] [data-testid^="incident-card-"]')
      .first();
    if ((await firstLiveCard.count()) === 0) {
      await page.getByTestId("btn-zoom-nasional").click();
      firstLiveCard = page
        .locator('[data-testid="active-incidents-list"] [data-testid^="incident-card-"]')
        .first();
    }
    await expect(firstLiveCard).toBeVisible({ timeout: 15_000 });
    await firstLiveCard.click();

    await expect(page.getByTestId("command-drawer")).toBeVisible();
    const liveTitle = (
      await page.getByTestId("drawer-incident-title").innerText()
    ).trim();
    expect(liveTitle.length).toBeGreaterThan(3);

    // Drawer -> /dampak (Mode Live)
    await page.getByTestId("drawer-open-full-dampak").click();
    await expect(page).toHaveURL(/\/dampak\?.*mode=live/);
    await expect(page.getByTestId("impact-incident-detail")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("impact-mode-badge")).toContainText("MODE LIVE");
    await expect(page.getByTestId("impact-incident-title")).toContainText(liveTitle);
    await expect(page.getByTestId("impact-goto-qrd-btn")).toBeVisible();

    // /dampak -> /kebutuhan (Mode Live)
    await page.getByTestId("impact-goto-kebutuhan-btn").click();
    await expect(page).toHaveURL(/\/kebutuhan\?.*mode=live/);
    await expect(page.getByTestId("needs-live-incidents-bar")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("active-scenario-card")).toContainText(liveTitle);

    // /kebutuhan -> /qrd instan (Mode Live)
    await page.getByTestId("needs-goto-qrd-btn").click();
    await expect(page).toHaveURL(/\/qrd\?.*mode=live/);
    await expect(page.getByTestId("qrd-mode-badge")).toContainText("MODE LIVE");
    await expect(page.getByTestId("qrd-target-title")).toContainText(liveTitle);
    await expect(page.getByTestId("qrd-why-panel")).toBeVisible();

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("7. Filter Fokus DIY vs Nasional memisahkan daftar berita/kejadian DIY & Nasional pada Mode Simulasi dan Mode Live", async ({
    page,
    request,
  }) => {
    // A. Mode Simulasi: Fokus DIY (12 skenario DIY) <-> Nasional (12 skenario Nasional)
    await page.goto("/?mode=simulation", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-simulation-mode")).toBeVisible();

    await expect(page.getByTestId("btn-zoom-diy")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(page.getByTestId("active-incidents-header")).toContainText(
      "Skenario Simulasi DIY (12)"
    );
    await expect(page.getByTestId("active-incidents-list")).toContainText(
      "Kali Code"
    );
    await expect(page.getByTestId("active-incidents-list")).not.toContainText(
      "Jabodetabek"
    );

    // Klik Nasional -> daftar langsung berganti ke 12 Skenario Simulasi Nasional
    await page.getByTestId("btn-zoom-nasional").click();
    await expect(page.getByTestId("btn-zoom-nasional")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(page.getByTestId("active-incidents-header")).toContainText(
      "Skenario Simulasi Nasional (12)"
    );
    await expect(page.getByTestId("active-incidents-list")).toContainText(
      "Jabodetabek"
    );
    await expect(page.getByTestId("active-incidents-list")).toContainText(
      "Sesar Lembang"
    );
    await expect(page.getByTestId("active-incidents-list")).not.toContainText(
      "Kali Code"
    );

    // Kembali ke Fokus DIY -> daftar kembali ke 12 Skenario DIY
    await page.getByTestId("btn-zoom-diy").click();
    await expect(page.getByTestId("active-incidents-header")).toContainText(
      "Skenario Simulasi DIY (12)"
    );
    await expect(page.getByTestId("active-incidents-list")).toContainText(
      "Kali Code"
    );

    // B. Mode Live: Fokus DIY hanya tampilkan kejadian DIY, Nasional hanya tampilkan kejadian Nasional
    const liveAllRes = await request.get("/api/v1/live/incidents");
    expect(liveAllRes.status()).toBe(200);
    const liveAllBody = (await liveAllRes.json()) as {
      ok: boolean;
      incidents: Array<{ id: string; title: string; regionScope: "DIY" | "NASIONAL" }>;
    };
    const diyIds = new Set(
      liveAllBody.incidents
        .filter((i) => i.regionScope === "DIY")
        .map((i) => i.id)
    );
    const nasionalIds = new Set(
      liveAllBody.incidents
        .filter((i) => i.regionScope === "NASIONAL")
        .map((i) => i.id)
    );

    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-live-mode")).toBeVisible();
    await expect(page.getByTestId("active-incidents-header")).toContainText(
      "Kejadian Live DIY"
    );
    await page.waitForTimeout(400);

    // Pastikan tidak ada satu pun ID Nasional yang tampil saat Fokus DIY
    const diyDomIds = await page
      .locator('[data-testid="active-incidents-list"] [data-testid^="incident-card-"]')
      .evaluateAll((els) =>
        els.map((el) =>
          (el.getAttribute("data-testid") ?? "").replace("incident-card-", "")
        )
      );
    for (const id of diyDomIds) {
      expect(
        nasionalIds.has(id),
        `Insiden Nasional (${id}) tidak boleh tampil saat Fokus DIY`
      ).toBe(false);
    }

    // Beralih ke Nasional -> pastikan header Nasional & tidak ada satu pun ID DIY yang tampil
    await page.getByTestId("btn-zoom-nasional").click();
    await expect(page.getByTestId("active-incidents-header")).toContainText(
      "Kejadian Live Nasional"
    );
    await page.waitForTimeout(250);

    const nasDomIds = await page
      .locator('[data-testid="active-incidents-list"] [data-testid^="incident-card-"]')
      .evaluateAll((els) =>
        els.map((el) =>
          (el.getAttribute("data-testid") ?? "").replace("incident-card-", "")
        )
      );
    for (const id of nasDomIds) {
      expect(
        diyIds.has(id),
        `Insiden DIY (${id}) tidak boleh tampil saat mode Nasional`
      ).toBe(false);
    }
  });

  test("8. Peta Realistis ala Zoom Earth (Satelit HD + Angin + Prakiraan), HUD Interaktif Lingkaran A, & Aksi QRD Cepat Lingkaran B (Simulasi & Live)", async ({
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

    // A. Mode Simulasi: Satelit HD default + Aliran Angin + Prakiraan Cuaca + Lingkaran A HUD + Lingkaran B Sticky QRD
    await page.goto("/?mode=simulation", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-simulation-mode")).toBeVisible();

    const mapRoot = page.getByTestId("radar-command-map");
    await expect(mapRoot).toHaveAttribute("data-map-ready", "true", {
      timeout: 20_000,
    });
    await expect(mapRoot).toHaveAttribute("data-basemap-mode", "satellite");
    await expect(page.getByTestId("wind-stream-canvas")).toBeVisible();
    await expect(page.getByTestId("zoom-earth-forecast-bar")).toBeVisible();
    await expect(page.getByTestId("zoom-earth-forecast-bar")).toContainText(
      "PRAKIRAAN SIMULASI"
    );

    // Uji interaksi slot prakiraan & ganti basemap
    await page.getByTestId("forecast-slot-1").click();
    await page.getByTestId("basemap-btn-osm").click();
    await expect(mapRoot).toHaveAttribute("data-basemap-mode", "osm");
    await page.getByTestId("basemap-btn-satellite").click();
    await expect(mapRoot).toHaveAttribute("data-basemap-mode", "satellite");

    // Klik Banjir Kali Opak (Bantul) -> HUD Lingkaran A muncul di atas peta dengan Dampak, Kebutuhan, & Kelas
    await page.getByTestId("incident-card-sim_banjir_kali_opak_bantul").click();
    const mapHud = page.getByTestId("map-selected-disaster-hud");
    await expect(mapHud).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("map-hud-dampak")).toContainText("7.002");
    await expect(page.getByTestId("map-hud-kebutuhan")).toContainText("Posyan");
    await expect(page.getByTestId("map-hud-kelas")).toContainText("Kelas");

    // Klik tombol 'Kebutuhan' langsung dari HUD Lingkaran A -> Drawer B berpindah ke Tab Kebutuhan
    await page.getByTestId("map-hud-jump-kebutuhan").click();
    await expect(page.getByTestId("drawer-panel-kebutuhan")).toBeVisible();

    // Verifikasi komponen Ringkasan Relawan Dibutuhkan / Tersedia Daerah / Ambil Daerah Lain di Tab Kebutuhan Drawer
    const volCard = page.getByTestId("volunteer-mobilization-card");
    await expect(volCard).toBeVisible();
    await expect(page.getByTestId("vol-summary-required")).toBeVisible();
    await expect(page.getByTestId("vol-summary-available")).toBeVisible();
    await expect(page.getByTestId("vol-summary-other-regions")).toBeVisible();
    await expect(volCard).toContainText("Dibutuhkan");
    await expect(volCard).toContainText("Tersedia Daerah");
    await expect(volCard).toContainText("Ambil Daerah Lain");

    // Lingkaran B: tombol QRD Cepat & Terbit Surat Tugas tetap tampil di Tab Kebutuhan dan berfungsi 1 klik!
    const stickyBar = page.getByTestId("drawer-sticky-qrd-bar");
    await expect(stickyBar).toBeVisible();
    const stickyDispatchBtn = page.getByTestId("drawer-sticky-qrd-dispatch-btn");
    await expect(stickyDispatchBtn).toBeEnabled({ timeout: 10_000 });
    await stickyDispatchBtn.click();

    await expect(page.getByTestId("drawer-sticky-qrd-feedback")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId("drawer-sticky-qrd-feedback")).toContainText(
      "HTTP 201"
    );
    await expect(page.getByTestId("drawer-sticky-qrd-feedback")).toContainText(
      "Surat Tugas"
    );

    // B. Mode Live: Pastikan Zoom Earth Forecast Live + Lingkaran A HUD + Lingkaran B Sticky QRD juga tampil penuh
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-live-mode")).toBeVisible();
    await expect(page.getByTestId("zoom-earth-forecast-bar")).toBeVisible();
    await expect(page.getByTestId("zoom-earth-forecast-bar")).toContainText(
      "PRAKIRAAN LIVE"
    );

    // Pilih insiden Live (gunakan DIY atau Nasional jika DIY sedang kosong)
    let firstCard = page
      .locator('[data-testid="active-incidents-list"] [data-testid^="incident-card-"]')
      .first();
    if ((await firstCard.count()) === 0) {
      await page.getByTestId("btn-zoom-nasional").click();
      firstCard = page
        .locator('[data-testid="active-incidents-list"] [data-testid^="incident-card-"]')
        .first();
    }
    await expect(firstCard).toBeVisible({ timeout: 15_000 });
    await firstCard.click();

    await expect(page.getByTestId("map-selected-disaster-hud")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId("drawer-tab-kebutuhan").click();
    await expect(page.getByTestId("volunteer-mobilization-card")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId("drawer-sticky-qrd-bar")).toBeVisible();
    await expect(page.getByTestId("drawer-sticky-qrd-dispatch-btn")).toBeEnabled({
      timeout: 10_000,
    });

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
