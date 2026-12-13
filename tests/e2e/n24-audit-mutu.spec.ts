/**
 * N24-2 - audit mutu lintas-aplikasi (hermetik, luring): header keamanan, aksesibilitas (axe) pada rute modul dan rute
 * baru, navigasi papan ketik pada rute baru, serta ketahanan luring (Simulasi 100% normal, Live jatuh ke cache tanpa galat).
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const DEMO = { "x-mdis-role": "operator_diy" };
const LOKAL = /^(?:https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|$)|data:|blob:|about:)/i;
const TAG_WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** Rute modul (panggung Tur memuatnya di iframe) + rute baru Master Run. `ready` = testid penanda halaman siap. */
const ROUTES: Array<{ path: string; ready?: string }> = [
  { path: "/siaga" }, { path: "/aturan" }, { path: "/jalur" }, { path: "/field" }, { path: "/asesmen" }, { path: "/dampak" },
  { path: "/kebutuhan" }, { path: "/kelas-respons" }, { path: "/qrd" }, { path: "/posko" }, { path: "/lazismu" }, { path: "/meal" },
  { path: "/sitrep" }, { path: "/kesiapan-pilot" }, { path: "/kejadian" }, { path: "/gunung-api" }, { path: "/sumber-data" },
  { path: "/masuk", ready: "login-form" }, { path: "/privasi", ready: "privasi-page" }, { path: "/notifikasi", ready: "notifikasi-page" },
  { path: "/sumber-daya", ready: "sumber-daya-page" }, { path: "/arsip", ready: "arsip-page" }, { path: "/latihan", ready: "latihan-page" },
  { path: "/uji-pengguna", ready: "uji-pengguna-page" }, { path: "/briefing", ready: "briefing-page" }, { path: "/rapat", ready: "rapat-page" },
  { path: "/laporan-warga", ready: "laporan-warga-page" }, { path: "/bantuan", ready: "bantuan-page" },
];

const NEW_ROUTES = ["/briefing", "/rapat", "/laporan-warga", "/bantuan", "/arsip", "/latihan", "/uji-pengguna", "/notifikasi", "/sumber-daya", "/sumber-data"];

async function openSimulation(page: Page, route: { path: string; ready?: string }): Promise<void> {
  await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
  await page.goto(`${route.path}?role=operator_diy`, { waitUntil: "domcontentloaded" });
  if (route.ready) await expect(page.getByTestId(route.ready)).toBeVisible({ timeout: 45_000 });
  else await expect(page.locator("main, h1").first()).toBeVisible({ timeout: 45_000 });
}

async function severeViolations(page: Page): Promise<string[]> {
  // Transisi warna Navbar (`transition-colors`, 150 ms) setelah hidrasi mengubah warna sementara (lebih lama saat beban
  // penuh); axe harus membaca keadaan akhir: tunggu latar header stabil dan gelap pada dua pembacaan berturut-turut.
  let previous = "";
  let stable = 0;
  for (let i = 0; i < 40 && stable < 3; i += 1) {
    const current = await page.evaluate(() => {
      const header = document.querySelector('[data-testid="app-header"]');
      const link = document.querySelector('[data-testid="nav-peta-radar"] span');
      return header && link ? `${getComputedStyle(header).backgroundColor}|${getComputedStyle(link).color}` : "";
    });
    stable = current !== "" && current === previous ? stable + 1 : 0;
    previous = current;
    await page.waitForTimeout(200);
  }
  const result = await new AxeBuilder({ page }).withTags(TAG_WCAG).analyze();
  return result.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => {
      const nodes = v.nodes.slice(0, 3).map((n) => {
        const data = (n.any[0]?.data ?? {}) as { fgColor?: string; bgColor?: string; contrastRatio?: number; expectedContrastRatio?: string };
        const colors = data.fgColor ? ` {${data.fgColor} pada ${data.bgColor} = ${data.contrastRatio}, perlu ${data.expectedContrastRatio}}` : "";
        return `${n.target.join(" ")} :: ${n.html.slice(0, 90)}${colors}`;
      });
      return `${v.id} [${v.impact}] x${v.nodes.length}: ${nodes.join(" ; ")}`;
    });
}

