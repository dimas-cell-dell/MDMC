import { expect, test } from "@playwright/test";

test.describe("S-11 Mode Ambil Alih Layar & Interaksi Langsung (What-If Kelas A)", () => {
  test("presenter dapat mengambil alih layar Bab 15, menjalankan What-If Kelas A non-mutatif, lalu melanjutkan tur", async ({
    page,
  }) => {
    await page.goto("/tur/15?play=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 15 / 20"
    );
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();

    const fpBefore = (
      await page.getByTestId("tour-fingerprint").innerText()
    ).trim();
    expect(fpBefore).toMatch(/^[a-f0-9]{64}$/);

    // Klik Ambil Alih Layar
    await page.getByTestId("tour-takeover-btn").click();
    await expect(page.getByTestId("tour-takeover-banner")).toBeVisible();
    await expect(page.getByTestId("tour-spotlight-box")).toHaveCount(0);

    // Interaksi langsung di dalam iframe nyata (/kelas-respons) -> jalankan What-If Kelas A
    const frame = page.frameLocator('[data-testid="tour-stage-iframe"]');
    await expect(frame.getByTestId("what-if-panel")).toBeVisible();
    await frame.getByTestId("whatif-run-btn").click();
    await expect(frame.getByTestId("whatif-kelas-badge")).toContainText("KELAS A");

    // Pastikan What-If non-mutatif tidak mengubah fingerprint dunia
    const fpAfterWhatIf = (
      await page.getByTestId("tour-fingerprint").innerText()
    ).trim();
    expect(fpAfterWhatIf).toBe(fpBefore);

    // Kembali ke tur otomatis & lanjut ke Bab 16
    await page.getByTestId("tour-resume-btn").click();
    await expect(page.getByTestId("tour-takeover-banner")).toHaveCount(0);

    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 16 / 20"
    );
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();
    await expect(page.getByTestId("tour-fallbacks-count")).toHaveText("0");
  });
});
