import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { labelMulaiTur } from "../../src/lib/tour/durasi";
import {
  TOUR_INDEX,
  TOUR_JUDUL_UTAMA,
  TOUR_TOTAL_BAB,
  formatWaktuTitik,
} from "../../src/lib/tour/index";
import { openerEyebrow } from "../../src/lib/tour/opener";

/**
 * N19-2 — Pembuka Sinematik, Poster Bab Dingin, Laci Bab, dan Panggung Terdegradasi.
 * Pembuka dibuka dengan `?mode=simulation` (tur hanya hidup di Mode Simulasi) dan `?static=1`
 * bila animasi tidak relevan. Bab diputar lewat `?play=1` (pemutar langsung, jeda).
 */

const OPENER_URL = "/tur?mode=simulation";

function jumlahKalurahan(): number {
  const raw = fs.readFileSync(
    path.join(process.cwd(), "data", "region", "diy", "kalurahan.geojson"),
    "utf8"
  );
  const parsed = JSON.parse(raw) as { features: unknown[] };
  return parsed.features.length;
}

function watchErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(`[${page.url()}] ${msg.text()}`);
  });
  page.on("pageerror", (err) => {
    pageErrors.push(`[${page.url()}] ${err.message}`);
  });
  return { consoleErrors, pageErrors };
}

async function expectNoHorizontalOverflow(page: Page, testId: string) {
  const dims = await page.getByTestId(testId).evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
  }));
  expect(
    dims.scrollWidth,
    `[${testId}] meluap horizontal: scrollWidth ${dims.scrollWidth} > clientWidth ${dims.clientWidth}`
  ).toBeLessThanOrEqual(dims.clientWidth + 1);
}

async function expectTouchTarget(page: Page, testId: string) {
  const box = await page.getByTestId(testId).boundingBox();
  expect(box, `[${testId}] harus tampak`).not.toBeNull();
  expect(box!.height, `[${testId}] tinggi < 44px`).toBeGreaterThanOrEqual(43.5);
  expect(box!.width, `[${testId}] lebar < 44px`).toBeGreaterThanOrEqual(43.5);
}

