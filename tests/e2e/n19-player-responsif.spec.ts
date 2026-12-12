import { expect, test, type Locator, type Page } from "@playwright/test";
import { TOUR_INDEX, TOUR_TOTAL_BAB, formatWaktuTitik } from "../../src/lib/tour/index";

/**
 * N19-3 — Pemutar responsif 38/62, bottom sheet ponsel, kontrol, dan progres 20 segmen.
 * Bab diputar lewat `?play=1` (pemutar langsung, jeda) dengan `dwellMs=15000` agar bab tidak
 * berpindah sendiri selama pemeriksaan.
 */

interface TourMetricsSnapshot {
  playing: boolean;
  layout: string;
  sheetSnap: string;
  playbackResources: number;
  playbackKinds: string[];
  currentBab: number;
  view: string;
  fallbacks: number;
  completedSteps: number;
}

async function metrics(page: Page): Promise<TourMetricsSnapshot> {
  return page.evaluate(() => {
    const m = window.__MDIS_TOUR_METRICS__;
    if (!m) throw new Error("window.__MDIS_TOUR_METRICS__ belum tersedia");
    return {
      playing: m.playing,
      layout: m.layout,
      sheetSnap: m.sheetSnap,
      playbackResources: m.playbackResources,
      playbackKinds: m.playbackKinds,
      currentBab: m.currentBab,
      view: m.view,
      fallbacks: m.fallbacks,
      completedSteps: m.completedSteps,
    };
  });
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

async function openPlayer(page: Page, bab: number, extra = "&dwellMs=15000") {
  await page.goto(`/tur/${bab}?play=1${extra}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
    `BAB ${bab} / ${TOUR_TOTAL_BAB}`,
    { timeout: 30_000 }
  );
  // Panggung hanya dipasang setelah dunia disiapkan (reset + advance + fakta).
  await expect(page.getByTestId("tour-stage-container")).toBeVisible({ timeout: 45_000 });
}

/**
 * Kotak elemen setelah berhenti bergerak. Sheet ponsel bertransisi 240 ms (transform) sehingga
 * `data-snap` sudah berubah sementara posisinya masih di tengah jalan; kotak dibaca dua kali
 * berturut-turut sampai stabil.
 */
async function settledBox(locator: Locator) {
  let sebelumnya = await locator.boundingBox();
  for (let i = 0; i < 40; i += 1) {
    await locator.page().waitForTimeout(80);
    const kini = await locator.boundingBox();
    if (
      sebelumnya &&
      kini &&
      Math.abs(kini.x - sebelumnya.x) < 0.5 &&
      Math.abs(kini.y - sebelumnya.y) < 0.5 &&
      Math.abs(kini.height - sebelumnya.height) < 0.5
    ) {
      return kini;
    }
    sebelumnya = kini;
  }
  throw new Error("Kotak elemen tidak berhenti bergerak dalam 3,2 detik");
}

async function pageOverflow(page: Page) {
  return page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    inner: window.innerWidth,
    docHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
}

/** Seluruh kontrol yang tampak di dokumen teratas (bukan isi iframe panggung) wajib ≥ 44 px. */
async function kontrolKecil(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const hasil: string[] = [];
    const kandidat = document.querySelectorAll<HTMLElement>(
      'button, a[href], [role="radio"], summary, select, input'
    );
    for (const el of kandidat) {
      if (el.getAttribute("data-testid") === "tour-skip-link") continue;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (r.bottom <= 0 || r.top >= window.innerHeight) continue;
      if (r.width < 43.5 || r.height < 43.5) {
        const nama = el.getAttribute("data-testid") ?? el.tagName.toLowerCase();
        hasil.push(`${nama} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
    }
    return hasil;
  });
}

/** Setiap tombol yang tampak punya nama aksesibel (teks atau aria-label). */
async function tombolTanpaNama(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const hasil: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("button")) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const nama = (el.getAttribute("aria-label") ?? el.innerText ?? "").trim();
      if (!nama) hasil.push(el.getAttribute("data-testid") ?? "button-tanpa-testid");
    }
    return hasil;
  });
}

async function fillOf(page: Page, bab: number): Promise<number> {
  return page.getByTestId(`tour-fill-bar-${bab}`).evaluate((el) => {
    const transform = getComputedStyle(el).transform;
    if (transform === "none") return 1;
    return new DOMMatrixReadOnly(transform).a;
  });
}

