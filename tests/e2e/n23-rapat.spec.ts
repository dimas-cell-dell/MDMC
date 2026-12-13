/**
 * N23-2 - E2E hermetik: /rapat. Simulasi: skrip contoh -> ekstraksi (semua butir USULAN) -> pengesahan oleh Pimpinan PWM
 * (banner demo) -> tampil di Briefing dan bagian L SITREP -> Koordinasi (bukan instruksi) oleh operator MDMC -> ekspor
 * berwatermark. Tempel teks instruksi atas nama MDMC => butir ditolak dengan pesan persis. Live: label LIVE, tanpa skrip contoh.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const DEMO = { "x-mdis-role": "operator_diy" };

async function fingerprint(request: import("@playwright/test").APIRequestContext): Promise<string> {
  return ((await (await request.get("/api/v1/world/fingerprint")).json()) as { fingerprint: string }).fingerprint;
}

test.describe("N23-2 - Rapat Harian", () => {
  test.beforeAll(async ({ request }) => {
    expect((await request.post("/api/v1/world/reset", { headers: DEMO, data: { seed: 2026 } })).ok()).toBe(true);
    expect((await request.post("/api/v1/world/advance", { headers: DEMO, data: { to: "22:00" } })).ok()).toBe(true);
  });

  test("1. Simulasi: skrip contoh -> ekstraksi USULAN -> sahkan -> Briefing -> Koordinasi -> ekspor; sidik jejak tetap", async ({ page, request }) => {
    const before = await fingerprint(request);
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/rapat?role=pimpinan_pwm", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("rapat-page")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("meeting-mode-badge")).toHaveText("SIMULASI");

    await page.getByTestId("meeting-fill-sample").click();
    await expect(page.getByTestId("meeting-text")).not.toBeEmpty();
    await page.getByTestId("meeting-extract").click();
    await expect(page.getByTestId("meeting-items")).toBeVisible({ timeout: 20_000 });
    const items = page.locator('[data-testid^="meeting-item-"]');
    expect(await items.count()).toBeGreaterThanOrEqual(8);
    const statuses = await items.evaluateAll((els) => els.map((el) => el.getAttribute("data-status")));
    expect(statuses.every((s) => s === "USULAN")).toBe(true);
    await expect(page.getByTestId("meeting-ratify-banner")).toContainText("Pengesahan demo, bukan pengesahan resmi MDMC");
    await expect(page.getByTestId("meeting-skipped")).toBeVisible();

    const action = page.locator('[data-testid^="meeting-item-"][data-type="tindak_lanjut"]').first();
    const actionText = ((await action.locator("p.text-sm").first().textContent()) ?? "").trim();
    expect(actionText.length).toBeGreaterThan(10);
    await action.getByRole("button", { name: /Sahkan/ }).click();
    await expect(action).toHaveAttribute("data-status", "DISAHKAN", { timeout: 20_000 });

    const disposition = page.locator('[data-testid^="meeting-item-"][data-type="disposisi"]').first();
    await disposition.getByRole("button", { name: /Sahkan/ }).click();
    await expect(disposition).toHaveAttribute("data-status", "DISAHKAN", { timeout: 20_000 });

    await action.getByRole("button", { name: "Dasar aturan" }).click();
    await expect(action.getByTestId("dasar-aturan-panel")).toBeVisible();
    await expect(page.getByTestId("meeting-rule-basis").getByTestId("dasar-aturan-panel")).toBeVisible();

    const docx = await request.get(await page.getByTestId("meeting-export-docx").getAttribute("href") as string);
    expect(docx.status()).toBe(200);
    expect(decodeURIComponent(docx.headers()["x-mdis-watermark"] ?? "")).toMatch(/DRAF\s.*SIMULASI/);
    expect((await (await request.get(await page.getByTestId("meeting-export-pdf").getAttribute("href") as string)).body()).subarray(0, 5).toString()).toBe("%PDF-");

    // Briefing menampilkan tindak lanjut yang SUDAH disahkan.
    await page.goto("/briefing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("briefing-item-tindak-lanjut-rapat")).toContainText(actionText.slice(0, 40), { timeout: 45_000 });

    // SITREP bagian L memuat tindak lanjut yang disahkan.
    expect(await fingerprint(request)).toBe(before);
    const sitrep = await request.post("/api/v1/sitrep", { headers: DEMO, data: {} });
    expect(sitrep.ok()).toBe(true);
    const sitrepBody = (await sitrep.json()) as { sitrep: { sections: { code: string; body: string }[] } };
    expect(sitrepBody.sitrep.sections.find((s) => s.code === "L")?.body).toContain(actionText.slice(0, 40));

    // Koordinasi oleh operator MDMC (bukan Pimpinan): disposisi yang sudah disahkan.
    await page.goto("/rapat?role=operator_diy", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("meeting-list")).toBeVisible({ timeout: 45_000 });
    await page.getByTestId("meeting-list").getByRole("button").first().click();
    const ratifiedDisposition = page.locator('[data-testid^="meeting-item-"][data-type="disposisi"][data-status="DISAHKAN"]').first();
    await expect(ratifiedDisposition).toBeVisible({ timeout: 20_000 });
    await ratifiedDisposition.locator('select').selectOption("informasi");
    const basis = ratifiedDisposition.locator('input[placeholder="Sepengetahuan pimpinan setingkat"]');
    await basis.fill("Disetujui pimpinan setingkat pada rapat harian");
    await ratifiedDisposition.getByRole("button", { name: "Kirim sebagai Koordinasi" }).click();
    await expect(page.getByTestId("meeting-message")).toContainText("Koordinasi tercatat terkirim", { timeout: 20_000 });
    await expect(ratifiedDisposition).toContainText("Dikirim sebagai Koordinasi");
  });

  test("2. Teks instruksi atas nama MDMC: butir ditandai, tidak dapat disahkan; pesan persis", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/rapat?role=pimpinan_pwm", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("rapat-page")).toBeVisible({ timeout: 45_000 });
    await page.getByTestId("meeting-text").fill("MDMC memerintahkan PDM Sleman menutup jalur evakuasi.\nPak Budi akan menyiapkan perahu karet.");
    await page.getByTestId("meeting-extract").click();
    await expect(page.getByTestId("meeting-flag-1")).toContainText("Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)", { timeout: 20_000 });
    await expect(page.getByTestId("meeting-ratify-1")).toHaveCount(0);
    await expect(page.getByTestId("meeting-skipped")).toContainText("nama orang");
    await expect(page.getByTestId("meeting-skipped")).not.toContainText("Budi");
  });

  test("3. Live: label LIVE, tanpa skrip contoh; ponsel 390 px tanpa luapan horizontal", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "live"));
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/rapat", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("rapat-page")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("meeting-mode-badge")).toHaveText("LIVE");
    await expect(page.getByTestId("meeting-fill-sample")).toHaveCount(0);
    await expect(page.getByTestId("meeting-text")).toBeVisible();
    const overflow = await page.getByTestId("rapat-page").evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > window.innerWidth + 1);
    expect(overflow).toBe(false);
    const results = await new AxeBuilder({ page }).include('[data-testid="rapat-page"]').withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
  });
});
