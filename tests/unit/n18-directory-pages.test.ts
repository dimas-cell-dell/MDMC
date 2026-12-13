import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import {
  liveCache,
  liveIncidents,
  liveIncidentTimeline,
  verificationAssignments,
  worldEvents,
} from "@/db/schema";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import { clearConditionalSourceCache } from "@/lib/live/singleFlight";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import {
  appendIncidentTimelineEvent,
  deleteLiveIncidentsByIds,
  upsertLiveIncidentsAndTimeline,
} from "@/lib/live/livePersistence";
import {
  PVMBG_CATALOG_RELEASE_DATE,
  PVMBG_VOLCANO_CATALOG,
} from "@/lib/constants/volcanoes";
import {
  DIRECTORY_38_PROVINCES,
  EMERGENCY_HOTLINES,
  TAS_SIAGA_72H_ITEMS,
  buildIncidentsCsv,
  computeDirectoryKpis,
  filterAndSortDirectoryIncidents,
  filterVolcanoCatalog,
  getEvacuationGuideForHazard,
  paginateItems,
  sortVolcanoCatalogMerapiFirst,
} from "@/lib/live/directoryHelpers";
// N20-4: katalog sumber dipisah dari directoryHelpers ke sourceCatalog (bundel rute lain tidak membawa registri).
import {
  MDIS_LIVE_SOURCE_CATALOG,
  mergeLiveSourceHealthEntries,
  summarizeSourceHealth,
} from "@/lib/live/sourceCatalog";
import { GET as getIncidentDetailRoute } from "@/app/api/v1/live/incidents/[id]/route";
import { GET as getVolcanoesRoute } from "@/app/api/v1/live/volcanoes/route";
import { GET as getSourcesRoute } from "@/app/api/v1/live/sources/route";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { MdisProvider } from "@/components/shell/MdisProvider";
import { IncidentDirectoryPanel } from "@/components/directory/IncidentDirectoryPanel";
import { IncidentDetailPanel } from "@/components/directory/IncidentDetailPanel";
import { VolcanoDirectoryPanel } from "@/components/directory/VolcanoDirectoryPanel";
import { SourcesHealthPanel } from "@/components/directory/SourcesHealthPanel";
import type { HazardType, IncidentRecord } from "@/lib/types/incident";

function makeTestIncident(overrides: Partial<IncidentRecord>): IncidentRecord {
  return {
    id: overrides.id ?? "live_test_inc_1",
    mode: "live",
    regionScope: "NASIONAL",
    title: "Banjir Merendam 250 Rumah di Demak",
    hazard: "banjir",
    severity: "siaga",
    officialStatus: "BNPB Geoportal (Resmi): Banjir — Demak",
    sourceType: "BNPB",
    authorityCode: "BNPB",
    sourceName: "BNPB Geoportal (Resmi)",
    sourceUrl: "https://gis.bnpb.go.id/",
    verificationStatus: "TERVERIFIKASI",
    trustTier: "TIER_1_OTORITAS",
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
    confirmationState: "CONFIRMED_BY_NEWS",
    impactVerified: true,
    occurredAt: "2026-12-07T10:00:00.000Z",
    coordinates: [110.638, -6.894],
    polygonGeoJson: {
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [110.6, -6.92],
            [110.68, -6.92],
            [110.68, -6.86],
            [110.6, -6.86],
            [110.6, -6.92],
          ],
        ],
      },
    },
    kabupatenCodes: ["ID"],
    kabupatenNames: ["Demak"],
    kalurahanNames: ["Karanganyar"],
    kalurahanCount: 3,
    provinceName: "Jawa Tengah",
    geoPrecision: "kabupaten",
    areaKm2: 4.2,
    corridorKm: 0,
    affected: 980,
    affectedLow: 833,
    affectedHigh: 1127,
    displaced: 210,
    submergedHouses: 250,
    damagedHouses: 12,
    waterLevelCm: null,
    vulnerable: { lansia: 60, balita: 50, ibuHamil: 12, disabilitas: 10 },
    summary: "Banjir merendam 250 rumah warga di Kabupaten Demak.",
    ...overrides,
  };
}

