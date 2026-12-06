import { expect, test } from "@playwright/test";

function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  const pad = 1;
  return !(
    a.x + a.width <= b.x + pad ||
    b.x + b.width <= a.x + pad ||
    a.y + a.height <= b.y + pad ||
    b.y + b.height <= a.y + pad
  );
}

test.describe("MapLegend — Komponen Legenda Peta Interaktif Terlipat & Kontekstual", () => {
  test("1. Default selalu terlipat di desktop (1440×900) dan mobile (390×844) tanpa menutupi peta, atribusi, atau kontrol lain", async ({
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

    // A. Desktop 1440x900
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("radar-command-map")).toHaveAttribute(
      "data-map-ready",
      "true",
      { timeout: 20_000 }
    );

    const toggleBtn = page.getByTestId("map-legend-toggle-btn");
    await expect(toggleBtn).toBeVisible();
    await expect(toggleBtn).toContainText("Legenda");
    await expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    await expect(toggleBtn).toHaveAttribute(
      "aria-controls",
      "mdis-map-legend-panel"
    );
    await expect(page.getByTestId("map-legend-panel")).toHaveCount(0);

    const btnBox = await toggleBtn.boundingBox();
    const attrBox = await page.getByTestId("radar-map-attribution").boundingBox();
    const incBox = await page.getByTestId("active-incidents-panel").boundingBox();
    const layerBox = await page.getByTestId("radar-layer-controls").boundingBox();
    expect(btnBox).not.toBeNull();
    expect(attrBox).not.toBeNull();
    expect(incBox).not.toBeNull();
    expect(layerBox).not.toBeNull();

    // Tombol pil ringkas di pojok kiri bawah, tidak menutupi atribusi maupun panel kiri
    expect(btnBox!.width).toBeLessThan(160);
    expect(btnBox!.height).toBeLessThan(48);
    expect(btnBox!.x).toBeLessThan(80);
    expect(boxesOverlap(btnBox!, attrBox!)).toBe(false);
    expect(boxesOverlap(btnBox!, incBox!)).toBe(false);
    expect(boxesOverlap(btnBox!, layerBox!)).toBe(false);

    // B. Mobile 390x844 — tetap terlipat default dan tidak menutupi atribusi peta
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("map-legend-toggle-btn")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("map-legend-toggle-btn")).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    await expect(page.getByTestId("map-legend-panel")).toHaveCount(0);

    const mBtnBox = await page.getByTestId("map-legend-toggle-btn").boundingBox();
    const mAttrBox = await page.getByTestId("radar-map-attribution").boundingBox();
    expect(mBtnBox).not.toBeNull();
    expect(mAttrBox).not.toBeNull();
    expect(boxesOverlap(mBtnBox!, mAttrBox!)).toBe(false);

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. Interaksi buka/tutup (klik, tombol ×, Escape), sinkron Mode Live vs Simulasi & Radar, kontras WCAG >= 4.5:1, serta integrasi /dampak", async ({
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
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("radar-command-map")).toHaveAttribute(
      "data-map-ready",
      "true",
      { timeout: 20_000 }
    );

    const toggleBtn = page.getByTestId("map-legend-toggle-btn");
    await toggleBtn.click();

    const panel = page.getByTestId("map-legend-panel");
    await expect(panel).toBeVisible();
    await expect(toggleBtn).toHaveAttribute("aria-expanded", "true");

    // Membuka ke atas dengan max-height <= 55vh (<= 495px di 900px viewport)
    const panelBox = await panel.boundingBox();
    const triggerBox = await toggleBtn.boundingBox();
    expect(panelBox).not.toBeNull();
    expect(triggerBox).not.toBeNull();
    expect(panelBox!.y + panelBox!.height).toBeLessThanOrEqual(triggerBox!.y + 2);
    expect(panelBox!.height).toBeLessThanOrEqual(900 * 0.56);

    // Bagian A: 4 warna RGB BMKG persis + disclaimer internal MDMC
    const siagaColors = await page.evaluate(() => {
      const ids = ["normal", "waspada", "siaga", "awas"];
      return ids.map((id) => {
        const el = document.querySelector(`[data-testid="legend-siaga-${id}"]`);
        return el ? window.getComputedStyle(el).backgroundColor : "";
      });
    });
    expect(siagaColors).toEqual([
      "rgb(102, 255, 51)",
      "rgb(255, 255, 0)",
      "rgb(255, 192, 0)",
      "rgb(255, 0, 0)",
    ]);
    await expect(page.getByTestId("map-legend-siaga-disclaimer")).toContainText(
      "Internal MDMC (usulan) · bukan status resmi BMKG/BNPB"
    );

    // Bagian B: Kelas Respons C / B / A
    await expect(page.getByTestId("legend-kelas-C")).toContainText("Poskorda");
    await expect(page.getByTestId("legend-kelas-B")).toContainText("Poskorwil");
    await expect(page.getByTestId("legend-kelas-A")).toContainText("Poskornas");

    // Bagian C Mode Live: 3 Lapis Kepercayaan
    await expect(page.getByTestId("map-legend-live-tiers")).toBeVisible();
    await expect(page.getByTestId("map-legend-live-tiers")).toContainText(
      "Tier 1 · Terverifikasi Otoritas"
    );
    await expect(page.getByTestId("map-legend-live-tiers")).toContainText(
      "Tier 2 · Kemanusiaan / Multi-Media"
    );
    await expect(page.getByTestId("map-legend-live-tiers")).toContainText(
      "Tier 3 · Sinyal Awal (Perlu Verifikasi)"
    );

    // Bagian D: Radar Curah Hujan (RainViewer Live) tampil saat layer radar aktif & tersembunyi saat dimatikan
    await expect(page.getByTestId("map-legend-section-radar")).toBeVisible();
    await expect(page.getByTestId("map-legend-radar-source")).toContainText(
      "RainViewer Live"
    );
    await page.getByTestId("toggle-layer-radar").click();
    await expect(page.getByTestId("map-legend-section-radar")).toHaveCount(0);
    await page.getByTestId("toggle-layer-radar").click();
    await expect(page.getByTestId("map-legend-section-radar")).toBeVisible();

    // Bagian E: Batas Wilayah, Hidrologi, & Aset Muhammadiyah
    const secE = page.getByTestId("map-legend-section-boundaries");
    await expect(secE).toContainText("Batas Kabupaten/Kota");
    await expect(secE).toContainText("Batas Kalurahan");
    await expect(secE).toContainText("Sungai Utama");
    await expect(secE).toContainText("Poskor");
    await expect(secE).toContainText("Posyan");
    await expect(secE).toContainText("RS PKU / AUM");
    await expect(secE).toContainText("Garis Rute QRD");

    // Audit aksesibilitas & rasio kontras WCAG 2.1 AA (>= 4.5:1) nyata di browser pada seluruh elemen MapLegend
    const a11yAudit = await page.evaluate(() => {
      const colorCanvas = document.createElement("canvas");
      colorCanvas.width = 1;
      colorCanvas.height = 1;
      const colorCtx = colorCanvas.getContext("2d", { willReadFrequently: true });

      // Resolusi seluruh sintaks CSS Color 4 (oklch, oklab, color-mix, rgb, rgba) menjadi RGBA sRGB nyata
      function resolveCssColor(str: string): [number, number, number, number] {
        if (!colorCtx || !str || str === "transparent") return [0, 0, 0, 0];
        colorCtx.clearRect(0, 0, 1, 1);
        colorCtx.fillStyle = "rgba(0,0,0,0)";
        colorCtx.fillStyle = str;
        colorCtx.fillRect(0, 0, 1, 1);
        const d = colorCtx.getImageData(0, 0, 1, 1).data;
        return [d[0], d[1], d[2], d[3] / 255];
      }
      function blend(
        fg: [number, number, number, number],
        bg: [number, number, number]
      ): [number, number, number] {
        const a = fg[3];
        return [
          Math.round(fg[0] * a + bg[0] * (1 - a)),
          Math.round(fg[1] * a + bg[1] * (1 - a)),
          Math.round(fg[2] * a + bg[2] * (1 - a)),
        ];
      }
      function effectiveBg(el: Element): [number, number, number] {
        const stack: [number, number, number, number][] = [];
        let cur: Element | null = el;
        while (cur) {
          const bg = resolveCssColor(window.getComputedStyle(cur).backgroundColor);
          if (bg[3] > 0) stack.push(bg);
          if (bg[3] >= 0.99) break;
          cur = cur.parentElement;
        }
        let color: [number, number, number] = [255, 255, 255];
        for (let i = stack.length - 1; i >= 0; i -= 1) {
          color = blend(stack[i], color);
        }
        return color;
      }
      function lum(rgb: [number, number, number]): number {
        const f = (v: number) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
      }
      function contrast(
        fg: [number, number, number],
        bg: [number, number, number]
      ): number {
        const l1 = lum(fg);
        const l2 = lum(bg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      }

      const root = document.querySelector('[data-testid="map-legend-root"]');
      if (!root) {
        return {
          contrastViolations: ["map-legend-root tidak ditemukan"],
          ariaViolations: [],
        };
      }

      const contrastViolations: string[] = [];
      const ariaViolations: string[] = [];

      const toggle = root.querySelector('[data-testid="map-legend-toggle-btn"]');
      const controlsId = toggle?.getAttribute("aria-controls");
      if (!controlsId || !document.getElementById(controlsId)) {
        ariaViolations.push("aria-controls tidak menunjuk ke elemen panel aktif");
      }

      for (const btn of Array.from(root.querySelectorAll("button"))) {
        const label =
          btn.textContent?.trim() || btn.getAttribute("aria-label")?.trim();
        if (!label) {
          ariaViolations.push("Tombol tanpa nama aksesibel ditemukan di MapLegend");
        }
      }

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const text = node.textContent?.trim() ?? "";
        const parent = node.parentElement;
        if (text.length > 0 && parent && parent.getAttribute("aria-hidden") !== "true") {
          const style = window.getComputedStyle(parent);
          const bg = effectiveBg(parent);
          const fgRgba = resolveCssColor(style.color);
          const fg = blend(fgRgba, bg);
          const ratio = contrast(fg, bg);
          if (ratio < 4.5) {
            contrastViolations.push(
              `"${text.slice(0, 32)}" ratio=${ratio.toFixed(2)} fg=rgb(${fg.join(",")}) bg=rgb(${bg.join(",")})`
            );
          }
        }
        node = walker.nextNode();
      }

      return { contrastViolations, ariaViolations };
    });

    expect(
      a11yAudit.contrastViolations,
      `Pelanggaran kontras WCAG AA (< 4.5:1): ${a11yAudit.contrastViolations.join(" | ")}`
    ).toEqual([]);
    expect(
      a11yAudit.ariaViolations,
      `Pelanggaran ARIA: ${a11yAudit.ariaViolations.join(" | ")}`
    ).toEqual([]);

    // Tutup via tombol ×
    await page.getByTestId("map-legend-close-btn").click();
    await expect(panel).toHaveCount(0);
    await expect(toggleBtn).toHaveAttribute("aria-expanded", "false");

    // Buka lalu tutup via tombol Escape
    await toggleBtn.click();
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(toggleBtn).toHaveAttribute("aria-expanded", "false");

    // Buka lalu tutup via klik ulang tombol "Legenda"
    await toggleBtn.click();
    await expect(panel).toBeVisible();
    await toggleBtn.click();
    await expect(panel).toHaveCount(0);
    await expect(toggleBtn).toHaveAttribute("aria-expanded", "false");

    // Beralih ke Mode Simulasi -> isi Bagian C & D otomatis sinkron, tidak menabrak Command Drawer
    await page.getByTestId("mode-switch-simulasi").click();
    await expect(page.getByTestId("banner-simulation-mode")).toBeVisible();
    await expect(page.getByTestId("incident-card-sim_banjir_kali_code")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId("incident-card-sim_banjir_kali_code").click();
    await expect(page.getByTestId("command-drawer")).toBeVisible();

    await toggleBtn.click();
    await expect(panel).toBeVisible();
    await expect(page.getByTestId("map-legend-sim-markers")).toBeVisible();
    await expect(page.getByTestId("map-legend-sim-disclaimer")).toContainText(
      "Data Simulasi · Model Konseptual"
    );
    await expect(page.getByTestId("map-legend-radar-source")).toContainText(
      "Sel Hujan Simulasi"
    );

    const openSimPanelBox = await panel.boundingBox();
    const drawerBox = await page.getByTestId("command-drawer").boundingBox();
    expect(openSimPanelBox).not.toBeNull();
    expect(drawerBox).not.toBeNull();
    expect(boxesOverlap(openSimPanelBox!, drawerBox!)).toBe(false);

    // Pastikan /dampak juga memuat MapLegend terlipat default & dapat dibuka rapi
    await page.goto("/dampak?mode=simulation", { waitUntil: "domcontentloaded" });
    const dampakLegendBtn = page.getByTestId("map-legend-toggle-btn").first();
    await expect(dampakLegendBtn).toBeVisible({ timeout: 15_000 });
    await expect(dampakLegendBtn).toHaveAttribute("aria-expanded", "false");
    await dampakLegendBtn.click();
    await expect(page.getByTestId("map-legend-panel").first()).toBeVisible();

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
