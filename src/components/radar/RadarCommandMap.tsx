"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type {
  Feature,
  FeatureCollection,
  LineString,
  MultiPolygon,
  Point,
  Polygon,
} from "geojson";
import {
  Building2,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  Droplets,
  Flame,
  Globe2,
  Layers,
  LocateFixed,
  MapPin,
  Mountain,
  Pause,
  Play,
  RefreshCw,
  Satellite,
  Thermometer,
  Waves,
  WifiOff,
  Wind,
  X,
  Zap,
} from "lucide-react";
import {
  isLiveFetchAllowed,
  useOptionalAppMode,
  type GlobalAppMode,
} from "@/contexts/AppModeContext";
import { RAINVIEWER_TILE_SIZE, type LiveRadarResponse } from "@/lib/live/radar";
import {
  NASA_IMERG_GIBS_TEMPLATE,
  NASA_IMERG_LEGEND_LABEL,
  SMOOTH_IMERG_DEFAULT_OPACITY,
  SMOOTH_IMERG_FADE_DURATION_MS,
  SMOOTH_IMERG_LAYER_ID,
  SMOOTH_IMERG_MAX_ZOOM,
  SMOOTH_IMERG_SOURCE_ID,
  SMOOTH_TILE_SIZE,
  buildSmoothImergTileTemplate,
  registerSmoothImergProtocol,
} from "@/lib/map/smoothTileProtocol";
import type { IncidentRecord, IncidentRegionScope } from "@/lib/types/incident";
import type { AumAssetRow } from "@/db/schema";
import { liveImpactHeadline, mapImpactSuffix } from "@/lib/live/impact/impactHeadline";
import {
  HAZARD_LABELS_ID,
  SEVERITY_BADGE_MAP,
  estimateIncidentQuickIntel,
  getTrustTierVisualMeta,
  isUnverifiedTier3,
} from "@/lib/radar/commandHelpers";
import type { HazardType } from "@/lib/types/incident";
import {
  buildSimulationWeatherForecast,
  type WeatherForecastPayload,
} from "@/lib/radar/weatherForecast";
import { WindStreamCanvas } from "@/components/radar/WindStreamCanvas";
import { MapLegend } from "@/components/map/MapLegend";
import { MapSearchBox } from "@/components/map/MapSearchBox";
import { IspuFloatingPanel } from "@/components/map/IspuFloatingPanel";
import {
  LIVE_TRUST_TIER_MAP_STYLE,
  MAP_BOUNDARY_AND_ASSET_STYLE,
  RADAR_PRECIP_LEGEND,
  SIMULATION_HAZARD_MAP_STYLE,
  VAAC_ASH_LEGEND_STYLE,
} from "@/lib/map/legend-config";
import { buildArcPulsePointsGeoJson } from "@/lib/map/logisticArcs";
import {
  buildLocalMapSearchIndex,
  type LocalSearchItem,
} from "@/lib/map/localSearchIndex";
import {
  findNearestActiveIncident,
  requestBrowserGpsPosition,
  type NearestIncidentSafetyReport,
} from "@/lib/map/gpsDistance";
import {
  NATIONAL_CLUSTER_CONFIG,
  buildActiveVolcanoesGeoJson,
  buildVaacAshGeoJson,
  toggleExclusiveMapPopover,
  type ActiveMapPopover,
  type VaacForecastHorizon,
} from "@/lib/map/mapUpgrades";
import {
  PVMBG_VOLCANO_CATALOG,
  type PvmbgVolcanoEntry,
} from "@/lib/constants/volcanoes";
import type { DarwinVaacAdvisoryRecord } from "@/lib/live/darwinVaacSource";
import {
  attachMapTileErrorFallback,
  getKeylessMapStyle,
  getKeylessRasterTileConfig,
  removeBasemapRasterLayers,
} from "@/lib/map/basemapStyles";

export const DIY_DEFAULT_CENTER: [number, number] = [110.3695, -7.8014];
export const DIY_DEFAULT_ZOOM = 9.6;
export const DIY_FOCUS_ZOOM = 9.8;
export const INDONESIA_CENTER: [number, number] = [117.5, -2.5];
export const INDONESIA_ZOOM = 4.8;

const SMOOTH_IMERG_TILE_URL = buildSmoothImergTileTemplate(
  NASA_IMERG_GIBS_TEMPLATE
);

export type RadarBasemapMode = "satellite" | "dark" | "osm" | "topo" | "offline";

export const RADAR_ATTRIBUTION_TEXT =
  "© Esri Satellite · OpenStreetMap contributors · RainViewer · NASA GIBS · Open-Meteo · Batas Kemendagri DIY (MIT)";

export interface SelectedIncidentMapIntel {
  incidentId: string;
  totalVolunteers?: number;
  poskorCount?: number;
  posyanCount?: number;
  waterLitersPerDay?: number;
  proposedClass?: "PANTAU" | "C" | "B" | "A";
  rasioDaerahPct?: number;
  rasioWilayahPct?: number;
  unknownUnitCount?: number;
  topQrdUnitName?: string;
  topQrdEtaMin?: number;
}

interface EnrichedRegionApiResponse {
  ok: boolean;
  province?: FeatureCollection<Polygon>;
  kabupatenBoundaries?: FeatureCollection<Polygon>;
  kapanewonBoundaries?: FeatureCollection<Polygon>;
  kalurahanBoundaries?: FeatureCollection<Polygon>;
  rivers7?: FeatureCollection<LineString>;
  admin: FeatureCollection<Polygon>;
  rivers: FeatureCollection<LineString>;
  aumAssets: AumAssetRow[];
}

export interface RadarCommandMapProps {
  mode?: GlobalAppMode;
  incidents?: IncidentRecord[];
  selectedIncidentId?: string | null;
  onSelectIncident?: (incident: IncidentRecord) => void;
  qrdRouteGeoJson?: FeatureCollection<LineString> | null;
  simClockHhmm?: string;
  heightClassName?: string;
  showFloatingControls?: boolean;
  flyToTarget?: { lng: number; lat: number; zoom?: number; seq: number } | null;
  initialCenter?: [number, number];
  initialZoom?: number;
  topLeftExtraSlot?: React.ReactNode;
  simTimelineExtraSlot?: React.ReactNode;
  rightDrawerOpen?: boolean;
  onKalurahanCentersReady?: (centers: Record<string, [number, number]>) => void;
  regionScope?: IncidentRegionScope;
  onRegionScopeChange?: (scope: IncidentRegionScope) => void;
  selectedIncidentIntel?: SelectedIncidentMapIntel | null;
  onQuickActionFromMap?: (action: "dampak" | "kebutuhan" | "kelas" | "qrd") => void;
  defaultBasemapMode?: RadarBasemapMode;
  showLegend?: boolean;
  showWindDefault?: boolean;
  showRadarDefault?: boolean;
  vaacAdvisories?: DarwinVaacAdvisoryRecord[];
  volcanoCatalog?: readonly PvmbgVolcanoEntry[];
}

interface HoverKalurahanInfo {
  name: string;
  kapanewon: string;
  kabupaten: string;
  population: number;
  river: string;
  x: number;
  y: number;
}

interface HoverIncidentInfo {
  incident: IncidentRecord;
  x: number;
  y: number;
}

interface HoverClusterInfo {
  pointCount: number;
  x: number;
  y: number;
}

interface HoverVolcanoInfo {
  volcano: PvmbgVolcanoEntry;
  x: number;
  y: number;
}

interface HoverVaacInfo {
  volcanoName: string;
  flightLevel: string;
  movementText: string;
  advisoryNumber: string;
  layerKind: string;
  x: number;
  y: number;
}

function makeCirclePoly(
  center: [number, number],
  radiusLng: number,
  radiusLat: number,
  steps = 20
): Polygon {
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    ring.push([
      Number((center[0] + Math.cos(angle) * radiusLng).toFixed(5)),
      Number((center[1] + Math.sin(angle) * radiusLat).toFixed(5)),
    ]);
  }
  return { type: "Polygon", coordinates: [ring] };
}

function buildSimulatedRainCells(pulsePhase: number): FeatureCollection<Polygon> {
  const drift = Math.sin(pulsePhase * 0.9) * 0.012;
  const scale = 1 + Math.cos(pulsePhase * 0.7) * 0.08;

  const cells: Array<{
    id: string;
    name: string;
    mmPerHour: number;
    level: "hijau" | "kuning" | "oranye" | "merah";
    center: [number, number];
    rx: number;
    ry: number;
  }> = [
    {
      id: "sim-rain-merapi-outer",
      name: "Sel Hujan Lereng Merapi (Luar)",
      mmPerHour: 18,
      level: "hijau",
      center: [110.435 + drift, -7.615],
      rx: 0.095 * scale,
      ry: 0.072 * scale,
    },
    {
      id: "sim-rain-merapi-mid",
      name: "Sel Hujan Kali Gendol–Boyong (Sedang-Lebat)",
      mmPerHour: 32,
      level: "kuning",
      center: [110.442 + drift, -7.605],
      rx: 0.062 * scale,
      ry: 0.048 * scale,
    },
    {
      id: "sim-rain-merapi-core",
      name: "Inti Badai Puncak Merapi (44 mm/jam · SIMULASI)",
      mmPerHour: 44,
      level: "merah",
      center: [110.448 + drift * 0.6, -7.59],
      rx: 0.032 * scale,
      ry: 0.025 * scale,
    },
    {
      id: "sim-rain-code",
      name: "Sel Hujan Koridor Kali Code (36 mm/jam · SIMULASI)",
      mmPerHour: 36,
      level: "oranye",
      center: [110.372 - drift * 0.5, -7.785],
      rx: 0.042 * scale,
      ry: 0.055 * scale,
    },
    {
      id: "sim-rain-opak",
      name: "Sel Hujan DAS Opak–Oyo Bantul (41 mm/jam · SIMULASI)",
      mmPerHour: 41,
      level: "oranye",
      center: [110.375 + drift * 0.4, -7.945],
      rx: 0.07 * scale,
      ry: 0.052 * scale,
    },
  ];

  return {
    type: "FeatureCollection",
    features: cells.map((c) => ({
      type: "Feature",
      id: c.id,
      properties: {
        id: c.id,
        name: c.name,
        mmPerHour: c.mmPerHour,
        level: c.level,
        dataStatus: "ZONA SIMULASI · MODEL KONSEPTUAL",
      },
      geometry: makeCirclePoly(c.center, c.rx, c.ry),
    })),
  };
}

function buildCentroidPoints(
  fc: FeatureCollection<Polygon> | null
): FeatureCollection<Point> {
  if (!fc) {
    return { type: "FeatureCollection", features: [] };
  }
  const features: Feature<Point>[] = [];
  for (const f of fc.features) {
    const rawCenter = f.properties?.center;
    let center: [number, number] | null = null;
    if (
      Array.isArray(rawCenter) &&
      rawCenter.length === 2 &&
      typeof rawCenter[0] === "number" &&
      typeof rawCenter[1] === "number"
    ) {
      center = [rawCenter[0], rawCenter[1]];
    } else if (f.geometry.type === "Polygon" && f.geometry.coordinates[0]?.length) {
      const ring = f.geometry.coordinates[0];
      let sumLng = 0;
      let sumLat = 0;
      for (const pt of ring) {
        sumLng += pt[0];
        sumLat += pt[1];
      }
      center = [sumLng / ring.length, sumLat / ring.length];
    }
    if (!center) continue;
    features.push({
      type: "Feature",
      id: f.id,
      properties: { ...f.properties },
      geometry: { type: "Point", coordinates: center },
    });
  }
  return { type: "FeatureCollection", features };
}

function buildAumPoints(assets: readonly AumAssetRow[]): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: assets.map((a) => ({
      type: "Feature",
      id: a.id,
      properties: {
        id: a.id,
        name: a.name,
        category: a.category,
        kabupaten: a.kabupaten,
        kapanewon: a.kapanewon,
        kalurahan: a.kalurahan,
        capacityStatus: a.capacityStatus,
      },
      geometry: { type: "Point", coordinates: [a.lng, a.lat] },
    })),
  };
}

function buildIncidentPolygons(
  incidents: readonly IncidentRecord[],
  selectedId: string | null
): FeatureCollection<Polygon | MultiPolygon> {
  return {
    type: "FeatureCollection",
    features: incidents
      .filter((inc) => !isUnverifiedTier3(inc))
      .map((inc) => ({
        type: "Feature",
        id: inc.id,
        properties: {
          id: inc.id,
          title: inc.title,
          hazard: inc.hazard,
          severity: inc.severity,
          sourceType: inc.sourceType,
          selected: inc.id === selectedId ? 1 : 0,
        },
        geometry: inc.polygonGeoJson.geometry,
      })),
  };
}

const ALL_12_HAZARDS_FOR_SPRITES: readonly HazardType[] = [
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

function createTier3DashedRingImageData(): ImageData | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Isi transparan abu lembut
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(100, 116, 139, 0.16)";
  ctx.fill();

  // Lingkaran putus-putus putih sebagai kontras satelit
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 25, 0, Math.PI * 2);
  ctx.setLineDash([7, 5]);
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
  ctx.stroke();

  // Lingkaran putus-putus slate tegas di atasnya
  ctx.beginPath();
  ctx.arc(cx, cy, 25, 0, Math.PI * 2);
  ctx.setLineDash([7, 5]);
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = "#475569";
  ctx.stroke();
  ctx.restore();

  return ctx.getImageData(0, 0, size, size);
}

type TacticalPinTone =
  | "critical"
  | "siaga"
  | "authority"
  | "confirmed"
  | "unverified"
  | "monitoring";

const ALL_TACTICAL_PIN_TONES: readonly TacticalPinTone[] = [
  "critical",
  "siaga",
  "authority",
  "confirmed",
  "unverified",
  "monitoring",
];

