/**
 * N25-10 - tab "Impor Laporan Resmi" pada /sumber-data (hermetik, luring, rute NYATA dengan sesi login nyata).
 * Tabel yang ditempel SINTETIS; insiden fiktif disemai langsung ke opsDb uji. Tanpa jaringan dan tanpa nomor/nama nyata.
 */
import { expect, test, type Page } from "@playwright/test";
import type { DbConnection } from "../../src/db";
import { baseLiveIncident, openOpsConnection, removeLiveIncidents, seedLiveIncidents } from "./helpers/seedLiveImpact";
import { signInPageAs } from "./helpers/liveAuth";

test.describe.configure({ mode: "serial" });

const ID_JAKSEL = "live_e2e_n2510_jaksel";
const T = "\t";
const FAKE_PHONE = ["0812", "3456", "7890"].join("");

const TABLE = [
  "LAPORAN PENANGANAN BENCANA - BNPB",
  `CP: Fulan ${FAKE_PHONE}`,
  ["Provinsi", "Kabupaten/Kota", "Jenis Kejadian", "Desa", "KK", "Jiwa"].join(T),
  ["DKI Jakarta", "Jakarta Selatan", "Banjir", "-", "-", "140"].join(T),
  ["Sulawesi Tenggara", "Kab. Wakatobi", "Banjir", "3", "23", "-"].join(T),
  ["", "JUMLAH", "", "3", "23", "140"].join(T),
].join("\n");

let conn: DbConnection;

async function scalar(sql: string, args: Array<string | number> = []): Promise<number> {
  const res = await conn.client.execute({ sql, args });
  return Number(res.rows[0]?.c ?? 0);
}

async function openTab(page: Page): Promise<void> {
  await page.goto("/sumber-data#impor-laporan-resmi", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("sources-tab-impor")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("official-import-panel")).toBeVisible({ timeout: 45_000 });
}

function rowOf(page: Page, regency: string) {
  return page.locator("li[data-testid^='official-row-']").filter({ hasText: regency });
}

