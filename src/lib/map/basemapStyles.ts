import type maplibregl from "maplibre-gl";

/**
 * Daftar penyedia tile peta berbayar atau yang mewajibkan API key
 * (termasuk basemaps.cartocdn.com yang mengembalikan gambar HTTP 200 "API KEY REQUIRED").
 * Seluruh domain berikut dilarang digunakan pada komponen peta MDIS.
 */
export const FORBIDDEN_API_KEY_MAP_PROVIDERS = [
  "maptiler.com",
  "stadiamaps.com",
  "api.mapbox.com",
  "thunderforest.com",
  "basemaps.cartocdn.com",
] as const;

/**
 * Tema basemap terpadu yang 100% bebas API key.
 * - `dark`     : Esri World Dark Gray Base + Reference (default Command Center & Tur 20 Bab)
 * - `voyager`  : OpenStreetMap Standard (alias kompatibel: `osm`)
 * - `satellite`: Esri World Imagery + Transportation + Boundaries/Labels
 * - `topo`     : Esri World Topo Map
 * - `offline`  : Vektor lokal 100% luring (tanpa tile eksternal)
 */
export type KeylessMapTheme =
  | "dark"
  | "voyager"
  | "satellite"
  | "topo"
  | "offline";

export type KeylessMapThemeInput = KeylessMapTheme | "osm";

export const KEYLESS_TILE_URLS = {
  darkBase:
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  darkReference:
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
  voyager: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  satellite:
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  satelliteRoads:
    "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
  satelliteLabels:
    "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
  topo: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
} as const;

export const KEYLESS_ATTRIBUTIONS: Readonly<Record<KeylessMapTheme, string>> = {
  dark: "© Esri Dark Gray Canvas · OpenStreetMap contributors · Batas Kemendagri DIY (MIT)",
  voyager: "© OpenStreetMap contributors (ODbL) · Batas Kemendagri DIY (MIT)",
  satellite:
    "© Esri World Imagery · OpenStreetMap contributors · RainViewer · NASA GIBS · Batas Kemendagri DIY (MIT)",
  topo: "© Esri World Topo Map · OpenStreetMap contributors · Batas Kemendagri DIY (MIT)",
  offline:
    "Peta Vektor Lokal Luring MDIS · Batas Kemendagri DIY (MIT) · Sungai OpenStreetMap (ODbL)",
};

export interface KeylessOverlayRasterSpec {
  sourceId: "basemap-roads" | "basemap-labels";
  layerId: "basemap-roads-layer" | "basemap-labels-layer";
  tileUrl: string;
  opacity: number;
  maxzoom: number;
}

export interface KeylessRasterTileConfig {
  theme: KeylessMapTheme;
  primaryTileUrl: string | null;
  primaryOpacity: number;
  primaryMaxzoom: number;
  overlays: readonly KeylessOverlayRasterSpec[];
  backgroundColor: string;
  isDarkSurface: boolean;
  attribution: string;
}

export interface KeylessStyleOptions {
  backgroundColor?: string;
  backgroundLayerId?: string;
  glyphs?: string;
  sources?: maplibregl.StyleSpecification["sources"];
  layers?: maplibregl.LayerSpecification[];
}

export function normalizeKeylessTheme(
  theme: KeylessMapThemeInput
): KeylessMapTheme {
  return theme === "osm" ? "voyager" : theme;
}

