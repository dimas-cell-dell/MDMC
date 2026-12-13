/**
 * N22-4 - E2E hermetik: halaman /uji-pengguna (persetujuan, tugas berwaktu, SUS 10 butir -> skor) dan ringkasan agregat
 * di /kesiapan-pilot. Jawaban anonim: respons API tidak memuat identitas.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

test.describe("N22-4 - uji pengguna dan SUS", () => {
  test("1. wajib persetujuan; semua jawaban ideal => skor 100; tugas tercatat; agregat tampil di Kesiapan Pilot", async ({ page, request }) => {
    await page.goto("/uji-pengguna", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("uji-pengguna-page")).toBeVisible({ timeout: 45_000 });

    // Tanpa persetujuan dan tanpa jawaban: ditolak di antarmuka.
    await page.getByTestId("uji-submit").click();
    await expect(page.getByTestId("uji-message")).toContainText("persetujuan");

    await page.getByTestId("uji-consent").check();
    await page.getByTestId("uji-group").selectOption("relawan");

    await page.getByTestId("uji-start-t1_cari_banjir").click();
    await page.getByTestId("uji-ok-t1_cari_banjir").click();
    await expect(page.getByTestId("uji-result-t1_cari_banjir")).toContainText("Berhasil dalam");
    await page.getByTestId("uji-start-t3_surat_tugas_qrd").click();
    await page.getByTestId("uji-fail-t3_surat_tugas_qrd").click();
    await expect(page.getByTestId("uji-result-t3_surat_tugas_qrd")).toContainText("Tidak berhasil");

    await page.getByTestId("uji-submit").click();
    await expect(page.getByTestId("uji-message")).toContainText("10 butir");

    for (let i = 0; i < 10; i += 1) {
      await page.getByTestId(`sus-${i}-${i % 2 === 0 ? 5 : 1}`).check();
    }
    await page.getByTestId("uji-submit").click();
    await expect(page.getByTestId("uji-score")).toContainText("100 / 100");

    const agg = (await (await request.get("/api/v1/usability")).json()) as { participants: number; averageSus: number; hardestTask: { taskId: string } | null };
    expect(agg.participants).toBeGreaterThanOrEqual(1);
    expect(agg.hardestTask?.taskId).toBe("t3_surat_tugas_qrd");
    expect(JSON.stringify(agg)).not.toMatch(/@|nama|email/i);

    await page.goto("/kesiapan-pilot", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("pilot-usability-data")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("pilot-usability-hardest")).toContainText("Buat draf Surat Tugas QRD");
  });

  test("2. API menolak kiriman tanpa persetujuan (422)", async ({ request }) => {
    const res = await request.post("/api/v1/usability", { data: { consent: false, group: "relawan", answers: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3], tasks: [] } });
    expect(res.status()).toBe(422);
  });

  test("3. a11y dasar dan tanpa luapan halaman pada 390 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/uji-pengguna", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("uji-pengguna-page")).toBeVisible({ timeout: 45_000 });
    const overflow = await page.getByTestId("uji-pengguna-page").evaluate((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > window.innerWidth + 1);
    expect(overflow).toBe(false);
    const results = await new AxeBuilder({ page }).include('[data-testid="uji-pengguna-page"]').withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
  });
});