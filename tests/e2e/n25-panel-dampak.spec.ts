/**
 * N25-9 - Panel Penilaian Dampak + Kartu Tindakan pada detail kejadian Live (hermetik, luring, tanpa pesan sungguhan).
 * Kejadian fiktif disemai LANGSUNG ke opsDb uji (basis data yang sama dengan server uji) lewat pustaka yang sama dengan
 * server, sehingga rute detail/kartu/koreksi yang diuji adalah rute NYATA (bukan tiruan). Tanpa jaringan.
 */
import { expect, test, type Page } from "@playwright/test";
import type { DbConnection } from "../../src/db";
import {
  baseLiveIncident,
  openOpsConnection,
  removeLiveIncidents,
  seedImpactSnapshot,
  seedLiveIncidents,
} from "./helpers/seedLiveImpact";
import { signInPageAs } from "./helpers/liveAuth";

test.describe.configure({ mode: "serial" });

const ID_JAKSEL = "live_e2e_n259_jaksel";
const ID_KOSONG = "live_e2e_n259_kosong";
const ID_MULTI = "live_e2e_n259_multi";
const T1 = "2026-12-13T06:00:00.000Z";
const T2 = "2026-12-13T07:20:00.000Z";

let conn: DbConnection;

async function auditCount(entityId: string, action: string): Promise<number> {
  const res = await conn.client.execute({ sql: "SELECT COUNT(*) AS c FROM audit_logs_ops WHERE action = ? AND entity_id = ?", args: [action, entityId] });
  return Number(res.rows[0]?.c ?? 0);
}

