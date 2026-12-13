/**
 * N23-1 - E2E hermetik: /briefing. Simulasi: butir bersumber, kolom Internal MDMC (usulan) terpisah dari Status Resmi,
 * Dengarkan + subtitel, Tanya Data (jawaban bersumber dan penolakan jujur); sidik jejak tidak berubah. Live: label LIVE dan
 * bagian tanpa data ditahan. Ponsel 390 px: tanpa luapan, a11y dasar.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const DEMO = { "x-mdis-role": "operator_diy" };

async function fingerprint(request: import("@playwright/test").APIRequestContext): Promise<string> {
  return ((await (await request.get("/api/v1/world/fingerprint")).json()) as { fingerprint: string }).fingerprint;
}

test.describe("N23-1 - Briefing Pagi & Tanya Data", () => {
  test.beforeAll(async ({ request }) => {
    expect((await request.post("/api/v1/world/reset", { headers: DEMO, data: { seed: 2026 } })).ok()).toBe(true);
    expect((await request.post("/api/v1/world/advance", { headers: DEMO, data: { to: "22:00" } })).ok()).toBe(true);
  });

  test("1. Simulasi: butir bersumber, Internal vs Status Resmi, Dengarkan + subtitel, Tanya Data; sidik jejak tetap", async ({ page, request }) => {
    const before = await fingerprint(request);
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/briefing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("briefing-sections")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("briefing-data-label")).toHaveText("SIMULASI");
    await expect(page.getByTestId("briefing-item-kejadian-aktif")).toBeVisible();
    await expect(page.getByTestId("briefing-col-internal")).toContainText("Internal MDMC (usulan)");
    await expect(page.getByTestId("briefing-col-official")).toContainText("Status Resmi");
    await expect(page.getByTestId("briefing-held-cuaca_hidrologi")).toContainText("Mode Live");
    const sourceCounts = await page.locator('[data-testid^="briefing-item-"]').evaluateAll((els) => els.map((el) => el.querySelectorAll('[data-testid="briefing-sources"] a').length));
    expect(sourceCounts.length).toBeGreaterThanOrEqual(6);
    for (const count of sourceCounts) expect(count).toBeGreaterThanOrEqual(1);

    await page.getByTestId("briefing-listen").click();
    await expect(page.getByTestId("briefing-stop")).toBeVisible();
    await expect(page.getByTestId("briefing-subtitle")).not.toBeEmpty();
    await page.getByTestId("briefing-stop").click();
    await expect(page.getByTestId("briefing-listen")).toBeVisible();

    await page.getByTestId("briefing-ask-examples").getByRole("button", { name: "Jumlah terdampak" }).click();
    await expect(page.getByTestId("briefing-ask-answer")).toContainText(/terdampak/i);
    await expect(page.getByTestId("briefing-ask-result").getByTestId("briefing-sources").getByRole("link").first()).toBeVisible();

    await page.getByTestId("briefing-ask-input").fill("Siapa pemenang piala dunia 1990?");
    await page.getByTestId("briefing-ask-submit").click();
    await expect(page.getByTestId("briefing-ask-answer")).toHaveText("Belum dapat dijawab dari data yang ada");
    await expect(page.getByTestId("briefing-ask-result").getByRole("button").first()).toBeVisible();

    await page.getByTestId("briefing-ask-input").fill("Pasal berapa yang membolehkan MDMC menginstruksikan PCM?");
    await page.getByTestId("briefing-ask-submit").click();
    await expect(page.getByTestId("briefing-ask-result")).toContainText("Pustaka Aturan");

    expect(await fingerprint(request)).toBe(before);
  });

  test("2. Live: label LIVE, kalimat jujur, bagian tanpa data ditahan (tanpa jaringan)", async ({ page, request }) => {
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "live"));
    await page.goto("/briefing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("briefing-data-label")).toHaveText("LIVE", { timeout: 45_000 });
    await expect(page.getByTestId("briefing-item-kejadian-aktif")).toBeVisible();
    await expect(page.getByTestId("briefing-held-hoaks")).toBeVisible();
    await expect(page.getByTestId("briefing-sections")).not.toContainText(/NaN|undefined/);
    const api = (await (await request.get("/api/v1/briefing?mode=live")).json()) as { ok: boolean; briefing: { dataLabel: string } };
    expect(api).toMatchObject({ ok: true, briefing: { dataLabel: "LIVE" } });
  });

  test("3. ponsel 390 px: tanpa luapan, a11y dasar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/briefing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("briefing-sections")).toBeVisible({ timeout: 45_000 });
    const overflow = await page.getByTestId("briefing-page").evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > window.innerWidth + 1);
    expect(overflow).toBe(false);
    const results = await new AxeBuilder({ page }).include('[data-testid="briefing-page"]').withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
  });
});