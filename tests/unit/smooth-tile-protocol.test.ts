import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearRadarMemoryCache,
  getLiveRadarData,
  RADAR_CACHE_TTL_MS,
  RAINVIEWER_TILE_SIZE,
} from "@/lib/live/radar";
import {
  NASA_IMERG_GIBS_TEMPLATE,
  NASA_IMERG_LEGEND_LABEL,
  SMOOTH_IMERG_DEFAULT_OPACITY,
  SMOOTH_IMERG_PROTOCOL,
  SMOOTH_TILE_FILTER,
  SMOOTH_TILE_LRU_MAX_ENTRIES,
  SMOOTH_TILE_SIZE,
  TRANSPARENT_1X1_PNG_BYTES,
  buildSmoothImergTileTemplate,
  createSmoothImergProtocolHandler,
  registerSmoothImergProtocol,
  resetSmoothImergProtocolRegistrationForTests,
  resolveSmoothImergSourceUrl,
} from "@/lib/map/smoothTileProtocol";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const MOCK_RAINVIEWER_PAYLOAD = {
  version: "2.0",
  generated: 1765080000,
  host: "https://tilecache.rainviewer.com",
  radar: {
    past: [
      { time: 1765079400, path: "/v2/radar/1765079400" },
      { time: 1765080000, path: "/v2/radar/1765080000" },
    ],
    nowcast: [{ time: 1765080600, path: "/v2/radar/nowcast_1765080600" }],
  },
};

function makeFakePngBytes(marker: number): Uint8Array {
  const bytes = new Uint8Array(TRANSPARENT_1X1_PNG_BYTES.length + 1);
  bytes.set(TRANSPARENT_1X1_PNG_BYTES, 0);
  bytes[bytes.length - 1] = marker;
  return bytes;
}

