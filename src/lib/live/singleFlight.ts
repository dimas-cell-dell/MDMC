export const LIVE_REFRESH_TTL_MS = 60_000;
export const LIVE_FORCE_COOLDOWN_MS = 15_000;
export const LIVE_BACKOFF_SCHEDULE_MS = [120_000, 300_000, 600_000] as const;

export type LiveSourceHealthStatus = "ok" | "cached_304" | "backoff" | "offline";

export interface LiveSourceStatusEntry {
  status: LiveSourceHealthStatus;
  lastSuccessAt: string | null;
  nextRetryAt: string | null;
}

export interface LiveRefreshMeta {
  fetchedAt: string; // ISO timestamp
  nextRefreshAt: string; // ISO timestamp
  refreshIntervalSec: number; // 60
  newIncidentIds: string[]; // ID kejadian AKTIF_TERKONFIRMASI baru dibanding siklus sebelumnya
  sourcesStatus: Record<string, LiveSourceStatusEntry>;
}

/**
 * Deduplicates concurrent in-flight async operations sharing the same key.
 * If 5 callers invoke `run("key", fn)` concurrently, `fn` runs only once
 * and all 5 callers await the exact same Promise.
 */
export class SingleFlightController {
  private readonly inFlight = new Map<string, Promise<unknown>>();

  run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) {
      return existing;
    }

    let promise: Promise<T> | undefined;
    promise = Promise.resolve()
      .then(fn)
      .finally(() => {
        if (promise && this.inFlight.get(key) === promise) {
          this.inFlight.delete(key);
        }
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  isInFlight(key: string): boolean {
    return this.inFlight.has(key);
  }

  clear(): void {
    this.inFlight.clear();
  }
}

export const liveSingleFlight = new SingleFlightController();

export function runSingleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  return liveSingleFlight.run(key, fn);
}

interface StoredSourceState<T> {
  hasValue: boolean;
  value: T | undefined;
  etag: string | null;
  lastModified: string | null;
  lastSuccessAtMs: number | null;
  backoffStep: number;
  nextRetryAtMs: number | null;
  status: LiveSourceHealthStatus;
}

const conditionalSourceStore = new Map<string, StoredSourceState<unknown>>();

export function clearConditionalSourceCache(keys?: readonly string[]): void {
  if (!keys) {
    conditionalSourceStore.clear();
    return;
  }
  for (const key of keys) {
    conditionalSourceStore.delete(key);
  }
}

export function getConditionalSourcesSnapshot(): Record<
  string,
  LiveSourceStatusEntry
> {
  const snapshot: Record<string, LiveSourceStatusEntry> = {};
  for (const [key, state] of conditionalSourceStore.entries()) {
    snapshot[key] = toHealthEntry(state);
  }
  return snapshot;
}

function parseRetryAfterMs(headerVal: string | null, nowMs: number): number | null {
  if (!headerVal) return null;
  const trimmed = headerVal.trim();
  if (!trimmed) return null;
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.round(seconds * 1000);
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs) && dateMs > nowMs) {
    return dateMs - nowMs;
  }
  return null;
}

function toHealthEntry(state: StoredSourceState<unknown>): LiveSourceStatusEntry {
  return {
    status: state.status,
    lastSuccessAt:
      state.lastSuccessAtMs !== null
        ? new Date(state.lastSuccessAtMs).toISOString()
        : null,
    nextRetryAt:
      state.nextRetryAtMs !== null
        ? new Date(state.nextRetryAtMs).toISOString()
        : null,
  };
}

export interface ConditionalFetchOptions<T> {
  sourceKey: string;
  url: string;
  method?: "GET" | "POST";
  body?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  /**
   * Interval minimum antarpermintaan jaringan ke sumber ini (N20-4). Selama sukses terakhir (200/304) belum lewat
   * `minIntervalMs`, fungsi mengembalikan nilai cache TANPA menyentuh jaringan (`notModified: true`, status tetap).
   * Dipakai agar feed situs kecil (BPBD kabupaten, kanal Persyarikatan) tidak dipukul tiap siklus 60 detik.
   * Tidak mengubah perilaku backoff; kosong/0 = perilaku lama (selalu ke jaringan).
   */
  minIntervalMs?: number;
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  parseResponse: (res: Response) => Promise<T>;
}

export interface ConditionalFetchResult<T> {
  ok: boolean;
  value: T | undefined;
  notModified: boolean;
  skippedDueToBackoff: boolean;
  health: LiveSourceStatusEntry;
  httpStatus?: number;
  errorMessage?: string;
}

/**
 * Fetches an external source with:
 * - Conditional HTTP (`If-None-Match` / `If-Modified-Since`) handling `304 Not Modified` without re-parsing
 * - Per-source exponential backoff (`120s -> 300s -> 600s`) isolated strictly to failing/429 sources
 * - Automatic backoff reset to normal 60s cadence upon recovery (`200` or `304`)
 */
