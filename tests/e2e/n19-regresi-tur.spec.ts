import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { TOUR_TOTAL_BAB } from "../../src/lib/tour/index";

/**
 * N19-6 — Titik periksa Track A (V3): tur 20 bab dari awal sampai Ringkasan pada desktop dan
 * ponsel TANPA INTERNET (setiap permintaan ke luar 127.0.0.1/localhost diputus dan dicatat),
 * dengan 20/20 bab `done`, `fallbacks === 0`, 0 galat konsol/halaman, dan sidik jejak yang sama
 * pada dua putaran; INP ≤ 200 ms pada Mulai tur / Bab berikutnya / Ambil alih / PDF; dan
 * aksesibilitas (axe) tanpa pelanggaran serius/kritis pada pembuka, satu bab, dan Ringkasan.
 */

const BASELINE_FINGERPRINT =
  "95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920";
const INP_BUDGET_MS = 200;
const LOKAL = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|$)/i;

interface HasilPutaran {
  /** Waktu nyata satu putaran penuh (ms), dari muat halaman sampai layar Ringkasan tampil. */
  durasiMs: number;
  fingerprint: string;
  summary: { done: number; total: number; fallbacks: number; completedSteps: number; state: string };
  doneBab: number[];
  doneFallbacks: number[];
  consoleErrors: string[];
  pageErrors: string[];
  /** Permintaan ke luar mesin lokal yang aplikasi COBA lakukan (harus kosong). */
  externalAttempts: string[];
  /** Panggilan klien ke sumber Live (`/api/v1/live/`) — tur hanya Mode Simulasi (I-7). */
  liveCalls: string[];
}

/**
 * Meniru laptop yang benar-benar luring: peramban melaporkan `navigator.onLine === false`
 * (aplikasi memakai sinyal ini untuk beralih ke peta vektor lokal), DAN setiap permintaan
 * HTTP(S) ke luar mesin lokal diputus serta dicatat percobaannya. `context.setOffline` tidak
 * dipakai karena ikut memutus 127.0.0.1 tempat server aplikasi berjalan.
 */
async function putusInternet(page: Page): Promise<string[]> {
  const percobaan: string[] = [];
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "onLine", {
      configurable: true,
      get: () => false,
    });
  });
  await page.route(
    (url) => /^https?:$/.test(url.protocol) && !LOKAL.test(url.toString()),
    (route) => {
      percobaan.push(route.request().url());
      return route.abort("internetdisconnected");
    }
  );
  return percobaan;
}

