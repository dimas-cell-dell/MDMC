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

function buildDeterministicN13LivePayload() {
  const nowIso = "2026-12-07T12:00:00.000Z";
  return {
    ok: true,
    mode: "live",
    connectionStatus: "online",
    fetchedAt: nowIso,
    sources: {
      bmkg: { status: "live", count: 1 },
      bmkgNowcast: { status: "live", count: 0 },
      usgs: { status: "live", count: 0 },
      kemanusiaan: { status: "live", count: 0 },
      berita: { status: "live", count: 3 },
      relawan: { status: "db", count: 0 },
      osint: { status: "db", count: 0 },
    },
    regionCounts: { diy: 5, nasional: 0 },
    tierCounts: { tier1: 1, tier2: 1, tier3: 3 },
    lifecycleCounts: {
      aktif: 2,
      perluVerifikasi: 1,
      pemantauan: 1,
      selesai: 1,
      ditolak: 4,
    },
    incidents: [
      {
        id: "e2e_n13_bmkg_aktif",
        mode: "live",
        regionScope: "DIY",
        title: "Gempa M5.1 — 55 km BaratDaya Bantul",
        hazard: "gempa",
        severity: "siaga",
        officialStatus: "BMKG TEWS: Gempa M5.1 — Tidak berpotensi tsunami",
        sourceType: "BMKG",
        authorityCode: "BMKG",
        sourceName: "BMKG TEWS (Resmi)",
        verificationStatus: "TERVERIFIKASI",
        trustTier: "TIER_1_OTORITAS",
        trustBadgeLabel: "Terverifikasi Otoritas",
        geoPrecision: "kabupaten",
        provinceName: "Daerah Istimewa Yogyakarta",
        occurredAt: "2026-12-07T10:30:00.000Z",
        coordinates: [110.31, -8.42],
        polygonGeoJson: makePolygon(110.31, -8.42),
        kabupatenCodes: ["3402"],
        kabupatenNames: ["Bantul"],
        kalurahanNames: ["Parangtritis"],
        kalurahanCount: 2,
        areaKm2: 12,
        corridorKm: 0,
        affected: 1200,
        affectedLow: 960,
        affectedHigh: 1440,
        displaced: 120,
        vulnerable: { lansia: 35, balita: 20, ibuHamil: 6, disabilitas: 8 },
        summary: "Guncangan dirasakan III Bantul, II Sleman.",
        lifecycleStatus: "AKTIF_TERKONFIRMASI",
        crossCheckMeta: {
          checkedAt: nowIso,
          checkedSources: ["BMKG TEWS", "USGS", "ADINet/ReliefWeb", "Posko/Relawan MDMC"],
          result: "WITHIN_FRESHNESS",
          summary: "Aktif — masih dalam jendela segar 48 jam (1.5 jam lalu).",
          freshnessWindowHours: 48,
          ageHours: 1.5,
          confirmedBy: [],
          resolvedBy: [],
        },
      },
      {
        id: "e2e_n13_banjir_aktif",
        mode: "live",
        regionScope: "DIY",
        title: "Banjir melanda 5 kalurahan di Bantul, 420 warga mengungsi",
        hazard: "banjir",
        severity: "siaga",
        officialStatus: null,
        sourceType: "BERITA",
        authorityCode: "MEDIA",
        sourceName: "ANTARA Yogyakarta + CNN Indonesia (2 sumber)",
        sourceUrl: "https://jogja.antaranews.com/berita/banjir-bantul",
        verificationStatus: "TERVERIFIKASI",
        trustTier: "TIER_2_TERKONFIRMASI",
        trustBadgeLabel: "Terkonfirmasi Multi-Sumber",
        geoPrecision: "kalurahan",
        provinceName: "Daerah Istimewa Yogyakarta",
        occurredAt: "2026-12-07T08:00:00.000Z",
        coordinates: [110.365, -7.945],
        polygonGeoJson: makePolygon(110.365, -7.945),
        kabupatenCodes: ["3402"],
        kabupatenNames: ["Bantul"],
        kalurahanNames: ["Imogiri", "Sriharjo"],
        kalurahanCount: 5,
        areaKm2: 4.2,
        corridorKm: 6,
        affected: 1450,
        affectedLow: 1160,
        affectedHigh: 1740,
        displaced: 420,
        vulnerable: { lansia: 40, balita: 26, ibuHamil: 8, disabilitas: 9 },
        summary: "Luapan Kali Opak merendam permukiman setinggi pinggang dan posko darurat didirikan.",
        lifecycleStatus: "AKTIF_TERKONFIRMASI",
        crossCheckMeta: {
          checkedAt: nowIso,
          checkedSources: ["BMKG Nowcast CAP", "Media Trusted (ANTARA/CNN/BPBD)", "Posko/Relawan MDMC"],
          result: "WITHIN_FRESHNESS",
          summary: "Aktif — masih dalam jendela segar 72 jam (4 jam lalu).",
          freshnessWindowHours: 72,
          ageHours: 4,
          confirmedBy: [],
          resolvedBy: [],
        },
      },
      {
        id: "e2e_n13_samigaluh_tier3",
        mode: "live",
        regionScope: "DIY",
        title: "Tebing Setinggi 10 Meter Longsor Menimpa 3 Rumah Warga di Samigaluh Kulon Progo, 12 Jiwa Mengungsi",
        hazard: "longsor",
        severity: "siaga",
        officialStatus: null,
        sourceType: "BERITA",
        authorityCode: "MEDIA",
        sourceName: "ANTARA News Yogyakarta",
        sourceUrl: "https://jogja.antaranews.com/berita/longsor-samigaluh",
        verificationStatus: "PERLU_VERIFIKASI",
        trustTier: "TIER_3_PERLU_VERIFIKASI",
        trustBadgeLabel: "Sinyal Awal · Perlu Verifikasi Relawan",
        impactVerified: false,
        geoPrecision: "kalurahan",
        provinceName: "Daerah Istimewa Yogyakarta",
        occurredAt: "2026-12-07T09:30:00.000Z",
        coordinates: [110.172, -7.694],
        polygonGeoJson: makePolygon(110.172, -7.694),
        kabupatenCodes: ["3401"],
        kabupatenNames: ["Kulon Progo"],
        kalurahanNames: ["Samigaluh"],
        kalurahanCount: 1,
        areaKm2: 0,
        corridorKm: 0,
        affected: 0,
        affectedLow: 0,
        affectedHigh: 0,
        displaced: 0,
        vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
        summary: "Tebing setinggi 10 meter longsor menimpa 3 rumah warga di Samigaluh Kulon Progo.",
        estimationLabel: "Belum diverifikasi (menunggu kaji cepat relawan / konfirmasi otoritas)",
        lifecycleStatus: "PERLU_VERIFIKASI",
        crossCheckMeta: {
          checkedAt: nowIso,
          checkedSources: ["BMKG Nowcast CAP", "Media Trusted (ANTARA/CNN/BPBD)", "Posko/Relawan MDMC"],
          result: "WITHIN_FRESHNESS",
          summary: "Sinyal awal Tier 3 (2.5 jam lalu) — belum diverifikasi; menunggu kaji cepat relawan atau konfirmasi koordinator/otoritas.",
          freshnessWindowHours: 72,
          ageHours: 2.5,
          confirmedBy: [],
          resolvedBy: [],
        },
      },
      {
        id: "e2e_n13_code_pemantauan",
        mode: "live",
        regionScope: "DIY",
        title: "Banjir merendam bantaran Kali Code Yogyakarta 4 hari lalu",
        hazard: "banjir",
        severity: "waspada",
        officialStatus: null,
        sourceType: "BERITA",
        authorityCode: "MEDIA",
        sourceName: "DetikJogja",
        sourceUrl: "https://detik.com/jogja/banjir-code-4hari",
        verificationStatus: "PERLU_VERIFIKASI",
        trustTier: "TIER_3_PERLU_VERIFIKASI",
        trustBadgeLabel: "Sinyal Awal · Perlu Verifikasi Relawan",
        geoPrecision: "kalurahan",
        provinceName: "Daerah Istimewa Yogyakarta",
        occurredAt: "2026-12-03T12:00:00.000Z",
        coordinates: [110.369, -7.785],
        polygonGeoJson: makePolygon(110.369, -7.785),
        kabupatenCodes: ["3471"],
        kabupatenNames: ["Kota Yogyakarta"],
        kalurahanNames: ["Cokrodiningratan"],
        kalurahanCount: 1,
        areaKm2: 1.8,
        corridorKm: 3.2,
        affected: 520,
        affectedLow: 416,
        affectedHigh: 624,
        displaced: 90,
        vulnerable: { lansia: 14, balita: 9, ibuHamil: 3, disabilitas: 4 },
        summary: "Genangan Kali Code dilaporkan 4 hari lalu; belum ada laporan surut maupun lanjutan.",
        lifecycleStatus: "PEMANTAUAN_LANJUTAN",
        crossCheckMeta: {
          checkedAt: nowIso,
          checkedSources: ["BMKG Nowcast CAP", "Media Trusted (ANTARA/CNN/BPBD)", "Posko/Relawan MDMC"],
          result: "UNCONFIRMED_STALE",
          summary: "Pemantauan lanjutan — melewati jendela segar 72 jam (96 jam lalu) tanpa sinyal lanjutan baru maupun keterangan surut; menunggu konfirmasi relawan/koordinator.",
          freshnessWindowHours: 72,
          ageHours: 96,
          confirmedBy: [],
          resolvedBy: [],
        },
      },
      {
        id: "e2e_n13_imogiri_selesai",
        mode: "live",
        regionScope: "DIY",
        title: "Banjir di Imogiri sudah surut, pengungsi kembali ke rumah masing-masing",
        hazard: "banjir",
        severity: "waspada",
        officialStatus: null,
        sourceType: "BERITA",
        authorityCode: "MEDIA",
        sourceName: "ANTARA Yogyakarta",
        sourceUrl: "https://jogja.antaranews.com/berita/banjir-imogiri-surut",
        verificationStatus: "PERLU_VERIFIKASI",
        trustTier: "TIER_3_PERLU_VERIFIKASI",
        trustBadgeLabel: "Sinyal Awal · Perlu Verifikasi Relawan",
        geoPrecision: "kalurahan",
        provinceName: "Daerah Istimewa Yogyakarta",
        occurredAt: "2026-12-07T09:00:00.000Z",
        coordinates: [110.382, -7.921],
        polygonGeoJson: makePolygon(110.382, -7.921),
        kabupatenCodes: ["3402"],
        kabupatenNames: ["Bantul"],
        kalurahanNames: ["Imogiri"],
        kalurahanCount: 1,
        areaKm2: 1.1,
        corridorKm: 2,
        affected: 300,
        affectedLow: 240,
        affectedHigh: 360,
        displaced: 0,
        vulnerable: { lansia: 8, balita: 5, ibuHamil: 2, disabilitas: 2 },
        summary: "Akses jalan kembali normal dan status tanggap darurat dicabut.",
        lifecycleStatus: "SELESAI_ARSIP",
        crossCheckMeta: {
          checkedAt: nowIso,
          checkedSources: ["BMKG Nowcast CAP", "Media Trusted (ANTARA/CNN/BPBD)", "Posko/Relawan MDMC"],
          result: "RESOLVED",
          summary: "Selesai / Arsip — terkonfirmasi selesai oleh ANTARA Yogyakarta (sudah surut, pengungsi kembali ke rumah).",
          freshnessWindowHours: 72,
          ageHours: 3,
          confirmedBy: [],
          resolvedBy: ["ANTARA Yogyakarta"],
        },
      },
    ],
    rejectedAudit: [
      {
        id: "rej_bpk_kulonprogo",
        title: "Atasi Kekeringan dan Karhutla, BPBD Kulon Progo Gunakan Rp100 Juta",
        sourceName: "BPK Perwakilan DIY",
        sourceUrl:
          "https://yogyakarta.bpk.go.id/atasi-kekeringan-dan-karhutla-bpbd-kulon-progo-gunakan-rp100-juta/",
        publishedAt: "2026-11-11T04:00:00.000Z",
        regionScope: "DIY",
        hazard: "kekeringan",
        kabupatenNames: ["Kulon Progo"],
        provinceName: "Daerah Istimewa Yogyakarta",
        summary:
          "Dari Media · 11 November 2026 — BPBD Kabupaten Kulon Progo menyiapkan alokasi anggaran untuk antisipasi kekeringan dan karhutla.",
        lifecycleStatus: "DITOLAK_NON_KEJADIAN",
        filterAudit: {
          accepted: false,
          score: -12,
          reason: "Ditolak: domain terblokir (bpk.go.id) + hard reject (dari media).",
          hasResolutionSignal: false,
          matchedBlockedDomains: ["bpk.go.id"],
          matchedHardRejects: ["dari media"],
          matchedSoftPenalties: ["anggaran", "gunakan rp", "rp", "juta"],
          matchedEventVerbs: [],
          matchedImpactCues: [],
          matchedHazardCues: [],
          matchedResolutionCues: [],
        },
      },
      {
        id: "rej_apel_siaga_sleman",
        title: "BPBD Sleman gelar apel siaga dan simulasi bencana Merapi",
        sourceName: "Media Lokal",
        sourceUrl: "https://media-lokal.example.id/apel-siaga-merapi",
        publishedAt: "2026-12-07T02:00:00.000Z",
        regionScope: "DIY",
        hazard: "erupsi",
        kabupatenNames: ["Sleman"],
        provinceName: "Daerah Istimewa Yogyakarta",
        summary:
          "Ratusan peserta mengikuti gladi lapang dan pelatihan relawan menghadapi erupsi.",
        lifecycleStatus: "DITOLAK_NON_KEJADIAN",
        filterAudit: {
          accepted: false,
          rejectCode: "DITOLAK_NON_KEJADIAN",
          score: 0,
          reason:
            "Ditolak: hard reject (simulasi bencana, gladi lapang, apel siaga, pelatihan relawan).",
          hasResolutionSignal: false,
          matchedBlockedDomains: [],
          matchedHardRejects: [
            "simulasi bencana",
            "gladi lapang",
            "apel siaga",
            "pelatihan relawan",
          ],
          matchedSoftPenalties: [],
          matchedEventVerbs: [],
          matchedImpactCues: [],
          matchedHazardCues: [],
          matchedResolutionCues: [],
        },
      },
      {
        id: "rej_tanam_pohon_kulonprogo",
        title: "Cegah Longsor, DLH Kulon Progo Tanam 6.260 Pohon di Dua Kalurahan sejak Awal November",
        sourceName: "Radar Jogja",
        sourceUrl: "https://radarjogja.jawapos.com/kulon-progo/cegah-longsor-tanam-6260-pohon",
        publishedAt: "2026-12-07T01:00:00.000Z",
        regionScope: "DIY",
        hazard: "longsor",
        kabupatenNames: ["Kulon Progo"],
        provinceName: "Daerah Istimewa Yogyakarta",
        summary: "DLH Kulon Progo melakukan penanaman pohon untuk mencegah tanah longsor.",
        lifecycleStatus: "DITOLAK_NON_KEJADIAN",
        filterAudit: {
          accepted: false,
          rejectCode: "DITOLAK_MITIGASI_PENCEGAHAN",
          score: 0,
          reason:
            "Ditolak (DITOLAK_MITIGASI_PENCEGAHAN): aktivitas pencegahan/mitigasi/imbauan (prefix judul pencegahan (cegah), penanaman pohon/bibit).",
          hasResolutionSignal: false,
          matchedBlockedDomains: [],
          matchedHardRejects: ["prefix judul pencegahan (cegah)", "penanaman pohon/bibit"],
          matchedSoftPenalties: [],
          matchedEventVerbs: [],
          matchedImpactCues: [],
          matchedHazardCues: [],
          matchedResolutionCues: [],
        },
      },
      {
        id: "rej_banjir_nepal",
        title: "3.915 orang dinyatakan tewas akibat banjir bandang Nepal",
        sourceName: "ANTARA News Yogyakarta",
        sourceUrl: "https://jogja.antaranews.com/berita/banjir-bandang-nepal",
        publishedAt: "2026-12-07T00:30:00.000Z",
        regionScope: "NASIONAL",
        hazard: "banjir_bandang",
        kabupatenNames: [],
        provinceName: undefined,
        summary: "Banjir bandang melanda wilayah Nepal.",
        lifecycleStatus: "DITOLAK_NON_KEJADIAN",
        filterAudit: {
          accepted: false,
          rejectCode: "DITOLAK_LUAR_NEGERI",
          score: 3,
          reason: "Ditolak (DITOLAK_LUAR_NEGERI): berita mancanegara (nepal) di luar wilayah Indonesia.",
          hasResolutionSignal: false,
          matchedBlockedDomains: [],
          matchedHardRejects: ["luar negeri (nepal)"],
          matchedSoftPenalties: [],
          matchedEventVerbs: [],
          matchedImpactCues: ["tewas"],
          matchedHazardCues: [],
          matchedResolutionCues: [],
        },
      },
    ],
  };
}

