import { expect, test } from "@playwright/test";
import {
  baseLiveIncident,
  openOpsConnection,
  removeLiveIncidents,
  seedImpactSnapshot,
  seedLiveIncidents,
} from "./helpers/seedLiveImpact";

/** N25-9: kejadian Live fiktif untuk mengaudit Panel Penilaian Dampak + Kartu Tindakan (disemai ke opsDb uji). */
const N25_DETAIL_ID = "live_e2e_n259_nodead";

interface MainRoute {
  path: string;
  name: string;
  /** `data-testid` yang harus tampak sebelum diaudit (rute yang memuat pemutar secara malas). */
  ready?: string;
  /**
   * Rute tur hidup di Mode Simulasi: pilihan mode tersimpan (yang berakhir "live" setelah audit
   * Beranda) disetel sementara ke simulasi selama rute ini, lalu dikembalikan.
   */
  simulasi?: boolean;
}

const MAIN_ROUTES: ReadonlyArray<MainRoute> = [
  { path: "/", name: "Beranda (Mode Pantau Live & Mode Simulasi DIY)" },
  { path: "/tur", name: "Tur 20 Bab (kartu Mode Live)", ready: "tour-live-guard-card" },
  {
    path: "/tur?mode=simulation&static=1",
    name: "Tur 20 Bab — Pembuka Sinematik",
    ready: "tour-opener",
    simulasi: true,
  },
  {
    path: "/tur/12",
    name: "Tur 20 Bab — Poster Bab Dingin",
    ready: "tour-poster",
    simulasi: true,
  },
  {
    path: "/tur/12?play=1",
    name: "Tur 20 Bab — Pemutar (desktop)",
    ready: "tour-player-root",
    simulasi: true,
  },
  {
    path: "/tur/ringkasan",
    name: "Ringkasan Akhir Hari 22:00",
    ready: "tour-summary-panel",
    simulasi: true,
  },
  { path: "/tur/notes", name: "Presenter Notes (BroadcastChannel)" },
  { path: "/siaga", name: "Tingkat Siaga BMKG" },
  { path: "/aturan", name: "Pustaka Aturan" },
  { path: "/jalur", name: "Dua Jalur Komunikasi & Lapor Naik" },
  { path: "/field", name: "Laporan Lapangan Luring" },
  { path: "/asesmen", name: "Formulir Asesmen I-X" },
  { path: "/dampak", name: "Estimasi Dampak & Model Bahaya" },
  { path: "/kebutuhan", name: "Mesin Kebutuhan 7 Bencana" },
  { path: "/kelas-respons", name: "Kelas Respons C/B/A & What-If" },
  { path: "/qrd", name: "Quick Response Dispatch & Radio" },
  { path: "/posko", name: "Poskor, Posyan, Relawan, & Draf DOCX/PDF" },
  { path: "/lazismu", name: "Lazismu & Laporan Publik" },
  { path: "/meal", name: "MEAL & Klarifikasi Hoaks" },
  { path: "/sitrep", name: "SITREP A-L & Versi WA" },
  { path: "/kesiapan-pilot", name: "Kesiapan Pilot 5 PDM & 38 PWM" },
  { path: "/kejadian", name: "Direktori Bencana Nasional & DIY" },
  // N20-3: tab "Tinjauan Filter" dibuka lewat hash. Diletakkan di antara dua rute berbeda agar setiap
  // `goto` berupa navigasi penuh (navigasi hash-saja tidak mengembalikan respons HTTP).
  {
    path: "/sumber-data#tinjauan-filter",
    name: "Dashboard Sumber Data — Tab Tinjauan Filter & Kamus USULAN",
    ready: "filter-review-panel",
  },
  { path: "/gunung-api", name: "Direktori Gunung Api & Darwin VAAC" },
  { path: "/sumber-data", name: "Dashboard Kesehatan Sumber Data" },
  // N21-2: halaman masuk Mode Live (formulir, tombol tampilkan kata sandi, tombol Masuk).
  { path: "/masuk", name: "Masuk — Mode Live", ready: "login-form" },
  // N25-10: tab "Impor Laporan Resmi" (tanpa login: tombol aksi nonaktif berpenjelasan, bukan mati).
  { path: "/sumber-data#impor-laporan-resmi", name: "Dashboard Sumber Data — Tab Impor Laporan Resmi", ready: "official-import-panel" },
  // N21-3: kebijakan privasi & klasifikasi data pribadi Mode Live.
  { path: "/privasi", name: "Privasi & Pelindungan Data Pribadi", ready: "privasi-page" },
  // N21-4: notifikasi relawan (kotak keluar, persetujuan, kanal).
  { path: "/notifikasi", name: "Notifikasi Relawan", ready: "notifikasi-page" },
  // Kotak masuk notifikasi pengerahan QRD per unit (Simulasi/Live).
  { path: "/kotak-masuk?mode=simulation", name: "Kotak Masuk Unit", ready: "unit-inbox-page" },
  // N21-5: registri sumber daya Live (formulir, konfirmasi, kedaluwarsa => unknown).
  { path: "/sumber-daya", name: "Sumber Daya Unit (Live)", ready: "sumber-daya-page" },
  // N22-2: arsip pascabencana (AAR, tindak lanjut, rehabilitasi-rekonstruksi).
  { path: "/arsip", name: "Arsip Pascabencana", ready: "arsip-page" },
  // N22-3: Mode Latihan tabletop (Live menampilkan pemberitahuan + tombol beralih).
  { path: "/latihan", name: "Mode Latihan", ready: "latihan-page" },
  // N22-4: uji pengguna anonim (tugas berwaktu + SUS).
  { path: "/uji-pengguna", name: "Uji Pengguna", ready: "uji-pengguna-page" },
  // N23-1: Briefing Pagi Ketua MDMC + Tanya Data.
  { path: "/briefing", name: "Briefing Pagi Ketua MDMC", ready: "briefing-page" },
  // N23-2: Rapat Harian -> notulen, tindak lanjut, Koordinasi.
  { path: "/rapat", name: "Rapat Harian", ready: "rapat-page" },
  // N23-3: Laporan Warga -> tiket, klaster, ground check.
  { path: "/laporan-warga", name: "Laporan Warga", ready: "laporan-warga-page" },
  // N23-4: Pemandu Modul (Misi Terpandu, Cerita Modul, Palet Perintah).
  { path: "/bantuan", name: "Bantuan: Misi & Cerita Modul", ready: "bantuan-page" },
  // N25-9: detail kejadian Live memuat Kartu Tindakan ("Yang perlu dilakukan") + Panel Penilaian Dampak.
  { path: `/kejadian/${N25_DETAIL_ID}`, name: "Detail Kejadian Live: Kartu Tindakan & Penilaian Dampak", ready: "impact-assessment-panel" },
];

