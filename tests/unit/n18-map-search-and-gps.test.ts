import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  buildLocalMapSearchIndex,
  searchLocalMapIndex,
} from "@/lib/map/localSearchIndex";
import {
  calculateHaversineDistanceKm,
  findNearestActiveIncident,
  requestBrowserGpsPosition,
} from "@/lib/map/gpsDistance";
import {
  buildActiveVolcanoesGeoJson,
  buildVaacAshGeoJson,
  toggleExclusiveMapPopover,
} from "@/lib/map/mapUpgrades";
import { PVMBG_VOLCANO_CATALOG } from "@/lib/constants/volcanoes";
import { MapSearchBox } from "@/components/map/MapSearchBox";
import { IspuFloatingPanel } from "@/components/map/IspuFloatingPanel";
import { MapLegend } from "@/components/map/MapLegend";
import type { IncidentRecord } from "@/lib/types/incident";
import type { DarwinVaacAdvisoryRecord } from "@/lib/live/darwinVaacSource";

function makeSampleIncident(overrides: Partial<IncidentRecord>): IncidentRecord {
  return {
    id: overrides.id ?? "inc_sample",
    mode: "live",
    regionScope: "DIY",
    title: "Banjir Luapan Kali Code Yogyakarta",
    hazard: "banjir",
    severity: "siaga",
    officialStatus: null,
    sourceType: "BMKG",
    sourceName: "BMKG",
    verificationStatus: "TERVERIFIKASI",
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
    occurredAt: "2026-12-07T08:00:00.000Z",
    coordinates: [110.371, -7.798],
    polygonGeoJson: {
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [110.35, -7.81],
            [110.39, -7.81],
            [110.39, -7.78],
            [110.35, -7.78],
            [110.35, -7.81],
          ],
        ],
      },
    },
    kabupatenCodes: ["3471"],
    kabupatenNames: ["Kota Yogyakarta"],
    kalurahanNames: ["Cokrodiningratan"],
    kalurahanCount: 1,
    areaKm2: 2.0,
    corridorKm: 3.0,
    affected: 500,
    affectedLow: 400,
    affectedHigh: 600,
    displaced: 90,
    vulnerable: { lansia: 10, balita: 8, ibuHamil: 2, disabilitas: 2 },
    summary: "Banjir di bantaran Kali Code.",
    ...overrides,
  };
}

