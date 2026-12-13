import { expect, test } from "@playwright/test";
import { liveHeaders, signInPageAs } from "./helpers/liveAuth";

function makePolygon(lng: number, lat: number) {
  return {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "Polygon" as const,
      coordinates: [
        [
          [lng - 0.03, lat - 0.03],
          [lng + 0.03, lat - 0.03],
          [lng + 0.03, lat + 0.03],
          [lng - 0.03, lat + 0.03],
          [lng - 0.03, lat - 0.03],
        ],
      ],
    },
  };
}

function buildDeterministicN17LivePayload() {
  const nowIso = "2026-12-08T01:00:00+08:00";
  return {
    ok: true,
    mode: "live",
    connectionStatus: "online",
    fetchedAt: nowIso,
    nextRefreshAt: "2026-12-08T01:01:00+08:00",
    refreshIntervalSec: 60,
    newIncidentIds: [],
    sourcesStatus: {},
    refreshMeta: {
      lastFetchedAt: nowIso,
      nextRefreshAt: "2026-12-08T01:01:00+08:00",
      refreshIntervalSec: 60,
      sourcesStatus: {},
      newIncidentIds: [],
    },
    sources: {
      bmkg: { status: "live", count: 0 },
      bmkgNowcast: { status: "live", count: 2 },
      usgs: { status: "live", count: 0 },
      kemanusiaan: { status: "live", count: 0 },
      berita: { status: "live", count: 1 },
      relawan: { status: "db", count: 0 },
      osint: { status: "db", count: 0 },
    },
    regionCounts: { diy: 0, nasional: 2 },
    tierCounts: { tier1: 1, tier2: 1, tier3: 0 },
    lifecycleCounts: {
      aktif: 2,
      perluVerifikasi: 0,
      pemantauan: 0,
      selesai: 0,
      ditolak: 0,
    },
    incidents: [
      {
        id: "e2e_n17_nowcast_kaltim",
        mode: "live",
        regionScope: "NASIONAL",
        title: "Hujan Lebat disertai Petir di Kalimantan Timur",
        hazard: "cuaca_ekstrem",
        severity: "siaga",
        officialStatus:
          "BMKG Nowcast CAP: Hujan Lebat disertai Petir di Kalimantan Timur",
        sourceType: "BMKG",
        authorityCode: "BMKG",
        sourceName: "BMKG Nowcast CAP (Resmi)",
        sourceUrl: "https://nowcasting.bmkg.go.id/id/KALTIM_20261208_E2E",
        verificationStatus: "TERVERIFIKASI",
        confirmationState: "UNCONFIRMED_EARLY_WARNING",
        capMeta: {
          isNowcast: true,
          webUrl: "https://nowcasting.bmkg.go.id/id/KALTIM_20261208_E2E",
          rawCapUrl:
            "https://www.bmkg.go.id/alerts/nowcast/id/KALTIM_20261208_E2E.xml",
          sentIso: "2026-12-08T00:43:00+08:00",
          sentWib: "07/12/2026 23:43 WIB",
          effectiveIso: "2026-12-08T00:43:00+08:00",
          effectiveWib: "07/12/2026 23:43 WIB",
          expiresIso: "2026-12-08T03:43:00+08:00",
          expiresWib: "08/12/2026 02:43 WIB",
          urgency: "Immediate",
          capSeverity: "Moderate",
          certainty: "Observed",
          areaDesc: "Kota Samarinda, Kabupaten Kutai Kartanegara, Balikpapan",
        },
        trustTier: "TIER_1_OTORITAS",
        trustBadgeLabel: "Terverifikasi Otoritas",
        corroboratingSources: [
          {
            sourceName: "BMKG Nowcast CAP (Resmi)",
            sourceType: "BMKG",
            sourceUrl: "https://nowcasting.bmkg.go.id/id/KALTIM_20261208_E2E",
            title: "Hujan Lebat disertai Petir di Kalimantan Timur",
            publishedAt: "2026-12-08T00:43:00+08:00",
            authority: "BMKG",
          },
        ],
        geoPrecision: "provinsi",
        provinceName: "Kalimantan Timur",
        occurredAt: "2026-12-08T00:43:00+08:00",
        coordinates: [117.1537, -0.5022],
        polygonGeoJson: makePolygon(117.1537, -0.5022),
        kabupatenCodes: ["6472"],
        kabupatenNames: ["Kalimantan Timur"],
        kalurahanNames: ["Samarinda", "Kutai Kartanegara"],
        kalurahanCount: 2,
        areaKm2: 18.5,
        corridorKm: 0,
        affected: 3200,
        affectedLow: 2720,
        affectedHigh: 3680,
        displaced: 480,
        vulnerable: { lansia: 110, balita: 75, ibuHamil: 24, disabilitas: 19 },
        summary:
          "Berpotensi terjadi hujan dengan intensitas sedang-lebat yang dapat disertai kilat/petir dan angin kencang di Samarinda dan Kutai Kartanegara.",
        estimationLabel:
          "Status Resmi Peringatan Dini Cuaca BMKG (CAP); angka estimasi dampak awal bersifat indikatif.",
        lifecycleStatus: "AKTIF_TERKONFIRMASI",
        crossCheckMeta: {
          checkedAt: nowIso,
          checkedSources: ["BMKG Nowcast CAP", "Posko/Relawan MDMC"],
          result: "WITHIN_FRESHNESS",
          summary: "Peringatan dini aktif — menunggu konfirmasi lapangan relawan.",
          freshnessWindowHours: 48,
          ageHours: 0.3,
          confirmedBy: [],
          resolvedBy: [],
        },
      },
      {
        id: "e2e_n17_fused_lampahan_aceh",
        mode: "live",
        regionScope: "NASIONAL",
        title:
          "Lampahan Aceh Kembali Diterjang Banjir Bandang, Kayu dan Lumpur Tutup Jalur Nasional",
        hazard: "banjir_bandang",
        severity: "awas",
        officialStatus:
          "BMKG Nowcast CAP: Hujan Lebat disertai Petir di Aceh",
        sourceType: "BMKG",
        authorityCode: "BMKG",
        sourceName: "BMKG Nowcast CAP + Kompas.com (Fusi Eskalasi)",
        sourceUrl:
          "https://regional.kompas.com/read/2026/12/06/lampahan-aceh-banjir-bandang",
        verificationStatus: "TERVERIFIKASI",
        confirmationState: "CONFIRMED_BY_NEWS",
        capMeta: {
          isNowcast: true,
          webUrl: "https://nowcasting.bmkg.go.id/id/ACEH_20261206_E2E",
          rawCapUrl:
            "https://www.bmkg.go.id/alerts/nowcast/id/ACEH_20261206_E2E.xml",
          sentIso: "2026-12-06T17:15:00+07:00",
          sentWib: "06/12/2026 17:15 WIB",
          effectiveIso: "2026-12-06T17:15:00+07:00",
          effectiveWib: "06/12/2026 17:15 WIB",
          expiresIso: "2026-12-06T20:15:00+07:00",
          expiresWib: "06/12/2026 20:15 WIB",
          urgency: "Immediate",
          capSeverity: "Severe",
          certainty: "Observed",
          areaDesc: "Kabupaten Bener Meriah, Aceh Tengah",
        },
        localMention: "Lampahan",
        trustTier: "TIER_2_TERKONFIRMASI",
        trustBadgeLabel: "Fusi BMKG × Media Kredibel · Terkonfirmasi Berita",
        corroboratingSources: [
          {
            sourceName: "BMKG Nowcast CAP (Resmi)",
            sourceType: "BMKG",
            sourceUrl: "https://nowcasting.bmkg.go.id/id/ACEH_20261206_E2E",
            title: "Hujan Lebat disertai Petir di Aceh",
            publishedAt: "2026-12-06T17:15:00+07:00",
            authority: "BMKG",
          },
          {
            sourceName: "Kompas.com",
            sourceType: "BERITA",
            sourceUrl:
              "https://regional.kompas.com/read/2026/12/06/lampahan-aceh-banjir-bandang",
            title:
              "Lampahan Aceh Kembali Diterjang Banjir Bandang, Kayu dan Lumpur Tutup Jalur Nasional",
            publishedAt: "2026-12-06T19:00:00+07:00",
            authority: "MEDIA",
          },
        ],
        geoPrecision: "kabupaten",
        provinceName: "Aceh",
        occurredAt: "2026-12-06T19:00:00+07:00",
        coordinates: [96.8615, 4.7495],
        polygonGeoJson: makePolygon(96.8615, 4.7495),
        kabupatenCodes: ["1117"],
        kabupatenNames: ["Bener Meriah"],
        kalurahanNames: ["Lampahan", "Timang Gajah"],
        kalurahanCount: 2,
        areaKm2: 14.2,
        corridorKm: 4.5,
        affected: 2450,
        affectedLow: 2080,
        affectedHigh: 2820,
        displaced: 610,
        vulnerable: { lansia: 85, balita: 62, ibuHamil: 19, disabilitas: 14 },
        summary:
          "BENER MERIAH, KOMPAS.com — Banjir bandang membawa material kayu dan lumpur menerjang Lampahan dan menutup jalur nasional lintas Bireuen–Takengon.",
        estimationLabel:
          "FUSI ESKALASI BMKG CAP × MEDIA KREDIBEL — ESTIMASI AWAL MENUNGGU KAJI CEPAT RELAWAN",
        lifecycleStatus: "AKTIF_TERKONFIRMASI",
        crossCheckMeta: {
          checkedAt: nowIso,
          checkedSources: ["BMKG Nowcast CAP", "Kompas.com", "Posko/Relawan MDMC"],
          result: "CONFIRMED_ACTIVE",
          summary: "Fusi BMKG Nowcast Aceh × berita dampak nyata Kompas.com (2 sumber).",
          freshnessWindowHours: 72,
          ageHours: 6,
          confirmedBy: ["BMKG Nowcast CAP (Resmi)", "Kompas.com"],
          resolvedBy: [],
        },
      },
    ],
    rejectedAudit: [],
  };
}

