export const SMOOTH_IMERG_PROTOCOL = "smooth-imerg";
export const SMOOTH_TILE_SIZE = 512;
export const SMOOTH_TILE_LRU_MAX_ENTRIES = 120;
export const SMOOTH_TILE_FILTER = "blur(5px) saturate(1.15)";
export const SMOOTH_IMERG_MAX_ZOOM = 6;
export const SMOOTH_IMERG_DEFAULT_OPACITY = 0.62;
export const SMOOTH_IMERG_FADE_DURATION_MS = 300;
export const SMOOTH_IMERG_SOURCE_ID = "smooth-imerg-source";
export const SMOOTH_IMERG_LAYER_ID = "smooth-imerg-layer";

export const NASA_IMERG_GIBS_TEMPLATE =
  "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png";

export const NASA_IMERG_LEGEND_LABEL =
  "NASA GIBS IMERG (Resolusi 10 km · Dihaluskan HD)";

const TILE_FETCH_TIMEOUT_MS = 8_000;

/**
 * Valid 1×1 transparent RGBA PNG (70 bytes) used as silent offline/error fallback
 * so MapLibre never emits console errors when NASA GIBS is unreachable.
 */
export const TRANSPARENT_1X1_PNG_BYTES = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0,
  0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120,
  218, 99, 100, 248, 207, 80, 15, 0, 3, 134, 1, 128, 90, 52, 125, 107, 0, 0, 0,
  0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

export function createTransparentPngArrayBuffer(): ArrayBuffer {
  return TRANSPARENT_1X1_PNG_BYTES.slice().buffer;
}

export function buildSmoothImergTileTemplate(
  gibsTemplate: string = NASA_IMERG_GIBS_TEMPLATE
): string {
  return `${SMOOTH_IMERG_PROTOCOL}://{z}/{x}/{y}?url=${encodeURIComponent(gibsTemplate)}`;
}

/**
 * Resolves a custom protocol URL like:
 * `smooth-imerg://6/51/33?url=https%3A%2F%2Fgibs...%2F%7Bz%7D%2F%7By%7D%2F%7Bx%7D.png`
 * into the actual upstream NASA GIBS tile URL with `{z}`, `{x}`, `{y}` filled in.
 */
export function resolveSmoothImergSourceUrl(requestUrl: string): string | null {
  const prefix = `${SMOOTH_IMERG_PROTOCOL}://`;
  if (!requestUrl.startsWith(prefix)) {
    return null;
  }

  const remainder = requestUrl.slice(prefix.length);
  const queryIndex = remainder.indexOf("?");
  if (queryIndex < 0) {
    return null;
  }

  const coordPart = remainder.slice(0, queryIndex).replace(/^\/+|\/+$/g, "");
  const queryPart = remainder.slice(queryIndex + 1);
  const segments = coordPart.split("/");
  if (segments.length < 3) {
    return null;
  }

  const [z, x, y] = segments;
  if (!/^\d+$/.test(z) || !/^\d+$/.test(x) || !/^\d+$/.test(y)) {
    return null;
  }

  const params = new URLSearchParams(queryPart);
  const encodedTemplate = params.get("url");
  if (!encodedTemplate) {
    return null;
  }

  let decodedTemplate: string;
  try {
    decodedTemplate = decodeURIComponent(encodedTemplate);
  } catch {
    decodedTemplate = encodedTemplate;
  }

  const resolved = decodedTemplate
    .replace(/\{z\}|%7Bz%7D/gi, z)
    .replace(/\{x\}|%7Bx%7D/gi, x)
    .replace(/\{y\}|%7By%7D/gi, y);

  try {
    const parsed = new URL(resolved);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export class TileLruCache {
  private readonly store = new Map<string, Uint8Array>();
  private readonly maxEntries: number;

  constructor(maxEntries = SMOOTH_TILE_LRU_MAX_ENTRIES) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  get size(): number {
    return this.store.size;
  }

  get(key: string): ArrayBuffer | null {
    const existing = this.store.get(key);
    if (!existing) {
      return null;
    }
    // Refresh recency (move to most-recently-used end)
    this.store.delete(key);
    this.store.set(key, existing);
    // Return a fresh copy so MapLibre worker transfer cannot detach cached bytes
    return existing.slice().buffer;
  }

  set(key: string, buffer: ArrayBuffer): void {
    const copy = new Uint8Array(buffer.slice(0));
    if (this.store.has(key)) {
      this.store.delete(key);
    }
    this.store.set(key, copy);
    while (this.store.size > this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
  }

  clear(): void {
    this.store.clear();
  }
}

async function decodeBlobToDrawable(blob: Blob): Promise<{
  source: CanvasImageSource;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(blob);
    return {
      source: bitmap,
      cleanup: () => {
        try {
          bitmap.close();
        } catch {
          // Ignore already-closed bitmap
        }
      },
    };
  }

  if (typeof Image !== "undefined" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    const objectUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Gagal mendecode tile gambar IMERG"));
        el.src = objectUrl;
      });
      return {
        source: img,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      };
    } catch (err) {
      URL.revokeObjectURL(objectUrl);
      throw err;
    }
  }

  throw new Error("API decode gambar browser tidak tersedia");
}

/**
 * Upscales a native 256px (10 km/px) NASA IMERG tile onto a 512×512 canvas
 * with high-quality smoothing and `blur(5px) saturate(1.15)` while preserving
 * clean alpha transparency for no-rain pixels.
 */
