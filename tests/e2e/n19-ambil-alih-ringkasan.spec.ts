import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { TOUR_TOTAL_BAB } from "../../src/lib/tour/index";
import {
  RINGKASAN_KEYS,
  formatRingkasan,
  type RingkasanAngka,
} from "../../src/lib/tour/ringkasan";

/**
 * N19-5 — Ambil alih ⇄ modul penuh (`from=tur-N`, `focus`, "Kembali ke tur"), jeda oleh sentuhan
 * pengunjung, mode presenter (P), dan layar Ringkasan (enam angka hitung-naik, lembar cetak,
 * "Coba sendiri", "Ulangi tur", tautan Kesiapan Pilot).
 *
 * Bab dibuka lewat `?play=1` (pemutar langsung, jeda) agar bab tidak berpindah sendiri selama
 * pemeriksaan; alur "Kembali ke tur" memang sengaja memutar (`?resume=1`).
 */

interface WorldSnapshot {
  fingerprint: string;
  currentTime: string;
  eventCount: number;
  auditCount: number;
}

/** Potret keadaan dunia: sidik jejak, jam, jumlah peristiwa, dan jumlah catatan audit. */
async function worldSnapshot(request: APIRequestContext): Promise<WorldSnapshot> {
  const fp = await request.get("/api/v1/world/fingerprint");
  expect(fp.ok()).toBe(true);
  const fpJson = (await fp.json()) as {
    fingerprint: string;
    currentTime: string;
    eventCount: number;
  };
  const audit = await request.get("/api/v1/world/audit?since=0");
  expect(audit.ok()).toBe(true);
  const auditJson = (await audit.json()) as { count: number };
  return {
    fingerprint: fpJson.fingerprint,
    currentTime: fpJson.currentTime,
    eventCount: fpJson.eventCount,
    auditCount: auditJson.count,
  };
}

function watchErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const badResponses: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const lokasi = msg.location().url;
      consoleErrors.push(`[${page.url()}] ${msg.text()}${lokasi ? ` @ ${lokasi}` : ""}`);
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(`[${page.url()}] ${err.message}`);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`);
  });
  return { consoleErrors, pageErrors, badResponses };
}

function normalisasi(teks: string): string {
  return teks.replace(/\s+/g, " ").trim();
}

/** Buka bab pada pemutar langsung (jeda) dan tunggu panggung serta sorotan siap. */
async function bukaBabJeda(page: Page, bab: number): Promise<void> {
  await page.goto(`/tur/${bab}?play=1&dwellMs=60000`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
    `BAB ${bab} / ${TOUR_TOTAL_BAB}`,
    { timeout: 30_000 }
  );
  await expect(page.getByTestId("tour-stage-container")).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId("tour-spotlight-box")).toBeVisible({ timeout: 45_000 });
}

interface HasilSerahTerima {
  /** Nilai `focus` pada tautan "Penuh". */
  focusId: string;
  /** Teks elemen sorotan di panggung (iframe) sebelum membuka modul penuh. */
  teksPanggung: string;
  /** Sidik jejak dunia sebelum Penuh. */
  awal: WorldSnapshot;
  /** Permintaan `POST /api/v1/world/reset` sejak "Penuh" diklik (harus kosong sepanjang alur). */
  resets: string[];
}

/**
 * Alur G13 untuk satu bab: tombol "Penuh" membawa `from=tur-N`, `role`, `focus` ke modul asli;
 * halaman modul menyorot entitas yang sama sekilas dan menawarkan "Kembali ke tur".
 * Mengembalikan keadaan agar pemanggil dapat menambahkan pemeriksaan khusus bab.
 */
async function bukaModulPenuh(
  page: Page,
  request: APIRequestContext,
  opsi: {
    bab: number;
    route: string;
    roleId: string;
    focusBoleh: readonly string[];
    /**
     * `false` bila isi elemen sorotan memang berubah tiap pemuatan (mis. waktu hitung QRD yang
     * diukur): yang dibandingkan hanya bentuknya, bukan nilainya.
     */
    samaTeks?: boolean;
  }
): Promise<HasilSerahTerima> {
  const awal = await worldSnapshot(request);
  const frame = page.frameLocator('[data-testid="tour-stage-iframe"]');

  const penuh = page.getByTestId("tour-open-full-route");
  const href = await penuh.getAttribute("href");
  expect(href, "tautan Penuh harus ada").not.toBeNull();
  const tujuan = new URL(href ?? "", "http://localhost");
  expect(tujuan.pathname).toBe(opsi.route);
  expect(tujuan.searchParams.get("from")).toBe(`tur-${opsi.bab}`);
  expect(tujuan.searchParams.get("role")).toBe(opsi.roleId);
  const focusId = tujuan.searchParams.get("focus") ?? "";
  expect(opsi.focusBoleh, `focus ${focusId} harus salah satu sorotan bab ${opsi.bab}`).toContain(
    focusId
  );

  const teksPanggung = normalisasi(await frame.getByTestId(focusId).first().innerText());

  const resets: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/api/v1/world/reset")) {
      resets.push(req.url());
    }
  });

  await penuh.click();
  await expect(page).toHaveURL(new RegExp(`${opsi.route}\\?`));
  const kini = new URL(page.url());
  expect(kini.searchParams.get("from")).toBe(`tur-${opsi.bab}`);
  expect(kini.searchParams.get("role")).toBe(opsi.roleId);
  expect(kini.searchParams.get("focus")).toBe(focusId);

  // Entitas yang sama muncul di modul penuh dan disorot sekilas.
  const fokus = page.getByTestId(focusId).first();
  await expect(fokus).toBeVisible({ timeout: 25_000 });
  await expect(fokus).toHaveAttribute("data-tour-handoff", "active", { timeout: 15_000 });
  const teksPenuh = normalisasi(await fokus.innerText());
  if (opsi.samaTeks === false) {
    expect(teksPenuh, "elemen sorotan modul penuh tidak boleh kosong").not.toBe("");
    expect(teksPanggung, "elemen sorotan panggung tidak boleh kosong").not.toBe("");
  } else {
    expect(teksPenuh, `entitas ${focusId} harus sama dengan di panggung`).toBe(teksPanggung);
  }

  // Pil "Kembali ke tur" menunjuk bab yang sama dan memakai `resume=1`.
  await expect(page.getByTestId("tour-return-pill")).toBeVisible();
  const tombolKembali = page.getByTestId("tour-return-btn");
  await expect(tombolKembali).toContainText(`Bab ${opsi.bab}`);
  await expect(tombolKembali).toHaveAttribute("href", `/tur/${opsi.bab}?resume=1`);

  // Sorotan hanya sekilas (3 detik), tidak menempel.
  await expect(fokus).not.toHaveAttribute("data-tour-handoff", "active", { timeout: 10_000 });

  return { focusId, teksPanggung, awal, resets };
}

/** "Kembali ke tur": melanjutkan bab yang sama, tanpa mereset dunia dan tanpa mengubahnya. */
async function kembaliKeTur(
  page: Page,
  request: APIRequestContext,
  bab: number,
  hasil: HasilSerahTerima
): Promise<void> {
  await page.getByTestId("tour-return-btn").click();
  // Pemutar segera merapikan URL (membuang `resume=1`), jadi hanya jalurnya yang diperiksa;
  // `resume=1` sendiri sudah dipastikan lewat href tombol "Kembali ke tur".
  await expect(page).toHaveURL(new RegExp(`/tur/${bab}(\\?|$)`));
  await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
    `BAB ${bab} / ${TOUR_TOTAL_BAB}`,
    { timeout: 30_000 }
  );
  // Resume tidak lewat poster/pembuka: langsung memutar bab yang sama.
  await expect(page.getByTestId("tour-player-root")).toHaveAttribute("data-state", "playing", {
    timeout: 60_000,
  });
  expect(hasil.resets, "resume tidak boleh mereset dunia").toEqual([]);
  const sesudah = await worldSnapshot(request);
  expect(sesudah.fingerprint).toBe(hasil.awal.fingerprint);
  expect(sesudah.currentTime).toBe(hasil.awal.currentTime);
  expect(sesudah.eventCount).toBe(hasil.awal.eventCount);
  expect(sesudah.auditCount).toBe(hasil.awal.auditCount);
}

test.describe("N19-5 — Ambil alih ⇄ modul penuh, presenter, dan Ringkasan penutup", () => {
  test("1. Ambil alih Bab 15: What-If Kelas A non-mutatif, Penuh membawa entitas yang sama, Kembali ke tur melanjutkan Bab 15", async ({
    page,
    request,
  }) => {
    test.setTimeout(240_000);
    const { consoleErrors, pageErrors, badResponses } = watchErrors(page);
    await bukaBabJeda(page, 15);
    const frame = page.frameLocator('[data-testid="tour-stage-iframe"]');
    const awal = await worldSnapshot(request);

    // Ambil alih di tempat: What-If Kelas A hanya hitungan, dunia tidak berubah.
    await page.getByTestId("tour-takeover-btn").click();
    await expect(page.getByTestId("tour-takeover-banner")).toBeVisible();
    await expect(page.getByTestId("tour-player-root")).toHaveAttribute("data-state", "takeover");
    await expect(frame.getByTestId("what-if-panel")).toBeVisible();
    await frame.getByTestId("whatif-run-btn").click();
    await expect(frame.getByTestId("whatif-kelas-badge")).toContainText("KELAS A");
    expect(await worldSnapshot(request)).toEqual(awal);

    await page.getByTestId("tour-resume-btn").click();
    await expect(page.getByTestId("tour-takeover-banner")).toHaveCount(0);

    // Penuh → modul asli (/kelas-respons) dengan serah-terima.
    const hasil = await bukaModulPenuh(page, request, {
      bab: 15,
      route: "/kelas-respons",
      roleId: "pimpinan_pwm",
      focusBoleh: ["kelas-respons-badge"],
    });

    // What-If di modul penuh juga non-mutatif.
    await expect(page.getByTestId("what-if-panel")).toBeVisible();
    await page.getByTestId("whatif-run-btn").click();
    await expect(page.getByTestId("whatif-kelas-badge")).toContainText("KELAS A");
    expect(await worldSnapshot(request)).toEqual(hasil.awal);

    await kembaliKeTur(page, request, 15, hasil);

    expect(
      consoleErrors,
      `Console errors: ${consoleErrors.join(" | ")} · Respons ≥400: ${badResponses.join(" | ")}`
    ).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. Ambil alih Bab 11: Penuh membawa entitas QRD yang sama, Kembali ke tur melanjutkan Bab 11", async ({
    page,
    request,
  }) => {
    test.setTimeout(240_000);
    const { consoleErrors, pageErrors, badResponses } = watchErrors(page);
    await bukaBabJeda(page, 11);

    // Ambil alih lalu kembali ke tur otomatis: tombol Penuh tetap membawa serah-terima bab 11.
    await page.getByTestId("tour-takeover-btn").click();
    await expect(page.getByTestId("tour-takeover-banner")).toBeVisible();
    await page.getByTestId("tour-resume-btn").click();
    await expect(page.getByTestId("tour-takeover-banner")).toHaveCount(0);

    const hasil = await bukaModulPenuh(page, request, {
      bab: 11,
      route: "/qrd",
      roleId: "operator_sleman",
      focusBoleh: ["qrd-elapsed-ms", "qrd-why-panel"],
      // Waktu hitung QRD diukur ulang tiap pemuatan; entitasnya sama, nilainya tidak harus sama.
      samaTeks: false,
    });
    await kembaliKeTur(page, request, 11, hasil);

    expect(
      consoleErrors,
      `Console errors: ${consoleErrors.join(" | ")} · Respons ≥400: ${badResponses.join(" | ")}`
    ).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("3. Penuh = jam dunia yang sama: lencana/angka Siaga, Kebutuhan, Kelas Respons, dan Dampak identik dengan panggung tur", async ({
    page,
    request,
  }) => {
    test.setTimeout(240_000);
    const { consoleErrors, pageErrors, badResponses } = watchErrors(page);

    // Modul yang titik periksa bawaannya berbeda dari jam dunia (Siaga 05:45, Kebutuhan "sleman",
    // Kelas Respons 09:30, Dampak 09:00) harus mengikuti jam dunia saat dibuka dari tur.
    const modul = [
      { bab: 2, waktu: "05:50", route: "/siaga", roleId: "ketua_mdmc_diy", focusId: "siaga-badge-sleman" },
      { bab: 9, waktu: "09:15", route: "/kebutuhan", roleId: "operator_sleman", focusId: "unknown-capacity-warning" },
      { bab: 10, waktu: "09:30", route: "/kelas-respons", roleId: "pimpinan_pdm_sleman", focusId: "kelas-respons-badge" },
      { bab: 14, waktu: "13:00", route: "/dampak", roleId: "operator_bantul", focusId: "impact-affected" },
      { bab: 15, waktu: "13:20", route: "/kelas-respons", roleId: "pimpinan_pwm", focusId: "kelas-respons-badge" },
    ] as const;

    const reset = await request.post("/api/v1/world/reset", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { seed: 2026 },
    });
    expect(reset.ok()).toBe(true);

    /** Teks elemen setelah isinya berhenti berubah (panel memuat data setelah kerangka tampil). */
    const teksStabil = async (focusId: string): Promise<string> => {
      const el = page.getByTestId(focusId).first();
      await expect(el).toBeVisible({ timeout: 30_000 });
      let sebelumnya = "";
      for (let i = 0; i < 20; i += 1) {
        await page.waitForTimeout(400);
        const kini = normalisasi(await el.innerText());
        if (kini !== "" && kini === sebelumnya) return kini;
        sebelumnya = kini;
      }
      return sebelumnya;
    };

    for (const m of modul) {
      const adv = await request.post("/api/v1/world/advance", {
        headers: { "x-mdis-role": "operator_diy" },
        data: { to: m.waktu },
      });
      expect(adv.ok()).toBe(true);

      await page.goto(`${m.route}?tourStage=1&role=${m.roleId}`, { waitUntil: "domcontentloaded" });
      const teksPanggung = await teksStabil(m.focusId);

      await page.goto(`${m.route}?from=tur-${m.bab}&role=${m.roleId}&focus=${m.focusId}`, {
        waitUntil: "domcontentloaded",
      });
      const teksPenuh = await teksStabil(m.focusId);
      expect(teksPanggung, `Bab ${m.bab} ${m.route}: panggung`).not.toBe("");
      expect(teksPenuh, `Bab ${m.bab} ${m.route}: modul penuh = panggung`).toBe(teksPanggung);
      await expect(page.getByTestId("tour-return-pill")).toBeVisible();
    }

    expect(
      consoleErrors,
      `Console errors: ${consoleErrors.join(" | ")} · Respons ≥400: ${badResponses.join(" | ")}`
    ).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("4. Parameter serah-terima yang tidak sahih diabaikan tanpa galat; tanpa from=tur-N tak ada pil", async ({
    page,
  }) => {
    const { consoleErrors, pageErrors, badResponses } = watchErrors(page);

    // Bab di luar 1–20 → tidak ada pil.
    await page.goto("/qrd?from=tur-99&focus=qrd-elapsed-ms", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("qrd-elapsed-ms").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("tour-return-pill")).toHaveCount(0);

    // Tanpa parameter from → tidak ada pil.
    await page.goto("/qrd", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("qrd-elapsed-ms").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("tour-return-pill")).toHaveCount(0);

    // `focus` berbahaya → pil tetap ada, tetapi tidak ada elemen yang disorot.
    await page.goto(`/qrd?from=tur-11&focus=${encodeURIComponent('x"] , body [data-y="')}`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("tour-return-pill")).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    await expect(page.locator("[data-tour-handoff]")).toHaveCount(0);
    await expect(page.getByTestId("tour-return-btn")).toHaveAttribute("href", "/tur/11?resume=1");

    expect(
      consoleErrors,
      `Console errors: ${consoleErrors.join(" | ")} · Respons ≥400: ${badResponses.join(" | ")}`
    ).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("5. Sentuhan pengunjung di panggung menjeda tur; chip 'Lanjutkan tur' melanjutkannya", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.goto("/tur/3?autoplay=1&dwellMs=60000", { waitUntil: "domcontentloaded" });
    const root = page.getByTestId("tour-player-root");
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 3 / ${TOUR_TOTAL_BAB}`,
      { timeout: 30_000 }
    );
    await expect(root).toHaveAttribute("data-state", "playing", { timeout: 60_000 });
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("tour-continue-chip")).toHaveCount(0);

    // Klik sungguhan (pointerdown tepercaya) di sudut panggung → jeda + chip.
    const kotak = (await page.getByTestId("tour-stage-iframe").boundingBox())!;
    await page.mouse.click(kotak.x + 6, kotak.y + 6);
    await expect(root).toHaveAttribute("data-state", "paused", { timeout: 10_000 });
    const chip = page.getByTestId("tour-continue-chip");
    await expect(chip).toBeVisible();
    await expect(chip).toContainText("Lanjutkan tur");
    await expect(page.getByTestId("tour-play-pause-btn")).toContainText("Putar");
    const tinggiChip = (await chip.boundingBox())!.height;
    expect(tinggiChip).toBeGreaterThanOrEqual(43.5);

    await chip.click();
    await expect(root).toHaveAttribute("data-state", "playing", { timeout: 10_000 });
    await expect(chip).toHaveCount(0);
    await expect(page.getByTestId("tour-play-pause-btn")).toContainText("Jeda");

    // Jeda manual lewat tombol Jeda bukan "sentuhan": tidak memunculkan chip.
    await page.getByTestId("tour-play-pause-btn").click();
    await expect(root).toHaveAttribute("data-state", "paused");
    await expect(page.getByTestId("tour-continue-chip")).toHaveCount(0);
  });

  test("6. Presenter: P/tombol → kolom narasi ±30%, Catatan di jendela kedua tersinkron, kursor sembunyi 2 dtk, B/R/F berfungsi", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const { consoleErrors, pageErrors, badResponses } = watchErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    // Bab 2 → 3: keduanya memakai panggung iframe (Bab 6, 7, dan 20 memakai layar HP relawan).
    await bukaBabJeda(page, 2);
    const root = page.getByTestId("tour-player-root");
    const frame = page.frameLocator('[data-testid="tour-stage-iframe"]');

    const rasio = async (): Promise<number> => {
      const aside = (await page.getByTestId("tour-player-grid").locator("aside").boundingBox())!;
      const stage = (await page.locator("[data-tour-stage]").boundingBox())!;
      return aside.width / (aside.width + stage.width);
    };

    await expect(root).toHaveAttribute("data-presenter", "0");
    await expect(page.getByTestId("tour-presenter-btn")).toHaveAttribute("aria-pressed", "false");
    const biasa = await rasio();
    expect(biasa).toBeGreaterThan(0.34);
    expect(biasa).toBeLessThan(0.42);

    // P: presenter aktif, jendela Catatan terbuka (gestur pengguna nyata).
    const popupPromise = page.waitForEvent("popup");
    await page.keyboard.press("p");
    const catatan = await popupPromise;
    await catatan.waitForLoadState("domcontentloaded");
    expect(new URL(catatan.url()).pathname).toBe("/tur/notes");
    await expect(root).toHaveAttribute("data-presenter", "1");
    await expect(page.getByTestId("tour-presenter-btn")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(rasio, { timeout: 10_000 }).toBeGreaterThan(0.26);
    expect(await rasio()).toBeLessThan(0.34);
    await expect(catatan.getByTestId("presenter-active-bab")).toContainText("Bab 2 / 20");

    // Kursor: sembunyi setelah ±2 dtk diam; bangun saat bergerak.
    await page.mouse.move(700, 450);
    await expect(root).toHaveAttribute("data-cursor-hidden", "1", { timeout: 8_000 });
    expect(await root.evaluate((el) => getComputedStyle(el).cursor)).toBe("none");
    await page.mouse.move(180, 450);
    await expect(root).toHaveAttribute("data-cursor-hidden", "0");
    await expect(root).toHaveAttribute("data-cursor-hidden", "1", { timeout: 8_000 });

    // Gerak di dalam panggung (iframe) juga membangunkan kursor lewat jembatan, lalu sembunyi lagi
    // di kedua sisi (akar pemutar dan <html> iframe).
    const kotak = (await page.getByTestId("tour-stage-iframe").boundingBox())!;
    await page.mouse.move(kotak.x + 200, kotak.y + 200);
    await page.mouse.move(kotak.x + 240, kotak.y + 240);
    await expect(root).toHaveAttribute("data-cursor-hidden", "0");
    await expect(root).toHaveAttribute("data-cursor-hidden", "1", { timeout: 8_000 });
    await expect(frame.locator("html")).toHaveAttribute("data-tour-cursor", "hidden", {
      timeout: 8_000,
    });

    // Catatan mengikuti Pemutar (BroadcastChannel) saat presenter aktif.
    await page.bringToFront();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText("BAB 3 / 20");
    await expect(catatan.getByTestId("presenter-active-bab")).toContainText("Bab 3 / 20");

    // B (hitam layar) dan R (ulang bab) tetap berfungsi dalam mode presenter.
    await page.keyboard.press("b");
    await expect(page.getByTestId("tour-blackout-overlay")).toBeVisible();
    await page.keyboard.press("b");
    await expect(page.getByTestId("tour-blackout-overlay")).toHaveCount(0);
    await expect(page.getByTestId("tour-stage-iframe")).toHaveAttribute("src", /_tk=bab-3-r0-/, {
      timeout: 45_000,
    });
    await page.keyboard.press("r");
    await expect(page.getByTestId("tour-stage-iframe")).toHaveAttribute("src", /_tk=bab-3-r1-/, {
      timeout: 45_000,
    });

    // F tidak boleh menimbulkan galat (layar penuh bisa ditolak di mesin tanpa layar).
    await page.keyboard.press("f");
    await page.waitForTimeout(500);
    await expect(root).toBeVisible();

    // P lagi: presenter mati, tata letak kembali ±38/62 dan kursor muncul.
    await page.keyboard.press("p");
    await expect(root).toHaveAttribute("data-presenter", "0");
    await expect(root).toHaveAttribute("data-cursor-hidden", "0");
    await expect.poll(rasio, { timeout: 10_000 }).toBeGreaterThan(0.34);
    await catatan.close();

    expect(
      consoleErrors,
      `Console errors: ${consoleErrors.join(" | ")} · Respons ≥400: ${badResponses.join(" | ")}`
    ).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("7. ?present=1 membuka pemutar langsung dalam tata letak presenter (30/70) tanpa membuka jendela atau layar penuh", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const popups: string[] = [];
    page.on("popup", (p) => popups.push(p.url()));
    await page.goto("/tur/2?play=1&present=1&dwellMs=60000", { waitUntil: "domcontentloaded" });
    const root = page.getByTestId("tour-player-root");
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 2 / ${TOUR_TOTAL_BAB}`,
      { timeout: 30_000 }
    );
    await expect(root).toHaveAttribute("data-presenter", "1");
    await expect(page.getByTestId("tour-presenter-btn")).toHaveAttribute("aria-pressed", "true");
    const aside = (await page.getByTestId("tour-player-grid").locator("aside").boundingBox())!;
    const stage = (await page.locator("[data-tour-stage]").boundingBox())!;
    const rasio = aside.width / (aside.width + stage.width);
    expect(rasio).toBeGreaterThan(0.26);
    expect(rasio).toBeLessThan(0.34);
    expect(popups).toEqual([]);
    expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  });

  test("8. Ringkasan: enam angka (> 0) = /api/v1/tour/summary = narasi = lembar cetak; konstelasi 14/14, Coba sendiri, PDF, Kesiapan Pilot, Ulangi tur", async ({
    page,
    request,
  }) => {
    test.setTimeout(240_000);
    const { consoleErrors, pageErrors, badResponses } = watchErrors(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __printLog: string[] };
      w.__printLog = [];
      window.print = () => {
        const lembar = document.getElementById("summary-print-sheet");
        w.__printLog.push(lembar?.textContent ?? "");
      };
    });

    await page.goto("/tur/ringkasan?e2e=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible({ timeout: 60_000 });

    const ringkasanRes = await request.get("/api/v1/tour/summary");
    expect(ringkasanRes.ok()).toBe(true);
    const api = (await ringkasanRes.json()) as {
      ok: boolean;
      ringkasan: RingkasanAngka[];
      fingerprint: string;
      seed: number;
    };
    expect(api.ok).toBe(true);
    expect(api.ringkasan.map((item) => item.key)).toEqual([...RINGKASAN_KEYS]);

    // Enam angka: > 0, sama dengan API, sama di narasi.
    for (const item of api.ringkasan) {
      expect(item.value, `angka ${item.key} harus > 0`).toBeGreaterThan(0);
      await expect(page.getByTestId(`summary-num-${item.key}`)).toHaveAttribute(
        "data-state",
        "ready"
      );
      await expect(page.getByTestId(`summary-num-${item.key}-value`)).toHaveText(
        formatRingkasan(item)
      );
    }
    await expect(page.getByTestId("summary-six-numbers").locator("li")).toHaveCount(6);
    const narasi = page.getByTestId("tour-narrative-box");
    for (const item of api.ringkasan) {
      await expect(narasi).toContainText(formatRingkasan(item));
    }

    // Tak ada placeholder yang bocor sebagai 0/NaN/undefined/....
    const teksPanel = await page.getByTestId("tour-summary-panel").innerText();
    expect(teksPanel).not.toMatch(/\b(NaN|undefined|null)\b/);
    expect(teksPanel).not.toContain("...");
    expect(teksPanel).not.toContain("menunggu data");

    // Sidik jejak dan bab selesai.
    await expect(page.getByTestId("summary-fingerprint")).toContainText(api.fingerprint);
    await expect(page.getByTestId("summary-chapters-completed")).toHaveText("20 / 20");
    // Kelas Respons selalu berlabel "Internal MDMC (usulan)" (AGENTS.md §4.1), tepat di sebelah lencana.
    const kelasAktif = page.getByTestId("summary-active-class");
    await expect(kelasAktif).toContainText(/^KELAS [ABC]$/);
    await expect(kelasAktif.locator("xpath=..")).toContainText("Internal MDMC (usulan)");

    // Konstelasi 14 modul + "Coba sendiri": 14 tautan nyata yang semuanya terbuka (HTTP 200).
    await expect(page.getByTestId("summary-constellation-count")).toContainText("14 / 14");
    const tautan = page.getByTestId("summary-coba-sendiri").locator("a");
    expect(await tautan.count()).toBe(14);
    for (let i = 0; i < 14; i += 1) {
      const href = await tautan.nth(i).getAttribute("href");
      expect(href, `tautan Coba sendiri #${i + 1}`).toBeTruthy();
      const res = await request.get(href ?? "/");
      expect(res.status(), `GET ${href}`).toBe(200);
    }

    // Tautan Kesiapan Pilot, SITREP, dan PDF Ringkasan Hari.
    await expect(page.getByTestId("summary-pilot-link")).toHaveAttribute("href", "/kesiapan-pilot");
    const pdfHref = await page.getByTestId("summary-pdf-download-btn").getAttribute("href");
    expect(pdfHref).toBe("/api/v1/docs/export?type=ringkasan_hari&format=pdf");
    const pdfRes = await request.get(pdfHref ?? "");
    expect(pdfRes.ok()).toBe(true);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
    // (Jangan menaruh isi biner PDF ke dalam asersi: pesan galatnya menjadi sampah.)
    const pdfBytes = await pdfRes.body();
    expect(pdfBytes.subarray(0, 4).toString("latin1")).toBe("%PDF");
    const pdfServer = await PDFDocument.load(pdfBytes);
    expect(pdfServer.getPageCount(), "PDF Ringkasan Hari harus tepat 2 halaman").toBe(2);

    // Cetak: window.print dipanggil dengan lembar yang memuat angka yang sama.
    await page.getByTestId("summary-print-btn").click();
    const log = await page.evaluate(
      () => (window as unknown as { __printLog: string[] }).__printLog
    );
    expect(log).toHaveLength(1);
    const lembar = log[0] ?? "";
    for (const item of api.ringkasan) {
      expect(lembar, `lembar cetak memuat ${item.key}`).toContain(formatRingkasan(item));
    }
    expect(lembar).toContain("DRAF · SIMULASI");
    expect(lembar).toContain("Internal MDMC (usulan)");
    expect(lembar).toContain(api.fingerprint);
    expect(lembar).not.toMatch(/\b(NaN|undefined)\b/);

    // Gaya cetak: hanya lembar yang tampil, terang, dua halaman A4 berwatermark.
    await page.emulateMedia({ media: "print" });
    const sheet = page.locator("#summary-print-sheet");
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId("tour-summary-panel")).toBeHidden();
    await expect(sheet.locator("[data-print-page]")).toHaveCount(2);
    expect(
      await sheet.evaluate((el) => getComputedStyle(el.querySelector(".mdis-print-watermark")!).position)
    ).toBe("fixed");
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
      "rgb(255, 255, 255)"
    );
    const pdfCetak = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    const dokumenCetak = await PDFDocument.load(pdfCetak);
    expect(dokumenCetak.getPageCount(), "lembar cetak harus tepat dua halaman").toBe(2);
    await page.emulateMedia({ media: "screen" });
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible();

    // Ulangi tur → kembali ke Bab 1.
    await page.getByTestId("summary-restart-btn").click();
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText(
      `BAB 1 / ${TOUR_TOTAL_BAB}`,
      { timeout: 45_000 }
    );
    await expect(page.getByTestId("tour-summary-panel")).toHaveCount(0);

    expect(
      consoleErrors,
      `Console errors: ${consoleErrors.join(" | ")} · Respons ≥400: ${badResponses.join(" | ")}`
    ).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("9. Ringkasan di ponsel 390×844: tanpa gulir horizontal, semua kontrol ≥ 44 px, angka tetap utuh", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { consoleErrors, pageErrors, badResponses } = watchErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/tur/ringkasan?e2e=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("summary-six-numbers").locator("li")).toHaveCount(6);

    const overflow = await page.evaluate(() => ({
      doc: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      inner: window.innerWidth,
    }));
    expect(overflow.doc).toBeLessThanOrEqual(overflow.inner);
    expect(overflow.body).toBeLessThanOrEqual(overflow.inner);

    // Setiap tombol/tautan di dalam panel ringkasan (juga yang di bawah lipatan) ≥ 44 px.
    const terlaluKecil = await page.evaluate(() => {
      const panel = document.querySelector('[data-testid="tour-summary-panel"]');
      const hasil: string[] = [];
      if (!panel) return ["panel ringkasan tidak ditemukan"];
      for (const el of panel.querySelectorAll<HTMLElement>("button, a[href]")) {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        if (r.width < 43.5 || r.height < 43.5) {
          const nama = el.getAttribute("data-testid") ?? el.tagName.toLowerCase();
          hasil.push(`${nama} ${Math.round(r.width)}×${Math.round(r.height)}`);
        }
      }
      return hasil;
    });
    expect(terlaluKecil, `Kontrol < 44px: ${terlaluKecil.join(", ")}`).toEqual([]);

    expect(
      consoleErrors,
      `Console errors: ${consoleErrors.join(" | ")} · Respons ≥400: ${badResponses.join(" | ")}`
    ).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("10. Coba sendiri: modul dari Ringkasan terbuka dalam Simulasi pada jam dunia hari tur; Kembali ke Ringkasan pulang", async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const { consoleErrors, pageErrors, badResponses } = watchErrors(page);

    await page.goto("/tur/ringkasan?e2e=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("summary-chapters-completed")).toHaveText("20 / 20");

    // Setiap tautan Coba sendiri menandai asal Ringkasan (G18: terbuka dengan keadaan hari tur).
    const tautan = page.getByTestId("summary-coba-sendiri").locator("a");
    expect(await tautan.count()).toBe(14);
    for (let i = 0; i < 14; i += 1) {
      const href = (await tautan.nth(i).getAttribute("href")) ?? "";
      const url = new URL(href, "http://localhost");
      expect(url.searchParams.get("from"), `tautan Coba sendiri #${i + 1} (${href})`).toBe(
        "tur-ringkasan"
      );
    }

    const awal = await worldSnapshot(request);
    await page.getByTestId("summary-try-kelas").click();
    await expect(page).toHaveURL(/\/kelas-respons\?/);

    // Keadaan hari tur: Simulasi + jam dunia 22:00 → Kelas B aktif (bukan titik periksa bawaan 09:30 = Kelas C).
    await expect(page.getByTestId("kelas-respons-badge")).toContainText("KELAS B", {
      timeout: 30_000,
    });

    // Pil kembali menunjuk Ringkasan (bukan bab), dan membuka modul tidak mengubah dunia.
    await expect(page.getByTestId("tour-return-pill")).toBeVisible();
    const kembali = page.getByTestId("tour-return-btn");
    await expect(kembali).toContainText("Kembali ke Ringkasan");
    await expect(kembali).toHaveAttribute("href", "/tur/ringkasan");
    expect(await worldSnapshot(request)).toEqual(awal);

    await kembali.click();
    await expect(page).toHaveURL(/\/tur\/ringkasan/);
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("summary-chapters-completed")).toHaveText("20 / 20");
    expect(await worldSnapshot(request)).toEqual(awal);

    expect(
      consoleErrors,
      `Console errors: ${consoleErrors.join(" | ")} · Respons ≥400: ${badResponses.join(" | ")}`
    ).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
