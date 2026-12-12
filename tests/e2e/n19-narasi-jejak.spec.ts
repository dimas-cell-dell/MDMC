import { expect, test, type Page } from "@playwright/test";
import { getNarasi } from "../../src/lib/tour/narasiBab";
import { placeholderKeys } from "../../src/lib/tour/narration";

/**
 * N19-4 — Narasi berfakta 20 bab, DSL langkah, suara/subtitel, dan Jejak Data.
 *
 * Bab diputar lewat `?play=1` (pemutar langsung, jeda). Bila pacing perlu berjalan, `rate=8/16`
 * mempercepat `wait` skrip (laju virtual) tanpa mengubah urutan; suara otomatis nonaktif pada `rate`.
 */

interface FillEntry {
  bab: number;
  key: string;
  value: string;
}

async function fills(page: Page, bab: number): Promise<FillEntry[]> {
  return page.evaluate(
    (b) => (window.__MDIS_TOUR_METRICS__?.fillsLog ?? []).filter((e) => e.bab === b).map((e) => ({ ...e })),
    bab
  );
}

/** Pemformat independen (bukan kode aplikasi) untuk membandingkan isian narasi dengan fakta mentah. */
function formatLikeScreen(key: string, value: unknown): string {
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (typeof value === "number") {
    const id = value.toLocaleString("id-ID");
    return key.toLowerCase().includes("cashidr") ? `Rp ${id}` : id;
  }
  return String(value);
}

