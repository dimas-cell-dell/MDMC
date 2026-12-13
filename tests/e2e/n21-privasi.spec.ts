/**
 * N21-3 — E2E hermetik (server uji + DB uji, tanpa jaringan): halaman /privasi, penyamaran data pribadi di API
 * publik, ekspor/hapus hanya oleh admin_pusat, dan rantai audit tetap utuh.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { liveHeaders } from "./helpers/liveAuth";

const NAME = "Uji Privasi E2E Fiktif";
const CONTACT = "0812-0000-7777 (SIMULASI)";
const INCIDENT_ID = "live_e2e_privasi_1";

test.describe("N21-3 — privasi & audit berantai", () => {
  test("1. /privasi memuat spanduk draf, katalog data pribadi, dan masa simpan; tautan Navbar tersedia", async ({ page }) => {
    await page.goto("/privasi", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { level: 1, name: /Privasi/ })).toBeVisible();
    await expect(page.getByTestId("privasi-draft-banner")).toContainText("belum ditinjau penasihat hukum");
    expect(await page.getByTestId("privasi-data-item").count()).toBeGreaterThanOrEqual(9);
    await expect(page.getByTestId("privasi-page")).toContainText("selama 180 hari");
    await expect(page.getByTestId("privasi-page")).toContainText("SIMULASI");
  });

  test("2. /privasi: 0 pelanggaran axe serius/kritis dan tanpa gulir horizontal 390 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/privasi", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("privasi-page")).toBeVisible();
    const overflow = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="privasi-page"]');
      if (!root) return ["<privasi-page tidak ditemukan>"];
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

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .include('[data-testid="privasi-page"]')
      .analyze();
    const severe = results.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id} [${v.impact}] ×${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 140)).join(" ; ")}`);
    expect(severe, severe.join("\n")).toEqual([]);
  });

  test("3. API: data petugas tersamar bagi anonim, utuh bagi operator; ekspor/hapus hanya admin_pusat; rantai audit utuh", async ({ request }) => {
    const operator = await liveHeaders("operator_diy");
    const admin = await liveHeaders("admin_pusat");

    const created = await request.post("/api/v1/verification-assignments", {
      headers: operator,
      data: {
        incidentId: INCIDENT_ID,
        incidentTitle: "Banjir uji privasi E2E",
        regionName: "Sleman, DIY",
        hazardType: "banjir",
        assigneeName: NAME,
        assigneeContact: CONTACT,
        notes: `Catatan untuk ${NAME}`,
      },
    });
    expect(created.status()).toBe(201);

    // Anonim: tersamar di daftar, di rincian kejadian publik tidak ada nama sama sekali.
    const anonymous = await request.get(`/api/v1/verification-assignments?incidentId=${INCIDENT_ID}`);
    const anonymousText = await anonymous.text();
    expect(anonymousText).not.toContain(NAME);
    expect(anonymousText).not.toContain("0812-0000-7777");
    expect(JSON.parse(anonymousText).assignments[0].personalDataRedacted).toBe(true);

    const asOperator = await request.get(`/api/v1/verification-assignments?incidentId=${INCIDENT_ID}`, { headers: operator });
    expect((await asOperator.json()).assignments[0].assigneeName).toBe(NAME);

    // Peran demo (tanpa sesi) tidak membuka data pribadi.
    const demo = await request.get(`/api/v1/verification-assignments?incidentId=${INCIDENT_ID}`, {
      headers: { "x-mdis-role": "admin_pusat" },
    });
    expect(await demo.text()).not.toContain(NAME);

    // Ekspor/hapus: 401 tanpa sesi, 403 untuk operator, berhasil untuk admin.
    expect((await request.post("/api/v1/privacy/export", { data: { kind: "relawan", name: NAME } })).status()).toBe(401);
    expect((await request.post("/api/v1/privacy/export", { headers: operator, data: { kind: "relawan", name: NAME } })).status()).toBe(403);
    expect((await request.post("/api/v1/privacy/erase", { headers: operator, data: { kind: "relawan", name: NAME, confirm: true } })).status()).toBe(403);

    const exported = await request.post("/api/v1/privacy/export", { headers: admin, data: { kind: "relawan", name: NAME } });
    expect(exported.status()).toBe(200);
    expect((await exported.json()).counts.assignments).toBe(1);

    const noConfirm = await request.post("/api/v1/privacy/erase", { headers: admin, data: { kind: "relawan", name: NAME } });
    expect(noConfirm.status()).toBe(422);
    const dry = await request.post("/api/v1/privacy/erase", { headers: admin, data: { kind: "relawan", name: NAME, dryRun: true } });
    expect((await dry.json()).counts.assignments).toBe(1);

    const erased = await request.post("/api/v1/privacy/erase", { headers: admin, data: { kind: "relawan", name: NAME, confirm: true } });
    expect(erased.status()).toBe(200);
    const after = await request.get(`/api/v1/verification-assignments?incidentId=${INCIDENT_ID}`, { headers: admin });
    const afterText = await after.text();
    expect(afterText).not.toContain(NAME);
    expect(afterText).toContain("Relawan (dianonimkan)");

    // Rantai audit utuh dan hanya admin yang dapat memeriksanya.
    expect((await request.get("/api/v1/audit/verify")).status()).toBe(401);
    expect((await request.get("/api/v1/audit/verify", { headers: operator })).status()).toBe(403);
    const verify = await request.get("/api/v1/audit/verify", { headers: admin });
    expect(verify.status()).toBe(200);
    const verifyBody = await verify.json();
    expect(verifyBody.intact).toBe(true);
    expect(verifyBody.report.firstBroken).toBeNull();
  });
});
