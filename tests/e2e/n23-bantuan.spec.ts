/**
 * N23-4 - E2E hermetik: Palet Perintah (Ctrl+K) penuh papan ketik, izin peran, Tanya Data; Misi Terpandu selesai
 * otomatis dari keadaan nyata + tanda manual yang menetap; Cerita Modul dimainkan mesin DSL tur dan selesai dengan
 * fallbacks === 0 untuk SETIAP modul; Ambil Alih; Mode Live memblokir cerita; ponsel tanpa luapan.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const DEMO = { "x-mdis-role": "operator_diy" };
const STORY_IDS = ["siaga", "aturan", "kelas-respons", "briefing", "rapat", "laporan-warga", "sitrep"] as const;

async function fingerprint(request: import("@playwright/test").APIRequestContext): Promise<string> {
  return ((await (await request.get("/api/v1/world/fingerprint")).json()) as { fingerprint: string }).fingerprint;
}

/** Menunggu React selesai hidrasi (tombol pemicu memiliki props React): tekan tombol sebelum hidrasi hilang tanpa jejak. */
async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="palette-open-btn"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  }, undefined, { timeout: 45_000 });
}
async function simulation(page: Page): Promise<void> {
  await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
}

test.describe("N23-4 - Pemandu Modul", () => {
  test.beforeAll(async ({ request }) => {
    expect((await request.post("/api/v1/world/reset", { headers: DEMO, data: { seed: 2026 } })).ok()).toBe(true);
    expect((await request.post("/api/v1/world/advance", { headers: DEMO, data: { to: "22:00" } })).ok()).toBe(true);
  });

  test.afterAll(async ({ request }) => {
    await request.post("/api/v1/world/reset", { headers: DEMO, data: { seed: 2026 } });
    await request.post("/api/v1/world/advance", { headers: DEMO, data: { to: "22:00" } });
    const view = (await (await request.get("/api/v1/citizen-reports?mode=simulation")).json()) as { tickets: Array<{ id: string }> };
    expect(view.tickets.every((t) => t.id.startsWith("cr_sim_"))).toBe(true);
  });

  test("1. Palet: Ctrl+K, panah, Enter, Esc + fokus kembali, perangkap fokus, tombol pemicu", async ({ page }) => {
    await simulation(page);
    await page.goto("/rapat?role=operator_diy", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("rapat-page")).toBeVisible({ timeout: 45_000 });
    await hydrated(page);

    // Esc menutup dan fokus kembali ke pemicu semula.
    await page.getByTestId("palette-open-btn").focus();
    await page.keyboard.press("Control+K");
    await expect(page.getByTestId("command-palette")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("palette-input")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("command-palette")).toHaveCount(0);
    await expect(page.getByTestId("palette-open-btn")).toBeFocused();

    // Tombol pemicu membuka dialog; perangkap fokus berputar antara kolom dan tombol tutup.
    await page.getByTestId("palette-open-btn").click();
    await expect(page.getByTestId("palette-input")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("palette-close")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("palette-input")).toBeFocused();

    // Pencarian fuzzy + panah + Enter membuka halaman.
    await page.getByTestId("palette-input").fill("buka peta radar");
    await expect(page.getByTestId("palette-option-aksi-radar")).toHaveAttribute("aria-selected", "true");
    await page.getByTestId("palette-input").fill("sitrep");
    const options = page.locator('[data-testid^="palette-option-"]');
    expect(await options.count()).toBeGreaterThanOrEqual(2);
    await page.keyboard.press("ArrowDown");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowUp");
    await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/sitrep/, { timeout: 30_000 });
    await expect(page.getByTestId("command-palette")).toHaveCount(0);

    // Ctrl+K yang sama menutup kembali saat terbuka.
    await page.keyboard.press("Control+K");
    await expect(page.getByTestId("command-palette")).toBeVisible();
    await page.keyboard.press("Control+K");
    await expect(page.getByTestId("command-palette")).toHaveCount(0);
  });

  test("2. Palet dibatasi izin peran dan Tanya Data menjawab dari data bersumber", async ({ page, request }) => {
    const before = await fingerprint(request);
    await simulation(page);
    await page.goto("/rapat?role=relawan_sleman", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("rapat-page")).toBeVisible({ timeout: 45_000 });
    await hydrated(page);
    await page.keyboard.press("Control+K");
    await page.getByTestId("palette-input").fill("sahkan aturan");
    await expect(page.getByTestId("palette-option-aksi-sahkan-aturan")).toHaveCount(0);
    await page.getByTestId("palette-input").fill("kirim koordinasi");
    await expect(page.getByTestId("palette-option-aksi-koordinasi")).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.goto("/rapat?role=pimpinan_pwm", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("rapat-page")).toBeVisible({ timeout: 45_000 });
    await hydrated(page);
    await page.keyboard.press("Control+K");
    await page.getByTestId("palette-input").fill("sahkan aturan");
    await expect(page.getByTestId("palette-option-aksi-sahkan-aturan")).toBeVisible();

    // Tanya Data: pertanyaan bebas menjadi opsi terakhir; Enter menjawab baca-saja dengan sumber.
    await page.getByTestId("palette-input").fill("Apa Kelas Respons saat ini dan alasannya?");
    const ask = page.getByTestId("palette-option-tanya");
    await expect(ask).toBeVisible();
    await ask.click();
    await expect(page.getByTestId("palette-ask-answer")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("palette-ask-answer")).not.toContainText(/undefined|NaN/);
    expect(await fingerprint(request)).toBe(before);
  });

  test("3. Misi Terpandu: otomatis dari kunjungan dan keadaan nyata; tanda manual menetap; tidak memblokir", async ({ page, request }) => {
    await simulation(page);
    await page.goto("/bantuan?role=operator_diy", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("bantuan-page")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("guide-mode-badge")).toHaveText("SIMULASI");
    await expect(page.getByTestId("mission-warga-2")).toHaveAttribute("data-done", "false");
    await expect(page.getByTestId("mission-rapat-1")).toHaveAttribute("data-done", "false");

    // Kunjungan terdeteksi otomatis.
    await page.goto("/rapat?role=operator_diy", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("rapat-page")).toBeVisible({ timeout: 45_000 });
    await page.goto("/bantuan?role=operator_diy", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("mission-rapat-1")).toHaveAttribute("data-done", "true", { timeout: 20_000 });
    await expect(page.getByTestId("mission-rapat-1-status")).toContainText("otomatis");

    // Keadaan nyata: skrip uji mengirim satu laporan warga (Simulasi) -> misi selesai tanpa klik manual.
    const sent = await request.post("/api/v1/citizen-reports?mode=simulation", {
      data: { hazard: "banjir", detailText: "Air naik di gang uji.", placeLabel: "Gang Uji", consent: true, deviceId: "perangkat-e2e-bantuan-1", clientRef: "ref-e2e-bantuan-0001", inputMode: "ketik" },
    });
    expect(sent.status()).toBe(201);
    await page.getByTestId("guide-refresh").click();
    await expect(page.getByTestId("mission-warga-2")).toHaveAttribute("data-done", "true", { timeout: 20_000 });
    await expect(page.getByTestId("mission-warga-2-status")).toContainText("otomatis");

    // Tanda manual menetap setelah muat ulang dan dapat dibatalkan.
    await page.getByTestId("mission-toggle-radar-2").click();
    await expect(page.getByTestId("mission-radar-2")).toHaveAttribute("data-done", "true");
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("mission-radar-2")).toHaveAttribute("data-done", "true", { timeout: 20_000 });
    await page.getByTestId("mission-toggle-radar-2").click();
    await expect(page.getByTestId("mission-radar-2")).toHaveAttribute("data-done", "false");

    // Kemajuan modul terlihat.
    await expect(page.getByTestId("guide-progress-warga")).toHaveAttribute("data-done", /[1-9]/);
    // Tidak memblokir: halaman modul tetap dapat dibuka dari tautan misi.
    await page.getByTestId("mission-rapat-1").getByRole("link").click();
    await expect(page).toHaveURL(/\/rapat/, { timeout: 30_000 });
  });

  test("4. Cerita Modul: setiap modul dimainkan mesin DSL tur sampai selesai dengan fallbacks === 0", async ({ page, request }) => {
    test.setTimeout(420_000);
    const before = await fingerprint(request);
    const consoleErrors: string[] = [];
    page.on("pageerror", (error) => consoleErrors.push(error.message));
    await simulation(page);
    await page.goto("/bantuan?role=operator_diy", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("story-list")).toBeVisible({ timeout: 45_000 });

    for (const id of STORY_IDS) {
      await page.getByTestId(`story-play-${id}`).click();
      await expect(page.getByTestId("story-player")).toHaveAttribute("data-story", id);
      await page.getByTestId("story-rate-16").click();
      await expect(page.getByTestId("story-done")).toBeVisible({ timeout: 120_000 });
      const log = await page.getByTestId("story-fallback-log").allTextContents().catch(() => []);
      expect(log, `fallback ${id}`).toEqual([]);
      await expect(page.getByTestId("story-done")).toHaveAttribute("data-fallbacks", "0");
      await expect(page.getByTestId("story-fallbacks")).toHaveText("0");
      await page.getByTestId("story-close").click();
      await expect(page.getByTestId("story-player")).toHaveCount(0);
    }
    expect(consoleErrors).toEqual([]);
    expect(await fingerprint(request)).toBe(before);
  });

  test("5. Ambil Alih pada cerita dan jeda/lanjut tidak memutus pemutar", async ({ page }) => {
    await simulation(page);
    await page.goto("/bantuan?role=operator_diy", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("story-list")).toBeVisible({ timeout: 45_000 });
    await page.getByTestId("story-play-siaga").click();
    await expect(page.getByTestId("tour-takeover-btn")).toBeVisible({ timeout: 45_000 });
    await page.getByTestId("tour-takeover-btn").click();
    await expect(page.getByTestId("tour-takeover-banner")).toBeVisible();
    await page.getByTestId("tour-resume-btn").click();
    await expect(page.getByTestId("tour-takeover-banner")).toHaveCount(0);
    await page.getByTestId("story-pause").click();
    await expect(page.getByTestId("story-pause")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("story-pause").click();
    await expect(page.getByTestId("story-pause")).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("tour-open-full-route")).toHaveAttribute("href", /\/siaga/);
    await page.getByTestId("story-close").click();
    await expect(page.getByTestId("story-player")).toHaveCount(0);
  });

  test("6. Live: Cerita Modul diblokir sampai Simulasi diaktifkan; ponsel 390 px tanpa luapan + axe", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "live"));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/bantuan", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("bantuan-page")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("guide-mode-badge")).toHaveText("LIVE");
    await expect(page.getByTestId("story-live-guard")).toBeVisible();
    await expect(page.getByTestId("story-list")).toHaveCount(0);
    const overflow = await page.getByTestId("bantuan-page").evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > window.innerWidth + 1);
    expect(overflow).toBe(false);
    const results = await new AxeBuilder({ page }).include('[data-testid="bantuan-page"]').withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
    await page.getByTestId("story-activate-sim").click();
    await expect(page.getByTestId("story-list")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("guide-mode-badge")).toHaveText("SIMULASI");
  });
});
