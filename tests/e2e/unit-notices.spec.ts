/**
 * E2E hermetik (Simulasi): pusat mengerahkan MDMC Sleman lewat QRD -> notifikasi muncul di akun unit tujuan; cabang dan
 * ranting hanya menerima lewat Jalur Pimpinan (PDM -> PCM -> PRM). Tombol pengerahan nonaktif bagi Pimpinan.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const SIM = "mode=simulation";

test.describe.configure({ mode: "serial" });

// Pengerahan pada uji ini menulis keadaan dunia Simulasi (Surat Tugas, pengerahan, notifikasi); kembalikan ke awal agar
// spesifikasi lain pada basis data uji bersama tidak terpengaruh.
test.afterAll(async ({ request }) => {
  await request.post("/api/v1/world/reset", { headers: { "x-mdis-role": "operator_diy" }, data: { seed: 2026 } });
});

test.describe("Notifikasi pengerahan QRD per unit (Simulasi)", () => {
  test("1. pusat mengerahkan MDMC Sleman; akun MDMC Sleman dan Pimpinan PDM Sleman menerima, PCM/PRM belum", async ({ page, request }) => {
    const dispatch = await request.post("/api/v1/qrd/dispatch", {
      headers: { "x-mdis-role": "operator_pusat" },
      data: { scenarioKey: "lahar_sleman", unitIds: ["mdmc_pdm_sleman"], commsStatus: "normal" },
    });
    expect(dispatch.status()).toBe(201);
    const body = (await dispatch.json()) as { notices: { recipients: Array<{ toUnitId: string; channel: string }> } };
    expect(body.notices.recipients.map((r) => `${r.channel}:${r.toUnitId}`)).toEqual(
      expect.arrayContaining(["koordinasi:mdmc_pdm_sleman", "tembusan_pimpinan:pdm_sleman"])
    );

    await page.goto(`/kotak-masuk?${SIM}&role=operator_sleman`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("unit-inbox-page")).toBeVisible();
    await expect(page.getByTestId("unit-inbox-scope")).toHaveText("SIMULASI");
    await expect(page.getByTestId("unit-inbox-unit")).toContainText("MDMC PDM Sleman");
    const first = page.getByTestId("unit-inbox-list").locator("li").first();
    await expect(first).toContainText("Koordinasi MDMC");
    await expect(first).toContainText("bukan Instruksi");

    await first.getByRole("button", { name: "Konfirmasi siap" }).click();
    await expect(first).toHaveAttribute("data-status", "dikonfirmasi");
    await expect(page.getByTestId("unit-inbox-unread")).toHaveText("0");

    for (const role of ["pcm_cangkringan", "prm_glagaharjo"]) {
      await page.goto(`/kotak-masuk?${SIM}&role=${role}`, { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("unit-inbox-empty")).toBeVisible();
    }
  });

  test("2. Jalur Pimpinan: PDM Sleman meneruskan ke PCM Cangkringan, lalu PCM ke PRM Glagaharjo", async ({ page }) => {
    await page.goto(`/kotak-masuk?${SIM}&role=pimpinan_pdm_sleman`, { waitUntil: "domcontentloaded" });
    const tembusan = page.getByTestId("unit-inbox-list").locator("li", { hasText: "Tembusan Pimpinan" }).first();
    await expect(tembusan).toBeVisible();
    await tembusan.getByRole("button", { name: "Teruskan lewat Jalur Pimpinan" }).click();
    await expect(tembusan.getByRole("button", { name: "Teruskan", exact: true })).toBeDisabled();
    await tembusan.getByLabel("PCM Cangkringan").check();
    await tembusan.getByRole("button", { name: "Teruskan", exact: true }).click();
    await expect(page.getByTestId("unit-inbox-feedback")).toContainText("Jalur Pimpinan");

    await page.goto(`/kotak-masuk?${SIM}&role=pcm_cangkringan`, { waitUntil: "domcontentloaded" });
    const atPcm = page.getByTestId("unit-inbox-list").locator("li").first();
    await expect(atPcm).toContainText("Jalur Pimpinan");
    await atPcm.getByRole("button", { name: "Teruskan lewat Jalur Pimpinan" }).click();
    await atPcm.getByLabel("PRM Glagaharjo").check();
    await atPcm.getByRole("button", { name: "Teruskan", exact: true }).click();
    await expect(page.getByTestId("unit-inbox-feedback")).toBeVisible();

    await page.goto(`/kotak-masuk?${SIM}&role=prm_glagaharjo`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("unit-inbox-list").locator("li").first()).toContainText("Jalur Pimpinan");
  });

  test("3. Live tanpa login: ajakan masuk, tanpa data; halaman lolos axe serius/kritis", async ({ page }) => {
    await page.goto(`/kotak-masuk?mode=live`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("unit-inbox-error")).toContainText("Masuk");
    const axe = await new AxeBuilder({ page }).include('[data-testid="unit-inbox-page"]').analyze();
    const serious = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
