/**
 * N21-4 — E2E hermetik (server uji + DB uji, mode DRY_RUN bawaan, tanpa jaringan keluar): halaman /notifikasi,
 * pendaftaran kanal dengan persetujuan, kotak keluar, penarikan persetujuan, dan pemicu penugasan ground check.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { liveHeaders, signInPageAs } from "./helpers/liveAuth";

const UNIT = "TRC MDMC PDM Bantul";
const CHAT_ID = "246813579";

test.describe("N21-4 — notifikasi relawan (DRY_RUN)", () => {
  test("1. anonim: banner mode DRY_RUN + ajakan masuk; konfigurasi publik tanpa rahasia", async ({ page, request }) => {
    await page.goto("/notifikasi", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1, name: /Notifikasi Relawan/ })).toBeVisible();
    await expect(page.getByTestId("notifikasi-mode")).toContainText("DRY_RUN");
    await expect(page.getByTestId("notifikasi-login-needed")).toBeVisible();

    const config = await request.get("/api/v1/notifications/config");
    expect(config.status()).toBe(200);
    const text = JSON.stringify(await config.json());
    expect(text).toContain("DRY_RUN");
    expect(text).not.toMatch(/privateKey|botToken|BOT_TOKEN|PRIVATE/i);

    const anonOutbox = await request.get("/api/v1/notifications/outbox");
    expect(anonOutbox.status()).toBe(401);
  });

  test("2. UI: operator mendaftarkan Telegram dengan persetujuan, penugasan memasukkan pesan ke kotak keluar, lalu menarik persetujuan", async ({
    page,
    request,
  }) => {
    await signInPageAs(page, "operator_bantul");
    await page.goto("/notifikasi", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("notifikasi-form")).toBeVisible();

    await page.getByTestId("notifikasi-form").locator("select").selectOption("telegram");
    await page.getByLabel(/Chat id Telegram/).fill(CHAT_ID);
    await page.getByLabel("Unit bertugas").fill(UNIT);
    const submit = page.getByRole("button", { name: "Aktifkan notifikasi" });
    await expect(submit).toBeDisabled(); // belum ada persetujuan
    await page.getByRole("checkbox").check();
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(page.getByTestId("notifikasi-message")).toContainText("Notifikasi diaktifkan");
    await expect(page.getByTestId("notifikasi-mine")).toContainText("Telegram");

    // Penugasan ground check oleh operator lain ⇒ pesan Koordinasi masuk kotak keluar (tidak terkirim: DRY_RUN).
    const assigned = await request.post("/api/v1/verification-assignments", {
      headers: await liveHeaders("operator_diy"),
      data: {
        incidentId: "live_e2e_notifikasi_1",
        incidentTitle: "Banjir uji notifikasi E2E",
        regionName: "Kabupaten Bantul",
        hazardType: "banjir",
        assignedUnit: UNIT,
        assigneeName: "Relawan Fiktif E2E",
      },
    });
    expect(assigned.status()).toBe(201);

    await page.getByRole("button", { name: /Muat ulang/ }).click();
    const rows = page.getByTestId("notifikasi-row");
    await expect(rows.first()).toContainText("Koordinasi MDMC");
    await expect(rows.first()).toContainText("Diantrikan");
    await expect(rows.first()).not.toContainText("Relawan Fiktif E2E");
    await expect(page.getByTestId("notifikasi-outbox")).not.toContainText(CHAT_ID);

    await page.getByRole("button", { name: /Tarik persetujuan/ }).click();
    await expect(page.getByTestId("notifikasi-message")).toContainText("ditarik");
    await expect(page.getByTestId("notifikasi-mine")).toContainText("Belum ada kanal aktif");
  });

  test("3. API: tanpa persetujuan ⇒ ditolak; PCM terdaftar tetapi tidak dijangkau langsung; relawan hanya melihat miliknya", async ({ request }) => {
    const pcm = await liveHeaders("pcm_cangkringan");
    const refused = await request.post("/api/v1/notifications/subscribe", {
      headers: pcm,
      data: { channel: "telegram", address: "135792468", unitLabel: "PCM Cangkringan", consent: false },
    });
    expect(refused.status()).toBe(422);
    expect(await refused.json()).toMatchObject({ code: "CONSENT_REQUIRED" });

    const accepted = await request.post("/api/v1/notifications/subscribe", {
      headers: pcm,
      data: { channel: "telegram", address: "135792468", unitLabel: "PCM Cangkringan", consent: true },
    });
    expect(accepted.status()).toBe(200);
    expect(await accepted.json()).toMatchObject({ unitLevel: "cabang", directFromMdmc: false });
    await request.delete("/api/v1/notifications/subscribe?channel=telegram", { headers: pcm });

    const relawan = await request.get("/api/v1/notifications/outbox", { headers: await liveHeaders("relawan_sleman") });
    expect(relawan.status()).toBe(200);
    expect((await relawan.json()).scope).toBe("milik_sendiri");

    const denied = await request.post("/api/v1/notifications/run", { headers: await liveHeaders("relawan_sleman") });
    expect(denied.status()).toBe(403);
    const run = await request.post("/api/v1/notifications/run", { headers: await liveHeaders("operator_diy") });
    expect(run.status()).toBe(200);
    expect(await run.json()).toMatchObject({ ok: true, mode: "DRY_RUN" });
  });

  test("4. /notifikasi (masuk): 0 pelanggaran axe serius/kritis, tanpa gulir horizontal 390 px, target sentuh ≥ 44 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signInPageAs(page, "operator_bantul");
    await page.goto("/notifikasi", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("notifikasi-form")).toBeVisible();

    const overflow = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="notifikasi-page"]');
      if (!root) return ["<notifikasi-page tidak ditemukan>"];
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
    expect(overflow, `elemen melewati tepi layar: ${overflow.join(", ")}`).toEqual([]);

    const small = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="notifikasi-page"]');
      if (!root) return ["<notifikasi-page tidak ditemukan>"];
      return Array.from(root.querySelectorAll("button, select, input:not([type=checkbox])"))
        .filter((el) => el.getBoundingClientRect().height > 0 && el.getBoundingClientRect().height < 43.5)
        .map((el) => `${el.tagName.toLowerCase()} h=${Math.round(el.getBoundingClientRect().height)}`);
    });
    expect(small, `target < 44 px: ${small.join(", ")}`).toEqual([]);

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .include('[data-testid="notifikasi-page"]')
      .analyze();
    const severe = results.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id} [${v.impact}] ×${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 140)).join(" ; ")}`);
    expect(severe, severe.join("\n")).toEqual([]);
  });
});