/** Memutar tur penuh `/tur?e2e=1&rate=N` (bawaan 8×) tanpa internet dan mengumpulkan bukti. */
async function putarTurPenuh(
  page: Page,
  opsi: { rate: number; batasMs: number } = { rate: 8, batasMs: 280_000 }
): Promise<HasilPutaran> {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const liveCalls: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const lokasi = msg.location().url;
      consoleErrors.push(`[${page.url()}] ${msg.text()}${lokasi ? ` @ ${lokasi}` : ""}`);
    }
  });
  page.on("pageerror", (err) => pageErrors.push(`[${page.url()}] ${err.message}`));
  page.on("request", (req) => {
    if (req.url().includes("/api/v1/live/")) liveCalls.push(req.url());
  });
  const externalAttempts = await putusInternet(page);

  const mulai = Date.now();
  await page.goto(`/tur?e2e=1&rate=${opsi.rate}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("tour-summary-panel")).toBeVisible({ timeout: opsi.batasMs });
  const durasiMs = Date.now() - mulai;

  await expect(page.getByTestId("tour-fallbacks-count")).toHaveText("0");
  await expect(page.getByTestId("summary-chapters-completed")).toHaveText(
    `${TOUR_TOTAL_BAB} / ${TOUR_TOTAL_BAB}`
  );
  const fingerprint = (await page.getByTestId("summary-fingerprint").innerText()).trim();
  const metrik = await page.evaluate(() => {
    const m = window.__MDIS_TOUR_METRICS__;
    return m
      ? {
          summary: m.summary(),
          doneBab: m.doneLog.map((e) => e.bab),
          doneFallbacks: m.doneLog.map((e) => e.fallbacks),
        }
      : null;
  });
  expect(metrik, "window.__MDIS_TOUR_METRICS__ harus ada pada ?e2e=1").not.toBeNull();
  return {
    durasiMs,
    fingerprint,
    summary: metrik?.summary ?? { done: 0, total: 0, fallbacks: -1, completedSteps: 0, state: "?" },
    doneBab: metrik?.doneBab ?? [],
    doneFallbacks: metrik?.doneFallbacks ?? [],
    consoleErrors,
    pageErrors,
    externalAttempts,
    liveCalls,
  };
}

function periksaPutaran(hasil: HasilPutaran, nama: string): void {
  const babUnik = [...new Set(hasil.doneBab)].sort((a, b) => a - b);
  expect(babUnik, `${nama}: 20 bab harus selesai`).toEqual(
    Array.from({ length: TOUR_TOTAL_BAB }, (_, i) => i + 1)
  );
  expect(hasil.doneFallbacks.every((n) => n === 0), `${nama}: fallback per bab ${hasil.doneFallbacks.join(",")}`).toBe(true);
  expect(hasil.summary.done).toBe(TOUR_TOTAL_BAB);
  expect(hasil.summary.total).toBe(TOUR_TOTAL_BAB);
  expect(hasil.summary.fallbacks).toBe(0);
  expect(hasil.summary.state).toBe("summary");
  expect(hasil.fingerprint).toBe(BASELINE_FINGERPRINT);
  expect(hasil.consoleErrors, `${nama}: galat konsol: ${hasil.consoleErrors.join(" | ")}`).toEqual([]);
  expect(hasil.pageErrors, `${nama}: galat halaman: ${hasil.pageErrors.join(" | ")}`).toEqual([]);
  expect(
    hasil.externalAttempts,
    `${nama}: aplikasi mencoba menghubungi internet: ${hasil.externalAttempts.join(" | ")}`
  ).toEqual([]);
  expect(hasil.liveCalls, `${nama}: tur memanggil sumber Live: ${hasil.liveCalls.join(" | ")}`).toEqual([]);
}

test.describe.configure({ mode: "serial" });

let sidikJejakPutaran1: string | null = null;

test.describe("N19-6 — Regresi penuh Track A: tur 20 bab tanpa internet", () => {
  test("1. Desktop 1440×900: /tur?e2e=1&rate=8 memutar 1→20→Ringkasan tanpa internet, 20/20 done, fallbacks 0, 0 galat", async ({
    page,
  }) => {
    test.setTimeout(330_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const hasil = await putarTurPenuh(page);
    console.log(
      `[N19-6 PUTARAN 1 desktop 1440×900 rate=8] ${hasil.summary.done}/${hasil.summary.total} bab · fallbacks=${hasil.summary.fallbacks} · langkah=${hasil.summary.completedSteps} · ${(hasil.durasiMs / 1000).toFixed(1)} dtk nyata · sidik jejak ${hasil.fingerprint.slice(0, 12)}… · percobaan internet=${hasil.externalAttempts.length}`
    );
    periksaPutaran(hasil, "desktop");
    sidikJejakPutaran1 = hasil.fingerprint;
  });

  test("2. Ponsel 390×844: putaran kedua identik (sidik jejak sama dengan putaran 1), tanpa internet", async ({
    page,
  }) => {
    test.setTimeout(330_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const hasil = await putarTurPenuh(page);
    console.log(
      `[N19-6 PUTARAN 2 ponsel 390×844 rate=8] ${hasil.summary.done}/${hasil.summary.total} bab · fallbacks=${hasil.summary.fallbacks} · langkah=${hasil.summary.completedSteps} · ${(hasil.durasiMs / 1000).toFixed(1)} dtk nyata · sidik jejak ${hasil.fingerprint.slice(0, 12)}… · percobaan internet=${hasil.externalAttempts.length}`
    );
    periksaPutaran(hasil, "ponsel");
    if (sidikJejakPutaran1 !== null) {
      expect(hasil.fingerprint, "dua putaran harus menghasilkan sidik jejak identik").toBe(
        sidikJejakPutaran1
      );
    }
  });
});

// Pengukuran durasi nyata pada 1× (G12/D4: 7–10 menit). Memakan ±9 menit, jadi hanya didaftarkan
// bila diminta: `$env:MDIS_E2E_DURASI_1X='1'` sebelum menjalankan Playwright (bukan bagian `verify`).
if (process.env.MDIS_E2E_DURASI_1X === "1") {
  test.describe("N19-6 — Durasi nyata pada 1×", () => {
    test("7. /tur?e2e=1&rate=1 dari muat halaman sampai Ringkasan berlangsung 7–10 menit tanpa internet", async ({
      page,
    }) => {
      test.setTimeout(900_000);
      await page.setViewportSize({ width: 1440, height: 900 });
      const hasil = await putarTurPenuh(page, { rate: 1, batasMs: 840_000 });
      const detik = hasil.durasiMs / 1000;
      console.log(
        `[N19-6 DURASI 1×] ${hasil.summary.done}/${hasil.summary.total} bab · fallbacks=${hasil.summary.fallbacks} · ${detik.toFixed(1)} dtk nyata (${Math.floor(detik / 60)} mnt ${Math.round(detik % 60)} dtk) · sidik jejak ${hasil.fingerprint.slice(0, 12)}…`
      );
      periksaPutaran(hasil, "1×");
      expect(detik, "tur 1× harus ≥ 7 menit").toBeGreaterThanOrEqual(420);
      expect(detik, "tur 1× harus ≤ 10 menit").toBeLessThanOrEqual(600);
    });
  });
}

/** Event Timing API belum ada di tipe lib DOM bawaan TypeScript. */
interface EntriEventTiming extends PerformanceEntry {
  interactionId: number;
}

/** Pasang pengamat Event Timing: mencatat durasi tiap peristiwa yang termasuk interaksi (INP). */
const PASANG_PENGAMAT_INP = (): void => {
  const w = window as unknown as {
    __inp: Array<{ id: number; name: string; dur: number }>;
  };
  w.__inp = [];
  try {
    new PerformanceObserver((daftar) => {
      for (const e of daftar.getEntries() as unknown as EntriEventTiming[]) {
        if (e.interactionId > 0) w.__inp.push({ id: e.interactionId, name: e.name, dur: e.duration });
      }
    }).observe({ type: "event", durationThreshold: 16, buffered: true } as PerformanceObserverInit);
  } catch {
    // Peramban tanpa Event Timing: tes di bawah akan gagal karena tak ada pengukuran.
  }
};

async function bacaInp(page: Page): Promise<Array<{ id: number; dur: number }>> {
  const mentah = await page.evaluate(
    () => (window as unknown as { __inp: Array<{ id: number; name: string; dur: number }> }).__inp
  );
  const perInteraksi = new Map<number, number>();
  for (const e of mentah) {
    perInteraksi.set(e.id, Math.max(perInteraksi.get(e.id) ?? 0, e.dur));
  }
  return [...perInteraksi.entries()].map(([id, dur]) => ({ id, dur }));
}

test.describe("N19-6 — INP dan aksesibilitas", () => {
  test("3. INP ≤ 200 ms pada Mulai tur, Bab berikutnya, Ambil alih, dan unduh PDF Ringkasan", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.addInitScript(PASANG_PENGAMAT_INP);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1) Mulai tur (pembuka → pemutar).
    await page.goto("/tur?mode=simulation&dwellMs=60000", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-opener")).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("tour-opener-start").click();
    await expect(page.getByTestId("tour-player-root")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 1 / ${TOUR_TOTAL_BAB}`,
      { timeout: 60_000 }
    );
    await expect(page.getByTestId("tour-stage-container")).toBeVisible({ timeout: 60_000 });

    // 2) Bab berikutnya.
    await page.getByTestId("tour-next-btn").click();
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 2 / ${TOUR_TOTAL_BAB}`,
      { timeout: 60_000 }
    );
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible({ timeout: 60_000 });

    // 3) Ambil alih (di dalam halaman).
    await page.getByTestId("tour-takeover-btn").click();
    await expect(page.getByTestId("tour-player-root")).toHaveAttribute("data-state", "takeover", {
      timeout: 30_000,
    });

    // Navigasi keras (page.goto) mengganti dokumen; baca dahulu interaksi 1–3 dari dokumen pertama.
    expect(
      await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes("event")),
      "peramban harus mendukung Event Timing (pengukuran INP)"
    ).toBe(true);
    // Event Timing hanya melaporkan interaksi ≥ 16 ms; interaksi yang lebih cepat tak tercatat dan
    // otomatis memenuhi anggaran. Minimal satu interaksi (Mulai tur memuat pemutar) harus terukur.
    const interaksiTur = await bacaInp(page);
    expect(
      interaksiTur.length,
      "setidaknya satu interaksi tur (mis. Mulai tur) harus terukur"
    ).toBeGreaterThanOrEqual(1);
    for (const i of interaksiTur) {
      expect(i.dur, `INP interaksi tur ${i.dur} ms`).toBeLessThanOrEqual(INP_BUDGET_MS);
    }

    // 4) Unduh PDF Ringkasan (dokumen kedua; pengamat dipasang ulang oleh addInitScript).
    await page.goto("/tur/ringkasan?e2e=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible({ timeout: 90_000 });
    const unduhan = page.waitForEvent("download", { timeout: 30_000 });
    await page.getByTestId("summary-pdf-download-btn").click();
    const berkas = await unduhan;
    expect(berkas.suggestedFilename()).toMatch(/\.pdf$/i);
    const interaksiPdf = await bacaInp(page);
    for (const i of interaksiPdf) {
      expect(i.dur, `INP unduh PDF ${i.dur} ms`).toBeLessThanOrEqual(INP_BUDGET_MS);
    }
    const ringkas = (daftar: Array<{ dur: number }>): string =>
      daftar.length > 0
        ? daftar.map((i) => `${i.dur} ms`).join(", ")
        : "< 16 ms (di bawah ambang Event Timing)";
    console.log(
      `[N19-6 INP] tur (Mulai tur, Bab berikutnya, Ambil alih): ${ringkas(interaksiTur)} · PDF: ${ringkas(interaksiPdf)} (anggaran ${INP_BUDGET_MS} ms)`
    );
  });
});

const TAG_WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function pelanggaranBerat(page: Page): Promise<string[]> {
  const hasil = await new AxeBuilder({ page })
    .withTags(TAG_WCAG)
    // Isi modul di dalam panggung (iframe) diaudit pada rutenya sendiri (N24-2), bukan di sini.
    .exclude('[data-testid="tour-stage-iframe"]')
    .analyze();
  return hasil.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${v.id} [${v.impact}] ×${v.nodes.length}: ${v.nodes
          .slice(0, 3)
          .map(
            (n) =>
              `${n.target.join(" ")} :: ${n.html.slice(0, 160)} :: ${[...n.any, ...n.all, ...n.none]
                .map((c) => c.message)
                .join(" / ")}`
          )
          .join(" ; ")}`
    );
}

