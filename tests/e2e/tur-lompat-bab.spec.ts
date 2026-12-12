import { expect, test } from "@playwright/test";

test.describe("S-11 Lompat Bab Deterministik (/tur/14 -> /tur/1 & Sidik Jejak Identik)", () => {
  test("prepareThrough(n) menghasilkan jam dunia & fingerprint SHA-256 identik saat lompat bab bolak-balik", async ({
    page,
  }) => {
    // 1. Buka langsung /tur/14
    await page.goto("/tur/14?play=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 14 / 20"
    );
    await expect(page.getByTestId("tour-world-clock")).toContainText("13:00");
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();

    const fp14First = (
      await page.getByTestId("tour-fingerprint").innerText()
    ).trim();
    expect(fp14First).toMatch(/^[a-f0-9]{64}$/);

    // 2. Lompat langsung ke /tur/1 -> dunia di-reset ke 05:30 secara deterministik
    await page.goto("/tur/1?play=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 1 / 20"
    );
    await expect(page.getByTestId("tour-world-clock")).toContainText("05:30");
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();

    const fp1First = (
      await page.getByTestId("tour-fingerprint").innerText()
    ).trim();
    expect(fp1First).toMatch(/^[a-f0-9]{64}$/);
    expect(fp1First).not.toBe(fp14First);

    // 3. Buka Laci Bab (L) lalu lompat ke Bab 14 -> fingerprint HARUS identik secara byte
    await page.keyboard.press("l");
    await expect(page.getByTestId("tour-chapter-drawer")).toBeVisible();
    await page.getByTestId("drawer-bab-14").click();

    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 14 / 20"
    );
    await expect(page.getByTestId("tour-world-clock")).toContainText("13:00");
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();

    const fp14Second = (
      await page.getByTestId("tour-fingerprint").innerText()
    ).trim();
    expect(fp14Second).toBe(fp14First);

    // 4. Lompat ke Ringkasan 22:00, lalu kembali ke Bab 1 via Drawer -> fingerprint Bab 1 identik
    await page.keyboard.press("l");
    await page.getByTestId("drawer-summary-btn").click();
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible();
    const fpEndFirst = (
      await page.getByTestId("summary-fingerprint").innerText()
    ).trim();
    expect(fpEndFirst).toMatch(/^[a-f0-9]{64}$/);

    await page.keyboard.press("l");
    await page.getByTestId("drawer-bab-1").click();
    await expect(page.getByTestId("tour-world-clock")).toContainText("05:30");
    // N19-3 (G11): label jam bab dipasang segera, sebelum dunia siap, sehingga jam bukan lagi tanda
    // kesiapan. Panggung Bab 1 baru (sorotan terlihat) menandakan dunia sudah disiapkan ulang.
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();
    const fp1Second = (
      await page.getByTestId("tour-fingerprint").innerText()
    ).trim();
    expect(fp1Second).toBe(fp1First);

    // 5. Lompat kembali ke /tur/ringkasan -> fingerprint 22:00 tetap identik
    await page.goto("/tur/ringkasan", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible();
    const fpEndSecond = (
      await page.getByTestId("summary-fingerprint").innerText()
    ).trim();
    expect(fpEndSecond).toBe(fpEndFirst);

    await expect(page.getByTestId("tour-fallbacks-count")).toHaveText("0");
  });
});
