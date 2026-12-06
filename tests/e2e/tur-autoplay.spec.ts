import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

test.describe("S-11 Tur Autoplay 20 Bab — 0 Console Error & fallbacks === 0", () => {
  test("menjalankan otomatis Bab 1 sampai Bab 20 hingga Ringkasan 22:00 tanpa error konsol dan fallbacks === 0", async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.goto("/tur?autoplay=1&dwellMs=180", {
      waitUntil: "domcontentloaded",
    });

    await expect(page.getByTestId("tour-player-root")).toBeVisible();
    await expect(page.getByTestId("tour-player-grid")).toBeVisible();

    // Tunggu seluruh 20 bab selesai diputar otomatis hingga layar Ringkasan 22:00
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible({
      timeout: 150_000,
    });

    // Pastikan 0 fallback di seluruh 20 bab + sub-langkah
    await expect(page.getByTestId("tour-fallbacks-count")).toHaveText("0");
    const metrics = await page.evaluate(() => window.__MDIS_TOUR_METRICS__);
    expect(metrics?.fallbacks).toBe(0);
    expect(metrics?.completedSteps).toBeGreaterThanOrEqual(21); // 20 bab + sub-langkah Bab 3

    // Pastikan seluruh 14 modul konstelasi menyala & 20/20 bab selesai
    await expect(page.getByTestId("tour-constellation-lit-count")).toContainText(
      "14 / 14"
    );
    await expect(page.getByTestId("summary-chapters-completed")).toHaveText(
      "20 / 20"
    );

    // Fingerprint akhir konsisten dengan API /api/v1/world/fingerprint
    const summaryFp = (
      await page.getByTestId("summary-fingerprint").innerText()
    ).trim();
    expect(summaryFp).toMatch(/^[a-f0-9]{64}$/);

    const fpRes = await request.get("/api/v1/world/fingerprint");
    expect(fpRes.ok()).toBe(true);
    const fpBody = (await fpRes.json()) as { fingerprint: string };
    expect(summaryFp).toBe(fpBody.fingerprint);

    // Verifikasi tombol unduh PDF 2 halaman di Summary.tsx menghasilkan PDF tepat 2 halaman
    const pdfHref = await page
      .getByTestId("summary-pdf-download-btn")
      .getAttribute("href");
    expect(pdfHref).toBe("/api/v1/docs/export?type=ringkasan_hari&format=pdf");

    const pdfRes = await request.get(pdfHref!);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toBe("application/pdf");
    expect(pdfRes.headers()["x-mdis-watermark"]).toMatch(/DRAF.*SIMULASI/);
    const pdfDoc = await PDFDocument.load(await pdfRes.body());
    expect(pdfDoc.getPageCount()).toBe(2);
    expect(pdfDoc.getTitle()).toContain("DRAF · SIMULASI");

    // 0 console error & 0 uncaught page error
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual(
      []
    );
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
