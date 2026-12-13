/**
 * N20-4 · Registri sumber tunggal pada `/sumber-data` dan `GET /api/v1/live/sources`.
 *
 * Hermetik: pemuatan awal panel memanggil `/api/v1/live/sources`; di sini permintaan itu diteruskan dengan `probe=0`
 * sehingga handler NYATA berjalan tanpa memicu pengambilan jaringan Live. Yang dijaga:
 *  - daftar sumber di layar = registri (adaptor khusus + 22 feed), 3 kategori baru, atribusi per baris;
 *  - siaran pers BPBD dan kanal Persyarikatan tidak pernah berlabel Tier 1 (paling tinggi Tier 2);
 *  - sumber `tidak_tersedia` dicatat terpisah (alasan nyata + tanggal verifikasi), tidak ikut hitungan kesehatan;
 *  - API menambah `unavailable` + `registry` tanpa merusak `sources`/`summary` lama; semua sumber tanpa kunci API;
 *  - tidak ada galat konsol, tidak ada gulir horizontal di layar ponsel, dan 0 pelanggaran axe serius/kritis pada bagian baru.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

interface SourceRow {
  key: string;
  category: string;
  trustTierLabel: string;
  status: string;
  attribution?: string;
  verifiedAt?: string;
}

interface UnavailableRow {
  key: string;
  name: string;
  probedUrl: string;
  reason: string;
  verifiedAt: string;
}

interface SourcesPayload {
  ok: boolean;
  summary: { total: number; ok: number; cached304: number; backoff: number; offline: number };
  sources: SourceRow[];
  unavailable: UnavailableRow[];
  registry: { total: number; tersedia: number; tidakTersedia: number; feedAktif: number; adaptorKhusus: number };
}

const NEW_FEED_IDS = [
  "harian_jogja",
  "radar_jogja",
  "liputan6_news",
  "okezone_news",
  "sindonews",
  "tempo_nasional",
  "kumparan",
  "bpbd_diy",
  "bpbd_kulonprogo",
  "bpbd_bantul",
  "bpbd_gunungkidul",
  "muhammadiyah",
  "mdmc_pp",
  "lazismu",
] as const;

const PRESS_RELEASE_IDS = ["bpbd_diy", "bpbd_kulonprogo", "bpbd_bantul", "bpbd_gunungkidul"] as const;
const PERSYARIKATAN_IDS = ["muhammadiyah", "mdmc_pp", "lazismu"] as const;
const ADDITIONAL_MEDIA_IDS = ["harian_jogja", "radar_jogja", "liputan6_news", "okezone_news", "sindonews", "kumparan"] as const;

/** Meneruskan pemuatan awal panel ke handler nyata dengan `probe=0` (tanpa pengambilan jaringan Live). */
async function keepSourcesRequestOffline(page: Page): Promise<void> {
  await page.route("**/api/v1/live/sources**", async (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set("probe", "0");
    await route.continue({ url: url.toString() });
  });
}

async function fetchPayload(page: Page): Promise<SourcesPayload> {
  const res = await page.request.get("/api/v1/live/sources?probe=0");
  expect(res.status()).toBe(200);
  const body = (await res.json()) as SourcesPayload;
  expect(body.ok).toBe(true);
  return body;
}