test.describe("Fase N17 (N17-4) — Penugasan Konfirmasi Relawan (Ground Check), Fusi BMKG × Berita, WIB CAP, & Routing QRD Nasional", () => {
  const createdAssignmentIds: string[] = [];
  const createdFieldReportIds: string[] = [];

  // N21-2: seluruh penulisan/penghapusan data Live memakai sesi nyata (bukan header peran demo).
  test.afterEach(async ({ request }) => {
    const headers = await liveHeaders("operator_diy");
    while (createdAssignmentIds.length > 0) {
      const id = createdAssignmentIds.pop();
      if (!id) continue;
      await request.delete(
        `/api/v1/verification-assignments/${encodeURIComponent(id)}`,
        { headers }
      );
    }
    while (createdFieldReportIds.length > 0) {
      const id = createdFieldReportIds.pop();
      if (!id) continue;
      await request.delete(`/api/v1/field?id=${encodeURIComponent(id)}`, { headers });
    }
  });

  test("1. BMKG Nowcast Kaltim: 4 kartu paparan indikatif + WIB akurat + Ground Check UNASSIGNED -> ASSIGNED -> CONFIRMED_DISASTER membuka QRD & Fusi Aceh", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // Pastikan tidak ada tiket tersisa untuk insiden uji sebelum mulai
    const existingCheck = await request.get(
      "/api/v1/verification-assignments?incidentId=e2e_n17_nowcast_kaltim"
    );
    if (existingCheck.ok()) {
      const existingBody = (await existingCheck.json()) as {
        assignments?: Array<{ id: string }>;
      };
      for (const a of existingBody.assignments ?? []) {
        await request.delete(
          `/api/v1/verification-assignments/${encodeURIComponent(a.id)}`,
          { headers: await liveHeaders("operator_diy") }
        );
      }
    }

    const mockPayload = buildDeterministicN17LivePayload();
    await page.route("**/api/v1/live/incidents*", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(mockPayload),
        });
        return;
      }
      await route.continue();
    });

    // Tangkap ID tiket yang dibuat dari respons nyata POST /api/v1/verification-assignments untuk pembersihan
    page.on("response", async (res) => {
      if (
        res.url().includes("/api/v1/verification-assignments") &&
        res.request().method() === "POST" &&
        res.status() === 201
      ) {
        try {
          const json = (await res.json()) as { assignment?: { id?: string } };
          if (json.assignment?.id) {
            createdAssignmentIds.push(json.assignment.id);
          }
        } catch {
          // Abaikan
        }
      }
    });

    // N21-2: penugasan relawan = tulis data Live ⇒ masuk sebagai operator DIY (sesi nyata pada konteks peramban).
    await signInPageAs(page, "operator_diy");
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-live-mode")).toBeVisible();
    await expect(page.getByTestId("radar-command-map")).toHaveAttribute(
      "data-map-ready",
      "true",
      { timeout: 20_000 }
    );

    // Pindah ke cakupan Seluruh Indonesia dan klik kejadian BMKG Nowcast Kalimantan Timur
    await page.getByTestId("btn-zoom-nasional").click();
    const kaltimCard = page.getByTestId("incident-card-e2e_n17_nowcast_kaltim");
    await expect(kaltimCard).toBeVisible({ timeout: 10_000 });
    await kaltimCard.click();

    const drawer = page.getByTestId("command-drawer");
    await expect(drawer).toBeVisible();

    // 1) Verifikasi Header, Waktu WIB akurat (07/12/2026 23:43 WIB), 4 Kartu Indikatif, CAP Meta, & Footer Ground Check + PWM Nasional
    await expect(page.getByTestId("drawer-header-lifecycle-badge")).toContainText(
      "Peringatan Dini · Perlu Konfirmasi"
    );
    await expect(drawer).toContainText("07/12/2026 23:43 WIB");
    await expect(drawer).not.toContainText("16:43 WIB");

    await expect(page.getByTestId("drawer-indicative-exposure-header")).toContainText(
      "Potensi Paparan Indikatif (Menunggu Konfirmasi Lapangan)"
    );
    await expect(page.getByTestId("drawer-metric-affected")).toContainText("3.200");
    await expect(page.getByTestId("drawer-metric-displaced")).toContainText("480");
    await expect(page.getByTestId("drawer-metric-area")).toContainText("18,5");
    await expect(page.getByTestId("drawer-metric-kalurahan")).toContainText("2");

    // Verifikasi detail BMKG CAP (WIB, Urgency/Severity/Certainty, <web> & XML audit)
    const capMeta = page.getByTestId("drawer-bmkg-cap-meta");
    await expect(capMeta).toBeVisible();
    await expect(page.getByTestId("drawer-cap-validity-wib")).toContainText(
      "07/12/2026 23:43 WIB – 08/12/2026 02:43 WIB"
    );
    await expect(page.getByTestId("drawer-cap-urgency")).toHaveText("Immediate");
    await expect(page.getByTestId("drawer-cap-severity")).toHaveText("Moderate");
    await expect(page.getByTestId("drawer-cap-certainty")).toHaveText("Observed");
    await expect(page.getByTestId("btn-open-bmkg-official-web")).toHaveAttribute(
      "href",
      "https://nowcasting.bmkg.go.id/id/KALTIM_20261208_E2E"
    );
    await expect(page.getByTestId("link-open-bmkg-raw-cap")).toHaveAttribute(
      "href",
      "https://www.bmkg.go.id/alerts/nowcast/id/KALTIM_20261208_E2E.xml"
    );

    // Verifikasi Footer Routing Nasional PWM Kalimantan Timur (BUKAN ETA ribuan menit DIY!)
    const footerStatus = page.getByTestId("drawer-footer-qrd-status");
    await expect(footerStatus).toContainText(
      "Koordinasi Nasional: MDMC Wilayah (PWM Kalimantan Timur)",
      { timeout: 10_000 }
    );
    await expect(footerStatus).not.toContainText(/2091|Sleman|Bantul/i);

    // Verifikasi Tombol Utama Footer adalah Ground Check
    const primaryFooterBtn = page.getByTestId("drawer-sticky-qrd-dispatch-btn");
    await expect(primaryFooterBtn).toHaveAttribute(
      "data-footer-action",
      "ground-check"
    );
    await expect(primaryFooterBtn).toContainText(
      "Tugaskan Relawan Konfirmasi Lapangan (Ground Check)"
    );

    // 2) Klik tombol penugasan -> isi & kirim tiket penugasan relawan
    await primaryFooterBtn.click();
    const assignForm = page.getByTestId("ground-check-assign-form");
    await expect(assignForm).toBeVisible();
    await expect(page.getByTestId("gc-input-unit")).toHaveValue(
      "TRC MDMC PWM Kalimantan Timur"
    );

    await page
      .getByTestId("gc-input-assignee")
      .fill("Koordinator TRC Samarinda (Fiktif)");
    await page.getByTestId("gc-deadline-30").click();
    await page
      .getByTestId("gc-input-notes")
      .fill("Cek genangan Sungai Karang Mumus & jalur Samarinda–Tenggarong.");
    await page.getByTestId("btn-submit-ground-check-assignment").click();

    // Pastikan status kartu berubah menjadi "Relawan Ditugaskan" & tombol "Salin Instruksi WhatsApp" tampil
    await expect(page.getByTestId("ground-check-status-badge")).toContainText(
      "Relawan Ditugaskan",
      { timeout: 10_000 }
    );
    await expect(page.getByTestId("ground-check-assigned-box")).toContainText(
      "TRC MDMC PWM Kalimantan Timur"
    );
    await expect(page.getByTestId("gc-deadline-countdown")).toBeVisible();

    const copyWaBtn = page.getByTestId("btn-copy-wa-instruction");
    await expect(copyWaBtn).toBeVisible();
    await expect(copyWaBtn).toContainText("Salin Instruksi WhatsApp");
    await copyWaBtn.click();
    await expect(page.getByTestId("gc-wa-copied-badge")).toContainText(
      "Tersalin ✓"
    );
    await expect(page.getByTestId("link-open-field-assignment")).toHaveAttribute(
      "href",
      /\/field\?assignmentId=va_gc_/
    );

    // 3) Masukkan hasil konfirmasi "Terkonfirmasi Bencana" -> status naik ke "Bencana Terkonfirmasi" & tombol footer berganti ke QRD!
    await page.getByTestId("btn-open-confirm-result-form").click();
    await expect(page.getByTestId("ground-check-result-form")).toBeVisible();
    await page.getByTestId("btn-choice-confirmed-disaster").click();
    await page.getByTestId("gc-result-hazard").selectOption("banjir_bandang");
    await page.getByTestId("gc-result-affected").fill("1450");
    await page.getByTestId("gc-result-displaced").fill("320");
    await page
      .getByTestId("gc-result-summary")
      .fill(
        "Banjir bandang terkonfirmasi di Samarinda Utara; 1.450 jiwa terdampak dan 320 warga mengungsi."
      );
    await page.getByTestId("btn-submit-ground-check-result").click();

    await expect(page.getByTestId("ground-check-status-badge")).toContainText(
      "Bencana Terkonfirmasi",
      { timeout: 10_000 }
    );
    await expect(page.getByTestId("drawer-header-lifecycle-badge")).toContainText(
      "Bencana Terkonfirmasi"
    );
    await expect(
      page.getByTestId("ground-check-confirmed-disaster-box")
    ).toContainText("Banjir Bandang");
    await expect(page.getByTestId("drawer-metric-affected")).toContainText("1.450");
    await expect(page.getByTestId("drawer-metric-displaced")).toContainText("320");
    // Status Resmi pemerintah wajib tetap BMKG Nowcast CAP (tidak tercampur)
    await expect(page.getByTestId("drawer-official-status")).toContainText(
      "BMKG Nowcast CAP"
    );

    // Tombol footer otomatis berubah menjadi QRD & Surat Tugas!
    await expect(primaryFooterBtn).toHaveAttribute(
      "data-footer-action",
      "qrd-dispatch"
    );
    await expect(primaryFooterBtn).toContainText(
      "Kerahkan Relawan (QRD) & Terbitkan Surat Tugas"
    );

    // 4) Cek juga insiden Fusi Eskalasi BMKG × Kompas (Lampahan Aceh) -> langsung CONFIRMED_BY_NEWS & QRD PWM Aceh terbuka!
    await page.getByTestId("incident-card-e2e_n17_fused_lampahan_aceh").click();
    await expect(page.getByTestId("drawer-incident-title")).toContainText(
      "Lampahan Aceh"
    );
    await expect(page.getByTestId("ground-check-status-badge")).toContainText(
      "Bencana Terkonfirmasi"
    );
    await expect(page.getByTestId("drawer-corroborating-list")).toContainText(
      "Kompas.com"
    );
    await expect(page.getByTestId("drawer-corroborating-list")).toContainText(
      "BMKG Nowcast CAP"
    );
    await expect(page.getByTestId("drawer-footer-qrd-status")).toContainText(
      "Koordinasi Nasional: MDMC Wilayah (PWM Aceh)",
      { timeout: 10_000 }
    );
    await expect(primaryFooterBtn).toHaveAttribute(
      "data-footer-action",
      "qrd-dispatch"
    );
    await expect(primaryFooterBtn).toContainText(
      "Kerahkan Relawan (QRD) & Terbitkan Surat Tugas"
    );

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. Integrasi /field?assignmentId=... otomatis mengisi lokasi/bahaya & memperbarui tiket ke CONFIRMED_SAFE tanpa mengubah fingerprint simulasi", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // Catat fingerprint simulasi sebelum alur Live /field?assignmentId
    await request.post("/api/v1/world/reset", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { seed: 2026 },
    });
    await request.post("/api/v1/world/advance", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { to: "22:00" },
    });
    const fpBefore = (
      (await (await request.get("/api/v1/world/fingerprint")).json()) as {
        fingerprint: string;
      }
    ).fingerprint;

    // Buat tiket penugasan nyata via API
    const createRes = await request.post("/api/v1/verification-assignments", {
      headers: await liveHeaders("operator_diy"),
      data: {
        incidentId: "e2e_n17_field_link_sleman",
        incidentTitle: "Hujan Lebat disertai Petir di Sleman DIY (Uji E2E N17)",
        regionName: "Sleman, DIY",
        hazardType: "cuaca_ekstrem",
        assigneeName: "Relawan Fiktif TRC Sleman",
        deadlineMinutes: 45,
      },
    });
    expect(createRes.status()).toBe(201);
    const createdBody = (await createRes.json()) as {
      assignment: { id: string; assignedUnit: string };
    };
    const assignmentId = createdBody.assignment.id;
    createdAssignmentIds.push(assignmentId);
    expect(createdBody.assignment.assignedUnit).toBe("TRC MDMC PDM Sleman");

    // Tangkap ID laporan lapangan yang dikirim agar dibersihkan otomatis di afterEach
    page.on("response", async (res) => {
      if (
        res.url().includes("/api/v1/field") &&
        res.request().method() === "POST" &&
        res.status() === 201
      ) {
        try {
          const json = (await res.json()) as { report?: { id?: string } };
          if (json.report?.id) {
            createdFieldReportIds.push(json.report.id);
          }
        } catch {
          // Abaikan
        }
      }
    });

    // Buka /field?assignmentId=<id> -> verifikasi banner & prefill otomatis (N21-2: laporan bertiket = tulis Live ⇒ sesi nyata)
    await signInPageAs(page, "operator_diy");
    await page.goto(`/field?assignmentId=${encodeURIComponent(assignmentId)}`, {
      waitUntil: "domcontentloaded",
    });
    const banner = page.getByTestId("field-assignment-banner");
    await expect(banner).toBeVisible({ timeout: 10_000 });
    await expect(banner).toContainText(assignmentId);
    await expect(banner).toContainText("TRC MDMC PDM Sleman");

    await expect(page.locator("#fld-kab")).toHaveValue("Sleman");
    await expect(page.locator("#fld-haz")).toHaveValue("cuaca_ekstrem");
    await expect(page.locator("#fld-rep")).toHaveValue("Relawan Fiktif TRC Sleman");

    // Pilih CONFIRMED_SAFE dan kirim laporan lapangan
    await page
      .getByTestId("field-assignment-confirmation-select")
      .selectOption("CONFIRMED_SAFE");
    await page
      .locator("#fld-sum")
      .fill(
        "Uji E2E N17: Hujan deras sudah reda, aliran sungai normal, tidak ada korban jiwa maupun kerusakan rumah."
      );
    await page.getByTestId("submit-field-report-btn").click();

    await expect(page.getByTestId("field-feedback-banner")).toContainText(
      assignmentId,
      { timeout: 10_000 }
    );
    await expect(page.getByTestId("field-assignment-status-badge")).toHaveText(
      "CONFIRMED_SAFE"
    );

    // Verifikasi status tiket benar-benar tersimpan CONFIRMED_SAFE di database
    const verifyTicketRes = await request.get(
      `/api/v1/verification-assignments/${encodeURIComponent(assignmentId)}`
    );
    expect(verifyTicketRes.status()).toBe(200);
    const verifyTicketBody = (await verifyTicketRes.json()) as {
      assignment: { status: string; confirmedSource: string };
    };
    expect(verifyTicketBody.assignment.status).toBe("CONFIRMED_SAFE");
    expect(verifyTicketBody.assignment.confirmedSource).toBe("RELAWAN");

    // Pastikan fingerprint simulasi tetap 100% identik
    const fpAfter = (
      (await (await request.get("/api/v1/world/fingerprint")).json()) as {
        fingerprint: string;
      }
    ).fingerprint;
    expect(fpAfter).toBe(fpBefore);

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