describe("N14-1 — Smooth HD Protocol NASA IMERG & RainViewer 512px", () => {
  beforeEach(() => {
    clearRadarMemoryCache();
    resetSmoothImergProtocolRegistrationForTests();
  });

  it("menghasilkan URL tile RainViewer HD 512px dengan smoothing aktif (2/1_1.png) dan TTL cache 5 menit", async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(JSON.stringify(MOCK_RAINVIEWER_PAYLOAD), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const data = await getLiveRadarData({
      fetchFn: mockFetch,
      nowMs: () => 1_765_080_000_000,
    });

    expect(RAINVIEWER_TILE_SIZE).toBe(512);
    expect(RADAR_CACHE_TTL_MS).toBe(5 * 60 * 1000);
    expect(data.status).toBe("live");
    expect(data.cacheTtlSeconds).toBe(300);
    expect(data.frames).toHaveLength(3);

    for (const frame of data.frames) {
      expect(frame.tileUrl).toMatch(
        /^https:\/\/tilecache\.rainviewer\.com\/v2\/radar\/.+\/512\/\{z\}\/\{x\}\/\{y\}\/2\/1_1\.png$/
      );
      expect(frame.tileUrl).toContain("/512/{z}/{x}/{y}/2/1_1.png");
      expect(frame.tileUrl).not.toContain("/256/");
    }
  });

  it("membangun template smooth-imerg:// dan meresolusi koordinat {z}/{y}/{x} NASA GIBS secara akurat", () => {
    expect(SMOOTH_IMERG_PROTOCOL).toBe("smooth-imerg");
    expect(SMOOTH_TILE_SIZE).toBe(512);
    expect(SMOOTH_TILE_LRU_MAX_ENTRIES).toBe(120);
    expect(SMOOTH_TILE_FILTER).toBe("blur(5px) saturate(1.15)");
    expect(SMOOTH_IMERG_DEFAULT_OPACITY).toBe(0.62);
    expect(NASA_IMERG_LEGEND_LABEL).toBe(
      "NASA GIBS IMERG (Resolusi 10 km · Dihaluskan HD)"
    );

    const template = buildSmoothImergTileTemplate(NASA_IMERG_GIBS_TEMPLATE);
    expect(template.startsWith("smooth-imerg://{z}/{x}/{y}?url=")).toBe(true);

    // Simulasikan substitusi MapLibre untuk z=6, x=51, y=33 (wilayah Jawa/DIY)
    const requestUrl = template
      .replace("{z}", "6")
      .replace("{x}", "51")
      .replace("{y}", "33");

    const resolved = resolveSmoothImergSourceUrl(requestUrl);
    expect(resolved).toBe(
      "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate/default/default/GoogleMapsCompatible_Level6/6/33/51.png"
    );
  });

  it("melayani LRU cache hit pada permintaan ulang URL yang sama tanpa memanggil fetch kedua kalinya, dan menerapkan batas LRU", async () => {
    let counter = 0;
    const mockFetch = vi.fn(async () => {
      counter += 1;
      const body = makeFakePngBytes(counter);
      return new Response(body, {
        status: 200,
        headers: { "content-type": "image/png" },
      });
    });

    const mockSmooth = vi.fn(async (blob: Blob) => {
      const buf = await blob.arrayBuffer();
      const out = new Uint8Array(buf.byteLength + 2);
      out.set(new Uint8Array(buf), 0);
      out[buf.byteLength] = 0xaa;
      out[buf.byteLength + 1] = 0xbb;
      return out.buffer;
    });

    const handler = createSmoothImergProtocolHandler({
      fetchFn: mockFetch,
      smoothBlobFn: mockSmooth,
      maxCacheEntries: 2,
    });

    const template = buildSmoothImergTileTemplate(NASA_IMERG_GIBS_TEMPLATE);
    const tileA = template
      .replace("{z}", "6")
      .replace("{x}", "51")
      .replace("{y}", "33");
    const tileB = template
      .replace("{z}", "6")
      .replace("{x}", "52")
      .replace("{y}", "33");
    const tileC = template
      .replace("{z}", "6")
      .replace("{x}", "53")
      .replace("{y}", "33");

    // Permintaan pertama tile A -> miss -> fetch + smooth
    const resA1 = await handler({ url: tileA }, new AbortController());
    expect(resA1.data).toBeInstanceOf(ArrayBuffer);
    expect(resA1.data.byteLength).toBeGreaterThan(TRANSPARENT_1X1_PNG_BYTES.length);
    expect(Array.from(new Uint8Array(resA1.data).slice(0, 8))).toEqual(PNG_SIGNATURE);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockSmooth).toHaveBeenCalledTimes(1);

    // Permintaan ulang tile A -> LRU cache HIT (tanpa fetch maupun smooth ulang)
    const resA2 = await handler({ url: tileA }, new AbortController());
    expect(resA2.data).toBeInstanceOf(ArrayBuffer);
    expect(resA2.data.byteLength).toBe(resA1.data.byteLength);
    expect(resA2.data).not.toBe(resA1.data); // Harus fresh clone agar aman dari Worker transfer detach
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockSmooth).toHaveBeenCalledTimes(1);

    // Isi tile B lalu akses ulang A (sehingga B menjadi least-recently-used), lalu masukkan C -> B ter-evict
    await handler({ url: tileB }, new AbortController());
    await handler({ url: tileA }, new AbortController()); // refresh recency A
    await handler({ url: tileC }, new AbortController()); // evicts B
    expect(mockFetch).toHaveBeenCalledTimes(3);

    // A masih di cache (tidak fetch ulang)
    await handler({ url: tileA }, new AbortController());
    expect(mockFetch).toHaveBeenCalledTimes(3);

    // B sudah ter-evict (harus fetch ulang)
    await handler({ url: tileB }, new AbortController());
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it("mengembalikan fallback PNG transparan 1x1 tanpa melempar error saat NASA GIBS gagal atau luring dan tidak men-cache kegagalan", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("ENOTFOUND gibs.earthdata.nasa.gov"))
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(makeFakePngBytes(7), {
          status: 200,
          headers: { "content-type": "image/png" },
        })
      );

    const handler = createSmoothImergProtocolHandler({
      fetchFn: mockFetch,
      smoothBlobFn: async (blob) => blob.arrayBuffer(),
    });

    const url = buildSmoothImergTileTemplate(NASA_IMERG_GIBS_TEMPLATE)
      .replace("{z}", "6")
      .replace("{x}", "51")
      .replace("{y}", "33");

    // 1. Gagal jaringan -> fallback PNG transparan 1x1 tanpa throw
    const offlineRes = await handler({ url }, new AbortController());
    expect(offlineRes.data).toBeInstanceOf(ArrayBuffer);
    expect(new Uint8Array(offlineRes.data)).toEqual(TRANSPARENT_1X1_PNG_BYTES);
    expect(Array.from(new Uint8Array(offlineRes.data).slice(0, 8))).toEqual(
      PNG_SIGNATURE
    );

    // 2. HTTP 503 -> fallback PNG transparan 1x1 tanpa throw
    const err503Res = await handler({ url }, new AbortController());
    expect(new Uint8Array(err503Res.data)).toEqual(TRANSPARENT_1X1_PNG_BYTES);

    // 3. Koneksi pulih -> fetch ulang (karena error sebelumnya tidak di-cache) dan berhasil
    const recoveredRes = await handler({ url }, new AbortController());
    expect(recoveredRes.data.byteLength).toBe(TRANSPARENT_1X1_PNG_BYTES.length + 1);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it("mendaftarkan protokol smooth-imerg ke MapLibre secara idempoten", () => {
    const addProtocol = vi.fn();
    registerSmoothImergProtocol({ addProtocol });
    registerSmoothImergProtocol({ addProtocol });

    expect(addProtocol).toHaveBeenCalledTimes(1);
    expect(addProtocol).toHaveBeenCalledWith(
      "smooth-imerg",
      expect.any(Function)
    );
  });
});