test.describe("N20-4 — registri sumber di /sumber-data", () => {
  test("1. API: unavailable + registry terpisah dari sources/summary; semua sumber tanpa kunci; tidak ada sumber ganda", async ({ page }) => {
    const body = await fetchPayload(page);

    // Hitungan konsisten: katalog (tersedia) + tidak tersedia = seluruh registri; ringkasan kesehatan hanya katalog.
    expect(body.registry.tersedia).toBe(body.sources.length);
    expect(body.registry.tidakTersedia).toBe(body.unavailable.length);
    expect(body.registry.total).toBe(body.registry.tersedia + body.registry.tidakTersedia);
    expect(body.summary.total).toBe(body.sources.length);
    expect(body.summary.ok + body.summary.cached304 + body.summary.backoff + body.summary.offline).toBe(body.sources.length);
    expect(body.registry.feedAktif).toBeGreaterThanOrEqual(22);
    expect(body.registry.adaptorKhusus).toBe(10);

    const available = new Set(body.sources.map((s) => s.key));
    expect(available.size).toBe(body.sources.length);
    for (const id of NEW_FEED_IDS) expect(available.has(id), id).toBe(true);
    for (const u of body.unavailable) {
      expect(available.has(u.key), `${u.key} tidak boleh ada di katalog tersedia`).toBe(false);
      expect(u.reason.trim().length, u.key).toBeGreaterThanOrEqual(25);
      expect(u.verifiedAt, u.key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(u.probedUrl, u.key).toMatch(/^https:\/\//);
    }
    expect(body.unavailable.map((u) => u.key)).toEqual(
      expect.arrayContaining(["tribun_jogja", "kr_jogja", "bnpb_siaran_pers", "bpbd_sleman", "bpptkg", "petabencana"])
    );

    // Invarian master I-4: tidak ada sumber yang meminta kunci/token pada URL atau bidang apa pun.
    const raw = JSON.stringify(body);
    expect(raw).not.toMatch(/api[_-]?key=|apikey=|access_token=|"requiresKey":true/i);
  });

  test("2. halaman memuat seluruh katalog registri, atribusi per baris, dan label tier yang jujur (BPBD/Persyarikatan bukan Tier 1)", async ({ page }) => {
    await keepSourcesRequestOffline(page);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const body = await fetchPayload(page);
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sources-health-page")).toBeVisible();

    const rows = page.locator('[data-testid^="source-row-"]');
    await expect(rows).toHaveCount(body.sources.length);
    expect(body.sources.length).toBeGreaterThanOrEqual(30);
    for (const id of NEW_FEED_IDS) await expect(page.getByTestId(`source-row-${id}`), id).toBeVisible();
    for (const id of ["bmkg_autogempa", "bnpb_geoportal", "pvmbg_magma", "darwin_vaac", "open_meteo_air_quality"]) {
      await expect(page.getByTestId(`source-row-${id}`), id).toBeVisible();
    }

    // Atribusi penerbit tampil; sumber baru menyebut tanggal verifikasi dan "tanpa API key".
    await expect(page.getByTestId("source-attribution-harian_jogja")).toContainText("Harian Jogja");
    await expect(page.getByTestId("source-attribution-harian_jogja")).toContainText("tanpa API key");
    await expect(page.getByTestId("source-attribution-bpbd_diy")).toContainText("BPBD DIY");

    // Siaran pers otoritas daerah & kanal Persyarikatan: paling tinggi Tier 2, tidak pernah Tier 1.
    for (const id of [...PRESS_RELEASE_IDS, ...PERSYARIKATAN_IDS]) {
      const row = page.getByTestId(`source-row-${id}`);
      await expect(row, id).toContainText("Tier 2 maks.");
      await expect(row, id).not.toContainText("Tier 1");
    }
    // Adaptor terstruktur resmi tetap Tier 1.
    await expect(page.getByTestId("source-row-bmkg_autogempa")).toContainText("Tier 1");

    // Ringkasan registri ditampilkan dan konsisten dengan API.
    await expect(page.getByTestId("sources-registry-summary")).toContainText(`${body.registry.tersedia} tersedia`);
    await expect(page.getByTestId("sources-registry-summary")).toContainText(`${body.registry.tidakTersedia} tidak tersedia`);

    expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toHaveLength(0);
    expect(consoleErrors, `console.error: ${consoleErrors.join(" | ")}`).toHaveLength(0);
  });

  test("3. filter kategori baru bekerja: Siaran Pers Otoritas Daerah, Kanal Persyarikatan, Media Lokal & Nasional Tambahan", async ({ page }) => {
    await keepSourcesRequestOffline(page);
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sources-health-page")).toBeVisible();

    const expectOnly = async (testId: string, ids: readonly string[]) => {
      await page.getByTestId(testId).click();
      await expect(page.getByTestId(testId)).toHaveAttribute("aria-pressed", "true");
      const rows = page.locator('[data-testid^="source-row-"]');
      await expect(rows).toHaveCount(ids.length);
      for (const id of ids) await expect(page.getByTestId(`source-row-${id}`), id).toBeVisible();
      await expect(page.getByTestId("source-row-bmkg_autogempa")).toHaveCount(0);
    };

    await expectOnly("sources-cat-siaran-pers-otoritas-daerah", PRESS_RELEASE_IDS);
    await expectOnly("sources-cat-kanal-persyarikatan", PERSYARIKATAN_IDS);
    await expectOnly("sources-cat-media-lokal-nasional-tambahan", ADDITIONAL_MEDIA_IDS);

    // Kategori lama tetap berfungsi dan "Semua Kategori" mengembalikan seluruh katalog.
    await page.getByTestId("sources-cat-otoritas-resmi-indonesia").click();
    await expect(page.getByTestId("source-row-bmkg_autogempa")).toBeVisible();
    await expect(page.getByTestId("source-row-harian_jogja")).toHaveCount(0);
    await page.getByTestId("sources-cat-all").click();
    await expect(page.getByTestId("source-row-harian_jogja")).toBeVisible();
    await expect(page.getByTestId("source-row-bmkg_autogempa")).toBeVisible();
  });

  test("4. bagian 'Sumber Tidak Tersedia': alasan nyata, tanggal periksa, rujukan; terpisah dari hitungan kesehatan; sumber pengganti disebut", async ({ page }) => {
    await keepSourcesRequestOffline(page);
    const body = await fetchPayload(page);
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });

    const section = page.getByTestId("sources-unavailable-section");
    await expect(section).toBeVisible();
    await expect(section).toContainText("Sumber Tidak Tersedia");
    await expect(section).toContainText("tidak dielakkan");
    await expect(page.locator('[data-testid^="source-unavailable-"]')).toHaveCount(body.unavailable.length);

    for (const u of body.unavailable) {
      const row = page.getByTestId(`source-unavailable-${u.key}`);
      await expect(row, u.key).toBeVisible();
      await expect(row, u.key).toContainText(u.name);
      await expect(row, u.key).toContainText(u.verifiedAt);
      await expect(row.getByRole("link", { name: /Rujukan/ }), u.key).toHaveAttribute("href", u.probedUrl);
    }

    // Alasan memuat hasil pemeriksaan sungguhan dan menunjuk sumber pengganti yang aktif.
    await expect(page.getByTestId("source-unavailable-tribun_jogja")).toContainText("HTTP 403");
    await expect(page.getByTestId("source-unavailable-bnpb_siaran_pers")).toContainText("bnpb_geoportal");
    await expect(page.getByTestId("source-unavailable-bpptkg")).toContainText("pvmbg_magma");
    await expect(page.getByTestId("source-unavailable-bmkg_web_berita")).toContainText("bmkg_nowcast");

    // Sumber tidak tersedia TIDAK muncul sebagai baris katalog kesehatan dan tidak masuk hitungan kartu ringkasan.
    await expect(page.getByTestId("source-row-tribun_jogja")).toHaveCount(0);
    const counts = await Promise.all(
      ["ok", "cached304", "backoff", "offline"].map(async (k) => Number(await page.getByTestId(`sources-count-${k}`).locator("div.font-mono").innerText()))
    );
    expect(counts.reduce((a, b) => a + b, 0)).toBe(body.sources.length);
  });

  test("5. ponsel 390 px: isi halaman tanpa gulir horizontal (tabel menggulir di wadahnya); 0 pelanggaran axe serius/kritis pada bagian baru; tautan berukuran sentuh ≥ 44 px", async ({ page }) => {
    await keepSourcesRequestOffline(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sources-unavailable-section")).toBeVisible();

    // Ruang lingkup: ISI halaman `/sumber-data`. Bilah navigasi global meluap pada ≤ 430 px di SEMUA rute (temuan lama,
    // dibawa ke N24-2), jadi `documentElement.scrollWidth` sengaja tidak dipakai. Elemen isi hanya boleh melewati tepi
    // layar bila berada di dalam wadah yang dapat digulir (mis. `overflow-x-auto` pada tabel).
    const offenders = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="sources-health-page"]');
      if (!root) return ["<akar sources-health-page tidak ditemukan>"];
      const viewportWidth = document.documentElement.clientWidth;
      const insideScroller = (el: Element): boolean => {
        for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
          const overflowX = getComputedStyle(p).overflowX;
          if (overflowX === "auto" || overflowX === "scroll" || overflowX === "hidden") return true;
        }
        return false;
      };
      const found: string[] = [];
      for (const el of Array.from(root.querySelectorAll("*"))) {
        const box = el.getBoundingClientRect();
        if (box.width > 0 && box.right > viewportWidth + 1 && !insideScroller(el)) {
          found.push(`${el.tagName.toLowerCase()}[${el.getAttribute("data-testid") ?? ""}] right=${Math.round(box.right)}`);
        }
      }
      return found.slice(0, 10);
    });
    expect(offenders, `elemen isi melewati tepi layar 390 px: ${offenders.join(", ")}`).toEqual([]);

    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .include('[data-testid="sources-unavailable-section"]')
      .analyze();
    const severe = axe.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id} [${v.impact}] ×${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 140)).join(" ; ")}`);
    expect(severe, severe.join("\n")).toEqual([]);

    const firstLink = page.getByTestId("source-unavailable-tribun_jogja").getByRole("link", { name: /Rujukan/ });
    await firstLink.scrollIntoViewIfNeeded();
    const box = await firstLink.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