export function getKeylessRasterTileConfig(
  themeInput: KeylessMapThemeInput
): KeylessRasterTileConfig {
  const theme = normalizeKeylessTheme(themeInput);

  switch (theme) {
    case "dark":
      return {
        theme: "dark",
        primaryTileUrl: KEYLESS_TILE_URLS.darkBase,
        primaryOpacity: 0.92,
        primaryMaxzoom: 16,
        overlays: [
          {
            sourceId: "basemap-labels",
            layerId: "basemap-labels-layer",
            tileUrl: KEYLESS_TILE_URLS.darkReference,
            opacity: 0.85,
            maxzoom: 16,
          },
        ],
        backgroundColor: "#060A13",
        isDarkSurface: true,
        attribution: KEYLESS_ATTRIBUTIONS.dark,
      };
    case "satellite":
      return {
        theme: "satellite",
        primaryTileUrl: KEYLESS_TILE_URLS.satellite,
        primaryOpacity: 1,
        primaryMaxzoom: 19,
        overlays: [
          {
            sourceId: "basemap-roads",
            layerId: "basemap-roads-layer",
            tileUrl: KEYLESS_TILE_URLS.satelliteRoads,
            opacity: 0.45,
            maxzoom: 19,
          },
          {
            sourceId: "basemap-labels",
            layerId: "basemap-labels-layer",
            tileUrl: KEYLESS_TILE_URLS.satelliteLabels,
            opacity: 0.92,
            maxzoom: 19,
          },
        ],
        backgroundColor: "#0c1929",
        isDarkSurface: true,
        attribution: KEYLESS_ATTRIBUTIONS.satellite,
      };
    case "topo":
      return {
        theme: "topo",
        primaryTileUrl: KEYLESS_TILE_URLS.topo,
        primaryOpacity: 1,
        primaryMaxzoom: 19,
        overlays: [],
        backgroundColor: "#e8f4f8",
        isDarkSurface: false,
        attribution: KEYLESS_ATTRIBUTIONS.topo,
      };
    case "voyager":
      return {
        theme: "voyager",
        primaryTileUrl: KEYLESS_TILE_URLS.voyager,
        primaryOpacity: 1,
        primaryMaxzoom: 19,
        overlays: [],
        backgroundColor: "#e8f4f8",
        isDarkSurface: false,
        attribution: KEYLESS_ATTRIBUTIONS.voyager,
      };
    case "offline":
    default:
      return {
        theme: "offline",
        primaryTileUrl: null,
        primaryOpacity: 1,
        primaryMaxzoom: 19,
        overlays: [],
        backgroundColor: "#0b1120",
        isDarkSurface: true,
        attribution: KEYLESS_ATTRIBUTIONS.offline,
      };
  }
}

/**
 * Single Source of Truth pembuat `StyleSpecification` MapLibre GL v8
 * yang 100% bebas API key + siap fallback vektor lokal luring.
 */
export function getKeylessMapStyle(
  themeInput: KeylessMapThemeInput,
  options: KeylessStyleOptions = {}
): maplibregl.StyleSpecification {
  const cfg = getKeylessRasterTileConfig(themeInput);
  const bgLayerId = options.backgroundLayerId ?? "bg-canvas";
  const bgColor = options.backgroundColor ?? cfg.backgroundColor;

  const sources: maplibregl.StyleSpecification["sources"] = {
    ...(options.sources ?? {}),
  };

  const baseLayers: maplibregl.LayerSpecification[] = [
    {
      id: bgLayerId,
      type: "background",
      paint: {
        "background-color": bgColor,
      },
    },
  ];

  if (cfg.primaryTileUrl) {
    sources["basemap-raster"] = {
      type: "raster",
      tiles: [cfg.primaryTileUrl],
      tileSize: 256,
      maxzoom: cfg.primaryMaxzoom,
      attribution: cfg.attribution,
    };
    baseLayers.push({
      id: "basemap-raster-layer",
      type: "raster",
      source: "basemap-raster",
      paint: {
        "raster-opacity": cfg.primaryOpacity,
      },
    });

    for (const overlay of cfg.overlays) {
      sources[overlay.sourceId] = {
        type: "raster",
        tiles: [overlay.tileUrl],
        tileSize: 256,
        maxzoom: overlay.maxzoom,
      };
      baseLayers.push({
        id: overlay.layerId,
        type: "raster",
        source: overlay.sourceId,
        paint: {
          "raster-opacity": overlay.opacity,
        },
      });
    }
  }

  const extraLayers = (options.layers ?? []).filter((l) => l.id !== bgLayerId);

  const style: maplibregl.StyleSpecification = {
    version: 8,
    sources,
    layers: [...baseLayers, ...extraLayers],
  };

  if (options.glyphs) {
    style.glyphs = options.glyphs;
  }

  return style;
}

