import { expect, test } from "@playwright/test";
import { liveHeaders, signInPageAs } from "./helpers/liveAuth";

const ALL_12_HAZARDS = [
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
] as const;

test.describe("Fase N12 (N12-4) — Matriks 12 Bencana Indonesia & Agregator 3 Lapis Kepercayaan", () => {
  test.afterEach(async ({ request }) => {
    // Isolasi & pembersihan otomatis: pastikan record uji OSINT tidak pernah tertinggal di DB lokal
    const osintListRes = await request.get("/api/v1/live/osint");
    if (osintListRes.ok()) {
      const osintBody = (await osintListRes.json()) as {
        items?: Array<{ id: string; title: string }>;
      };
      for (const item of osintBody.items ?? []) {
        if (/^(?:Uji |Test )/i.test(item.title)) {
          // N21-2: hapus data Live butuh sesi nyata (bukan header peran demo).
          await request.delete(`/api/v1/live/osint?id=${encodeURIComponent(item.id)}`, {
            headers: await liveHeaders("operator_diy"),
          });
        }
      }
    }
  });

  test("1. /kebutuhan menampilkan seluruh 12 jenis bencana + filter kategori; klik Tsunami, Karhutla, & Kekeringan mengubah angka dampak & peralatan khusus secara dinamis", async ({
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

    await page.goto("/kebutuhan?mode=simulation", { waitUntil: "domcontentloaded" });

    // Pastikan seluruh 12 kartu bencana tampil pada kategori bawaan (Semua)
    await expect(page.getByTestId("needs-hazard-category-filter")).toBeVisible({
      timeout: 15_000,
    });
    for (const h of ALL_12_HAZARDS) {
      await expect(
        page.getByTestId(`hazard-btn-${h}`),
        `Kartu bencana ${h} wajib tampil di /kebutuhan`
      ).toBeVisible();
    }

    // Uji filter kategori Geologi (4), Hidrometeorologi Basah (6), Kering (2), dan kembali Semua (12)
    await page.getByTestId("needs-cat-geologi").click();
    await expect(
      page.locator('[data-testid="needs-hazard-cards-grid"] button[data-testid^="hazard-btn-"]')
    ).toHaveCount(4);
    await expect(page.getByTestId("hazard-btn-tsunami")).toBeVisible();
    await expect(page.getByTestId("hazard-btn-likuifaksi")).toBeVisible();

    await page.getByTestId("needs-cat-hidrometeorologi_basah").click();
    await expect(
      page.locator('[data-testid="needs-hazard-cards-grid"] button[data-testid^="hazard-btn-"]')
    ).toHaveCount(6);
    await expect(page.getByTestId("hazard-btn-banjir_bandang")).toBeVisible();
    await expect(page.getByTestId("hazard-btn-gelombang_ekstrem")).toBeVisible();

    await page.getByTestId("needs-cat-hidrometeorologi_kering").click();
    await expect(
      page.locator('[data-testid="needs-hazard-cards-grid"] button[data-testid^="hazard-btn-"]')
    ).toHaveCount(2);
    await expect(page.getByTestId("hazard-btn-kekeringan")).toBeVisible();
    await expect(page.getByTestId("hazard-btn-karhutla")).toBeVisible();

    await page.getByTestId("needs-cat-all").click();
    await expect(
      page.locator('[data-testid="needs-hazard-cards-grid"] button[data-testid^="hazard-btn-"]')
    ).toHaveCount(12);

    const affectedInput = page.getByTestId("needs-input-affected");
    const kalurahanInput = page.getByTestId("needs-input-kalurahan");
    const areaInput = page.getByTestId("needs-input-area");
    const scenarioCard = page.getByTestId("active-scenario-card");
    const equipStrip = page.getByTestId("needs-special-equipment-strip");

    // 1) Klik Tsunami -> 22.500 jiwa, 14 kalurahan, 38 km², peralatan Perahu Karet & Alat Berat
    await page.getByTestId("hazard-btn-tsunami").click();
    await expect(affectedInput).toHaveValue("22500");
    await expect(kalurahanInput).toHaveValue("14");
    await expect(areaInput).toHaveValue("38");
    await expect(scenarioCard).toContainText("Tsunami Pesisir Selatan");
    await expect(equipStrip).toBeVisible({ timeout: 10_000 });
    await expect(
      page.getByTestId("special-equip-chip-peralatan_perahu_karet")
    ).toBeVisible();
    await expect(
      page.getByTestId("special-equip-chip-peralatan_alat_berat")
    ).toBeVisible();

    // 2) Klik Karhutla -> 18.000 jiwa, 10 kalurahan, 85 km², Masker N95 (36.000), Pompa Karhutla, & ISPA
    await page.getByTestId("hazard-btn-karhutla").click();
    await expect(affectedInput).toHaveValue("18000");
    await expect(kalurahanInput).toHaveValue("10");
    await expect(areaInput).toHaveValue("85");
    await expect(scenarioCard).toContainText("Karhutla");
    await expect(
      page.getByTestId("special-equip-chip-peralatan_masker_n95")
    ).toContainText("36.000");
    await expect(
      page.getByTestId("special-equip-chip-peralatan_pompa_karhutla")
    ).toBeVisible();
    await expect(
      page.getByTestId("special-equip-chip-peralatan_oxygen_ispa")
    ).toBeVisible();

    // Verifikasi rincian peralatan khusus di Tab Fasilitas & Peralatan
    await page.getByTestId("needs-tab-fasilitas").click();
    await expect(page.getByTestId("formula-btn-peralatan_masker_n95")).toBeVisible();
    await expect(
      page.getByTestId("formula-btn-peralatan_pompa_karhutla")
    ).toBeVisible();

    // 3) Klik Kekeringan -> 14.500 jiwa, 12 kalurahan, 65 km², displaced 0, Truk Tangki Air 5.000 L
    await page.getByTestId("hazard-btn-kekeringan").click();
    await expect(affectedInput).toHaveValue("14500");
    await expect(kalurahanInput).toHaveValue("12");
    await expect(areaInput).toHaveValue("65");
    await expect(scenarioCard).toContainText("0 jiwa");
    await expect(
      page.getByTestId("special-equip-chip-peralatan_truk_tangki_air")
    ).toContainText("44");
    await expect(
      page.getByTestId("formula-btn-peralatan_truk_tangki_air")
    ).toBeVisible();

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. Beranda Mode Live: Layer pin 3-Tier, filter Trust Tier, cakupan DIY/Indonesia, Tab Sumber corroboratingSources[], & verifikasi koordinator Tier 3 tanpa error konsol", async ({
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

    // N21-2: mencatat sinyal & memverifikasi Tier 3 di Mode Live = tulis data Live ⇒ masuk sebagai operator DIY.
    await signInPageAs(page, "operator_diy");
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-live-mode")).toBeVisible();

    // Tunggu MapLibre siap dan pastikan seluruh layer 3-Tier terdaftar di style
    const mapRoot = page.getByTestId("radar-command-map");
    await expect(mapRoot).toHaveAttribute("data-map-ready", "true", {
      timeout: 20_000,
    });
    const layers = (await mapRoot.getAttribute("data-registered-layers")) ?? "";
    expect(layers).toContain("incident-tier1-pulse");
    expect(layers).toContain("incident-tier1-icon");
    expect(layers).toContain("incident-tier2-count");
    expect(layers).toContain("incident-tier3-dashed");

    // Pastikan legenda pin 3-Tier, filter Trust Tier, dan filter Cakupan DIY vs Seluruh Indonesia tampil
    await expect(page.getByTestId("live-tier-legend")).toBeVisible();
    await expect(page.getByTestId("live-trust-tier-filter")).toBeVisible();
    await expect(page.getByTestId("btn-zoom-diy")).toContainText("Fokus DIY");
    await expect(page.getByTestId("btn-zoom-nasional")).toContainText(
      "Seluruh Indonesia"
    );

    // Uji cakupan Seluruh Indonesia & Fokus DIY bekerja mulus
    await page.getByTestId("btn-zoom-nasional").click();
    await expect(page.getByTestId("btn-zoom-nasional")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(page.getByTestId("active-incidents-header")).toContainText(
      "Kejadian Live Nasional"
    );

    // Uji seluruh filter Trust Tier (Tier 1, Tier 2, Tier 3, Semua)
    await page.getByTestId("filter-tier-1").click();
    await expect(page.getByTestId("filter-tier-1")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const t1Tiers = await page
      .locator('[data-testid="active-incidents-list"] [data-testid^="incident-card-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-trust-tier")));
    for (const tier of t1Tiers) {
      expect(tier).toBe("TIER_1_OTORITAS");
    }

    await page.getByTestId("filter-tier-2").click();
    await expect(page.getByTestId("filter-tier-2")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const t2Tiers = await page
      .locator('[data-testid="active-incidents-list"] [data-testid^="incident-card-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-trust-tier")));
    for (const tier of t2Tiers) {
      expect(tier).toBe("TIER_2_TERKONFIRMASI");
    }

    await page.getByTestId("filter-tier-3").click();
    await expect(page.getByTestId("filter-tier-3")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const t3Tiers = await page
      .locator('[data-testid="active-incidents-list"] [data-testid^="incident-card-"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-trust-tier")));
    for (const tier of t3Tiers) {
      expect(tier).toBe("TIER_3_PERLU_VERIFIKASI");
    }

    await page.getByTestId("filter-tier-all").click();
    await page.getByTestId("btn-zoom-diy").click();
    await expect(page.getByTestId("active-incidents-header")).toContainText(
      "Kejadian Live DIY"
    );

    // Catat 1 sinyal OSINT Tier 3 di DIY, buka Tab Sumber & Verifikasi, lalu verifikasi oleh koordinator -> naik ke Tier 2
    await page.getByTestId("btn-open-osint-modal").click();
    const modal = page.getByTestId("osint-quick-modal");
    await expect(modal).toBeVisible();

    await modal.locator('input[placeholder*="Debit Kali Code"]').fill(
      "Uji N12 Sinyal Warga Genangan Kali Code"
    );
    await modal.locator("textarea").fill(
      "Warga melaporkan debit air Kali Code meningkat cepat pascahujan di lereng Merapi."
    );
    await page.getByTestId("osint-submit-btn").click();

    // Command Drawer langsung terbuka dengan badge Tier 3, notice Belum diverifikasi (tanpa korban palsu), & tombol Verifikasi/Tolak
    await expect(page.getByTestId("command-drawer")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId("drawer-trust-tier-badge")).toContainText(
      "Tier 3"
    );
    await expect(page.getByTestId("drawer-unverified-impact-notice")).toContainText(
      "Belum diverifikasi"
    );
    await expect(page.getByTestId("drawer-sticky-verify-bar")).toBeVisible();
    await expect(page.getByTestId("drawer-sticky-qrd-dispatch-btn")).toHaveCount(0);
    await expect(page.getByTestId("drawer-sources-verification")).toBeVisible();
    await expect(page.getByTestId("drawer-corroborating-list")).toBeVisible();
    await expect(page.getByTestId("drawer-official-status")).toContainText(
      "Belum ada penetapan resmi"
    );

    const verifyBtn = page.getByTestId("btn-verify-tier3-coordinator");
    await expect(verifyBtn).toBeVisible();
    await verifyBtn.click();

    await expect(page.getByTestId("drawer-tier3-verify-feedback")).toContainText(
      "HTTP 200",
      { timeout: 10_000 }
    );
    await expect(page.getByTestId("drawer-trust-tier-badge")).toContainText(
      "Tier 2"
    );
    // Setelah diverifikasi ke Tier 2, tombol QRD baru aktif & Status Resmi pemerintah tetap kosong
    await expect(page.getByTestId("drawer-sticky-qrd-dispatch-btn")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId("drawer-official-status")).toContainText(
      "Belum ada penetapan resmi"
    );

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("3. Beralih ke Mode Simulasi: isolasi penuh data Live, menu Tur 20 Bab muncul, Tsunami Pesisir Selatan & Banjir Kali Code membuka Command Drawer 4 tab lengkap", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const liveRequestsAfterSim: string[] = [];
    let inSimulationMode = false;

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("request", (req) => {
      const url = req.url();
      if (
        inSimulationMode &&
        (url.includes("/api/v1/live/incidents") || url.includes("/api/v1/live/radar"))
      ) {
        liveRequestsAfterSim.push(url);
      }
    });

    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-live-mode")).toBeVisible();
    await expect(page.getByTestId("nav-tur-20-bab")).toHaveCount(0);

    // Beralih ke Mode Simulasi
    await page.getByTestId("mode-switch-simulasi").click();
    inSimulationMode = true;

    await expect(page.getByTestId("banner-simulation-mode")).toBeVisible();
    await expect(page.getByTestId("nav-tur-20-bab")).toBeVisible();
    await expect(page.getByTestId("live-trust-tier-filter")).toHaveCount(0);
    await expect(page.getByTestId("sim-hazard-filter-panel")).toBeVisible();
    await expect(page.getByTestId("filter-sim-tsunami")).toBeVisible();
    await expect(page.getByTestId("filter-sim-banjir_bandang")).toBeVisible();
    await expect(page.getByTestId("filter-sim-karhutla")).toBeVisible();

    // 1) Klik skenario baru: Tsunami Pesisir Selatan -> buka Command Drawer 4 tab lengkap
    const tsunamiCard = page.getByTestId(
      "incident-card-sim_tsunami_pesisir_selatan"
    );
    await expect(tsunamiCard).toBeVisible({ timeout: 10_000 });
    await tsunamiCard.click();

    await expect(page.getByTestId("command-drawer")).toBeVisible();
    await expect(page.getByTestId("drawer-incident-title")).toContainText(
      "Tsunami Pesisir Selatan"
    );
    await expect(page.getByTestId("drawer-metric-affected")).toContainText(
      "22.500"
    );
    await expect(page.getByTestId("drawer-metric-kalurahan")).toContainText("14");

    await page.getByTestId("drawer-tab-kebutuhan").click();
    await expect(page.getByTestId("drawer-panel-kebutuhan")).toBeVisible();
    await page.getByTestId("drawer-needs-pill-fasilitas").click();
    await expect(page.getByTestId("drawer-panel-kebutuhan")).toContainText(
      "Perahu Karet"
    );

    await page.getByTestId("drawer-tab-kelas").click();
    await expect(page.getByTestId("drawer-panel-kelas")).toBeVisible();
    await expect(page.getByTestId("drawer-kelas-badge")).toBeVisible();

    await page.getByTestId("drawer-tab-qrd").click();
    await expect(page.getByTestId("drawer-panel-qrd")).toBeVisible();
    await expect(page.getByTestId("drawer-qrd-unit-1")).toBeVisible();

    // 2) Klik Banjir Kali Code -> buka Command Drawer 4 tab lengkap
    await page.getByTestId("incident-card-sim_banjir_kali_code").click();
    await expect(page.getByTestId("drawer-incident-title")).toContainText(
      "Kali Code"
    );
    await expect(page.getByTestId("drawer-metric-affected")).toContainText(
      "4.850"
    );

    await page.getByTestId("drawer-tab-kebutuhan").click();
    await expect(page.getByTestId("drawer-panel-kebutuhan")).toBeVisible();
    await page.getByTestId("drawer-tab-kelas").click();
    await expect(page.getByTestId("drawer-kelas-badge")).toContainText("KELAS B");
    await page.getByTestId("drawer-tab-qrd").click();
    await expect(page.getByTestId("drawer-qrd-unit-1")).toBeVisible();

    // 3) Pindah cakupan ke Seluruh Indonesia -> skenario Karhutla Nasional tampil & dapat dibuka
    await page.getByTestId("btn-zoom-nasional").click();
    const karhutlaCard = page.getByTestId(
      "incident-card-sim_nas_karhutla_kabut_asap"
    );
    await expect(karhutlaCard).toBeVisible({ timeout: 10_000 });
    await karhutlaCard.click();
    await expect(page.getByTestId("drawer-incident-title")).toContainText(
      "Karhutla"
    );

    await page.waitForTimeout(300);
    expect(liveRequestsAfterSim).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