const PHONE_SIZES = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
] as const;

test.describe("N19-3 — Pemutar responsif, bottom sheet ponsel, kontrol, dan progres 20 segmen", () => {
  test("1. Desktop 1366×768: panel ±38% / panggung ±62%, jam besar, kecepatan radiogroup, progressbar, tanpa gulir", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = watchErrors(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await openPlayer(page, 5);

    await expect(page.getByTestId("tour-player-root")).toHaveAttribute("data-layout", "desktop");
    expect((await metrics(page)).layout).toBe("desktop");
    await expect(page.getByTestId("tour-bottom-sheet")).toHaveCount(0);

    const aside = (await page.getByTestId("tour-player-grid").locator("aside").boundingBox())!;
    const stage = (await page.locator("[data-tour-stage]").boundingBox())!;
    const jumlah = aside.width + stage.width;
    expect(aside.width / jumlah).toBeGreaterThan(0.34);
    expect(aside.width / jumlah).toBeLessThan(0.42);
    expect(stage.width / jumlah).toBeGreaterThan(0.58);
    expect(stage.width / jumlah).toBeLessThan(0.66);

    // Jam besar: analog + digital HH.MM dari jam dunia bab (Bab 5 = 06:51).
    const bab5 = TOUR_INDEX[4]!;
    await expect(page.getByTestId("tour-bigclock")).toBeVisible();
    await expect(page.getByTestId("tour-bigclock-digital")).toHaveText(
      formatWaktuTitik(bab5.waktu)
    );
    await expect(page.getByTestId("tour-world-clock")).toContainText(bab5.waktu);

    // Kecepatan sebagai radiogroup.
    const group = page.getByTestId("tour-speed-group");
    await expect(group).toHaveAttribute("role", "radiogroup");
    await expect(group.getByRole("radio")).toHaveCount(3);
    await expect(page.getByTestId("tour-speed-1")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("tour-speed-1.5").click();
    await expect(page.getByTestId("tour-speed-1.5")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("tour-speed-1")).toHaveAttribute("aria-checked", "false");

    // Progressbar mengikuti bab; 20 tombol lompat bab tetap ada.
    const bar = page.getByTestId("tour-progressbar");
    await expect(bar).toHaveAttribute("role", "progressbar");
    await expect(bar).toHaveAttribute("aria-valuemin", "1");
    await expect(bar).toHaveAttribute("aria-valuemax", String(TOUR_TOTAL_BAB));
    await expect(bar).toHaveAttribute("aria-valuenow", "5");
    await expect(bar).toHaveAttribute(
      "aria-valuetext",
      `Bab 5 dari ${TOUR_TOTAL_BAB}, pukul ${formatWaktuTitik(bab5.waktu)} WIB: ${bab5.judul}`
    );
    await expect(page.getByTestId("tour-segment-progress").locator("button")).toHaveCount(20);

    const overflow = await pageOverflow(page);
    expect(overflow.doc).toBeLessThanOrEqual(overflow.inner);
    expect(overflow.docHeight).toBeLessThanOrEqual(overflow.innerHeight + 1);

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. Tablet 768×1024: strip narasi di atas, <details> 'Yang terjadi', panggung penuh di bawah, tanpa sheet", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await openPlayer(page, 5);

    await expect(page.getByTestId("tour-player-root")).toHaveAttribute("data-layout", "tablet");
    expect((await metrics(page)).layout).toBe("tablet");
    await expect(page.getByTestId("tour-bottom-sheet")).toHaveCount(0);
    await expect(page.getByTestId("tour-bottom-dock")).toBeVisible();

    const strip = page.getByTestId("tour-tablet-strip");
    await expect(strip).toBeVisible();
    await expect(page.getByTestId("tour-bigclock")).toBeVisible();
    await expect(page.getByTestId("tour-speed-group")).toBeVisible();

    const details = page.getByTestId("tour-happened-details");
    await expect(details).toBeVisible();
    expect(await details.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(false);
    await details.locator("summary").click();
    expect(await details.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(true);
    await expect(page.getByTestId("tour-cause-effect-card")).toBeVisible();

    const stripBox = (await strip.boundingBox())!;
    const stageBox = (await page.getByTestId("tour-stage-container").boundingBox())!;
    expect(stageBox.y).toBeGreaterThanOrEqual(stripBox.y + stripBox.height - 1);
    expect(stageBox.width).toBeGreaterThan(700);

    const overflow = await pageOverflow(page);
    expect(overflow.doc).toBeLessThanOrEqual(overflow.inner);
    expect(overflow.docHeight).toBeLessThanOrEqual(overflow.innerHeight + 1);
  });

  for (const size of PHONE_SIZES) {
    test(`3. Ponsel ${size.width}×${size.height}: tanpa gulir horizontal, semua kontrol ≥ 44px, snap sheet (tombol + seret), toast panggung tak tertutup, daftar 20 bab`, async ({
      page,
    }) => {
      test.setTimeout(150_000);
      const { consoleErrors, pageErrors } = watchErrors(page);
      await page.setViewportSize({ width: size.width, height: size.height });
      await openPlayer(page, 6);

      await expect(page.getByTestId("tour-player-root")).toHaveAttribute("data-layout", "phone");
      const sheet = page.getByTestId("tour-bottom-sheet");
      const handle = page.getByTestId("tour-sheet-handle");
      await expect(page.getByTestId("tour-bottom-dock")).toHaveCount(0);
      await expect(page.getByTestId("tour-speed-group")).toBeVisible(); // dalam isi half

      // Jeda → sheet naik ke half dengan isi, kecepatan, Ambil alih.
      await expect(sheet).toHaveAttribute("data-snap", "half");
      await expect(page.getByTestId("tour-sheet-takeover-btn")).toBeVisible();
      await expect(page.getByTestId("tour-cause-effect-card")).toBeVisible();

      // Tanpa gulir horizontal & semua kontrol ≥ 44 px (half).
      let overflow = await pageOverflow(page);
      expect(overflow.doc).toBeLessThanOrEqual(overflow.inner);
      expect(overflow.body).toBeLessThanOrEqual(overflow.inner);
      expect(await kontrolKecil(page), "kontrol < 44px pada half").toEqual([]);
      expect(await tombolTanpaNama(page), "tombol tanpa nama").toEqual([]);

      // Baris peek: n/20 · jam · judul · ⏯ · ⏭ + chip k/14 modul.
      const bab6 = TOUR_INDEX[5]!;
      await expect(page.getByTestId("tour-sheet-chapter")).toHaveText(`6/${TOUR_TOTAL_BAB}`);
      await expect(page.getByTestId("tour-sheet-clock")).toHaveText(formatWaktuTitik(bab6.waktu));
      await expect(page.getByTestId("tour-sheet-title")).toHaveText(bab6.judul);
      await expect(page.getByTestId("tour-modules-chip")).toContainText(/^\d+\/14 modul$/);

      // Pegangan: peek → half → full → peek lewat tombol (touch-action: none, ≥ 44px).
      await expect(handle).toHaveCSS("touch-action", "none");
      await handle.click();
      await expect(sheet).toHaveAttribute("data-snap", "full");
      await expect(page.locator('[data-testid="tour-sheet-full"] button[data-n]')).toHaveCount(20);
      expect(await kontrolKecil(page), "kontrol < 44px pada full").toEqual([]);
      await handle.click();
      await expect(sheet).toHaveAttribute("data-snap", "peek");
      expect(await kontrolKecil(page), "kontrol < 44px pada peek").toEqual([]);
      await expect(page.locator('[data-testid="tour-sheet-half"]')).toHaveCount(0);

      // Peek: panggung & toast Ambil Alih tidak tertutup sheet (tunggu transisi 240 ms usai).
      const sheetPeek = await settledBox(sheet);
      const stageRegion = (await page.getByTestId("tour-phone-stage").boundingBox())!;
      expect(stageRegion.y + stageRegion.height).toBeLessThanOrEqual(sheetPeek.y + 1);
      // Bagian sheet yang tampak di layar: baris peek ±120 px, tidak kurang dari 110 px.
      expect(size.height - sheetPeek.y).toBeGreaterThanOrEqual(110);
      expect(size.height - sheetPeek.y).toBeLessThanOrEqual(130);
      const tombolAmbil = page.getByTestId("tour-takeover-btn");
      const ambilBox = (await tombolAmbil.boundingBox())!;
      expect(ambilBox.y + ambilBox.height).toBeLessThanOrEqual(sheetPeek.y + 1);
      await tombolAmbil.click();
      const banner = page.getByTestId("tour-takeover-banner");
      await expect(banner).toBeVisible();
      const bannerBox = (await banner.boundingBox())!;
      expect(bannerBox.y + bannerBox.height).toBeLessThanOrEqual(sheetPeek.y + 1);
      await expect(sheet).toHaveAttribute("data-snap", "peek");
      await page.getByTestId("tour-resume-btn").click();
      await expect(banner).toHaveCount(0);
      // Tur masih dijeda setelah kembali dari Ambil Alih ⇒ sheet naik ke half; Esc menurunkannya ke peek.
      await expect(sheet).toHaveAttribute("data-snap", "half");
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveAttribute("data-snap", "peek");

      // Seret pegangan ke atas: peek → half, lalu → full; seret ke bawah menurunkan.
      const hb = await settledBox(handle);
      const cx = hb.x + hb.width / 2;
      const cy = hb.y + hb.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      for (let i = 1; i <= 6; i += 1) await page.mouse.move(cx, cy - i * 50);
      // Tengah seretan: hanya transform yang berubah, transisi dimatikan sementara.
      expect(
        await sheet.evaluate((el) => (el as HTMLElement).style.transition)
      ).toBe("none");
      expect(
        await sheet.evaluate((el) => (el as HTMLElement).style.transform)
      ).toMatch(/^translateY\(/);
      await page.mouse.up();
      await expect(sheet).toHaveAttribute("data-snap", "half");

      const hb2 = await settledBox(handle);
      const cx2 = hb2.x + hb2.width / 2;
      const cy2 = hb2.y + hb2.height / 2;
      await page.mouse.move(cx2, cy2);
      await page.mouse.down();
      for (let i = 1; i <= 8; i += 1) await page.mouse.move(cx2, cy2 - i * 60);
      await page.mouse.up();
      await expect(sheet).toHaveAttribute("data-snap", "full");

      const hb3 = await settledBox(handle);
      const cx3 = hb3.x + hb3.width / 2;
      const cy3 = hb3.y + hb3.height / 2;
      await page.mouse.move(cx3, cy3);
      await page.mouse.down();
      for (let i = 1; i <= 12; i += 1) await page.mouse.move(cx3, cy3 + i * 70);
      await page.mouse.up();
      await expect(sheet).not.toHaveAttribute("data-snap", "full");
      // Gaya sebaris seret dilepas kembali ke CSS setelah animasi akhir.
      await expect
        .poll(() => sheet.evaluate((el) => (el as HTMLElement).style.transform), { timeout: 3_000 })
        .toBe("");

      // Esc → peek; L membuka/menutup daftar bab (full); chip modul membuka daftar.
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveAttribute("data-snap", "peek");
      await page.keyboard.press("l");
      await expect(sheet).toHaveAttribute("data-snap", "full");
      await page.keyboard.press("l");
      await expect(sheet).toHaveAttribute("data-snap", "peek");
      await page.getByTestId("tour-modules-chip").click();
      await expect(sheet).toHaveAttribute("data-snap", "full");
      await expect(page.locator('[data-testid="tour-sheet-full"] button[data-n]')).toHaveCount(20);

      // Pilih Bab 9: pemutar berpindah, sheet kembali ke half, fokus ke pegangan.
      await page.getByTestId("drawer-bab-9").click();
      await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
        `BAB 9 / ${TOUR_TOTAL_BAB}`,
        { timeout: 30_000 }
      );
      await expect(sheet).toHaveAttribute("data-snap", "half");
      await expect(handle).toBeFocused();
      await expect(page.getByTestId("tour-sheet-chapter")).toHaveText(`9/${TOUR_TOTAL_BAB}`);

      overflow = await pageOverflow(page);
      expect(overflow.doc).toBeLessThanOrEqual(overflow.inner);
      expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
      expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    });
  }

  test("4. Pintasan: berfungsi di badan halaman, tidak aktif di input/panggung/dengan Ctrl-Alt, Spasi pada tombol tidak dibajak, panah di radiogroup milik widget", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1366, height: 768 });
    await openPlayer(page, 5);

    // Spasi memutar/menjeda; ← → berpindah bab.
    expect((await metrics(page)).playing).toBe(false);
    await page.keyboard.press("Space");
    await expect.poll(async () => (await metrics(page)).playing).toBe(true);
    await page.keyboard.press("Space");
    await expect.poll(async () => (await metrics(page)).playing).toBe(false);

    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 6 / ${TOUR_TOTAL_BAB}`,
      { timeout: 30_000 }
    );
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 5 / ${TOUR_TOTAL_BAB}`,
      { timeout: 30_000 }
    );

    // Ctrl/Alt/Meta tidak pernah memicu pintasan.
    await page.keyboard.press("Control+ArrowRight");
    await page.keyboard.press("Alt+ArrowRight");
    await page.keyboard.press("Control+Space");
    await page.waitForTimeout(400);
    expect((await metrics(page)).currentBab).toBe(5);
    expect((await metrics(page)).playing).toBe(false);
    await expect(page.getByTestId("tour-chapter-drawer")).toHaveCount(0);

    // Tidak aktif di elemen input (select suara): L tidak membuka laci.
    await page.getByTestId("tour-voice-rate").focus();
    await page.keyboard.press("l");
    await page.waitForTimeout(300);
    await expect(page.getByTestId("tour-chapter-drawer")).toHaveCount(0);

    // Tidak aktif di panggung: panah/L pada kontrol panggung tidak berpindah bab/buka laci.
    await page.getByTestId("tour-takeover-btn").focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("l");
    await page.waitForTimeout(300);
    expect((await metrics(page)).currentBab).toBe(5);
    await expect(page.getByTestId("tour-chapter-drawer")).toHaveCount(0);
    // Spasi pada tombol memicu tombol itu sendiri (Ambil Alih), bukan memutar tur.
    await page.keyboard.press("Space");
    await expect(page.getByTestId("tour-takeover-banner")).toBeVisible();
    expect((await metrics(page)).playing).toBe(false);
    await page.getByTestId("tour-resume-btn").click();
    await expect(page.getByTestId("tour-takeover-banner")).toHaveCount(0);

    // Spasi pada radio memilihnya (bukan memutar); panah di radiogroup memindah pilihan, bukan bab.
    await page.getByTestId("tour-speed-1.5").focus();
    await page.keyboard.press("Space");
    await expect(page.getByTestId("tour-speed-1.5")).toHaveAttribute("aria-checked", "true");
    expect((await metrics(page)).playing).toBe(false);
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByTestId("tour-speed-1")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("tour-speed-1")).toBeFocused();
    expect((await metrics(page)).currentBab).toBe(5);

    // L membuka laci; saat laci terbuka Spasi/panah tidak menggerakkan pemutar; Esc menutup.
    await page.keyboard.press("Escape"); // lepaskan fokus dari radio
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("l");
    await expect(page.getByTestId("tour-chapter-drawer")).toBeVisible();
    await page.keyboard.press("Space");
    expect((await metrics(page)).playing).toBe(false);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("tour-chapter-drawer")).toHaveCount(0);
  });

  test("5. Progres 20 segmen: progressbar mengikuti bab; isian tumbuh saat memutar dan beku saat jeda; jeda ⇒ 0 sumber daya putar, 0 pendengar visibilitas, 0 rAF; tab tersembunyi menjeda otomatis", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.addInitScript(() => {
      if (window.top !== window.self) return;
      const w = window as unknown as { __vis: number; __rafPending: () => number };
      w.__vis = 0;
      const tambah = EventTarget.prototype.addEventListener;
      const hapus = EventTarget.prototype.removeEventListener;
      EventTarget.prototype.addEventListener = function (
        this: EventTarget,
        type: string,
        listener: EventListenerOrEventListenerObject | null,
        options?: boolean | AddEventListenerOptions
      ) {
        if (type === "visibilitychange" && this === document) w.__vis += 1;
        return tambah.call(this, type, listener, options);
      };
      EventTarget.prototype.removeEventListener = function (
        this: EventTarget,
        type: string,
        listener: EventListenerOrEventListenerObject | null,
        options?: boolean | EventListenerOptions
      ) {
        if (type === "visibilitychange" && this === document) w.__vis -= 1;
        return hapus.call(this, type, listener, options);
      };
      const pending = new Set<number>();
      const raf = window.requestAnimationFrame.bind(window);
      const cancel = window.cancelAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb: FrameRequestCallback) => {
        const id: number = raf((t) => {
          pending.delete(id);
          cb(t);
        });
        pending.add(id);
        return id;
      };
      window.cancelAnimationFrame = (id: number) => {
        pending.delete(id);
        cancel(id);
      };
      w.__rafPending = () => pending.size;
    });
    await page.setViewportSize({ width: 1366, height: 768 });
    await openPlayer(page, 3);

    const bar = page.getByTestId("tour-progressbar");
    await expect(bar).toHaveAttribute("aria-valuenow", "3");
    await expect(page.getByTestId("tour-fill-1")).toHaveAttribute("data-state", "done");
    await expect(page.getByTestId("tour-fill-2")).toHaveAttribute("data-state", "done");
    await expect(page.getByTestId("tour-fill-3")).toHaveAttribute("data-state", "active");
    await expect(page.getByTestId("tour-fill-4")).toHaveAttribute("data-state", "upcoming");
    expect(await fillOf(page, 1)).toBeCloseTo(1, 3);
    expect(await fillOf(page, 4)).toBeCloseTo(0, 3);

    // Jeda: nol sumber daya putar, nol pendengar visibilitas milik tur, nol loop rAF.
    let m = await metrics(page);
    expect(m.playing).toBe(false);
    expect(m.playbackResources).toBe(0);
    expect(m.playbackKinds).toEqual([]);
    const visJeda = await page.evaluate(() => (window as unknown as { __vis: number }).__vis);
    await page.waitForTimeout(500);
    expect(
      await page.evaluate(() => (window as unknown as { __rafPending: () => number }).__rafPending()),
      "loop rAF tersisa saat jeda"
    ).toBe(0);

    // Memutar: pendengar visibilitas + loop progres hidup; isian bab aktif tumbuh.
    await page.getByTestId("tour-speed-1.5").click();
    await page.getByTestId("tour-play-pause-btn").click();
    await expect.poll(async () => (await metrics(page)).playbackKinds, { timeout: 20_000 }).toContain(
      "visibility-pause"
    );
    await expect.poll(async () => (await metrics(page)).playbackKinds, { timeout: 60_000 }).toContain(
      "progress-loop"
    );
    const visMemutar = await page.evaluate(() => (window as unknown as { __vis: number }).__vis);
    expect(visMemutar - visJeda, "tur menambah tepat satu pendengar visibilitas saat memutar").toBe(1);
    const f1 = await fillOf(page, 3);
    await page.waitForTimeout(1_500);
    const f2 = await fillOf(page, 3);
    expect(f2).toBeGreaterThan(f1);
    expect(f2).toBeLessThanOrEqual(1);
    expect(await fillOf(page, 4)).toBeCloseTo(0, 3);

    // Tab tersembunyi → jeda otomatis; semua sumber daya dilepas dan isian membeku.
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(async () => (await metrics(page)).playing).toBe(false);
    await expect.poll(async () => (await metrics(page)).playbackResources).toBe(0);
    m = await metrics(page);
    expect(m.playbackKinds).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __vis: number }).__vis)).toBe(visJeda);
    await page.waitForTimeout(500);
    expect(
      await page.evaluate(() => (window as unknown as { __rafPending: () => number }).__rafPending())
    ).toBe(0);
    const b1 = await fillOf(page, 3);
    await page.waitForTimeout(700);
    const b2 = await fillOf(page, 3);
    expect(b2).toBeCloseTo(b1, 6);
    await page.evaluate(() => {
      delete (document as unknown as { visibilityState?: string }).visibilityState;
    });

    // Bab berikutnya: nilai progressbar ikut berubah dan segmen 3 menjadi selesai.
    await page.getByTestId("tour-next-btn").click();
    await expect(bar).toHaveAttribute("aria-valuenow", /^(3|4)$/); // Bab 3 punya sub-langkah
    await page.getByTestId("tour-segment-8").click();
    await expect(bar).toHaveAttribute("aria-valuenow", "8", { timeout: 30_000 });
    await expect(page.getByTestId("tour-fill-7")).toHaveAttribute("data-state", "done");
    await expect(page.getByTestId("tour-fill-8")).toHaveAttribute("data-state", "active");
  });

  test("6. prefers-reduced-motion: sheet tanpa transisi; ?off=tourCinematics + reduced-motion tetap menyelesaikan autoplay 20 bab dengan fallbacks 0", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const { consoleErrors, pageErrors } = watchErrors(page);

    // Gerak normal: sheet bertransisi hanya pada `transform`.
    await page.setViewportSize({ width: 390, height: 844 });
    await openPlayer(page, 2);
    const sheet = page.getByTestId("tour-bottom-sheet");
    expect(await sheet.evaluate((el) => getComputedStyle(el).transitionProperty)).toBe("transform");
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await sheet.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");

    // Autoplay penuh di desktop dengan reduced-motion + ?off=tourCinematics.
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/tur?autoplay=1&dwellMs=180&off=tourCinematics", {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("tour-player-root")).toBeVisible();
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible({ timeout: 180_000 });
    await expect(page.getByTestId("summary-chapters-completed")).toHaveText("20 / 20");
    await expect(page.getByTestId("tour-fallbacks-count")).toHaveText("0");
    const akhir = await metrics(page);
    expect(akhir.fallbacks).toBe(0);
    expect(akhir.view).toBe("summary");
    // Ringkasan menyalakan seluruh segmen dan menyisakan nol sumber daya putar.
    await expect(page.getByTestId("tour-progressbar")).toHaveAttribute(
      "aria-valuenow",
      String(TOUR_TOTAL_BAB)
    );
    await expect.poll(async () => (await metrics(page)).playbackResources).toBe(0);
    expect(new URL(page.url()).searchParams.get("static")).toBe("1");

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("7. Pembaca layar: tautan lompat ke kontrol, wilayah live judul+kalimat pertama, takarir bukan role=status, langkah panggung tidak memindahkan fokus, bab berikut di-prefetch", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1366, height: 768 });
    await openPlayer(page, 5);

    // Tautan lompat: Tab pertama berfokus ke "Ke kontrol tur", Enter memindahkan fokus ke kontrol.
    const skip = page.getByTestId("tour-skip-link");
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press("Tab");
      if (await skip.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press("Enter");
    expect(
      await page.evaluate(() => document.activeElement?.closest("#tour-controls") !== null)
    ).toBe(true);

    // Wilayah live bab: judul + kalimat pertama; takarir tidak lagi role=status.
    const bab5 = TOUR_INDEX[4]!;
    const liveBab = page.getByTestId("tour-live-chapter");
    await expect(liveBab).toHaveAttribute("aria-live", "polite");
    await expect(liveBab).toContainText(
      `Bab 5 dari ${TOUR_TOTAL_BAB}, pukul ${formatWaktuTitik(bab5.waktu)} WIB: ${bab5.judul}`
    );
    const subtitleBar = page.getByTestId("tour-subtitle-bar");
    await expect(subtitleBar).toBeVisible();
    await expect(subtitleBar).not.toHaveAttribute("aria-live", /.*/);
    await expect(subtitleBar).not.toHaveAttribute("role", /.*/);

    // Bab berikutnya di-prefetch begitu panggung Bab 5 siap (Stage.tsx; Bab 5 memakai panggung).
    await expect(page.locator('link[rel="prefetch"][data-mdis-tour-prefetch]').first()).toBeAttached({
      timeout: 30_000,
    });

    // Pindah bab: wilayah live mengumumkan Bab 6. (Bab 6 memakai tampilan split HP, bukan panggung.)
    await page.getByTestId("tour-next-btn").click();
    await expect(liveBab).toContainText(`Bab 6 dari ${TOUR_TOTAL_BAB}`, { timeout: 30_000 });

    // Langkah panggung tidak pernah memindahkan fokus papan ketik.
    await page.goto("/tur/12?play=1&dwellMs=1200", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-stage-container")).toBeVisible({ timeout: 45_000 });
    await page.getByTestId("tour-speed-1.5").focus();
    await expect(page.getByTestId("tour-speed-1.5")).toBeFocused();
    await page.keyboard.press("Escape");
    await page.getByTestId("tour-speed-1.5").focus();
    // Memutar lewat metrik-agnostik: tombol putar diklik lalu fokus dikembalikan ke radio uji.
    await page.getByTestId("tour-play-pause-btn").click();
    await page.getByTestId("tour-speed-1.5").focus();
    const idAwal = await page.evaluate(() => document.activeElement?.getAttribute("data-testid"));
    expect(idAwal).toBe("tour-speed-1.5");
    await expect
      .poll(async () => (await metrics(page)).completedSteps, { timeout: 45_000 })
      .toBeGreaterThanOrEqual(2);
    const idAkhir = await page.evaluate(() => document.activeElement?.getAttribute("data-testid"));
    expect(idAkhir, "fokus berpindah karena langkah panggung").toBe("tour-speed-1.5");
  });
});