async function openPlayer(page: Page, bab: number, query = "play=1") {
  await page.goto(`/tur/${bab}?${query}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("tour-chapter-indicator")).toContainText(`BAB ${bab} / 20`, {
    timeout: 30_000,
  });
  await expect(page.getByTestId("tour-stage-container")).toBeVisible({ timeout: 45_000 });
}

test.describe("N19-4 — narasi berfakta, DSL langkah, suara/subtitel, Jejak Data", () => {
  test("(d) angka sama: isian narasi Bab 8/14/17/19 = fakta API = kotak narasi = layar modul", async ({
    page,
    request,
  }) => {
    for (const bab of [8, 14, 17, 19]) {
      await openPlayer(page, bab);
      await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();

      const api = (await (await request.get(`/api/v1/tour/facts/${bab}`)).json()) as {
        facts: Record<string, unknown>;
      };
      await expect.poll(async () => (await fills(page, bab)).length, { timeout: 15_000 }).toBeGreaterThan(3);
      const log = await fills(page, bab);

      // Setiap isian = pemformatan fakta mentah dari API yang sama (satu dunia, satu angka).
      for (const entry of log) {
        expect(entry.value, `bab ${bab} · ${entry.key}`).toBe(formatLikeScreen(entry.key, api.facts[entry.key]));
      }

      // Angka berplaceholder pada body tampil utuh di kotak narasi.
      const bodyKeys = new Set(placeholderKeys(getNarasi(bab).body));
      const narrative = page.getByTestId("tour-narrative-box");
      for (const entry of log.filter((e) => bodyKeys.has(e.key))) {
        await expect(narrative, `bab ${bab} · ${entry.key}`).toContainText(entry.value);
      }
    }
  });

  test("(d) layar modul memuat angka yang sama dengan isian narasi (Bab 8 dan Bab 19)", async ({ page }) => {
    await openPlayer(page, 8);
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();
    const log8 = await fills(page, 8);
    const affected = log8.find((e) => e.key === "slemanAffected")!.value;
    const displaced = log8.find((e) => e.key === "slemanDisplaced")!.value;
    const frame8 = page.frameLocator('[data-testid="tour-stage-iframe"]');
    await expect(frame8.getByTestId("impact-affected")).toContainText(affected);
    await expect(frame8.getByTestId("impact-displaced")).toContainText(displaced);

    await openPlayer(page, 19);
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();
    const log19 = await fills(page, 19);
    const combined = log19.find((e) => e.key === "combinedAffected")!.value;
    const frame19 = page.frameLocator('[data-testid="tour-stage-iframe"]');
    await expect(frame19.getByTestId("sitrep-metric-affected")).toContainText(combined);
  });

  test("caption panggung mengikuti op caption, chip benang cerita tampil, dan jeda membekukan pewaktu", async ({
    page,
    request,
  }) => {
    // 1×: tiap caption bertahan beberapa detik sehingga urutan dapat diamati tanpa balapan.
    await openPlayer(page, 8, "play=1");
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();
    const api = (await (await request.get("/api/v1/tour/facts/8")).json()) as {
      facts: Record<string, unknown>;
    };
    const affected = formatLikeScreen("slemanAffected", api.facts.slemanAffected);
    const displaced = formatLikeScreen("slemanDisplaced", api.facts.slemanDisplaced);
    const storyName = String(api.facts.storyName);
    expect(storyName.length).toBeGreaterThan(3);

    // Jeda: caption pertama + simpul cerita sudah ada, tetapi tak ada pewaktu tur yang hidup.
    await expect(page.getByTestId("tour-stage-caption")).toHaveText(`Terdampak ${affected} jiwa (SIMULASI)`);
    await expect(page.getByTestId("tour-story-chip")).toHaveText(
      `Jejak laporan ${storyName} · simpul 4/8`
    );
    await expect
      .poll(async () => page.evaluate(() => window.__MDIS_TOUR_METRICS__!.playbackResources))
      .toBe(0);

    // Memutar: wait berjalan (terdaftar sebagai sumber daya putar), caption maju ke langkah berikut.
    await page.getByTestId("tour-play-pause-btn").click();
    await expect(page.getByTestId("tour-stage-caption")).toHaveText(`Pengungsi ${displaced} jiwa (SIMULASI)`, {
      timeout: 25_000,
    });

    // Jeda lagi: pewaktu dilepas seketika, caption tak lagi maju.
    await page.getByTestId("tour-play-pause-btn").click();
    await expect
      .poll(async () => page.evaluate(() => window.__MDIS_TOUR_METRICS__!.playbackResources))
      .toBe(0);
    const captionSaatJeda = await page.getByTestId("tour-stage-caption").innerText();
    await page.waitForTimeout(1500);
    await expect(page.getByTestId("tour-stage-caption")).toHaveText(captionSaatJeda);
    expect(await page.evaluate(() => window.__MDIS_TOUR_METRICS__!.state)).toBe("paused");
  });

  test("wait skrip terdaftar sebagai sumber daya 'stage-wait' selama memutar pada 1×", async ({ page }) => {
    await openPlayer(page, 8);
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();
    await page.getByTestId("tour-play-pause-btn").click();
    await expect
      .poll(async () => page.evaluate(() => window.__MDIS_TOUR_METRICS__!.playbackKinds))
      .toContain("stage-wait");
    await page.getByTestId("tour-play-pause-btn").click();
    await expect
      .poll(async () => page.evaluate(() => window.__MDIS_TOUR_METRICS__!.playbackResources))
      .toBe(0);
  });

  test("Jejak Data Bab 19: 8 simpul nyata (world_events + audit_logs), sidik jejak tak berubah, tanpa error konsol", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await openPlayer(page, 19, "play=1&rate=16");
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();
    const fpSebelum = (await (await request.get("/api/v1/world/fingerprint")).json()) as {
      fingerprint: string;
    };

    await page.getByTestId("tour-play-pause-btn").click();
    const panel = page.getByTestId("tour-jejak-data");
    await expect(panel).toBeVisible({ timeout: 30_000 });
    await expect(panel).toHaveAttribute("data-reached", "8", { timeout: 30_000 });
    await expect(page.getByTestId("tour-story-chip")).toContainText("simpul 8/8");

    const nodes = panel.locator('[data-testid^="tour-jejak-node-"]');
    await expect(nodes).toHaveCount(8);
    const moduls = await nodes.evaluateAll((els) => els.map((el) => el.getAttribute("data-modul")));
    expect(moduls).toEqual(["peta", "field", "asesmen", "dampak", "kebutuhan", "kelas", "qrd", "sitrep"]);
    const auditIds = await nodes.evaluateAll((els) =>
      els.map((el) => Number(el.getAttribute("data-audit-id")))
    );
    for (const id of auditIds) expect(id).toBeGreaterThan(0);

    // Setiap simpul = satu baris audit sungguhan dengan aksi dan entitas peristiwa dunia yang sama.
    const jejak = (await (await request.get("/api/v1/tour/jejak")).json()) as {
      ok: boolean;
      dataStatus: string;
      storyName: string | null;
      nodes: Array<{ index: number; seq: number; auditId: number; type: string }>;
    };
    expect(jejak.ok).toBe(true);
    expect(jejak.dataStatus).toBe("SIMULASI");
    expect(jejak.nodes.map((n) => n.auditId)).toEqual(auditIds);
    const audit = (await (await request.get("/api/v1/world/audit?since=0")).json()) as {
      items: Array<{ id: number; action: string; entityType: string; entityId: string }>;
    };
    for (const node of jejak.nodes) {
      const row = audit.items.find((item) => item.id === node.auditId);
      expect(row, `baris audit #${node.auditId}`).toBeDefined();
      expect(row!.action).toBe(node.type);
      expect(row!.entityType).toBe("world_event");
      expect(row!.entityId).toBe(`seq:${node.seq}`);
    }

    // Nama tokoh = nama fiktif yang sama dengan fakta bab (bukan nama orang nyata).
    const facts19 = (await (await request.get("/api/v1/tour/facts/19")).json()) as {
      facts: Record<string, unknown>;
    };
    expect(jejak.storyName).toBe(String(facts19.facts.storyName));
    await expect(page.getByTestId("tour-story-chip")).toContainText(String(facts19.facts.storyName));

    // Membaca jejak tidak menulis peristiwa dunia: sidik jejak sama.
    const fpSesudah = (await (await request.get("/api/v1/world/fingerprint")).json()) as {
      fingerprint: string;
    };
    expect(fpSesudah.fingerprint).toBe(fpSebelum.fingerprint);
    expect(await page.evaluate(() => window.__MDIS_TOUR_METRICS__!.fallbacks)).toBe(0);
    expect(consoleErrors, `Error konsol: ${consoleErrors.join(" | ")}`).toEqual([]);
  });

  test("Jejak Data Bab 19 pada ponsel 390×844 tanpa gulir horizontal", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPlayer(page, 19, "play=1&rate=16");
    await page.getByTestId("tour-play-pause-btn").click();
    const panel = page.getByTestId("tour-jejak-data");
    await expect(panel).toBeVisible({ timeout: 30_000 });
    await expect(panel).toHaveAttribute("data-reached", "8", { timeout: 30_000 });

    const box = (await panel.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390 + 0.5);
    const overflow = await page.evaluate(() => ({
      doc: document.documentElement.scrollWidth,
      inner: window.innerWidth,
    }));
    expect(overflow.doc).toBeLessThanOrEqual(overflow.inner);
  });

  test("suara tak tersedia: pesan 'Narasi teks aktif.' tampil dan subtitel memakai kalimat narasi yang sama", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "speechSynthesis", { configurable: true, get: () => undefined });
    });
    await openPlayer(page, 8);
    await expect(page.getByTestId("tour-spotlight-box")).toBeVisible();

    await expect(page.getByTestId("tour-voice-note")).toHaveText("Narasi teks aktif.", { timeout: 15_000 });
    await expect(page.getByTestId("tour-voice-text-only")).toHaveText("Narasi teks aktif.");

    // Subtitel = salah satu kalimat kotak narasi (satu sumber teks dengan suara).
    const kalimat = await page.getByTestId("tour-narrative-box").locator("p").allInnerTexts();
    expect(kalimat.length).toBeGreaterThanOrEqual(2);
    await expect
      .poll(async () => kalimat.includes((await page.getByTestId("tour-subtitle-text").innerText()).trim()))
      .toBe(true);
  });

  test("volume narator dapat diatur dan kontrol Suara, Volume, Subtitel tersedia", async ({ page }) => {
    await openPlayer(page, 2);
    const volume = page.getByTestId("tour-voice-volume");
    await expect(volume).toBeVisible();
    await volume.fill("30");
    await expect(volume).toHaveValue("30");
    await expect(page.getByTestId("tour-voice-toggle")).toBeVisible();
    // WCAG 2.5.3 (Label in Name): tombol desktop menampilkan teks "CC", jadi nama aksesibelnya diawali "CC".
    await expect(page.getByTestId("tour-subtitle-toggle")).toHaveAttribute("aria-label", "CC Subtitel");
  });

  test("modul tak siap dalam batas waktu: bab diputar sebagai poster, 1 fallback jujur dan tercatat", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as { __MDIS_TOUR_READY_MS__: number }).__MDIS_TOUR_READY_MS__ = 1500;
    });
    // Dokumen iframe /dampak tak pernah dimuat → `stage:ready` tak datang.
    await page.route(/\/dampak\?.*tourStage=1/, (route) => route.abort());
    await page.goto("/tur/8?e2e=1&play=1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText("BAB 8 / 20", {
      timeout: 30_000,
    });

    const poster = page.getByTestId("tour-stage-degraded");
    await expect(poster).toBeVisible({ timeout: 30_000 });
    await expect(poster).toHaveAttribute("data-degraded-forced", "false");
    await expect(page.getByTestId("tour-fallbacks-count")).toHaveText("1");
    const log = await page.evaluate(() => window.__MDIS_TOUR_METRICS__!.fallbackLog.map((e) => ({ ...e })));
    expect(log).toEqual([{ bab: 8, detail: expect.stringContaining("modul tak siap") }]);
    // Bab tetap selesai (poster), sehingga pacing bab tak macet.
    await expect
      .poll(async () => page.evaluate(() => window.__MDIS_TOUR_METRICS__!.doneLog.map((e) => e.bab)), {
        timeout: 15_000,
      })
      .toContain(8);
  });

  test("autoplay berpacing skrip pada rate=16: Bab 8 selesai tanpa fallback lalu berlanjut ke Bab 9", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.goto("/tur/8?e2e=1&rate=16", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText("BAB 8 / 20", {
      timeout: 30_000,
    });
    await expect
      .poll(async () => page.evaluate(() => window.__MDIS_TOUR_METRICS__!.doneLog.map((e) => e.bab)), {
        timeout: 60_000,
      })
      .toContain(8);
    await expect(page.getByTestId("tour-chapter-indicator")).toContainText("BAB 9 / 20", {
      timeout: 60_000,
    });
    const hasil = await page.evaluate(() => ({
      done: window.__MDIS_TOUR_METRICS__!.doneLog.map((e) => ({ ...e })),
      fallbacks: window.__MDIS_TOUR_METRICS__!.fallbacks,
      summary: window.__MDIS_TOUR_METRICS__!.summary(),
    }));
    expect(hasil.done[0]).toEqual({ bab: 8, fallbacks: 0 });
    expect(hasil.fallbacks).toBe(0);
    expect(hasil.summary.done).toBeGreaterThanOrEqual(1);
    expect(hasil.summary.total).toBe(20);
  });
});