/**
 * Memeriksa apakah suatu teks/URL mengandung domain peta berbayar/ber-API-key.
 */
export function hasForbiddenApiKeyMapUrl(text: string): string[] {
  const lower = text.toLowerCase();
  return FORBIDDEN_API_KEY_MAP_PROVIDERS.filter((provider) =>
    lower.includes(provider)
  );
}

export interface MapTileErrorEventLike {
  sourceId?: string;
  error?: {
    status?: number;
    message?: string;
  };
}

export interface MapErrorFallbackTarget {
  on: (event: "error", listener: (ev: MapTileErrorEventLike) => void) => unknown;
  off?: (event: "error", listener: (ev: MapTileErrorEventLike) => void) => unknown;
  getLayer: (id: string) => unknown;
  removeLayer: (id: string) => unknown;
  getSource: (id: string) => unknown;
  removeSource: (id: string) => unknown;
}

export interface AttachMapTileErrorFallbackOptions {
  /** Dipanggil saat tile basemap gagal dimuat (401/403/404 atau luring) setelah layer raster dibersihkan. */
  onFallbackToOffline?: (ev: MapTileErrorEventLike) => void;
  /** Dipanggil opsional untuk error non-basemap (mis. galat konteks WebGL). */
  onNonBasemapError?: (ev: MapTileErrorEventLike) => void;
}

const BASEMAP_RASTER_LAYER_IDS = [
  "basemap-labels-layer",
  "basemap-roads-layer",
  "basemap-raster-layer",
] as const;

const BASEMAP_RASTER_SOURCE_IDS = [
  "basemap-labels",
  "basemap-roads",
  "basemap-raster",
] as const;

function isTileLoadFailure(ev: MapTileErrorEventLike): boolean {
  if (
    ev.sourceId &&
    BASEMAP_RASTER_SOURCE_IDS.includes(
      ev.sourceId as (typeof BASEMAP_RASTER_SOURCE_IDS)[number]
    )
  ) {
    return true;
  }
  const status = ev.error?.status;
  if (status === 401 || status === 403 || status === 404 || status === 429) {
    return true;
  }
  const msg = (ev.error?.message ?? "").toLowerCase();
  if (
    msg.includes("api key") ||
    msg.includes("apikey") ||
    msg.includes("forbidden") ||
    msg.includes("unauthorized") ||
    msg.includes("failed to fetch")
  ) {
    return true;
  }
  return false;
}

/**
 * Membersihkan seluruh layer & source raster basemap dari instance MapLibre dengan aman.
 */
export function removeBasemapRasterLayers(map: MapErrorFallbackTarget): void {
  try {
    for (const layerId of BASEMAP_RASTER_LAYER_IDS) {
      if (map.getLayer(layerId)) {
        map.removeLayer(layerId);
      }
    }
    for (const sourceId of BASEMAP_RASTER_SOURCE_IDS) {
      if (map.getSource(sourceId)) {
        map.removeSource(sourceId);
      }
    }
  } catch {
    // Abaikan apabila peta sedang dalam proses unmount
  }
}

/**
 * Memasang auto-fallback anti-error tile pada instance MapLibre GL.
 * Jika tile gagal dimuat (HTTP 401/403/404 atau jaringan putus), layer raster
 * segera dibersihkan dan callback fallback ke style `'offline'` dipanggil halus.
 */
export function attachMapTileErrorFallback(
  map: MapErrorFallbackTarget,
  options: AttachMapTileErrorFallbackOptions = {}
): () => void {
  const handleError = (ev: MapTileErrorEventLike) => {
    if (isTileLoadFailure(ev)) {
      removeBasemapRasterLayers(map);
      options.onFallbackToOffline?.(ev);
      return;
    }
    options.onNonBasemapError?.(ev);
  };

  map.on("error", handleError);

  return () => {
    try {
      map.off?.("error", handleError);
    } catch {
      // Abaikan saat instance peta sudah dibongkar
    }
  };
}
