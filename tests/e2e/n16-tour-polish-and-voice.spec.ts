import { expect, test } from "@playwright/test";

const FORBIDDEN_TILE_DOMAINS = [
  "basemaps.cartocdn.com",
  "maptiler.com",
  "stadiamaps.com",
  "api.mapbox.com",
  "thunderforest.com",
];

test.describe("Fase N16 — Peta Bebas API Key, Transisi Smooth, Narasi Suara TTS + Subtitle, & Alur 5 Tahap Relawan", () => {
  test("1. Bebas 'API KEY REQUIRED': bab berpeta (/tur/1, /tur/6, /tur/14, /tur/20) & /sitrep bebas URL berbayar dan 0 error tile 401/403", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const forbiddenRequests: string[] = [];
    const tileAuthFailures: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("request", (req) => {
      const url = req.url().toLowerCase();
      for (const domain of FORBIDDEN_TILE_DOMAINS) {
        if (url.includes(domain)) {
          forbiddenRequests.push(req.url());
        }
      }
    });
    page.on("response", (res) => {
      const status = res.status();
      const url = res.url();
      if (
        (status === 401 || status === 403) &&
        /tile|map|arcgis|openstreetmap|gibs|rainviewer/i.test(url)
      ) {
        tileAuthFailures.push(`${status} ${url}`);
      }
    });

    await page.setViewportSize({ width: 1366, height: 768 });

    const routesToCheck = [
      { path: "/tur/1?play=1", expectedText: "BAB 1 / 20" },
      { path: "/tur/6?play=1", expectedText: "BAB 6 / 20" },
      { path: "/tur/14?play=1", expectedText: "BAB 14 / 20" },
      { path: "/tur/20?play=1", expectedText: "BAB 20 / 20" },
    ];

    for (const item of routesToCheck) {
      await page.goto(item.path, { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
        item.expectedText,
        { timeout: 15_000 }
      );
      await page.waitForTimeout(700);
      const bodyText = await page.locator("body").innerText();
      expect(bodyText.toUpperCase()).not.toContain("API KEY REQUIRED");
    }

    // Cek juga /sitrep yang memakai SitrepScrollyMap (basemap dark)
    await page.goto("/sitrep", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sitrep-scrolly-map")).toBeVisible({
      timeout: 15_000,
    });
    await page.waitForTimeout(700);
    const sitrepText = await page.locator("body").innerText();
    expect(sitrepText.toUpperCase()).not.toContain("API KEY REQUIRED");

    expect(
      forbiddenRequests,
      `Permintaan tile ke penyedia ber-API-key terdeteksi: ${forbiddenRequests.join(" | ")}`
    ).toEqual([]);
    expect(
      tileAuthFailures,
      `Error tile 401/403 terdeteksi: ${tileAuthFailures.join(" | ")}`
    ).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. Kontrol Narasi Suara (V), Subtitle Sinkron (CC), & Transisi Obsidian Halus pada /tur/1 -> /tur/2", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/tur/1?play=1", { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 1 / 20"
    );

    // Pastikan tombol Suara Narator (V), Ulangi, Kecepatan, Auto, & Subtitle (CC) tampil
    const voiceBtn = page.getByTestId("tour-voice-toggle");
    const replayVoiceBtn = page.getByTestId("tour-voice-replay");
    const rateSelect = page.getByTestId("tour-voice-rate");
    const subtitleBtn = page.getByTestId("tour-subtitle-toggle");
    const subtitleBar = page.getByTestId("tour-subtitle-bar");
    const subtitleText = page.getByTestId("tour-subtitle-text");

    await expect(voiceBtn).toBeVisible();
    await expect(replayVoiceBtn).toBeVisible();
    await expect(rateSelect).toBeVisible();
    await expect(subtitleBtn).toBeVisible();
    await expect(subtitleBar).toBeVisible();
    await expect(subtitleBar).toHaveAttribute("data-narration-bab", "1");

    // Pastikan teks subtitle Bab 1 sesuai naskah Bab 1 (Merapi / MDIS)
    await expect(subtitleText).toContainText(/Merapi|MDIS|Kali Gendol/i);

    // Uji toggle Suara Narator (ON -> OFF -> ON) tanpa error
    await expect(voiceBtn).toHaveAttribute("aria-pressed", "true");
    await voiceBtn.click();
    await expect(voiceBtn).toHaveAttribute("aria-pressed", "false");
    await voiceBtn.click();
    await expect(voiceBtn).toHaveAttribute("aria-pressed", "true");

    // Uji ubah kecepatan narator 0.9x -> 1.15x -> 1.0x
    await rateSelect.selectOption("0.9");
    await expect(rateSelect).toHaveValue("0.9");
    await rateSelect.selectOption("1.15");
    await expect(rateSelect).toHaveValue("1.15");
    await replayVoiceBtn.click();

    // Uji toggle Subtitle CC (tampil -> sembunyi -> tampil)
    await subtitleBtn.click();
    await expect(subtitleBar).toHaveCount(0);
    await subtitleBtn.click();
    await expect(subtitleBar).toBeVisible();

    // Pastikan Zero-Scroll pada 1366x768 tetap terjaga dengan subtitle aktif
    const dims = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(dims.scrollHeight).toBeLessThanOrEqual(dims.innerHeight + 4);

    // Transisi halus ke Bab 2: tirai obsidian menutup lalu pudar keluar (data-visible="false") & subtitle berpindah ke Bab 2
    await page.getByTestId("tour-segment-2").click();
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 2 / 20"
    );
    await expect(subtitleBar).toHaveAttribute("data-narration-bab", "2");
    await expect(subtitleText).toContainText(/Siaga|BMKG|Status Resmi/i);
    await expect(page.getByTestId("tour-stage-curtain")).toHaveAttribute(
      "data-visible",
      "false",
      { timeout: 10_000 }
    );

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("3. Alur 5 Tahap & Kartu Penjelasan Dinamis pada Simulasi HP Relawan (/tur/6) tetap 100vh zero-scroll", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/tur/6?play=1", { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      "BAB 6 / 20"
    );
    await expect(page.getByTestId("volunteer-mobile-split")).toBeVisible({
      timeout: 15_000,
    });

    // Pastikan seluruh 5 tahap Stepper & Kartu Penjelasan tampil di tahap awal (Tahap 1)
    const stepper = page.getByTestId("volunteer-flow-stepper");
    const explainer = page.getByTestId("volunteer-live-explainer");
    await expect(stepper).toBeVisible();
    await expect(stepper).toHaveAttribute("data-active-stage", "1");
    for (let step = 1; step <= 5; step += 1) {
      await expect(page.getByTestId(`volunteer-flow-step-${step}`)).toBeVisible();
    }
    await expect(page.getByTestId("volunteer-flow-step-1")).toHaveAttribute(
      "data-step-state",
      "active"
    );
    await expect(explainer).toBeVisible();
    await expect(explainer).toContainText("Apa yang terjadi di sistem?");
    await expect(explainer).toContainText("Kirim Laporan");

    // Verifikasi Zero-Scroll pada 1366x768 sebelum aksi
    const dimsBefore = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(dimsBefore.scrollHeight).toBeLessThanOrEqual(dimsBefore.innerHeight + 4);

    // Catat fingerprint sebelum interaksi
    const fpBeforeRes = await request.get("/api/v1/world/fingerprint");
    const fpBefore = ((await fpBeforeRes.json()) as { fingerprint: string }).fingerprint;

    // Aksi 1: Klik Kirim Laporan di HP Relawan kiri -> maju ke Tahap 3 (menunggu Verifikasi Koordinator)
    await page.getByTestId("mobile-submit-report-btn").click();
    await expect(stepper).toHaveAttribute("data-active-stage", "3", {
      timeout: 10_000,
    });
    await expect(page.getByTestId("volunteer-flow-step-1")).toHaveAttribute(
      "data-step-state",
      "done"
    );
    await expect(page.getByTestId("volunteer-flow-step-2")).toHaveAttribute(
      "data-step-state",
      "done"
    );
    await expect(page.getByTestId("volunteer-flow-step-3")).toHaveAttribute(
      "data-step-state",
      "active"
    );
    await expect(explainer).toContainText("Pusdalops MDIS");
    await expect(explainer).toContainText("Verifikasi Koordinator");

    // Aksi 2: Klik Verifikasi Koordinator di panel kanan -> maju progresif 4 -> 5 (Pengerahan QRD & Rute)
    await page.getByTestId("split-verify-coordinator-btn").click();
    await expect(stepper).toHaveAttribute("data-active-stage", "5", {
      timeout: 10_000,
    });
    await expect(page.getByTestId("volunteer-flow-step-4")).toHaveAttribute(
      "data-step-state",
      "done"
    );
    await expect(page.getByTestId("volunteer-flow-step-5")).toHaveAttribute(
      "data-step-state",
      "active"
    );
    await expect(explainer).toContainText("Kelas Respons");
    await expect(explainer).toContainText("QRD");

    // Pastikan tetap Zero-Scroll pada 1366x768 setelah semua reaksi aktif
    const dimsAfter = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(dimsAfter.scrollHeight).toBeLessThanOrEqual(dimsAfter.innerHeight + 4);

    // Fingerprint dunia simulasi tidak boleh berubah
    const fpAfterRes = await request.get("/api/v1/world/fingerprint");
    const fpAfter = ((await fpAfterRes.json()) as { fingerprint: string }).fingerprint;
    expect(fpAfter).toBe(fpBefore);

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
