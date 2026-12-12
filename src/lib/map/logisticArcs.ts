import type { Feature, FeatureCollection, LineString, Point } from "geojson";

export interface LogisticArcOrigin {
  unitId: string;
  name: string;
  categoryLabel: string;
  lat: number;
  lng: number;
  distanceKm?: number;
  estimatedMinutes?: number;
  kind?: "qrd" | "posko" | "lazismu" | "radio";
}

export interface LogisticArcOptions {
  steps?: number;
  curvature?: number;
  bendSign?: 1 | -1;
}

export interface LogisticArcProperties {
  unitId: string;
  unitName: string;
  categoryLabel: string;
  distanceKm: number;
  estimatedMinutes: number;
  kind: "qrd" | "posko" | "lazismu" | "radio";
  arcColor: string;
}

const ARC_COLOR_BY_KIND: Record<LogisticArcProperties["kind"], string> = {
  qrd: "#06B6D4",
  posko: "#10B981",
  lazismu: "#34D399",
  radio: "#F59E0B",
};

/**
 * Hub operasional persyarikatan Muhammadiyah DIY (SIMULASI — koordinat pendekatan)
 * untuk visualisasi jalur logistik & QRD melengkung di Command Center dan Simulasi Relawan.
 */
export const DEFAULT_QRD_ORIGINS_DIY: readonly LogisticArcOrigin[] = [
  {
    unitId: "hub_gdm_pwm_diy",
    name: "Gedung Dakwah PWM DIY / Poskorwil",
    categoryLabel: "Poskor Wilayah",
    lat: -7.7989,
    lng: 110.3694,
    kind: "posko",
  },
  {
    unitId: "hub_rs_pku_yogya",
    name: "RS PKU Muhammadiyah Yogyakarta",
    categoryLabel: "RS PKU Muhammadiyah",
    lat: -7.8004,
    lng: 110.3623,
    kind: "qrd",
  },
  {
    unitId: "hub_rs_pku_gamping",
    name: "RS PKU Muhammadiyah Gamping",
    categoryLabel: "RS PKU Muhammadiyah",
    lat: -7.8006,
    lng: 110.3212,
    kind: "qrd",
  },
  {
    unitId: "hub_gdm_sleman",
    name: "MDMC PDM Sleman / Poskorda",
    categoryLabel: "Unit MDMC Daerah",
    lat: -7.7161,
    lng: 110.3563,
    kind: "qrd",
  },
  {
    unitId: "hub_rs_pku_bantul",
    name: "RS PKU Muhammadiyah Bantul",
    categoryLabel: "RS PKU Muhammadiyah",
    lat: -7.8898,
    lng: 110.3304,
    kind: "qrd",
  },
  {
    unitId: "hub_lazismu_diy",
    name: "Gudang Logistik Lazismu DIY",
    categoryLabel: "Lazismu Logistik",
    lat: -7.7924,
    lng: 110.3792,
    kind: "lazismu",
  },
] as const;

function haversineDistanceKm(
  a: [number, number],
  b: [number, number]
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Math.round(6371 * c * 100) / 100;
}

/**
 * Menghasilkan koordinat kurva Bezier kuadratik deterministik dari titik asal ke titik tujuan.
 * Menjamin kelengkungan halus non-kolinear bila origin !== target serta menjaga titik ujung persis.
 */
export function computeQuadraticBezierArc(
  origin: [number, number],
  target: [number, number],
  options: LogisticArcOptions = {}
): [number, number][] {
  const [x0, y0] = origin;
  const [x2, y2] = target;

  const dx = x2 - x0;
  const dy = y2 - y0;
  const chordLen = Math.hypot(dx, dy);

  if (chordLen < 1e-7) {
    return [
      [x0, y0],
      [x2, y2],
    ];
  }

  const steps = Math.max(4, Math.min(64, Math.trunc(options.steps ?? 24)));
  const curvature = Math.max(0.05, Math.min(0.6, options.curvature ?? 0.22));
  const bendSign: 1 | -1 = options.bendSign ?? 1;

  // Vektor normal tegak lurus terhadap segmen origin -> target
  const nx = -dy / chordLen;
  const ny = dx / chordLen;
  const offset = chordLen * curvature * bendSign;

  const cx = (x0 + x2) / 2 + nx * offset;
  const cy = (y0 + y2) / 2 + ny * offset;

  const points: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    if (i === 0) {
      points.push([x0, y0]);
      continue;
    }
    if (i === steps) {
      points.push([x2, y2]);
      continue;
    }
    const t = i / steps;
    const inv = 1 - t;
    const lng = inv * inv * x0 + 2 * inv * t * cx + t * t * x2;
    const lat = inv * inv * y0 + 2 * inv * t * cy + t * t * y2;
    points.push([Number(lng.toFixed(6)), Number(lat.toFixed(6))]);
  }

  return points;
}

