/**
 * N20-3 · Umpan balik manusia pada berita Live + antrean "Tinjauan Filter" (kandidat kamus berstatus USULAN).
 *
 * Peta Live memakai muatan tiruan (tanpa jaringan), sedangkan POST/DELETE umpan balik, daftar tinjauan, dan
 * pengesahan kandidat menyentuh server nyata. Setiap baris uji dibersihkan di `afterEach` (umpan balik dicabut,
 * kandidat diturunkan ke DITOLAK lalu dibuka kembali sehingga hilang bersama buktinya) → 0 baris tersisa.
 */
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { liveHeaders, signInPageAs } from "./helpers/liveAuth";

// N21-2: peran Mode Live berasal dari SESI nyata (cookie), bukan header peran demo. Header dibangun per pemanggilan.
const OPERATOR = (): Promise<Record<string, string>> => liveHeaders("operator_diy");
const PIMPINAN = (): Promise<Record<string, string>> => liveHeaders("pimpinan_pwm");

const ID_BMKG = "e2e_n20_bmkg_resmi";
const ID_TIER2 = "e2e_n20_berita_tier2";
const ID_TIER3 = "e2e_n20_berita_tier3";
const ID_KOPI_A = "e2e_n20_kopi_a";
const ID_KOPI_B = "e2e_n20_kopi_b";
const ALL_TEST_INCIDENT_IDS = [ID_BMKG, ID_TIER2, ID_TIER3, ID_KOPI_A, ID_KOPI_B];

const KOPI_PHRASE = "kedai kopi";
const KOPI_CANDIDATE_ID = "nkc_non_alam_kedai_kopi";

function polygon(lng: number, lat: number) {
  return {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "Polygon" as const,
      coordinates: [
        [
          [lng - 0.015, lat - 0.015],
          [lng + 0.015, lat - 0.015],
          [lng + 0.015, lat + 0.015],
          [lng - 0.015, lat + 0.015],
          [lng - 0.015, lat - 0.015],
        ],
      ],
    },
  };
}

interface MockIncidentInput {
  id: string;
  title: string;
  hazard: string;
  sourceType: "BMKG" | "BERITA";
  trustTier: "TIER_1_OTORITAS" | "TIER_2_TERKONFIRMASI" | "TIER_3_PERLU_VERIFIKASI";
  lifecycleStatus: "AKTIF_TERKONFIRMASI" | "PERLU_VERIFIKASI";
  coordinates: [number, number];
  occurredAt: string;
  sourceName: string;
}

function mockIncident(input: MockIncidentInput) {
  const isNews = input.sourceType === "BERITA";
  return {
    id: input.id,
    mode: "live",
    regionScope: "DIY",
    title: input.title,
    hazard: input.hazard,
    severity: "waspada",
    officialStatus: isNews ? null : "BMKG TEWS: Gempa M5.1 — Tidak berpotensi tsunami",
    sourceType: input.sourceType,
    authorityCode: isNews ? "MEDIA" : "BMKG",
    sourceName: input.sourceName,
    sourceUrl: isNews ? "https://contoh.invalid/berita-uji" : undefined,
    verificationStatus: input.trustTier === "TIER_3_PERLU_VERIFIKASI" ? "PERLU_VERIFIKASI" : "TERVERIFIKASI",
    trustTier: input.trustTier,
    trustBadgeLabel:
      input.trustTier === "TIER_1_OTORITAS"
        ? "Terverifikasi Otoritas"
        : input.trustTier === "TIER_2_TERKONFIRMASI"
          ? "Terkonfirmasi Multi-Sumber"
          : "Sinyal Awal · Perlu Verifikasi Relawan",
    impactVerified: input.trustTier !== "TIER_3_PERLU_VERIFIKASI",
    geoPrecision: "kabupaten",
    provinceName: "Daerah Istimewa Yogyakarta",
    occurredAt: input.occurredAt,
    coordinates: input.coordinates,
    polygonGeoJson: polygon(input.coordinates[0], input.coordinates[1]),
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
    summary: "Insiden tiruan untuk uji umpan balik N20-3 (bukan data nyata).",
    lifecycleStatus: input.lifecycleStatus,
  };
}

