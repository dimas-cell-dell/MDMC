/**
 * N24-1 - Uji "Hari Penuh" lintas-track (hermetik, luring, tanpa pesan sungguhan).
 *
 * Satu alur menyeluruh yang menyambung seluruh track Master Run N19-N23:
 *   1. berita dari fixture golden set lolos gerbang saringan -> insiden tampil di peta Live (muatan peta ditiru, tanpa jaringan);
 *   2. tombol "Bukan Bencana Alam" menolak berita non-bencana (alur umpan balik manusia, bukan PATCH status);
 *   3. masuk sebagai peran berwenang (sesi nyata); tanpa sesi => 401;
 *   4. laporan warga -> klaster -> USULAN ground check -> penugasan ground check;
 *   5. Briefing Pagi memuat butir bersumber;
 *   6. rapat -> butir USULAN -> disahkan Pimpinan -> tampil di Briefing dan SITREP bagian L;
 *   7. Koordinasi masuk kotak keluar DRY_RUN (tidak terkirim); instruksi atas nama MDMC => 422 pesan persis;
 *   8. insiden ditutup -> AAR -> arsip;
 *   9. rantai audit utuh;
 *  10. kembali ke Simulasi: sidik jejak = baseline, Tur 20 Bab otomatis 20/20 dengan fallbacks === 0.
 * Semua baris uji dibersihkan di akhir (umpan balik dicabut, penugasan dihapus, persetujuan ditarik, dunia direset).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { decideNewsItem } from "../../src/lib/live/newsAudit";
import { liveHeaders, signInPageAs } from "./helpers/liveAuth";

test.describe.configure({ mode: "serial" });

const DEMO = { "x-mdis-role": "operator_diy" };
const BASELINE_FINGERPRINT = "95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920";

const ID_NEWS_OK = "e2e_n24_berita_lolos";
const ID_NEWS_FP = "e2e_n24_berita_ditolak_manusia";
const ASSIGNMENT_INCIDENT = "live_e2e_n24_klaster";
const UNIT = "TRC MDMC PDM Bantul";
const CHAT_ID = "975318642"; // fiktif (uji)
// PNG 1x1 (foto ilustrasi uji; bukan foto nyata/orang).
const TEST_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

interface GoldenItem {
  id: string;
  title: string;
  snippet: string;
  publisher: string;
  pubDate: string;
  expected: "LOLOS" | "TOLAK";
}

const golden = JSON.parse(readFileSync(path.join(process.cwd(), "data", "fixtures", "news-golden.json"), "utf8")) as {
  referenceNow: string;
  items: GoldenItem[];
};
const NOW_MS = Date.parse(golden.referenceNow);

function goldenItem(id: string): GoldenItem {
  const found = golden.items.find((item) => item.id === id);
  if (!found) throw new Error(`Butir golden ${id} tidak ditemukan`);
  return found;
}

function gate(item: GoldenItem): "LOLOS" | "TOLAK" {
  return decideNewsItem(
    { title: item.title, description: item.snippet, publisher: item.publisher, pubDate: item.pubDate },
    { nowMs: NOW_MS }
  ).verdict;
}

async function fingerprint(request: APIRequestContext): Promise<string> {
  return ((await (await request.get("/api/v1/world/fingerprint")).json()) as { fingerprint: string }).fingerprint;
}

function polygon(lng: number, lat: number) {
  return {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "Polygon" as const,
      coordinates: [[[lng - 0.015, lat - 0.015], [lng + 0.015, lat - 0.015], [lng + 0.015, lat + 0.015], [lng - 0.015, lat + 0.015], [lng - 0.015, lat - 0.015]]],
    },
  };
}

function mockIncident(id: string, item: GoldenItem, tier: "TIER_2_TERKONFIRMASI" | "TIER_3_PERLU_VERIFIKASI", coordinates: [number, number]) {
  const verify = tier === "TIER_3_PERLU_VERIFIKASI";
  return {
    id,
    mode: "live",
    regionScope: "DIY",
    title: item.title,
    hazard: "banjir",
    severity: "waspada",
    officialStatus: null,
    sourceType: "BERITA",
    authorityCode: "MEDIA",
    sourceName: item.publisher,
    sourceUrl: "https://contoh.invalid/berita-uji",
    verificationStatus: verify ? "PERLU_VERIFIKASI" : "TERVERIFIKASI",
    trustTier: tier,
    trustBadgeLabel: verify ? "Sinyal Awal · Perlu Verifikasi Relawan" : "Terkonfirmasi Multi-Sumber",
    impactVerified: !verify,
    geoPrecision: "kabupaten",
    provinceName: "Daerah Istimewa Yogyakarta",
    occurredAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    coordinates,
    polygonGeoJson: polygon(coordinates[0], coordinates[1]),
    kabupatenCodes: ["3402"],
    kabupatenNames: ["Bantul"],
    kalurahanNames: ["Imogiri"],
    kalurahanCount: 1,
    areaKm2: 2,
    corridorKm: 1,
    affected: 0,
    affectedLow: 0,
    affectedHigh: 0,
    displaced: 0,
    vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
    summary: "Insiden tiruan dari fixture golden set untuk uji Hari Penuh N24-1 (bukan data nyata).",
    lifecycleStatus: verify ? "PERLU_VERIFIKASI" : "AKTIF_TERKONFIRMASI",
  };
}

function livePayload(rejected: ReadonlySet<string>) {
  const incidents = [
    mockIncident(ID_NEWS_OK, goldenItem("P001"), "TIER_2_TERKONFIRMASI", [110.365, -7.945]),
    mockIncident(ID_NEWS_FP, goldenItem("P002"), "TIER_3_PERLU_VERIFIKASI", [110.42, -7.82]),
  ].filter((incident) => !rejected.has(incident.id));
  const verifyCount = incidents.filter((i) => i.lifecycleStatus === "PERLU_VERIFIKASI").length;
  return {
    ok: true,
    mode: "live",
    connectionStatus: "online",
    fetchedAt: new Date().toISOString(),
    sources: {
      bmkg: { status: "live", count: 0 },
      bmkgNowcast: { status: "live", count: 0 },
      usgs: { status: "live", count: 0 },
      kemanusiaan: { status: "live", count: 0 },
      berita: { status: "live", count: incidents.length },
      relawan: { status: "db", count: 0 },
      osint: { status: "db", count: 0 },
    },
    regionCounts: { diy: incidents.length, nasional: 0 },
    tierCounts: { tier1: 0, tier2: incidents.some((i) => i.id === ID_NEWS_OK) ? 1 : 0, tier3: verifyCount },
    lifecycleCounts: { aktif: incidents.length - verifyCount, perluVerifikasi: verifyCount, pemantauan: 0, selesai: 0, ditolak: rejected.size },
    incidents,
  };
}

async function installLiveMocks(page: Page): Promise<Set<string>> {
  const rejected = new Set<string>();
  await page.route("**/api/v1/live/incidents*", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(livePayload(rejected)) });
      return;
    }
    await route.continue();
  });
  await page.route("**/api/v1/live/incidents/*/feedback", async (route) => {
    const response = await route.fetch();
    if (route.request().method() === "POST" && response.ok()) {
      const body = (await response.json().catch(() => null)) as { incidentId?: string; lifecycleStatus?: string | null } | null;
      if (body?.incidentId && body.lifecycleStatus === "DITOLAK_NON_KEJADIAN") rejected.add(body.incidentId);
    }
    await route.fulfill({ response });
  });
  return rejected;
}