export async function smoothTileBlobToPngBuffer(blob: Blob): Promise<ArrayBuffer> {
  const hasOffscreenCanvas = typeof OffscreenCanvas !== "undefined";
  const hasDomCanvas =
    typeof document !== "undefined" && typeof document.createElement === "function";

  if (!hasOffscreenCanvas && !hasDomCanvas) {
    const raw = await blob.arrayBuffer();
    return raw.byteLength > 0 ? raw : createTransparentPngArrayBuffer();
  }

  const { source, cleanup } = await decodeBlobToDrawable(blob);
  try {
    if (hasOffscreenCanvas) {
      const canvas = new OffscreenCanvas(SMOOTH_TILE_SIZE, SMOOTH_TILE_SIZE);
      const ctx = canvas.getContext("2d", { alpha: true });
      if (ctx) {
        ctx.clearRect(0, 0, SMOOTH_TILE_SIZE, SMOOTH_TILE_SIZE);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.filter = SMOOTH_TILE_FILTER;
        ctx.drawImage(source, 0, 0, SMOOTH_TILE_SIZE, SMOOTH_TILE_SIZE);
        const outBlob = await canvas.convertToBlob({ type: "image/png" });
        return await outBlob.arrayBuffer();
      }
    }

    if (hasDomCanvas) {
      const canvas = document.createElement("canvas");
      canvas.width = SMOOTH_TILE_SIZE;
      canvas.height = SMOOTH_TILE_SIZE;
      const ctx = canvas.getContext("2d", { alpha: true });
      if (ctx) {
        ctx.clearRect(0, 0, SMOOTH_TILE_SIZE, SMOOTH_TILE_SIZE);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.filter = SMOOTH_TILE_FILTER;
        ctx.drawImage(source, 0, 0, SMOOTH_TILE_SIZE, SMOOTH_TILE_SIZE);
        const outBlob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob((result) => resolve(result), "image/png");
        });
        if (outBlob) {
          return await outBlob.arrayBuffer();
        }
      }
    }

    return createTransparentPngArrayBuffer();
  } finally {
    cleanup();
  }
}

export interface SmoothProtocolRequestParams {
  url: string;
}

export interface SmoothProtocolResponse {
  data: ArrayBuffer;
}

export type SmoothProtocolHandler = (
  params: SmoothProtocolRequestParams,
  abortController?: AbortController
) => Promise<SmoothProtocolResponse>;

export interface SmoothProtocolOptions {
  fetchFn?: typeof fetch;
  smoothBlobFn?: (blob: Blob) => Promise<ArrayBuffer>;
  maxCacheEntries?: number;
  timeoutMs?: number;
}

export function createSmoothImergProtocolHandler(
  options: SmoothProtocolOptions = {}
): SmoothProtocolHandler {
  const cache = new TileLruCache(
    options.maxCacheEntries ?? SMOOTH_TILE_LRU_MAX_ENTRIES
  );
  const inFlight = new Map<string, Promise<ArrayBuffer | null>>();
  const smoothBlob = options.smoothBlobFn ?? smoothTileBlobToPngBuffer;
  const timeoutMs = options.timeoutMs ?? TILE_FETCH_TIMEOUT_MS;

  return async (
    params: SmoothProtocolRequestParams,
    abortController?: AbortController
  ): Promise<SmoothProtocolResponse> => {
    const sourceUrl = resolveSmoothImergSourceUrl(params.url);
    if (!sourceUrl) {
      return { data: createTransparentPngArrayBuffer() };
    }

    const cached = cache.get(sourceUrl);
    if (cached) {
      return { data: cached };
    }

    let pending = inFlight.get(sourceUrl);
    if (!pending) {
      const fetchFn = options.fetchFn ?? globalThis.fetch;
      pending = (async (): Promise<ArrayBuffer | null> => {
        const localController = new AbortController();
        const timer = setTimeout(() => localController.abort(), timeoutMs);
        const onExternalAbort = () => localController.abort();
        abortController?.signal.addEventListener("abort", onExternalAbort, {
          once: true,
        });

        try {
          const res = await fetchFn(sourceUrl, {
            signal: localController.signal,
            mode: "cors",
          });
          if (!res.ok) {
            return null;
          }
          const blob = await res.blob();
          if (!blob || blob.size === 0) {
            return null;
          }
          const smoothed = await smoothBlob(blob);
          if (!smoothed || smoothed.byteLength === 0) {
            return null;
          }
          cache.set(sourceUrl, smoothed);
          return smoothed;
        } catch {
          return null;
        } finally {
          clearTimeout(timer);
          abortController?.signal.removeEventListener("abort", onExternalAbort);
          inFlight.delete(sourceUrl);
        }
      })();
      inFlight.set(sourceUrl, pending);
    }

    const result = await pending;
    if (!result) {
      return { data: createTransparentPngArrayBuffer() };
    }

    // Always return a fresh ArrayBuffer copy to guard against worker detachment
    return { data: result.slice(0) };
  };
}

let smoothProtocolRegistered = false;

export function resetSmoothImergProtocolRegistrationForTests(): void {
  smoothProtocolRegistered = false;
}

export interface ProtocolRegistrar {
  addProtocol: (
    customProtocol: string,
    loadFn: (
      requestParameters: { url: string },
      abortController: AbortController
    ) => Promise<{ data: ArrayBuffer }>
  ) => void;
}

export function registerSmoothImergProtocol(
  maplibre: ProtocolRegistrar,
  options: SmoothProtocolOptions = {}
): boolean {
  if (smoothProtocolRegistered) {
    return false;
  }
  const handler = createSmoothImergProtocolHandler(options);
  maplibre.addProtocol(SMOOTH_IMERG_PROTOCOL, (params, abortController) =>
    handler(params, abortController)
  );
  smoothProtocolRegistered = true;
  return true;
}