function buildPayload(rejectedIds: ReadonlySet<string>) {
  const now = Date.now();
  const iso = (hoursAgo: number) => new Date(now - hoursAgo * 3_600_000).toISOString();
  const all = [
    mockIncident({
      id: ID_BMKG,
      title: "Gempa M5.1 — 55 km BaratDaya Bantul",
      hazard: "gempa",
      sourceType: "BMKG",
      trustTier: "TIER_1_OTORITAS",
      lifecycleStatus: "AKTIF_TERKONFIRMASI",
      coordinates: [110.31, -8.42],
      occurredAt: iso(1),
      sourceName: "BMKG TEWS (Resmi)",
    }),
    mockIncident({
      id: ID_TIER2,
      title: "Uji N20 Apel Siaga Bencana Dihadiri Ratusan Peserta di Bantul",
      hazard: "banjir",
      sourceType: "BERITA",
      trustTier: "TIER_2_TERKONFIRMASI",
      lifecycleStatus: "AKTIF_TERKONFIRMASI",
      coordinates: [110.365, -7.945],
      occurredAt: iso(3),
      sourceName: "Media Uji N20",
    }),
    mockIncident({
      id: ID_TIER3,
      title: "Uji N20 Tsunami Diskon Akhir Tahun Landa Pusat Perbelanjaan",
      hazard: "banjir",
      sourceType: "BERITA",
      trustTier: "TIER_3_PERLU_VERIFIKASI",
      lifecycleStatus: "PERLU_VERIFIKASI",
      coordinates: [110.42, -7.82],
      occurredAt: iso(2),
      sourceName: "Media Uji N20",
    }),
  ].filter((incident) => !rejectedIds.has(incident.id));

  const activeCount = all.filter((i) => i.lifecycleStatus === "AKTIF_TERKONFIRMASI").length;
  const verifyCount = all.filter((i) => i.lifecycleStatus === "PERLU_VERIFIKASI").length;
  return {
    ok: true,
    mode: "live",
    connectionStatus: "online",
    fetchedAt: new Date(now).toISOString(),
    sources: {
      bmkg: { status: "live", count: 1 },
      bmkgNowcast: { status: "live", count: 0 },
      usgs: { status: "live", count: 0 },
      kemanusiaan: { status: "live", count: 0 },
      berita: { status: "live", count: 2 },
      relawan: { status: "db", count: 0 },
      osint: { status: "db", count: 0 },
    },
    regionCounts: { diy: all.length, nasional: 0 },
    tierCounts: { tier1: 1, tier2: all.some((i) => i.id === ID_TIER2) ? 1 : 0, tier3: verifyCount },
    lifecycleCounts: {
      aktif: activeCount,
      perluVerifikasi: verifyCount,
      pemantauan: 0,
      selesai: 0,
      ditolak: rejectedIds.size,
    },
    incidents: all,
  };
}

/** Memasang peta Live tiruan + penerus POST umpan balik nyata yang menyingkirkan insiden bila server menerimanya. */
async function installLiveMocks(page: Page): Promise<{ rejected: Set<string>; statusPatches: string[] }> {
  const rejected = new Set<string>();
  const statusPatches: string[] = [];

  await page.route("**/api/v1/live/incidents*", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildPayload(rejected)),
      });
      return;
    }
    await route.continue();
  });

  await page.route("**/api/v1/live/incidents/*/status", async (route) => {
    statusPatches.push(route.request().url());
    await route.continue();
  });

  await page.route("**/api/v1/live/incidents/*/feedback", async (route) => {
    const response = await route.fetch();
    if (route.request().method() === "POST" && response.ok()) {
      const body = (await response.json().catch(() => null)) as {
        incidentId?: string;
        lifecycleStatus?: string | null;
      } | null;
      if (body?.incidentId && body.lifecycleStatus === "DITOLAK_NON_KEJADIAN") rejected.add(body.incidentId);
    }
    await route.fulfill({ response });
  });

  return { rejected, statusPatches };
}