test.describe("N19-2 — Pembuka sinematik, poster 20 bab, laci bab, & poster terdegradasi", () => {
  test("1. 20 tautan dingin /tur/1…/tur/20: poster ≤ 1 dtk dari indeks tunggal, tanpa galat dan tanpa panggilan API dunia", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { consoleErrors, pageErrors } = watchErrors(page);
    const worldCalls: string[] = [];
    page.on("request", (req) => {
      const { pathname } = new URL(req.url());
      if (pathname.startsWith("/api/v1/tour/") || pathname.startsWith("/api/v1/world/")) {
        worldCalls.push(`${req.method()} ${pathname}`);
      }
    });

    // Pemanasan: permintaan pertama ke server yang baru hidup memuat modul rute (bukan waktu poster).
    await page.goto("/tur/1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-poster")).toBeVisible();

    const fcpPerBab: number[] = [];
    for (const entry of TOUR_INDEX) {
      const response = await page.goto(`/tur/${entry.bab}`, {
        waitUntil: "domcontentloaded",
      });
      expect(response?.status(), `/tur/${entry.bab} harus HTTP 200`).toBe(200);

      const poster = page.getByTestId("tour-poster");
      await expect(poster).toBeVisible();
      await expect(poster).toHaveAttribute("data-bab", String(entry.bab));
      await expect(page.getByTestId("tour-poster-eyebrow")).toHaveText(
        `Bab ${entry.bab} / ${TOUR_TOTAL_BAB}`
      );
      await expect(page.getByTestId("tour-poster-time")).toHaveText(
        `${formatWaktuTitik(entry.waktu)} WIB`
      );
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.getByTestId("tour-poster-title")).toHaveText(entry.judul);
      await expect(page.getByTestId("tour-poster-play")).toHaveText(`Putar bab ${entry.bab}`);
      await expect(page.getByTestId("tour-poster-restart")).toHaveText("Mulai dari awal");
      await expect(page.getByTestId("tour-poster-exit")).toHaveAttribute(
        "href",
        "/?mode=simulation"
      );
      for (const modulId of entry.modul) {
        await expect(page.getByTestId(`tour-poster-modul-${modulId}`)).toBeVisible();
      }
      await expect(page.getByTestId("tour-poster-narasi")).not.toHaveText("");

      await page.waitForFunction(
        () => performance.getEntriesByName("first-contentful-paint").length > 0,
        undefined,
        { timeout: 5_000 }
      );
      const fcp = await page.evaluate(
        () => performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? -1
      );
      expect(fcp, `/tur/${entry.bab}: FCP tidak terukur`).toBeGreaterThan(0);
      fcpPerBab.push(Math.round(fcp));
    }

    console.log(`[N19-2 poster dingin] FCP per bab (ms): ${fcpPerBab.join(", ")}`);
    expect(
      Math.max(...fcpPerBab),
      `Poster dingin tampil > 1000 ms. FCP per bab (ms): ${fcpPerBab.join(", ")}`
    ).toBeLessThan(1000);

    expect(worldCalls, `Poster dingin tidak boleh memanggil API dunia: ${worldCalls.join(" | ")}`).toEqual(
      []
    );
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. Nomor bab di luar 1–20 (21, 0, abc, 01, -3) dialihkan ke /tur — bukan lagi Ringkasan", async ({
    page,
  }) => {
    for (const raw of ["21", "0", "abc", "01", "-3"]) {
      await page.goto(`/tur/${raw}?mode=simulation&static=1`, {
        waitUntil: "domcontentloaded",
      });
      await expect
        .poll(() => new URL(page.url()).pathname, { message: `/tur/${raw} harus beralih ke /tur` })
        .toBe("/tur");
      await expect(page.getByTestId("tour-opener")).toBeVisible();
      await expect(page.getByTestId("tour-summary-panel")).toHaveCount(0);
    }
  });

  test("3. Pembuka (?static=1): awan titik sebanyak kalurahan, jam 05.30, judul, 'Mulai tur (±N menit)', tanpa animasi", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = watchErrors(page);
    await page.goto(`${OPENER_URL}&static=1`, { waitUntil: "domcontentloaded" });

    const opener = page.getByTestId("tour-opener");
    await expect(opener).toBeVisible();
    await expect(opener).toHaveAttribute("data-static", "true");
    await expect(page.locator("h1")).toHaveText(TOUR_JUDUL_UTAMA);
    await expect(page.getByTestId("tour-opener-eyebrow")).toHaveText(openerEyebrow());
    await expect(page.getByTestId("tour-opener-clock-label")).toHaveText(
      formatWaktuTitik(TOUR_INDEX[0]!.waktu)
    );

    const dots = page.locator('[data-testid="tour-opener-dots"] circle');
    await expect(dots).toHaveCount(jumlahKalurahan());

    const start = page.getByTestId("tour-opener-start");
    await expect(start).toHaveText(labelMulaiTur());
    await expect(start).toBeFocused();
    await expect(page.getByTestId("tour-opener-pick")).toHaveText("Pilih bab");
    await expect(page.getByTestId("tour-opener-exit")).toHaveAttribute("href", "/?mode=simulation");

    const animasiTitik = await dots
      .first()
      .evaluate((el) => window.getComputedStyle(el).animationName);
    expect(animasiTitik, "?static=1 harus langsung ke keadaan akhir tanpa animasi").toBe("none");

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("4. Animasi pembuka hanya opacity/transform, aktif secara bawaan, dan mati saat prefers-reduced-motion", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(OPENER_URL, { waitUntil: "domcontentloaded" });

    const titik = page.locator('[data-testid="tour-opener-dots"] circle').first();
    await expect(titik).toBeAttached();
    await expect(page.getByTestId("tour-opener")).toHaveAttribute("data-static", "false");

    const bawaan = await titik.evaluate((el) => window.getComputedStyle(el).animationName);
    expect(bawaan).toBe("mdis-opener-fade");

    // Setiap @keyframes mdis-opener-* hanya boleh menganimasikan opacity dan transform (I-18).
    const properti = await page.evaluate(() => {
      const diizinkan = new Set(["opacity", "transform"]);
      const dilanggar: string[] = [];
      let ditemukan = 0;
      for (const sheet of Array.from(document.styleSheets)) {
        let rules: CSSRuleList;
        try {
          rules = sheet.cssRules;
        } catch {
          continue;
        }
        for (const rule of Array.from(rules)) {
          if (!(rule instanceof CSSKeyframesRule) || !rule.name.startsWith("mdis-opener-")) continue;
          ditemukan += 1;
          for (const frame of Array.from(rule.cssRules) as CSSKeyframeRule[]) {
            for (let i = 0; i < frame.style.length; i += 1) {
              const nama = frame.style.item(i);
              if (!diizinkan.has(nama)) dilanggar.push(`${rule.name}: ${nama}`);
            }
          }
        }
      }
      return { ditemukan, dilanggar };
    });
    expect(properti.ditemukan, "keyframes mdis-opener-* harus termuat").toBeGreaterThanOrEqual(4);
    expect(properti.dilanggar, `Properti terlarang pada animasi pembuka: ${properti.dilanggar.join(", ")}`).toEqual(
      []
    );

    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const selector of [
      '[data-testid="tour-opener-dots"] circle',
      '[data-testid="tour-opener-fog"]',
      ".mdis-opener-hand",
      ".mdis-opener-rise",
    ]) {
      const nama = await page
        .locator(selector)
        .first()
        .evaluate((el) => window.getComputedStyle(el).animationName);
      expect(nama, `${selector} harus tanpa animasi saat prefers-reduced-motion`).toBe("none");
    }
  });

  test("5. Laci Bab pada pembuka: role=dialog, 20 baris, ↑ ↓ Home End, Esc menutup & fokus kembali ke 'Pilih bab'", async ({
    page,
  }) => {
    await page.goto(`${OPENER_URL}&static=1&dwellMs=15000`, { waitUntil: "domcontentloaded" });

    const pick = page.getByTestId("tour-opener-pick");
    await expect(pick).toHaveAttribute("aria-haspopup", "dialog");
    await expect(pick).toHaveAttribute("aria-expanded", "false");
    await pick.click();

    const dialog = page.getByRole("dialog", { name: /Pilih bab/ });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(pick).toHaveAttribute("aria-expanded", "true");
    await expect(dialog.locator("button[data-n]")).toHaveCount(TOUR_TOTAL_BAB);
    await expect(page.locator('button[data-n="21"]')).toHaveCount(0);

    const baris = (n: number) => page.locator(`button[data-n="${n}"]`);
    await expect(baris(1)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(baris(2)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(baris(3)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(baris(2)).toBeFocused();
    await page.keyboard.press("End");
    await expect(baris(TOUR_TOTAL_BAB)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(baris(1)).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(pick).toBeFocused();
    await expect(pick).toHaveAttribute("aria-expanded", "false");

    // Dibuka lagi lewat papan ketik, lalu Enter pada baris ke-3 melompat memutar Bab 3.
    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(baris(3)).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 3 / ${TOUR_TOTAL_BAB}`,
      { timeout: 30_000 }
    );
    await expect.poll(() => new URL(page.url()).pathname).toBe("/tur/3");
  });

  test("6. Pembuka → 'Mulai tur' memutar Bab 1 pukul 05:30 (tetap Simulasi walau pilihan tersimpan Live); 'Ringkasan' di laci membuka layar penutup", async ({
    page,
  }) => {
    // Pilihan Live tersimpan di peramban; parameter ?mode=simulation hanya menimpanya sementara.
    // Hanya bingkai teratas: iframe panggung tur berasal dari origin yang sama dan akan menimpa nilainya.
    await page.addInitScript(() => {
      if (window.top === window.self) window.localStorage.setItem("mdis_app_mode_v2", "live");
    });
    await page.goto(`${OPENER_URL}&static=1&dwellMs=15000`, { waitUntil: "domcontentloaded" });
    await page.getByTestId("tour-opener-start").click();

    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 1 / ${TOUR_TOTAL_BAB}`,
      { timeout: 30_000 }
    );
    await expect(page.getByTestId("tour-world-clock")).toContainText("05:30");
    await expect.poll(() => new URL(page.url()).pathname).toBe("/tur/1");
    // Bendera perilaku dipertahankan, bendera masuk (play/autoplay/resume) tidak.
    await expect.poll(() => new URL(page.url()).search).toContain("dwellMs=15000");
    expect(new URL(page.url()).searchParams.get("static")).toBe("1");

    // Setelah URL ditulis ulang (parameter mode hilang) tur tidak boleh jatuh kembali ke kartu Mode Live.
    await page.waitForTimeout(1_500);
    await expect(page.getByTestId("tour-live-guard-card")).toHaveCount(0);
    await expect(page.getByTestId("tour-chapter-indicator")).toBeVisible();
    expect(
      await page.evaluate(() => window.localStorage.getItem("mdis_app_mode_v2"))
    ).toBe("simulation");

    // Ringkasan dari laci pembuka (halaman baru agar dimulai dari pembuka lagi).
    await page.goto(`${OPENER_URL}&static=1`, { waitUntil: "domcontentloaded" });
    await page.getByTestId("tour-opener-pick").click();
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowDown");
    await expect(page.getByTestId("drawer-summary-btn")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible({ timeout: 45_000 });
  });

  test("7. Poster /tur/9: 'Putar bab 9' menyiapkan dunia ke 09:15; muat ulang kembali ke poster dingin dengan ✓ bab yang sudah tampil", async ({
    page,
  }) => {
    const { pageErrors } = watchErrors(page);
    await page.goto("/tur/9?dwellMs=15000", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-poster")).toBeVisible();

    await page.getByTestId("tour-poster-play").click();
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 9 / ${TOUR_TOTAL_BAB}`,
      { timeout: 30_000 }
    );
    await expect(page.getByTestId("tour-world-clock")).toContainText("09:15");
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("tour-poster")).toHaveCount(0);

    // Memuat ulang /tur/9 kembali ke poster dingin (bendera `play` tidak ikut tersimpan di URL).
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-poster")).toBeVisible();
    await expect(page.getByTestId("tour-chapter-indicator")).toHaveCount(0);

    await page.getByTestId("tour-poster-pick").click();
    await expect(page.getByRole("dialog", { name: /Pilih bab/ })).toBeVisible();
    await expect(page.getByTestId("drawer-seen-9")).toBeAttached();
    await expect(page.getByTestId("drawer-bab-9")).toHaveAttribute("aria-current", "step");
    await expect(page.getByTestId("drawer-bab-9")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("tour-poster-pick")).toBeFocused();

    // 'Mulai dari awal' selalu ke Bab 1 pukul 05:30.
    await page.getByTestId("tour-poster-restart").click();
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 1 / ${TOUR_TOTAL_BAB}`,
      { timeout: 30_000 }
    );
    await expect(page.getByTestId("tour-world-clock")).toContainText("05:30");
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("8. Laci Bab di pemutar: L membuka, fokus ke bab aktif, ↑↓ memindah, Esc mengembalikan fokus ke tombol laci, Enter melompat", async ({
    page,
  }) => {
    await page.goto("/tur/5?play=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 5 / ${TOUR_TOTAL_BAB}`
    );

    const toggle = page.getByTestId("tour-drawer-toggle");
    await expect(toggle).toHaveAttribute("aria-haspopup", "dialog");
    await toggle.click();

    const drawer = page.getByTestId("tour-chapter-drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAttribute("role", "dialog");
    await expect(page.getByTestId("drawer-bab-5")).toBeFocused();
    await expect(page.getByTestId("drawer-bab-5")).toHaveAttribute("aria-current", "step");

    await page.keyboard.press("ArrowDown");
    await expect(page.getByTestId("drawer-bab-6")).toBeFocused();
    // Pintasan pemutar di belakang dialog tidak boleh bergerak (→ tidak memajukan bab).
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 5 / ${TOUR_TOTAL_BAB}`
    );

    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(toggle).toBeFocused();

    // Pintasan L membuka kembali; Enter pada bab 7 melompat.
    await page.keyboard.press("l");
    await expect(drawer).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(page.getByTestId("drawer-bab-7")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 7 / ${TOUR_TOTAL_BAB}`,
      { timeout: 30_000 }
    );
    await expect(drawer).toHaveCount(0);
  });

  test("9. Mode terdegradasi ?e2e=1&play=1&tourDegrade=dampak: poster tenang, angka = fakta dunia, Ambil alih nonaktif beralasan, fallbacks 0", async ({
    page,
    request,
  }) => {
    const { consoleErrors, pageErrors } = watchErrors(page);
    await page.goto("/tur/8?e2e=1&play=1&tourDegrade=dampak", {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 8 / ${TOUR_TOTAL_BAB}`
    );

    const degraded = page.getByTestId("tour-stage-degraded");
    await expect(degraded).toBeVisible({ timeout: 30_000 });
    await expect(degraded).toHaveAttribute("data-degraded-modul", "dampak");
    await expect(degraded).toHaveAttribute("data-degraded-forced", "true");
    await expect(page.getByTestId("tour-stage-iframe")).toHaveCount(0);
    await expect(page.getByTestId("tour-degraded-modul-label")).not.toHaveText("");

    // Angka poster berasal dari fakta dunia yang sama dengan API (satu dunia, satu angka).
    const pill = page.getByTestId("tour-degraded-fact-slemanAffected");
    await expect(pill).toBeVisible({ timeout: 30_000 });
    const api = (await (await request.get("/api/v1/tour/facts/8")).json()) as {
      facts: Record<string, number | string>;
    };
    const terdampak = Number(api.facts.slemanAffected).toLocaleString("id-ID");
    await expect(pill).toContainText(`${terdampak} jiwa`);
    await expect(page.getByTestId("tour-degraded-facts")).not.toContainText("NaN");
    await expect(page.getByTestId("tour-degraded-facts")).not.toContainText("undefined");

    // Ambil Alih dinonaktifkan secara terlihat dan beralasan.
    const takeover = page.getByTestId("tour-takeover-btn");
    await expect(takeover).toHaveAttribute("aria-disabled", "true");
    await expect(takeover).toHaveAttribute("aria-describedby", "tour-takeover-reason");
    const alasan = page.getByTestId("tour-takeover-reason");
    await expect(alasan).toBeVisible();
    // Playwright menganggap [aria-disabled=true] tidak "enabled"; pengguna sungguhan tetap dapat mengkliknya.
    await takeover.click({ force: true });
    await expect(alasan).toBeFocused();
    await expect(page.getByTestId("tour-takeover-banner")).toHaveCount(0);

    // Modul penuh tetap dapat dibuka lewat tautan; bab tetap selesai tanpa fallback.
    await expect(page.getByTestId("tour-open-full-route")).toHaveAttribute("href", "/dampak");
    await expect(page.getByTestId("tour-fallbacks-count")).toHaveText("0");

    // `semua` mendegradasi bab apa pun: Bab 12 (modul meal) → poster berisi pil teks.
    await page.goto("/tur/12?e2e=1&play=1&tourDegrade=semua", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-stage-degraded")).toHaveAttribute(
      "data-degraded-modul",
      "meal",
      { timeout: 30_000 }
    );
    await expect(page.getByTestId("tour-stage-iframe")).toHaveCount(0);

    // Modul yang tidak dijalankan bab ini, atau tanpa ?e2e=1, tidak mendegradasi bab.
    await page.goto("/tur/8?e2e=1&play=1&tourDegrade=meal", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-stage-iframe")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("tour-stage-degraded")).toHaveCount(0);

    await page.goto("/tur/8?play=1&tourDegrade=dampak", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-stage-iframe")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("tour-stage-degraded")).toHaveCount(0);

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  for (const width of [360, 430]) {
    test(`10. Ponsel ${width}px: pembuka & poster tanpa gulir horizontal, target sentuh ≥ 44px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });

      await page.goto(`${OPENER_URL}&static=1`, { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("tour-opener")).toBeVisible();
      await expectNoHorizontalOverflow(page, "tour-opener");
      await expectTouchTarget(page, "tour-opener-start");
      await expectTouchTarget(page, "tour-opener-pick");
      await expectTouchTarget(page, "tour-opener-exit");

      await page.getByTestId("tour-opener-pick").click();
      await expect(page.getByTestId("tour-chapter-drawer")).toBeVisible();
      await expectTouchTarget(page, "tour-drawer-close");
      await expectTouchTarget(page, "drawer-bab-1");
      await expectNoHorizontalOverflow(page, "tour-chapter-drawer");
      await page.keyboard.press("Escape");

      // Bab dengan judul dan dua modul terpanjang.
      for (const bab of [10, 15, 19]) {
        await page.goto(`/tur/${bab}`, { waitUntil: "domcontentloaded" });
        await expect(page.getByTestId("tour-poster")).toBeVisible();
        await expectNoHorizontalOverflow(page, "tour-poster");
        await expectTouchTarget(page, "tour-poster-play");
        await expectTouchTarget(page, "tour-poster-restart");
        await expectTouchTarget(page, "tour-poster-pick");
        await expectTouchTarget(page, "tour-poster-exit");
      }
    });
  }
});