export async function fetchSourceWithConditionalCache<T>(
  options: ConditionalFetchOptions<T>
): Promise<ConditionalFetchResult<T>> {
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const now = (options.nowMs ?? (() => Date.now()))();
  const timeoutMs = options.timeoutMs ?? 6000;

  const prev = conditionalSourceStore.get(options.sourceKey) as
    | StoredSourceState<T>
    | undefined;

  // 1. Jika sumber ini masih dalam jendela backoff per-sumber, jangan pukul endpoint eksternal
  if (prev && prev.nextRetryAtMs !== null && now < prev.nextRetryAtMs) {
    return {
      ok: false,
      value: prev.hasValue ? prev.value : undefined,
      notModified: false,
      skippedDueToBackoff: true,
      health: toHealthEntry(prev),
      errorMessage: `Sumber ${options.sourceKey} sedang dalam backoff hingga ${new Date(prev.nextRetryAtMs).toISOString()}`,
    };
  }

  // 1b. Interval minimum per-sumber: sukses terakhir masih "segar" ⇒ pakai cache, jangan ke jaringan.
  // Hanya berlaku bila percobaan terakhir sukses (`nextRetryAtMs === null`); setelah kegagalan, jadwal backoff yang berlaku.
  if (
    options.minIntervalMs !== undefined &&
    options.minIntervalMs > 0 &&
    prev?.hasValue &&
    prev.lastSuccessAtMs !== null &&
    prev.nextRetryAtMs === null &&
    now - prev.lastSuccessAtMs < options.minIntervalMs
  ) {
    return {
      ok: true,
      value: prev.value,
      notModified: true,
      skippedDueToBackoff: false,
      health: toHealthEntry(prev),
    };
  }

  const method = options.method ?? "GET";
  // 2. Bangun header conditional GET bila cache sebelumnya tersedia
  const reqHeaders: Record<string, string> = {
    ...(options.headers ?? {}),
  };
  if (method === "GET" && prev?.hasValue) {
    if (prev.etag) {
      reqHeaders["if-none-match"] = prev.etag;
    }
    if (prev.lastModified) {
      reqHeaders["if-modified-since"] = prev.lastModified;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const recordFailure = (
    healthStatus: "backoff" | "offline",
    errorMessage: string,
    httpStatus?: number,
    retryAfterHeader?: string | null
  ): ConditionalFetchResult<T> => {
    const nextStep = Math.min(
      (prev?.backoffStep ?? 0) + 1,
      LIVE_BACKOFF_SCHEDULE_MS.length
    );
    const scheduleMs = LIVE_BACKOFF_SCHEDULE_MS[nextStep - 1];
    const retryAfterMs = parseRetryAfterMs(retryAfterHeader ?? null, now);
    const maxBackoffMs =
      LIVE_BACKOFF_SCHEDULE_MS[LIVE_BACKOFF_SCHEDULE_MS.length - 1];
    const effectiveBackoffMs =
      retryAfterMs !== null
        ? Math.max(scheduleMs, Math.min(retryAfterMs, maxBackoffMs))
        : scheduleMs;
    const nextRetryAtMs = now + effectiveBackoffMs;

    const updated: StoredSourceState<T> = {
      hasValue: prev?.hasValue ?? false,
      value: prev?.value,
      etag: prev?.etag ?? null,
      lastModified: prev?.lastModified ?? null,
      lastSuccessAtMs: prev?.lastSuccessAtMs ?? null,
      backoffStep: nextStep,
      nextRetryAtMs,
      status: healthStatus,
    };
    conditionalSourceStore.set(
      options.sourceKey,
      updated as StoredSourceState<unknown>
    );

    return {
      ok: false,
      value: updated.hasValue ? updated.value : undefined,
      notModified: false,
      skippedDueToBackoff: false,
      health: toHealthEntry(updated),
      httpStatus,
      errorMessage,
    };
  };

  try {
    const res = await fetchFn(options.url, {
      method,
      body: method === "POST" ? options.body : undefined,
      signal: controller.signal,
      headers: reqHeaders,
      cache: "no-store",
    });

    // 3. HTTP 304 Not Modified -> pertahankan cache lama tanpa parsing ulang XML/JSON
    if (res.status === 304 && prev?.hasValue) {
      const updated: StoredSourceState<T> = {
        hasValue: true,
        value: prev.value,
        etag: res.headers.get("etag") ?? prev.etag,
        lastModified: res.headers.get("last-modified") ?? prev.lastModified,
        lastSuccessAtMs: now,
        backoffStep: 0,
        nextRetryAtMs: null,
        status: "cached_304",
      };
      conditionalSourceStore.set(
        options.sourceKey,
        updated as StoredSourceState<unknown>
      );
      return {
        ok: true,
        value: updated.value,
        notModified: true,
        skippedDueToBackoff: false,
        health: toHealthEntry(updated),
        httpStatus: 304,
      };
    }

    // 4. Penanganan non-2xx: 429 & 5xx masuk 'backoff'; 4xx lain masuk 'offline'
    if (!res.ok) {
      const isBackoffStatus = res.status === 429 || res.status >= 500;
      return recordFailure(
        isBackoffStatus ? "backoff" : "offline",
        `HTTP ${res.status} untuk ${options.sourceKey}`,
        res.status,
        res.headers.get("retry-after")
      );
    }

    // 5. HTTP 200 OK -> parsing payload & simpan ETag / Last-Modified, reset backoff ke normal
    const parsed = await options.parseResponse(res);
    const updated: StoredSourceState<T> = {
      hasValue: true,
      value: parsed,
      etag: res.headers.get("etag"),
      lastModified: res.headers.get("last-modified"),
      lastSuccessAtMs: now,
      backoffStep: 0,
      nextRetryAtMs: null,
      status: "ok",
    };
    conditionalSourceStore.set(
      options.sourceKey,
      updated as StoredSourceState<unknown>
    );

    return {
      ok: true,
      value: parsed,
      notModified: false,
      skippedDueToBackoff: false,
      health: toHealthEntry(updated),
      httpStatus: res.status,
    };
  } catch (err: unknown) {
    const isAbort =
      err instanceof Error &&
      (err.name === "AbortError" || /abort|timeout/i.test(err.message));
    const reason =
      err instanceof Error ? err.message : `Gagal fetch ${options.sourceKey}`;
    return recordFailure(isAbort ? "backoff" : "offline", reason);
  } finally {
    clearTimeout(timer);
  }
}