function drawHazardGlyphInPin(
  ctx: CanvasRenderingContext2D,
  hazard: HazardType,
  cx: number,
  cy: number,
  scale = 0.62
): void {
  ctx.save();
  ctx.translate(cx - 24 * scale, cy - 24 * scale);
  ctx.scale(scale, scale);
  ctx.strokeStyle = "#ffffff";
  ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (hazard) {
    case "gempa":
    case "likuifaksi": {
      ctx.beginPath();
      ctx.moveTo(7, 25);
      ctx.lineTo(14, 25);
      ctx.lineTo(19, 12);
      ctx.lineTo(25, 36);
      ctx.lineTo(31, 16);
      ctx.lineTo(35, 25);
      ctx.lineTo(41, 25);
      ctx.stroke();
      break;
    }
    case "tsunami":
    case "gelombang_ekstrem": {
      ctx.beginPath();
      ctx.moveTo(8, 31);
      ctx.quadraticCurveTo(18, 11, 31, 15);
      ctx.quadraticCurveTo(23, 21, 27, 26);
      ctx.quadraticCurveTo(33, 28, 40, 31);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(8, 36);
      ctx.lineTo(40, 36);
      ctx.stroke();
      break;
    }
    case "erupsi": {
      // Gunung api + kawah + awan abu
      ctx.beginPath();
      ctx.moveTo(9, 37);
      ctx.lineTo(19, 18);
      ctx.lineTo(29, 18);
      ctx.lineTo(39, 37);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(24, 11, 4, 0, Math.PI * 2);
      ctx.arc(19, 13, 2.8, 0, Math.PI * 2);
      ctx.arc(29, 13, 2.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "karhutla": {
      ctx.beginPath();
      ctx.moveTo(24, 9);
      ctx.quadraticCurveTo(36, 20, 33, 31);
      ctx.quadraticCurveTo(29, 38, 24, 38);
      ctx.quadraticCurveTo(16, 38, 15, 30);
      ctx.quadraticCurveTo(14, 21, 24, 9);
      ctx.fill();
      break;
    }
    case "cuaca_ekstrem": {
      ctx.beginPath();
      ctx.moveTo(27, 8);
      ctx.lineTo(14, 25);
      ctx.lineTo(24, 25);
      ctx.lineTo(19, 40);
      ctx.lineTo(35, 21);
      ctx.lineTo(25, 21);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "kekeringan": {
      ctx.beginPath();
      ctx.arc(24, 24, 7, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(24 + Math.cos(a) * 11, 24 + Math.sin(a) * 11);
        ctx.lineTo(24 + Math.cos(a) * 15.5, 24 + Math.sin(a) * 15.5);
        ctx.stroke();
      }
      break;
    }
    case "longsor": {
      ctx.beginPath();
      ctx.moveTo(9, 14);
      ctx.lineTo(22, 14);
      ctx.lineTo(37, 36);
      ctx.lineTo(9, 36);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(31, 19, 3.2, 0, Math.PI * 2);
      ctx.arc(37, 26, 2.7, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default: {
      // Banjir / Banjir Bandang / Lahar Dingin
      ctx.beginPath();
      ctx.moveTo(24, 9);
      ctx.quadraticCurveTo(36, 23, 33, 30);
      ctx.arc(24, 29, 9.2, 0, Math.PI, false);
      ctx.quadraticCurveTo(12, 23, 24, 9);
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

function drawTeardropBody(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  fillTop: string,
  fillBottom: string,
  borderColor: string,
  dashed = false
): { cx: number; cy: number } {
  const cx = w / 2;
  const cy = 28;
  const r = 21;
  const tipY = h - 5;

  // Drop shadow lembut di dasar ujung pin
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, tipY + 1, 10, 3.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(2, 6, 23, 0.45)";
  ctx.fill();
  ctx.restore();

  // Bentuk Teardrop modern ala Disaster Radar Tactical Pin
  const grad = ctx.createLinearGradient(cx, cy - r, cx, tipY);
  grad.addColorStop(0, fillTop);
  grad.addColorStop(1, fillBottom);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.82, Math.PI * 0.18, false);
  ctx.quadraticCurveTo(cx + r * 0.92, cy + r * 0.95, cx, tipY);
  ctx.quadraticCurveTo(cx - r * 0.92, cy + r * 0.95, cx + Math.cos(Math.PI * 0.82) * r, cy + Math.sin(Math.PI * 0.82) * r);
  ctx.closePath();

  ctx.fillStyle = grad;
  ctx.fill();

  ctx.lineWidth = dashed ? 2.4 : 2.8;
  ctx.strokeStyle = borderColor;
  if (dashed) {
    ctx.setLineDash([5, 3.5]);
  }
  ctx.stroke();

  // Ring dalam halus untuk efek glass/taktis
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(cx, cy, r - 4.5, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  return { cx, cy };
}

function createTacticalTeardropPinImageData(
  tone: TacticalPinTone,
  hazard: HazardType
): ImageData | null {
  if (typeof document === "undefined") return null;
  const w = 64;
  const h = 76;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);

  const palette: Record<
    TacticalPinTone,
    { top: string; bottom: string; border: string; dashed?: boolean }
  > = {
    critical: { top: "#f97316", bottom: "#dc2626", border: "#ffffff" },
    siaga: { top: "#f59e0b", bottom: "#c2410c", border: "#ffffff" },
    authority: { top: "#0f172a", bottom: "#064e3b", border: "#34d399" },
    confirmed: { top: "#d97706", bottom: "#92400e", border: "#fef3c7" },
    unverified: { top: "#475569", bottom: "#1e293b", border: "#cbd5e1", dashed: true },
    monitoring: { top: "#475569", bottom: "#334155", border: "#94a3b8" },
  };

  const p = palette[tone] ?? palette.authority;
  const { cx, cy } = drawTeardropBody(
    ctx,
    w,
    h,
    p.top,
    p.bottom,
    p.border,
    Boolean(p.dashed)
  );
  drawHazardGlyphInPin(ctx, hazard, cx, cy, 0.62);

  return ctx.getImageData(0, 0, w, h);
}

function createVolcanoPinImageData(elevatedHigh: boolean): ImageData | null {
  if (typeof document === "undefined") return null;
  const w = 60;
  const h = 72;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);

  const { cx, cy } = elevatedHigh
    ? drawTeardropBody(ctx, w, h, "#f97316", "#b91c1c", "#fef08a")
    : drawTeardropBody(ctx, w, h, "#1e293b", "#0f172a", "#cbd5e1");

  drawHazardGlyphInPin(ctx, "erupsi", cx, cy, 0.58);
  return ctx.getImageData(0, 0, w, h);
}

function createTier1HazardGlyphImageData(hazard: HazardType): ImageData | null {
  return createTacticalTeardropPinImageData("authority", hazard);
}

function registerTrustTierMapSprites(map: maplibregl.Map): void {
  if (!map.hasImage("tier3-dashed-ring")) {
    const dashed = createTier3DashedRingImageData();
    if (dashed) {
      map.addImage("tier3-dashed-ring", dashed, { pixelRatio: 2 });
    }
  }
  if (!map.hasImage("vpin-high")) {
    const vHigh = createVolcanoPinImageData(true);
    if (vHigh) map.addImage("vpin-high", vHigh, { pixelRatio: 2 });
  }
  if (!map.hasImage("vpin-mid")) {
    const vMid = createVolcanoPinImageData(false);
    if (vMid) map.addImage("vpin-mid", vMid, { pixelRatio: 2 });
  }
  for (const h of ALL_12_HAZARDS_FOR_SPRITES) {
    const legacyId = `tier1-icon-${h}`;
    if (!map.hasImage(legacyId)) {
      const glyph = createTier1HazardGlyphImageData(h);
      if (glyph) map.addImage(legacyId, glyph, { pixelRatio: 2 });
    }
    for (const tone of ALL_TACTICAL_PIN_TONES) {
      const tId = `tpin-${tone}-${h}`;
      if (!map.hasImage(tId)) {
        const pin = createTacticalTeardropPinImageData(tone, h);
        if (pin) map.addImage(tId, pin, { pixelRatio: 2 });
      }
    }
  }
}

function resolveTacticalPinTone(inc: IncidentRecord): TacticalPinTone {
  const lc = inc.mode === "live" ? (inc.lifecycleStatus ?? "AKTIF_TERKONFIRMASI") : "AKTIF_TERKONFIRMASI";
  if (lc === "PEMANTAUAN_LANJUTAN") return "monitoring";
  const tier = inc.mode === "live" ? (inc.trustTier ?? "TIER_3_PERLU_VERIFIKASI") : "SIMULASI";
  if (tier === "TIER_3_PERLU_VERIFIKASI") return "unverified";
  if (tier === "TIER_2_TERKONFIRMASI") return "confirmed";
  if (inc.severity === "awas" || inc.hazard === "erupsi" || inc.sourceType === "VAAC") {
    return "critical";
  }
  if (inc.severity === "siaga") return "siaga";
  return "authority";
}

function buildIncidentPoints(
  incidents: readonly IncidentRecord[],
  selectedId: string | null
): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: incidents.map((inc) => {
      const trustTier =
        inc.mode === "live"
          ? (inc.trustTier ?? "TIER_3_PERLU_VERIFIKASI")
          : "SIMULASI";
      const lifecycleStatus =
        inc.mode === "live"
          ? (inc.lifecycleStatus ?? "AKTIF_TERKONFIRMASI")
          : "AKTIF_TERKONFIRMASI";
      const corroboratingCount = Math.max(
        1,
        inc.corroboratingSources?.length ?? 1
      );
      const pinTone = resolveTacticalPinTone(inc);
      const tacticalPinIcon = `tpin-${pinTone}-${inc.hazard}`;
      const mapLabel =
        lifecycleStatus === "PEMANTAUAN_LANJUTAN"
          ? `[Pantauan] ${HAZARD_LABELS_ID[inc.hazard]} · Menunggu Konfirmasi`
          : trustTier === "TIER_2_TERKONFIRMASI"
            ? `${HAZARD_LABELS_ID[inc.hazard]} · ${corroboratingCount} sumber`
            : trustTier === "TIER_1_OTORITAS"
              ? `[T1] ${HAZARD_LABELS_ID[inc.hazard]} · ${mapImpactSuffix(inc)}`
              : trustTier === "TIER_3_PERLU_VERIFIKASI"
                ? `[T3] ${HAZARD_LABELS_ID[inc.hazard]} · Perlu Verifikasi`
                : `${HAZARD_LABELS_ID[inc.hazard]} · ${mapImpactSuffix(inc)}`;

      return {
        type: "Feature",
        id: inc.id,
        properties: {
          id: inc.id,
          title: inc.title,
          mode: inc.mode,
          hazard: inc.hazard,
          severity: inc.severity,
          sourceType: inc.sourceType,
          trustTier,
          lifecycleStatus,
          corroboratingCount,
          tier2CountText: String(corroboratingCount),
          tier1Icon: tacticalPinIcon,
          tacticalPinIcon,
          mapLabel,
          selected: inc.id === selectedId ? 1 : 0,
        },
        geometry: {
          type: "Point",
          coordinates: inc.coordinates,
        },
      };
    }),
  };
}

const EMPTY_POLYS: FeatureCollection<Polygon | MultiPolygon> = {
  type: "FeatureCollection",
  features: [],
};
const EMPTY_LINES: FeatureCollection<LineString> = {
  type: "FeatureCollection",
  features: [],
};
const EMPTY_POINTS: FeatureCollection<Point> = {
  type: "FeatureCollection",
  features: [],
};

export function RadarCommandMap({
  mode: modeProp,
  incidents = [],
  selectedIncidentId = null,
  onSelectIncident,
  qrdRouteGeoJson = null,
  simClockHhmm = "09:00",
  heightClassName = "h-[540px]",
  showFloatingControls = true,
  flyToTarget = null,
  initialCenter = DIY_DEFAULT_CENTER,
  initialZoom = DIY_DEFAULT_ZOOM,
  topLeftExtraSlot = null,
  simTimelineExtraSlot = null,
  rightDrawerOpen = false,
  onKalurahanCentersReady,
  regionScope = "DIY",
  onRegionScopeChange,
  selectedIncidentIntel = null,
  onQuickActionFromMap,
  defaultBasemapMode = "satellite",
  showLegend = true,
  showWindDefault = true,
  showRadarDefault = true,
  vaacAdvisories = [],
  volcanoCatalog = PVMBG_VOLCANO_CATALOG,
}: RadarCommandMapProps) {
  const appModeCtx = useOptionalAppMode();
  const contextMode: GlobalAppMode = appModeCtx?.mode ?? "simulation";
  const isOnline = appModeCtx?.isOnline ?? true;
  const modeHydrated = appModeCtx?.modeHydrated ?? true;
  const activeMode: GlobalAppMode = modeProp ?? contextMode;
  const isLive = activeMode === "live";

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const incidentsRef = useRef<IncidentRecord[]>(incidents);
  incidentsRef.current = incidents;
  const volcanoCatalogRef = useRef<readonly PvmbgVolcanoEntry[]>(volcanoCatalog);
  volcanoCatalogRef.current = volcanoCatalog;
  const vaacAdvisoriesRef = useRef<DarwinVaacAdvisoryRecord[]>(vaacAdvisories);
  vaacAdvisoriesRef.current = vaacAdvisories;
  const selectedIncidentIdRef = useRef<string | null>(selectedIncidentId);
  selectedIncidentIdRef.current = selectedIncidentId;
  const onSelectIncidentRef = useRef(onSelectIncident);
  onSelectIncidentRef.current = onSelectIncident;
  const onKalurahanCentersReadyRef = useRef(onKalurahanCentersReady);
  onKalurahanCentersReadyRef.current = onKalurahanCentersReady;
  const hoveredKalIdRef = useRef<string | number | null>(null);

  const [regionData, setRegionData] = useState<EnrichedRegionApiResponse | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [registeredLayerIds, setRegisteredLayerIds] = useState<string[]>([]);
  const [layersCollapsed, setLayersCollapsed] = useState(false);
  const [webglFallback, setWebglFallback] = useState<string | null>(null);
  const [basemapMode, setBasemapMode] = useState<RadarBasemapMode>(
    defaultBasemapMode
  );
  const basemapModeRef = useRef<RadarBasemapMode>(basemapMode);
  basemapModeRef.current = basemapMode;
  const [currentZoom, setCurrentZoom] = useState<number>(initialZoom);
  const [currentCenter, setCurrentCenter] = useState<[number, number]>(initialCenter);
  const mapInstanceSeqRef = useRef<number>(0);
  const [mapInstanceId, setMapInstanceId] = useState<number>(0);
  const [hoveredKal, setHoveredKal] = useState<HoverKalurahanInfo | null>(null);
  const [hoveredIncident, setHoveredIncident] = useState<HoverIncidentInfo | null>(
    null
  );
  const [hoveredCluster, setHoveredCluster] = useState<HoverClusterInfo | null>(null);
  const [hoveredVolcano, setHoveredVolcano] = useState<HoverVolcanoInfo | null>(null);
  const [hoveredVaac, setHoveredVaac] = useState<HoverVaacInfo | null>(null);
  const [selectedVolcano, setSelectedVolcano] = useState<PvmbgVolcanoEntry | null>(
    null
  );
  const [selectedAnchorPx, setSelectedAnchorPx] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [mapHudDismissedId, setMapHudDismissedId] = useState<string | null>(null);

  // Layer toggles (Zoom Earth-style: Satelit HD, Gelap Command, Radar, Satelit Hujan NASA, Aliran Angin, Batas Wilayah)
  const [showRadar, setShowRadar] = useState(showRadarDefault);
  const [showSatellitePrecip, setShowSatellitePrecip] = useState(false);
  const [showWindFlow, setShowWindFlow] = useState(showWindDefault);
  const [showForecastStrip, setShowForecastStrip] = useState(true);
  const [showKabupaten, setShowKabupaten] = useState(true);
  const [showKalurahan, setShowKalurahan] = useState(true);
  const [showRivers, setShowRivers] = useState(true);
  const [showAum, setShowAum] = useState(true);
  const [showVolcanoes, setShowVolcanoes] = useState(true);
  const [showVaacAsh, setShowVaacAsh] = useState(true);
  const [vaacHorizon, setVaacHorizon] = useState<VaacForecastHorizon>("forecast6h");

  // ANTI-BUG #4: Popover mengambang saling eksklusif (Legenda / ISPU / Search / GPS)
  const [activePopover, setActivePopover] = useState<ActiveMapPopover>("none");

  // Cek Jarak GPS Relawan Opsional (Haversine km, aman di headless / izin ditolak)
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<
    | { ok: true; lat: number; lng: number; report: NearestIncidentSafetyReport }
    | { ok: false; message: string }
    | null
  >(null);

  const clusterActive = isLive && regionScope === "NASIONAL";
  const clusterActiveRef = useRef<boolean>(clusterActive);
  clusterActiveRef.current = clusterActive;

  // Live weather & forecast state (Open-Meteo Live vs Simulasi deterministik)
  const [liveWeather, setLiveWeather] = useState<WeatherForecastPayload | null>(null);
  const [selectedForecastIdx, setSelectedForecastIdx] = useState<number>(0);

  // Live radar state
  const [radarData, setRadarData] = useState<LiveRadarResponse | null>(null);
  const [radarFrameIndex, setRadarFrameIndex] = useState<number>(0);
  const [radarPlaying, setRadarPlaying] = useState<boolean>(true);
  const [radarOpacity, setRadarOpacity] = useState<number>(
    SMOOTH_IMERG_DEFAULT_OPACITY
  );
  const radarOpacityRef = useRef<number>(radarOpacity);
  radarOpacityRef.current = radarOpacity;
  const [simPulsePhase, setSimPulsePhase] = useState<number>(0);

  // 1. Load DIY enriched boundaries & AUM assets (dengan 1x retry ringan untuk ketahanan cold-start)
  useEffect(() => {
    let cancelled = false;
    const loadRegion = async (attempt: number): Promise<void> => {
      try {
        const res = await fetch("/api/v1/region/diy", { cache: "no-store" });
        const payload = res.ok
          ? ((await res.json()) as EnrichedRegionApiResponse)
          : null;
        if (cancelled) return;
        if (payload?.ok) {
          setRegionData(payload);
          return;
        }
        if (attempt < 2) {
          window.setTimeout(() => {
            if (!cancelled) void loadRegion(attempt + 1);
          }, 500);
        }
      } catch {
        if (cancelled) return;
        if (attempt < 2) {
          window.setTimeout(() => {
            if (!cancelled) void loadRegion(attempt + 1);
          }, 500);
        } else {
          setWebglFallback("Gagal memuat paket batas wilayah DIY lokal.");
        }
      }
    };
    void loadRegion(1);
    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Sync offline basemap state with navigator.onLine
  useEffect(() => {
    if (!isOnline) {
      setBasemapMode((prev) => (prev === "dark" ? "dark" : "offline"));
    } else {
      setBasemapMode((prev) =>
        prev === "offline" ? defaultBasemapMode : prev
      );
    }
  }, [isOnline, defaultBasemapMode]);

  // 3. Fetch Live Radar ONLY when mode === 'live' (strict isolation)
  const loadLiveRadar = useCallback(
    async (forceRefresh = false) => {
      if (!isLiveFetchAllowed(activeMode)) {
        setRadarData(null);
        return;
      }
      try {
        const url = forceRefresh
          ? "/api/v1/live/radar?refresh=1"
          : "/api/v1/live/radar";
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) {
          setRadarData({
            status: "offline",
            fetchedAt: new Date().toISOString(),
            host: "https://tilecache.rainviewer.com",
            frames: [],
            cacheTtlSeconds: 300,
          });
          return;
        }
        const body = (await res.json()) as LiveRadarResponse;
        setRadarData(body);
        if (body.frames.length > 0) {
          setRadarFrameIndex(Math.max(0, body.frames.length - 1));
        }
      } catch {
        setRadarData({
          status: "offline",
          fetchedAt: new Date().toISOString(),
          host: "https://tilecache.rainviewer.com",
          frames: [],
          cacheTtlSeconds: 300,
        });
      }
    },
    [activeMode]
  );

  useEffect(() => {
    if (!modeHydrated) return;
    if (!isLive) {
      // Unmount data radar live ketika masuk Mode Simulasi
      setRadarData(null);
      return;
    }
    void loadLiveRadar(false);
  }, [modeHydrated, isLive, loadLiveRadar]);

  const selectedIncidentObj = useMemo<IncidentRecord | null>(
    () => incidents.find((inc) => inc.id === selectedIncidentId) ?? null,
    [incidents, selectedIncidentId]
  );

  const weatherCoords = useMemo<[number, number]>(() => {
    if (selectedIncidentObj) return selectedIncidentObj.coordinates;
    return initialCenter;
  }, [selectedIncidentObj, initialCenter]);

  // 3b. Muat Prakiraan Cuaca & Angin Live (Open-Meteo) HANYA pada Mode Live (isolasi ketat!)
  useEffect(() => {
    if (!modeHydrated) return;
    if (!isLive) {
      setLiveWeather(null);
      setSelectedForecastIdx(0);
      return;
    }
    let cancelled = false;
    const [lng, lat] = weatherCoords;
    fetch(
      `/api/v1/live/weather?lat=${lat.toFixed(3)}&lng=${lng.toFixed(3)}`,
      { cache: "no-store" }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((body: WeatherForecastPayload | null) => {
        if (!cancelled && body?.ok) {
          setLiveWeather(body);
          setSelectedForecastIdx(0);
        }
      })
      .catch(() => {
        // Tetap aman saat luring
      });
    return () => {
      cancelled = true;
    };
  }, [modeHydrated, isLive, weatherCoords]);

  const activeWeather = useMemo<WeatherForecastPayload>(() => {
    if (isLive && liveWeather) return liveWeather;
    return buildSimulationWeatherForecast({
      lat: weatherCoords[1],
      lng: weatherCoords[0],
      simClockHhmm,
      hazard: selectedIncidentObj?.hazard ?? null,
    });
  }, [isLive, liveWeather, weatherCoords, simClockHhmm, selectedIncidentObj?.hazard]);

  const activeForecastPoint = useMemo(() => {
    if (activeWeather.hourly.length === 0) return null;
    const safeIdx = Math.min(selectedForecastIdx, activeWeather.hourly.length - 1);
    return activeWeather.hourly[safeIdx] ?? activeWeather.hourly[0] ?? null;
  }, [activeWeather, selectedForecastIdx]);

  const activeWindDirDeg =
    activeForecastPoint?.windDirDeg ?? activeWeather.current.windDirDeg;
  const activeWindKmh =
    activeForecastPoint?.windKmh ?? activeWeather.current.windKmh;

  // 4. Radar animation loop (Live frames or Simulation rain cells)
  useEffect(() => {
    if (!radarPlaying || !showRadar) return;
    if (isLive) {
      const frameCount = radarData?.frames.length ?? 0;
      if (frameCount <= 1) return;
      const timer = window.setInterval(() => {
        setRadarFrameIndex((prev) => (prev + 1) % frameCount);
      }, 1100);
      return () => window.clearInterval(timer);
    }

    const timer = window.setInterval(() => {
      setSimPulsePhase((prev) => (prev + 1) % 360);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [radarPlaying, showRadar, isLive, radarData]);

  // Derived GeoJSON datasets
  const provinceGeo = useMemo<FeatureCollection<Polygon>>(
    () => regionData?.province ?? { type: "FeatureCollection", features: [] },
    [regionData]
  );
  const kabGeo = useMemo<FeatureCollection<Polygon>>(() => {
    if (regionData?.kabupatenBoundaries) return regionData.kabupatenBoundaries;
    return {
      type: "FeatureCollection",
      features: (regionData?.admin.features ?? []).filter(
        (f) => f.properties?.level === "kabupaten"
      ),
    };
  }, [regionData]);
  const kalGeo = useMemo<FeatureCollection<Polygon>>(() => {
    if (regionData?.kalurahanBoundaries) return regionData.kalurahanBoundaries;
    return {
      type: "FeatureCollection",
      features: (regionData?.admin.features ?? []).filter(
        (f) => f.properties?.level === "kalurahan"
      ),
    };
  }, [regionData]);
  const kapanewonGeo = useMemo<FeatureCollection<Polygon>>(
    () => regionData?.kapanewonBoundaries ?? { type: "FeatureCollection", features: [] },
    [regionData]
  );
  const riversGeo = useMemo<FeatureCollection<LineString>>(
    () => regionData?.rivers7 ?? regionData?.rivers ?? EMPTY_LINES,
    [regionData]
  );
  const aumGeo = useMemo<FeatureCollection<Point>>(
    () => buildAumPoints(regionData?.aumAssets ?? []),
    [regionData]
  );
  const kabLabelsGeo = useMemo(() => buildCentroidPoints(kabGeo), [kabGeo]);
  const kalLabelsGeo = useMemo(() => buildCentroidPoints(kalGeo), [kalGeo]);

  // Indeks pencarian 100% lokal/luring (insiden aktif + 45 gunung api + 38 provinsi + 438+ kalurahan DIY + 20 aset AUM)
  const localSearchIndex = useMemo(() => {
    const kalurahanList = kalLabelsGeo.features
      .filter((f) => f.geometry.type === "Point")
      .map((f) => ({
        name: String(f.properties?.name ?? ""),
        kapanewon: String(f.properties?.kapanewon ?? ""),
        kabupaten: String(f.properties?.kabupaten ?? "DIY"),
        coordinates: [
          f.geometry.coordinates[0],
          f.geometry.coordinates[1],
        ] as [number, number],
      }));

    return buildLocalMapSearchIndex({
      incidents,
      aumAssets: regionData?.aumAssets ?? [],
      kalurahanList,
    });
  }, [incidents, regionData?.aumAssets, kalLabelsGeo]);

  const vaacGeoBundle = useMemo(
    () => buildVaacAshGeoJson(vaacAdvisories, vaacHorizon),
    [vaacAdvisories, vaacHorizon]
  );

  const activeVolcanoesGeo = useMemo(
    () => buildActiveVolcanoesGeoJson(volcanoCatalog, 2),
    [volcanoCatalog]
  );

  useEffect(() => {
    if (kalLabelsGeo.features.length === 0) return;
    const mapCenters: Record<string, [number, number]> = {};
    for (const f of kalLabelsGeo.features) {
      const name = String(f.properties?.name ?? "").trim();
      if (name && f.geometry.type === "Point") {
        mapCenters[name.toLowerCase()] = [
          f.geometry.coordinates[0],
          f.geometry.coordinates[1],
        ];
      }
    }
    onKalurahanCentersReadyRef.current?.(mapCenters);
  }, [kalLabelsGeo]);

  // 5. Initialize MapLibre GL once region data arrives
  useEffect(() => {
    if (!containerRef.current || !regionData) return;

    let webglSupported = false;
    try {
      const testCanvas = document.createElement("canvas");
      const gl =
        testCanvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
        testCanvas.getContext("webgl", { failIfMajorPerformanceCaveat: false });
      webglSupported = gl !== null;
    } catch {
      webglSupported = false;
    }

    if (!webglSupported) {
      setWebglFallback(
        "WebGL tidak tersedia di peramban ini — menampilkan ringkasan spasial DIY luring."
      );
      return;
    }

    const useRasterOnline =
      typeof window !== "undefined" ? window.navigator.onLine : true;
    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:3000";

    const sources: maplibregl.StyleSpecification["sources"] = {
      "diy-province": { type: "geojson", data: provinceGeo },
      "diy-kabupaten": { type: "geojson", data: kabGeo },
      "diy-kabupaten-labels": { type: "geojson", data: kabLabelsGeo },
      "diy-kapanewon": { type: "geojson", data: kapanewonGeo },
      "diy-kalurahan": { type: "geojson", data: kalGeo, promoteId: "code" },
      "diy-kalurahan-labels": { type: "geojson", data: kalLabelsGeo },
      "diy-rivers": { type: "geojson", data: riversGeo },
      "diy-aum": { type: "geojson", data: aumGeo },
      "sim-radar-src": {
        type: "geojson",
        data: buildSimulatedRainCells(0),
      },
      "sim-hazard-src": {
        type: "geojson",
        data: buildIncidentPolygons(incidentsRef.current, selectedIncidentId),
      },
      "incidents-pts-src": {
        type: "geojson",
        data: buildIncidentPoints(incidentsRef.current, selectedIncidentId),
      },
      "incidents-clustered-src": {
        type: "geojson",
        data: buildIncidentPoints(incidentsRef.current, selectedIncidentId),
        ...NATIONAL_CLUSTER_CONFIG,
      },
      "vaac-observed-src": {
        type: "geojson",
        data: vaacGeoBundle.observed,
      },
      "vaac-forecast-src": {
        type: "geojson",
        data: vaacGeoBundle.forecast,
      },
      "vaac-labels-src": {
        type: "geojson",
        data: vaacGeoBundle.labels,
      },
      "pvmbg-volcanoes-src": {
        type: "geojson",
        data: activeVolcanoesGeo,
      },
      "qrd-routes-src": {
        type: "geojson",
        data: qrdRouteGeoJson ?? EMPTY_LINES,
      },
      "qrd-arc-pulses-src": {
        type: "geojson",
        data: qrdRouteGeoJson
          ? buildArcPulsePointsGeoJson(qrdRouteGeoJson, 0)
          : EMPTY_POINTS,
      },
    };

    const layers: maplibregl.LayerSpecification[] = [
      {
        id: "bg-canvas",
        type: "background",
        paint: { "background-color": useRasterOnline ? "#0c1929" : "#e8f4f8" },
      },
    ];

    // Basemap raster daring (Esri Satelit HD / OSM / Topo) ditambahkan asinkron pada efek 9b
    // segera setelah style vektor lokal siap agar inisialisasi MapLibre tidak pernah terblokir CDN eksternal.
    if (!useRasterOnline) {
      setBasemapMode("offline");
    }

    layers.push(
      // Batas Kabupaten Fill (transparan tipis saat online, solid vektor bersih saat offline)
      {
        id: "diy-kabupaten-fill",
        type: "fill",
        source: "diy-kabupaten",
        minzoom: 6,
        paint: {
          "fill-color": [
            "match",
            ["get", "shortName"],
            "Sleman",
            "#bbf7d0",
            "Bantul",
            "#bae6fd",
            "Kota Yogyakarta",
            "#fde68a",
            "Kulon Progo",
            "#ddd6fe",
            "Gunungkidul",
            "#e2e8f0",
            "#cbd5e1",
          ],
          "fill-opacity": useRasterOnline ? 0.08 : 0.72,
        },
      },
      // Layer Simulasi Sel Hujan (tampil hanya di Mode Simulasi)
      {
        id: "sim-radar-cells",
        type: "fill",
        source: "sim-radar-src",
        layout: {
          visibility: activeMode === "simulation" ? "visible" : "none",
        },
        paint: {
          "fill-color": [
            "match",
            ["get", "level"],
            "hijau",
            RADAR_PRECIP_LEGEND.simCellColors.hijau,
            "kuning",
            RADAR_PRECIP_LEGEND.simCellColors.kuning,
            "oranye",
            RADAR_PRECIP_LEGEND.simCellColors.oranye,
            "merah",
            RADAR_PRECIP_LEGEND.simCellColors.merah,
            RADAR_PRECIP_LEGEND.simCellColors.default,
          ],
          "fill-opacity": 0.38,
        },
      },
      // Layer 2.5: Batas Kapanewon/Kemantren (muncul halus saat zoom >= 10.4)
      {
        id: "diy-kapanewon-line",
        type: "line",
        source: "diy-kapanewon",
        paint: {
          "line-color": "#64748b",
          "line-width": 1.1,
          "line-dasharray": MAP_BOUNDARY_AND_ASSET_STYLE.kalurahanDash,
          "line-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            10.2,
            0,
            10.8,
            0.55,
            12.2,
            0.35,
          ],
        },
      },
      // Layer 3: Kalurahan Fill (muncul otomatis saat zoom >= 11.5)
      {
        id: "diy-kalurahan-fill",
        type: "fill",
        source: "diy-kalurahan",
        paint: {
          "fill-color": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            MAP_BOUNDARY_AND_ASSET_STYLE.riverLine,
            "#64748b",
          ],
          "fill-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            11.0,
            0,
            11.8,
            ["case", ["boolean", ["feature-state", "hover"], false], 0.28, 0.05],
          ],
        },
      },
      // Layer 3: Kalurahan Line — garis halus putus-putus (muncul otomatis saat zoom >= 11.5)
      {
        id: "diy-kalurahan-line",
        type: "line",
        source: "diy-kalurahan",
        paint: {
          "line-color": MAP_BOUNDARY_AND_ASSET_STYLE.kalurahanLineLight,
          "line-width": 1,
          "line-dasharray": MAP_BOUNDARY_AND_ASSET_STYLE.kalurahanDash,
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 11.0, 0, 11.8, 0.75],
        },
      },
      // Layer 2: Batas 5 Kabupaten/Kota — garis tegas (selalu terlihat pada zoom >= 7.5)
      {
        id: "diy-kabupaten-line",
        type: "line",
        source: "diy-kabupaten",
        minzoom: 7.5,
        paint: {
          "line-color": MAP_BOUNDARY_AND_ASSET_STYLE.kabupatenLineLight,
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.6, 11, 2.5],
        },
      },
      // Layer 1: Batas Luar Provinsi DIY (merah tegas #dc2626, zoom <= 13)
      {
        id: "diy-province-outline",
        type: "line",
        source: "diy-province",
        maxzoom: 13.5,
        paint: {
          "line-color": MAP_BOUNDARY_AND_ASSET_STYLE.provinceOutline,
          "line-width": 2.5,
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 12.8, 1, 13.4, 0],
        },
      },
      // Layer 7 Sungai Utama DIY
      {
        id: "diy-rivers-line",
        type: "line",
        source: "diy-rivers",
        paint: {
          "line-color": MAP_BOUNDARY_AND_ASSET_STYLE.riverLine,
          "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.8, 13, 3.2],
          "line-opacity": 0.9,
        },
      },
      // Zona Bahaya Insiden / Simulasi
      {
        id: "sim-hazard-zones",
        type: "fill",
        source: "sim-hazard-src",
        paint: {
          "fill-color": [
            "match",
            ["get", "severity"],
            "awas",
            SIMULATION_HAZARD_MAP_STYLE.polygonFill.awas,
            "siaga",
            SIMULATION_HAZARD_MAP_STYLE.polygonFill.siaga,
            "waspada",
            SIMULATION_HAZARD_MAP_STYLE.polygonFill.waspada,
            SIMULATION_HAZARD_MAP_STYLE.polygonFill.default,
          ],
          "fill-opacity": [
            "case",
            ["==", ["get", "selected"], 1],
            0.48,
            0.3,
          ],
        },
      },
      {
        id: "sim-hazard-zones-outline",
        type: "line",
        source: "sim-hazard-src",
        paint: {
          "line-color": [
            "match",
            ["get", "severity"],
            "awas",
            SIMULATION_HAZARD_MAP_STYLE.polygonOutline.awas,
            "siaga",
            SIMULATION_HAZARD_MAP_STYLE.polygonOutline.siaga,
            "waspada",
            SIMULATION_HAZARD_MAP_STYLE.polygonOutline.waspada,
            SIMULATION_HAZARD_MAP_STYLE.polygonOutline.default,
          ],
          "line-width": ["case", ["==", ["get", "selected"], 1], 3, 2],
        },
      },
      // Layer Sebaran Abu Vulkanik Darwin VAAC (Observed oranye-amber transparan + Kerucut Prakiraan +6/+12/+18j + Label Arah)
      {
        id: "vaac-observed-fill",
        type: "fill",
        source: "vaac-observed-src",
        layout: {
          visibility: activeMode === "live" && showVaacAsh ? "visible" : "none",
        },
        paint: {
          "fill-color": "#fb923c",
          "fill-opacity": 0.38,
        },
      },
      {
        id: "vaac-observed-outline",
        type: "line",
        source: "vaac-observed-src",
        layout: {
          visibility: activeMode === "live" && showVaacAsh ? "visible" : "none",
        },
        paint: {
          "line-color": VAAC_ASH_LEGEND_STYLE.observedStroke,
          "line-width": 2.2,
        },
      },
      {
        id: "vaac-forecast-fill",
        type: "fill",
        source: "vaac-forecast-src",
        layout: {
          visibility: activeMode === "live" && showVaacAsh ? "visible" : "none",
        },
        paint: {
          "fill-color": "#fde68a",
          "fill-opacity": 0.26,
        },
      },
      {
        id: "vaac-forecast-line",
        type: "line",
        source: "vaac-forecast-src",
        layout: {
          visibility: activeMode === "live" && showVaacAsh ? "visible" : "none",
        },
        paint: {
          "line-color": VAAC_ASH_LEGEND_STYLE.forecastStroke,
          "line-width": 2.2,
          "line-dasharray": [4, 3],
        },
      },
      {
        id: "vaac-ash-label",
        type: "symbol",
        source: "vaac-labels-src",
        layout: {
          visibility: activeMode === "live" && showVaacAsh ? "visible" : "none",
          "text-field": ["get", "labelText"],
          "text-size": 10.5,
          "text-font": ["Open Sans Bold"],
          "text-allow-overlap": false,
          "text-padding": 4,
        },
        paint: {
          "text-color": "#fef3c7",
          "text-halo-color": "#0f172a",
          "text-halo-width": 2,
        },
      },
      // Layer Gunung Api Aktif PVMBG (Level II Waspada s.d. Level IV Awas)
      {
        id: "pvmbg-volcanoes-pulse",
        type: "circle",
        source: "pvmbg-volcanoes-src",
        filter: [">=", ["get", "levelNumber"], 3],
        layout: {
          visibility: activeMode === "live" && showVolcanoes ? "visible" : "none",
        },
        paint: {
          "circle-radius": 18,
          "circle-color": "#f97316",
          "circle-opacity": 0.22,
          "circle-stroke-width": 1.8,
          "circle-stroke-color": "#fb923c",
          "circle-stroke-opacity": 0.85,
        },
      },
      {
        id: "pvmbg-volcanoes-pin",
        type: "symbol",
        source: "pvmbg-volcanoes-src",
        layout: {
          visibility: activeMode === "live" && showVolcanoes ? "visible" : "none",
          "icon-image": ["get", "pinIcon"],
          "icon-anchor": "bottom",
          "icon-size": [
            "case",
            [">=", ["get", "levelNumber"], 3],
            0.82,
            0.66,
          ],
          "icon-allow-overlap": true,
          "icon-ignore-placement": false,
        },
      },
      // Layer Rute & Arc Logistik QRD Melengkung Beranimasi (#06B6D4 / #10B981)
      {
        id: "qrd-routes-casing",
        type: "line",
        source: "qrd-routes-src",
        paint: {
          "line-color": "#060A13",
          "line-width": 7,
          "line-opacity": 0.72,
          "line-blur": 1.5,
        },
      },
      {
        id: "qrd-routes-layer",
        type: "line",
        source: "qrd-routes-src",
        paint: {
          "line-color": [
            "coalesce",
            ["get", "arcColor"],
            "#06B6D4",
          ],
          "line-width": 3.4,
          "line-dasharray": MAP_BOUNDARY_AND_ASSET_STYLE.qrdRouteDash,
          "line-opacity": 0.95,
        },
      },
      {
        id: "qrd-arc-pulses-layer",
        type: "circle",
        source: "qrd-arc-pulses-src",
        paint: {
          "circle-radius": 5.2,
          "circle-color": "#F8FAFC",
          "circle-stroke-width": 3,
          "circle-stroke-color": [
            "coalesce",
            ["get", "arcColor"],
            "#06B6D4",
          ],
          "circle-opacity": 0.96,
        },
      },
      // Layer Aset AUM & RS PKU
      {
        id: "diy-aum-points",
        type: "circle",
        source: "diy-aum",
        paint: {
          "circle-radius": [
            "match",
            ["get", "category"],
            "rs_pku",
            6.5,
            "universitas",
            6,
            4.5,
          ],
          "circle-color": [
            "match",
            ["get", "category"],
            "rs_pku",
            MAP_BOUNDARY_AND_ASSET_STYLE.rsPkuColor,
            "klinik",
            MAP_BOUNDARY_AND_ASSET_STYLE.klinikColor,
            "universitas",
            MAP_BOUNDARY_AND_ASSET_STYLE.universitasColor,
            "gedung_dakwah",
            MAP_BOUNDARY_AND_ASSET_STYLE.poskorColor,
            MAP_BOUNDARY_AND_ASSET_STYLE.aumDefaultColor,
          ],
          "circle-stroke-width": 1.6,
          "circle-stroke-color": "#ffffff",
        },
      },
      // Pin Insiden Aktif — Visualisasi 3 Lapis Kepercayaan (Live), Pemantauan Lanjutan (Abu-Biru Redup), & Severity (Simulasi)
      {
        id: "incident-monitoring-ring",
        type: "circle",
        source: "incidents-pts-src",
        filter: ["==", ["get", "lifecycleStatus"], "PEMANTAUAN_LANJUTAN"],
        paint: {
          "circle-radius": ["case", ["==", ["get", "selected"], 1], 18, 14],
          "circle-color": "#607d94",
          "circle-opacity": 0.2,
          "circle-stroke-width": 1.8,
          "circle-stroke-color": "#94a3b8",
          "circle-stroke-opacity": 0.85,
        },
      },
      // Cincin Beacon Berkedip untuk Seluruh Titik Kejadian Aktif (Command Center)
      {
        id: "incident-beacon-pulse",
        type: "circle",
        source: "incidents-pts-src",
        filter: [
          "all",
          ["!=", ["get", "lifecycleStatus"], "PEMANTAUAN_LANJUTAN"],
          ["!=", ["get", "trustTier"], "TIER_3_PERLU_VERIFIKASI"],
        ],
        paint: {
          "circle-radius": ["case", ["==", ["get", "selected"], 1], 24, 17],
          "circle-color": [
            "match",
            ["get", "severity"],
            "awas",
            "#F43F5E",
            "siaga",
            "#F59E0B",
            "#06B6D4",
          ],
          "circle-opacity": 0.16,
          "circle-stroke-width": 1.8,
          "circle-stroke-color": [
            "match",
            ["get", "severity"],
            "awas",
            "#F43F5E",
            "siaga",
            "#F59E0B",
            "#10B981",
          ],
          "circle-stroke-opacity": 0.72,
        },
      },
      {
        id: "incident-tier1-pulse",
        type: "circle",
        source: "incidents-pts-src",
        filter: [
          "all",
          ["==", ["get", "trustTier"], "TIER_1_OTORITAS"],
          ["!=", ["get", "lifecycleStatus"], "PEMANTAUAN_LANJUTAN"],
        ],
        paint: {
          "circle-radius": ["case", ["==", ["get", "selected"], 1], 24, 19],
          "circle-color": LIVE_TRUST_TIER_MAP_STYLE.TIER_1_OTORITAS.haloColor,
          "circle-opacity": 0.24,
          "circle-stroke-width": 2,
          "circle-stroke-color":
            LIVE_TRUST_TIER_MAP_STYLE.TIER_1_OTORITAS.pulseStroke,
          "circle-stroke-opacity": 0.72,
        },
      },
      {
        id: "incident-points-halo",
        type: "circle",
        source: "incidents-pts-src",
        paint: {
          "circle-radius": [
            "case",
            ["==", ["get", "lifecycleStatus"], "PEMANTAUAN_LANJUTAN"],
            ["case", ["==", ["get", "selected"], 1], 15, 11],
            [
              "match",
              ["get", "trustTier"],
              "TIER_1_OTORITAS",
              ["case", ["==", ["get", "selected"], 1], 20, 15],
              "TIER_2_TERKONFIRMASI",
              ["case", ["==", ["get", "selected"], 1], 19, 14],
              "TIER_3_PERLU_VERIFIKASI",
              ["case", ["==", ["get", "selected"], 1], 15, 11],
              ["case", ["==", ["get", "selected"], 1], 18, 13],
            ],
          ],
          "circle-color": [
            "case",
            ["==", ["get", "lifecycleStatus"], "PEMANTAUAN_LANJUTAN"],
            "#607d94",
            [
              "match",
              ["get", "trustTier"],
              "TIER_1_OTORITAS",
              LIVE_TRUST_TIER_MAP_STYLE.TIER_1_OTORITAS.haloColor,
              "TIER_2_TERKONFIRMASI",
              LIVE_TRUST_TIER_MAP_STYLE.TIER_2_TERKONFIRMASI.haloColor,
              "TIER_3_PERLU_VERIFIKASI",
              LIVE_TRUST_TIER_MAP_STYLE.TIER_3_PERLU_VERIFIKASI.haloColor,
              [
                "match",
                ["get", "severity"],
                "awas",
                SIMULATION_HAZARD_MAP_STYLE.polygonFill.awas,
                "siaga",
                SIMULATION_HAZARD_MAP_STYLE.polygonFill.siaga,
                SIMULATION_HAZARD_MAP_STYLE.polygonFill.waspada,
              ],
            ],
          ],
          "circle-opacity": [
            "case",
            ["==", ["get", "lifecycleStatus"], "PEMANTAUAN_LANJUTAN"],
            0.18,
            [
              "match",
              ["get", "trustTier"],
              "TIER_3_PERLU_VERIFIKASI",
              0.16,
              0.3,
            ],
          ],
        },
      },
      {
        id: "incident-tier3-dashed",
        type: "symbol",
        source: "incidents-pts-src",
        filter: [
          "all",
          ["==", ["get", "trustTier"], "TIER_3_PERLU_VERIFIKASI"],
          ["!=", ["get", "lifecycleStatus"], "PEMANTAUAN_LANJUTAN"],
        ],
        layout: {
          "icon-image": "tier3-dashed-ring",
          "icon-size": ["case", ["==", ["get", "selected"], 1], 1.18, 0.95],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      },
      {
        id: "incident-points",
        type: "circle",
        source: "incidents-pts-src",
        paint: {
          "circle-radius": ["case", ["==", ["get", "selected"], 1], 5.5, 4.2],
          "circle-color": [
            "case",
            ["==", ["get", "lifecycleStatus"], "PEMANTAUAN_LANJUTAN"],
            "#64748b",
            [
              "match",
              ["get", "severity"],
              "awas",
              "#ef4444",
              "siaga",
              "#f97316",
              "#10b981",
            ],
          ],
          "circle-opacity": 0.95,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      },
      {
        id: "incident-tier1-icon",
        type: "symbol",
        source: "incidents-pts-src",
        layout: {
          "icon-image": ["get", "tacticalPinIcon"],
          "icon-anchor": "bottom",
          "icon-size": ["case", ["==", ["get", "selected"], 1], 1.05, 0.88],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      },
      {
        id: "incident-tier2-count",
        type: "symbol",
        source: "incidents-pts-src",
        filter: [
          "all",
          ["==", ["get", "trustTier"], "TIER_2_TERKONFIRMASI"],
          ["!=", ["get", "lifecycleStatus"], "PEMANTAUAN_LANJUTAN"],
        ],
        layout: {
          "text-field": ["get", "tier2CountText"],
          "text-size": ["case", ["==", ["get", "selected"], 1], 11, 9.5],
          "text-font": ["Open Sans Bold"],
          "text-offset": [1.05, -2.6],
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: {
          "text-color": "#fef3c7",
          "text-halo-color": "#0f172a",
          "text-halo-width": 2,
        },
      },
      // Label Sungai
      {
        id: "diy-rivers-label",
        type: "symbol",
        source: "diy-rivers",
        minzoom: 10,
        layout: {
          "symbol-placement": "line",
          "text-field": ["get", "name"],
          "text-size": 10.5,
          "text-font": ["Open Sans Regular"],
        },
        paint: {
          "text-color": "#0369a1",
          "text-halo-color": "#ffffff",
          "text-halo-width": 1.5,
        },
      },
      // Layer 2 Label: Nama 5 Kabupaten/Kota (halo putih, memudar halus pada zoom >= 13)
      {
        id: "diy-kabupaten-label",
        type: "symbol",
        source: "diy-kabupaten-labels",
        minzoom: 7.5,
        layout: {
          "text-field": ["get", "shortName"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 8, 11, 11, 14],
          "text-font": ["Open Sans Bold"],
          "text-transform": "uppercase",
          "text-letter-spacing": 0.08,
        },
        paint: {
          "text-color": "#0f172a",
          "text-halo-color": "#ffffff",
          "text-halo-width": 2,
          "text-opacity": ["interpolate", ["linear"], ["zoom"], 12.2, 1, 13.0, 0.15],
        },
      },
      // Layer 3 Label: Nama Kalurahan (muncul otomatis saat zoom >= 11.8)
      {
        id: "diy-kalurahan-label",
        type: "symbol",
        source: "diy-kalurahan-labels",
        layout: {
          "text-field": ["get", "name"],
          "text-size": 11,
          "text-font": ["Open Sans Semibold"],
        },
        paint: {
          "text-color": useRasterOnline ? "#f8fafc" : "#334155",
          "text-halo-color": useRasterOnline ? "#0f172a" : "#ffffff",
          "text-halo-width": 1.8,
          "text-opacity": ["interpolate", ["linear"], ["zoom"], 11.8, 0, 12.4, 1],
        },
      },
      // Label Ringkas di Setiap Zona Bencana (Lingkaran A: Jenis + Jiwa Terdampak)
      {
        id: "incident-labels",
        type: "symbol",
        source: "incidents-pts-src",
        layout: {
          "text-field": ["get", "mapLabel"],
          "text-size": ["case", ["==", ["get", "selected"], 1], 11.5, 10],
          "text-font": ["Open Sans Bold"],
          "text-offset": [0, 0.9],
          "text-anchor": "top",
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#ffffff",
          "text-opacity": [
            "case",
            ["==", ["get", "lifecycleStatus"], "PEMANTAUAN_LANJUTAN"],
            0.82,
            1,
          ],
          "text-halo-color": [
            "case",
            ["==", ["get", "lifecycleStatus"], "PEMANTAUAN_LANJUTAN"],
            "#475569",
            [
              "match",
              ["get", "trustTier"],
              "TIER_1_OTORITAS",
              "#065f46",
              "TIER_2_TERKONFIRMASI",
              "#92400e",
              "TIER_3_PERLU_VERIFIKASI",
              "#334155",
              [
                "match",
                ["get", "severity"],
                "awas",
                "#991b1b",
                "siaga",
                "#9a3412",
                "#854d0e",
              ],
            ],
          ],
          "text-halo-width": 2.4,
        },
      },
      // Layer Clustering Native MapLibre Taktis (khusus Mode Live cakupan Seluruh Indonesia)
      {
        id: "incident-clusters-halo",
        type: "circle",
        source: "incidents-clustered-src",
        filter: ["has", "point_count"],
        layout: {
          visibility: clusterActiveRef.current ? "visible" : "none",
        },
        paint: {
          "circle-color": [
            "step",
            ["get", "point_count"],
            "#38bdf8",
            5,
            "#f97316",
            15,
            "#ef4444",
          ],
          "circle-radius": [
            "step",
            ["get", "point_count"],
            24,
            5,
            30,
            15,
            36,
          ],
          "circle-opacity": 0.22,
          "circle-stroke-width": 1.6,
          "circle-stroke-color": [
            "step",
            ["get", "point_count"],
            "#38bdf8",
            5,
            "#fb923c",
            15,
            "#f87171",
          ],
          "circle-stroke-opacity": 0.65,
        },
      },
      {
        id: "incident-clusters",
        type: "circle",
        source: "incidents-clustered-src",
        filter: ["has", "point_count"],
        layout: {
          visibility: clusterActiveRef.current ? "visible" : "none",
        },
        paint: {
          "circle-color": [
            "step",
            ["get", "point_count"],
            "#0f172a",
            5,
            "#7c2d12",
            15,
            "#7f1d1d",
          ],
          "circle-radius": [
            "step",
            ["get", "point_count"],
            17,
            5,
            22,
            15,
            27,
          ],
          "circle-stroke-width": 2.8,
          "circle-stroke-color": [
            "step",
            ["get", "point_count"],
            "#38bdf8",
            5,
            "#fb923c",
            15,
            "#f87171",
          ],
          "circle-opacity": 0.95,
        },
      },
      {
        id: "incident-cluster-count",
        type: "symbol",
        source: "incidents-clustered-src",
        filter: ["has", "point_count"],
        layout: {
          visibility: clusterActiveRef.current ? "visible" : "none",
          "text-field": ["get", "point_count_abbreviated"],
          "text-font": ["Open Sans Bold"],
          "text-size": 12.5,
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": "#f8fafc",
          "text-halo-color": "#020617",
          "text-halo-width": 1.4,
        },
      },
      {
        id: "incident-cluster-unclustered-pulse",
        type: "circle",
        source: "incidents-clustered-src",
        filter: ["!", ["has", "point_count"]],
        layout: {
          visibility: clusterActiveRef.current ? "visible" : "none",
        },
        paint: {
          "circle-radius": ["case", ["==", ["get", "selected"], 1], 24, 17],
          "circle-color": [
            "match",
            ["get", "severity"],
            "awas",
            "#ef4444",
            "siaga",
            "#f97316",
            "#10b981",
          ],
          "circle-opacity": 0.2,
          "circle-stroke-width": 1.6,
          "circle-stroke-color": [
            "match",
            ["get", "severity"],
            "awas",
            "#f87171",
            "siaga",
            "#fb923c",
            "#34d399",
          ],
          "circle-stroke-opacity": 0.72,
        },
      },
      {
        id: "incident-cluster-unclustered",
        type: "circle",
        source: "incidents-clustered-src",
        filter: ["!", ["has", "point_count"]],
        layout: {
          visibility: clusterActiveRef.current ? "visible" : "none",
        },
        paint: {
          "circle-radius": ["case", ["==", ["get", "selected"], 1], 5.5, 4],
          "circle-color": "#ffffff",
          "circle-stroke-width": 2,
          "circle-stroke-color": "#0f172a",
        },
      },
      {
        id: "incident-cluster-unclustered-pin",
        type: "symbol",
        source: "incidents-clustered-src",
        filter: ["!", ["has", "point_count"]],
        layout: {
          visibility: clusterActiveRef.current ? "visible" : "none",
          "icon-image": ["get", "tacticalPinIcon"],
          "icon-anchor": "bottom",
          "icon-size": ["case", ["==", ["get", "selected"], 1], 1.05, 0.88],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      }
    );

    let map: maplibregl.Map | null = null;
    let detachErrorFallback: (() => void) | null = null;
    let satelliteFailed = false;
    let osmFailed = false;
    let topoFailed = false;

    try {
      registerSmoothImergProtocol(maplibregl);

      const initialBgColor =
        basemapModeRef.current === "dark"
          ? "#060A13"
          : useRasterOnline
            ? "#0c1929"
            : "#e8f4f8";

      map = new maplibregl.Map({
        container: containerRef.current,
        center: initialCenter,
        zoom: initialZoom,
        minZoom: 4.5,
        maxZoom: 17,
        attributionControl: false,
        style: getKeylessMapStyle("offline", {
          backgroundColor: initialBgColor,
          glyphs: `${origin}/api/v1/map/glyphs/{fontstack}/{range}.pbf`,
          sources,
          layers,
        }),
      });

      map.addControl(new maplibregl.NavigationControl(), "top-right");

      map.on("styleimagemissing", (ev) => {
        if (!map) return;
        const missingId = ev.id;
        if (missingId === "tier3-dashed-ring") {
          const dashed = createTier3DashedRingImageData();
          if (dashed && !map.hasImage(missingId)) {
            map.addImage(missingId, dashed, { pixelRatio: 2 });
          }
          return;
        }
        if (missingId === "vpin-high" || missingId === "vpin-mid") {
          const vImg = createVolcanoPinImageData(missingId === "vpin-high");
          if (vImg && !map.hasImage(missingId)) {
            map.addImage(missingId, vImg, { pixelRatio: 2 });
          }
          return;
        }
        if (missingId.startsWith("tpin-")) {
          const rest = missingId.slice("tpin-".length);
          const dashIdx = rest.indexOf("-");
          if (dashIdx > 0) {
            const tone = rest.slice(0, dashIdx) as TacticalPinTone;
            const hazard = rest.slice(dashIdx + 1) as HazardType;
            const pin = createTacticalTeardropPinImageData(tone, hazard);
            if (pin && !map.hasImage(missingId)) {
              map.addImage(missingId, pin, { pixelRatio: 2 });
            }
          }
          return;
        }
        if (missingId.startsWith("tier1-icon-")) {
          const hazard = missingId.slice("tier1-icon-".length) as HazardType;
          const glyph = createTier1HazardGlyphImageData(hazard);
          if (glyph && !map.hasImage(missingId)) {
            map.addImage(missingId, glyph, { pixelRatio: 2 });
          }
        }
      });

      let didMarkReady = false;
      const markMapReady = () => {
        if (!map || didMarkReady) return;
        didMarkReady = true;
        registerTrustTierMapSprites(map);
        setMapReady(true);
        try {
          const styleLayers = map.getStyle()?.layers ?? [];
          setRegisteredLayerIds(styleLayers.map((l) => l.id));
        } catch {
          setRegisteredLayerIds([]);
        }
      };

      map.on("style.load", markMapReady);
      map.on("load", markMapReady);

      map.on("zoom", () => {
        if (!map) return;
        setCurrentZoom(Number(map.getZoom().toFixed(1)));
      });

      map.on("moveend", () => {
        if (!map) return;
        const c = map.getCenter();
        setCurrentCenter([Number(c.lng.toFixed(4)), Number(c.lat.toFixed(4))]);
        setCurrentZoom(Number(map.getZoom().toFixed(1)));
      });

      const updateSelectedProjection = () => {
        if (!map) return;
        const selId = selectedIncidentIdRef.current;
        if (!selId) {
          setSelectedAnchorPx(null);
          return;
        }
        const inc = incidentsRef.current.find((i) => i.id === selId);
        if (!inc) {
          setSelectedAnchorPx(null);
          return;
        }
        const pt = map.project(inc.coordinates);
        const container = map.getContainer();
        setSelectedAnchorPx({
          x: pt.x,
          y: pt.y,
          w: container.clientWidth || 1000,
          h: container.clientHeight || 600,
        });
      };

      map.on("move", updateSelectedProjection);
      map.on("resize", updateSelectedProjection);

      // Interaksi hover pada poligon kalurahan saat zoom >= 11.5
      map.on("mousemove", "diy-kalurahan-fill", (e) => {
        if (!map || map.getZoom() < 11.5) {
          setHoveredKal(null);
          return;
        }
        const feat = e.features?.[0];
        if (!feat) return;
        const fid = feat.id;
        if (hoveredKalIdRef.current !== null && hoveredKalIdRef.current !== fid) {
          map.setFeatureState(
            { source: "diy-kalurahan", id: hoveredKalIdRef.current },
            { hover: false }
          );
        }
        if (fid !== undefined && fid !== null) {
          hoveredKalIdRef.current = fid;
          map.setFeatureState(
            { source: "diy-kalurahan", id: fid },
            { hover: true }
          );
        }
        const props = feat.properties ?? {};
        setHoveredKal({
          name: String(props.name ?? ""),
          kapanewon: String(props.kapanewon ?? ""),
          kabupaten: String(props.kabupaten ?? ""),
          population: Number(props.population ?? 0),
          river: String(props.river ?? "-"),
          x: e.point.x,
          y: e.point.y,
        });
      });

      map.on("mouseleave", "diy-kalurahan-fill", () => {
        if (map && hoveredKalIdRef.current !== null) {
          map.setFeatureState(
            { source: "diy-kalurahan", id: hoveredKalIdRef.current },
            { hover: false }
          );
          hoveredKalIdRef.current = null;
        }
        setHoveredKal(null);
      });

      // Klik pin insiden (prioritas utama), klaster nasional, gunung api aktif, awan abu VAAC, atau poligon zona bahaya
      map.on("click", (e: maplibregl.MapMouseEvent) => {
        if (!map) return;
        const pad = 12;
        const hitBox: [[number, number], [number, number]] = [
          [e.point.x - pad, e.point.y - pad],
          [e.point.x + pad, e.point.y + pad],
        ];

        const queryExistingLayers = (layerIds: string[]) => {
          const present = layerIds.filter((id) => Boolean(map?.getLayer(id)));
          if (present.length === 0) return [];
          return map!.queryRenderedFeatures(hitBox, { layers: present });
        };

        let hitIncident: IncidentRecord | undefined;

        // 0. Prioritas klik pin tunggal pada mode klaster nasional
        if (clusterActiveRef.current) {
          const unclusteredHits = queryExistingLayers([
            "incident-cluster-unclustered-pin",
            "incident-cluster-unclustered",
          ]);
          if (unclusteredHits.length > 0) {
            const id = String(unclusteredHits[0].properties?.id ?? "");
            hitIncident = incidentsRef.current.find((inc) => inc.id === id);
          }
        }

        // 0b. Klik klaster nasional -> easeTo ke zoom ekspansi atau buka daun klaster bila bertumpuk pada koordinat sama
        if (!hitIncident && clusterActiveRef.current && map.getLayer("incident-clusters")) {
          const clusterHits = map.queryRenderedFeatures(hitBox, {
            layers: ["incident-clusters"],
          });
          const topCluster = clusterHits[0];
          const clusterId = Number(topCluster?.properties?.cluster_id);
          if (
            topCluster &&
            topCluster.geometry.type === "Point" &&
            Number.isFinite(clusterId)
          ) {
            const clusterSource = map.getSource("incidents-clustered-src") as
              | maplibregl.GeoJSONSource
              | undefined;
            const coords = topCluster.geometry.coordinates as [number, number];
            const openFirstLeaf = () => {
              if (
                clusterSource &&
                typeof clusterSource.getClusterLeaves === "function"
              ) {
                void Promise.resolve(clusterSource.getClusterLeaves(clusterId, 5, 0))
                  .then((leaves) => {
                    const firstId = String(leaves?.[0]?.properties?.id ?? "");
                    const matched = incidentsRef.current.find(
                      (inc) => inc.id === firstId
                    );
                    if (matched) {
                      setSelectedVolcano(null);
                      onSelectIncidentRef.current?.(matched);
                    }
                  })
                  .catch(() => {
                    // Abaikan
                  });
              }
            };

            if (clusterSource && typeof clusterSource.getClusterExpansionZoom === "function") {
              void Promise.resolve(clusterSource.getClusterExpansionZoom(clusterId))
                .then((expansionZoom) => {
                  const curZoom = map?.getZoom() ?? 5;
                  if (
                    expansionZoom === undefined ||
                    expansionZoom >= 12.5 ||
                    curZoom >= 9.0
                  ) {
                    map?.easeTo({
                      center: coords,
                      zoom: Math.max(curZoom, 9.6),
                      duration: 550,
                    });
                    openFirstLeaf();
                  } else {
                    map?.easeTo({
                      center: coords,
                      zoom: Math.min(12.5, Math.max(expansionZoom + 0.5, curZoom + 1.6)),
                      duration: 550,
                    });
                  }
                })
                .catch(() => {
                  map?.easeTo({
                    center: coords,
                    zoom: Math.min(12, map.getZoom() + 2),
                    duration: 550,
                  });
                });
            }
            return;
          }
        }

        // 1. Klik pin individual (Mode DIY Live & Mode Simulasi)
        if (!hitIncident && !clusterActiveRef.current) {
          const pinHits = queryExistingLayers([
            "incident-tier1-icon",
            "incident-points",
          ]);
          if (pinHits.length > 0) {
            let bestDist = Number.POSITIVE_INFINITY;
            for (const f of pinHits) {
              const id = String(f.properties?.id ?? "");
              const candidate = incidentsRef.current.find((inc) => inc.id === id);
              if (!candidate) continue;
              const projected = map.project(candidate.coordinates);
              const d = Math.hypot(projected.x - e.point.x, projected.y - e.point.y);
              if (d < bestDist) {
                bestDist = d;
                hitIncident = candidate;
              }
            }
          }
        }

        if (hitIncident) {
          setSelectedVolcano(null);
          const isNat = (hitIncident.regionScope ?? "DIY") === "NASIONAL";
          map.flyTo({
            center: hitIncident.coordinates,
            zoom: Math.max(map.getZoom(), isNat ? 9.2 : 11.6),
            duration: 750,
          });
          onSelectIncidentRef.current?.(hitIncident);
          return;
        }

        // 2. Klik pin Gunung Api Aktif PVMBG -> tampilkan kartu status gunung api & fokus ke kawah
        const volcanoHits = queryExistingLayers(["pvmbg-volcanoes-pin"]);
        if (volcanoHits.length > 0) {
          const vid = String(volcanoHits[0].properties?.id ?? "");
          const volcano = volcanoCatalogRef.current.find((v) => v.id === vid);
          if (volcano) {
            const shortName = volcano.name.replace(/^Gunung\s+/i, "").toLowerCase();
            const matchingVaacOrErupsi = incidentsRef.current.find(
              (inc) =>
                (inc.hazard === "erupsi" ||
                  inc.sourceType === "VAAC" ||
                  inc.sourceType === "PVMBG") &&
                inc.title.toLowerCase().includes(shortName)
            );
            map.flyTo({
              center: volcano.coordinates,
              zoom: Math.max(map.getZoom(), 9.8),
              duration: 700,
            });
            if (matchingVaacOrErupsi) {
              setSelectedVolcano(null);
              onSelectIncidentRef.current?.(matchingVaacOrErupsi);
            } else {
              setSelectedVolcano(volcano);
            }
            return;
          }
        }

        // 3. Klik poligon Sebaran Abu Vulkanik Darwin VAAC -> buka buletin VAAC terkait
        const vaacHits = queryExistingLayers([
          "vaac-observed-fill",
          "vaac-forecast-fill",
        ]);
        if (vaacHits.length > 0) {
          const vaacId = String(vaacHits[0].properties?.id ?? "");
          const vaacVolcano = String(vaacHits[0].properties?.volcanoName ?? "")
            .replace(/^Gunung\s+/i, "")
            .toLowerCase();
          const matchedVaac = incidentsRef.current.find(
            (inc) =>
              inc.id === vaacId ||
              (inc.sourceType === "VAAC" &&
                vaacVolcano.length > 0 &&
                inc.title.toLowerCase().includes(vaacVolcano))
          );
          if (matchedVaac) {
            setSelectedVolcano(null);
            map.flyTo({
              center: matchedVaac.coordinates,
              zoom: Math.max(map.getZoom(), 8.2),
              duration: 700,
            });
            onSelectIncidentRef.current?.(matchedVaac);
            return;
          }
        }

        // 4. Klik poligon zona bahaya insiden / simulasi
        if (map.getLayer("sim-hazard-zones")) {
          const polyHits = map.queryRenderedFeatures(e.point, {
            layers: ["sim-hazard-zones"],
          });
          if (polyHits.length > 0) {
            const matched = polyHits
              .map((f) =>
                incidentsRef.current.find(
                  (inc) => inc.id === String(f.properties?.id ?? "")
                )
              )
              .filter((x): x is IncidentRecord => Boolean(x));
            matched.sort((a, b) => a.areaKm2 - b.areaKm2);
            hitIncident = matched[0];
          }
        }

        if (hitIncident) {
          setSelectedVolcano(null);
          map.flyTo({
            center: hitIncident.coordinates,
            zoom: Math.max(map.getZoom(), 11.6),
            duration: 750,
          });
          onSelectIncidentRef.current?.(hitIncident);
        } else {
          setSelectedVolcano(null);
        }
      });

      // Hover interaktif penuh pada seluruh pin (DIY & Nasional), klaster, gunung api aktif PVMBG, abu vulkanik VAAC, & zona bahaya
      map.on("mousemove", (e: maplibregl.MapMouseEvent) => {
        if (!map) return;
        const pad = 11;
        const hitBox: [[number, number], [number, number]] = [
          [e.point.x - pad, e.point.y - pad],
          [e.point.x + pad, e.point.y + pad],
        ];

        const queryExistingLayers = (layerIds: string[]) => {
          const present = layerIds.filter((id) => Boolean(map?.getLayer(id)));
          if (present.length === 0) return [];
          return map!.queryRenderedFeatures(hitBox, { layers: present });
        };

        let hoverTarget: IncidentRecord | undefined;

        // 1. Cek pin tunggal pada mode klaster nasional
        if (clusterActiveRef.current) {
          const unclusteredHits = queryExistingLayers([
            "incident-cluster-unclustered-pin",
            "incident-cluster-unclustered",
          ]);
          if (unclusteredHits.length > 0) {
            const id = String(unclusteredHits[0].properties?.id ?? "");
            hoverTarget = incidentsRef.current.find((inc) => inc.id === id);
          }
        }

        // 2. Cek klaster nasional
        if (!hoverTarget && clusterActiveRef.current && map.getLayer("incident-clusters")) {
          const clusterHits = map.queryRenderedFeatures(hitBox, {
            layers: ["incident-clusters"],
          });
          if (clusterHits.length > 0) {
            const count = Number(clusterHits[0].properties?.point_count ?? 0);
            if (count > 0) {
              map.getCanvas().style.cursor = "pointer";
              setHoveredIncident(null);
              setHoveredVolcano(null);
              setHoveredVaac(null);
              setHoveredCluster({
                pointCount: count,
                x: e.point.x,
                y: e.point.y,
              });
              return;
            }
          }
        }

        // 3. Cek pin individual (DIY Live & Simulasi)
        if (!hoverTarget && !clusterActiveRef.current) {
          const pinHits = queryExistingLayers([
            "incident-tier1-icon",
            "incident-points",
          ]);
          if (pinHits.length > 0) {
            let bestDist = Number.POSITIVE_INFINITY;
            for (const f of pinHits) {
              const id = String(f.properties?.id ?? "");
              const candidate = incidentsRef.current.find((inc) => inc.id === id);
              if (!candidate) continue;
              const projected = map.project(candidate.coordinates);
              const d = Math.hypot(projected.x - e.point.x, projected.y - e.point.y);
              if (d < bestDist) {
                bestDist = d;
                hoverTarget = candidate;
              }
            }
          }
        }

        if (hoverTarget) {
          map.getCanvas().style.cursor = "pointer";
          setHoveredCluster(null);
          setHoveredVolcano(null);
          setHoveredVaac(null);
          setHoveredIncident({
            incident: hoverTarget,
            x: e.point.x,
            y: e.point.y,
          });
          return;
        }

        // 4. Cek pin Gunung Api Aktif PVMBG
        const volcanoHits = queryExistingLayers(["pvmbg-volcanoes-pin"]);
        if (volcanoHits.length > 0) {
          const vid = String(volcanoHits[0].properties?.id ?? "");
          const volcano = volcanoCatalogRef.current.find((v) => v.id === vid);
          if (volcano) {
            map.getCanvas().style.cursor = "pointer";
            setHoveredIncident(null);
            setHoveredCluster(null);
            setHoveredVaac(null);
            setHoveredVolcano({
              volcano,
              x: e.point.x,
              y: e.point.y,
            });
            return;
          }
        }

        // 5. Cek poligon Sebaran Abu Vulkanik Darwin VAAC
        const vaacHits = queryExistingLayers([
          "vaac-observed-fill",
          "vaac-forecast-fill",
        ]);
        if (vaacHits.length > 0) {
          const props = vaacHits[0].properties ?? {};
          map.getCanvas().style.cursor = "pointer";
          setHoveredIncident(null);
          setHoveredCluster(null);
          setHoveredVolcano(null);
          setHoveredVaac({
            volcanoName: String(props.volcanoName ?? "Gunung Api"),
            flightLevel: String(props.flightLevel ?? "SFC/FL150"),
            movementText: String(props.movementText ?? ""),
            advisoryNumber: String(props.advisoryNumber ?? "-"),
            layerKind: String(props.layerKind ?? "observed"),
            x: e.point.x,
            y: e.point.y,
          });
          return;
        }

        // 6. Cek poligon zona bahaya insiden / simulasi
        if (map.getLayer("sim-hazard-zones")) {
          const polyHits = map.queryRenderedFeatures(e.point, {
            layers: ["sim-hazard-zones"],
          });
          if (polyHits.length > 0) {
            const matched = polyHits
              .map((f) =>
                incidentsRef.current.find(
                  (inc) => inc.id === String(f.properties?.id ?? "")
                )
              )
              .filter((x): x is IncidentRecord => Boolean(x));
            matched.sort((a, b) => a.areaKm2 - b.areaKm2);
            if (matched[0]) {
              map.getCanvas().style.cursor = "pointer";
              setHoveredCluster(null);
              setHoveredVolcano(null);
              setHoveredVaac(null);
              setHoveredIncident({
                incident: matched[0],
                x: e.point.x,
                y: e.point.y,
              });
              return;
            }
          }
        }

        map.getCanvas().style.cursor = "";
        setHoveredIncident(null);
        setHoveredCluster(null);
        setHoveredVolcano(null);
        setHoveredVaac(null);
      });

      map.getCanvas().addEventListener("mouseleave", () => {
        setHoveredIncident(null);
        setHoveredCluster(null);
        setHoveredVolcano(null);
        setHoveredVaac(null);
      });

      // Auto-fallback bebas API key: bila tile basemap gagal (401/403/404/luring), jatuh halus ke cadangan / offline
      detachErrorFallback = attachMapTileErrorFallback(map, {
        onFallbackToOffline: () => {
          if (!map) return;
          const activeMode = basemapModeRef.current;
          if (activeMode === "dark") {
            try {
              if (map.getLayer("diy-kabupaten-fill")) {
                map.setPaintProperty("diy-kabupaten-fill", "fill-opacity", 0.16);
              }
            } catch {
              // Abaikan
            }
            return;
          }
          if (activeMode === "satellite" && !satelliteFailed) {
            satelliteFailed = true;
            setBasemapMode("osm");
          } else if (activeMode === "osm" && !osmFailed) {
            osmFailed = true;
            setBasemapMode("topo");
          } else if (activeMode === "topo" && !topoFailed) {
            topoFailed = true;
            setBasemapMode("offline");
          } else {
            setBasemapMode("offline");
          }
        },
      });

      mapRef.current = map;
      mapInstanceSeqRef.current += 1;
      setMapInstanceId(mapInstanceSeqRef.current);
      setWebglFallback(null);
    } catch {
      setWebglFallback(
        "WebGL tidak tersedia di peramban ini — menampilkan ringkasan spasial DIY luring."
      );
    }

    return () => {
      detachErrorFallback?.();
      setMapReady(false);
      if (map) {
        map.remove();
      }
      mapRef.current = null;
    };
    // Inisialisasi ulang hanya ketika paket wilayah dasar berubah
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionData]);

  // 6. Sinkronisasi layer Live RainViewer HD 512px vs Simulasi sel hujan
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const syncRegisteredLayers = () => {
      try {
        const styleLayers = map.getStyle()?.layers ?? [];
        setRegisteredLayerIds(styleLayers.map((l) => l.id));
      } catch {
        // Abaikan bila gaya sedang dibongkar
      }
    };

    const removeLiveRadar = () => {
      try {
        if (map.getLayer("live-radar-layer")) {
          map.removeLayer("live-radar-layer");
        }
        if (map.getSource("live-radar-source")) {
          map.removeSource("live-radar-source");
        }
      } catch {
        // Abaikan
      }
    };

    if (!isLive || !showRadar || !radarData || radarData.frames.length === 0) {
      removeLiveRadar();
    } else {
      const safeIndex = Math.min(radarFrameIndex, radarData.frames.length - 1);
      const activeFrame = radarData.frames[safeIndex];
      if (activeFrame) {
        removeLiveRadar();
        try {
          map.addSource("live-radar-source", {
            type: "raster",
            tiles: [activeFrame.tileUrl],
            tileSize: RAINVIEWER_TILE_SIZE,
            maxzoom: 7,
          });
          const beforeLayer = map.getLayer("diy-kabupaten-fill")
            ? "diy-kabupaten-fill"
            : undefined;
          map.addLayer(
            {
              id: "live-radar-layer",
              type: "raster",
              source: "live-radar-source",
              paint: {
                "raster-opacity": radarOpacityRef.current,
                "raster-fade-duration": 0,
                "raster-resampling": "linear",
              },
            },
            beforeLayer
          );
        } catch {
          // Abaikan bila peta sedang dibongkar
        }
      }
    }

    syncRegisteredLayers();

    // Layer sel hujan simulasi hanya menyala saat Mode Simulasi + showRadar
    if (map.getLayer("sim-radar-cells")) {
      map.setLayoutProperty(
        "sim-radar-cells",
        "visibility",
        !isLive && showRadar ? "visible" : "none"
      );
      map.setPaintProperty(
        "sim-radar-cells",
        "fill-opacity",
        Math.max(0.15, Math.min(0.65, radarOpacityRef.current * 0.72))
      );
    }
  }, [isLive, showRadar, radarData, radarFrameIndex, mapReady]);

  // 6b. Layer Satelit Presipitasi NASA GIBS IMERG HD Smooth (smooth-imerg://, Canvas 512px)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const syncRegisteredLayers = () => {
      try {
        const styleLayers = map.getStyle()?.layers ?? [];
        setRegisteredLayerIds(styleLayers.map((l) => l.id));
      } catch {
        // Abaikan bila gaya sedang dibongkar
      }
    };

    const removeSatPrecip = () => {
      try {
        if (map.getLayer(SMOOTH_IMERG_LAYER_ID)) {
          map.removeLayer(SMOOTH_IMERG_LAYER_ID);
        }
        if (map.getSource(SMOOTH_IMERG_SOURCE_ID)) {
          map.removeSource(SMOOTH_IMERG_SOURCE_ID);
        }
      } catch {
        // Abaikan
      }
    };

    if (!isLive || !showSatellitePrecip) {
      removeSatPrecip();
      syncRegisteredLayers();
      return;
    }

    removeSatPrecip();
    try {
      registerSmoothImergProtocol(maplibregl);
      map.addSource(SMOOTH_IMERG_SOURCE_ID, {
        type: "raster",
        tiles: [SMOOTH_IMERG_TILE_URL],
        tileSize: SMOOTH_TILE_SIZE,
        maxzoom: SMOOTH_IMERG_MAX_ZOOM,
      });
      const beforeLayer = map.getLayer("live-radar-layer")
        ? "live-radar-layer"
        : map.getLayer("diy-kabupaten-fill")
          ? "diy-kabupaten-fill"
          : undefined;
      map.addLayer(
        {
          id: SMOOTH_IMERG_LAYER_ID,
          type: "raster",
          source: SMOOTH_IMERG_SOURCE_ID,
          paint: {
            "raster-opacity": radarOpacityRef.current,
            "raster-resampling": "linear",
            "raster-fade-duration": SMOOTH_IMERG_FADE_DURATION_MS,
          },
        },
        beforeLayer
      );
    } catch {
      // Abaikan bila gaya sedang dibongkar
    }
    syncRegisteredLayers();
  }, [isLive, showSatellitePrecip, mapReady]);

  // 6b-2. Pembaruan opasitas slider halus tanpa me-reload tile RainViewer / NASA IMERG
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    try {
      if (map.getLayer("live-radar-layer")) {
        map.setPaintProperty("live-radar-layer", "raster-opacity", radarOpacity);
      }
      if (map.getLayer(SMOOTH_IMERG_LAYER_ID)) {
        map.setPaintProperty(SMOOTH_IMERG_LAYER_ID, "raster-opacity", radarOpacity);
      }
      if (map.getLayer("sim-radar-cells")) {
        map.setPaintProperty(
          "sim-radar-cells",
          "fill-opacity",
          Math.max(0.15, Math.min(0.65, radarOpacity * 0.72))
        );
      }
    } catch {
      // Abaikan bila gaya sedang dibongkar
    }
  }, [radarOpacity, mapReady]);

  // 6c. Proyeksi posisi HUD insiden terpilih di peta (Lingkaran A)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !selectedIncidentObj) {
      setSelectedAnchorPx(null);
      return;
    }
    setMapHudDismissedId((prev) =>
      prev && prev !== selectedIncidentObj.id ? null : prev
    );
    const pt = map.project(selectedIncidentObj.coordinates);
    const container = map.getContainer();
    setSelectedAnchorPx({
      x: pt.x,
      y: pt.y,
      w: container.clientWidth || 1000,
      h: container.clientHeight || 600,
    });
  }, [selectedIncidentObj, mapReady]);

  // 7. Update animasi sel hujan simulasi & denyut lembut pin Tier 1 Otoritas (Live)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || isLive) return;
    const src = map.getSource("sim-radar-src") as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(buildSimulatedRainCells(simPulsePhase));
    }
  }, [simPulsePhase, isLive, mapReady]);

  // 7b. Animasi denyut beacon kejadian aktif (Live & Simulasi) + partikel arc logistik QRD
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let tick = 0;
    const timer = window.setInterval(() => {
      tick = (tick + 1) % 24;
      const expanded = tick % 2 === 0;
      try {
        if (map.getLayer("incident-beacon-pulse")) {
          map.setPaintProperty("incident-beacon-pulse", "circle-radius", [
            "case",
            ["==", ["get", "selected"], 1],
            expanded ? 30 : 21,
            expanded ? 22 : 15,
          ]);
          map.setPaintProperty(
            "incident-beacon-pulse",
            "circle-opacity",
            expanded ? 0.08 : 0.24
          );
          map.setPaintProperty(
            "incident-beacon-pulse",
            "circle-stroke-opacity",
            expanded ? 0.22 : 0.78
          );
        }
        if (isLive && map.getLayer("incident-tier1-pulse")) {
          map.setPaintProperty("incident-tier1-pulse", "circle-radius", [
            "case",
            ["==", ["get", "selected"], 1],
            expanded ? 28 : 23,
            expanded ? 23 : 18,
          ]);
          map.setPaintProperty(
            "incident-tier1-pulse",
            "circle-opacity",
            expanded ? 0.14 : 0.28
          );
        }
        if (isLive && map.getLayer("incident-cluster-unclustered-pulse")) {
          map.setPaintProperty("incident-cluster-unclustered-pulse", "circle-radius", [
            "case",
            ["==", ["get", "selected"], 1],
            expanded ? 28 : 20,
            expanded ? 22 : 15,
          ]);
          map.setPaintProperty(
            "incident-cluster-unclustered-pulse",
            "circle-stroke-opacity",
            expanded ? 0.25 : 0.78
          );
        }
        if (isLive && map.getLayer("incident-clusters-halo")) {
          map.setPaintProperty(
            "incident-clusters-halo",
            "circle-opacity",
            expanded ? 0.12 : 0.28
          );
        }
        if (isLive && map.getLayer("pvmbg-volcanoes-pulse")) {
          map.setPaintProperty(
            "pvmbg-volcanoes-pulse",
            "circle-radius",
            expanded ? 24 : 15
          );
          map.setPaintProperty(
            "pvmbg-volcanoes-pulse",
            "circle-stroke-opacity",
            expanded ? 0.28 : 0.85
          );
        }
      } catch {
        // Abaikan bila peta sedang dibongkar
      }
    }, 850);
    return () => window.clearInterval(timer);
  }, [isLive, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const pulseSrc = map.getSource("qrd-arc-pulses-src") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!pulseSrc) return;

    if (!qrdRouteGeoJson || qrdRouteGeoJson.features.length === 0) {
      pulseSrc.setData(EMPTY_POINTS);
      return;
    }

    pulseSrc.setData(buildArcPulsePointsGeoJson(qrdRouteGeoJson, 0.15));

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let phase = 0;
    const timer = window.setInterval(() => {
      phase = (phase + 0.05) % 1;
      try {
        pulseSrc.setData(buildArcPulsePointsGeoJson(qrdRouteGeoJson, phase));
      } catch {
        // Abaikan bila peta sedang dibongkar
      }
    }, 140);
    return () => window.clearInterval(timer);
  }, [qrdRouteGeoJson, mapReady]);

  // 8. Sinkronisasi data insiden & rute QRD ke MapLibre
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const polySrc = map.getSource("sim-hazard-src") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (polySrc) {
      polySrc.setData(
        incidents.length > 0
          ? buildIncidentPolygons(incidents, selectedIncidentId)
          : EMPTY_POLYS
      );
    }

    const ptSrc = map.getSource("incidents-pts-src") as
      | maplibregl.GeoJSONSource
      | undefined;
    const ptsData =
      incidents.length > 0
        ? buildIncidentPoints(incidents, selectedIncidentId)
        : EMPTY_POINTS;
    if (ptSrc) {
      ptSrc.setData(ptsData);
    }

    const clusterSrc = map.getSource("incidents-clustered-src") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (clusterSrc) {
      clusterSrc.setData(ptsData);
    }

    // Sinkronkan visibilitas mode klaster nasional vs pin individual 3-Tier
    const setLayerVis = (id: string, visible: boolean) => {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
      }
    };
    const showClusters = clusterActive;
    setLayerVis("incident-clusters-halo", showClusters);
    setLayerVis("incident-clusters", showClusters);
    setLayerVis("incident-cluster-count", showClusters);
    setLayerVis("incident-cluster-unclustered-pulse", showClusters);
    setLayerVis("incident-cluster-unclustered", showClusters);
    setLayerVis("incident-cluster-unclustered-pin", showClusters);
    for (const nonClusterLayer of [
      "incident-monitoring-ring",
      "incident-beacon-pulse",
      "incident-tier1-pulse",
      "incident-points-halo",
      "incident-tier3-dashed",
      "incident-points",
      "incident-tier1-icon",
      "incident-tier2-count",
      "incident-labels",
    ]) {
      setLayerVis(nonClusterLayer, !showClusters);
    }
  }, [incidents, selectedIncidentId, clusterActive, mapReady]);

  // 8b. Sinkronisasi layer poligon Sebaran Abu Vulkanik (Darwin VAAC)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const obsSrc = map.getSource("vaac-observed-src") as
      | maplibregl.GeoJSONSource
      | undefined;
    const fcSrc = map.getSource("vaac-forecast-src") as
      | maplibregl.GeoJSONSource
      | undefined;
    const lblSrc = map.getSource("vaac-labels-src") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (obsSrc) obsSrc.setData(vaacGeoBundle.observed);
    if (fcSrc) fcSrc.setData(vaacGeoBundle.forecast);
    if (lblSrc) lblSrc.setData(vaacGeoBundle.labels);

    const visible = isLive && showVaacAsh;
    for (const id of [
      "vaac-observed-fill",
      "vaac-observed-outline",
      "vaac-forecast-fill",
      "vaac-forecast-line",
      "vaac-ash-label",
    ]) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
      }
    }
  }, [vaacGeoBundle, isLive, showVaacAsh, mapReady]);

  // 8c. Sinkronisasi layer Gunung Api Aktif PVMBG (Level II Waspada s.d. Level IV Awas)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const vSrc = map.getSource("pvmbg-volcanoes-src") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (vSrc) vSrc.setData(activeVolcanoesGeo);

    const visible = isLive && showVolcanoes;
    for (const id of ["pvmbg-volcanoes-pulse", "pvmbg-volcanoes-pin"]) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
      }
    }
  }, [activeVolcanoesGeo, isLive, showVolcanoes, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const routeSrc = map.getSource("qrd-routes-src") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (routeSrc) {
      routeSrc.setData(qrdRouteGeoJson ?? EMPTY_LINES);
    }
  }, [qrdRouteGeoJson, mapReady]);

  // 9. Sinkronisasi sakelar visibilitas layer administratif & AUM
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const setVis = (id: string, visible: boolean) => {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
      }
    };

    setVis("diy-kabupaten-fill", showKabupaten);
    setVis("diy-kabupaten-line", showKabupaten);
    setVis("diy-kabupaten-label", showKabupaten);
    setVis("diy-province-outline", showKabupaten);
    setVis("diy-kapanewon-line", showKalurahan);

    setVis("diy-kalurahan-fill", showKalurahan);
    setVis("diy-kalurahan-line", showKalurahan);
    setVis("diy-kalurahan-label", showKalurahan);

    setVis("diy-rivers-line", showRivers);
    setVis("diy-rivers-label", showRivers);

    setVis("diy-aum-points", showAum);
  }, [showKabupaten, showKalurahan, showRivers, showAum, mapReady]);

  // 9b. Sinkronisasi pilihan Basemap 100% bebas API key via basemapStyles.ts (Satelit HD / Gelap Esri Dark Gray / OSM Jalan / Esri Topo / Vektor Luring)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    try {
      removeBasemapRasterLayers(map);

      const tileCfg = getKeylessRasterTileConfig(basemapMode);
      const isSat = basemapMode === "satellite";
      const isDark = basemapMode === "dark";
      const isDarkSurface = isSat || isDark;

      // Sesuaikan kontras batas & label wilayah DIY terhadap latar gelap (Satelit HD / Gelap Command) vs terang (OSM/Topo/Luring)
      if (map.getLayer("bg-canvas")) {
        map.setPaintProperty(
          "bg-canvas",
          "background-color",
          basemapMode === "offline" ? "#e8f4f8" : tileCfg.backgroundColor
        );
      }
      if (map.getLayer("diy-kabupaten-line")) {
        map.setPaintProperty(
          "diy-kabupaten-line",
          "line-color",
          isDark ? "#34D399" : isSat ? "#f1f5f9" : "#1e293b"
        );
      }
      if (map.getLayer("diy-kapanewon-line")) {
        map.setPaintProperty(
          "diy-kapanewon-line",
          "line-color",
          isDark ? "#475569" : isSat ? "#cbd5e1" : "#64748b"
        );
      }
      if (map.getLayer("diy-kalurahan-line")) {
        map.setPaintProperty(
          "diy-kalurahan-line",
          "line-color",
          isDark ? "#64748b" : isSat ? "#e2e8f0" : "#475569"
        );
      }
      if (map.getLayer("diy-kabupaten-label")) {
        map.setPaintProperty(
          "diy-kabupaten-label",
          "text-color",
          isDarkSurface ? "#F8FAFC" : "#0f172a"
        );
        map.setPaintProperty(
          "diy-kabupaten-label",
          "text-halo-color",
          isDark ? "#060A13" : isSat ? "#0f172a" : "#ffffff"
        );
      }
      if (map.getLayer("diy-kalurahan-label")) {
        map.setPaintProperty(
          "diy-kalurahan-label",
          "text-color",
          isDarkSurface ? "#e2e8f0" : "#334155"
        );
        map.setPaintProperty(
          "diy-kalurahan-label",
          "text-halo-color",
          isDark ? "#060A13" : isSat ? "#0f172a" : "#ffffff"
        );
      }

      if (basemapMode === "offline" || !tileCfg.primaryTileUrl) {
        if (map.getLayer("diy-kabupaten-fill")) {
          map.setPaintProperty("diy-kabupaten-fill", "fill-opacity", 0.72);
        }
        return;
      }

      // Mode Gelap (Command): gunakan Esri World Dark Gray Canvas bebas API key saat daring, fallback vektor obsidian saat luring
      if (isDark && typeof window !== "undefined" && !window.navigator.onLine) {
        if (map.getLayer("diy-kabupaten-fill")) {
          map.setPaintProperty("diy-kabupaten-fill", "fill-opacity", 0.14);
        }
        return;
      }

      map.addSource("basemap-raster", {
        type: "raster",
        tiles: [tileCfg.primaryTileUrl],
        tileSize: 256,
        maxzoom: tileCfg.primaryMaxzoom,
        attribution: tileCfg.attribution,
      });

      const beforeLayer = map.getLayer(SMOOTH_IMERG_LAYER_ID)
        ? SMOOTH_IMERG_LAYER_ID
        : map.getLayer("live-radar-layer")
          ? "live-radar-layer"
          : map.getLayer("diy-kabupaten-fill")
            ? "diy-kabupaten-fill"
            : undefined;

      map.addLayer(
        {
          id: "basemap-raster-layer",
          type: "raster",
          source: "basemap-raster",
          paint: { "raster-opacity": tileCfg.primaryOpacity },
        },
        beforeLayer
      );

      for (const overlay of tileCfg.overlays) {
        map.addSource(overlay.sourceId, {
          type: "raster",
          tiles: [overlay.tileUrl],
          tileSize: 256,
          maxzoom: overlay.maxzoom,
        });
        map.addLayer(
          {
            id: overlay.layerId,
            type: "raster",
            source: overlay.sourceId,
            paint: { "raster-opacity": overlay.opacity },
          },
          beforeLayer
        );
      }

      if (map.getLayer("diy-kabupaten-fill")) {
        map.setPaintProperty(
          "diy-kabupaten-fill",
          "fill-opacity",
          isDark ? 0.12 : isSat ? 0.04 : 0.08
        );
      }
    } catch {
      // Abaikan bila gaya sedang dibongkar
    }
  }, [basemapMode, mapReady]);

  // 10. Dukungan flyTo eksternal (dari daftar insiden / klik kalurahan)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !flyToTarget) return;
    map.flyTo({
      center: [flyToTarget.lng, flyToTarget.lat],
      zoom: flyToTarget.zoom ?? 12.2,
      duration: 800,
    });
  }, [flyToTarget, mapReady]);

  const handleZoomDiy = () => {
    onRegionScopeChange?.("DIY");
    mapRef.current?.flyTo({
      center: DIY_DEFAULT_CENTER,
      zoom: DIY_FOCUS_ZOOM,
      duration: 750,
    });
  };

  const handleZoomNational = () => {
    onRegionScopeChange?.("NASIONAL");
    mapRef.current?.flyTo({
      center: INDONESIA_CENTER,
      zoom: INDONESIA_ZOOM,
      duration: 850,
    });
  };

  const handleSelectLocalSearch = useCallback(
    (item: LocalSearchItem) => {
      if (item.regionScope !== regionScope) {
        onRegionScopeChange?.(item.regionScope);
      }
      mapRef.current?.flyTo({
        center: item.coordinates,
        zoom: item.zoom,
        duration: 800,
      });
      if (item.incident) {
        onSelectIncidentRef.current?.(item.incident);
      }
    },
    [regionScope, onRegionScopeChange]
  );

  const handleCheckGpsLocation = useCallback(async () => {
    const nextPopover = toggleExclusiveMapPopover(activePopover, "gps");
    setActivePopover(nextPopover);
    if (nextPopover !== "gps") {
      return;
    }
    setGpsBusy(true);
    const res = await requestBrowserGpsPosition();
    setGpsBusy(false);
    if (!res.ok) {
      setGpsStatus({ ok: false, message: res.message });
      return;
    }
    const report = findNearestActiveIncident([res.lng, res.lat], incidentsRef.current);
    setGpsStatus({ ok: true, lat: res.lat, lng: res.lng, report });
    mapRef.current?.flyTo({
      center: [res.lng, res.lat],
      zoom: Math.max(mapRef.current.getZoom(), 11.2),
      duration: 700,
    });
  }, [activePopover]);

  const activeLiveFrame =
    isLive && radarData && radarData.frames.length > 0
      ? radarData.frames[Math.min(radarFrameIndex, radarData.frames.length - 1)]
      : null;

  // Hitung posisi kartu HUD Lingkaran A di peta agar tidak pernah menabrak panel kiri, drawer kanan, atau bar bawah
  const selectedHudPosition = useMemo(() => {
    if (!selectedAnchorPx) return null;
    const cardW = 310;
    const cardH = 195;
    const minLeft = showFloatingControls ? 296 : 16;
    const maxRightMargin = rightDrawerOpen ? 488 : 16;
    const maxLeft = Math.max(minLeft, selectedAnchorPx.w - maxRightMargin - cardW);
    const preferredLeft = selectedAnchorPx.x + 22;
    const clampedLeft = Math.max(minLeft, Math.min(maxLeft, preferredLeft));
    const preferredTop = selectedAnchorPx.y - cardH / 2;
    const maxTop = Math.max(14, selectedAnchorPx.h - cardH - 138);
    const clampedTop = Math.max(14, Math.min(maxTop, preferredTop));
    return { left: clampedLeft, top: clampedTop };
  }, [selectedAnchorPx, showFloatingControls, rightDrawerOpen]);

  const showSelectedHud = Boolean(
    selectedIncidentObj &&
      selectedHudPosition &&
      mapHudDismissedId !== selectedIncidentObj.id
  );

  const selectedQuickFallback = useMemo(
    () => (selectedIncidentObj ? estimateIncidentQuickIntel(selectedIncidentObj) : null),
    [selectedIncidentObj]
  );

  const matchedIntel =
    selectedIncidentObj &&
    selectedIncidentIntel &&
    selectedIncidentIntel.incidentId === selectedIncidentObj.id
      ? selectedIncidentIntel
      : null;

  return (
      <div
      data-testid="radar-command-map"
      data-map-mode={activeMode}
      data-region-scope={regionScope}
      data-clustering-active={clusterActive ? "true" : "false"}
      data-basemap-mode={basemapMode}
      data-zoom={currentZoom}
      data-map-center={`${currentCenter[0].toFixed(4)},${currentCenter[1].toFixed(4)}`}
      data-map-instance-id={mapInstanceId}
      data-map-ready={mapReady ? "true" : "false"}
      data-registered-layers={registeredLayerIds.join(",")}
      data-qrd-routes-count={qrdRouteGeoJson?.features.length ?? 0}
      data-visible-incident-count={incidents.length}
      data-vaac-active-count={vaacGeoBundle.activeCount}
      data-active-volcanoes-count={activeVolcanoesGeo.features.length}
      data-visible-lifecycle-statuses={Array.from(
        new Set(
          incidents.map((i) => i.lifecycleStatus ?? "AKTIF_TERKONFIRMASI")
        )
      )
        .sort()
        .join(",")}
      className={`relative w-full overflow-hidden bg-[#0c1929] ${heightClassName}`}
    >
      {webglFallback ? (
        <div className="flex h-full flex-col justify-between p-4 text-xs text-slate-700 bg-[#e8f4f8]">
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950 font-medium">
            {webglFallback}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {kabGeo.features.map((kab) => (
              <div
                key={String(kab.id)}
                className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-xs"
              >
                <div className="font-bold text-slate-900">
                  {String(kab.properties?.shortName ?? "")}
                </div>
                <div className="text-[11px] text-slate-600">
                  {Number(kab.properties?.kapanewonCount ?? 0)} kapanewon ·{" "}
                  {Number(kab.properties?.areaKm2 ?? 0)} km²
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div ref={containerRef} className="h-full w-full" />
      )}

      {/* Lapisan Aliran Angin Animasi ala Zoom Earth (60fps, pointer-events-none) */}
      <WindStreamCanvas
        visible={showWindFlow && !webglFallback}
        windDirDeg={activeWindDirDeg}
        windKmh={activeWindKmh}
        darkBackdrop={basemapMode === "satellite" || basemapMode === "dark"}
      />

      {/* Lingkaran A (Hover): Ringkasan Instan Dampak, Kebutuhan, & Kelas saat kursor menyentuh zona bencana */}
      {hoveredIncident &&
        (!showSelectedHud ||
          hoveredIncident.incident.id !== selectedIncidentObj?.id) && (() => {
          const inc = hoveredIncident.incident;
          const unverified = isUnverifiedTier3(inc);
          const quick = unverified ? null : estimateIncidentQuickIntel(inc);
          const sev = SEVERITY_BADGE_MAP[inc.severity];
          return (
            <div
              data-testid="map-incident-hover-card"
              style={{
                left: Math.max(292, Math.min(hoveredIncident.x + 16, 660)),
                top: Math.max(14, hoveredIncident.y - 120),
              }}
              className="pointer-events-none absolute z-20 w-[268px] rounded-xl border border-white/20 bg-slate-950/90 p-3 text-[11px] text-slate-100 shadow-2xl backdrop-blur-md space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1 text-[9px] font-bold uppercase">
                    <span className="rounded bg-white/15 px-1.5 py-0.5 text-sky-200">
                      {HAZARD_LABELS_ID[inc.hazard]}
                    </span>
                    {!unverified && (
                      <span className={`${sev.className} rounded px-1.5 py-0.5`}>
                        {sev.label.split(" ")[0]}
                      </span>
                    )}
                    {inc.mode === "live" && inc.trustTier && (
                      <span
                        className={`${getTrustTierVisualMeta(inc.trustTier).badgeClassName} rounded px-1.5 py-0.5`}
                      >
                        {getTrustTierVisualMeta(inc.trustTier).shortLabel}
                      </span>
                    )}
                    {unverified && (
                      <span className="rounded border border-dashed border-amber-300 bg-amber-950/80 px-1.5 py-0.5 text-amber-200">
                        Perlu Verifikasi
                      </span>
                    )}
                    {inc.mode === "live" &&
                      inc.lifecycleStatus === "PEMANTAUAN_LANJUTAN" && (
                        <span className="rounded border border-slate-400 bg-slate-700 px-1.5 py-0.5 text-slate-100">
                          Pemantauan
                        </span>
                      )}
                    {!unverified && quick && (
                      <span className="rounded border border-white/40 bg-slate-900 px-1.5 py-0.5 font-extrabold text-white">
                        KELAS {quick.estimatedClass}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-bold text-white leading-snug line-clamp-2">
                    {inc.title}
                  </div>
                </div>
              </div>

              {unverified || !quick ? (
                <div className="rounded-lg border border-dashed border-amber-400/50 bg-amber-950/40 p-2 text-[10px] text-amber-100 leading-snug">
                  Belum diverifikasi (menunggu kaji cepat relawan / konfirmasi otoritas). Estimasi korban, Kelas Respons, &amp; QRD dinonaktifkan hingga diverifikasi.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="rounded-lg bg-white/10 p-1.5">
                      <div className="text-[9px] uppercase text-slate-300">Dampak</div>
                      <div className="font-mono font-bold text-white">
                        {inc.mode === "live" ? liveImpactHeadline(inc).text : inc.affected.toLocaleString("id-ID")}
                      </div>
                      <div className="text-[9px] text-slate-300">
                        {inc.kalurahanCount} kal. · {inc.areaKm2} km²
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/10 p-1.5">
                      <div className="text-[9px] uppercase text-emerald-300">Kebutuhan</div>
                      <div className="font-mono font-bold text-emerald-200">
                        {quick.posyanCount} Posyan
                      </div>
                      <div className="text-[9px] text-slate-300">
                        ±{quick.estVolunteers} relawan
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/10 p-1.5">
                      <div className="text-[9px] uppercase text-amber-300">Kelas MDMC</div>
                      <div className="font-mono font-extrabold text-amber-200">
                        Kelas {quick.estimatedClass}
                      </div>
                      <div className="text-[9px] text-slate-300">usulan</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[9px] text-sky-200 border-t border-white/10 pt-1.5">
                    <span>Air Sphere: {quick.waterLitersPerDay.toLocaleString("id-ID")} L/hari</span>
                    <span className="font-semibold">Klik untuk detail &amp; QRD →</span>
                  </div>
                </>
              )}
            </div>
          );
        })()}

      {/* Lingkaran A (Terpilih): Kartu HUD Interaktif Dampak, Kebutuhan, & Kelas langsung di area bencana */}
      {showSelectedHud && selectedIncidentObj && selectedHudPosition && (() => {
        const inc = selectedIncidentObj;
        const unverified = isUnverifiedTier3(inc);
        const sev = SEVERITY_BADGE_MAP[inc.severity];
        const cls =
          matchedIntel?.proposedClass ??
          selectedQuickFallback?.estimatedClass ??
          "B";
        const posyan =
          matchedIntel?.posyanCount ?? selectedQuickFallback?.posyanCount ?? 1;
        const poskor = matchedIntel?.poskorCount ?? 1;
        const relawan =
          matchedIntel?.totalVolunteers ??
          selectedQuickFallback?.estVolunteers ??
          24;
        const water =
          matchedIntel?.waterLitersPerDay ??
          selectedQuickFallback?.waterLitersPerDay ??
          0;
        return (
          <section
            data-testid="map-selected-disaster-hud"
            aria-label="Ringkasan Interaktif Area Bencana"
            style={{
              left: selectedHudPosition.left,
              top: selectedHudPosition.top,
            }}
            className="hidden md:block absolute z-15 w-[312px] rounded-xl border border-white/25 bg-slate-950/90 p-3 text-xs text-slate-100 shadow-2xl backdrop-blur-md space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2 border-b border-white/15 pb-2">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1 text-[9px] font-bold">
                  <span className="rounded bg-emerald-600/90 px-1.5 py-0.5 text-white uppercase">
                    {HAZARD_LABELS_ID[inc.hazard]}
                  </span>
                  {!unverified && (
                    <span className={`${sev.className} rounded px-1.5 py-0.5`}>
                      {sev.label.split(" ")[0]}
                    </span>
                  )}
                  {inc.mode === "live" && inc.trustTier && (
                    <span
                      data-testid="map-hud-tier-badge"
                      className={`${getTrustTierVisualMeta(inc.trustTier).badgeClassName} rounded px-1.5 py-0.5`}
                    >
                      {inc.trustTier === "TIER_2_TERKONFIRMASI"
                        ? `Tier 2 · ${Math.max(1, inc.corroboratingSources?.length ?? 1)} sumber`
                        : getTrustTierVisualMeta(inc.trustTier).shortLabel}
                    </span>
                  )}
                  {unverified ? (
                    <span className="rounded border border-dashed border-amber-300 bg-amber-950/80 px-1.5 py-0.5 font-extrabold text-amber-200">
                      PERLU VERIFIKASI
                    </span>
                  ) : (
                    <>
                      <span
                        data-testid="map-hud-kelas-badge"
                        className="rounded border-2 border-white bg-slate-900 px-1.5 py-0.5 font-extrabold text-white"
                      >
                        {cls === "PANTAU" ? "PANTAU" : `KELAS ${cls}`}
                      </span>
                      <span className="text-[9px] text-amber-200 font-semibold">
                        Internal MDMC (usulan)
                      </span>
                    </>
                  )}
                </div>
                <div className="font-extrabold text-white text-xs leading-snug line-clamp-2">
                  {inc.title}
                </div>
              </div>
              <button
                type="button"
                data-testid="map-hud-close-btn"
                aria-label="Sembunyikan info ringkas di peta"
                onClick={() => setMapHudDismissedId(inc.id)}
                className="shrink-0 rounded p-0.5 text-slate-300 hover:bg-white/15 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {unverified ? (
              <div className="space-y-2">
                <div
                  data-testid="map-hud-unverified-notice"
                  className="rounded-lg border border-dashed border-amber-400/60 bg-amber-950/45 p-2.5 text-[10px] text-amber-100 leading-relaxed"
                >
                  <strong>Belum diverifikasi</strong> (menunggu kaji cepat relawan / konfirmasi otoritas). Perkiraan korban, Kelas Respons C/B/A, dan pengerahan QRD tidak diaktifkan untuk sinyal Tier 3.
                </div>
                <button
                  type="button"
                  data-testid="map-hud-jump-dampak"
                  onClick={() => onQuickActionFromMap?.("dampak")}
                  className="w-full rounded-md bg-amber-400 px-2.5 py-1.5 text-[11px] font-extrabold text-slate-950 hover:bg-amber-300 transition"
                >
                  Tinjau &amp; Verifikasi di Panel Kanan →
                </button>
              </div>
            ) : (
              <>
                {/* 3 Kolom Info Inti di Peta: Dampak · Kebutuhan · Kelas */}
                <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                  <div
                    data-testid="map-hud-dampak"
                    className="rounded-lg border border-white/10 bg-white/10 p-2 space-y-0.5"
                  >
                    <div className="text-[9px] font-bold uppercase tracking-wide text-sky-300">
                      Dampak
                    </div>
                    <div className="font-mono text-xs font-extrabold text-white">
                      {inc.mode === "live" ? liveImpactHeadline(inc).text : inc.affected.toLocaleString("id-ID")}
                    </div>
                    <div className="text-[9px] text-slate-300 leading-tight">
                      Pengungsi: {inc.mode === "live" ? (inc.impactAssessment?.fields.mengungsiJiwa ? "angka dilaporkan" : !inc.impactAssessment && inc.displaced > 0 ? `${inc.displaced.toLocaleString("id-ID")} (estimasi model)` : "belum ada angka") : inc.displaced.toLocaleString("id-ID")} · {inc.areaKm2} km²
                    </div>
                  </div>

                  <div
                    data-testid="map-hud-kebutuhan"
                    className="rounded-lg border border-white/10 bg-white/10 p-2 space-y-0.5"
                  >
                    <div className="text-[9px] font-bold uppercase tracking-wide text-emerald-300">
                      Kebutuhan
                    </div>
                    <div className="font-mono text-xs font-extrabold text-emerald-200">
                      {relawan.toLocaleString("id-ID")} org
                    </div>
                    <div className="text-[9px] text-slate-300 leading-tight">
                      {poskor} Poskor · {posyan} Posyan · {(water / 1000).toFixed(1)}k L/hr
                    </div>
                  </div>

                  <div
                    data-testid="map-hud-kelas"
                    className="rounded-lg border border-white/10 bg-white/10 p-2 space-y-0.5"
                  >
                    <div className="text-[9px] font-bold uppercase tracking-wide text-amber-300">
                      Kelas
                    </div>
                    <div className="font-mono text-xs font-extrabold text-amber-200">
                      {cls === "PANTAU" ? "Pantau" : `Kelas ${cls}`}
                    </div>
                    <div className="text-[9px] text-slate-300 leading-tight">
                      {matchedIntel?.rasioDaerahPct !== undefined
                        ? `Daerah ${matchedIntel.rasioDaerahPct}% · Wil ${matchedIntel.rasioWilayahPct ?? 100}%`
                        : `${inc.kabupatenNames.length} kab/kota`}
                    </div>
                  </div>
                </div>

                {/* Tombol Interaktif Cepat di Area Bencana (Lingkaran A -> Sinkron ke Drawer B) */}
                <div className="grid grid-cols-4 gap-1 pt-0.5 text-[10px]">
                  <button
                    type="button"
                    data-testid="map-hud-jump-dampak"
                    onClick={() => onQuickActionFromMap?.("dampak")}
                    className="rounded-md bg-white/10 px-1.5 py-1 font-semibold text-slate-100 hover:bg-white/20 transition"
                  >
                    Dampak
                  </button>
                  <button
                    type="button"
                    data-testid="map-hud-jump-kebutuhan"
                    onClick={() => onQuickActionFromMap?.("kebutuhan")}
                    className="rounded-md bg-white/10 px-1.5 py-1 font-semibold text-slate-100 hover:bg-white/20 transition"
                  >
                    Kebutuhan
                  </button>
                  <button
                    type="button"
                    data-testid="map-hud-jump-kelas"
                    onClick={() => onQuickActionFromMap?.("kelas")}
                    className="rounded-md bg-white/10 px-1.5 py-1 font-semibold text-slate-100 hover:bg-white/20 transition"
                  >
                    Kelas
                  </button>
                  <button
                    type="button"
                    data-testid="map-hud-jump-qrd"
                    onClick={() => onQuickActionFromMap?.("qrd")}
                    className="inline-flex items-center justify-center gap-0.5 rounded-md bg-emerald-700 px-1.5 py-1 font-bold text-white hover:bg-emerald-600 transition"
                  >
                    <Zap className="h-2.5 w-2.5 text-amber-200" aria-hidden="true" />
                    QRD
                  </button>
                </div>
              </>
            )}
          </section>
        );
      })()}

      {/* Tooltip Hover Kalurahan saat zoom >= 11.5 (jika tidak sedang hover pin bencana) */}
      {hoveredKal && !hoveredIncident && !hoveredCluster && !hoveredVolcano && !hoveredVaac && (
        <div
          data-testid="kalurahan-hover-tooltip"
          style={{
            left: Math.min(hoveredKal.x + 14, 340),
            top: Math.max(12, hoveredKal.y - 68),
          }}
          className="pointer-events-none absolute z-20 rounded-lg border border-white/20 bg-slate-950/90 px-3 py-2 text-[11px] text-slate-100 shadow-lg backdrop-blur-md"
        >
          <div className="font-bold text-white">Kalurahan {hoveredKal.name}</div>
          <div className="text-slate-300">
            Kap. {hoveredKal.kapanewon} · {hoveredKal.kabupaten}
          </div>
          <div className="mt-0.5 text-[10px] font-medium text-sky-200">
            Populasi (SIMULASI):{" "}
            <strong>{hoveredKal.population.toLocaleString("id-ID")}</strong> ·{" "}
            {hoveredKal.river}
          </div>
        </div>
      )}

      {/* Tooltip Hover Klaster Nasional */}
      {hoveredCluster && !hoveredIncident && (
        <div
          data-testid="map-cluster-hover-card"
          style={{
            left: Math.max(292, Math.min(hoveredCluster.x + 16, 720)),
            top: Math.max(14, hoveredCluster.y - 62),
          }}
          className="pointer-events-none absolute z-20 w-[236px] rounded-xl border border-sky-400/35 bg-slate-950/92 px-3 py-2.5 text-[11px] text-slate-100 shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-white">
              Klaster {hoveredCluster.pointCount} Kejadian
            </span>
            <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-200">
              NASIONAL
            </span>
          </div>
          <p className="mt-1 text-[10px] text-slate-300 leading-snug">
            Klik untuk memperbesar peta dan memecah pin individual atau membuka kejadian utama.
          </p>
        </div>
      )}

      {/* Tooltip Hover Gunung Api Aktif PVMBG */}
      {hoveredVolcano && !hoveredIncident && !hoveredCluster && (
        <div
          data-testid="map-volcano-hover-card"
          style={{
            left: Math.max(292, Math.min(hoveredVolcano.x + 16, 680)),
            top: Math.max(14, hoveredVolcano.y - 96),
          }}
          className="pointer-events-none absolute z-20 w-[264px] rounded-xl border border-orange-400/40 bg-slate-950/92 p-3 text-[11px] text-slate-100 shadow-2xl backdrop-blur-md space-y-1.5"
        >
          <div className="flex flex-wrap items-center gap-1 text-[9px] font-bold uppercase">
            <span className="rounded bg-orange-500/25 border border-orange-400/40 px-1.5 py-0.5 text-orange-200">
              Status Resmi PVMBG/MAGMA
            </span>
            <span
              className={`rounded px-1.5 py-0.5 font-extrabold ${
                hoveredVolcano.volcano.levelNumber >= 4
                  ? "bg-red-600 text-white"
                  : hoveredVolcano.volcano.levelNumber === 3
                    ? "bg-orange-500 text-slate-950"
                    : "bg-yellow-400 text-slate-950"
              }`}
            >
              {hoveredVolcano.volcano.activityLevel}
            </span>
          </div>
          <div className="font-extrabold text-white text-xs">
            {hoveredVolcano.volcano.name}
          </div>
          <div className="text-[10px] text-slate-300">
            {hoveredVolcano.volcano.provinceName} · Radius bahaya kawah{" "}
            <strong className="text-amber-200">
              {hoveredVolcano.volcano.dangerRadiusKm} km
            </strong>
          </div>
          <div className="flex items-center justify-between border-t border-white/10 pt-1 text-[9.5px] text-sky-200">
            <span>
              {hoveredVolcano.volcano.dataOrigin === "live_magma"
                ? "MAGMA ESDM Live"
                : `Katalog rilis ${hoveredVolcano.volcano.releasedAt}`}
            </span>
            <span className="font-semibold">Klik untuk detail →</span>
          </div>
        </div>
      )}

      {/* Tooltip Hover Poligon Sebaran Abu Vulkanik Darwin VAAC */}
      {hoveredVaac && !hoveredIncident && !hoveredCluster && !hoveredVolcano && (
        <div
          data-testid="map-vaac-hover-card"
          style={{
            left: Math.max(292, Math.min(hoveredVaac.x + 16, 680)),
            top: Math.max(14, hoveredVaac.y - 96),
          }}
          className="pointer-events-none absolute z-20 w-[272px] rounded-xl border border-amber-400/45 bg-slate-950/92 p-3 text-[11px] text-slate-100 shadow-2xl backdrop-blur-md space-y-1.5"
        >
          <div className="flex flex-wrap items-center gap-1 text-[9px] font-bold uppercase">
            <span className="rounded bg-amber-500/25 border border-amber-400/40 px-1.5 py-0.5 text-amber-200">
              Status Resmi Darwin VAAC / BoM
            </span>
            <span className="rounded bg-orange-600 px-1.5 py-0.5 text-white">
              {hoveredVaac.layerKind === "forecast"
                ? `Prakiraan ${vaacHorizon === "forecast6h" ? "+6j" : vaacHorizon === "forecast12h" ? "+12j" : "+18j"}`
                : "Teramati (Obs)"}
            </span>
          </div>
          <div className="font-extrabold text-white text-xs">
            Sebaran Abu Vulkanik · {hoveredVaac.volcanoName}
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <div className="rounded bg-white/10 px-2 py-1">
              <div className="text-[9px] text-slate-400">Ketinggian</div>
              <div className="font-mono font-bold text-amber-200">
                {hoveredVaac.flightLevel}
              </div>
            </div>
            <div className="rounded bg-white/10 px-2 py-1">
              <div className="text-[9px] text-slate-400">Arah Gerak</div>
              <div className="font-mono font-bold text-sky-200">
                {hoveredVaac.movementText || "Pantau peta"}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-white/10 pt-1 text-[9.5px] text-amber-200">
            <span>Buletin {hoveredVaac.advisoryNumber}</span>
            <span className="font-semibold">Klik untuk buka VAAC →</span>
          </div>
        </div>
      )}

      {/* Kartu Terapung Gunung Api Terpilih (bila klik pin PVMBG yang belum memiliki kartu insiden terpisah) */}
      {selectedVolcano && (
        <section
          data-testid="map-selected-volcano-card"
          aria-label={`Detail status resmi ${selectedVolcano.name}`}
          className={`absolute top-14 z-20 w-[308px] max-w-[calc(100%-24px)] rounded-xl border border-orange-400/45 bg-slate-950/94 p-3.5 text-xs text-slate-100 shadow-2xl backdrop-blur-md space-y-2.5 transition-all ${
            rightDrawerOpen ? "right-3 lg:right-[480px]" : "right-14"
          }`}
        >
          <div className="flex items-start justify-between gap-2 border-b border-white/15 pb-2">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1 text-[9px] font-bold">
                <span className="rounded bg-orange-500/25 border border-orange-400/40 px-1.5 py-0.5 text-orange-200">
                  Status Resmi PVMBG/MAGMA
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 font-extrabold ${
                    selectedVolcano.levelNumber >= 4
                      ? "bg-red-600 text-white"
                      : selectedVolcano.levelNumber === 3
                        ? "bg-orange-500 text-slate-950"
                        : "bg-yellow-400 text-slate-950"
                  }`}
                >
                  {selectedVolcano.activityLevel}
                </span>
              </div>
              <div className="font-extrabold text-white text-sm leading-tight">
                {selectedVolcano.name}
              </div>
              <div className="text-[10.5px] text-slate-300">
                {selectedVolcano.provinceName} · {selectedVolcano.elevationM} mdpl
              </div>
            </div>
            <button
              type="button"
              aria-label="Tutup kartu gunung api"
              onClick={() => setSelectedVolcano(null)}
              className="shrink-0 rounded p-0.5 text-slate-300 hover:bg-white/15 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
            <div className="rounded-lg border border-white/10 bg-white/10 p-2">
              <div className="text-[9px] uppercase text-slate-400">Radius Bahaya</div>
              <div className="font-mono font-extrabold text-amber-200">
                {selectedVolcano.dangerRadiusKm} km dari kawah
              </div>
            </div>
            <div className="rounded-lg border border-white/10 bg-white/10 p-2">
              <div className="text-[9px] uppercase text-slate-400">Sumber Data</div>
              <div className="font-semibold text-emerald-200 truncate">
                {selectedVolcano.dataOrigin === "live_magma"
                  ? "MAGMA ESDM Live"
                  : `Katalog ${selectedVolcano.releasedAt}`}
              </div>
            </div>
          </div>

          <p className="text-[10.5px] leading-relaxed text-slate-200">
            {selectedVolcano.recommendation}
          </p>

          <div className="grid grid-cols-2 gap-1.5 pt-0.5 text-[10.5px]">
            <Link
              href="/gunung-api"
              className="inline-flex items-center justify-center rounded-md border border-white/25 bg-white/10 px-2 py-1.5 font-bold text-white hover:bg-white/20 transition"
            >
              Direktori Gunung Api →
            </Link>
            <Link
              href="/kebutuhan?hazard=erupsi"
              className="inline-flex items-center justify-center rounded-md bg-orange-600 px-2 py-1.5 font-bold text-white hover:bg-orange-500 transition"
            >
              Hitung Kebutuhan Erupsi
            </Link>
          </div>
        </section>
      )}

      {/* Kontrol Mengambang Kiri Atas: Layer, Basemap Satelit/OSM, Cuaca & Filter */}
      {showFloatingControls && (
        <div
          data-testid="radar-layer-controls"
          className="absolute left-3 top-3 z-10 w-[278px] max-h-[calc(100%-324px)] overflow-y-auto space-y-2 rounded-xl border border-slate-200/90 bg-white/95 p-2.5 text-xs shadow-lg backdrop-blur-md"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
              <Layers className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              Layer &amp; Filter Radar
            </span>
            <div className="flex items-center gap-1.5">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                z {currentZoom.toFixed(1)}
              </span>
              <button
                type="button"
                data-testid="toggle-layers-collapse"
                aria-label={layersCollapsed ? "Tampilkan kontrol layer" : "Ciutkan kontrol layer"}
                onClick={() => setLayersCollapsed((v) => !v)}
                className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                {layersCollapsed ? (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {!layersCollapsed && (
            <>
              {/* Lapisan Cuaca & Atmosfer ala Zoom Earth */}
              <div className="grid grid-cols-1 gap-1 text-[11px]">
                <button
                  type="button"
                  data-testid="toggle-layer-radar"
                  onClick={() => setShowRadar((v) => !v)}
                  className={`flex items-center justify-between rounded-md border px-2 py-1 font-medium transition ${
                    showRadar
                      ? "border-sky-300 bg-sky-50 text-sky-950"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <CloudRain className="h-3.5 w-3.5" aria-hidden="true" />
                    Radar Hujan {isLive ? "(RainViewer)" : "(Simulasi)"}
                  </span>
                  <span className="text-[10px] font-bold">{showRadar ? "ON" : "OFF"}</span>
                </button>

                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    data-testid="toggle-layer-wind"
                    onClick={() => setShowWindFlow((v) => !v)}
                    className={`flex items-center justify-between rounded-md border px-2 py-1 text-[10px] font-medium transition ${
                      showWindFlow
                        ? "border-cyan-300 bg-cyan-50 text-cyan-950"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Wind className="h-3 w-3" aria-hidden="true" />
                      Angin
                    </span>
                    <span className="font-bold">{showWindFlow ? "ON" : "OFF"}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="toggle-layer-forecast"
                    onClick={() => setShowForecastStrip((v) => !v)}
                    className={`flex items-center justify-between rounded-md border px-2 py-1 text-[10px] font-medium transition ${
                      showForecastStrip
                        ? "border-indigo-300 bg-indigo-50 text-indigo-950"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Thermometer className="h-3 w-3" aria-hidden="true" />
                      Prakiraan
                    </span>
                    <span className="font-bold">
                      {showForecastStrip ? "ON" : "OFF"}
                    </span>
                  </button>
                </div>

                {isLive && (
                  <div className="space-y-0.5">
                    <button
                      type="button"
                      data-testid="toggle-layer-sat-precip"
                      title={NASA_IMERG_LEGEND_LABEL}
                      onClick={() => setShowSatellitePrecip((v) => !v)}
                      className={`flex w-full items-center justify-between rounded-md border px-2 py-1 font-medium transition ${
                        showSatellitePrecip
                          ? "border-violet-300 bg-violet-50 text-violet-950"
                          : "border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Satellite className="h-3.5 w-3.5" aria-hidden="true" />
                        Satelit Hujan (NASA IMERG)
                      </span>
                      <span className="text-[10px] font-bold">
                        {showSatellitePrecip ? "ON" : "OFF"}
                      </span>
                    </button>
                    {showSatellitePrecip && (
                      <p
                        data-testid="imerg-hd-caption"
                        className="px-1 text-[9.5px] font-medium text-violet-800"
                      >
                        {NASA_IMERG_LEGEND_LABEL}
                      </p>
                    )}
                  </div>
                )}

                {isLive && (
                  <div className="space-y-1 rounded-lg border border-orange-200/80 bg-orange-50/45 p-1.5">
                    <button
                      type="button"
                      data-testid="toggle-layer-volcanoes"
                      onClick={() => setShowVolcanoes((v) => !v)}
                      className={`flex w-full items-center justify-between rounded-md border px-2 py-1 text-[10.5px] font-semibold transition ${
                        showVolcanoes
                          ? "border-orange-300 bg-white text-orange-950 shadow-2xs"
                          : "border-slate-200 bg-white/70 text-slate-600"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Mountain className="h-3.5 w-3.5 shrink-0 text-orange-600" aria-hidden="true" />
                        <span className="truncate">
                          Gunung Api Aktif ({activeVolcanoesGeo.features.length})
                        </span>
                      </span>
                      <span className="text-[10px] font-bold">
                        {showVolcanoes ? "ON" : "OFF"}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="toggle-layer-vaac-ash"
                      onClick={() => setShowVaacAsh((v) => !v)}
                      className={`flex w-full items-center justify-between rounded-md border px-2 py-1 text-[10.5px] font-semibold transition ${
                        showVaacAsh
                          ? "border-amber-400 bg-amber-50 text-amber-950 shadow-2xs"
                          : "border-slate-200 bg-white/70 text-slate-600"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Flame className="h-3.5 w-3.5 shrink-0 text-orange-600" aria-hidden="true" />
                        <span className="truncate">Prediksi Abu Vulkanik (VAAC)</span>
                      </span>
                      <span className="text-[10px] font-bold">
                        {showVaacAsh ? "ON" : "OFF"}
                      </span>
                    </button>

                    {showVaacAsh && (
                      <div className="flex items-center justify-between gap-1 px-0.5 pt-0.5 text-[9.5px]">
                        <span className="text-slate-700 font-semibold">
                          Arah Abu ({vaacGeoBundle.activeCount} aktif):
                        </span>
                        <div className="inline-flex items-center gap-0.5">
                          {(
                            [
                              { key: "forecast6h", label: "+6h" },
                              { key: "forecast12h", label: "+12h" },
                              { key: "forecast18h", label: "+18h" },
                            ] as const
                          ).map((h) => (
                            <button
                              key={h.key}
                              type="button"
                              data-testid={`vaac-horizon-${h.key}`}
                              onClick={() => setVaacHorizon(h.key)}
                              className={`rounded px-1.5 py-0.5 font-bold transition ${
                                vaacHorizon === h.key
                                  ? "bg-orange-600 text-white shadow-2xs"
                                  : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
                              }`}
                            >
                              {h.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1 text-[10px]">
                  <button
                    type="button"
                    data-testid="toggle-layer-kabupaten"
                    title="Batas 5 Kabupaten/Kota DIY"
                    onClick={() => setShowKabupaten((v) => !v)}
                    className={`flex items-center justify-between gap-1 rounded-md border px-1.5 py-1 font-medium transition ${
                      showKabupaten
                        ? "border-slate-400 bg-slate-100 text-slate-950"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">Kab/Kota</span>
                    </span>
                    <span className="text-[9px] font-bold">
                      {showKabupaten ? "ON" : "OFF"}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="toggle-layer-kalurahan"
                    title="Batas Kalurahan DIY (otomatis z≥11.5)"
                    onClick={() => setShowKalurahan((v) => !v)}
                    className={`flex items-center justify-between gap-1 rounded-md border px-1.5 py-1 font-medium transition ${
                      showKalurahan
                        ? "border-indigo-300 bg-indigo-50 text-indigo-950"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 truncate">
                      <Layers className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">Kalurahan</span>
                    </span>
                    <span className="text-[9px] font-bold">
                      {showKalurahan ? "ON" : "OFF"}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="toggle-layer-rivers"
                    title="7 Sungai Utama DIY"
                    onClick={() => setShowRivers((v) => !v)}
                    className={`flex items-center justify-between gap-1 rounded-md border px-1.5 py-1 font-medium transition ${
                      showRivers
                        ? "border-cyan-300 bg-cyan-50 text-cyan-950"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 truncate">
                      <Waves className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">7 Sungai</span>
                    </span>
                    <span className="text-[9px] font-bold">
                      {showRivers ? "ON" : "OFF"}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="toggle-layer-aum"
                    title={`Aset AUM & RS PKU (${regionData?.aumAssets.length ?? 0})`}
                    onClick={() => setShowAum((v) => !v)}
                    className={`flex items-center justify-between gap-1 rounded-md border px-1.5 py-1 font-medium transition ${
                      showAum
                        ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 truncate">
                      <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">AUM ({regionData?.aumAssets.length ?? 0})</span>
                    </span>
                    <span className="text-[9px] font-bold">{showAum ? "ON" : "OFF"}</span>
                  </button>
                </div>
              </div>

              {/* 5 Pilihan Peta Dasar (Satelit HD / Gelap Command / Jalan / Topo / Luring) */}
              <div className="grid grid-cols-5 gap-1 border-t border-slate-100 pt-1.5 text-[10px]">
                {(
                  [
                    { key: "satellite", label: "Satelit", title: "Satelit HD Hybrid" },
                    { key: "dark", label: "Gelap", title: "Gelap (Command Dark Mode)" },
                    { key: "osm", label: "Jalan", title: "OpenStreetMap Jalan" },
                    { key: "topo", label: "Topo", title: "Esri World Topo" },
                    { key: "offline", label: "Luring", title: "Vektor Lokal Luring" },
                  ] as const
                ).map((bm) => (
                  <button
                    key={bm.key}
                    type="button"
                    title={bm.title}
                    data-testid={`basemap-btn-${bm.key}`}
                    onClick={() => setBasemapMode(bm.key)}
                    className={`rounded-md border px-1 py-1 font-semibold transition ${
                      basemapMode === bm.key
                        ? bm.key === "dark"
                          ? "border-emerald-500 bg-[#060A13] text-emerald-300"
                          : "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {bm.label}
                  </button>
                ))}
              </div>

              <div
                role="group"
                aria-label="Pilih cakupan wilayah radar DIY atau Nasional"
                className="grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-1.5 text-[11px]"
              >
                <button
                  type="button"
                  data-testid="btn-zoom-diy"
                  aria-pressed={regionScope === "DIY"}
                  onClick={handleZoomDiy}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 font-semibold transition ${
                    regionScope === "DIY"
                      ? "bg-slate-900 text-white shadow-xs hover:bg-slate-800"
                      : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                  }`}
                >
                  <Compass className="h-3 w-3" aria-hidden="true" />
                  Fokus DIY
                </button>
                <button
                  type="button"
                  data-testid="btn-zoom-nasional"
                  aria-pressed={regionScope === "NASIONAL"}
                  onClick={handleZoomNational}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 font-semibold transition ${
                    regionScope === "NASIONAL"
                      ? "bg-slate-900 text-white shadow-xs hover:bg-slate-800"
                      : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                  }`}
                >
                  <Globe2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Seluruh Indonesia
                </button>
              </div>
              {isLive && (
                <div
                  data-testid="live-tier-legend"
                  className="flex flex-wrap items-center justify-between gap-1 rounded-md border border-slate-100 bg-slate-50/90 px-2 py-1 text-[9px] font-semibold text-slate-700"
                >
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 ring-2 ring-emerald-200" />
                    T1 Otoritas
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="inline-flex h-3 w-3 items-center justify-center rounded-full bg-amber-400 text-[8px] font-extrabold text-slate-950">
                      2
                    </span>
                    T2 Multi-Media
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-full border border-dashed border-slate-600 bg-slate-300" />
                    T3 Sinyal Awal
                  </span>
                </div>
              )}
            </>
          )}

          {/* Slot tambahan untuk filter sumber Live atau pemilih 7 skenario Simulasi */}
          {topLeftExtraSlot && (
            <div className="border-t border-slate-100 pt-1.5">{topLeftExtraSlot}</div>
          )}

          {/* Lencana status peta dasar luring bila tile online tidak tersedia */}
          {basemapMode === "offline" && (
            <div
              data-testid="offline-basemap-badge"
              className="flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-950"
            >
              <WifiOff className="h-3 w-3 shrink-0" aria-hidden="true" />
              Peta Dasar Luring (Vektor Lokal)
            </div>
          )}
        </div>
      )}

      {/* Zoom Earth-Style Prakiraan Cuaca & Angin (Live Open-Meteo / Simulasi Deterministik) */}
      {showFloatingControls && showForecastStrip && activeForecastPoint && (
        <div
          data-testid="zoom-earth-forecast-bar"
          className={`hidden md:flex flex-col gap-1.5 absolute bottom-[84px] z-10 rounded-xl border border-white/20 bg-slate-950/88 px-3 py-2 text-[11px] text-slate-100 shadow-xl backdrop-blur-md transition-all ${
            rightDrawerOpen
              ? "left-[320px] right-[486px] xl:right-auto xl:left-[calc(50%-220px)] xl:-translate-x-1/2 xl:max-w-[520px]"
              : "left-1/2 -translate-x-1/2 max-w-[540px]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide ${
                  isLive
                    ? "bg-sky-500/90 text-white"
                    : "bg-amber-400 text-slate-950"
                }`}
              >
                {isLive ? "PRAKIRAAN LIVE" : "PRAKIRAAN SIMULASI"}
              </span>
              <span className="font-bold text-white">
                {activeForecastPoint.weatherLabel}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-amber-200 font-bold">
                <Thermometer className="h-3 w-3" aria-hidden="true" />
                {activeForecastPoint.tempC}°C
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-sky-200 font-bold">
                <Droplets className="h-3 w-3" aria-hidden="true" />
                {activeForecastPoint.rainMmH} mm/j
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-cyan-200 font-bold">
                <Wind className="h-3 w-3" aria-hidden="true" />
                {activeForecastPoint.windKmh} km/j {activeForecastPoint.windDirCompass}
              </span>
            </div>

            {/* Skala Warna Radar Hujan ala Zoom Earth */}
            <div className="hidden xl:flex items-center gap-1 text-[9px] text-slate-300">
              <span>Hujan:</span>
              <span
                aria-hidden="true"
                className="h-2 w-16 rounded-full"
                style={{
                  background: RADAR_PRECIP_LEGEND.gradientCss,
                }}
              />
              <span>Ekstrem</span>
            </div>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto">
            {activeWeather.hourly.map((pt, idx) => {
              const active = idx === selectedForecastIdx;
              return (
                <button
                  key={`${pt.offsetLabel}-${idx}`}
                  type="button"
                  data-testid={`forecast-slot-${idx}`}
                  onClick={() => setSelectedForecastIdx(idx)}
                  className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                    active
                      ? "bg-sky-700 text-white shadow-xs"
                      : "bg-white/10 text-slate-200 hover:bg-white/20"
                  }`}
                >
                  {pt.offsetLabel} · {pt.rainMmH > 0 ? `${pt.rainMmH}mm` : `${pt.tempC}°`}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Tengah Bawah: Bar Animasi Radar Cuaca (Dark Frosted Glass ala Zoom Earth) */}
      {showFloatingControls && (
        <div
          data-testid="radar-timeline-bar"
          className={`absolute bottom-12 md:bottom-8 z-10 flex flex-wrap items-center gap-2 rounded-full border border-white/20 bg-slate-950/88 px-3 py-1.5 text-xs text-slate-100 shadow-xl backdrop-blur-md transition-all ${
            rightDrawerOpen
              ? "right-2 md:right-auto md:left-[314px] xl:left-[calc(50%-220px)] xl:-translate-x-1/2"
              : "right-2 md:right-auto md:left-1/2 md:-translate-x-1/2"
          }`}
        >
          <button
            type="button"
            data-testid="radar-play-toggle"
            aria-label={radarPlaying ? "Jeda animasi radar" : "Putar animasi radar"}
            onClick={() => setRadarPlaying((v) => !v)}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-500 text-white hover:bg-sky-400"
          >
            {radarPlaying ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          {isLive ? (
            <>
              {activeLiveFrame ? (
                <div className="flex items-center gap-2">
                  <span className="rounded bg-cyan-500/20 border border-cyan-400/40 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-200">
                    {activeLiveFrame.labelWib}
                  </span>
                  <input
                    type="range"
                    data-testid="radar-time-scrubber"
                    aria-label="Filter time-playback frame radar"
                    min={0}
                    max={Math.max(0, (radarData?.frames.length ?? 1) - 1)}
                    value={radarFrameIndex}
                    onChange={(e) => {
                      setRadarPlaying(false);
                      setRadarFrameIndex(Number(e.target.value));
                    }}
                    className="hidden sm:block w-16 accent-cyan-400"
                  />
                  <span className="text-[11px] font-medium text-slate-300">
                    {activeLiveFrame.kind === "nowcast" ? "Prakiraan" : "Radar Live"} (
                    {radarFrameIndex + 1}/{radarData?.frames.length ?? 0})
                  </span>
                </div>
              ) : (
                <span
                  data-testid="radar-offline-badge"
                  className="inline-flex items-center gap-1 rounded bg-amber-400/20 border border-amber-300/40 px-2 py-0.5 text-[11px] font-bold text-amber-200"
                >
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  Radar Cuaca Luring
                </span>
              )}

              <button
                type="button"
                aria-label="Segarkan radar cuaca"
                onClick={() => void loadLiveRadar(true)}
                className="inline-flex items-center gap-1 rounded-md border border-white/20 bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-slate-100 hover:bg-white/20"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Segarkan
              </button>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                data-testid="sim-zone-label"
                className="rounded border border-amber-400/50 bg-amber-400/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-200"
              >
                ZONA SIMULASI · MODEL KONSEPTUAL
              </span>
              <input
                type="range"
                data-testid="radar-time-scrubber"
                aria-label="Filter time-playback progres simulasi"
                min={0}
                max={35}
                value={simPulsePhase % 36}
                onChange={(e) => {
                  setRadarPlaying(false);
                  setSimPulsePhase(Number(e.target.value));
                }}
                className="hidden sm:block w-14 accent-amber-400"
              />
              <span className="font-mono text-[11px] font-bold text-white">
                {simClockHhmm} WIB
              </span>
              {simTimelineExtraSlot}
            </div>
          )}

          <label className="hidden lg:inline-flex items-center gap-1.5 text-[11px] text-slate-300">
            <span>Opasitas</span>
            <input
              type="range"
              aria-label="Opasitas layer radar"
              min={15}
              max={95}
              value={Math.round(radarOpacity * 100)}
              onChange={(e) => setRadarOpacity(Number(e.target.value) / 100)}
              className="w-16 accent-sky-400"
            />
          </label>
        </div>
      )}

      {/* Kotak Pencarian Peta 100% Lokal/Luring + FlyTo (Anti-Bug #4: tidak menutupi Layer Panel maupun Drawer) */}
      {showFloatingControls && (
        <div
          className={`hidden md:block absolute top-3 z-20 transition-all ${
            rightDrawerOpen
              ? "left-[296px] w-[264px]"
              : "left-[296px] w-[300px]"
          }`}
        >
          <MapSearchBox
            index={localSearchIndex}
            isOpen={activePopover === "search"}
            onOpenChange={(open) =>
              setActivePopover((prev) =>
                open ? "search" : prev === "search" ? "none" : prev
              )
            }
            onSelectResult={handleSelectLocalSearch}
          />
        </div>
      )}

      {/* Pojok Kiri Bawah: Legenda Peta Interaktif (Default Terlipat, Mutually Exclusive dengan ISPU/Search/GPS) */}
      {showLegend && (
        <MapLegend
          mode={activeMode}
          radarActive={showRadar}
          satellitePrecipActive={showSatellitePrecip}
          vaacAshActive={showVaacAsh}
          showKabupaten={showKabupaten}
          showKalurahan={showKalurahan}
          showRivers={showRivers}
          showAum={showAum}
          open={activePopover === "legend"}
          onOpenChange={(next) =>
            setActivePopover((prev) =>
              next ? "legend" : prev === "legend" ? "none" : prev
            )
          }
        />
      )}

      {/* Sebelah Tombol Legenda: Panel ISPU Terlipat & Tombol Cek Jarak GPS Relawan (Mutually Exclusive · Anti-Bug #4) */}
      {showLegend && showFloatingControls && (
        <div
          data-testid="map-bottom-left-tools"
          className="absolute bottom-12 md:bottom-9 left-[122px] z-30 flex items-center gap-1.5"
        >
          <IspuFloatingPanel
            mode={activeMode}
            lat={weatherCoords[1]}
            lng={weatherCoords[0]}
            locationLabel={
              selectedIncidentObj?.kabupatenNames[0] ??
              (regionScope === "DIY" ? "Yogyakarta (DIY)" : "Indonesia")
            }
            isOpen={activePopover === "ispu"}
            onOpenChange={(next) =>
              setActivePopover((prev) =>
                next ? "ispu" : prev === "ispu" ? "none" : prev
              )
            }
          />

          <div className="relative">
            {activePopover === "gps" && (
              <section
                data-testid="map-gps-panel"
                role="region"
                aria-label="Cek Jarak GPS ke Kejadian Terdekat"
                className="absolute bottom-full left-0 mb-2 w-[280px] max-w-[calc(100vw-136px)] rounded-xl border border-slate-300 bg-white/96 p-3 text-[11px] text-slate-900 shadow-2xl backdrop-blur-md space-y-2"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
                  <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-900">
                    <LocateFixed className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    Cek Lokasi Saya (GPS)
                  </span>
                  <button
                    type="button"
                    aria-label="Tutup panel GPS"
                    onClick={() => setActivePopover("none")}
                    className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                {gpsBusy ? (
                  <p className="text-slate-600">Membaca koordinat GPS perangkat...</p>
                ) : gpsStatus?.ok ? (
                  <div className="space-y-1.5">
                    <div className="font-mono text-[10px] text-slate-600">
                      Posisi: {gpsStatus.lat.toFixed(4)}, {gpsStatus.lng.toFixed(4)}
                    </div>
                    <div
                      data-testid="gps-safety-badge"
                      className={`inline-flex rounded px-2 py-0.5 text-[10px] font-extrabold ${
                        gpsStatus.report.safetyLevel === "ZONA_RISIKO"
                          ? "bg-rose-600 text-white"
                          : gpsStatus.report.safetyLevel === "WASPADA_DEKAT"
                            ? "bg-amber-400 text-slate-950"
                            : "bg-emerald-600 text-white"
                      }`}
                    >
                      {gpsStatus.report.safetyLevel === "ZONA_RISIKO"
                        ? "RADIUS DEKAT (≤ 10 km)"
                        : gpsStatus.report.safetyLevel === "WASPADA_DEKAT"
                          ? "WASPADA (≤ 35 km)"
                          : "RADIUS AMAN"}
                    </div>
                    <p className="text-[11px] leading-snug text-slate-800">
                      {gpsStatus.report.statusMessage}
                    </p>
                  </div>
                ) : gpsStatus ? (
                  <p
                    data-testid="gps-error-message"
                    className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[10.5px] text-amber-950"
                  >
                    {gpsStatus.message}
                  </p>
                ) : null}
              </section>
            )}

            <button
              type="button"
              data-testid="map-gps-check-btn"
              aria-expanded={activePopover === "gps"}
              onClick={() => void handleCheckGpsLocation()}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md transition ${
                activePopover === "gps"
                  ? "border-emerald-400 bg-slate-900 text-emerald-200"
                  : "border-white/25 bg-slate-900/95 text-white hover:bg-slate-800"
              }`}
            >
              <LocateFixed className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              <span className="hidden sm:inline">GPS</span>
            </button>
          </div>
        </div>
      )}

      {/* Atribusi wajib pojok kanan bawah */}
      <div
        data-testid="radar-map-attribution"
        className={`absolute bottom-1.5 z-10 max-w-[92%] rounded border border-white/15 bg-slate-950/80 px-2 py-0.5 text-[10px] font-medium text-slate-200 shadow-xs backdrop-blur transition-all ${
          rightDrawerOpen ? "right-[480px]" : "right-2"
        }`}
      >
        {RADAR_ATTRIBUTION_TEXT}
      </div>
    </div>
  );
}