test.describe("N25-9 - Panel Penilaian Dampak & Kartu Tindakan", () => {
  test.beforeAll(async () => {
    conn = await openOpsConnection();
    const jaksel = baseLiveIncident(ID_JAKSEL, "Banjir Jakarta Selatan (fixture)");
    const multi = baseLiveIncident(ID_MULTI, "Banjir Kawasan Uji (fixture)");
    await seedLiveIncidents(conn, [jaksel, baseLiveIncident(ID_KOSONG, "Laporan banjir tanpa angka (fixture)"), multi]);
    // Puncak 32 RT lalu surut menjadi 28 RT; tinggi air 108 cm dilaporkan media.
    await seedImpactSnapshot(conn, jaksel, "Banjir merendam 32 RT di Jakarta Selatan dengan tinggi air 108 cm.", T1);
    await seedImpactSnapshot(conn, jaksel, "Air mulai surut, 28 RT masih terendam di Jakarta Selatan dengan tinggi air 108 cm.", T2);
    await seedImpactSnapshot(conn, multi, "Banjir merendam 40 RT dan mengungsikan 120 KK di Kawasan Uji.", T2);
  });

  test.afterAll(async () => {
    await removeLiveIncidents(conn, [ID_JAKSEL, ID_KOSONG, ID_MULTI]);
  });
  async function open(page: Page, id: string): Promise<void> {
    await page.goto(`/kejadian/${id}`);
    await expect(page.getByTestId("impact-assessment-panel")).toBeVisible({ timeout: 45_000 });
  }

  test("Jakarta Selatan: 32 RT → 28 RT, 108 cm, chip DILAPORKAN, Status Resmi terpisah, lencana internal", async ({ page }) => {
    await open(page, ID_JAKSEL);
    await expect(page.getByTestId("impact-value-rtTerdampak")).toContainText("32 RT → 28 RT");
    await expect(page.getByTestId("impact-value-tinggiAirCm")).toContainText("108 cm");
    await expect(page.getByTestId("impact-basis-tinggiAirCm")).toContainText("DILAPORKAN");
    await expect(page.getByTestId("impact-table").locator("th", { hasText: "Status Resmi" })).toBeVisible();
    await expect(page.getByTestId("impact-official-note")).toContainText("Tidak ada Status Resmi");
    await expect(page.getByTestId("impact-assessment-panel")).toContainText("Internal MDMC (usulan)");
    // Teks fase memuat ikon + kata (tidak hanya warna).
    await expect(page.getByTestId("impact-phase-rtTerdampak")).not.toBeEmpty();
  });

  test("kejadian tanpa angka: 'Belum ada angka dampak', bukan nol; kartu pertama meminta data", async ({ page }) => {
    await open(page, ID_KOSONG);
    await expect(page.getByTestId("impact-empty")).toContainText("Belum ada angka dampak");
    await expect(page.getByTestId("impact-assessment-panel")).not.toContainText(/\b0 jiwa\b|NaN|undefined/);
    await expect(page.getByTestId("action-cards-panel")).toBeVisible();
    await expect(page.getByTestId("action-card-A11")).toBeVisible({ timeout: 20_000 });
  });

  test("tanpa sesi: Koreksi dan tombol kartu nonaktif dengan alasan yang terlihat", async ({ page }) => {
    await open(page, ID_JAKSEL);
    await expect(page.getByTestId("impact-correct-reason")).toBeVisible();
    await expect(page.getByTestId("impact-correct-rtTerdampak")).toBeDisabled();
    await expect(page.getByTestId("action-cards-auth-reason")).toBeVisible();
    const firstDone = page.locator('[data-testid^="action-btn-dikerjakan-"]').first();
    await expect(firstDone).toBeDisabled();
  });

  test("anatomi kartu: siapa/apa/kapan/mengapa/data kurang/dasar; tanpa kata perintah; tombol berfungsi", async ({ page }) => {
    await signInPageAs(page, "operator_diy");
    await open(page, ID_MULTI);
    const cards = page.locator('[data-testid^="action-card-"]');
    await expect(cards.first()).toBeVisible({ timeout: 20_000 });
    const n = await cards.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i += 1) {
      const card = cards.nth(i);
      await expect(card.locator('[data-testid^="action-priority-"]')).toContainText(/SEGERA|HARI INI|PANTAU/);
      await expect(card.getByText("Mengapa", { exact: true })).toBeVisible();
      await expect(card.getByText("Siapa → kepada siapa → lewat jalur")).toBeVisible();
      await expect(card.getByText("Kapan", { exact: true })).toBeVisible();
      await expect(card.getByText("Data yang kurang")).toBeVisible();
      await expect(card).toContainText("Internal MDMC (usulan)");
      await expect(card).toContainText(/Belum ada aturan yang disahkan|Dasar aturan|DISAHKAN/i);
      const text = (await card.innerText()).toLowerCase();
      expect(text).not.toMatch(/\bwajib segera\b|\bharus melaksanakan\b|\bperintah\b/);
    }
    // Tombol benar-benar bekerja: tandai dikerjakan -> status kartu berubah + audit tercatat.
    const first = cards.first();
    const ruleId = ((await first.getAttribute("data-testid")) ?? "").replace("action-card-", "");
    await page.getByTestId(`action-btn-dikerjakan-${ruleId}`).click();
    await expect(page.getByTestId("action-cards-notice")).toContainText("tercatat di audit");
    await expect(page.getByTestId(`action-card-${ruleId}`)).toHaveAttribute("data-state", "DIKERJAKAN");
    expect(await auditCount(ID_MULTI, "live.action_card")).toBeGreaterThan(0);
  });

  test("koreksi koordinator: mengubah tampilan, menandai Internal MDMC, dan menulis audit", async ({ page }) => {
    await signInPageAs(page, "operator_diy");
    await open(page, ID_JAKSEL);
    const before = await auditCount(ID_JAKSEL, "live.impact_correction");
    await page.getByTestId("impact-correct-tinggiAirCm").click();
    await expect(page.getByTestId("impact-correction-form")).toBeVisible();
    await page.getByTestId("impact-action-koreksi").check();
    await page.getByTestId("impact-min").fill("90");
    await page.getByTestId("impact-max").fill("90");
    await page.getByTestId("impact-reason").fill("Hasil konfirmasi ground check relawan di lokasi");
    await page.getByTestId("impact-submit").click();
    await expect(page.getByTestId("impact-notice")).toContainText("Tercatat di audit");
    await expect(page.getByTestId("impact-value-tinggiAirCm")).toContainText("90 cm", { timeout: 20_000 });
    await expect(page.getByTestId("impact-row-tinggiAirCm")).toContainText("Dikoreksi");
    expect(await auditCount(ID_JAKSEL, "live.impact_correction")).toBe(before + 1);
  });

  test("tampilan seluler 390 px: tanpa gulir horizontal, tombol >= 44 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, ID_JAKSEL);
    // Hanya panel N25-9 yang dinilai: bilah navigasi global (pemilih peran) sudah melebar di 390 px sebelum kartu ini
    // (utang lama, lihat docs/DEVIATIONS.md N25-9 butir 11) dan bukan bagian panel ini.
    const overflowing = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const bad: string[] = [];
      for (const id of ["impact-assessment-panel", "action-cards-panel"]) {
        const root = document.querySelector(`[data-testid="${id}"]`);
        if (!root) continue;
        for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
          const r = (el as HTMLElement).getBoundingClientRect();
          if (r.width > 0 && r.right > vw + 1) bad.push(`${id}:${el.tagName}.${String((el as HTMLElement).className).slice(0, 40)}`);
        }
      }
      return bad;
    });
    expect(overflowing, `Elemen melebihi lebar layar: ${overflowing.join(" | ")}`).toEqual([])
    const list = page.getByTestId("impact-list-mobile");
    await expect(list).toBeVisible();
    const btn = page.getByTestId("impact-correct-m-tinggiAirCm");
    const box = await btn.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });

  test("Briefing Live memuat 'Tiga hal yang perlu diputuskan hari ini' dan kutipan dampak bersumber", async ({ request }) => {
    const res = await request.get("/api/v1/briefing?mode=live");
    expect(res.ok()).toBe(true);
    const json = (await res.json()) as { briefing: { items: Array<{ section: string; text: string }> } };
    expect(json.briefing.items.some((i) => i.section === "keputusan_hari_ini")).toBe(true);
    const text = json.briefing.items.map((i) => i.text).join(" ");
    expect(text).toContain("Internal MDMC (usulan)");
    expect(text).not.toMatch(/NaN|undefined/);
  });
});
