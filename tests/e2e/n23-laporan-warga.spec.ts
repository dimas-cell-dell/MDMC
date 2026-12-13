/**
 * N23-3 - E2E hermetik ponsel (390x844): /laporan-warga. Simulasi: laporan teks + foto ilustrasi uji (online) -> tiket
 * `Belum diverifikasi`; laporan luring -> antrean -> sinkron saat tersambung; persetujuan wajib; himpunan turunan membentuk
 * klaster dengan USULAN ground check (bukan konfirmasi); tanpa luapan horizontal; axe; sidik jejak tetap; baris uji dibersihkan.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const DEMO = { "x-mdis-role": "operator_diy" };
// PNG 1x1 (foto ilustrasi uji; bukan foto nyata/orang).
const TEST_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function fingerprint(request: import("@playwright/test").APIRequestContext): Promise<string> {
  return ((await (await request.get("/api/v1/world/fingerprint")).json()) as { fingerprint: string }).fingerprint;
}

test.describe("N23-3 - Laporan Warga", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeAll(async ({ request }) => {
    expect((await request.post("/api/v1/world/reset", { headers: DEMO, data: { seed: 2026 } })).ok()).toBe(true);
    expect((await request.post("/api/v1/world/advance", { headers: DEMO, data: { to: "22:00" } })).ok()).toBe(true);
  });

  test.afterAll(async ({ request }) => {
    // Bersihkan baris uji: reset dunia menghapus sim_citizen_report.
    await request.post("/api/v1/world/reset", { headers: DEMO, data: { seed: 2026 } });
    await request.post("/api/v1/world/advance", { headers: DEMO, data: { to: "22:00" } });
    const view = (await (await request.get("/api/v1/citizen-reports?mode=simulation")).json()) as { tickets: Array<{ id: string }> };
    expect(view.tickets.every((t) => t.id.startsWith("cr_sim_"))).toBe(true);
  });

  test("1. Teks + foto uji online => tiket Belum diverifikasi; persetujuan wajib; sidik jejak tetap", async ({ page, request }) => {
    const before = await fingerprint(request);
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/laporan-warga?role=operator_diy", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("laporan-warga-page")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("citizen-mode-badge")).toHaveText("SIMULASI");

    await page.getByTestId("citizen-hazard").selectOption("banjir");
    await page.getByTestId("citizen-place").fill("Tepi Kali Code Jetis");
    await page.getByTestId("citizen-kabupaten").fill("Kota Yogyakarta");
    await page.getByTestId("citizen-detail").fill("Air meluap setinggi lutut orang dewasa di gang tepi sungai.");
    await page.getByTestId("citizen-photo").setInputFiles({ name: "uji.png", mimeType: "image/png", buffer: TEST_PNG });
    await expect(page.getByTestId("citizen-photo-preview")).toBeVisible({ timeout: 10_000 });

    // Tanpa persetujuan => ditolak di klien, tidak ada tiket.
    await page.getByTestId("citizen-submit").click();
    await expect(page.getByTestId("citizen-message")).toContainText("persetujuan", { timeout: 10_000 });

    await page.getByTestId("citizen-consent").check();
    await page.getByTestId("citizen-submit").click();
    await expect(page.getByTestId("citizen-message")).toContainText("Laporan diterima", { timeout: 20_000 });
    await expect(page.getByTestId("citizen-message")).toContainText(/belum diverifikasi/i);
    const mine = page.locator('[data-testid^="citizen-ticket-TW-"]').first();
    await expect(mine).toContainText("Belum diverifikasi", { timeout: 20_000 });
    await expect(mine).toHaveAttribute("data-status", "BARU");
    // Operator MDMC (berwenang) melihat uraian dan dapat memuat foto yang sudah dibersihkan.
    await expect(mine.locator('[data-testid^="citizen-detail-"]')).toContainText("Air meluap");
    await mine.getByRole("button", { name: "Lihat foto" }).click();
    await expect(mine.getByRole("img", { name: /Foto laporan warga/ })).toBeVisible({ timeout: 10_000 });

    // Himpunan turunan Simulasi: 3 perangkat berbeda => klaster dengan USULAN ground check, bukan konfirmasi.
    await expect(page.getByTestId("citizen-clusters")).toContainText("3 perangkat");
    await expect(page.getByTestId("citizen-clusters")).toContainText("Belum diverifikasi");
    await expect(page.getByTestId("citizen-clusters")).not.toContainText(/terkonfirmasi/i);

    expect(await fingerprint(request)).toBe(before);
  });

  test("2. Luring: laporan masuk antrean lalu terkirim otomatis saat tersambung", async ({ page, context }) => {
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/laporan-warga", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("laporan-warga-page")).toBeVisible({ timeout: 45_000 });
    await page.getByTestId("citizen-detail").waitFor();

    await context.setOffline(true);
    await expect(page.getByTestId("citizen-connection")).toContainText("Luring", { timeout: 10_000 });
    await page.getByTestId("citizen-hazard").selectOption("longsor");
    await page.getByTestId("citizen-place").fill("Tebing Dusun Kalitengah");
    await page.getByTestId("citizen-detail").fill("Tanah di tebing retak dan bergeser setelah hujan deras.");
    await page.getByTestId("citizen-consent").check();
    await page.getByTestId("citizen-submit").click();
    await expect(page.getByTestId("citizen-message")).toContainText("luring", { timeout: 10_000 });
    await expect(page.getByTestId("citizen-queue-count")).toHaveText("1");

    await context.setOffline(false);
    await expect(page.getByTestId("citizen-message")).toContainText("antrean luring berhasil dikirim", { timeout: 30_000 });
    await expect(page.getByTestId("citizen-queue-count")).toHaveText("0");
    await expect(page.getByTestId("citizen-tickets")).toContainText("Longsor", { timeout: 20_000 });
  });

  test("3. Ponsel 390 px: tanpa luapan horizontal pada halaman, axe tanpa pelanggaran serius", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "live"));
    await page.goto("/laporan-warga", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("laporan-warga-page")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("citizen-mode-badge")).toHaveText("LIVE");
    const overflow = await page.getByTestId("laporan-warga-page").evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > window.innerWidth + 1);
    expect(overflow).toBe(false);
    const results = await new AxeBuilder({ page }).include('[data-testid="laporan-warga-page"]').withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
  });
});
