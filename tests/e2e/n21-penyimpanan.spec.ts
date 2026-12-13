/**
 * N21-1 · Spanduk jujur "Penyimpanan sementara — riwayat insiden dapat hilang".
 *
 * Hermetik: status penyimpanan disimulasikan dengan `page.route` pada `GET /api/v1/system/storage` (penyimpanan
 * server lokal sendiri persisten, jadi spanduk tidak akan pernah muncul tanpa tiruan); panggilan Live ke luar
 * diputus. Yang dijaga:
 *  - API nyata tidak membocorkan URL/path/token basis data dan konsisten dengan status persisten;
 *  - spanduk tampil di `/sumber-data` dan di panel Live beranda ketika server melapor "sementara";
 *  - spanduk TIDAK tampil bila persisten atau bila API gagal (tanpa peringatan palsu, halaman tetap utuh);
 *  - tata letak ponsel 390 px: spanduk tidak meluap; 0 pelanggaran axe serius/kritis pada spanduk.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const BANNER_TEXT = "Penyimpanan sementara — riwayat insiden dapat hilang";

const TEMPORARY_STORAGE = { ok: true, storage: { kind: "file", persistent: false, temporary: true, banner: BANNER_TEXT } };
const PERSISTENT_STORAGE = { ok: true, storage: { kind: "file", persistent: true, temporary: false, banner: null } };

async function mockStorage(page: Page, payload: unknown): Promise<void> {
  await page.route("**/api/v1/system/storage", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload) })
  );
}

/** Pemuatan awal `/sumber-data` diteruskan ke handler nyata dengan `probe=0` (tanpa pengambilan jaringan Live). */
async function keepSourcesRequestOffline(page: Page): Promise<void> {
  await page.route("**/api/v1/live/sources**", async (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set("probe", "0");
    await route.continue({ url: url.toString() });
  });
}

/** Beranda Mode Live memanggil banyak API Live; semuanya diputus (aplikasi harus tetap utuh saat luring). */
async function cutLiveCalls(page: Page): Promise<void> {
  await page.route("**/api/v1/live/**", (route) => route.abort("internetdisconnected"));
}

test.describe("N21-1 — spanduk penyimpanan sementara", () => {
  test("1. API nyata: tanpa URL/path/token, spanduk konsisten dengan status persisten, tidak di-cache", async ({ page }) => {
    const res = await page.request.get("/api/v1/system/storage");
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"] ?? "").toContain("no-store");
    const body = (await res.json()) as {
      ok: boolean;
      storage: { kind: string; persistent: boolean; temporary: boolean; banner: string | null };
    };
    expect(body.ok).toBe(true);
    expect(Object.keys(body.storage).sort()).toEqual(["banner", "kind", "persistent", "temporary"]);
    expect(body.storage.temporary).toBe(!body.storage.persistent);
    expect(body.storage.banner).toBe(body.storage.persistent ? null : BANNER_TEXT);
    expect(JSON.stringify(body)).not.toMatch(/libsql:|file:|\.db|token|password/i);
  });

  test("2. server melapor 'sementara' ⇒ spanduk tampil di /sumber-data dan di panel Live beranda", async ({ page }) => {
    await mockStorage(page, TEMPORARY_STORAGE);
    await keepSourcesRequestOffline(page);

    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });
    const sourcesBanner = page.getByTestId("sources-storage-banner");
    await expect(sourcesBanner).toBeVisible();
    await expect(sourcesBanner).toContainText(BANNER_TEXT);
    await expect(sourcesBanner).toHaveAttribute("role", "status");
    await expect(page.getByTestId("sources-health-page")).toBeVisible();

    await cutLiveCalls(page);
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-live-mode")).toBeVisible();
    const liveBanner = page.getByTestId("live-storage-banner");
    await expect(liveBanner).toBeVisible();
    await expect(liveBanner).toContainText(BANNER_TEXT);
    // Spanduk berada di dalam panel filter Live (kotak layer peta), bukan melayang di luar.
    await expect(page.getByTestId("live-source-filter-panel").getByTestId("live-storage-banner")).toBeVisible();
  });

  test("3. persisten ⇒ tidak ada spanduk; API gagal ⇒ tidak ada spanduk palsu dan halaman tetap utuh", async ({ page }) => {
    await keepSourcesRequestOffline(page);
    await cutLiveCalls(page);

    // a) Persisten.
    await mockStorage(page, PERSISTENT_STORAGE);
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sources-health-page")).toBeVisible();
    await expect(page.getByTestId("sources-storage-banner")).toHaveCount(0);
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("live-source-filter-panel")).toBeVisible();
    await expect(page.getByTestId("live-storage-banner")).toHaveCount(0);

    // b) API gagal (luring / galat server): tanpa spanduk, halaman tetap berfungsi.
    await page.unroute("**/api/v1/system/storage");
    await page.route("**/api/v1/system/storage", (route) => route.abort("internetdisconnected"));
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sources-health-page")).toBeVisible();
    await expect(page.getByTestId("sources-storage-banner")).toHaveCount(0);

    await page.unroute("**/api/v1/system/storage");
    await page.route("**/api/v1/system/storage", (route) =>
      route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false }) })
    );
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sources-health-page")).toBeVisible();
    await expect(page.getByTestId("sources-storage-banner")).toHaveCount(0);
  });

  test("4. ponsel 390 px: spanduk tidak meluap dari layar; 0 pelanggaran axe serius/kritis pada spanduk", async ({ page }) => {
    await mockStorage(page, TEMPORARY_STORAGE);
    await keepSourcesRequestOffline(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });

    const banner = page.getByTestId("sources-storage-banner");
    await expect(banner).toBeVisible();

    const overflow = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="sources-storage-banner"]');
      if (!root) return ["<spanduk tidak ditemukan>"];
      const viewportWidth = document.documentElement.clientWidth;
      const found: string[] = [];
      for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
        const box = el.getBoundingClientRect();
        if (box.width > 0 && (box.right > viewportWidth + 1 || box.left < -1)) {
          found.push(`${el.tagName.toLowerCase()} left=${Math.round(box.left)} right=${Math.round(box.right)}`);
        }
      }
      return found;
    });
    expect(overflow).toEqual([]);

    const results = await new AxeBuilder({ page }).include('[data-testid="sources-storage-banner"]').analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
