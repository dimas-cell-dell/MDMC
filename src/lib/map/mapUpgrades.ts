import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import type { PvmbgVolcanoEntry } from "@/lib/constants/volcanoes";
import type { DarwinVaacAdvisoryRecord } from "@/lib/live/darwinVaacSource";

/**
 * ANTI-BUG #4: Popover mengambang di peta wajib mutually exclusive agar tidak pernah saling menumpuk.
 */
export type ActiveMapPopover = "none" | "legend" | "ispu" | "search" | "gps";

export function toggleExclusiveMapPopover(
  current: ActiveMapPopover,
  target: Exclude<ActiveMapPopover, "none">
): ActiveMapPopover {
  return current === target ? "none" : target;
}

export type VaacForecastHorizon = "none" | "forecast6h" | "forecast12h" | "forecast18h";

export const NATIONAL_CLUSTER_CONFIG = {
  cluster: true,
  clusterMaxZoom: 9,
  clusterRadius: 44,
} as const;

export interface VaacAshGeoJsonBundle {
  observed: FeatureCollection<Polygon | MultiPolygon>;
  forecast: FeatureCollection<Polygon | MultiPolygon>;
  labels: FeatureCollection<Point>;
  activeCount: number;
}

function computeRingCentroid(
  poly: Feature<Polygon | MultiPolygon>
): [number, number] | null {
  const ring =
    poly.geometry.type === "Polygon"
      ? poly.geometry.coordinates[0]
      : poly.geometry.coordinates[0]?.[0];
  if (!ring || ring.length === 0) return null;
  let sumLng = 0;
  let sumLat = 0;
  let n = 0;
  for (const pt of ring) {
    if (Array.isArray(pt) && pt.length >= 2) {
      sumLng += pt[0];
      sumLat += pt[1];
      n += 1;
    }
  }
  if (n === 0) return null;
  return [Number((sumLng / n).toFixed(4)), Number((sumLat / n).toFixed(4))];
}

/**
 * Membangun GeoJSON layer abu vulkanik Darwin VAAC untuk MapLibre:
 * - ANTI-BUG #2: Buletin yang sudah berakhir (`terminated` / `noVaExpected`) TIDAK pernah dirender sebagai awan abu aktif.
 */
export function buildVaacAshGeoJson(
  advisories: readonly DarwinVaacAdvisoryRecord[] = [],
  horizon: VaacForecastHorizon = "forecast6h"
): VaacAshGeoJsonBundle {
  const observedFeatures: Feature<Polygon | MultiPolygon>[] = [];
  const forecastFeatures: Feature<Polygon | MultiPolygon>[] = [];
  const labelFeatures: Feature<Point>[] = [];

  const horizonLabel =
    horizon === "forecast6h"
      ? "+6j"
      : horizon === "forecast12h"
        ? "+12j"
        : horizon === "forecast18h"
          ? "+18j"
          : "";

  for (const adv of advisories) {
    if (adv.terminated || adv.noVaExpected || adv.lifecycleStatus === "SELESAI_ARSIP") {
      continue;
    }

    const shortVolcano = adv.volcanoName.replace(/^Gunung\s+/i, "");
    const movPart = adv.movementText ? ` · ${adv.movementText}` : "";

    if (adv.polygons.observed) {
      observedFeatures.push({
        ...adv.polygons.observed,
        properties: {
          ...(adv.polygons.observed.properties ?? {}),
          id: adv.id,
          volcanoName: adv.volcanoName,
          flightLevel: adv.flightLevel,
          movementText: adv.movementText ?? "",
          advisoryNumber: adv.advisoryNumber,
          issuedAt: adv.issuedAt,
          layerKind: "observed",
        },
      });
    }

    let fcPoly: Feature<Polygon | MultiPolygon> | null = null;
    if (horizon !== "none") {
      fcPoly = adv.polygons[horizon] ?? null;
      if (fcPoly) {
        forecastFeatures.push({
          ...fcPoly,
          properties: {
            ...(fcPoly.properties ?? {}),
            id: adv.id,
            volcanoName: adv.volcanoName,
            flightLevel: adv.flightLevel,
            movementText: adv.movementText ?? "",
            advisoryNumber: adv.advisoryNumber,
            issuedAt: adv.issuedAt,
            horizon,
            layerKind: "forecast",
          },
        });
      }
    }

    const centroid =
      (fcPoly ? computeRingCentroid(fcPoly) : null) ??
      (adv.polygons.observed ? computeRingCentroid(adv.polygons.observed) : null) ??
      adv.coordinates;

    if (centroid) {
      labelFeatures.push({
        type: "Feature",
        properties: {
          id: adv.id,
          volcanoName: adv.volcanoName,
          labelText: `Abu ${shortVolcano} · ${adv.flightLevel}${movPart}${
            horizonLabel && fcPoly ? ` (${horizonLabel})` : ""
          }`,
        },
        geometry: {
          type: "Point",
          coordinates: centroid,
        },
      });
    }
  }

  return {
    observed: {
      type: "FeatureCollection",
      features: observedFeatures,
    },
    forecast: {
      type: "FeatureCollection",
      features: forecastFeatures,
    },
    labels: {
      type: "FeatureCollection",
      features: labelFeatures,
    },
    activeCount: observedFeatures.length,
  };
}

/**
 * Membangun GeoJSON titik Gunung Api Aktif PVMBG (Level II Waspada s.d. Level IV Awas)
 * untuk ditampilkan sebagai pin taktis di peta radar nasional/DIY.
 */
export function buildActiveVolcanoesGeoJson(
  volcanoes: readonly PvmbgVolcanoEntry[],
  minLevel: 1 | 2 | 3 | 4 = 2
): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: volcanoes
      .filter((v) => v.levelNumber >= minLevel)
      .map((v) => ({
        type: "Feature",
        properties: {
          id: v.id,
          name: v.name,
          shortName: v.name.replace(/^Gunung\s+/i, ""),
          provinceName: v.provinceName,
          levelNumber: v.levelNumber,
          activityLevel: v.activityLevel,
          dangerRadiusKm: v.dangerRadiusKm,
          dataOrigin: v.dataOrigin,
          releasedAt: v.releasedAt,
          pinIcon: v.levelNumber >= 3 ? "vpin-high" : "vpin-mid",
        },
        geometry: {
          type: "Point",
          coordinates: v.coordinates,
        },
      })),
  };
}
