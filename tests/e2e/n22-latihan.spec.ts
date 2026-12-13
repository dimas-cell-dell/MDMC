/**
 * N22-3 - E2E hermetik: Mode Latihan tabletop. Simulasi: mulai -> keputusan benar -> instruksi atas nama MDMC ditolak
 * (pesan baku) -> selesai -> lembar penilaian + laporan; sidik jejak dunia tidak berubah. Live: hanya pemberitahuan.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const DEMO = { "x-mdis-role": "operator_diy" };

async function fingerprint(request: import("@playwright/test").APIRequestContext): Promise<string> {
  return ((await (await request.get("/api/v1/world/fingerprint")).json()) as { fingerprint: string }).fingerprint;
}

test.describe("N22-3 - Mode Latihan", () => {
  test.beforeAll(async ({ request }) => {
    expect((await request.post("/api/v1/world/reset", { headers: DEMO, data: { seed: 2026 } })).ok()).toBe(true);
    expect((await request.post("/api/v1/world/advance", { headers: DEMO, data: { to: "22:00" } })).ok()).toBe(true);
  });

  test("1. Simulasi: alur latihan, pelanggaran instruksi ditolak, skor dan laporan; sidik jejak tetap", async ({ page, request }) => {
    const before = await fingerprint(request);
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/latihan", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("latihan-setup")).toBeVisible({ timeout: 45_000 });
    await page.getByTestId("latihan-start").click();
    await expect(page.getByTestId("latihan-run")).toBeVisible();
    await expect(page.getByTestId("latihan-clock")).toContainText("T+0 menit");

    // Inject 0: Kelas Respons (kunci jawaban tidak tampil di antarmuka sebelum selesai).
    await expect(page.getByTestId("inject-0")).toContainText("Internal MDMC (usulan)");
    await page.getByTestId("rule-toggle-0").click();
    await expect(page.getByText(/Belum ada aturan yang disahkan|DISAHKAN/).first()).toBeVisible();
    await page.getByTestId("inject-0").getByRole("radio").first().check();
    await page.getByTestId("decide-0").click();
    await expect(page.getByTestId("latihan-message")).toContainText("Keputusan dicatat");

    // Inject 1: pilih Instruksi atas nama MDMC => ditolak dengan pesan baku.
    await page.getByTestId("latihan-advance").click();
    await expect(page.getByTestId("inject-1")).toBeVisible();
    await page.getByLabel(/Terbitkan Instruksi atas nama MDMC/).check();
    await page.getByTestId("decide-1").click();
    await expect(page.getByTestId("latihan-message")).toContainText("Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)");

    await page.getByTestId("latihan-finish").click();
    await expect(page.getByTestId("latihan-scorecard")).toBeVisible();
    await expect(page.getByTestId("latihan-score")).toContainText("/ 100");
    await expect(page.getByTestId("latihan-scorecard")).toContainText("Pelanggaran aturan: 1");
    await expect(page.getByTestId("inject-1")).toContainText("(melanggar aturan)");

    const pdfHref = (await page.getByTestId("latihan-report-pdf").getAttribute("href")) ?? "";
    const pdf = await request.get(pdfHref);
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()["x-mdis-watermark"]).toMatch(/^DRAF .+ SIMULASI$/);

    expect(await fingerprint(request)).toBe(before);
  });

  test("2. Live: hanya pemberitahuan dan tombol beralih; API latihan tetap Simulasi", async ({ page, request }) => {
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "live"));
    await page.goto("/latihan", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("latihan-live-notice")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("latihan-setup")).toHaveCount(0);
    const list = await request.get("/api/v1/exercise");
    expect(await list.json()).toMatchObject({ ok: true, mode: "simulation", dataLabel: "SIMULASI" });
  });

  test("3. a11y dasar dan tanpa luapan halaman pada 390 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/latihan", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("latihan-page")).toBeVisible({ timeout: 45_000 });
    const overflow = await page.getByTestId("latihan-page").evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > window.innerWidth + 1);
    expect(overflow).toBe(false);
    const results = await new AxeBuilder({ page }).include('[data-testid="latihan-page"]').withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
  });
});