/**
 * N20-5 · Pemantau kesehatan & mutu sumber data pada `/sumber-data` dan `GET /api/v1/live/sources`.
 *
 * Hermetik (master I-5): tidak ada pengambilan jaringan Live — permintaan panel dialihkan ke `probe=0`, dan data pemantau
 * (keadaan sumber, ledger butir 7 hari, umpan balik manusia) di-seed LANGSUNG ke DB uji lalu dibersihkan. Yang dijaga:
 *  - blok `monitor` pada API: hitungan 7 hari, presisi terukur dari umpan balik manusia, peringatan, jeda otomatis,
 *    dan `canResume` (hanya `admin_pusat`);
 *  - banner peringatan + kolom mutu tampil di halaman; sumber yang dijeda tampil beserta alasannya;
 *  - HANYA `admin_pusat` melihat/menjalankan "Aktifkan kembali" (peran lain termasuk `pimpinan_pwm` ditolak server);
 *    klik berhasil, tercatat di audit log (mode "live"), dan sumber tidak lagi dijeda;
 *  - status terakhir yang TERSIMPAN tetap tampil saat server tidak punya snapshot (luring / baru dimulai) dan saat
 *    peramban kehilangan koneksi;
 *  - tanpa galat konsol, tanpa gulir horizontal 390 px, 0 pelanggaran axe serius/kritis, target sentuh ≥ 44 px.
 *
 * Jalankan terhadap server dan DB UJI (mis. `MDIS_DB_URL=file:./data/verify.db`, `MDIS_E2E_PORT=3101`); spek ini
 * menulis tabel pemantau untuk tiga sumber lalu membersihkannya.
 */
import { createClient, type Client } from "@libsql/client";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { resolveOpsDbUrl } from "../../src/db";
import { liveHeaders, signInPageAs } from "./helpers/liveAuth";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// N21-2: peran Mode Live berasal dari SESI nyata (cookie), bukan header peran demo. Header dibangun per pemanggilan.
const ADMIN = (): Promise<Record<string, string>> => liveHeaders("admin_pusat");
const PIMPINAN = (): Promise<Record<string, string>> => liveHeaders("pimpinan_pwm");
const OPERATOR = (): Promise<Record<string, string>> => liveHeaders("operator_diy");

const FEED_ID = "harian_jogja"; // butir + umpan balik (presisi rendah)
const PAUSED_ID = "radar_jogja"; // dijeda otomatis
const STORED_ID = "bpbd_diy"; // hanya keadaan tersimpan
const SEEDED_IDS = [FEED_ID, PAUSED_ID, STORED_ID] as const;
const PAUSE_REASON = "Gagal 12 kali berturut-turut selama 8 jam sementara sumber lain berfungsi.";
const INCIDENT_IDS = Array.from({ length: 12 }, (_, i) => `live_news_e2e${String(i).padStart(6, "0")}`);

interface MonitorAlert {
  sourceId: string;
  code: string;
  message: string;
}
interface MonitorEntry {
  sourceId: string;
  kind: "feed" | "adaptor";
  status: string | null;
  statusOrigin: "langsung" | "tersimpan";
  lastSuccessAt: string | null;
  window: { days: number; fetched: number; passed: number; rejected: number; filteredEarly: number };
  precision: { judged: number; correct: number; wrong: number; value: number | null; belowThreshold: boolean };
  paused: { paused: boolean; reason: string | null; resumedByRole: string | null };
  alerts: MonitorAlert[];
}
interface SourcesPayload {
  ok: boolean;
  sources: Array<{ key: string; status: string; lastSuccessAt: string | null }>;
  monitor: {
    windowDays: number;
    canResume: boolean;
    alerts: MonitorAlert[];
    sources: Record<string, MonitorEntry>;
  } | null;
}

/**
 * Data pemantau & audit Live hidup di opsDb (N21-1), bukan simDb. Memakai resolver YANG SAMA dengan server:
 * `MDIS_OPS_DB_URL` atau berkas saudara simDb (`MDIS_DB_URL=file:./data/verify.db` ⇒ `data/verify-ops.db`).
 */
function testDbUrl(): string {
  return resolveOpsDbUrl();
}

