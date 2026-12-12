import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  FORBIDDEN_API_KEY_MAP_PROVIDERS,
  attachMapTileErrorFallback,
  getKeylessMapStyle,
  getKeylessRasterTileConfig,
  hasForbiddenApiKeyMapUrl,
  type KeylessMapTheme,
  type MapTileErrorEventLike,
} from "@/lib/map/basemapStyles";

function collectSourceFiles(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (
      entry.isFile() &&
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx"))
    ) {
      files.push(full);
    }
  }
  return files;
}

describe("N16-1 — Audit & Penyatuan Basemap Bebas API Key (basemapStyles.ts)", () => {
  it("getKeylessMapStyle mengembalikan StyleSpecification MapLibre v8 valid untuk semua tema tanpa URL ber-API-key", () => {
    const themes: readonly KeylessMapTheme[] = [
      "dark",
      "voyager",
      "satellite",
      "topo",
      "offline",
    ];

    for (const theme of themes) {
      const style = getKeylessMapStyle(theme);
      expect(style.version).toBe(8);
      expect(style.sources).toBeDefined();
      expect(Array.isArray(style.layers)).toBe(true);
      expect(style.layers.length).toBeGreaterThan(0);

      const serialized = JSON.stringify(style);
      expect(hasForbiddenApiKeyMapUrl(serialized)).toEqual([]);

      const cfg = getKeylessRasterTileConfig(theme);
      expect(cfg.attribution.length).toBeGreaterThan(5);

      if (theme === "offline") {
        expect(Object.keys(style.sources)).toHaveLength(0);
        expect(cfg.primaryTileUrl).toBeNull();
      } else {
        expect(cfg.primaryTileUrl).toMatch(/^https:\/\//);
        expect(style.sources["basemap-raster"]).toBeDefined();
      }
    }

    // Alias 'osm' harus dipetakan identik ke tema terang bebas API key ('voyager')
    const osmCfg = getKeylessRasterTileConfig("osm");
    const voyagerCfg = getKeylessRasterTileConfig("voyager");
    expect(osmCfg.primaryTileUrl).toBe(voyagerCfg.primaryTileUrl);
  });

  it("attachMapTileErrorFallback menangkap error tile 401/403/404 atau jaringan putus dan otomatis jatuh ke offline tanpa throw", () => {
    const listeners = new Map<string, (ev: MapTileErrorEventLike) => void>();
    const existingLayers = new Set<string>([
      "basemap-raster-layer",
      "basemap-labels-layer",
      "basemap-roads-layer",
    ]);
    const existingSources = new Set<string>([
      "basemap-raster",
      "basemap-labels",
      "basemap-roads",
    ]);

    const fakeMap = {
      on: vi.fn((event: "error", cb: (ev: MapTileErrorEventLike) => void) => {
        listeners.set(event, cb);
      }),
      off: vi.fn((event: "error") => {
        listeners.delete(event);
      }),
      getLayer: vi.fn((id: string) => (existingLayers.has(id) ? { id } : undefined)),
      removeLayer: vi.fn((id: string) => {
        existingLayers.delete(id);
      }),
      getSource: vi.fn((id: string) => (existingSources.has(id) ? { id } : undefined)),
      removeSource: vi.fn((id: string) => {
        existingSources.delete(id);
      }),
    };

    const onFallbackToOffline = vi.fn();
    const detach = attachMapTileErrorFallback(fakeMap, {
      onFallbackToOffline,
    });

    const errHandler = listeners.get("error");
    expect(errHandler).toBeDefined();

    // Simulasikan tile basemap mengembalikan HTTP 403
    errHandler?.({
      sourceId: "basemap-raster",
      error: { status: 403, message: "Forbidden / API key required" },
    });

    expect(onFallbackToOffline).toHaveBeenCalledTimes(1);
    expect(fakeMap.removeLayer).toHaveBeenCalledWith("basemap-raster-layer");
    expect(fakeMap.removeSource).toHaveBeenCalledWith("basemap-raster");

    // Pastikan detach membersihkan listener dengan aman
    detach();
    expect(fakeMap.off).toHaveBeenCalledWith("error", errHandler);
  });

  it("memindai seluruh file .ts/.tsx di src/: 0 referensi URL peta ber-API-key dan semua maplibregl.Map memakai getKeylessMapStyle", () => {
    const srcDir = path.join(process.cwd(), "src");
    const basemapStylesFile = path.resolve(
      srcDir,
      "lib",
      "map",
      "basemapStyles.ts"
    );
    const files = collectSourceFiles(srcDir);
    expect(files.length).toBeGreaterThan(20);

    const forbiddenHits: string[] = [];
    const nonUnifiedMapFiles: string[] = [];
    let mapComponentCount = 0;

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, "utf8");
      const rel = path.relative(process.cwd(), filePath);

      // Kecualikan daftar konstanta blocklist di dalam basemapStyles.ts sendiri
      if (path.resolve(filePath) !== basemapStylesFile) {
        const lower = content.toLowerCase();
        for (const provider of FORBIDDEN_API_KEY_MAP_PROVIDERS) {
          if (lower.includes(provider)) {
            forbiddenHits.push(`${rel} mengandung '${provider}'`);
          }
        }
      }

      if (/\bnew\s+maplibregl\.Map\s*\(/.test(content)) {
        mapComponentCount += 1;
        const usesKeylessStyle = content.includes("getKeylessMapStyle");
        const usesFallback = content.includes("attachMapTileErrorFallback");
        if (!usesKeylessStyle || !usesFallback) {
          nonUnifiedMapFiles.push(
            `${rel} (getKeylessMapStyle=${usesKeylessStyle}, attachMapTileErrorFallback=${usesFallback})`
          );
        }
      }
    }

    expect(mapComponentCount).toBeGreaterThanOrEqual(2);
    expect(forbiddenHits).toEqual([]);
    expect(nonUnifiedMapFiles).toEqual([]);
  });
});