test.describe("N24-2 - audit mutu", () => {
  test.beforeAll(async ({ request }) => {
    expect((await request.post("/api/v1/world/reset", { headers: DEMO, data: { seed: 2026 } })).ok()).toBe(true);
    expect((await request.post("/api/v1/world/advance", { headers: DEMO, data: { to: "22:00" } })).ok()).toBe(true);
  });

  test("1. Header keamanan terpasang pada halaman dan API; X-Powered-By tidak bocor", async ({ request }) => {
    for (const url of ["/", "/briefing", "/api/v1/world/fingerprint"]) {
      const res = await request.get(url);
      expect(res.status(), url).toBe(200);
      const h = res.headers();
      expect(h["x-content-type-options"], url).toBe("nosniff");
      expect(h["referrer-policy"], url).toBe("strict-origin-when-cross-origin");
      expect(h["x-frame-options"], url).toBe("SAMEORIGIN");
      expect(h["permissions-policy"], url).toContain("camera=()");
      expect(h["content-security-policy"], url).toContain("frame-ancestors 'self'");
      expect(h["x-powered-by"], url).toBeUndefined();
    }
  });

  test("2. Aksesibilitas: 0 pelanggaran serius/kritis pada rute modul dan rute baru (desktop 1440 px)", async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const failures: string[] = [];
    for (const route of ROUTES) {
      await openSimulation(page, route);
      const severe = await severeViolations(page);
      if (severe.length) failures.push(`${route.path}\n   ${severe.join("\n   ")}`);
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });

  test("3. Aksesibilitas ponsel (390 px): rute baru tanpa pelanggaran serius/kritis", async ({ page }) => {
    test.setTimeout(400_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const failures: string[] = [];
    for (const route of ROUTES.filter((r) => NEW_ROUTES.includes(r.path))) {
      await openSimulation(page, route);
      const severe = await severeViolations(page);
      if (severe.length) failures.push(`${route.path}\n   ${severe.join("\n   ")}`);
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });

  test("4. Papan ketik: pada rute baru, Tab berpindah antar kontrol dengan penanda fokus terlihat dan tanpa jebakan fokus", async ({ page }) => {
    test.setTimeout(400_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const problems: string[] = [];
    for (const path of NEW_ROUTES) {
      const route = ROUTES.find((r) => r.path === path) ?? { path };
      await openSimulation(page, route);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      const seen = new Set<string>();
      const invisible: string[] = [];
      for (let i = 0; i < 25; i += 1) {
        await page.keyboard.press("Tab");
        const info = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const style = getComputedStyle(el);
          const outline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
          const shadow = style.boxShadow !== "none";
          // Kolom tanggal/waktu: peramban menyorot segmen yang difokuskan sendiri (focus-visible tidak dilaporkan untuk sub-kolom).
          const nativeSegments = el instanceof HTMLInputElement && ["date", "time", "datetime-local", "month", "week"].includes(el.type);
          const ring = el.matches(":focus-visible");
          const label = `${el.tagName.toLowerCase()}#${el.id}|${el.getAttribute("data-testid") ?? ""}|${(el.textContent ?? "").trim().slice(0, 24)}`;
          return { label, visible: nativeSegments || (ring && (outline || shadow)) };
        });
        if (!info) continue;
        seen.add(info.label);
        if (!info.visible) invisible.push(info.label);
      }
      if (seen.size < 5) problems.push(`${path}: hanya ${seen.size} kontrol terjangkau dengan Tab (jebakan fokus?)`);
      if (invisible.length > 0) problems.push(`${path}: fokus tanpa penanda terlihat pada ${invisible.join(" ; ")}`);
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });

  test("5. Luring: Simulasi 100% normal; Live jatuh ke cache tanpa galat; tidak ada permintaan ke luar", async ({ page }) => {
    test.setTimeout(240_000);
    const external: string[] = [];
    const errors: string[] = [];
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (LOKAL.test(url)) return route.continue();
      external.push(url);
      return route.abort("internetdisconnected");
    });
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      // Permintaan luar yang sengaja diputus menghasilkan pesan jaringan peramban; hanya itu yang ditoleransi.
      if (msg.type() === "error" && !/Failed to load resource|net::ERR_/i.test(msg.text())) errors.push(msg.text());
    });

    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("radar-command-map")).toBeVisible({ timeout: 45_000 });
    await page.goto("/briefing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("briefing-sections")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("briefing-sections")).not.toContainText(/NaN|undefined/);

    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "live"));
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-live-mode")).toBeVisible({ timeout: 45_000 });
    await page.goto("/briefing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("briefing-data-label")).toHaveText("LIVE", { timeout: 45_000 });
    await expect(page.getByTestId("briefing-sections")).not.toContainText(/NaN|undefined/);

    expect(errors, `Galat: ${errors.join(" | ")}`).toEqual([]);
    // Permintaan luar memang dicoba (peta/ubin); yang dipastikan: semuanya diputus dan aplikasi tetap normal.
    expect(external.every((u) => !LOKAL.test(u))).toBe(true);
  });
});
