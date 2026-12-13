/**
 * N21-5 - E2E hermetik (server uji + DB uji): halaman /sumber-daya, pembaruan oleh unit pemilik, konfirmasi,
 * entri basi => unknown, penolakan unit lain (403), serta aksesibilitas dasar dan tampilan 390 px.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { createOpsDb, ensureOpsSchema } from "../../src/db";
import { liveHeaders, signInPageAs } from "./helpers/liveAuth";

const UNIT = "mdmc_pdm_sleman";

test.describe.configure({ mode: "serial" });

test.describe("N21-5 - registri sumber daya Live", () => {
  // Pohon organisasi (org_units) berasal dari dunia ter-seed; spek ini berdiri sendiri sehingga menyiapkannya sendiri.
  test.beforeAll(async ({ request }) => {
    const res = await request.post("/api/v1/world/reset", { headers: { "x-mdis-role": "operator_diy" }, data: { seed: 2026 } });
    expect(res.ok()).toBe(true);
  });

  test("1. anonim: dapat membaca, ajakan masuk tampil, tulis ditolak 401", async ({ page, request }) => {
    await page.goto("/sumber-daya", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1, name: /Sumber Daya Unit/ })).toBeVisible();
    await expect(page.getByTestId("sumber-daya-login-needed")).toBeVisible();
    await expect(page.getByTestId("sumber-daya-form")).toHaveCount(0);

    const put = await request.put("/api/v1/resources", { data: { unitId: UNIT, kind: "relawan", qty: 5, status: "tersedia" } });
    expect(put.status()).toBe(401);
    const get = await request.get("/api/v1/resources");
    expect(get.status()).toBe(200);
    expect(await get.json()).toMatchObject({ ok: true, dataStatus: "LIVE", signedIn: false });
  });

  test("2. UI: operator unit mengisi formulir, entri tampil, lalu dikonfirmasi masih benar", async ({ page }) => {
    await signInPageAs(page, "operator_sleman");
    await page.goto("/sumber-daya", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sumber-daya-form")).toBeVisible();

    await page.getByTestId("sumber-daya-unit").selectOption(UNIT);
    await page.getByTestId("sumber-daya-kind").selectOption("perahu");
    await page.getByTestId("sumber-daya-qty").fill("3");
    await page.getByTestId("sumber-daya-simpan").click();
    await expect(page.getByTestId("sumber-daya-message")).toContainText("disimpan");

    const item = page.getByTestId(`sumber-daya-item-${UNIT}-perahu`);
    await expect(item).toContainText("Perahu karet");
    await expect(item).toContainText(": 3");
    await expect(page.getByTestId(`sumber-daya-status-${UNIT}-perahu`)).toContainText("Tersedia");

    await page.getByTestId(`sumber-daya-konfirmasi-${UNIT}-perahu`).click();
    await expect(page.getByTestId("sumber-daya-message")).toContainText("dikonfirmasi masih benar");

    await page.getByTestId("sumber-daya-qty").fill("-2");
    await page.getByTestId("sumber-daya-simpan").click();
    // Jumlah negatif ditahan validasi bawaan peramban (min=0): formulir tidak terkirim dan kolom ditandai tidak valid.
    expect(await page.getByTestId("sumber-daya-qty").evaluate((el) => (el as HTMLInputElement).validity.valid)).toBe(false);
  });

  test("3. unit lain ditolak 403 FORBIDDEN_UNIT; relawan hanya membaca", async ({ request, page }) => {
    const other = await request.put("/api/v1/resources", {
      headers: await liveHeaders("operator_bantul"),
      data: { unitId: UNIT, kind: "relawan", qty: 99, status: "tersedia" },
    });
    expect(other.status()).toBe(403);
    expect(await other.json()).toMatchObject({ code: "FORBIDDEN_UNIT" });

    await signInPageAs(page, "relawan_sleman");
    await page.goto("/sumber-daya", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sumber-daya-readonly")).toBeVisible();
    await expect(page.getByTestId("sumber-daya-form")).toHaveCount(0);
    await expect(page.getByTestId(`sumber-daya-konfirmasi-${UNIT}-perahu`)).toHaveCount(0);
  });

  test("4. entri yang dibiarkan basi tampil sebagai unknown dan tidak dihitung tersedia", async ({ page, request }) => {
    const conn = createOpsDb();
    try {
      await ensureOpsSchema(conn.client);
      await conn.client.execute({
        sql: "UPDATE resource_registry SET updated_at = ? WHERE unit_id = ? AND kind = 'perahu'",
        args: [new Date(Date.now() - 100 * 3_600_000).toISOString(), UNIT],
      });
    } finally {
      conn.client.close();
    }
    const body = (await (await request.get("/api/v1/resources")).json()) as {
      units: Array<{ unitId: string; items: Array<{ kind: string; effectiveStatus: string }> }>;
    };
    const perahu = body.units.find((u) => u.unitId === UNIT)?.items.find((i) => i.kind === "perahu");
    expect(perahu?.effectiveStatus).toBe("unknown");

    await page.goto("/sumber-daya", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId(`sumber-daya-status-${UNIT}-perahu`)).toContainText("unknown");
    await expect(page.getByTestId(`sumber-daya-item-${UNIT}-perahu`)).toContainText("tidak dihitung");
  });

  test("5. aksesibilitas (axe serius/kritis), tanpa gulir horizontal di 390 px, target sentuh >= 44 px", async ({ page }) => {
    await signInPageAs(page, "operator_sleman");
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/sumber-daya", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sumber-daya-form")).toBeVisible();

    const axe = await new AxeBuilder({ page }).include('[data-testid="sumber-daya-page"]').withTags(["wcag2a", "wcag2aa"]).analyze();
    const blocking = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(blocking.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

    const small = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="sumber-daya-page"]');
      if (!root) return ["root-hilang"];
      return Array.from(root.querySelectorAll("button, select, input, a"))
        .filter((el) => (el as HTMLElement).getBoundingClientRect().width > 0)
        .filter((el) => (el as HTMLElement).getBoundingClientRect().height < 43.5)
        .map((el) => (el as HTMLElement).innerText.slice(0, 30) || el.tagName);
    });
    expect(small).toEqual([]);

    const overflow = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="sumber-daya-page"]') as HTMLElement | null;
      return root ? root.scrollWidth - root.clientWidth : 999;
    });
    expect(overflow).toBeLessThanOrEqual(1);
  });
});