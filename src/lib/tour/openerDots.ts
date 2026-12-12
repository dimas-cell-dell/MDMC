/**
 * Awan titik pembuka tur (N19-2, G1): satu titik per kalurahan, dari `properties.center`
 * pada paket wilayah (`data/region/<wilayah>/kalurahan.geojson`) — tanpa geometri tambahan.
 *
 * Hanya untuk server (membaca berkas). Dipanggil oleh `app/tur/page.tsx`; hasilnya kecil
 * (tuple `[x, y, kelompok]`) sehingga tidak ada GeoJSON besar yang masuk bundel klien.
 */

import fs from "node:fs";
import path from "node:path";
import { getDiyRegionDir } from "@/lib/region/diy";
import { projectDots } from "./opener";

/** `[x, y, kelompok]` pada kanvas 0–100; kelompok = indeks kabupaten (urut abjad). */
export type OpenerDot = readonly [x: number, y: number, g: number];

export interface OpenerDotsPayload {
  dots: OpenerDot[];
  total: number;
}

interface FeatureLike {
  properties?: { center?: unknown; kabupaten?: unknown } | null;
}

function readCenter(feature: FeatureLike): [number, number] | null {
  const center = feature.properties?.center;
  if (
    Array.isArray(center) &&
    center.length >= 2 &&
    typeof center[0] === "number" &&
    typeof center[1] === "number" &&
    Number.isFinite(center[0]) &&
    Number.isFinite(center[1])
  ) {
    return [center[0], center[1]];
  }
  return null;
}

let cached: OpenerDotsPayload | null = null;

export function loadOpenerDots(): OpenerDotsPayload {
  if (cached) return cached;

  const file = path.join(getDiyRegionDir(), "kalurahan.geojson");
  if (!fs.existsSync(file)) {
    cached = { dots: [], total: 0 };
    return cached;
  }

  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { features?: FeatureLike[] };
  const features = (parsed.features ?? []).filter((f) => readCenter(f) !== null);

  const kabupaten = [
    ...new Set(features.map((f) => String(f.properties?.kabupaten ?? ""))),
  ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const groupOf = new Map(kabupaten.map((name, index) => [name, index] as const));

  const projected = projectDots(features.map((f) => readCenter(f)!));
  const dots: OpenerDot[] = projected.map((dot, index) => [
    dot.x,
    dot.y,
    groupOf.get(String(features[index]!.properties?.kabupaten ?? "")) ?? 0,
  ]);

  cached = { dots, total: dots.length };
  return cached;
}