test.describe("N25-10 - Impor Laporan Resmi (BNPB/BPBD) berstatus USULAN dengan pengesahan manusia", () => {
  test.beforeAll(async () => {
    conn = await openOpsConnection();
    await seedLiveIncidents(conn, [baseLiveIncident(ID_JAKSEL, "Banjir Jakarta Selatan (fixture)")]);
  });

  test.afterAll(async () => {
    const created = await conn.client.execute({ sql: "SELECT DISTINCT incident_id AS id FROM official_import_row WHERE created_incident = 1" });
    await removeLiveIncidents(conn, [ID_JAKSEL, ...created.rows.map((r) => String(r.id))]);
    await conn.client.execute({ sql: "DELETE FROM official_import_row" });
  });

  test("tanpa login: tab tampil dengan spanduk demo dan keterangan input manual, tombol aksi nonaktif berpenjelasan", async ({ page }) => {
    await openTab(page);
    await expect(page.getByTestId("official-import-ratify-banner")).toContainText("Pengesahan demo, bukan pengesahan resmi MDMC");
    await expect(page.getByTestId("official-import-manual-notice")).toContainText("bukan umpan otomatis");
    await expect(page.getByTestId("official-import-login-note")).toBeVisible();
    await expect(page.getByTestId("official-import-submit")).toBeDisabled();
  });

  test("tempel -> USULAN berdampingan dengan teks asli -> koreksi -> sahkan menautkan ke insiden; Wakatobi (tanpa insiden cocok) membuat insiden baru", async ({ page }) => {
    await signInPageAs(page, "admin_pusat");
    await openTab(page);
    await page.getByTestId("official-import-text").fill(TABLE);
    await page.getByTestId("official-import-date").fill("2026-12-13");
    await page.getByTestId("official-import-submit").click();
    await expect(page.getByTestId("official-import-banner")).toContainText("USULAN", { timeout: 30_000 });

    // Ringkasan: baris total dikecualikan, nomor/kontak disamarkan atau dibuang dan tidak tampil di halaman.
    await expect(page.getByTestId("official-import-report")).toContainText("baris total");
    // Baris berlabel "CP:" dibuang seluruhnya (nama + nomor kontak tidak disimpan).
    await expect(page.getByTestId("official-import-report")).toContainText("kontak/narahubung dibuang");
    await expect(page.locator("body")).not.toContainText(FAKE_PHONE);
    await expect(page.locator("body")).not.toContainText("Fulan");

    const jaksel = rowOf(page, "Jakarta Selatan");
    await expect(jaksel).toHaveCount(1);
    await expect(jaksel.locator("[data-testid^='official-row-status-']")).toHaveText("USULAN");
    await expect(jaksel.locator("[data-testid^='official-row-raw-']")).toContainText("140");
    // Sahkan dinonaktifkan selagi ada koreksi yang belum disimpan.
    await jaksel.locator("[data-testid^='official-row-value-'][data-testid$='-jiwaTerdampak']").fill("150");
    await expect(jaksel.locator("[data-testid^='official-row-ratify-']")).toBeDisabled();
    await jaksel.locator("[data-testid^='official-row-save-']").click();
    await expect(page.getByTestId("official-import-banner")).toContainText("Koreksi baris Jakarta Selatan disimpan");
    await jaksel.locator("[data-testid^='official-row-ratify-']").click();
    await expect(jaksel.locator("[data-testid^='official-row-status-']")).toHaveText("DISAHKAN", { timeout: 30_000 });
    await expect(jaksel.locator("[data-testid^='official-row-result-']")).toContainText(ID_JAKSEL);

    const dompu = rowOf(page, "Wakatobi");
    await dompu.locator("[data-testid^='official-row-ratify-']").click();
    await expect(dompu.locator("[data-testid^='official-row-status-']")).toHaveText("DISAHKAN", { timeout: 30_000 });
    await expect(dompu.locator("[data-testid^='official-row-result-']")).toContainText("insiden dibuat");

    expect(await scalar("SELECT COUNT(*) AS c FROM audit_logs_ops WHERE action = ?", ["official_import.ratified"])).toBeGreaterThanOrEqual(2);
    expect(await scalar("SELECT COUNT(*) AS c FROM official_import_row WHERE raw_line LIKE ? OR values_json LIKE ?", [`%${FAKE_PHONE}%`, `%${FAKE_PHONE}%`])).toBe(0);
  });

  test("detail kejadian menampilkan angka resmi diinput manual sebagai RESMI; Status Resmi tidak terisi", async ({ page }) => {
    await page.goto(`/kejadian/${ID_JAKSEL}`);
    await expect(page.getByTestId("impact-assessment-panel")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("impact-basis-jiwaTerdampak")).toContainText("RESMI");
    await expect(page.getByTestId("impact-value-jiwaTerdampak")).toContainText("150");
    await expect(page.getByTestId("impact-official-note")).toContainText("Tidak ada Status Resmi");
  });

  test("baris yang ditolak tidak dipakai; baris yang sudah diputuskan tidak punya tombol aksi", async ({ page }) => {
    await signInPageAs(page, "admin_pusat");
    await openTab(page);
    const sample = [
      "Laporan Penanganan - BNPB",
      ["Provinsi", "Kabupaten/Kota", "Jenis Kejadian", "KK", "Jiwa"].join(T),
      ["Jawa Timur", "Kab. Trenggalek", "Tanah Longsor", "11", "17"].join(T),
    ].join("\n");
    await page.getByTestId("official-import-text").fill(sample);
    await page.getByTestId("official-import-date").fill("2026-12-13");
    await page.getByTestId("official-import-submit").click();
    const row = rowOf(page, "Trenggalek");
    await expect(row).toHaveCount(1, { timeout: 30_000 });
    const importedBefore = await scalar("SELECT COUNT(*) AS c FROM live_incidents WHERE id LIKE 'live_impor_%'");
    await row.locator("[data-testid^='official-row-reject-']").click();
    await expect(row.locator("[data-testid^='official-row-status-']")).toHaveText("DITOLAK", { timeout: 30_000 });
    await expect(row.locator("[data-testid^='official-row-ratify-']")).toHaveCount(0);
    // Menolak tidak membuat insiden dari impor (insiden Trenggalek dari umpan Live lain, bila ada, bukan urusan baris ini).
    expect(await scalar("SELECT COUNT(*) AS c FROM live_incidents WHERE id LIKE 'live_impor_%'")).toBe(importedBefore);
    expect(await scalar("SELECT COUNT(*) AS c FROM official_import_row WHERE status = 'DISAHKAN' AND regency LIKE ?", ["%Trenggalek%"])).toBe(0);

    // Mencabut pengesahan baris yang membuat insiden baru: angka berhenti dipakai dan insiden buatan impor dihapus.
    expect(await scalar("SELECT COUNT(*) AS c FROM live_incidents WHERE id LIKE 'live_impor_%'")).toBeGreaterThanOrEqual(1);
    const dompu = rowOf(page, "Wakatobi");
    await dompu.locator("[data-testid^='official-row-withdraw-']").click();
    await expect(dompu.locator("[data-testid^='official-row-status-']")).toHaveText("DITOLAK", { timeout: 30_000 });
    expect(await scalar("SELECT COUNT(*) AS c FROM live_incidents WHERE id LIKE 'live_impor_%'")).toBe(0);
    expect(await scalar("SELECT COUNT(*) AS c FROM audit_logs_ops WHERE action = ?", ["official_import.withdrawn"])).toBeGreaterThanOrEqual(1);
  });
});
