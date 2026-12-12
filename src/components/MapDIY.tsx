"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type {
  FeatureCollection,
  LineString,
  MultiPolygon,
  Point,
  Polygon,
} from "geojson";
import { Building2, Flame, Layers, Map as MapIcon, Waves } from "lucide-react";
import type { DiyRegionPack } from "@/lib/region/diy";
import type { AumAssetRow } from "@/db/schema";
import { MapLegend } from "@/components/map/MapLegend";
import { MAP_BOUNDARY_AND_ASSET_STYLE } from "@/lib/map/legend-config";
import {
  attachMapTileErrorFallback,
  getKeylessMapStyle,
} from "@/lib/map/basemapStyles";

interface RegionApiResponse {
  ok: boolean;
  pack: DiyRegionPack;
  admin: FeatureCollection<Polygon>;
  rivers: FeatureCollection<LineString>;
  aumAssets: AumAssetRow[];
  orgSummary: {
    totalUnits: number;
    unknownCapacityUnits: number;
    unknownCapacityAum: number;
  };
}

interface SelectedInfo {
  kind: "kabupaten" | "kalurahan" | "sungai" | "aum";
  title: string;
  subtitle: string;
  details: Array<{ label: string; value: string }>;
  dataStatus: string;
}

export interface MapDIYProps {
  heightClassName?: string;
  highlightCorridors?: ReadonlyArray<"merapi" | "opak_oyo">;
  hazardOverlay?: FeatureCollection<Polygon | MultiPolygon> | null;
}

function buildAumPointsGeoJson(
  assets: readonly AumAssetRow[]
): FeatureCollection<Point> {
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
        dataStatus: a.dataStatus,
      },
      geometry: {
        type: "Point",
        coordinates: [a.lng, a.lat],
      },
    })),
  };
}

const AUM_CATEGORY_LABELS: Record<string, string> = {
  rs_pku: "RS PKU Muhammadiyah",
  klinik: "Klinik Pratama",
  sekolah: "Sekolah Muhammadiyah",
  universitas: "Perguruan Tinggi Muhammadiyah",
  masjid: "Masjid Muhammadiyah",
  gedung_dakwah: "Gedung Dakwah Muhammadiyah",
};

