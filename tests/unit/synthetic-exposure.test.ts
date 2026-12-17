import { describe, expect, it } from "vitest";
import * as turf from "@turf/turf";
import {
  SYNTHETIC_EXPOSURE_CALIBRATION,
  buildSyntheticExposure,
} from "@/lib/engines/syntheticExposure";
import { estimatePolygonImpact } from "@/lib/engines/impact";
import type { Feature, Polygon } from "geojson";

const KAB = ["Kulon Progo", "Bantul", "Gunungkidul", "Sleman", "Kota Yogyakarta"] as const;

describe("Kasus sintetis paparan sintetis realistis DIY (SIMULASI)", () => {
  const exposure = buildSyntheticExposure(2026);

  it("deterministik byte-per-byte untuk seed sama dan berbeda untuk seed lain", () => {
    expect(JSON.stringify(buildSyntheticExposure(2026))).toBe(JSON.stringify(exposure));
    expect(JSON.stringify(buildSyntheticExposure(7))).not.toBe(JSON.stringify(exposure));
  });

  it("memuat seluruh kalurahan paket wilayah dengan kode unik dan label SIMULASI", () => {
    expect(exposure.length).toBeGreaterThanOrEqual(438);
    expect(new Set(exposure.map((k) => k.code)).size).toBe(exposure.length);
    for (const k of exposure) {
      expect(k.dataStatus).toBe("SIMULASI");
      expect(Number.isFinite(k.population)).toBe(true);
      expect(Number.isFinite(k.households)).toBe(true);
    }
  });

  it("total per kabupaten/kota mengikuti kalibrasi agregat (selisih <= 0,5%)", () => {
    for (const kab of KAB) {
      const total = exposure
        .filter((k) => k.kabupaten === kab)
        .reduce((sum, k) => sum + k.population, 0);
      const target = SYNTHETIC_EXPOSURE_CALIBRATION[kab].totalPenduduk;
      expect(Math.abs(total - target) / target).toBeLessThanOrEqual(0.005);
    }
  });

  it("kepadatan dan rasio jiwa/KK mendekati kondisi lapangan DIY", () => {
    for (const kab of KAB) {
      const rows = exposure.filter((k) => k.kabupaten === kab);
      const pop = rows.reduce((s, k) => s + k.population, 0);
      const hh = rows.reduce((s, k) => s + k.households, 0);
      const area = rows.reduce((s, k) => s + k.areaKm2, 0);
      const ratio = pop / hh;
      expect(ratio).toBeGreaterThanOrEqual(2.5);
      expect(ratio).toBeLessThanOrEqual(3.2);
      const density = pop / area;
      if (kab === "Kota Yogyakarta") {
        expect(density).toBeGreaterThan(9000);
        expect(density).toBeLessThan(16000);
      }
      if (kab === "Gunungkidul") {
        expect(density).toBeGreaterThan(300);
        expect(density).toBeLessThan(700);
      }
    }
    for (const k of exposure) {
      expect(k.population).toBeGreaterThanOrEqual(400);
      expect(k.population).toBeLessThanOrEqual(50_000);
    }
  });

  it("tidak menyalin angka per kalurahan dari data riset nyata (kalibrasi hanya agregat kabupaten)", () => {
    for (const kab of KAB) {
      const cal = SYNTHETIC_EXPOSURE_CALIBRATION[kab];
      expect(Object.keys(cal).sort()).toEqual(["jiwaPerKk", "totalPenduduk"]);
    }
  });
});

describe("Kasus sintetis estimatePolygonImpact menerima paparan sintetis dan fraksi keterpaparan", () => {
  const square = (lng: number, lat: number, d: number): Feature<Polygon> => ({
    type: "Feature",
    properties: {},
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [lng - d, lat - d],
          [lng + d, lat - d],
          [lng + d, lat + d],
          [lng - d, lat + d],
          [lng - d, lat - d],
        ],
      ],
    },
  });

  it("memakai fitur paparan yang diberikan dan mengalikan fraksi keterpaparan", () => {
    const kal = square(110.4, -7.8, 0.01);
    kal.properties = {
      code: "X1",
      name: "Uji",
      kapanewon: "Uji",
      kabupaten: "Sleman",
      population: 1000,
      households: 350,
      areaKm2: turf.area(kal) / 1e6,
    };
    const hazard = square(110.4, -7.8, 0.02);
    const full = estimatePolygonImpact({
      hazardPolygon: hazard,
      hazardType: "banjir",
      sourceHazardModel: "uji",
      scope: "uji",
      exposureFeatures: [kal],
      seed: 2026,
    });
    const half = estimatePolygonImpact({
      hazardPolygon: hazard,
      hazardType: "banjir",
      sourceHazardModel: "uji",
      scope: "uji",
      exposureFeatures: [kal],
      exposureFraction: 0.5,
      seed: 2026,
    });
    expect(full.kalurahanCount).toBe(1);
    expect(full.affectedPeople).toBeGreaterThanOrEqual(960);
    expect(full.affectedPeople).toBeLessThanOrEqual(1040);
    expect(half.affectedPeople).toBeGreaterThanOrEqual(480);
    expect(half.affectedPeople).toBeLessThanOrEqual(520);
  });
});