async function openLiveMap(page: Page): Promise<void> {
  // Umpan balik berita = tulis data Live ⇒ masuk sebagai operator DIY (sesi nyata pada konteks peramban).
  await signInPageAs(page, "operator_diy");
  await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("banner-live-mode")).toBeVisible();
  await expect(page.getByTestId("radar-command-map")).toHaveAttribute("data-map-ready", "true", {
    timeout: 30_000,
  });
}

async function readFingerprint(request: APIRequestContext): Promise<string> {
  const res = await request.get("/api/v1/world/fingerprint");
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { fingerprint: string }).fingerprint;
}

async function feedbackFor(
  request: APIRequestContext,
  incidentId: string
): Promise<Array<{ reason: string; reportedByRole: string; incidentTitle: string }>> {
  const res = await request.get(`/api/v1/live/incidents/${incidentId}/feedback`);
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { feedback: Array<{ reason: string; reportedByRole: string; incidentTitle: string }> })
    .feedback;
}

async function postFeedback(
  request: APIRequestContext,
  incidentId: string,
  title: string
): Promise<void> {
  const res = await request.post(`/api/v1/live/incidents/${incidentId}/feedback`, {
    headers: await OPERATOR(),
    data: {
      reason: "BUKAN_BENCANA_ALAM",
      incidentTitle: title,
      hazardType: "banjir",
      sourceName: "Media Uji N20",
      occurredAt: new Date(Date.now() - 3_600_000).toISOString(),
    },
  });
  expect(res.status(), await res.text()).toBe(200);
}

/** Membawa kandidat uji kembali ke keadaan bersih lalu mencabut seluruh umpan balik uji (bukti hilang → USULAN yatim terhapus). */
async function cleanupTestRows(request: APIRequestContext): Promise<void> {
  // Kandidat uji mungkin tertinggal DISAHKAN/DITOLAK bila uji gagal di tengah: turunkan lalu buka kembali.
  await request.patch(`/api/v1/live/filter-review/candidates/${KOPI_CANDIDATE_ID}`, {
    headers: await PIMPINAN(),
    data: { decision: "DITOLAK" },
  });
  await request.patch(`/api/v1/live/filter-review/candidates/${KOPI_CANDIDATE_ID}`, {
    headers: await PIMPINAN(),
    data: { decision: "USULAN" },
  });
  for (const id of ALL_TEST_INCIDENT_IDS) {
    await request.delete(`/api/v1/live/incidents/${id}/feedback`, { headers: await OPERATOR() });
  }
}

async function expectNoTestRowsLeft(request: APIRequestContext): Promise<void> {
  for (const id of ALL_TEST_INCIDENT_IDS) {
    expect(await feedbackFor(request, id), `umpan balik uji ${id} harus nol`).toEqual([]);
  }
  const review = (await (
    await request.get("/api/v1/live/filter-review", { headers: await PIMPINAN() })
  ).json()) as { candidates: Array<{ id: string }> };
  expect(review.candidates.map((c) => c.id)).not.toContain(KOPI_CANDIDATE_ID);
}

function trackBrowserErrors(page: Page): { consoleErrors: string[]; pageErrors: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  return { consoleErrors, pageErrors };
}

