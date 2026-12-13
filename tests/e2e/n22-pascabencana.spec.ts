/**
 * N22-2 - E2E hermetik: arsip pascabencana. Simulasi: tutup insiden -> isi AAR (jabatan, bukan nama) -> pemulihan ->
 * arsip + filter -> ekspor; sidik jejak dunia tidak berubah. Live: tulis tanpa sesi ditolak 401; halaman a11y dan 390 px.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const DEMO = { "x-mdis-role": "operator_diy" };

async function fingerprint(request: import("@playwright/test").APIRequestContext): Promise<string> {
  return ((await (await request.get("/api/v1/world/fingerprint")).json()) as { fingerprint: string }).fingerprint;
}

test.describe("N22-2 - fase pascabencana", () => {
  test.beforeAll(async ({ request }) => {
    const reset = await request.post("/api/v1/world/reset", { headers: DEMO, data: { seed: 2026 } });
    expect(reset.ok()).toBe(true);
    const adv = await request.post("/api/v1/world/advance", { headers: DEMO, data: { to: "22:00" } });
    expect(adv.ok()).toBe(true);
  });

  test("1. Simulasi: tutup insiden, AAR berjabatan, pemulihan, arsip, filter, ekspor; sidik jejak tetap", async ({ page, request }) => {
    const before = await fingerprint(request);
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/arsip", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("arsip-page")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("arsip-mode-badge")).toHaveText("SIMULASI");

    const first = page.locator('[data-testid^="btn-open-"]').first();
    await expect(first).toBeVisible();
    const testId = (await first.getAttribute("data-testid")) ?? "";
    const incidentId = testId.replace("btn-open-", "");
    await first.click();
    await expect(page.getByTestId("arsip-message")).toContainText("dibuka");
    await expect(page.getByTestId("arsip-list").locator("li")).toHaveCount(1);

    // Klik tautan dapat hilang bila daftar dirender ulang (muat ulang setelah "buka ruang kerja") di antara tekan dan lepas
    // tetikus pada beban penuh (terlihat di `verify` N24-3, tidak terulang terisolasi 3/3): ulangi klik hanya selama
    // ruang kerja belum tampil; asersi tujuan tetap sama.
    const workspace = page.getByTestId("arsip-workspace");
    await expect(async () => {
      if (!(await workspace.isVisible())) await page.getByTestId("arsip-list").getByRole("link").first().click({ timeout: 8_000 });
      await expect(workspace).toBeVisible({ timeout: 12_000 });
    }).toPass({ timeout: 90_000 });
    await expect(page.getByTestId("workspace-mode-badge")).toHaveText("SIMULASI");
    await expect(page.getByText("Internal MDMC (usulan)").first()).toBeVisible();
    await expect(page.getByText(/Belum ada aturan yang disahkan/).first()).toBeVisible();

    await page.getByTestId("aar-planned").fill("Evakuasi selesai dalam 2 jam");
    await page.getByTestId("aar-happened").fill("Evakuasi memakan 3 jam");
    await page.getByTestId("action-text").fill("Perbarui peta jalur evakuasi");
    await page.getByTestId("action-owner").fill("Budi Santoso");
    await page.getByTestId("action-due").fill("2020-01-01");
    await page.getByTestId("btn-add-action").click();
    await page.getByTestId("btn-save-aar").click();
    await expect(page.getByTestId("workspace-message")).toContainText("jabatan");

    await page.getByTestId("aar-actions").locator("button", { hasText: "Hapus" }).click();
    await page.getByTestId("action-text").fill("Perbarui peta jalur evakuasi");
    await page.getByTestId("action-owner").fill("Koordinator Logistik");
    await page.getByTestId("action-due").fill("2020-01-01");
    await page.getByTestId("btn-add-action").click();
    await page.getByTestId("btn-save-aar").click();
    await expect(page.getByTestId("workspace-message")).toContainText("AAR disimpan");
    await expect(page.getByTestId("aar-actions")).toContainText("LEWAT TENGGAT");

    await page.getByTestId("recovery-description").fill("Hunian sementara 20 KK");
    await page.getByTestId("btn-save-recovery").click();
    await expect(page.getByTestId("workspace-message")).toContainText("Butir pemulihan disimpan");
    await expect(page.getByTestId("recovery-list")).toContainText("Belum diperkirakan");

    const docx = await request.get(`/api/v1/postdisaster/${incidentId}/export?mode=simulation&format=docx`);
    expect(docx.status()).toBe(200);
    expect(docx.headers()["x-mdis-watermark"]).toMatch(/^DRAF .+ SIMULASI$/);

    await page.goto("/arsip", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("arsip-overdue")).toContainText("Perbarui peta jalur evakuasi");
    await page.getByTestId("arsip-search").fill("zzz-tidak-ada");
    await page.getByTestId("arsip-apply").click();
    await expect(page.getByTestId("arsip-list").locator("li")).toHaveCount(0);

    expect(await fingerprint(request)).toBe(before);
  });

  test("2. Live: tulis tanpa sesi => 401; peran demo tidak cukup", async ({ request }) => {
    const none = await request.post("/api/v1/postdisaster/apa-saja?mode=live");
    expect(none.status()).toBe(401);
    const demo = await request.post("/api/v1/postdisaster/apa-saja?mode=live", { headers: DEMO });
    expect(demo.status()).toBe(401);
    const list = await request.get("/api/v1/postdisaster?mode=live");
    expect(list.status()).toBe(200);
    expect(await list.json()).toMatchObject({ ok: true, dataLabel: "LIVE", archive: [] });
  });

  test("3. a11y dasar dan tanpa guliran horizontal pada 390 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/arsip", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("arsip-page")).toBeVisible({ timeout: 45_000 });
    // Halaman ini sendiri tidak boleh meluap (guliran horizontal dokumen akibat Navbar adalah utang N24-2 yang sudah tercatat).
    const overflow = await page.getByTestId("arsip-page").evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > window.innerWidth + 1);
    expect(overflow).toBe(false);
    const results = await new AxeBuilder({ page }).include('[data-testid="arsip-page"]').withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
  });
});