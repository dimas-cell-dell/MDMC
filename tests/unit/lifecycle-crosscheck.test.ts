import { describe, expect, it } from "vitest";
import {
  FRESHNESS_HOURS_MEDIUM,
  FRESHNESS_HOURS_RAPID,
  FRESHNESS_HOURS_SLOW,
  applyLifecycleToIncidents,
  crossCheckIncidentStatus,
  evaluateIncidentLifecycle,
  getFreshnessWindowHours,
  haversineDistanceKm,
  type TrustedSignalsSnapshot,
} from "@/lib/live/lifecycleEngine";
import { evaluateNewsRelevance } from "@/lib/live/newsFilterEngine";
import type { IncidentRecord } from "@/lib/types/incident";

const NOW_ISO = "2026-12-07T12:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);

function hoursAgoIso(hours: number): string {
  return new Date(NOW_MS - hours * 3_600_000).toISOString();
}

function makeIncident(overrides: Partial<IncidentRecord> = {}): IncidentRecord {
  return {
    id: overrides.id ?? "live_news_test",
    mode: "live",
    regionScope: "DIY",
    title: "Banjir melanda 5 kalurahan di Bantul, warga mengungsi",
    hazard: "banjir",
    severity: "siaga",
    officialStatus: null,
    sourceType: "BERITA",
    authorityCode: "MEDIA",
    sourceName: "ANTARA Yogyakarta",
    sourceUrl: "https://jogja.antaranews.com/berita/banjir-bantul",
    verificationStatus: "PERLU_VERIFIKASI",
    occurredAt: hoursAgoIso(6),
    coordinates: [110.365, -7.945],
    polygonGeoJson: {
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [110.35, -7.96],
            [110.38, -7.96],
            [110.38, -7.93],
            [110.35, -7.93],
            [110.35, -7.96],
          ],
        ],
      },
    },
    kabupatenCodes: ["3402"],
    kabupatenNames: ["Bantul"],
    kalurahanNames: ["Imogiri"],
    kalurahanCount: 1,
    areaKm2: 2.5,
    corridorKm: 4.0,
    affected: 850,
    affectedLow: 680,
    affectedHigh: 1020,
    displaced: 180,
    vulnerable: { lansia: 22, balita: 14, ibuHamil: 4, disabilitas: 5 },
    provinceName: "Daerah Istimewa Yogyakarta",
    summary: "Luapan Kali Opak merendam permukiman warga di Imogiri, Bantul.",
    ...overrides,
  };
}