describe("N18-3 — Helper Direktori Bencana, Gunung Api, Sumber Data, & Route API Detail", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;
  const createdIds: string[] = [];

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    clearBmkgMemoryCache();
    clearConditionalSourceCache();
    clearLiveAggregatorCache();
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    await opsDb.delete(liveCache);
    await db.delete(worldEvents);
    await opsDb.delete(verificationAssignments);
    await opsDb.delete(liveIncidentTimeline);
    await opsDb.delete(liveIncidents);
  });

  afterAll(async () => {
    try {
      if (createdIds.length > 0) {
        const { db: opsDb } = await getReadyOpsDb();
        await deleteLiveIncidentsByIds(opsDb, createdIds);
      }
    } catch {
      // Abaikan bila :memory: sudah ditutup
    }
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("1. Direktori Bencana: 4 KPI, filter multi-dimensi (38 provinsi, 12 bahaya, tier, lifecycle, groundCheck), sort, paginasi, & ekspor CSV jujur", () => {
    expect(DIRECTORY_38_PROVINCES).toHaveLength(38);

    const sample: IncidentRecord[] = [
      makeTestIncident({
        id: "inc_bnpb_demak",
        title: "Banjir Merendam 250 Rumah, Kecamatan Karanganyar, Demak",
        hazard: "banjir",
        severity: "siaga",
        provinceName: "Jawa Tengah",
        trustTier: "TIER_1_OTORITAS",
        lifecycleStatus: "AKTIF_TERKONFIRMASI",
        confirmationState: undefined,
        affected: 980,
        submergedHouses: 250,
        waterLevelCm: null,
        occurredAt: "2026-12-07T09:00:00.000Z",
      }),
      makeTestIncident({
        id: "inc_nowcast_kaltim",
        title: "BMKG Nowcast Hujan Lebat — Kutai Kartanegara",
        hazard: "cuaca_ekstrem",
        severity: "awas",
        sourceType: "BMKG",
        authorityCode: "BMKG",
        provinceName: "Kalimantan Timur",
        kabupatenNames: ["Kutai Kartanegara"],
        trustTier: "TIER_1_OTORITAS",
        lifecycleStatus: "AKTIF_TERKONFIRMASI",
        confirmationState: "UNCONFIRMED_EARLY_WARNING",
        officialStatus: "BMKG Nowcast CAP (Resmi): Peringatan Dini Cuaca Kalimantan Timur",
        affected: 3200,
        occurredAt: "2026-12-07T11:30:00.000Z",
      }),
      makeTestIncident({
        id: "inc_aceh_fusion",
        title: "Banjir Bandang Terjang Lampahan Bener Meriah Aceh",
        hazard: "banjir_bandang",
        severity: "awas",
        provinceName: "Aceh",
        kabupatenNames: ["Bener Meriah"],
        trustTier: "TIER_2_TERKONFIRMASI",
        lifecycleStatus: "AKTIF_TERKONFIRMASI",
        confirmationState: "CONFIRMED_BY_NEWS",
        officialStatus: null,
        affected: 1650,
        occurredAt: "2026-12-07T12:00:00.000Z",
      }),
      makeTestIncident({
        id: "inc_tier3_sumbar",
        title: "Sinyal Awal Longsor di Agam Sumatera Barat",
        hazard: "longsor",
        severity: "awas", // Tier 3 belum terverifikasi -> TIDAK boleh masuk KPI awasSiagaCount!
        provinceName: "Sumatera Barat",
        kabupatenNames: ["Agam"],
        trustTier: "TIER_3_PERLU_VERIFIKASI",
        lifecycleStatus: "PERLU_VERIFIKASI",
        verificationStatus: "PERLU_VERIFIKASI",
        impactVerified: false,
        officialStatus: null,
        affected: 0,
        displaced: 0,
        occurredAt: "2026-12-07T12:15:00.000Z",
      }),
      makeTestIncident({
        id: "inc_vaac_ended",
        title: "Darwin VAAC (Berakhir): Abu Vulkanik Lewotobi",
        hazard: "erupsi",
        severity: "waspada",
        sourceType: "VAAC",
        provinceName: "Nusa Tenggara Timur",
        trustTier: "TIER_1_OTORITAS",
        lifecycleStatus: "SELESAI_ARSIP",
        affected: 0,
        occurredAt: "2026-12-06T08:00:00.000Z",
      }),
    ];

    const kpis = computeDirectoryKpis(sample);
    expect(kpis.activeCount).toBe(3); // Demak, Kaltim, Aceh
    expect(kpis.awasSiagaCount).toBe(3); // Demak (siaga), Kaltim (awas), Aceh (awas) — Tier 3 dikecualikan!
    expect(kpis.awaitingGroundCheckCount).toBe(2); // Kaltim (UNCONFIRMED_NOWCAST) + Sumbar (PERLU_VERIFIKASI)
    expect(kpis.confirmedCount).toBe(2); // Demak (BNPB T1) + Aceh (CONFIRMED_BY_NEWS / T2)

    // Filter normalisasi ejaan Sumatra Barat vs Sumatera Barat
    const sumbar = filterAndSortDirectoryIncidents(sample, {
      query: "",
      province: "Sumatra Barat",
      hazard: "ALL",
      trustTier: "ALL",
      lifecycle: "ALL",
      groundCheck: "ALL",
      sortBy: "latest",
    });
    expect(sumbar.map((i) => i.id)).toEqual(["inc_tier3_sumbar"]);

    // Filter Ground Check menunggu konfirmasi
    const needsCheck = filterAndSortDirectoryIncidents(sample, {
      query: "",
      province: "ALL",
      hazard: "ALL",
      trustTier: "ALL",
      lifecycle: "ALL",
      groundCheck: "NEEDS_CHECK",
      sortBy: "latest",
    });
    expect(needsCheck.map((i) => i.id)).toContain("inc_nowcast_kaltim");
    expect(needsCheck.map((i) => i.id)).toContain("inc_tier3_sumbar");

    // Sort dampak terbesar
    const byImpact = filterAndSortDirectoryIncidents(sample, {
      query: "",
      province: "ALL",
      hazard: "ALL",
      trustTier: "ALL",
      lifecycle: "ALL",
      groundCheck: "ALL",
      sortBy: "impact",
    });
    expect(byImpact[0].id).toBe("inc_nowcast_kaltim");
    expect(byImpact[1].id).toBe("inc_aceh_fusion");

    // Paginasi
    const page1 = paginateItems(byImpact, 1, 2);
    expect(page1.items).toHaveLength(2);
    expect(page1.totalPages).toBe(3);
    const page3 = paginateItems(byImpact, 99, 2);
    expect(page3.page).toBe(3);
    expect(page3.items).toHaveLength(1);

    // Ekspor CSV memisahkan Status Resmi Pemerintah vs Tingkat Siaga Internal MDMC (usulan) & Anti-Bug #1
    const csv = buildIncidentsCsv([sample[0], sample[2]]);
    expect(csv).toContain("Status Resmi Pemerintah");
    expect(csv).toContain("Tingkat Siaga Internal MDMC (usulan)");
    expect(csv).toContain("Rumah Terendam");
    expect(csv).toContain("Tinggi Air (cm)");
    expect(csv).toContain('"Banjir Merendam 250 Rumah, Kecamatan Karanganyar, Demak"');
    expect(csv).toContain("BNPB Geoportal (Resmi): Banjir — Demak");
    expect(csv).toContain("Kosong (belum ada penetapan resmi)");
    expect(csv).not.toContain(",2500,");
  });

  it("2. Panduan Evakuasi 12 Bahaya, Hotline Darurat 112/115/117/119, Tas Siaga 72 Jam, Gunung Api Merapi-first, & 15+ Katalog Sumber Data", () => {
    expect(EMERGENCY_HOTLINES.map((h) => h.href)).toEqual([
      "tel:112",
      "tel:115",
      "tel:117",
      "tel:119",
    ]);
    expect(TAS_SIAGA_72H_ITEMS.length).toBeGreaterThanOrEqual(7);

    const allHazards: HazardType[] = [
      "banjir",
      "banjir_bandang",
      "lahar_dingin",
      "longsor",
      "gempa",
      "tsunami",
      "likuifaksi",
      "erupsi",
      "cuaca_ekstrem",
      "gelombang_ekstrem",
      "kekeringan",
      "karhutla",
    ];
    for (const h of allHazards) {
      const guide = getEvacuationGuideForHazard(h);
      expect(guide.title.length).toBeGreaterThan(5);
      expect(guide.steps.length).toBeGreaterThanOrEqual(3);
    }
    expect(getEvacuationGuideForHazard("erupsi").steps.join(" ")).toMatch(/N95/i);
    expect(getEvacuationGuideForHazard("karhutla").steps.join(" ")).toMatch(/N95/i);

    // Gunung api Merapi first + filter Level II-IV + anti timestamp sintetis
    const sortedVolcanoes = sortVolcanoCatalogMerapiFirst(PVMBG_VOLCANO_CATALOG);
    expect(sortedVolcanoes[0].name).toBe("Gunung Merapi");
    expect(sortedVolcanoes[0].dataOrigin).toBe("katalog_pvmbg");
    expect(sortedVolcanoes[0].releasedAt).toBe(PVMBG_CATALOG_RELEASE_DATE);

    const elevated = filterVolcanoCatalog(sortedVolcanoes, {
      query: "",
      level: "ELEVATED",
      province: "ALL",
    });
    expect(elevated.length).toBeGreaterThanOrEqual(15);
    expect(elevated.every((v) => v.levelNumber >= 2)).toBe(true);

    // Sumber Data >= 15 feed & ringkasan status
    expect(MDIS_LIVE_SOURCE_CATALOG.length).toBeGreaterThanOrEqual(15);
    const merged = mergeLiveSourceHealthEntries({
      bmkg_autogempa: {
        status: "ok",
        lastSuccessAt: "2026-12-07T08:00:00.000Z",
        nextRetryAt: null,
      },
      bmkg_nowcast: {
        status: "cached_304",
        lastSuccessAt: "2026-12-07T08:00:00.000Z",
        nextRetryAt: null,
      },
      bnpb_geoportal: {
        status: "backoff",
        lastSuccessAt: null,
        nextRetryAt: "2026-12-07T08:02:00.000Z",
      },
    });
    const summary = summarizeSourceHealth(merged);
    expect(summary.total).toBe(MDIS_LIVE_SOURCE_CATALOG.length);
    expect(summary.ok).toBe(1);
    expect(summary.cached304).toBe(1);
    expect(summary.backoff).toBe(1);
    expect(summary.offline).toBe(MDIS_LIVE_SOURCE_CATALOG.length - 3);
  });

  it("3. API GET /api/v1/live/incidents/[id] mengembalikan detail kejadian + linimasa persisten + assignment tanpa menyentuh world_events", async () => {
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const inc = makeTestIncident({
      id: "live_detail_gempa_test",
      title: "Gempa M5,4 BaratDaya Bantul DIY",
      hazard: "gempa",
      severity: "siaga",
      regionScope: "DIY",
      provinceName: "Daerah Istimewa Yogyakarta",
      kabupatenNames: ["Bantul"],
      sourceType: "BMKG",
      authorityCode: "BMKG",
      sourceName: "BMKG TEWS (Resmi)",
      officialStatus: "BMKG TEWS (Resmi): Gempa M5,4 — Tidak berpotensi tsunami",
      shakemapUrl: "https://data.bmkg.go.id/DataMKG/TEWS/20261207141500.mmi.jpg",
      feltReport: "IV Bantul, III Yogyakarta",
    });

    await upsertLiveIncidentsAndTimeline(opsDb, [inc], {
      nowIso: "2026-12-07T07:15:00.000Z",
    });
    await appendIncidentTimelineEvent(opsDb, {
      incidentId: inc.id,
      eventType: "GROUND_CHECK_ASSIGNED",
      sourceName: "Operator Pusdalops DIY → TRC MDMC PDM Bantul",
      summary: "Relawan TRC ditugaskan verifikasi dampak fisik di Bantul.",
      occurredAt: "2026-12-07T07:25:00.000Z",
      dedupeKey: "test-gc",
    });
    createdIds.push(inc.id);

    const res = await getIncidentDetailRoute(
      new NextRequest(`http://127.0.0.1:3000/api/v1/live/incidents/${inc.id}`),
      { params: Promise.resolve({ id: inc.id }) }
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      incident: IncidentRecord;
      timeline: Array<{ eventType: string; summary: string }>;
      assignment: unknown;
    };
    expect(body.ok).toBe(true);
    expect(body.incident.id).toBe(inc.id);
    expect(body.incident.shakemapUrl).toContain("20261207141500.mmi.jpg");
    expect(body.incident.feltReport).toContain("IV Bantul");
    expect(body.timeline.length).toBeGreaterThanOrEqual(2);
    expect(body.timeline.map((t) => t.eventType)).toContain("BMKG_ALERT");
    expect(body.timeline.map((t) => t.eventType)).toContain("GROUND_CHECK_ASSIGNED");

    // Unknown ID -> HTTP 404
    const notFoundRes = await getIncidentDetailRoute(
      new NextRequest("http://127.0.0.1:3000/api/v1/live/incidents/tidak-ada-xyz"),
      { params: Promise.resolve({ id: "tidak-ada-xyz" }) }
    );
    expect(notFoundRes.status).toBe(404);

    // 0 baris di world_events
    const simRows = await db.select().from(worldEvents);
    expect(simRows).toHaveLength(0);
  });

  it("4. API GET /api/v1/live/volcanoes & GET /api/v1/live/sources tahan luring 100% (HTTP 200) tanpa timestamp sintetis", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("ENOTFOUND offline"));
    try {
      const volcRes = await getVolcanoesRoute(
        new NextRequest("http://127.0.0.1:3000/api/v1/live/volcanoes")
      );
      expect(volcRes.status).toBe(200);
      const volcBody = (await volcRes.json()) as {
        ok: boolean;
        pvmbgStatus: string;
        merapi: { name: string; dataOrigin: string; releasedAt: string };
        volcanoes: Array<{ name: string; levelNumber: number }>;
        vaacAdvisories: unknown[];
      };
      expect(volcBody.ok).toBe(true);
      expect(volcBody.pvmbgStatus).toBe("offline");
      expect(volcBody.merapi.name).toBe("Gunung Merapi");
      expect(volcBody.merapi.dataOrigin).toBe("katalog_pvmbg");
      expect(volcBody.merapi.releasedAt).toBe(PVMBG_CATALOG_RELEASE_DATE);
      expect(volcBody.volcanoes.length).toBeGreaterThanOrEqual(40);
      expect(Array.isArray(volcBody.vaacAdvisories)).toBe(true);

      const srcRes = await getSourcesRoute(
        new NextRequest("http://127.0.0.1:3000/api/v1/live/sources?probe=0")
      );
      expect(srcRes.status).toBe(200);
      const srcBody = (await srcRes.json()) as {
        ok: boolean;
        sources: Array<{ key: string; status: string }>;
        summary: { total: number; ok: number; cached304: number; backoff: number; offline: number };
        policies: { singleFlight: boolean; conditionalEtag304: boolean; backoffScheduleSec: number[] };
      };
      expect(srcBody.ok).toBe(true);
      expect(srcBody.sources.length).toBeGreaterThanOrEqual(15);
      expect(srcBody.summary.total).toBe(srcBody.sources.length);
      expect(srcBody.policies.singleFlight).toBe(true);
      expect(srcBody.policies.conditionalEtag304).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("5. Render SSR 4 halaman baru (/kejadian, /kejadian/[id], /gunung-api, /sumber-data) bebas error dan mematuhi pemisahan Status Resmi vs Internal MDMC", () => {
    const sampleGempa = makeTestIncident({
      id: "live_bmkg_ssr_test",
      title: "Gempa M5,4 BaratDaya Bantul DIY",
      hazard: "gempa",
      severity: "siaga",
      provinceName: "Daerah Istimewa Yogyakarta",
      kabupatenNames: ["Bantul"],
      sourceType: "BMKG",
      authorityCode: "BMKG",
      sourceName: "BMKG TEWS (Resmi)",
      officialStatus: "BMKG TEWS (Resmi): Gempa M5,4 — Tidak berpotensi tsunami",
      shakemapUrl: "https://data.bmkg.go.id/DataMKG/TEWS/20261207141500.mmi.jpg",
      feltReport: "IV Bantul, III Yogyakarta",
    });

    const dirHtml = renderToStaticMarkup(
      React.createElement(
        AppModeProvider,
        null,
        React.createElement(IncidentDirectoryPanel, {
          initialIncidents: [sampleGempa],
        })
      )
    );
    expect(dirHtml).toContain('data-testid="directory-kpi-grid"');
    expect(dirHtml).toContain("Status Resmi Pemerintah");
    expect(dirHtml).toContain("Internal MDMC (usulan)");
    expect(dirHtml).toContain("Lihat Kronologi");
    expect(dirHtml).toContain("Pusatkan di Peta");

    const detailHtml = renderToStaticMarkup(
      React.createElement(
        AppModeProvider,
        null,
        React.createElement(
          MdisProvider,
          null,
          React.createElement(IncidentDetailPanel, {
            incidentId: sampleGempa.id,
            initialIncident: sampleGempa,
            initialTimeline: [
              {
                id: "tl_1",
                incidentId: sampleGempa.id,
                eventType: "BMKG_ALERT",
                sourceName: "BMKG TEWS (Resmi)",
                summary: "Gempa M5,4 terdeteksi di Bantul.",
                sourceUrl: "https://data.bmkg.go.id/",
                occurredAt: "2026-12-07T07:15:00.000Z",
              },
            ],
            initialAssignment: null,
          })
        )
      )
    );
    expect(detailHtml).toContain('data-testid="detail-bmkg-shakemap-card"');
    expect(detailHtml).toContain('data-testid="incident-timeline-section"');
    expect(detailHtml).toContain('href="tel:112"');
    expect(detailHtml).toContain('href="tel:115"');
    expect(detailHtml).toContain('href="tel:117"');
    expect(detailHtml).toContain('href="tel:119"');
    expect(detailHtml).toContain("Tas Siaga Bencana 72 Jam");
    expect(detailHtml).toContain("Internal MDMC (usulan)");
    expect(detailHtml).toContain("Status Resmi");

    const volcanoHtml = renderToStaticMarkup(
      React.createElement(VolcanoDirectoryPanel, {
        initialVolcanoes: [...PVMBG_VOLCANO_CATALOG],
        initialAdvisories: [
          {
            id: "live_vaac_sample",
            advisoryNumber: "2026/114",
            volcanoName: "Lewotobi Laki-Laki",
            provinceName: "Nusa Tenggara Timur",
            regionScope: "NASIONAL",
            coordinates: [122.775, -8.542],
            flightLevel: "FL180",
            issuedAt: "2026-12-07T06:30:00.000Z",
            noVaExpected: true,
            terminated: true,
            lifecycleStatus: "SELESAI_ARSIP",
            rawIcaoText: "VA ADVISORY 2026/114 ADVISORY TERMINATED NO VA EXP",
            polygons: { observed: null, forecast6h: null, forecast12h: null, forecast18h: null },
            sourceUrl: "https://www.bom.gov.au/",
          },
        ],
      })
    );
    expect(volcanoHtml).toContain('data-testid="volcano-merapi-spotlight"');
    expect(volcanoHtml).toContain("Gunung Merapi");
    expect(volcanoHtml).toContain("katalog_pvmbg");
    expect(volcanoHtml).toContain("SELESAI_ARSIP");

    const sourcesHtml = renderToStaticMarkup(
      React.createElement(SourcesHealthPanel, {
        initialSources: mergeLiveSourceHealthEntries({
          bmkg_autogempa: {
            status: "ok",
            lastSuccessAt: "2026-12-07T08:00:00.000Z",
            nextRetryAt: null,
          },
        }),
      })
    );
    expect(sourcesHtml).toContain('data-testid="sources-health-table"');
    expect(sourcesHtml).toContain("BMKG TEWS Autogempa");
    expect(sourcesHtml).toContain("Single-Flight Lock");
    expect(sourcesHtml).toContain("Status Resmi");
    expect(sourcesHtml).toContain("Internal MDMC (usulan)");
  });
});