test.describe("N19-6 — Aksesibilitas (axe): 0 pelanggaran serius/kritis", () => {
  test("4. Pembuka (desktop dan ponsel)", async ({ page }) => {
    test.setTimeout(120_000);
    for (const ukuran of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(ukuran);
      await page.goto("/tur?mode=simulation&static=1", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("tour-opener")).toBeVisible({ timeout: 30_000 });
      const berat = await pelanggaranBerat(page);
      expect(berat, `Pembuka ${ukuran.width}×${ukuran.height}:\n${berat.join("\n")}`).toEqual([]);
    }
  });

  test("5. Satu bab di pemutar (desktop dan ponsel)", async ({ page }) => {
    test.setTimeout(180_000);
    for (const ukuran of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(ukuran);
      await page.goto("/tur/12?play=1&dwellMs=60000", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
        `BAB 12 / ${TOUR_TOTAL_BAB}`,
        { timeout: 60_000 }
      );
      await expect(page.getByTestId("tour-stage-container")).toBeVisible({ timeout: 60_000 });
      const berat = await pelanggaranBerat(page);
      expect(berat, `Bab 12 ${ukuran.width}×${ukuran.height}:\n${berat.join("\n")}`).toEqual([]);
    }
  });

  test("6. Ringkasan (desktop dan ponsel)", async ({ page }) => {
    test.setTimeout(180_000);
    for (const ukuran of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(ukuran);
      await page.goto("/tur/ringkasan?e2e=1", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("tour-summary-panel")).toBeVisible({ timeout: 90_000 });
      await expect(page.getByTestId("summary-six-numbers").locator("li")).toHaveCount(6);
      const berat = await pelanggaranBerat(page);
      expect(berat, `Ringkasan ${ukuran.width}×${ukuran.height}:\n${berat.join("\n")}`).toEqual([]);
    }
  });
});