interface DomAuditResult {
  buttonCount: number;
  linkCount: number;
  deadButtons: Array<{ text: string; testId: string | null; reason: string }>;
  deadLinks: Array<{ text: string; href: string; reason: string }>;
  internalHrefs: string[];
}

async function auditButtonsAndLinks(
  page: import("@playwright/test").Page
): Promise<DomAuditResult> {
  return page.evaluate(() => {
    function getReactProps(el: Element): Record<string, unknown> | null {
      const rec = el as unknown as Record<string, unknown>;
      const key = Object.keys(rec).find((k) => k.startsWith("__reactProps$"));
      if (!key) return null;
      const props = rec[key];
      return props && typeof props === "object"
        ? (props as Record<string, unknown>)
        : null;
    }

    function isVisible(el: HTMLElement): boolean {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }

    const deadButtons: Array<{ text: string; testId: string | null; reason: string }> =
      [];
    const deadLinks: Array<{ text: string; href: string; reason: string }> = [];
    const internalHrefs = new Set<string>();

    const buttons = Array.from(document.querySelectorAll("button")).filter((b) =>
      isVisible(b)
    );

    for (const btn of buttons) {
      const text = (
        btn.innerText ||
        btn.getAttribute("aria-label") ||
        btn.getAttribute("title") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim();
      const testId = btn.getAttribute("data-testid");
      const props = getReactProps(btn);

      if (!text) {
        deadButtons.push({
          text: "<tanpa label>",
          testId,
          reason: "Tombol tidak memiliki teks atau aria-label",
        });
        continue;
      }

      const hasReactOnClick = typeof props?.onClick === "function";
      const hasInlineOnClick = typeof btn.onclick === "function";
      // MapLibre GL NavigationControl memasang listener DOM native pada .maplibregl-ctrl button
      const isNativeMapLibreCtrl = Boolean(btn.closest(".maplibregl-ctrl"));
      const btnType = (btn.getAttribute("type") ?? "submit").toLowerCase();
      const parentForm = btn.closest("form");
      let isWiredSubmit = false;
      if (btnType === "submit" && parentForm) {
        const formProps = getReactProps(parentForm);
        isWiredSubmit =
          typeof formProps?.onSubmit === "function" ||
          Boolean(parentForm.getAttribute("action"));
      }

      if (
        !hasReactOnClick &&
        !hasInlineOnClick &&
        !isWiredSubmit &&
        !isNativeMapLibreCtrl
      ) {
        deadButtons.push({
          text,
          testId,
          reason: "Tombol tidak terhubung ke handler onClick maupun form onSubmit",
        });
      }
    }

    const links = Array.from(document.querySelectorAll("a")).filter((a) =>
      isVisible(a)
    );

    for (const link of links) {
      const rawHref = (link.getAttribute("href") ?? "").trim();
      const text = (
        link.innerText ||
        link.getAttribute("aria-label") ||
        link.getAttribute("title") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim();

      if (!rawHref || rawHref === "#" || rawHref.toLowerCase().startsWith("javascript:")) {
        deadLinks.push({
          text: text || "<tanpa teks>",
          href: rawHref || "<kosong>",
          reason: "Tautan mati (href kosong / # / javascript:)",
        });
        continue;
      }

      if (rawHref.startsWith("/")) {
        internalHrefs.add(rawHref);
      }
    }

    return {
      buttonCount: buttons.length,
      linkCount: links.length,
      deadButtons,
      deadLinks,
      internalHrefs: Array.from(internalHrefs),
    };
  });
}

test.describe("S-12 Audit Tombol Mati & Anggaran Performa", () => {
  test("crawl seluruh rute utama: 0 tombol mati, 0 tautan mati, 0 console/page error, dan klik interaktif berfungsi", async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    const ownOrigin = new URL(baseURL ?? "http://127.0.0.1:3000").origin;

    // Siapkan dunia simulasi penuh hingga 22:00 agar seluruh daftar, tombol aksi, & kartu terisi nyata
    const resetRes = await request.post("/api/v1/world/reset", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { seed: 2026 },
    });
    expect(resetRes.ok()).toBe(true);

    const advRes = await request.post("/api/v1/world/advance", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { to: "22:00" },
    });
    expect(advRes.ok()).toBe(true);

    const opsConn = await openOpsConnection();
    const n25Incident = baseLiveIncident(N25_DETAIL_ID, "Banjir uji audit tombol (fixture)");
    await seedLiveIncidents(opsConn, [n25Incident]);
    await seedImpactSnapshot(opsConn, n25Incident, "Banjir merendam 12 RT dengan tinggi air 70 cm.", "2026-12-13T06:00:00.000Z");

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const badResponses: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(`[${page.url()}] ${msg.text()}`);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(`[${page.url()}] ${err.message}`);
    });
    page.on("response", (res) => {
      const status = res.status();
      const url = res.url();
      if (status >= 500 || (status === 404 && url.startsWith(ownOrigin))) {
        badResponses.push(`${status} ${url}`);
      }
    });

    const allInternalHrefs = new Set<string>();
    let totalButtonsAudited = 0;
    let totalLinksAudited = 0;

    for (const route of MAIN_ROUTES) {
      let modeTersimpanSebelumnya: string | null = null;
      if (route.simulasi) {
        modeTersimpanSebelumnya = await page.evaluate(() => {
          const sebelumnya = window.localStorage.getItem("mdis_app_mode_v2");
          window.localStorage.setItem("mdis_app_mode_v2", "simulation");
          return sebelumnya;
        });
      }

      const response = await page.goto(route.path, { waitUntil: "domcontentloaded" });
      expect(
        response?.status(),
        `Rute ${route.path} (${route.name}) harus HTTP 200`
      ).toBe(200);

      // Tunggu hidrasi dan render panel utama (rute berpemutar malas menunggu panelnya benar-benar tampak)
      if (route.ready) {
        await page
          .locator(`[data-testid="${route.ready}"]`)
          .first()
          .waitFor({ state: "visible", timeout: 45_000 });
      }
      await page.waitForTimeout(350);

      const audit = await auditButtonsAndLinks(page);
      totalButtonsAudited += audit.buttonCount;
      totalLinksAudited += audit.linkCount;

      expect(
        audit.deadButtons,
        `Ditemukan tombol mati di ${route.path}: ${JSON.stringify(audit.deadButtons)}`
      ).toEqual([]);
      expect(
        audit.deadLinks,
        `Ditemukan tautan mati di ${route.path}: ${JSON.stringify(audit.deadLinks)}`
      ).toEqual([]);

      for (const href of audit.internalHrefs) {
        allInternalHrefs.add(href);
      }

      // Pada Beranda (/), uji juga mode satunya (Mode Simulasi DIY <-> Mode Pantau Live)
      if (route.path === "/") {
        const simBtn = page.getByTestId("mode-switch-simulasi");
        const liveBtn = page.getByTestId("mode-switch-live");
        await expect(simBtn).toBeVisible();
        await expect(liveBtn).toBeVisible();

        await simBtn.click();
        await page.waitForTimeout(350);
        const simAudit = await auditButtonsAndLinks(page);
        totalButtonsAudited += simAudit.buttonCount;
        totalLinksAudited += simAudit.linkCount;
        expect(simAudit.deadButtons).toEqual([]);
        expect(simAudit.deadLinks).toEqual([]);
        for (const href of simAudit.internalHrefs) {
          allInternalHrefs.add(href);
        }

        await liveBtn.click();
        await page.waitForTimeout(250);
        const liveAudit = await auditButtonsAndLinks(page);
        expect(liveAudit.deadButtons).toEqual([]);
        expect(liveAudit.deadLinks).toEqual([]);
      }

      if (route.simulasi) {
        await page.evaluate((sebelumnya) => {
          if (sebelumnya === null) window.localStorage.removeItem("mdis_app_mode_v2");
          else window.localStorage.setItem("mdis_app_mode_v2", sebelumnya);
        }, modeTersimpanSebelumnya);
      }
    }

    // Verifikasi seluruh tautan internal unik yang ditemukan merespons HTTP < 400
    for (const href of allInternalHrefs) {
      const res = await request.get(href);
      expect(
        res.status(),
        `Tautan internal ${href} harus merespons < 400`
      ).toBeLessThan(400);
    }

    // Uji klik interaktif nyata pada kontrol representatif lintas modul
    await page.goto("/kebutuhan", { waitUntil: "domcontentloaded" });
    const spmTab = page.getByTestId("needs-tab-spm");
    await expect(spmTab).toBeVisible();
    await spmTab.click();
    await expect(page.getByText(/Sphere 2018/i).first()).toBeVisible();

    const firstFormulaBtn = page.locator('[data-testid^="formula-btn-"]').first();
    await expect(firstFormulaBtn).toBeVisible();
    await firstFormulaBtn.click();
    await expect(page.getByTestId("formula-panel")).toBeVisible();

    await page.goto("/kelas-respons", { waitUntil: "domcontentloaded" });
    const whatIfTrigger = page.getByTestId("whatif-run-btn");
    await expect(whatIfTrigger).toBeVisible();
    await whatIfTrigger.click();
    await expect(page.getByTestId("whatif-result-card")).toBeVisible();

    await page.goto("/qrd", { waitUntil: "domcontentloaded" });
    const radioToggle = page.getByTestId("qrd-comms-toggle");
    await expect(radioToggle).toBeVisible();
    await radioToggle.click();
    await expect(page.getByTestId("qrd-radio-panel")).toBeVisible();

    await page.goto("/kesiapan-pilot", { waitUntil: "domcontentloaded" });
    const jawaBtn = page.getByRole("button", { name: "Jawa", exact: true }).first();
    await expect(jawaBtn).toBeVisible();
    await jawaBtn.click();
    await expect(page.getByText(/PWM Daerah Istimewa Yogyakarta/i).first()).toBeVisible();

    expect(totalButtonsAudited).toBeGreaterThan(50);
    expect(totalLinksAudited).toBeGreaterThan(30);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    await removeLiveIncidents(opsConn, [N25_DETAIL_ID]);
    expect(badResponses, `HTTP errors: ${badResponses.join(" | ")}`).toEqual([]);

    console.log(
      `[S-12 AUDIT RUTE] routes=${MAIN_ROUTES.length} | buttons_checked=${totalButtonsAudited} | links_checked=${totalLinksAudited} | internal_hrefs_verified=${allInternalHrefs.size} | dead=0`
    );
  });

  test("anggaran performa HTTP nyata: /world/reset <= 10 dtk, /tour/facts/[bab] <= 300 ms, dan /qrd <= 5 dtk", async ({
    request,
  }) => {
    // 1. /api/v1/world/reset <= 10.000 ms
    const tReset0 = performance.now();
    const resetRes = await request.post("/api/v1/world/reset", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { seed: 2026 },
    });
    const resetMs = Math.round((performance.now() - tReset0) * 100) / 100;
    expect(resetRes.status()).toBe(200);
    expect(resetMs, `POST /api/v1/world/reset (${resetMs} ms) melebihi 10.000 ms`).toBeLessThanOrEqual(
      10_000
    );

    // Majukan ke 22:00 untuk mengukur /facts dan /qrd pada beban penuh akhir hari
    const advRes = await request.post("/api/v1/world/advance", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { to: "22:00" },
    });
    expect(advRes.status()).toBe(200);

    // 2. /api/v1/tour/facts/[bab] <= 300 ms (hangatkan 1 request lalu ukur seluruh bab kunci)
    const warmRes = await request.get("/api/v1/tour/facts/1");
    expect(warmRes.status()).toBe(200);

    const chaptersToMeasure = [1, 2, 5, 8, 10, 14, 15, 17, 19, 20];
    const factTimings: number[] = [];
    for (const bab of chaptersToMeasure) {
      const t0 = performance.now();
      const res = await request.get(`/api/v1/tour/facts/${bab}`);
      const elapsed = Math.round((performance.now() - t0) * 100) / 100;
      factTimings.push(elapsed);

      expect(res.status()).toBe(200);
      const body = (await res.json()) as { ok: boolean; bab: number; done: boolean };
      expect(body.ok).toBe(true);
      expect(body.bab).toBe(bab);
      expect(body.done).toBe(true);
      expect(
        elapsed,
        `GET /api/v1/tour/facts/${bab} (${elapsed} ms) melebihi 300 ms`
      ).toBeLessThanOrEqual(300);
    }

    // 3. /api/v1/qrd <= 5.000 ms (Lahar Sleman & Gempa M5,9 + Mode Sinyal Putus)
    const qrdUrls = [
      "/api/v1/qrd?scenario=lahar_sleman",
      "/api/v1/qrd?scenario=gempa_bantul&comms=sinyal_putus",
    ];
    const qrdTimings: number[] = [];
    for (const url of qrdUrls) {
      const t0 = performance.now();
      const res = await request.get(url);
      const elapsed = Math.round((performance.now() - t0) * 100) / 100;
      qrdTimings.push(elapsed);

      expect(res.status()).toBe(200);
      const body = (await res.json()) as {
        ok: boolean;
        elapsedMs: number;
        plan: { selectedUnits: unknown[] };
      };
      expect(body.ok).toBe(true);
      expect(body.plan.selectedUnits.length).toBeGreaterThan(0);
      expect(body.elapsedMs).toBeLessThanOrEqual(5_000);
      expect(
        elapsed,
        `GET ${url} (${elapsed} ms) melebihi 5.000 ms`
      ).toBeLessThanOrEqual(5_000);
    }

    // 4. Verifikasi determinisme fingerprint antar-putaran seed=2026
    const fp1Res = await request.get("/api/v1/world/fingerprint");
    const fp1 = ((await fp1Res.json()) as { fingerprint: string }).fingerprint;

    await request.post("/api/v1/world/reset", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { seed: 2026 },
    });
    await request.post("/api/v1/world/advance", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { to: "22:00" },
    });
    const fp2Res = await request.get("/api/v1/world/fingerprint");
    const fp2 = ((await fp2Res.json()) as { fingerprint: string }).fingerprint;

    expect(fp1).toMatch(/^[a-f0-9]{64}$/);
    expect(fp2).toBe(fp1);

    const maxFactsMs = Math.max(...factTimings);
    const maxQrdMs = Math.max(...qrdTimings);
    console.log(
      `[S-12 PERFORMA] reset=${resetMs}ms (<=10000ms) | facts_max=${maxFactsMs}ms (<=300ms) | qrd_max=${maxQrdMs}ms (<=5000ms) | fp=${fp1}`
    );
  });
});