test.describe("N24-1 - Hari Penuh lintas-track", () => {
  test.beforeAll(async ({ request }) => {
    expect((await request.post("/api/v1/world/reset", { headers: DEMO, data: { seed: 2026 } })).ok()).toBe(true);
    expect((await request.post("/api/v1/world/advance", { headers: DEMO, data: { to: "22:00" } })).ok()).toBe(true);
  });

  test.afterAll(async ({ request }) => {
    // Pembersihan: umpan balik dicabut, penugasan dihapus, persetujuan notifikasi ditarik, dunia direset.
    const operator = await liveHeaders("operator_diy");
    await request.delete(`/api/v1/live/incidents/${ID_NEWS_FP}/feedback`, { headers: operator });
    await request.delete(`/api/v1/live/incidents/${ID_NEWS_OK}/feedback`, { headers: operator });
    const list = await request.get(`/api/v1/verification-assignments?incidentId=${ASSIGNMENT_INCIDENT}`, { headers: operator });
    if (list.ok()) {
      const body = (await list.json()) as { assignments?: Array<{ id: string }> };
      for (const row of body.assignments ?? []) await request.delete(`/api/v1/verification-assignments/${row.id}`, { headers: operator });
    }
    await request.delete("/api/v1/notifications/subscribe?channel=telegram", { headers: await liveHeaders("operator_bantul") });
    await request.post("/api/v1/world/reset", { headers: DEMO, data: { seed: 2026 } });
    await request.post("/api/v1/world/advance", { headers: DEMO, data: { to: "22:00" } });
  });

  test("1-3. Berita fixture lolos gerbang -> peta Live; 'Bukan Bencana Alam' menolak; masuk sebagai peran berwenang", async ({ page, request }) => {
    test.setTimeout(150_000);
    expect(await fingerprint(request)).toBe(BASELINE_FINGERPRINT);
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    // Langkah 1: gerbang saringan berjalan pada fixture (deterministik, tanpa jaringan).
    expect(gate(goldenItem("P001"))).toBe("LOLOS");
    expect(gate(goldenItem("P002"))).toBe("LOLOS");
    expect(gate(goldenItem("N001"))).toBe("TOLAK"); // kecelakaan lalu lintas: bukan bencana alam

    // Langkah 3 (awal): tanpa sesi, tulis umpan balik Live ditolak 401.
    const anonymous = await request.post(`/api/v1/live/incidents/${ID_NEWS_FP}/feedback`, { data: { reason: "METAFORA", incidentTitle: "Uji N24 tanpa sesi" } });
    expect(anonymous.status()).toBe(401);

    await installLiveMocks(page);
    await signInPageAs(page, "operator_diy");
    const me = await page.request.get("/api/v1/auth/me");
    expect(me.ok()).toBe(true);
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-live-mode")).toBeVisible();
    await expect(page.getByTestId("radar-command-map")).toHaveAttribute("data-map-ready", "true", { timeout: 30_000 });
    await expect(page.getByTestId(`incident-card-${ID_NEWS_OK}`)).toBeVisible();
    await expect(page.getByTestId("radar-command-map")).toHaveAttribute("data-visible-incident-count", "1");

    // Langkah 2: antrean verifikasi -> "Bukan Bencana Alam" membuka dialog alasan lalu menyingkirkan berita.
    await page.getByTestId("incidents-tab-queue").click();
    const queued = page.getByTestId(`incident-card-${ID_NEWS_FP}`);
    await expect(queued).toBeVisible();
    await queued.click();
    await expect(page.getByTestId("command-drawer")).toBeVisible();
    await page.getByTestId("btn-reject-tier3-non-disaster").click();
    const dialog = page.getByTestId("news-feedback-dialog");
    await expect(dialog).toBeVisible();
    await page.getByTestId("news-feedback-reason-METAFORA").check();
    await page.getByTestId("news-feedback-submit").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId(`incident-card-${ID_NEWS_FP}`)).toHaveCount(0);

    const stored = (await (await request.get(`/api/v1/live/incidents/${ID_NEWS_FP}/feedback`)).json()) as {
      feedback: Array<{ reason: string; reportedByRole: string }>;
    };
    expect(stored.feedback).toHaveLength(1);
    expect(stored.feedback[0]).toMatchObject({ reason: "METAFORA", reportedByRole: "operator_diy" });

    // Isolasi: Live tidak menyentuh dunia simulasi.
    expect(await fingerprint(request)).toBe(BASELINE_FINGERPRINT);
    expect(consoleErrors, `Kesalahan konsol: ${consoleErrors.join(" | ")}`).toEqual([]);
  });

  test("4. Laporan warga -> klaster (3 perangkat, belum diverifikasi) -> penugasan ground check", async ({ page, request }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/laporan-warga?role=operator_diy", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("laporan-warga-page")).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId("citizen-mode-badge")).toHaveText("SIMULASI");
    await page.getByTestId("citizen-hazard").selectOption("banjir");
    await page.getByTestId("citizen-place").fill("Tepi Kali Code Jetis");
    await page.getByTestId("citizen-kabupaten").fill("Kota Yogyakarta");
    await page.getByTestId("citizen-detail").fill("Air meluap setinggi lutut orang dewasa di gang tepi sungai.");
    await page.getByTestId("citizen-photo").setInputFiles({ name: "uji.png", mimeType: "image/png", buffer: TEST_PNG });
    await expect(page.getByTestId("citizen-photo-preview")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("citizen-consent").check();
    await page.getByTestId("citizen-submit").click();
    await expect(page.getByTestId("citizen-message")).toContainText("Laporan diterima", { timeout: 20_000 });
    await expect(page.getByTestId("citizen-message")).toContainText(/belum diverifikasi/i);
    await expect(page.getByTestId("citizen-clusters")).toContainText("3 perangkat", { timeout: 20_000 });
    await expect(page.getByTestId("citizen-clusters")).not.toContainText(/terkonfirmasi/i);

    // Unit bertugas mendaftar kanal notifikasi dengan persetujuan (fiktif; DRY_RUN tidak mengirim apa pun).
    const subscribed = await request.post("/api/v1/notifications/subscribe", {
      headers: await liveHeaders("operator_bantul"),
      data: { channel: "telegram", address: CHAT_ID, unitLabel: UNIT, consent: true },
    });
    expect(subscribed.status()).toBe(200);

    // Penugasan ground check oleh operator berwenang (sesi nyata): menghasilkan tiket ASSIGNED, bukan konfirmasi.
    const operator = await liveHeaders("operator_diy");
    const assigned = await request.post("/api/v1/verification-assignments", {
      headers: operator,
      data: {
        incidentId: ASSIGNMENT_INCIDENT,
        incidentTitle: "Klaster laporan warga banjir tepi Kali Code (uji N24)",
        regionName: "Kota Yogyakarta",
        hazardType: "banjir",
        assignedUnit: UNIT,
        assigneeName: "Relawan Fiktif E2E",
      },
    });
    expect(assigned.status()).toBe(201);
    expect(await fingerprint(request)).toBe(BASELINE_FINGERPRINT);
  });

  test("5-6. Briefing bersumber; rapat -> USULAN -> disahkan -> Briefing dan SITREP bagian L", async ({ page, request }) => {
    test.setTimeout(150_000);
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/briefing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("briefing-sections")).toBeVisible({ timeout: 45_000 });
    const sourceCounts = await page
      .locator('[data-testid^="briefing-item-"]')
      .evaluateAll((els) => els.map((el) => el.querySelectorAll('[data-testid="briefing-sources"] a').length));
    expect(sourceCounts.length).toBeGreaterThanOrEqual(6);
    for (const count of sourceCounts) expect(count).toBeGreaterThanOrEqual(1);
    await expect(page.getByTestId("briefing-col-internal")).toContainText("Internal MDMC (usulan)");
    await expect(page.getByTestId("briefing-col-official")).toContainText("Status Resmi");

    await page.goto("/rapat?role=pimpinan_pwm", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("rapat-page")).toBeVisible({ timeout: 45_000 });
    await page.getByTestId("meeting-fill-sample").click();
    await page.getByTestId("meeting-extract").click();
    await expect(page.getByTestId("meeting-items")).toBeVisible({ timeout: 20_000 });
    const statuses = await page.locator('[data-testid^="meeting-item-"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-status")));
    expect(statuses.length).toBeGreaterThanOrEqual(8);
    expect(statuses.every((s) => s === "USULAN")).toBe(true);

    const action = page.locator('[data-testid^="meeting-item-"][data-type="tindak_lanjut"]').first();
    const actionText = ((await action.locator("p.text-sm").first().textContent()) ?? "").trim();
    expect(actionText.length).toBeGreaterThan(10);
    await action.getByRole("button", { name: /Sahkan/ }).click();
    await expect(action).toHaveAttribute("data-status", "DISAHKAN", { timeout: 20_000 });
    await expect(page.getByTestId("meeting-ratify-banner")).toContainText("Pengesahan demo, bukan pengesahan resmi MDMC");

    await page.goto("/briefing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("briefing-item-tindak-lanjut-rapat")).toContainText(actionText.slice(0, 40), { timeout: 45_000 });

    const sitrep = await request.post("/api/v1/sitrep", { headers: DEMO, data: {} });
    expect(sitrep.ok()).toBe(true);
    const body = (await sitrep.json()) as { sitrep: { sections: Array<{ code: string; body: string }> } };
    expect(body.sitrep.sections.find((s) => s.code === "L")?.body).toContain(actionText.slice(0, 40));
    expect(await fingerprint(request)).toBe(BASELINE_FINGERPRINT);
  });

  test("7. Koordinasi masuk kotak keluar DRY_RUN; instruksi atas nama MDMC => 422 pesan persis", async ({ request }) => {
    // Penugasan pada langkah 4 memasukkan pesan Koordinasi ke kotak keluar (hanya karena ada persetujuan).
    const operator = await liveHeaders("operator_diy");
    const outbox = await request.get("/api/v1/notifications/outbox", { headers: operator });
    expect(outbox.status()).toBe(200);
    const outboxBody = (await outbox.json()) as { mode: string; rows: Array<{ kind: string; status: string }> };
    expect(outboxBody.mode).toBe("DRY_RUN");
    expect(outboxBody.rows.length).toBeGreaterThanOrEqual(1);
    for (const row of outboxBody.rows) expect(["informasi", "peringatan", "permintaan_data", "tawaran_asistensi"]).toContain(row.kind);
    expect(outboxBody.rows.some((row) => row.status === "DIANTRIKAN")).toBe(true);

    // DRY_RUN: menjalankan siklus tidak mengirim apa pun ke luar.
    const run = await request.post("/api/v1/notifications/run", { headers: operator });
    expect(run.status()).toBe(200);
    expect(await run.json()).toMatchObject({ ok: true, mode: "DRY_RUN" });

    // Lembaga tidak menerbitkan instruksi.
    const instruction = await request.post("/api/v1/lanes/instruksi", {
      headers: { "x-mdis-role": "ketua_mdmc_diy" },
      data: { fromUnitId: "mdmc_pwm_diy", toUnitId: "pdm_sleman", subject: "Uji MDMC menerbitkan instruksi", body: "Harus ditolak HTTP 422." },
    });
    expect(instruction.status()).toBe(422);
    expect(JSON.stringify(await instruction.json())).toContain("Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)");
  });

  test("8. Insiden ditutup -> AAR (berjabatan) -> arsip", async ({ page, request }) => {
    test.setTimeout(150_000);
    await page.addInitScript(() => window.localStorage.setItem("mdis_app_mode_v2", "simulation"));
    await page.goto("/arsip", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("arsip-page")).toBeVisible({ timeout: 45_000 });
    const first = page.locator('[data-testid^="btn-open-"]').first();
    await expect(first).toBeVisible();
    const incidentId = ((await first.getAttribute("data-testid")) ?? "").replace("btn-open-", "");
    await first.click();
    await expect(page.getByTestId("arsip-message")).toContainText("dibuka");
    // Klik tautan dapat hilang bila daftar dirender ulang (muat ulang setelah "buka ruang kerja") di antara tekan dan lepas
    // tetikus pada beban penuh (terlihat di `verify` N24-3, tidak terulang terisolasi 3/3): ulangi klik hanya selama
    // ruang kerja belum tampil; asersi tujuan tetap sama.
    const workspace = page.getByTestId("arsip-workspace");
    await expect(async () => {
      if (!(await workspace.isVisible())) await page.getByTestId("arsip-list").getByRole("link").first().click({ timeout: 8_000 });
      await expect(workspace).toBeVisible({ timeout: 12_000 });
    }).toPass({ timeout: 90_000 });

    await page.getByTestId("aar-planned").fill("Evakuasi selesai dalam 2 jam");
    await page.getByTestId("aar-happened").fill("Evakuasi memakan 3 jam");
    await page.getByTestId("action-text").fill("Perbarui peta jalur evakuasi");
    await page.getByTestId("action-owner").fill("Koordinator Logistik");
    await page.getByTestId("action-due").fill("2030-01-01");
    await page.getByTestId("btn-add-action").click();
    await page.getByTestId("btn-save-aar").click();
    await expect(page.getByTestId("workspace-message")).toContainText("AAR disimpan");

    const docx = await request.get(`/api/v1/postdisaster/${incidentId}/export?mode=simulation&format=docx`);
    expect(docx.status()).toBe(200);
    expect(docx.headers()["x-mdis-watermark"]).toMatch(/^DRAF .+ SIMULASI$/);

    await page.goto("/arsip", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("arsip-list").locator("li").first()).toBeVisible({ timeout: 45_000 });
    expect(await fingerprint(request)).toBe(BASELINE_FINGERPRINT);
  });

  test("9-10. Rantai audit utuh; Simulasi: sidik jejak baseline dan Tur 20 Bab otomatis 20/20 fallbacks === 0", async ({ page, request }) => {
    test.setTimeout(240_000);
    // Langkah 9: hanya admin_pusat (sesi nyata); peran lain ditolak.
    const forbidden = await request.get("/api/v1/audit/verify", { headers: await liveHeaders("operator_diy") });
    expect(forbidden.status()).toBe(403);
    const verify = await request.get("/api/v1/audit/verify", { headers: await liveHeaders("admin_pusat") });
    expect(verify.status()).toBe(200);
    const audit = (await verify.json()) as { ok: boolean; intact: boolean };
    expect(audit).toMatchObject({ ok: true, intact: true });

    // Langkah 10: Simulasi.
    expect(await fingerprint(request)).toBe(BASELINE_FINGERPRINT);
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    await page.goto("/tur?autoplay=1&dwellMs=180", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-summary-panel")).toBeVisible({ timeout: 180_000 });
    await expect(page.getByTestId("tour-fallbacks-count")).toHaveText("0");
    const metrics = await page.evaluate(() => window.__MDIS_TOUR_METRICS__);
    expect(metrics?.fallbacks).toBe(0);
    await expect(page.getByTestId("summary-chapters-completed")).toHaveText("20 / 20");
    expect((await page.getByTestId("summary-fingerprint").innerText()).trim()).toBe(BASELINE_FINGERPRINT);
    expect(await fingerprint(request)).toBe(BASELINE_FINGERPRINT);
    expect(consoleErrors, `Kesalahan konsol: ${consoleErrors.join(" | ")}`).toEqual([]);
  });
});