export function MapDIY({
  heightClassName = "h-[430px]",
  highlightCorridors = [],
  hazardOverlay = null,
}: MapDIYProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  const [data, setData] = useState<RegionApiResponse | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [showKalurahan, setShowKalurahan] = useState(true);
  const [showRivers, setShowRivers] = useState(true);
  const [showAum, setShowAum] = useState(true);
  const [showHazard, setShowHazard] = useState(true);
  const [selected, setSelected] = useState<SelectedInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/region/diy", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: RegionApiResponse | null) => {
        if (!cancelled && payload?.ok) {
          setData(payload);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMapError("Gagal memuat paket peta lokal DIY.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const kabGeoJson = useMemo<FeatureCollection<Polygon> | null>(() => {
    if (!data) return null;
    return {
      type: "FeatureCollection",
      features: data.admin.features.filter(
        (f) => f.properties?.level === "kabupaten"
      ),
    };
  }, [data]);

  const kalGeoJson = useMemo<FeatureCollection<Polygon> | null>(() => {
    if (!data) return null;
    return {
      type: "FeatureCollection",
      features: data.admin.features.filter(
        (f) => f.properties?.level === "kalurahan"
      ),
    };
  }, [data]);

  const aumGeoJson = useMemo<FeatureCollection<Point> | null>(() => {
    if (!data) return null;
    return buildAumPointsGeoJson(data.aumAssets);
  }, [data]);

  const emptyHazardGeoJson = useMemo<FeatureCollection<Polygon | MultiPolygon>>(
    () => ({ type: "FeatureCollection", features: [] }),
    []
  );
  const effectiveHazardGeoJson = hazardOverlay ?? emptyHazardGeoJson;

  useEffect(() => {
    if (!containerRef.current || !data || !kabGeoJson || !kalGeoJson || !aumGeoJson) {
      return;
    }

    // Periksa ketersediaan WebGL sebelum inisialisasi MapLibre agar headless browser bebas console error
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
      setMapError(
        "WebGL tidak tersedia di peramban ini — menampilkan ringkasan spasial DIY luring."
      );
      return;
    }

    let map: maplibregl.Map | null = null;
    let detachErrorFallback: (() => void) | null = null;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        center: [data.pack.center[0], data.pack.center[1]],
        zoom: 9.2,
        minZoom: 8,
        maxZoom: 14,
        attributionControl: false,
        style: getKeylessMapStyle("offline", {
          backgroundLayerId: "bg-land",
          backgroundColor: "#e2e8f0",
          sources: {
            "diy-kab": { type: "geojson", data: kabGeoJson },
            "diy-kal": { type: "geojson", data: kalGeoJson },
            "diy-hazard": { type: "geojson", data: effectiveHazardGeoJson },
            "diy-rivers": { type: "geojson", data: data.rivers },
            "diy-aum": { type: "geojson", data: aumGeoJson },
          },
          layers: [
            {
              id: "kab-fill",
              type: "fill",
              source: "diy-kab",
              paint: {
                "fill-color": [
                  "match",
                  ["get", "shortName"],
                  "Sleman",
                  "#d1fae5",
                  "Bantul",
                  "#e0f2fe",
                  "Kota Yogyakarta",
                  "#fef3c7",
                  "Kulon Progo",
                  "#ede9fe",
                  "Gunungkidul",
                  "#f1f5f9",
                  "#e2e8f0",
                ],
                "fill-opacity": 0.78,
              },
            },
            {
              id: "kab-outline",
              type: "line",
              source: "diy-kab",
              paint: {
                "line-color": MAP_BOUNDARY_AND_ASSET_STYLE.kabupatenLineLight,
                "line-width": 1.6,
              },
            },
            {
              id: "kal-fill",
              type: "fill",
              source: "diy-kal",
              paint: {
                "fill-color": [
                  "match",
                  ["get", "corridor"],
                  "merapi",
                  highlightCorridors.includes("merapi") ? "#f97316" : "#fb923c",
                  "opak_oyo",
                  highlightCorridors.includes("opak_oyo") ? "#0284c7" : "#38bdf8",
                  "#94a3b8",
                ],
                "fill-opacity": [
                  "case",
                  [
                    "in",
                    ["get", "corridor"],
                    ["literal", [...highlightCorridors]],
                  ],
                  0.52,
                  0.26,
                ],
              },
            },
            {
              id: "kal-outline",
              type: "line",
              source: "diy-kal",
              paint: {
                "line-color": MAP_BOUNDARY_AND_ASSET_STYLE.kalurahanLineLight,
                "line-width": 0.9,
                "line-dasharray": MAP_BOUNDARY_AND_ASSET_STYLE.kalurahanDash,
              },
            },
            {
              id: "hazard-fill",
              type: "fill",
              source: "diy-hazard",
              paint: {
                "fill-color": [
                  "match",
                  ["get", "hazardType"],
                  "lahar_dingin",
                  "#ea580c",
                  "banjir",
                  "#1d4ed8",
                  "#dc2626",
                ],
                "fill-opacity": 0.45,
              },
            },
            {
              id: "hazard-outline",
              type: "line",
              source: "diy-hazard",
              paint: {
                "line-color": [
                  "match",
                  ["get", "hazardType"],
                  "lahar_dingin",
                  "#9a3412",
                  "banjir",
                  "#1e3a8a",
                  "#991b1b",
                ],
                "line-width": 2,
              },
            },
            {
              id: "rivers-line",
              type: "line",
              source: "diy-rivers",
              paint: {
                "line-color": [
                  "match",
                  ["get", "corridor"],
                  "merapi",
                  "#dc2626",
                  "opak_oyo",
                  "#0369a1",
                  "#0284c7",
                ],
                "line-width": 2.6,
              },
            },
            {
              id: "aum-points",
              type: "circle",
              source: "diy-aum",
              paint: {
                "circle-radius": [
                  "match",
                  ["get", "category"],
                  "rs_pku",
                  7,
                  "universitas",
                  6.5,
                  "gedung_dakwah",
                  6,
                  5,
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
                  "sekolah",
                  MAP_BOUNDARY_AND_ASSET_STYLE.aumDefaultColor,
                  MAP_BOUNDARY_AND_ASSET_STYLE.qrdRouteColor,
                ],
                "circle-stroke-width": 1.8,
                "circle-stroke-color": "#ffffff",
              },
            },
          ],
        }),
      });

      map.addControl(new maplibregl.NavigationControl(), "top-right");

      map.on("click", "aum-points", (e) => {
        const props = e.features?.[0]?.properties;
        if (!props) return;
        setSelected({
          kind: "aum",
          title: String(props.name ?? "Aset AUM"),
          subtitle: AUM_CATEGORY_LABELS[String(props.category ?? "")] ?? "Aset AUM",
          details: [
            { label: "Lokasi", value: `${String(props.kalurahan)}, ${String(props.kapanewon)}, ${String(props.kabupaten)}` },
            {
              label: "Status Kapasitas",
              value:
                props.capacityStatus === "unknown"
                  ? "Tidak diketahui (unknown — tidak dihitung tersedia)"
                  : "Terdata (known)",
            },
          ],
          dataStatus: String(props.dataStatus ?? "SIMULASI"),
        });
      });

      map.on("click", "kal-fill", (e) => {
        const aumHit = map?.queryRenderedFeatures(e.point, { layers: ["aum-points"] });
        if (aumHit && aumHit.length > 0) return;
        const props = e.features?.[0]?.properties;
        if (!props) return;
        setSelected({
          kind: "kalurahan",
          title: `Kalurahan ${String(props.name ?? "")}`,
          subtitle: `Kapanewon ${String(props.kapanewon ?? "")} · Kab. ${String(props.kabupaten ?? "")}`,
          details: [
            { label: "Koridor Sungai", value: String(props.river ?? "-") },
            { label: "Populasi (SIMULASI)", value: Number(props.population ?? 0).toLocaleString("id-ID") },
            { label: "Rumah Tangga (SIMULASI)", value: Number(props.households ?? 0).toLocaleString("id-ID") },
          ],
          dataStatus: String(props.dataStatus ?? "SIMULASI"),
        });
      });

      map.on("click", "kab-fill", (e) => {
        const upperHit = map?.queryRenderedFeatures(e.point, {
          layers: ["aum-points", "kal-fill"],
        });
        if (upperHit && upperHit.length > 0) return;
        const props = e.features?.[0]?.properties;
        if (!props) return;
        setSelected({
          kind: "kabupaten",
          title: String(props.name ?? ""),
          subtitle: `${String(props.kapanewonCount ?? 0)} Kapanewon/Kemantren`,
          details: [
            { label: "Populasi (SIMULASI)", value: Number(props.population ?? 0).toLocaleString("id-ID") },
            { label: "Luas Wilayah", value: `${String(props.areaKm2 ?? 0)} km²` },
          ],
          dataStatus: String(props.dataStatus ?? "SIMULASI"),
        });
      });

      detachErrorFallback = attachMapTileErrorFallback(map, {
        onFallbackToOffline: () => {
          setMapError(
            "Ringkasan spasial DIY luring aktif (cadangan otomatis luring)."
          );
        },
        onNonBasemapError: () => {
          setMapError(
            "Ringkasan spasial DIY luring aktif (mode tanpa percepatan WebGL)."
          );
        },
      });

      mapRef.current = map;
      setMapError(null);
    } catch {
      setMapError(
        "WebGL tidak tersedia di peramban ini — menampilkan ringkasan spasial DIY luring."
      );
    }

    return () => {
      detachErrorFallback?.();
      if (map) {
        map.remove();
      }
      mapRef.current = null;
    };
  }, [data, kabGeoJson, kalGeoJson, aumGeoJson, highlightCorridors, effectiveHazardGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    if (map.getLayer("kal-fill")) {
      map.setLayoutProperty("kal-fill", "visibility", showKalurahan ? "visible" : "none");
      map.setLayoutProperty("kal-outline", "visibility", showKalurahan ? "visible" : "none");
    }
    if (map.getLayer("hazard-fill")) {
      map.setLayoutProperty("hazard-fill", "visibility", showHazard ? "visible" : "none");
      map.setLayoutProperty("hazard-outline", "visibility", showHazard ? "visible" : "none");
    }
    if (map.getLayer("rivers-line")) {
      map.setLayoutProperty("rivers-line", "visibility", showRivers ? "visible" : "none");
    }
    if (map.getLayer("aum-points")) {
      map.setLayoutProperty("aum-points", "visibility", showAum ? "visible" : "none");
    }
  }, [showKalurahan, showHazard, showRivers, showAum]);

  return (
    <div
      data-testid="map-diy-card"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <MapIcon className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">
            Peta Wilayah DIY — 5 Kab/Kota, 5 Sungai Utama, &amp; Aset AUM (100% Luring)
          </h2>
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
            SIMULASI
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setShowKalurahan((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium transition ${
              showKalurahan
                ? "border-orange-300 bg-orange-50 text-orange-950"
                : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            <Layers className="h-3 w-3" aria-hidden="true" />
            Koridor Kalurahan
          </button>
          <button
            type="button"
            onClick={() => setShowRivers((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium transition ${
              showRivers
                ? "border-sky-300 bg-sky-50 text-sky-950"
                : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            <Waves className="h-3 w-3" aria-hidden="true" />
            5 Sungai Utama
          </button>
          {effectiveHazardGeoJson.features.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHazard((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium transition ${
                showHazard
                  ? "border-red-300 bg-red-50 text-red-950"
                  : "border-slate-200 bg-white text-slate-600"
              }`}
            >
              <Flame className="h-3 w-3" aria-hidden="true" />
              Zona Bahaya ({effectiveHazardGeoJson.features.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAum((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium transition ${
              showAum
                ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            <Building2 className="h-3 w-3" aria-hidden="true" />
            Aset AUM ({data?.aumAssets.length ?? 0})
          </button>
        </div>
      </div>

      <div className={`relative w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100 ${heightClassName}`}>
        {mapError ? (
          <div className="flex h-full flex-col justify-between p-4 text-xs text-slate-700">
            <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-950">
              {mapError}
            </div>
            {data && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {data.pack.kabupaten.map((kab) => (
                  <div
                    key={kab.code}
                    className="rounded border border-slate-200 bg-white p-2"
                  >
                    <div className="font-bold text-slate-900">{kab.shortName}</div>
                    <div className="text-[11px] text-slate-600">
                      {kab.kapanewon.length} kapanewon
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div ref={containerRef} className="h-full w-full" />
        )}

        {/* Legenda Peta Interaktif (Default Terlipat di Pojok Kiri Bawah di Atas Atribusi) */}
        <MapLegend
          mode="simulation"
          radarActive={false}
          showKabupaten={true}
          showKalurahan={showKalurahan}
          showRivers={showRivers}
          showAum={showAum}
          panelId="mdis-mapdiy-legend-panel"
          className="absolute bottom-9 left-3 z-30"
        />

        {/* Atribusi lisensi wajib di sudut peta */}
        <div
          data-testid="map-diy-attribution"
          className="absolute bottom-2 right-2 max-w-[92%] rounded bg-white/95 px-2 py-1 text-[10px] font-medium text-slate-700 shadow-xs border border-slate-200"
        >
          {data?.pack.attribution ??
            "Batas administratif: HDX COD-AB (CC BY-IGO) · Sungai: OpenStreetMap (ODbL) · SIMULASI — Koordinat Pendekatan"}
        </div>
      </div>

      {selected && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">{selected.title}</span>
              <span className="ml-2 text-slate-600">{selected.subtitle}</span>
            </div>
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
              {selected.dataStatus}
            </span>
          </div>
          <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {selected.details.map((d) => (
              <div key={d.label} className="rounded bg-white px-2.5 py-1.5 border border-slate-200">
                <dt className="text-[10px] uppercase tracking-wide text-slate-500">
                  {d.label}
                </dt>
                <dd className="font-semibold text-slate-900">{d.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {data && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <span>
            Cakupan Region Pack DIY: <strong>{data.pack.totalKabupaten} kab/kota</strong> ·{" "}
            <strong>{data.pack.totalKapanewon} kapanewon/kemantren</strong> ·{" "}
            <strong>{data.pack.kalurahanKoridor.length} kalurahan koridor</strong> ·{" "}
            <strong>5 sungai utama</strong>
          </span>
          <span>
            Unit organisasi: <strong>{data.orgSummary.totalUnits}</strong> · Kapasitas{" "}
            <code>unknown</code>: <strong>{data.orgSummary.unknownCapacityUnits} unit</strong> &amp;{" "}
            <strong>{data.orgSummary.unknownCapacityAum} AUM</strong>
          </span>
        </div>
      )}
    </div>
  );
}