/**
 * Membangun GeoJSON FeatureCollection kurva Bezier untuk jalur logistik & QRD pada MapLibre.
 */
export function buildLogisticArcsGeoJson(
  target: [number, number],
  origins: readonly LogisticArcOrigin[],
  options: { steps?: number; baseCurvature?: number } = {}
): FeatureCollection<LineString, LogisticArcProperties> {
  const steps = options.steps ?? 24;
  const baseCurvature = options.baseCurvature ?? 0.2;

  const features: Feature<LineString, LogisticArcProperties>[] = origins.map(
    (origin, idx) => {
      const originPt: [number, number] = [origin.lng, origin.lat];
      const bendSign: 1 | -1 = idx % 2 === 0 ? 1 : -1;
      const curvature = baseCurvature + (idx % 3) * 0.06;
      const coords = computeQuadraticBezierArc(originPt, target, {
        steps,
        curvature,
        bendSign,
      });

      const distanceKm =
        typeof origin.distanceKm === "number" && origin.distanceKm > 0
          ? origin.distanceKm
          : Math.max(0.4, haversineDistanceKm(originPt, target));
      const estimatedMinutes =
        typeof origin.estimatedMinutes === "number" && origin.estimatedMinutes > 0
          ? origin.estimatedMinutes
          : Math.max(4, Math.round((distanceKm / 36) * 60 + 3));
      const kind = origin.kind ?? "qrd";

      return {
        type: "Feature",
        id: `logistic-arc-${origin.unitId}`,
        properties: {
          unitId: origin.unitId,
          unitName: origin.name,
          categoryLabel: origin.categoryLabel,
          distanceKm,
          estimatedMinutes,
          kind,
          arcColor: ARC_COLOR_BY_KIND[kind],
        },
        geometry: {
          type: "LineString",
          coordinates: coords,
        },
      };
    }
  );

  return {
    type: "FeatureCollection",
    features,
  };
}

/**
 * Menghasilkan titik partikel bergerak di sepanjang kurva Bezier pada fase t ∈ [0, 1]
 * untuk animasi aliran logistik & pengerahan QRD ringan di MapLibre.
 */
export function buildArcPulsePointsGeoJson(
  arcs: FeatureCollection<LineString>,
  phase: number
): FeatureCollection<Point> {
  const normalizedBase = ((phase % 1) + 1) % 1;
  const features: Feature<Point>[] = [];

  arcs.features.forEach((arc, idx) => {
    const coords = arc.geometry.coordinates;
    if (!coords || coords.length < 2) return;

    // Geser fase sedikit per kurva agar gerakan terasa organik tetapi tetap deterministik
    const localPhase =
      phase === 0 || phase === 1
        ? phase
        : (normalizedBase + idx * 0.17) % 1;

    const scaled = localPhase * (coords.length - 1);
    const segIdx = Math.min(coords.length - 2, Math.floor(scaled));
    const frac = scaled - segIdx;
    const p0 = coords[segIdx]!;
    const p1 = coords[segIdx + 1]!;

    const lng = Number((p0[0] + (p1[0] - p0[0]) * frac).toFixed(6));
    const lat = Number((p0[1] + (p1[1] - p0[1]) * frac).toFixed(6));

    features.push({
      type: "Feature",
      id: `arc-pulse-${idx}`,
      properties: {
        unitId: String(arc.properties?.unitId ?? idx),
        arcColor: String(arc.properties?.arcColor ?? "#06B6D4"),
      },
      geometry: {
        type: "Point",
        coordinates: [lng, lat],
      },
    });
  });

  return {
    type: "FeatureCollection",
    features,
  };
}