test.describe("Fase N13 (N13-4) — Filter Berita Anti-False Positive, Siklus Hidup Cross-Check, & Audit Log Saringan", () => {
  test.afterEach(async ({ request }) => {
    const osintListRes = await request.get("/api/v1/live/osint");
    if (osintListRes.ok()) {
      const osintBody = (await osintListRes.json()) as {
        items?: Array<{ id: string; title: string }>;
      };
      for (const item of osintBody.items ?? []) {
        if (/^(?:Uji N12|Uji N13|Test\b)/i.test(item.title)) {
          // N21-2: hapus data Live butuh sesi nyata (bukan header peran demo).
          await request.delete(`/api/v1/live/osint?id=${encodeURIComponent(item.id)}`, {
            headers: await liveHeaders("operator_diy"),
          });
        }
      }
    }
  });
  test("1. Mode Live hanya memetakan pin AKTIF_TERKONFIRMASI default, menolak kliping BPK Rp100 Juta ke Log Saringan, serta mendukung toggle Pemantauan Lanjutan & tab Riwayat/Selesai", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    const mockPayload = buildDeterministicN13LivePayload();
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

    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("banner-live-mode")).toBeVisible();

    const mapRoot = page.getByTestId("radar-command-map");
    await expect(mapRoot).toHaveAttribute("data-map-ready", "true", {
      timeout: 20_000,
    });

    // Pastikan layer pin Pemantauan Lanjutan terdaftar di MapLibre
    const layers = (await mapRoot.getAttribute("data-registered-layers")) ?? "";
    expect(layers).toContain("incident-monitoring-ring");

    // 1) Default HANYA pin AKTIF_TERKONFIRMASI yang tampil di peta & daftar aktif
    await expect(mapRoot).toHaveAttribute(
      "data-visible-lifecycle-statuses",
      "AKTIF_TERKONFIRMASI"
    );
    await expect(mapRoot).toHaveAttribute("data-visible-incident-count", "2");

    const activeList = page.getByTestId("active-incidents-list");
    await expect(page.getByTestId("incident-card-e2e_n13_banjir_aktif")).toBeVisible();
    await expect(page.getByTestId("incident-card-e2e_n13_bmkg_aktif")).toBeVisible();
    await expect(page.getByTestId("incident-card-e2e_n13_samigaluh_tier3")).toHaveCount(0);
    await expect(page.getByTestId("incident-card-e2e_n13_code_pemantauan")).toHaveCount(0);
    await expect(page.getByTestId("incident-card-e2e_n13_imogiri_selesai")).toHaveCount(0);

    // Berita kliping anggaran BPK Kulon Progo Rp100 Juta, tanam pohon, & Nepal TIDAK BOLEH muncul di daftar aktif
    await expect(activeList).not.toContainText(/Rp100 Juta|BPK Perwakilan|6\.260 Pohon|Nepal/i);

    // 2) Klik tombol "Log Saringan (4 ditolak)" -> modal audit transparan terbuka lengkap dengan alasan & kode tolak
    const auditBtn = page.getByTestId("btn-open-filter-audit-modal");
    await expect(auditBtn).toContainText("Log Saringan (4 ditolak)");
    await auditBtn.click();

    const auditModal = page.getByTestId("news-filter-audit-modal");
    await expect(auditModal).toBeVisible();
    await expect(page.getByTestId("audit-count-ditolak")).toHaveText("4");

    const bpkCard = page.getByTestId("filter-audit-item-rej_bpk_kulonprogo");
    await expect(bpkCard).toBeVisible();
    await expect(bpkCard).toContainText(
      "Atasi Kekeringan dan Karhutla, BPBD Kulon Progo Gunakan Rp100 Juta"
    );
    await expect(bpkCard).toContainText("DITOLAK_NON_KEJADIAN");
    await expect(bpkCard).toContainText("Skor: -12");
    await expect(bpkCard).toContainText("Domain Terblokir: bpk.go.id");
    await expect(bpkCard).toContainText("Hard Reject: dari media");
    await expect(bpkCard).toContainText("Soft Penalty (-3): rp");

    const apelCard = page.getByTestId("filter-audit-item-rej_apel_siaga_sleman");
    await expect(apelCard).toBeVisible();
    await expect(apelCard).toContainText("Hard Reject: apel siaga");

    const tanamCard = page.getByTestId("filter-audit-item-rej_tanam_pohon_kulonprogo");
    await expect(tanamCard).toBeVisible();
    await expect(tanamCard).toContainText("DITOLAK_MITIGASI_PENCEGAHAN");

    const nepalCard = page.getByTestId("filter-audit-item-rej_banjir_nepal");
    await expect(nepalCard).toBeVisible();
    await expect(nepalCard).toContainText("DITOLAK_LUAR_NEGERI");

    // Tutup modal Log Saringan
    await page.getByTestId("btn-done-filter-audit-modal").click();
    await expect(auditModal).toHaveCount(0);

    // 2b) Cek tab Antrean Verifikasi (1): berita tunggal Tier 3 Samigaluh tampil terpisah tanpa angka korban palsu!
    await page.getByTestId("incidents-tab-queue").click();
    const tier3Card = page.getByTestId("incident-card-e2e_n13_samigaluh_tier3");
    await expect(tier3Card).toBeVisible();
    await expect(tier3Card).toContainText("Belum diverifikasi");
    await tier3Card.click();

    await expect(page.getByTestId("command-drawer")).toBeVisible();
    await expect(page.getByTestId("drawer-lifecycle-badge")).toContainText("Perlu Verifikasi");
    await expect(page.getByTestId("drawer-internal-unverified-badge")).toContainText("Perlu Verifikasi");
    await expect(page.getByTestId("drawer-unverified-impact-notice")).toContainText(
      "Belum diverifikasi"
    );
    await expect(page.getByTestId("btn-verify-tier3-coordinator")).toBeVisible();
    await expect(page.getByTestId("btn-reject-tier3-non-disaster")).toBeVisible();
    await expect(page.getByTestId("drawer-sticky-qrd-dispatch-btn")).toHaveCount(0);
    await page.getByTestId("command-drawer-close").click();

    // Kembali ke tab Aktif & uji toggle opsional "Tampilkan Sinyal Belum Diverifikasi"
    await page.getByTestId("incidents-tab-active").click();
    const tier3Toggle = page.getByTestId("toggle-live-unverified-tier3");
    await expect(tier3Toggle).toHaveAttribute("aria-pressed", "false");
    await tier3Toggle.click();
    await expect(tier3Toggle).toHaveAttribute("aria-pressed", "true");
    await expect(mapRoot).toHaveAttribute("data-visible-incident-count", "3");
    await tier3Toggle.click();
    await expect(mapRoot).toHaveAttribute("data-visible-incident-count", "2");

    // 3) Toggle "Pemantauan Lanjutan (1)" -> menampilkan pin abu-biru redup & kartu pemantauan
    const monitoringToggle = page.getByTestId("toggle-live-monitoring");
    await expect(monitoringToggle).toHaveAttribute("aria-pressed", "false");
    await expect(monitoringToggle).toContainText("Pemantauan Lanjutan (1)");
    await monitoringToggle.click();

    await expect(monitoringToggle).toHaveAttribute("aria-pressed", "true");
    await expect(mapRoot).toHaveAttribute(
      "data-visible-lifecycle-statuses",
      "AKTIF_TERKONFIRMASI,PEMANTAUAN_LANJUTAN"
    );
    await expect(mapRoot).toHaveAttribute("data-visible-incident-count", "3");

    const monitoringCard = page.getByTestId("incident-card-e2e_n13_code_pemantauan");
    await expect(monitoringCard).toBeVisible();
    await expect(monitoringCard).toHaveAttribute(
      "data-lifecycle-status",
      "PEMANTAUAN_LANJUTAN"
    );

    // Klik kartu Pemantauan Lanjutan -> Command Drawer Tab 1 menampilkan status & ringkasan cross-check
    await monitoringCard.click();
    await expect(page.getByTestId("command-drawer")).toBeVisible();
    await expect(page.getByTestId("drawer-lifecycle-card")).toBeVisible();
    await expect(page.getByTestId("drawer-lifecycle-badge")).toContainText(
      "Pemantauan Lanjutan"
    );
    await expect(page.getByTestId("drawer-crosscheck-summary")).toContainText(
      "melewati jendela segar 72 jam"
    );

    // Matikan lagi toggle Pemantauan Lanjutan -> peta kembali hanya AKTIF_TERKONFIRMASI
    await monitoringToggle.click();
    await expect(mapRoot).toHaveAttribute(
      "data-visible-lifecycle-statuses",
      "AKTIF_TERKONFIRMASI"
    );

    // 4) Buka tab "Riwayat / Selesai (1)" -> tampil insiden Imogiri yang sudah surut
    await page.getByTestId("btn-live-archived-tab").click();
    const archivedCard = page.getByTestId("incident-card-e2e_n13_imogiri_selesai");
    await expect(archivedCard).toBeVisible();
    await expect(archivedCard).toHaveAttribute("data-lifecycle-status", "SELESAI_ARSIP");

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("2. Alur nyata backend + UI Mode Live: GET /api/v1/live/incidents?includeAudit=1 & aksi koordinator PATCH status di Command Drawer menjaga Status Resmi dan fingerprint", async ({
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

    // 1. Cek kontrak nyata API GET /api/v1/live/incidents?includeAudit=1
    const apiRes = await request.get("/api/v1/live/incidents?includeAudit=1");
    expect(apiRes.status()).toBe(200);
    const apiBody = (await apiRes.json()) as {
      ok: boolean;
      lifecycleCounts: {
        aktif: number;
        pemantauan: number;
        selesai: number;
        ditolak: number;
      };
      incidents: Array<{
        id: string;
        title: string;
        lifecycleStatus?: string;
        crossCheckMeta?: { summary: string; checkedSources: string[] };
      }>;
      rejectedAudit?: unknown[];
    };
    expect(apiBody.ok).toBe(true);
    expect(Array.isArray(apiBody.rejectedAudit)).toBe(true);
    for (const inc of apiBody.incidents) {
      expect(inc.lifecycleStatus).not.toBe("DITOLAK_NON_KEJADIAN");
      expect(inc.crossCheckMeta?.summary).toBeTruthy();
      expect(inc.title).not.toMatch(/Gunakan Rp100 Juta/i);
    }

    // Catat fingerprint simulasi sebelum aksi koordinator di Mode Live
    await request.post("/api/v1/world/reset", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { seed: 2026 },
    });
    await request.post("/api/v1/world/advance", {
      headers: { "x-mdis-role": "operator_diy" },
      data: { to: "22:00" },
    });
    const fpBefore = (
      (await (await request.get("/api/v1/world/fingerprint", { maxRetries: 3 })).json()) as {
        fingerprint: string;
      }
    ).fingerprint;

    // 2. Buka Beranda Mode Live nyata, uji buka Log Saringan, lalu catat 1 sinyal OSINT & jalankan aksi koordinator.
    // N21-2: aksi tulis Live butuh sesi nyata — masuk sebagai operator DIY (cookie sesi pada konteks peramban).
    await signInPageAs(page, "operator_diy");
    await page.goto("/?mode=live", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("radar-command-map")).toHaveAttribute(
      "data-map-ready",
      "true",
      { timeout: 20_000 }
    );

    // Pastikan tombol Log Saringan bisa dibuka & ditutup mulus di mode nyata (daring maupun luring)
    await page.getByTestId("btn-open-filter-audit-modal").click();
    await expect(page.getByTestId("news-filter-audit-modal")).toBeVisible();
    await page.getByTestId("btn-close-filter-audit-modal").click();
    await expect(page.getByTestId("news-filter-audit-modal")).toHaveCount(0);

    // Catat 1 sinyal warga untuk menguji PATCH /api/v1/live/incidents/[id]/status secara nyata
    await page.getByTestId("btn-open-osint-modal").click();
    const osintModal = page.getByTestId("osint-quick-modal");
    await expect(osintModal).toBeVisible();
    await osintModal
      .locator('input[placeholder*="Debit Kali Code"]')
      .fill("Uji N13 Genangan Kali Code untuk Aksi Siklus Hidup");
    await osintModal
      .locator("textarea")
      .fill("Air Kali Code meluap ke talud permukiman dan warga mulai siaga.");
    await page.getByTestId("osint-submit-btn").click();

    await expect(page.getByTestId("command-drawer")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId("drawer-lifecycle-card")).toBeVisible();
    await expect(page.getByTestId("drawer-lifecycle-badge")).toContainText(
      "Perlu Verifikasi"
    );

    // Klik "Tandai Selesai / Surut" -> PATCH HTTP 200 & Status Resmi tetap kosong
    await page.getByTestId("btn-lifecycle-mark-resolved").click();
    await expect(page.getByTestId("drawer-lifecycle-feedback")).toContainText(
      "HTTP 200",
      { timeout: 10_000 }
    );
    await expect(page.getByTestId("drawer-lifecycle-badge")).toContainText(
      "Selesai / Arsip"
    );
    await expect(page.getByTestId("drawer-official-status")).toContainText(
      "Belum ada penetapan resmi"
    );

    // Klik "Konfirmasi Masih Aktif" -> PATCH HTTP 200, kembali ke Aktif Terkonfirmasi
    await page.getByTestId("btn-lifecycle-confirm-active").click();
    await expect(page.getByTestId("drawer-lifecycle-feedback")).toContainText(
      "Aktif Terkonfirmasi",
      { timeout: 10_000 }
    );
    await expect(page.getByTestId("drawer-lifecycle-badge")).toContainText(
      "Aktif Terkonfirmasi"
    );
    await expect(page.getByTestId("drawer-official-status")).toContainText(
      "Belum ada penetapan resmi"
    );

    // Pastikan fingerprint simulasi TIDAK berubah sedikit pun (isolasi penuh Live vs Simulasi)
    const fpAfter = (
      (await (await request.get("/api/v1/world/fingerprint", { maxRetries: 3 })).json()) as {
        fingerprint: string;
      }
    ).fingerprint;
    expect(fpAfter).toBe(fpBefore);

    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
  });
});