test.describe("N20-3 — umpan balik manusia pada berita Live & Tinjauan Filter", () => {
  test.afterEach(async ({ request }) => {
    await cleanupTestRows(request);
  });

  test("1. Command Drawer: sumber resmi tak punya kontrol; berita Tier 2 → 'sudah benar' lalu 'Bukan Bencana Alam' → hilang dari peta, tercatat, fingerprint tetap, 0 baris tersisa", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    const { consoleErrors, pageErrors } = trackBrowserErrors(page);
    const fpBefore = await readFingerprint(request);
    await installLiveMocks(page);
    await openLiveMap(page);

    const mapRoot = page.getByTestId("radar-command-map");
    await expect(page.getByTestId(`incident-card-${ID_BMKG}`)).toBeVisible();
    await expect(page.getByTestId(`incident-card-${ID_TIER2}`)).toBeVisible();
    await expect(mapRoot).toHaveAttribute("data-visible-incident-count", "2");

    // Sumber resmi (BMKG) bukan berita media: tidak ada kontrol umpan balik saringan.
    await page.getByTestId(`incident-card-${ID_BMKG}`).click();
    await expect(page.getByTestId("command-drawer")).toBeVisible();
    await expect(page.getByTestId("drawer-lifecycle-card")).toBeVisible();
    await expect(page.getByTestId("btn-news-feedback-open")).toHaveCount(0);
    await expect(page.getByTestId("btn-reject-tier3-non-disaster")).toHaveCount(0);
    await page.getByTestId("command-drawer-close").click();
    await expect(page.getByTestId("command-drawer")).toHaveCount(0);

    // Berita Tier 2: buka dialog umpan balik.
    await page.getByTestId(`incident-card-${ID_TIER2}`).click();
    await expect(page.getByTestId("command-drawer")).toBeVisible();
    await page.getByTestId("btn-news-feedback-open").click();
    const dialog = page.getByTestId("news-feedback-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(page.getByTestId("news-feedback-incident-title")).toContainText("Apel Siaga Bencana");
    // Tanpa alasan terpilih, tombol kirim nonaktif.
    await expect(page.getByTestId("news-feedback-submit")).toBeDisabled();

    // Esc menutup dialog (a11y) tanpa menyimpan apa pun.
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(await feedbackFor(request, ID_TIER2)).toEqual([]);

    // "Sudah benar (ini bencana)" → tersimpan, insiden TETAP di peta.
    await page.getByTestId("btn-news-feedback-open").click();
    await expect(dialog).toBeVisible();
    await page.getByTestId("news-feedback-confirm-correct").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("drawer-lifecycle-feedback")).toContainText("sudah benar");
    await expect(page.getByTestId(`incident-card-${ID_TIER2}`)).toBeVisible();
    const afterConfirm = await feedbackFor(request, ID_TIER2);
    expect(afterConfirm).toHaveLength(1);
    expect(afterConfirm[0]).toMatchObject({ reason: "SUDAH_BENAR", reportedByRole: "operator_diy" });

    // Alasan penolakan → berita disembunyikan dari peta SEGERA; umpan balik peran yang sama menggantikan yang lama.
    await page.getByTestId("btn-news-feedback-open").click();
    await expect(dialog).toBeVisible();
    await page.getByTestId("news-feedback-reason-SEREMONIAL").check();
    await page.getByTestId("news-feedback-submit").click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("command-drawer")).toHaveCount(0);
    await expect(page.getByTestId(`incident-card-${ID_TIER2}`)).toHaveCount(0);
    await expect(mapRoot).toHaveAttribute("data-visible-incident-count", "1");
    await expect(page.getByTestId(`incident-card-${ID_BMKG}`)).toBeVisible();

    const afterReject = await feedbackFor(request, ID_TIER2);
    expect(afterReject).toHaveLength(1);
    expect(afterReject[0]).toMatchObject({ reason: "SEREMONIAL", reportedByRole: "operator_diy" });
    expect(afterReject[0].incidentTitle).toContain("Apel Siaga Bencana");

    // Isolasi Live vs Simulasi: sidik jejak dunia tidak berubah sedikit pun.
    expect(await readFingerprint(request)).toBe(fpBefore);

    // Pembersihan: umpan balik dicabut → 0 baris uji tersisa.
    const revoke = await request.delete(`/api/v1/live/incidents/${ID_TIER2}/feedback`, { headers: await OPERATOR() });
    expect(revoke.status()).toBe(200);
    expect(((await revoke.json()) as { lifecycleRestored: boolean }).lifecycleRestored).toBe(true);
    await expectNoTestRowsLeft(request);

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. Antrean Verifikasi (Tier 3): 'Bukan Bencana Alam' membuka dialog alasan (bukan PATCH status langsung) lalu menyingkirkan berita", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    const { consoleErrors, pageErrors } = trackBrowserErrors(page);
    const { statusPatches } = await installLiveMocks(page);
    await openLiveMap(page);

    await page.getByTestId("incidents-tab-queue").click();
    const tier3Card = page.getByTestId(`incident-card-${ID_TIER3}`);
    await expect(tier3Card).toBeVisible();
    await tier3Card.click();

    await expect(page.getByTestId("command-drawer")).toBeVisible();
    const rejectButton = page.getByTestId("btn-reject-tier3-non-disaster");
    await expect(rejectButton).toBeVisible();
    await rejectButton.click();

    const dialog = page.getByTestId("news-feedback-dialog");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("news-feedback-incident-title")).toContainText("Tsunami Diskon");
    await page.getByTestId("news-feedback-reason-METAFORA").check();
    await page.getByTestId("news-feedback-submit").click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId(`incident-card-${ID_TIER3}`)).toHaveCount(0);
    expect(statusPatches, "penolakan berita memakai alur umpan balik, bukan PATCH status").toEqual([]);

    const stored = await feedbackFor(request, ID_TIER3);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ reason: "METAFORA", reportedByRole: "operator_diy" });

    const revoke = await request.delete(`/api/v1/live/incidents/${ID_TIER3}/feedback`, { headers: await OPERATOR() });
    expect(revoke.status()).toBe(200);
    await expectNoTestRowsLeft(request);

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("3. RBAC server: tanpa sesi 401 SESSION_REQUIRED (header peran demo tak berlaku di Live), peran tanpa wewenang 403, alasan tak dikenal 422 — tidak ada baris tersimpan", async ({
    request,
  }) => {
    const url = `/api/v1/live/incidents/${ID_TIER2}/feedback`;
    const body = { reason: "METAFORA", incidentTitle: "Uji N20 RBAC" };

    const noSession = await request.post(url, { data: body });
    expect(noSession.status()).toBe(401);
    expect(((await noSession.json()) as { code: string }).code).toBe("SESSION_REQUIRED");

    // Header peran demo (yang dulu diterima) kini tidak memberi akses tulis Live.
    const demoHeader = await request.post(url, { headers: { "x-mdis-role": "operator_diy" }, data: body });
    expect(demoHeader.status()).toBe(401);
    expect(((await demoHeader.json()) as { code: string }).code).toBe("SESSION_REQUIRED");

    const forbidden = await request.post(url, { headers: await liveHeaders("relawan_sleman"), data: body });
    expect(forbidden.status()).toBe(403);
    expect(((await forbidden.json()) as { code: string }).code).toBe("FORBIDDEN_NEWS_FEEDBACK");

    const badReason = await request.post(url, { headers: await OPERATOR(), data: { reason: "ASAL" } });
    expect(badReason.status()).toBe(422);

    expect(await feedbackFor(request, ID_TIER2)).toEqual([]);
  });

  test("4. Tinjauan Filter (/sumber-data): kandidat lahir USULAN; hanya peran berwenang bisa mengesahkan; banner demo; cabut → buka kembali; 0 baris tersisa", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    const { consoleErrors, pageErrors } = trackBrowserErrors(page);

    // Dua berita berbeda ditolak dengan alasan sama dan berbagi frasa "kedai kopi" → satu kandidat USULAN.
    await postFeedback(request, ID_KOPI_A, "Kedai Kopi Baru Dibuka di Kawasan Wisata Pantai");
    await postFeedback(request, ID_KOPI_B, "Promo Akhir Tahun Kedai Kopi Ramai Pengunjung");

    const row = page.getByTestId(`filter-candidate-${KOPI_CANDIDATE_ID}`);
    const status = page.getByTestId(`filter-candidate-status-${KOPI_CANDIDATE_ID}`);

    // Peran tanpa wewenang pengesahan: hanya membaca.
    await signInPageAs(page, "operator_diy");
    await page.goto("/sumber-data#tinjauan-filter", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sources-tab-tinjauan")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("filter-review-panel")).toBeVisible();
    await expect(page.getByTestId("filter-review-ratify-banner")).toContainText(
      "Pengesahan demo, bukan pengesahan resmi MDMC"
    );
    await expect(row).toBeVisible();
    await expect(row).toContainText(KOPI_PHRASE);
    await expect(status).toHaveText("USULAN");
    await expect(page.getByTestId("filter-review-readonly-note")).toBeVisible();
    await expect(page.getByTestId(`filter-candidate-ratify-${KOPI_CANDIDATE_ID}`)).toHaveCount(0);
    await expect(page.getByTestId(`filter-candidate-reject-${KOPI_CANDIDATE_ID}`)).toHaveCount(0);
    await expect(page.getByTestId("filter-group-BUKAN_BENCANA_ALAM")).toContainText("Kedai Kopi");

    // Server menolak pengesahan oleh peran tanpa `rule:ratify` (status tetap USULAN).
    const denied = await request.patch(`/api/v1/live/filter-review/candidates/${KOPI_CANDIDATE_ID}`, {
      headers: await OPERATOR(),
      data: { decision: "DISAHKAN" },
    });
    expect(denied.status()).toBe(403);

    // Peran berwenang: klik pengesahan manusia → DISAHKAN + banner demo. Sesi diganti ke pimpinan PWM; URL sama
    // dengan langkah sebelumnya, sehingga mampir ke about:blank memastikan navigasi penuh (bukan navigasi hash).
    await signInPageAs(page, "pimpinan_pwm");
    await page.goto("about:blank");
    await page.goto("/sumber-data#tinjauan-filter", { waitUntil: "domcontentloaded" });
    await expect(status).toHaveText("USULAN");
    await expect(page.getByTestId("filter-review-readonly-note")).toHaveCount(0);

    // Setiap tombol yang tampak di panel (dengan baris kandidat) wajib terhubung ke handler (I-14).
    const deadButtons = await page.evaluate(() => {
      const panel = document.querySelector('[data-testid="filter-review-panel"]');
      if (!panel) return ["panel tidak ditemukan"];
      const dead: string[] = [];
      for (const btn of Array.from(panel.querySelectorAll("button"))) {
        const rect = btn.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const rec = btn as unknown as Record<string, unknown>;
        const key = Object.keys(rec).find((k) => k.startsWith("__reactProps$"));
        const props = key ? (rec[key] as Record<string, unknown> | null) : null;
        if (typeof props?.onClick !== "function") {
          dead.push(btn.getAttribute("data-testid") ?? btn.innerText);
        }
      }
      return dead;
    });
    expect(deadButtons, `Tombol mati di Tinjauan Filter: ${deadButtons.join(", ")}`).toEqual([]);

    await page.getByTestId(`filter-candidate-ratify-${KOPI_CANDIDATE_ID}`).click();
    await expect(status).toHaveText("DISAHKAN");
    await expect(page.getByTestId("filter-review-banner")).toContainText("Pengesahan demo, bukan pengesahan resmi MDMC");
    await expect(row).toContainText("Ketua PWM DIY");

    // Cabut persetujuan → DITOLAK; buka kembali → USULAN (tetap tidak berlaku sebelum disahkan lagi).
    await page.getByTestId(`filter-candidate-revoke-${KOPI_CANDIDATE_ID}`).click();
    await expect(status).toHaveText("DITOLAK");
    await page.getByTestId(`filter-candidate-reopen-${KOPI_CANDIDATE_ID}`).click();
    await expect(status).toHaveText("USULAN");
    await expect(page.getByTestId("filter-review-banner")).toContainText("dibuka kembali");

    // Pencabutan umpan balik lewat panel: kandidat USULAN kehilangan bukti → hilang dari antrean.
    await page.getByTestId(`filter-feedback-revoke-${ID_KOPI_A}`).click();
    await expect(page.getByTestId("filter-review-banner")).toContainText("dicabut");
    await expect(row).toHaveCount(0);

    await cleanupTestRows(request);
    await expectNoTestRowsLeft(request);

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