/** Meneruskan pemuatan panel ke handler nyata dengan `probe=0` (tanpa pengambilan jaringan Live). */
async function keepSourcesRequestOffline(page: Page): Promise<void> {
  await page.route("**/api/v1/live/sources**", async (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set("probe", "0");
    await route.continue({ url: url.toString() });
  });
}

async function fetchPayload(page: Page, headers: Record<string, string> = {}): Promise<SourcesPayload> {
  const res = await page.request.get("/api/v1/live/sources?probe=0", { headers });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as SourcesPayload;
  expect(body.ok).toBe(true);
  return body;
}

test.describe("N20-5 — pemantau kesehatan & mutu sumber di /sumber-data", () => {
  let db: Client | undefined;
  let auditStartId = 0;

  async function cleanup(client: Client): Promise<void> {
    await client.execute({
      sql: `DELETE FROM source_health_state WHERE source_id IN (${SEEDED_IDS.map(() => "?").join(",")})`,
      args: [...SEEDED_IDS],
    });
    await client.execute("DELETE FROM source_item_log WHERE item_key LIKE 'e2e\\_%' ESCAPE '\\'");
    await client.execute("DELETE FROM news_feedback WHERE id LIKE 'e2e\\_fb\\_%' ESCAPE '\\'");
    // N21-3: baris `audit_logs_ops` TIDAK dihapus — log audit berantai hash (append-only); menghapusnya memutus rantai.
    // Isolasi antar-tes memakai penanda `auditStartId` yang diambil ulang pada setiap `seed`.
  }

  async function seed(client: Client, nowMs: number): Promise<void> {
    await cleanup(client);
    const max = await client.execute("SELECT COALESCE(MAX(id), 0) AS m FROM audit_logs_ops");
    auditStartId = Number(max.rows[0]?.m ?? 0);
    const stateSql = `INSERT INTO source_health_state
      (source_id, first_tracked_ms, last_status, last_status_ms, last_success_ms, retry_marker_ms, consecutive_failures,
       first_failure_ms, newest_item_ms, paused, paused_at_ms, paused_reason, resumed_at_ms, resumed_by_role,
       active_alerts_json, updated_at_ms)
      VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, NULL, NULL, '[]', ?)`;
    // Feed sehat dengan butir terbaru 10 jam lalu (di dalam ambang 24 jam) — peringatan yang diuji hanya presisi.
    await client.execute({
      sql: stateSql,
      args: [FEED_ID, nowMs - 3 * DAY, "ok", nowMs - 2 * HOUR, nowMs - 2 * HOUR, 0, null, nowMs - 10 * HOUR, 0, null, null, nowMs - 2 * HOUR],
    });
    // Sumber dijeda otomatis: keadaan tersimpan = offline, sukses terakhir 9 jam lalu.
    await client.execute({
      sql: stateSql,
      args: [PAUSED_ID, nowMs - 3 * DAY, "offline", nowMs - HOUR, nowMs - 9 * HOUR, 12, nowMs - 8 * HOUR, nowMs - 30 * HOUR, 1, nowMs - HOUR, PAUSE_REASON, nowMs - HOUR],
    });
    await client.execute({
      sql: stateSql,
      args: [STORED_ID, nowMs - 3 * DAY, "ok", nowMs - 3 * HOUR, nowMs - 3 * HOUR, 0, null, nowMs - HOUR, 0, null, null, nowMs - 3 * HOUR],
    });

    const ledgerSql =
      "INSERT INTO source_item_log (source_id, item_key, first_seen_ms, outcome, incident_id) VALUES (?, ?, ?, ?, ?)";
    const seen = nowMs - DAY;
    for (let i = 0; i < INCIDENT_IDS.length; i += 1) {
      await client.execute({ sql: ledgerSql, args: [FEED_ID, `e2e_lolos_${i}`, seen, "lolos", INCIDENT_IDS[i]] });
    }
    for (let i = 0; i < 2; i += 1) {
      await client.execute({ sql: ledgerSql, args: [FEED_ID, `e2e_ditolak_${i}`, seen, "ditolak", null] });
    }
    for (let i = 0; i < 4; i += 1) {
      await client.execute({ sql: ledgerSql, args: [FEED_ID, `e2e_prasaring_${i}`, seen, "prasaring", null] });
    }

    // 12 insiden dinilai manusia: 5 "sudah benar", 7 menolak ⇒ presisi 5/12 ≈ 42 % (< 80 %, sampel ≥ 10).
    const feedbackSql = `INSERT INTO news_feedback
      (id, incident_id, incident_title, hazard_type, source_name, incident_occurred_at, reason, reported_by_role, created_at)
      VALUES (?, ?, ?, 'banjir', 'Harian Jogja', ?, ?, 'operator_diy', ?)`;
    const createdAt = new Date(nowMs - DAY).toISOString();
    for (let i = 0; i < INCIDENT_IDS.length; i += 1) {
      await client.execute({
        sql: feedbackSql,
        args: [
          `e2e_fb_${i}`,
          INCIDENT_IDS[i],
          `Judul fiktif uji E2E ${i}`,
          createdAt,
          i < 5 ? "SUDAH_BENAR" : "BUKAN_BENCANA_ALAM",
          createdAt,
        ],
      });
    }
  }

  /** Klien DB uji (dibuka sekali). Panggilan API pertama memastikan tabel pemantau sudah dibuat server. */
  async function openDb(): Promise<Client> {
    if (db) return db;
    const client = createClient({ url: testDbUrl() });
    await client.execute("PRAGMA busy_timeout = 5000");
    const max = await client.execute("SELECT COALESCE(MAX(id), 0) AS m FROM audit_logs_ops");
    auditStartId = Number(max.rows[0]?.m ?? 0);
    db = client;
    return client;
  }

  test.beforeEach(async ({ request }) => {
    // Panggilan pertama membuat tabel pemantau di DB server (migrasi `CREATE TABLE IF NOT EXISTS`).
    const ensure = await request.get("/api/v1/live/sources?probe=0");
    expect(ensure.status()).toBe(200);
    await seed(await openDb(), Date.now());
  });

  test.afterAll(async () => {
    if (!db) return;
    try {
      await cleanup(db);
    } finally {
      db.close();
      db = undefined;
    }
  });

  test("1. API: blok `monitor` memuat hitungan 7 hari, presisi dari umpan balik, peringatan, jeda otomatis, dan canResume sesuai peran", async ({ page }) => {
    const admin = await fetchPayload(page, await ADMIN());
    expect(admin.monitor).not.toBeNull();
    const monitor = admin.monitor!;
    expect(monitor.windowDays).toBe(7);
    expect(monitor.canResume).toBe(true);
    // Setiap sumber katalog punya entri pemantau.
    for (const s of admin.sources) expect(monitor.sources[s.key], s.key).toBeDefined();

    const feed = monitor.sources[FEED_ID];
    expect(feed.kind).toBe("feed");
    // `>=`: bila server sempat mengambil feed nyata, butir sungguhan ikut bertambah; butir seed selalu ada.
    expect(feed.window.fetched).toBeGreaterThanOrEqual(18);
    expect(feed.window.passed).toBeGreaterThanOrEqual(12);
    expect(feed.window.rejected).toBeGreaterThanOrEqual(2);
    expect(feed.window.filteredEarly).toBeGreaterThanOrEqual(4);
    expect(feed.precision).toMatchObject({ judged: 12, correct: 5, wrong: 7, belowThreshold: true });
    expect(feed.precision.value).toBeCloseTo(5 / 12, 6);
    expect(feed.alerts.map((a) => a.code)).toContain("PRESISI_RENDAH");

    const paused = monitor.sources[PAUSED_ID];
    expect(paused.paused.paused).toBe(true);
    expect(paused.paused.reason).toBe(PAUSE_REASON);
    // Sumber dijeda tidak diambil: yang tampil selalu keadaan tersimpan, bukan snapshot proses yang basi.
    expect(paused.statusOrigin).toBe("tersimpan");
    expect(paused.status).toBe("offline");
    expect(paused.lastSuccessAt).not.toBeNull();
    expect(paused.alerts.map((a) => a.code)).toContain("DIJEDA_OTOMATIS");
    expect(monitor.alerts.map((a) => `${a.sourceId}:${a.code}`)).toEqual(
      expect.arrayContaining([`${FEED_ID}:PRESISI_RENDAH`, `${PAUSED_ID}:DIJEDA_OTOMATIS`])
    );

    // canResume: hanya admin_pusat — pimpinan_pwm (yang berwenang mengesahkan aturan) dan operator tidak.
    for (const headers of [await PIMPINAN(), await OPERATOR(), {}]) {
      const other = await fetchPayload(page, headers);
      expect(other.monitor?.canResume, JSON.stringify(headers)).toBe(false);
    }
    // Pemantau tidak memuat rahasia/kunci (master I-4).
    expect(JSON.stringify(admin)).not.toMatch(/api[_-]?key=|apikey=|access_token=|"requiresKey":true/i);
  });

  test("2. halaman: banner peringatan, kolom butir 7 hari & presisi, sumber dijeda; tanpa galat konsol", async ({ page }) => {
    await keepSourcesRequestOffline(page);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signInPageAs(page, "operator_diy");
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sources-health-page")).toBeVisible();

    const banner = page.getByTestId("sources-alert-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute("role", "status");
    await expect(banner).toHaveAttribute("aria-live", "polite");
    await expect(page.getByTestId(`source-alert-${FEED_ID}-PRESISI_RENDAH`)).toContainText("42%");
    await expect(page.getByTestId(`source-alert-${PAUSED_ID}-DIJEDA_OTOMATIS`)).toContainText("dijeda otomatis");
    // Peringatan informatif: tidak mengubah Status Resmi / Tingkat Siaga (AGENTS.md §4.1).
    await expect(banner).toContainText("tidak mengubah Status Resmi");

    // Kolom butir 7 hari + presisi pada feed ber-seed.
    const window = page.getByTestId(`source-window-${FEED_ID}`);
    await expect(window).toContainText("Diambil");
    await expect(window).toContainText("Dibuang awal");
    const precision = page.getByTestId(`source-precision-${FEED_ID}`);
    await expect(precision).toContainText("42%");
    await expect(precision).toContainText("5 benar · 7 salah dari 12");
    await expect(precision).toContainText("Di bawah ambang 80%");
    await expect(page.getByTestId(`source-alert-chip-${FEED_ID}-PRESISI_RENDAH`)).toBeVisible();

    // Sumber dijeda: lencana + alasan; adaptor otoritas tidak punya hitungan butir (bukan feed berita).
    const pausedBox = page.getByTestId(`source-paused-${PAUSED_ID}`);
    await expect(pausedBox).toContainText("Dijeda otomatis");
    await expect(pausedBox).toContainText(PAUSE_REASON);
    await expect(page.getByTestId("source-window-bmkg_autogempa")).toContainText("Bukan feed berita");

    // Legenda memuat ambang dari konfigurasi dan menyatakan adaptor otoritas tidak pernah dijeda.
    const legend = page.getByTestId("sources-monitor-legend");
    await expect(legend).toContainText("80%");
    await expect(legend).toContainText("tidak pernah dijeda otomatis");

    // Sumber `tidak_tersedia` tetap di bagian terpisah dengan lencana "Tidak tersedia" (bukan baris katalog).
    await expect(page.getByTestId("source-na-badge-tribun_jogja")).toContainText("Tidak tersedia");
    await expect(page.getByTestId("source-row-tribun_jogja")).toHaveCount(0);

    expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toHaveLength(0);
    expect(consoleErrors, `console.error: ${consoleErrors.join(" | ")}`).toHaveLength(0);
  });

  test("3. peran non-admin: tidak ada tombol 'Aktifkan kembali'; server menolak POST langsung (tanpa sesi 401 SESSION_REQUIRED, pimpinan_pwm 403 FORBIDDEN) dan sumber tetap dijeda", async ({ page, request }) => {
    await keepSourcesRequestOffline(page);
    for (const role of ["operator_diy", "pimpinan_pwm"] as const) {
      await signInPageAs(page, role);
      await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId(`source-paused-${PAUSED_ID}`), role).toBeVisible();
      await expect(page.getByTestId(`source-resume-${PAUSED_ID}`), role).toHaveCount(0);
      await expect(page.getByTestId(`source-resume-note-${PAUSED_ID}`), role).toContainText("Administrator MDMC PP");
    }

    // Tanpa sesi (konteks `request` terpisah dari cookie peramban) ⇒ 401; header peran demo tidak memberi akses Live.
    const anonymous = await request.post(`/api/v1/live/sources/${PAUSED_ID}/resume`);
    expect(anonymous.status()).toBe(401);
    expect(((await anonymous.json()) as { code: string }).code).toBe("SESSION_REQUIRED");
    const demoRole = await request.post(`/api/v1/live/sources/${PAUSED_ID}/resume`, { headers: { "x-mdis-role": "admin_pusat" } });
    expect(demoRole.status()).toBe(401);
    for (const headers of [await PIMPINAN(), await OPERATOR()]) {
      const res = await request.post(`/api/v1/live/sources/${PAUSED_ID}/resume`, { headers });
      expect(res.status()).toBe(403);
      expect(((await res.json()) as { code: string }).code).toBe("FORBIDDEN");
    }
    const body = await fetchPayload(page, await ADMIN());
    expect(body.monitor?.sources[PAUSED_ID].paused.paused).toBe(true);
  });

  test("4. admin_pusat: tombol 'Aktifkan kembali' (≥ 44 px) berhasil, tercatat di audit log mode live, sumber tidak lagi dijeda", async ({ page }) => {
    await keepSourcesRequestOffline(page);
    await signInPageAs(page, "admin_pusat");
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });
    const resume = page.getByTestId(`source-resume-${PAUSED_ID}`);
    await expect(resume).toBeVisible();
    await expect(resume).toHaveText("Aktifkan kembali");
    const box = await resume.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    await resume.click();
    await expect(page.getByTestId("sources-action-banner")).toContainText("diaktifkan kembali");
    await expect(page.getByTestId("sources-action-banner")).toContainText("audit log");
    await expect(page.getByTestId(`source-paused-${PAUSED_ID}`)).toHaveCount(0);
    await expect(page.getByTestId(`source-resume-${PAUSED_ID}`)).toHaveCount(0);

    const client = await openDb();
    const state = await client.execute({ sql: "SELECT paused, resumed_by_role FROM source_health_state WHERE source_id = ?", args: [PAUSED_ID] });
    expect(Number(state.rows[0]?.paused)).toBe(0);
    expect(String(state.rows[0]?.resumed_by_role)).toBe("admin_pusat");

    const audit = await client.execute({
      sql: "SELECT actor_role, mode, entity_type, detail_json FROM audit_logs_ops WHERE action = 'source_health.resumed' AND entity_id = ? AND id > ?",
      args: [PAUSED_ID, auditStartId],
    });
    expect(audit.rows).toHaveLength(1);
    expect(String(audit.rows[0].actor_role)).toBe("admin_pusat");
    expect(String(audit.rows[0].mode)).toBe("live");
    expect(String(audit.rows[0].entity_type)).toBe("live_source");
    const detail = JSON.parse(String(audit.rows[0].detail_json)) as Record<string, unknown>;
    expect(detail.officialStatusMutated).toBe(false);
    expect(detail.previousReason).toBe(PAUSE_REASON);

    // Mengaktifkan kembali sumber yang tidak dijeda ⇒ 409 (tidak ada audit ganda).
    const again = await page.request.post(`/api/v1/live/sources/${PAUSED_ID}/resume`, { headers: await ADMIN() });
    expect(again.status()).toBe(409);
  });

  test("5. luring: status terakhir TERSIMPAN tetap tampil (server tanpa snapshot) dan data tetap di layar saat peramban kehilangan koneksi", async ({ page }) => {
    // (a) Respons server yang baru dimulai / luring: tidak ada snapshot proses, hanya keadaan tersimpan. Server uji sudah
    // berjalan lama, jadi respons NYATA disimulasikan menjadi bentuk itu (logika server diuji unit `buildMonitorReport`).
    const storedSuccess = new Date(Date.now() - 3 * HOUR).toISOString();
    await page.route("**/api/v1/live/sources**", async (route) => {
      const url = new URL(route.request().url());
      url.searchParams.set("probe", "0");
      const response = await route.fetch({ url: url.toString() });
      const payload = (await response.json()) as SourcesPayload & {
        sources: Array<{ key: string; status: string; lastSuccessAt: string | null; nextRetryAt: string | null }>;
      };
      payload.sources = payload.sources.map((s) => ({ ...s, status: "offline", lastSuccessAt: null, nextRetryAt: null }));
      if (payload.monitor) {
        payload.monitor.sources[STORED_ID] = {
          ...payload.monitor.sources[STORED_ID],
          status: "ok",
          statusOrigin: "tersimpan",
          lastSuccessAt: storedSuccess,
        };
      }
      await route.fulfill({
        status: response.status(),
        headers: { "content-type": "application/json", "cache-control": "no-store" },
        body: JSON.stringify(payload),
      });
    });

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await signInPageAs(page, "operator_diy");
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId(`source-status-${STORED_ID}`)).toContainText("Offline");
    await expect(page.getByTestId(`source-last-known-${STORED_ID}`)).toContainText("Terakhir diketahui (tersimpan)");
    await expect(page.getByTestId(`source-last-known-${STORED_ID}`)).toContainText("OK (Aktif)");
    await expect(page.getByTestId(`source-last-success-${STORED_ID}`)).toContainText("(tersimpan)");
    await expect(page.getByTestId(`source-last-success-${STORED_ID}`)).not.toContainText("Belum tercatat");
    // Sumber dijeda: keadaan tersimpan SELALU dipakai (server nyata, tanpa simulasi).
    await expect(page.getByTestId(`source-last-known-${PAUSED_ID}`)).toContainText("Terakhir diketahui (tersimpan)");

    // (b) Peramban kehilangan koneksi (permintaan diputus seperti ERR_INTERNET_DISCONNECTED): segarkan gagal, tetapi
    // isi halaman (banner, status tersimpan) tetap ada dan tombol segarkan pulih.
    const failedRequests: string[] = [];
    page.on("requestfailed", (req) => {
      if (req.url().includes("/api/v1/live/sources")) failedRequests.push(req.url());
    });
    const rowCount = await page.locator('[data-testid^="source-row-"]').count();
    await page.unroute("**/api/v1/live/sources**");
    await page.route("**/api/v1/live/sources**", (route) => route.abort("internetdisconnected"));
    await page.getByTestId("sources-refresh-btn").click();
    await expect.poll(() => failedRequests.length, { message: "permintaan segarkan harus gagal saat luring" }).toBeGreaterThan(0);
    await expect(page.getByTestId("sources-refresh-btn")).toBeEnabled();
    await expect(page.locator('[data-testid^="source-row-"]')).toHaveCount(rowCount);
    await expect(page.getByTestId(`source-alert-${FEED_ID}-PRESISI_RENDAH`)).toBeVisible();
    await expect(page.getByTestId(`source-last-known-${STORED_ID}`)).toContainText("OK (Aktif)");
    expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toHaveLength(0);
  });

  test("6. ponsel 390 px: banner & kolom pemantau tanpa gulir horizontal pada isi; 0 pelanggaran axe serius/kritis; tombol aktifkan kembali ≥ 44 px", async ({ page }) => {
    await keepSourcesRequestOffline(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await signInPageAs(page, "admin_pusat");
    await page.goto("/sumber-data", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId(`source-alert-${FEED_ID}-PRESISI_RENDAH`)).toBeVisible();
    await expect(page.getByTestId(`source-resume-${PAUSED_ID}`)).toBeAttached();

    // Ruang lingkup: ISI halaman (bilah navigasi global meluap ≤ 430 px di semua rute — temuan lama, N24-2). Elemen isi
    // hanya boleh melewati tepi layar bila berada di dalam wadah yang dapat digulir (mis. tabel `overflow-x-auto`).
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

    for (const selector of ['[data-testid="sources-alert-banner"]', '[data-testid="sources-monitor-legend"]']) {
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).include(selector).analyze();
      const severe = axe.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id} [${v.impact}] ×${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 140)).join(" ; ")}`);
      expect(severe, `${selector}\n${severe.join("\n")}`).toEqual([]);
    }

    const resume = page.getByTestId(`source-resume-${PAUSED_ID}`);
    await resume.scrollIntoViewIfNeeded();
    const box = await resume.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
