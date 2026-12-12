import type { TrustTier } from "@/lib/types/incident";
import { NASA_IMERG_LEGEND_LABEL } from "@/lib/map/smoothTileProtocol";

export type SiagaLegendLevel = "normal" | "waspada" | "siaga" | "awas";

export interface SiagaLegendItem {
  level: SiagaLegendLevel;
  label: string;
  sublabel: string;
  rgb: string;
  textColor: string;
  borderColor: string;
}

/**
 * Standar warna mutlak Tingkat Siaga sesuai Perban BMKG No. 9/2022 Ps. 8–11.
 * Seluruh pasangan warna teks memenuhi rasio kontras WCAG 2.1 AA >= 4.5:1.
 */
export const SIAGA_LEGEND_ITEMS: readonly SiagaLegendItem[] = [
  {
    level: "normal",
    label: "Normal",
    sublabel: "Tidak ada peringatan",
    rgb: "rgb(102, 255, 51)",
    textColor: "#052e16",
    borderColor: "#15803d",
  },
  {
    level: "waspada",
    label: "Waspada",
    sublabel: "Pantau intensif",
    rgb: "rgb(255, 255, 0)",
    textColor: "#1c1917",
    borderColor: "#a16207",
  },
  {
    level: "siaga",
    label: "Siaga",
    sublabel: "Siapkan pengerahan",
    rgb: "rgb(255, 192, 0)",
    textColor: "#1c1917",
    borderColor: "#b45309",
  },
  {
    level: "awas",
    label: "Awas",
    sublabel: "Tindakan segera",
    rgb: "rgb(255, 0, 0)",
    textColor: "#09090b",
    borderColor: "#991b1b",
  },
] as const;

export const SIAGA_INTERNAL_DISCLAIMER =
  "Internal MDMC (usulan) · bukan status resmi BMKG/BNPB";

export interface ResponseClassLegendItem {
  code: "C" | "B" | "A";
  scale: string;
  posko: string;
  approver: string;
  borderColor: string;
  bgColor: string;
  textColor: string;
}

export const RESPONSE_CLASS_LEGEND_ITEMS: readonly ResponseClassLegendItem[] = [
  {
    code: "C",
    scale: "Skala Daerah",
    posko: "Poskorda",
    approver: "PDM",
    borderColor: "#0f172a",
    bgColor: "#f1f5f9",
    textColor: "#0f172a",
  },
  {
    code: "B",
    scale: "Skala Wilayah",
    posko: "Poskorwil",
    approver: "PWM",
    borderColor: "#0f172a",
    bgColor: "#f1f5f9",
    textColor: "#0f172a",
  },
  {
    code: "A",
    scale: "Skala Nasional",
    posko: "Poskornas",
    approver: "PP",
    borderColor: "#0f172a",
    bgColor: "#f1f5f9",
    textColor: "#0f172a",
  },
] as const;

export interface LiveTrustTierMapStyle {
  tier: TrustTier;
  styleKind: "solid_pulse" | "amber_count" | "dashed_ring";
  pinColor: string;
  haloColor: string;
  pulseStroke: string;
  dashedStroke: string;
  textColor: string;
  labelHalo: string;
  legendLabel: string;
}

/**
 * Konstanta warna pin 3-Tier bersama untuk layer MapLibre di RadarCommandMap.tsx
 * dan simbol di MapLegend.tsx (100% identik).
 */
export const LIVE_TRUST_TIER_MAP_STYLE: Record<
  TrustTier,
  LiveTrustTierMapStyle
> = {
  TIER_1_OTORITAS: {
    tier: "TIER_1_OTORITAS",
    styleKind: "solid_pulse",
    pinColor: "#059669",
    haloColor: "#10b981",
    pulseStroke: "#34d399",
    dashedStroke: "#059669",
    textColor: "#ffffff",
    labelHalo: "#065f46",
    legendLabel: "Tier 1 · Terverifikasi Otoritas (BMKG/PVMBG/BPBD/BNPB)",
  },
  TIER_2_TERKONFIRMASI: {
    tier: "TIER_2_TERKONFIRMASI",
    styleKind: "amber_count",
    pinColor: "#f59e0b",
    haloColor: "#f59e0b",
    pulseStroke: "#fbbf24",
    dashedStroke: "#d97706",
    textColor: "#0f172a",
    labelHalo: "#92400e",
    legendLabel: "Tier 2 · Kemanusiaan / Multi-Media",
  },
  TIER_3_PERLU_VERIFIKASI: {
    tier: "TIER_3_PERLU_VERIFIKASI",
    styleKind: "dashed_ring",
    pinColor: "#64748b",
    haloColor: "#94a3b8",
    pulseStroke: "#94a3b8",
    dashedStroke: "#475569",
    textColor: "#ffffff",
    labelHalo: "#334155",
    legendLabel: "Tier 3 · Sinyal Awal (Perlu Verifikasi)",
  },
};