describe("N13-2 Mesin Siklus Hidup & Cross-Check Sumber Trusted", () => {
  it("menetapkan jendela segar awal sesuai karakter onset: rapid 48 jam, medium 72 jam, slow 14 hari (336 jam)", () => {
    expect(FRESHNESS_HOURS_RAPID).toBe(48);
    expect(FRESHNESS_HOURS_MEDIUM).toBe(72);
    expect(FRESHNESS_HOURS_SLOW).toBe(336);

    // Rapid-onset (48 jam)
    expect(getFreshnessWindowHours(makeIncident({ hazard: "cuaca_ekstrem" }))).toBe(
      48
    );
    expect(
      getFreshnessWindowHours(makeIncident({ hazard: "gelombang_ekstrem" }))
    ).toBe(48);
    expect(
      getFreshnessWindowHours(
        makeIncident({
          hazard: "gempa",
          title: "Gempa M4.8 mengguncang perairan selatan Bantul",
          severity: "waspada",
          mmi: 4,
          summary: "Getaran dirasakan ringan, tidak ada kerusakan.",
        })
      )
    ).toBe(48);

    // Medium-onset (72 jam)
    for (const h of [
      "banjir",
      "banjir_bandang",
      "longsor",
      "lahar_dingin",
      "tsunami",
      "likuifaksi",
    ] as const) {
      expect(getFreshnessWindowHours(makeIncident({ hazard: h }))).toBe(72);
    }
    expect(
      getFreshnessWindowHours(
        makeIncident({
          hazard: "gempa",
          title: "Gempa M5.9 mengguncang Bantul, puluhan rumah rusak berat",
          severity: "awas",
          mmi: 7,
        })
      )
    ).toBe(72);

    // Slow-onset (14 hari = 336 jam)
    for (const h of ["kekeringan", "karhutla", "erupsi"] as const) {
      expect(getFreshnessWindowHours(makeIncident({ hazard: h }))).toBe(336);
    }
  });

  it("berita banjir berumur 4 hari (>72 jam) tidak langsung dihapus; jika cross-check menemukan BMKG Nowcast aktif atau Posko MDMC aktif di kabupaten sama -> tetap AKTIF_TERKONFIRMASI", () => {
    const fourDayOldFlood = makeIncident({
      id: "news_banjir_4d",
      hazard: "banjir",
      occurredAt: hoursAgoIso(96), // 4 hari (> 72 jam)
      kabupatenNames: ["Bantul"],
      provinceName: "Daerah Istimewa Yogyakarta",
    });

    // Skenario A: Cross-check menemukan BMKG Nowcast aktif di Bantul
    const bmkgNowcastBantul = makeIncident({
      id: "live_bmkg_nowcast_bantul",
      title: "Peringatan Dini Cuaca DIY — Hujan Lebat di Bantul",
      hazard: "cuaca_ekstrem",
      sourceType: "BMKG",
      authorityCode: "BMKG",
      sourceName: "BMKG Nowcast CAP (Resmi)",
      officialStatus: "BMKG Nowcast CAP: Hujan Lebat Bantul",
      occurredAt: hoursAgoIso(3),
      kabupatenNames: ["Bantul"],
      provinceName: "Daerah Istimewa Yogyakarta",
    });

    const withNowcast = evaluateIncidentLifecycle(
      fourDayOldFlood,
      { bmkgNowcasts: [bmkgNowcastBantul] },
      { nowMs: NOW_MS }
    );

    expect(withNowcast.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(withNowcast.crossCheckMeta.result).toBe("CONFIRMED_ACTIVE");
    expect(withNowcast.crossCheckMeta.summary).toContain("cross-check");
    expect(withNowcast.crossCheckMeta.confirmedBy).toEqual(
      expect.arrayContaining([expect.stringMatching(/BMKG Nowcast/i)])
    );

    // Skenario B: Cross-check menemukan Poskor/Posyan MDMC aktif di Bantul
    const withPosko = evaluateIncidentLifecycle(
      fourDayOldFlood,
      {
        activePoskos: [
          {
            id: "posko_bantul_01",
            name: "Poskor MDMC PDM Bantul",
            postType: "poskor",
            kabupaten: "Bantul",
            hazard: "banjir",
            status: "aktif",
            openedAt: hoursAgoIso(48),
          },
        ],
      },
      { nowMs: NOW_MS }
    );

    expect(withPosko.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(withPosko.crossCheckMeta.result).toBe("CONFIRMED_ACTIVE");
    expect(withPosko.crossCheckMeta.summary).toMatch(/Poskor MDMC PDM Bantul/i);
  });

  it("berita banjir berumur 4 hari tanpa sinyal baru dan tanpa Resolution Cues -> PEMANTAUAN_LANJUTAN; melewati 2x jendela segar tanpa sinyal -> SELESAI_ARSIP", () => {
    const fourDayOldFlood = makeIncident({
      id: "news_banjir_stale_4d",
      hazard: "banjir",
      occurredAt: hoursAgoIso(96), // > 72 jam dan <= 144 jam
      kabupatenNames: ["Bantul"],
    });

    const emptySignals: TrustedSignalsSnapshot = {};
    const monitoring = evaluateIncidentLifecycle(fourDayOldFlood, emptySignals, {
      nowMs: NOW_MS,
    });

    expect(monitoring.lifecycleStatus).toBe("PEMANTAUAN_LANJUTAN");
    expect(monitoring.crossCheckMeta.result).toBe("UNCONFIRMED_STALE");
    expect(monitoring.crossCheckMeta.checkedSources.length).toBeGreaterThan(0);

    // Lewat 2 x 72 jam = 144 jam (7 hari = 168 jam) tanpa sinyal aktif -> SELESAI_ARSIP
    const sevenDayOldFlood = makeIncident({
      id: "news_banjir_stale_7d",
      hazard: "banjir",
      occurredAt: hoursAgoIso(168),
      kabupatenNames: ["Bantul"],
    });

    const archived = evaluateIncidentLifecycle(sevenDayOldFlood, emptySignals, {
      nowMs: NOW_MS,
    });
    expect(archived.lifecycleStatus).toBe("SELESAI_ARSIP");
    expect(archived.crossCheckMeta.result).toBe("UNCONFIRMED_STALE");

    // Namun jika Posko MDMC masih aktif di kabupaten yang sama, bahkan > 2x freshnessWindow tetap AKTIF_TERKONFIRMASI
    const sustainedByPosko = evaluateIncidentLifecycle(
      sevenDayOldFlood,
      {
        activePoskos: [
          {
            id: "posko_bantul_aktif",
            name: "Posyan MDMC Imogiri",
            postType: "posyan",
            kabupaten: "Bantul",
            hazard: "banjir",
            status: "aktif",
          },
        ],
      },
      { nowMs: NOW_MS }
    );
    expect(sustainedByPosko.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(sustainedByPosko.crossCheckMeta.result).toBe("CONFIRMED_ACTIVE");
  });

  it("berita kekeringan berumur 5 hari di Gunungkidul (jendela slow-onset 14 hari) tetap AKTIF_TERKONFIRMASI", () => {
    const fiveDayDrought = makeIncident({
      id: "news_kekeringan_gk_5d",
      title: "Sumur mengering, 12 kalurahan di Gunungkidul krisis air bersih",
      hazard: "kekeringan",
      occurredAt: hoursAgoIso(5 * 24), // 120 jam <= 336 jam
      kabupatenCodes: ["3403"],
      kabupatenNames: ["Gunungkidul"],
      summary: "BPBD Gunungkidul melakukan droping air bersih di 12 kalurahan.",
    });

    const outcome = evaluateIncidentLifecycle(
      fiveDayDrought,
      {},
      { nowMs: NOW_MS }
    );

    expect(outcome.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(outcome.crossCheckMeta.result).toBe("WITHIN_FRESHNESS");
    expect(outcome.crossCheckMeta.freshnessWindowHours).toBe(336);
  });

  it("kejadian yang menerima Resolution Cues dari sumber trusted ('tanggap darurat dicabut' / 'banjir surut') berpindah ke SELESAI_ARSIP", () => {
    const activeFlood = makeIncident({
      id: "news_banjir_imogiri_resolved",
      title: "Banjir merendam Imogiri Bantul, 200 warga mengungsi",
      hazard: "banjir",
      occurredAt: hoursAgoIso(30), // masih di dalam 72 jam
      kabupatenNames: ["Bantul"],
    });

    const withTrustedResolution = evaluateIncidentLifecycle(
      activeFlood,
      {
        trustedMediaUpdates: [
          {
            sourceName: "ANTARA Yogyakarta",
            title:
              "Banjir di Imogiri sudah surut, status tanggap darurat dicabut dan pengungsi kembali ke rumah",
            hazard: "banjir",
            kabupatenNames: ["Bantul"],
            provinceName: "Daerah Istimewa Yogyakarta",
            publishedAt: hoursAgoIso(2),
          },
        ],
      },
      { nowMs: NOW_MS }
    );

    expect(withTrustedResolution.lifecycleStatus).toBe("SELESAI_ARSIP");
    expect(withTrustedResolution.crossCheckMeta.result).toBe("RESOLVED");
    expect(withTrustedResolution.crossCheckMeta.resolvedBy).toEqual(
      expect.arrayContaining([expect.stringMatching(/ANTARA Yogyakarta/i)])
    );

    // Artikel penutupan yang datang langsung juga berakhir di SELESAI_ARSIP
    const directResolutionArticle = makeIncident({
      id: "news_banjir_langsung_surut",
      title: "Banjir di Imogiri sudah surut, pengungsi kembali ke rumah masing-masing",
      hazard: "banjir",
      occurredAt: hoursAgoIso(4),
      kabupatenNames: ["Bantul"],
    });
    const directOutcome = evaluateIncidentLifecycle(
      directResolutionArticle,
      {},
      { nowMs: NOW_MS }
    );
    expect(directOutcome.lifecycleStatus).toBe("SELESAI_ARSIP");
    expect(directOutcome.crossCheckMeta.result).toBe("RESOLVED");
  });

  it("mendukung cross-check spesifik untuk gempa (radius 100 km <= 48 jam), erupsi/lahar (MAGMA/BPPTKG), karhutla (hotspot), kekeringan (BPBD), serta menandai DITOLAK_NON_KEJADIAN jika gagal filter", () => {
    // 1. Gempa susulan radius <= 100 km vs > 100 km
    const oldQuake = makeIncident({
      id: "news_gempa_bantul_80h",
      title: "Gempa M5.8 mengguncang Bantul, rumah rusak berat",
      hazard: "gempa",
      severity: "awas",
      occurredAt: hoursAgoIso(80), // > 72 jam
      coordinates: [110.35, -7.95],
      kabupatenNames: ["Bantul"],
    });

    const farQuake = makeIncident({
      id: "bmkg_far_quake",
      title: "Gempa M5.0 — Palu Sulawesi Tengah",
      hazard: "gempa",
      sourceType: "BMKG",
      authorityCode: "BMKG",
      sourceName: "BMKG TEWS (Resmi)",
      occurredAt: hoursAgoIso(10),
      coordinates: [119.87, -0.9], // > 1000 km jauhnya
      kabupatenNames: ["Palu"],
      provinceName: "Sulawesi Tengah",
    });
    expect(haversineDistanceKm([110.35, -7.95], [119.87, -0.9])).toBeGreaterThan(
      100
    );

    const checkFar = crossCheckIncidentStatus(
      oldQuake,
      { bmkgQuakes: [farQuake] },
      { nowMs: NOW_MS }
    );
    expect(checkFar.hasActiveConfirmation).toBe(false);

    const nearAftershock = makeIncident({
      id: "usgs_near_aftershock",
      title: "Gempa M4.6 — 35 km SW of Bantul, Indonesia",
      hazard: "gempa",
      sourceType: "USGS",
      authorityCode: "USGS",
      sourceName: "USGS Earthquake Hazards (Resmi)",
      occurredAt: hoursAgoIso(12), // <= 48 jam
      coordinates: [110.22, -8.18], // ~30 km dari Bantul
      kabupatenNames: ["Bantul"],
    });
    expect(haversineDistanceKm([110.35, -7.95], [110.22, -8.18])).toBeLessThan(
      100
    );

    const quakeWithAftershock = evaluateIncidentLifecycle(
      oldQuake,
      { usgsQuakes: [nearAftershock] },
      { nowMs: NOW_MS }
    );
    expect(quakeWithAftershock.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(quakeWithAftershock.crossCheckMeta.result).toBe("CONFIRMED_ACTIVE");

    // 2. Erupsi / Lahar Dingin dengan sinyal MAGMA/BPPTKG Level III
    const oldLahar = makeIncident({
      id: "news_lahar_merapi_90h",
      title: "Banjir lahar dingin meluncur di Kali Gendol Sleman",
      hazard: "lahar_dingin",
      occurredAt: hoursAgoIso(90), // > 72 jam
      kabupatenNames: ["Sleman"],
    });
    const laharConfirmed = evaluateIncidentLifecycle(
      oldLahar,
      {
        magmaSignals: [
          {
            volcanoName: "Gunung Merapi",
            kabupatenNames: ["Sleman"],
            provinceName: "Daerah Istimewa Yogyakarta",
            level: 3,
            reportType: "VAR",
            summary: "BPPTKG: Status Siaga Level III, 4 guguran lava teramati.",
            issuedAt: hoursAgoIso(10),
            sourceName: "BPPTKG / MAGMA Indonesia",
          },
        ],
      },
      { nowMs: NOW_MS }
    );
    expect(laharConfirmed.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(laharConfirmed.crossCheckMeta.result).toBe("CONFIRMED_ACTIVE");

    // 3. Karhutla (> 14 hari) dengan sinyal hotspot SiPongi+/NASA FIRMS <= 72 jam
    const oldKarhutla = makeIncident({
      id: "news_karhutla_riau_16d",
      title: "Karhutla melahap lahan gambut di Riau, kabut asap pekat",
      regionScope: "NASIONAL",
      hazard: "karhutla",
      occurredAt: hoursAgoIso(16 * 24), // 384 jam > 336 jam
      kabupatenNames: ["Pelalawan"],
      provinceName: "Riau",
      coordinates: [101.85, 0.2],
    });
    const karhutlaConfirmed = evaluateIncidentLifecycle(
      oldKarhutla,
      {
        hotspotSignals: [
          {
            sourceName: "SiPongi+ / NASA FIRMS",
            kabupatenNames: ["Pelalawan"],
            provinceName: "Riau",
            coordinates: [101.9, 0.22],
            hotspotCount: 14,
            detectedAt: hoursAgoIso(6),
          },
        ],
      },
      { nowMs: NOW_MS }
    );
    expect(karhutlaConfirmed.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(karhutlaConfirmed.crossCheckMeta.result).toBe("CONFIRMED_ACTIVE");

    // 4. Kekeringan > 14 hari dengan sinyal BPBD (distribusi_air aktif vs dicabut)
    const oldDrought = makeIncident({
      id: "news_kekeringan_16d",
      title: "Sumur mengering, warga Gunungkidul antre air bersih",
      hazard: "kekeringan",
      occurredAt: hoursAgoIso(16 * 24), // > 336 jam
      kabupatenCodes: ["3403"],
      kabupatenNames: ["Gunungkidul"],
    });
    const droughtStillActive = evaluateIncidentLifecycle(
      oldDrought,
      {
        droughtSignals: [
          {
            sourceName: "BPBD Gunungkidul",
            kabupatenNames: ["Gunungkidul"],
            provinceName: "Daerah Istimewa Yogyakarta",
            statusType: "distribusi_air",
            summary: "Droping tangki air bersih masih berjalan di 8 kapanewon.",
            issuedAt: hoursAgoIso(24),
          },
        ],
      },
      { nowMs: NOW_MS }
    );
    expect(droughtStillActive.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(droughtStillActive.crossCheckMeta.result).toBe("CONFIRMED_ACTIVE");

    const droughtRevoked = evaluateIncidentLifecycle(
      oldDrought,
      {
        droughtSignals: [
          {
            sourceName: "BPBD Gunungkidul",
            kabupatenNames: ["Gunungkidul"],
            provinceName: "Daerah Istimewa Yogyakarta",
            statusType: "dicabut",
            summary: "Status tanggap darurat dicabut setelah hujan merata.",
            issuedAt: hoursAgoIso(6),
          },
        ],
      },
      { nowMs: NOW_MS }
    );
    expect(droughtRevoked.lifecycleStatus).toBe("SELESAI_ARSIP");
    expect(droughtRevoked.crossCheckMeta.result).toBe("RESOLVED");

    // 5. Artikel gagal filter -> DITOLAK_NON_KEJADIAN
    const bpkItem = makeIncident({
      id: "news_bpk_rejected",
      title: "Atasi Kekeringan dan Karhutla, BPBD Kulon Progo Gunakan Rp100 Juta",
      sourceUrl: "https://yogyakarta.bpk.go.id/berita/kulon-progo-rp100-juta",
      sourceName: "BPK Perwakilan DIY",
      hazard: "kekeringan",
    });
    const filterResult = evaluateNewsRelevance({
      title: bpkItem.title,
      sourceUrl: bpkItem.sourceUrl,
      publisher: bpkItem.sourceName,
    });
    const rejectedOutcome = evaluateIncidentLifecycle(
      bpkItem,
      {},
      { nowMs: NOW_MS, filterResult }
    );
    expect(rejectedOutcome.lifecycleStatus).toBe("DITOLAK_NON_KEJADIAN");

    // 6. Media terblokir pada trustedMediaUpdates diabaikan, dan override koordinator bekerja tanpa mengisi officialStatus
    const floodStale = makeIncident({
      id: "news_banjir_override_test",
      hazard: "banjir",
      occurredAt: hoursAgoIso(96),
      kabupatenNames: ["Bantul"],
    });
    const ignoredBlocked = crossCheckIncidentStatus(
      floodStale,
      {
        trustedMediaUpdates: [
          {
            sourceName: "BPK Perwakilan DIY",
            sourceUrl: "https://yogyakarta.bpk.go.id/berita/banjir-bantul",
            title: "Banjir melanda Bantul, warga mengungsi",
            hazard: "banjir",
            kabupatenNames: ["Bantul"],
            publishedAt: hoursAgoIso(4),
          },
        ],
      },
      { nowMs: NOW_MS }
    );
    expect(ignoredBlocked.hasActiveConfirmation).toBe(false);

    const batchWithOverride = applyLifecycleToIncidents([floodStale], {}, {
      nowMs: NOW_MS,
      overridesById: new Map([
        [
          "news_banjir_override_test",
          {
            status: "SELESAI_ARSIP",
            updatedBy: "Koordinator MDMC Bantul",
            updatedAt: NOW_ISO,
          },
        ],
      ]),
    });
    expect(batchWithOverride[0].lifecycleStatus).toBe("SELESAI_ARSIP");
    expect(batchWithOverride[0].crossCheckMeta?.result).toBe("RESOLVED");
    expect(batchWithOverride[0].officialStatus).toBeNull();
  });
});
