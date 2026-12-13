/**
 * N22-1 - E2E: Pemantauan Dini hidrologi & cuaca di Peta Radar (Mode Live). Respons /api/v1/hydro dicegat dengan data
 * tetap agar hermetik (tidak bergantung jaringan); rute API asli diuji bentuknya saja (toleran online/offline).
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const BASIN = (id: string, river: string, rain: unknown, rainStatus: string, discharge: unknown, dischargeStatus: string, internal: unknown) => ({
  id,
  river,
  kabupaten: "Sleman",
  rainStatus,
  rain,
  dischargeStatus,
  discharge,
  internal,
});

const VIEW = {
  ok: true,
  dataStatus: "LIVE",
  generatedAt: "2026-12-13T06:30:00.000Z",
  basins: [
    BASIN(
      "gendol",
      "Kali Gendol",
      { h1: 11, h3: 34, h6: 34.7, observedAt: "2026-12-13T06:00:00.000Z", trend3h: "naik", origin: "analisis_model", sourceName: "Open-Meteo" },
      "live",
      null,
      "tidak_dipantau",
      { label: "Internal MDMC (usulan)", level: "normal", levelLabel: "Normal", rgb: "rgb(102, 255, 51)", textColor: "#052e16", rationale: "uji" }
    ),
    BASIN(
      "code",
      "Kali Code",
      { h1: null, h3: null, h6: null, observedAt: "2026-12-13T06:00:00.000Z", trend3h: "tidak_cukup_data", origin: "analisis_model", sourceName: "Open-Meteo" },
      "tersimpan",
      { level: 2.77, unit: "m3/s", observedAt: "2026-12-13T00:00:00.000Z", trend: "stabil", nextDay: 8.02, origin: "model_debit_global", sourceName: "Open-Meteo Flood" },
      "tersimpan",
      null
    ),
    BASIN("opak", "Kali Opak", null, "tidak_tersedia", null, "tidak_tersedia", null),
  ],
  official: {
    columnTitle: "Status Resmi",
    source: "BMKG (CAP nowcast)",
    status: "live",
    alerts: [{ title: "Hujan lebat disertai petir di Sleman", severity: "waspada", occurredAt: "2026-12-13T05:00:00+07:00", officialStatus: "Waspada", sourceName: "BMKG" }],
    note: "Status resmi hanya dari BMKG; tidak dihitung dari data model di atas.",
  },
  sources: [
    { id: "open_meteo_precip", name: "Open-Meteo - curah hujan", provider: "Open-Meteo", availability: "tersedia", note: "JSON tanpa API key; hujan hasil model, bukan pos hujan.", url: "https://api.open-meteo.com", verifiedAt: "2026-12-13", requiresKey: false },
    { id: "bbws_serayu_opak_tma", name: "BBWS Serayu-Opak - TMA", provider: "PU", availability: "tidak_tersedia", note: "Tidak terbukti ada feed mesin tanpa API key.", url: "https://sda.pu.go.id", verifiedAt: "2026-12-13", requiresKey: false },
  ],
  disclaimer: "Data hujan/debit di sini adalah keluaran model global (bukan pembacaan pos hujan atau pos duga air) dan tanpa ambang resmi.",
};

async function openLiveRadar(page: Page) {
  await page.route("**/api/v1/hydro", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(VIEW) }));
  await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "live"));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("btn-open-early-warning")).toBeVisible({ timeout: 45_000 });
}

test.describe("N22-1 - Pemantauan Dini (Mode Live)", () => {
  test("1. dialog dibuka dari Peta Radar: kartu DAS, label usulan internal, kolom Status Resmi terpisah, Data tidak tersedia jujur", async ({ page }) => {
    await openLiveRadar(page);
    await page.getByTestId("btn-open-early-warning").click();
    const dialog = page.getByTestId("early-warning-dialog");
    await expect(dialog).toBeVisible();

    await expect(page.getByTestId("ew-rain-gendol")).toContainText("11 mm");
    await expect(page.getByTestId("ew-rain-gendol")).toContainText("Tren naik");
    await expect(page.getByTestId("ew-internal-gendol")).toContainText("Internal MDMC (usulan)");
    await expect(page.getByTestId("ew-discharge-gendol")).toContainText("tidak mewakili");

    // null tampil jujur, bukan 0
    await expect(page.getByTestId("ew-rain-code")).toContainText("tidak tersedia");
    await expect(page.getByTestId("ew-rain-code")).not.toContainText("0 mm");
    await expect(page.getByTestId("ew-discharge-code")).toContainText("2.77 m³/s");
    await expect(page.getByTestId("ew-discharge-code")).toContainText("prakiraan besok 8.02");
    await expect(page.getByTestId("ew-rain-opak")).toContainText("Data tidak tersedia");

    const official = page.getByTestId("early-warning-official");
    await expect(official).toContainText("Status Resmi");
    await expect(official).toContainText("Hujan lebat disertai petir di Sleman");
    await expect(official).not.toContainText("Internal MDMC");

    await page.getByTestId("early-warning-sources").locator("summary").click();
    await expect(page.getByTestId("early-warning-sources")).toContainText("tidak tersedia");
    await expect(page.getByTestId("early-warning-disclaimer")).toContainText("model");
  });

  test("2. Esc menutup dialog; aksesibilitas (axe serius/kritis) dan target sentuh >= 44 px", async ({ page }) => {
    await openLiveRadar(page);
    await page.getByTestId("btn-open-early-warning").click();
    const dialog = page.getByTestId("early-warning-dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("early-warning-basins")).toBeVisible();

    const axe = await new AxeBuilder({ page }).include('[data-testid="early-warning-dialog"]').withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`)).toEqual([]);

    const small = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="early-warning-dialog"]');
      if (!root) return ["root-hilang"];
      return Array.from(root.querySelectorAll("button, summary"))
        .filter((el) => (el as HTMLElement).getBoundingClientRect().width > 0 && (el as HTMLElement).getBoundingClientRect().height < 43.5)
        .map((el) => (el as HTMLElement).innerText.slice(0, 30) || el.tagName);
    });
    expect(small).toEqual([]);

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("3. rute API asli: bentuk valid dan jujur (online atau offline), tidak pernah NaN/undefined", async ({ request }) => {
    const res = await request.get("/api/v1/hydro");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, dataStatus: "LIVE" });
    expect(body.basins).toHaveLength(5);
    expect(body.official.columnTitle).toBe("Status Resmi");
    expect(JSON.stringify(body)).not.toMatch(/NaN|undefined/);
    for (const basin of body.basins) {
      if (basin.rain === null) expect(basin.rainStatus).toBe("tidak_tersedia");
      if (basin.internal) expect(basin.internal.label).toBe("Internal MDMC (usulan)");
    }
  });

  test("4. Mode Simulasi tidak menampilkan tombol Pemantauan Dini dan sidik jejak tidak berubah", async ({ page, request }) => {
    await request.post("/api/v1/world/reset", { headers: { "x-mdis-role": "operator_diy" }, data: { seed: 2026 } });
    await request.post("/api/v1/world/advance", { headers: { "x-mdis-role": "operator_diy" }, data: { to: "22:00" } });
    const before = ((await (await request.get("/api/v1/world/fingerprint")).json()) as { fingerprint: string }).fingerprint;
    await request.get("/api/v1/hydro");
    const after = ((await (await request.get("/api/v1/world/fingerprint")).json()) as { fingerprint: string }).fingerprint;
    expect(after).toBe(before);

    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("mode-switch-simulasi")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("btn-open-early-warning")).toHaveCount(0);
  });
});