describe("N18-2 — Pencarian Peta 100% Luring, Jarak GPS Haversine, VAAC Layer, & Popover Anti-Tumpang-Tindih", () => {
  it("1. Indeks pencarian lokal menemukan 'Glagaharjo', 'Gunung Merapi', 'Bener Meriah', dan aset 'RS PKU' tanpa memanggil jaringan eksternal", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const index = buildLocalMapSearchIndex({
        incidents: [
          makeSampleIncident({
            id: "inc_aceh_lampahan",
            regionScope: "NASIONAL",
            title: "Banjir Bandang Terjang Lampahan Bener Meriah Aceh",
            coordinates: [96.861, 4.731],
            provinceName: "Aceh",
            kabupatenNames: ["Bener Meriah"],
          }),
        ],
      });

      expect(index.length).toBeGreaterThan(80);

      const glagaharjo = searchLocalMapIndex(index, "Glagaharjo");
      expect(glagaharjo.length).toBeGreaterThanOrEqual(1);
      expect(glagaharjo[0].label.toLowerCase()).toContain("glagaharjo");
      expect(glagaharjo[0].coordinates[0]).toBeGreaterThan(110.3);
      expect(glagaharjo[0].coordinates[1]).toBeLessThan(-7.5);

      const merapi = searchLocalMapIndex(index, "Gunung Merapi");
      expect(merapi.length).toBeGreaterThanOrEqual(1);
      expect(
        merapi.some(
          (item) =>
            item.category === "gunung_api" &&
            item.label.toLowerCase().includes("merapi")
        )
      ).toBe(true);

      const benerMeriah = searchLocalMapIndex(index, "Bener Meriah");
      expect(benerMeriah.length).toBeGreaterThanOrEqual(1);
      expect(
        benerMeriah.some(
          (item) =>
            item.label.toLowerCase().includes("bener meriah") &&
            item.coordinates[0] < 98 &&
            item.coordinates[1] > 4
        )
      ).toBe(true);

      const rsPku = searchLocalMapIndex(index, "RS PKU");
      expect(rsPku.length).toBeGreaterThanOrEqual(1);
      expect(
        rsPku.some(
          (item) =>
            item.category === "aset_aum" &&
            item.label.toLowerCase().includes("rs pku")
        )
      ).toBe(true);

      // 0 panggilan jaringan eksternal!
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("2. Fungsi jarak Haversine akurat (±1 km) dan menangani kondisi GPS ditolak / tidak tersedia secara aman tanpa throw", async () => {
    // Tugu Yogyakarta (-7.7829, 110.3670) -> Puncak Merapi (-7.5407, 110.4457) ≈ 28.3 km
    const distJogjaMerapi = calculateHaversineDistanceKm(
      [110.367, -7.7829],
      [110.4457, -7.5407]
    );
    expect(distJogjaMerapi).toBeGreaterThan(27.3);
    expect(distJogjaMerapi).toBeLessThan(29.3);

    // Titik identik = 0 km
    expect(
      calculateHaversineDistanceKm([110.3695, -7.7956], [110.3695, -7.7956])
    ).toBe(0);

    // Evaluasi jarak ke kejadian aktif terdekat
    const nearest = findNearestActiveIncident(
      [110.3695, -7.7956],
      [
        makeSampleIncident({
          id: "far_quake",
          title: "Gempa Maluku",
          coordinates: [128.18, -3.65],
          lifecycleStatus: "AKTIF_TERKONFIRMASI",
        }),
        makeSampleIncident({
          id: "near_flood",
          title: "Banjir Kali Code",
          coordinates: [110.371, -7.798],
          lifecycleStatus: "AKTIF_TERKONFIRMASI",
        }),
        makeSampleIncident({
          id: "archived_flood",
          title: "Banjir Selesai",
          coordinates: [110.3695, -7.7956],
          lifecycleStatus: "SELESAI_ARSIP",
        }),
      ]
    );
    expect(nearest.nearestIncident?.id).toBe("near_flood");
    expect(nearest.distanceKm).not.toBeNull();
    expect(nearest.distanceKm!).toBeLessThan(1.0);
    expect(nearest.safetyLevel).toBe("ZONA_RISIKO");

    // GPS ditolak pengguna -> tidak throw, kembalikan pesan aman
    const deniedGeo = {
      getCurrentPosition: (
        _success: PositionCallback,
        error?: PositionErrorCallback | null
      ) => {
        error?.({
          code: 1,
          message: "User denied Geolocation",
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        });
      },
    } as Pick<Geolocation, "getCurrentPosition">;

    const deniedRes = await requestBrowserGpsPosition(deniedGeo);
    expect(deniedRes.ok).toBe(false);
    if (!deniedRes.ok) {
      expect(deniedRes.code).toBe("PERMISSION_DENIED");
      expect(deniedRes.message).toMatch(/izin|ditolak/i);
    }

    // GPS tidak didukung (mis. browser headless / SSR) -> aman
    const unsupportedRes = await requestBrowserGpsPosition(null);
    expect(unsupportedRes.ok).toBe(false);
    if (!unsupportedRes.ok) {
      expect(unsupportedRes.code).toBe("UNSUPPORTED");
    }
  });

  it("3. Popover peta mutually exclusive (Anti-Bug #4) dan layer poligon VAAC menyaring buletin berakhir (Anti-Bug #2)", () => {
    expect(toggleExclusiveMapPopover("none", "legend")).toBe("legend");
    expect(toggleExclusiveMapPopover("legend", "ispu")).toBe("ispu");
    expect(toggleExclusiveMapPopover("ispu", "ispu")).toBe("none");
    expect(toggleExclusiveMapPopover("ispu", "search")).toBe("search");
    expect(toggleExclusiveMapPopover("search", "gps")).toBe("gps");

    const sampleAdvisories: DarwinVaacAdvisoryRecord[] = [
      {
        id: "vaac_terminated",
        advisoryNumber: "2026/114",
        volcanoName: "Lewotobi",
        provinceName: "NTT",
        regionScope: "NASIONAL",
        coordinates: [122.775, -8.542],
        flightLevel: "FL180",
        issuedAt: "2026-12-07T06:00:00.000Z",
        noVaExpected: true,
        terminated: true,
        lifecycleStatus: "SELESAI_ARSIP",
        rawIcaoText: "ADVISORY TERMINATED",
        polygons: { observed: null, forecast6h: null, forecast12h: null, forecast18h: null },
        sourceUrl: "https://www.bom.gov.au/",
      },
      {
        id: "vaac_active",
        advisoryNumber: "2026/115",
        volcanoName: "Ibu",
        provinceName: "Maluku Utara",
        regionScope: "NASIONAL",
        coordinates: [127.63, 1.488],
        flightLevel: "FL150",
        issuedAt: "2026-12-07T07:00:00.000Z",
        noVaExpected: false,
        terminated: false,
        lifecycleStatus: "AKTIF_TERKONFIRMASI",
        rawIcaoText: "OBS VA CLD FL150",
        polygons: {
          observed: {
            type: "Feature",
            properties: { volcanoName: "Ibu" },
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [127.58, 1.58],
                  [127.92, 1.42],
                  [127.66, 1.25],
                  [127.58, 1.58],
                ],
              ],
            },
          },
          forecast6h: {
            type: "Feature",
            properties: { volcanoName: "Ibu" },
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [127.5, 1.65],
                  [128.05, 1.4],
                  [127.7, 1.15],
                  [127.5, 1.65],
                ],
              ],
            },
          },
          forecast12h: null,
          forecast18h: null,
        },
        sourceUrl: "https://www.bom.gov.au/",
      },
    ];

    const vaacGeo = buildVaacAshGeoJson(sampleAdvisories, "forecast6h");
    expect(vaacGeo.observed.features).toHaveLength(1);
    expect(vaacGeo.forecast.features).toHaveLength(1);
    expect(vaacGeo.labels.features).toHaveLength(1);
    expect(String(vaacGeo.labels.features[0].properties?.labelText)).toContain("Ibu");
    expect(String(vaacGeo.labels.features[0].properties?.labelText)).toContain("+6j");
    expect(vaacGeo.observed.features[0].properties?.volcanoName).toBe("Ibu");

    // Verifikasi layer pin Gunung Api Aktif PVMBG (Level II–IV)
    const activeVolcanoes = buildActiveVolcanoesGeoJson(PVMBG_VOLCANO_CATALOG, 2);
    expect(activeVolcanoes.features.length).toBeGreaterThanOrEqual(15);
    const merapiFeat = activeVolcanoes.features.find(
      (f) => f.properties?.id === "pvmbg_merapi"
    );
    expect(merapiFeat).toBeDefined();
    expect(merapiFeat?.properties?.pinIcon).toBe("vpin-high");

    // Verifikasi render SSR komponen UI baru N18-2 bebas error & simbol VAAC muncul di MapLegend
    const searchHtml = renderToStaticMarkup(
      React.createElement(MapSearchBox, {
        index: buildLocalMapSearchIndex(),
        isOpen: false,
        onOpenChange: () => {},
        onSelectResult: () => {},
      })
    );
    expect(searchHtml).toContain('data-testid="map-search-box"');
    expect(searchHtml).toContain('data-testid="map-search-input"');

    const ispuCollapsedHtml = renderToStaticMarkup(
      React.createElement(IspuFloatingPanel, {
        mode: "live",
        lat: -7.7956,
        lng: 110.3695,
        isOpen: false,
        onOpenChange: () => {},
      })
    );
    expect(ispuCollapsedHtml).toContain('data-testid="map-ispu-toggle-btn"');
    expect(ispuCollapsedHtml).toContain('aria-expanded="false"');

    const legendWithVaacHtml = renderToStaticMarkup(
      React.createElement(MapLegend, {
        mode: "live",
        radarActive: true,
        vaacAshActive: true,
        open: true,
        onOpenChange: () => {},
      })
    );
    expect(legendWithVaacHtml).toContain('data-testid="map-legend-section-vaac"');
    expect(legendWithVaacHtml).toContain("Sebaran Abu Vulkanik (Darwin VAAC)");
  });
});
