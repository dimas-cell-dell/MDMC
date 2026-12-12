import { describe, expect, it } from "vitest";
import {
  DEFAULT_QRD_ORIGINS_DIY,
  buildArcPulsePointsGeoJson,
  buildLogisticArcsGeoJson,
  computeQuadraticBezierArc,
} from "@/lib/map/logisticArcs";

describe("N15-1 Generator Kurva Bezier Arc Logistik & QRD (logisticArcs.ts)", () => {
  it("menghasilkan kurva Bezier yang valid, mulai dari origin hingga target, dan non-kolinear", () => {
    const origin: [number, number] = [110.3623, -7.8004]; // RS PKU Yogyakarta
    const target: [number, number] = [110.445, -7.638]; // Glagaharjo Cangkringan

    const coords = computeQuadraticBezierArc(origin, target, {
      steps: 24,
      curvature: 0.24,
      bendSign: 1,
    });

    expect(coords).toHaveLength(25);
    expect(coords[0]).toEqual(origin);
    expect(coords[coords.length - 1]).toEqual(target);

    // Semua titik harus berupa koordinat numerik terbatas (finite)
    for (const [lng, lat] of coords) {
      expect(Number.isFinite(lng)).toBe(true);
      expect(Number.isFinite(lat)).toBe(true);
      expect(lng).toBeGreaterThan(90);
      expect(lng).toBeLessThan(145);
      expect(lat).toBeGreaterThan(-15);
      expect(lat).toBeLessThan(10);
    }

    // Cek non-kolinear: titik tengah kurva harus menyimpang dari garis lurus origin -> target
    const mid = coords[12]!;
    const straightMidLng = (origin[0] + target[0]) / 2;
    const straightMidLat = (origin[1] + target[1]) / 2;
    const deviation = Math.hypot(
      mid[0] - straightMidLng,
      mid[1] - straightMidLat
    );
    expect(deviation).toBeGreaterThan(0.005);
  });

  it("bersifat deterministik 100% dan membangun FeatureCollection LineString lengkap dengan metadata unit", () => {
    const target: [number, number] = [110.371, -7.798];
    const fc1 = buildLogisticArcsGeoJson(target, DEFAULT_QRD_ORIGINS_DIY);
    const fc2 = buildLogisticArcsGeoJson(target, DEFAULT_QRD_ORIGINS_DIY);

    expect(fc1).toEqual(fc2);
    expect(fc1.type).toBe("FeatureCollection");
    expect(fc1.features.length).toBeGreaterThanOrEqual(4);

    for (const feature of fc1.features) {
      expect(feature.geometry.type).toBe("LineString");
      expect(feature.geometry.coordinates.length).toBeGreaterThanOrEqual(16);
      expect(
        feature.geometry.coordinates[feature.geometry.coordinates.length - 1]
      ).toEqual(target);
      expect(typeof feature.properties?.unitName).toBe("string");
      expect(typeof feature.properties?.arcColor).toBe("string");
      expect(Number(feature.properties?.distanceKm)).toBeGreaterThan(0);
    }
  });

  it("buildArcPulsePointsGeoJson menghasilkan titik partikel bergerak di sepanjang kurva pada fase [0..1]", () => {
    const target: [number, number] = [110.445, -7.638];
    const arcs = buildLogisticArcsGeoJson(target, DEFAULT_QRD_ORIGINS_DIY.slice(0, 3));

    const pulsesStart = buildArcPulsePointsGeoJson(arcs, 0);
    const pulsesMid = buildArcPulsePointsGeoJson(arcs, 0.5);
    const pulsesEnd = buildArcPulsePointsGeoJson(arcs, 1);

    expect(pulsesStart.features).toHaveLength(3);
    expect(pulsesMid.features).toHaveLength(3);
    expect(pulsesEnd.features).toHaveLength(3);

    // Partikel bergerak: posisi fase 0 != fase 0.5 != fase 1
    expect(pulsesStart.features[0]?.geometry.coordinates).not.toEqual(
      pulsesMid.features[0]?.geometry.coordinates
    );
    expect(pulsesMid.features[0]?.geometry.coordinates).not.toEqual(
      pulsesEnd.features[0]?.geometry.coordinates
    );
  });

  it("menangani titik origin === target dengan aman tanpa NaN", () => {
    const pt: [number, number] = [110.3695, -7.8014];
    const coords = computeQuadraticBezierArc(pt, pt, { steps: 10 });
    expect(coords).toHaveLength(2);
    expect(coords[0]).toEqual(pt);
    expect(coords[1]).toEqual(pt);
  });
});
