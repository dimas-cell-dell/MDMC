export const RAINVIEWER_API_URL =
  "https://api.rainviewer.com/public/weather-maps.json";
export const RAINVIEWER_DEFAULT_HOST = "https://tilecache.rainviewer.com";
export const RAINVIEWER_TILE_SIZE = 512;
export const RADAR_CACHE_TTL_MS = 5 * 60 * 1000;
const RADAR_FETCH_TIMEOUT_MS = 5000;

export interface LiveRadarFrame {
  time: number; // unix seconds
  labelWib: string; // mis. "12:10 WIB"
  kind: "past" | "nowcast";
  tileUrl: string; // "{host}{path}/512/{z}/{x}/{y}/2/1_1.png"
}

export interface LiveRadarResponse {
  status: "live" | "cached" | "offline";
  fetchedAt: string;
  host: string;
  frames: LiveRadarFrame[];
  cacheTtlSeconds: number;
  fallbackReason?: string;
}

interface RawRainViewerFrame {
  time?: number;
  path?: string;
}

interface RawRainViewerPayload {
  host?: string;
  radar?: {
    past?: RawRainViewerFrame[];
    nowcast?: RawRainViewerFrame[];
  };
}

interface StoredRadarCache {
  fetchedAtMs: number;
  host: string;
  frames: LiveRadarFrame[];
}

let radarMemoryCache: StoredRadarCache | null = null;

export function clearRadarMemoryCache(): void {
  radarMemoryCache = null;
}

export function formatUnixToWib(unixSeconds: number): string {
  const shiftedMs = (unixSeconds + 7 * 3600) * 1000;
  const dt = new Date(shiftedMs);
  const hh = String(dt.getUTCHours()).padStart(2, "0");
  const mm = String(dt.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm} WIB`;
}

function normalizeFrames(
  host: string,
  rawList: RawRainViewerFrame[] | undefined,
  kind: "past" | "nowcast",
  limit: number
): LiveRadarFrame[] {
  if (!Array.isArray(rawList)) {
    return [];
  }
  const cleanHost = host.replace(/\/+$/, "");
  const valid = rawList
    .filter(
      (item): item is { time: number; path: string } =>
        typeof item?.time === "number" &&
        Number.isFinite(item.time) &&
        typeof item?.path === "string" &&
        item.path.trim().length > 0
    )
    .map((item) => {
      const cleanPath = item.path.startsWith("/") ? item.path : `/${item.path}`;
      return {
        time: item.time,
        labelWib: formatUnixToWib(item.time),
        kind,
        tileUrl: `${cleanHost}${cleanPath}/${RAINVIEWER_TILE_SIZE}/{z}/{x}/{y}/2/1_1.png`,
      };
    });

  if (kind === "past") {
    return valid.slice(-limit);
  }
  return valid.slice(0, limit);
}

async function fetchRadarJsonWithTimeout(
  url: string,
  fetchFn: typeof fetch
): Promise<RawRainViewerPayload> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RADAR_FETCH_TIMEOUT_MS);
  try {
    const res = await fetchFn(url, {
      signal: controller.signal,
      headers: {
        accept: "application/json",
        "user-agent": "MDIS-MDMC/0.1 (LiveRadar)",
      },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`RainViewer HTTP ${res.status}`);
    }
    return (await res.json()) as RawRainViewerPayload;
  } finally {
    clearTimeout(timer);
  }
}

export interface GetLiveRadarOptions {
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  forceRefresh?: boolean;
}

export async function getLiveRadarData(
  options: GetLiveRadarOptions = {}
): Promise<LiveRadarResponse> {
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const now = (options.nowMs ?? (() => Date.now()))();
  const cacheTtlSeconds = Math.floor(RADAR_CACHE_TTL_MS / 1000);

  if (
    !options.forceRefresh &&
    radarMemoryCache &&
    now - radarMemoryCache.fetchedAtMs < RADAR_CACHE_TTL_MS
  ) {
    return {
      status: "cached",
      fetchedAt: new Date(radarMemoryCache.fetchedAtMs).toISOString(),
      host: radarMemoryCache.host,
      frames: radarMemoryCache.frames,
      cacheTtlSeconds,
    };
  }

  try {
    const payload = await fetchRadarJsonWithTimeout(RAINVIEWER_API_URL, fetchFn);
    const host =
      typeof payload?.host === "string" && payload.host.trim().length > 0
        ? payload.host.trim().replace(/\/+$/, "")
        : RAINVIEWER_DEFAULT_HOST;

    const pastFrames = normalizeFrames(host, payload?.radar?.past, "past", 6);
    const nowcastFrames = normalizeFrames(
      host,
      payload?.radar?.nowcast,
      "nowcast",
      3
    );
    const frames = [...pastFrames, ...nowcastFrames];

    if (frames.length === 0) {
      throw new Error("Respons RainViewer tidak memuat frame radar aktif.");
    }

    radarMemoryCache = {
      fetchedAtMs: now,
      host,
      frames,
    };

    return {
      status: "live",
      fetchedAt: new Date(now).toISOString(),
      host,
      frames,
      cacheTtlSeconds,
    };
  } catch (err: unknown) {
    const reason =
      err instanceof Error ? err.message : "Gagal menghubungi RainViewer API";
    return {
      status: "offline",
      fetchedAt: new Date(now).toISOString(),
      host: RAINVIEWER_DEFAULT_HOST,
      frames: [],
      cacheTtlSeconds,
      fallbackReason: reason,
    };
  }
}