export const SIMULATION_HAZARD_MAP_STYLE = {
  disclaimer: "Data Simulasi · Model Konseptual",
  polygonFill: {
    awas: "#ef4444",
    siaga: "#f97316",
    waspada: "#eab308",
    default: "#0284c7",
  },
  polygonOutline: {
    awas: "#b91c1c",
    siaga: "#c2410c",
    waspada: "#a16207",
    default: "#0369a1",
  },
  pinFill: {
    awas: "#dc2626",
    siaga: "#ea580c",
    waspada: "#ca8a04",
  },
  labelHalo: {
    awas: "#991b1b",
    siaga: "#9a3412",
    waspada: "#854d0e",
  },
} as const;

export const RADAR_PRECIP_LEGEND = {
  gradientCss:
    "linear-gradient(90deg, #38bdf8 0%, #22c55e 33%, #facc15 66%, #f97316 84%, #ef4444 100%)",
  stops: [
    { label: "Ringan", color: "#38bdf8" },
    { label: "Sedang", color: "#22c55e" },
    { label: "Lebat", color: "#facc15" },
    { label: "Ekstrem", color: "#ef4444" },
  ] as const,
  simCellColors: {
    hijau: "#22c55e",
    kuning: "#facc15",
    oranye: "#f97316",
    merah: "#ef4444",
    default: "#38bdf8",
  },
  liveSourceLabel: "RainViewer Live",
  satellitePrecipLabel: NASA_IMERG_LEGEND_LABEL,
  simulationSourceLabel: "Sel Hujan Simulasi",
} as const;

export const VAAC_ASH_LEGEND_STYLE = {
  observedFill: "rgba(234, 88, 12, 0.34)",
  observedStroke: "#dc2626",
  forecastStroke: "#f59e0b",
  label: "Sebaran Abu Vulkanik (Darwin VAAC)",
} as const;

/**
 * Konstanta gaya batas administratif, sungai, aset AUM/RS PKU, Posko, & Rute QRD
 * yang dipakai bersama antara MapLibre GL dan MapLegend.tsx.
 */
export const MAP_BOUNDARY_AND_ASSET_STYLE = {
  provinceOutline: "#dc2626",
  kabupatenLineLight: "#1e293b",
  kabupatenLineDark: "#f1f5f9",
  kalurahanLineLight: "#475569",
  kalurahanLineDark: "#e2e8f0",
  kalurahanDash: [2, 2] as [number, number],
  riverLine: "#0284c7",
  poskorColor: "#0f172a",
  poskorAccent: "#10b981",
  posyanColor: "#0284c7",
  rsPkuColor: "#dc2626",
  klinikColor: "#e11d48",
  universitasColor: "#065f46",
  aumDefaultColor: "#0284c7",
  qrdRouteColor: "#059669",
  qrdRouteCasing: "#ffffff",
  qrdRouteDash: [2.5, 1.5] as [number, number],
} as const;

export function toggleMapLegendOpen(current: boolean): boolean {
  return !current;
}

export function shouldCloseLegendOnKey(key: string, isOpen: boolean): boolean {
  return isOpen && key === "Escape";
}

function parseColorChannels(color: string): [number, number, number] {
  const trimmed = color.trim();
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (rgbMatch) {
    return [
      Number(rgbMatch[1]),
      Number(rgbMatch[2]),
      Number(rgbMatch[3]),
    ];
  }
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (hexMatch) {
    const hex = hexMatch[1];
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    }
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  throw new Error(`Format warna tidak dikenali untuk perhitungan kontras: ${color}`);
}

function relativeLuminance(rgb: [number, number, number]): number {
  const linearize = (channel: number): number => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * linearize(rgb[0]) +
    0.7152 * linearize(rgb[1]) +
    0.0722 * linearize(rgb[2])
  );
}

/**
 * Menghitung rasio kontras WCAG 2.1 (1..21) antara warna teks dan warna latar.
 */
export function computeWcagContrastRatio(
  foreground: string,
  background: string
): number {
  const l1 = relativeLuminance(parseColorChannels(foreground));
  const l2 = relativeLuminance(parseColorChannels(background));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}
