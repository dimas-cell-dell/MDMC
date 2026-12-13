import { eq } from "drizzle-orm";
import { getReadyOpsDb } from "@/db";
import { liveCache } from "@/db/schema";
import {
  clearConditionalSourceCache,
  fetchSourceWithConditionalCache,
  type LiveSourceStatusEntry,
} from "@/lib/live/singleFlight";

export const BMKG_AUTOGEMPA_URL =
  "https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json";
export const BMKG_DIRASAKAN_URL =
  "https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json";

export const BMKG_CACHE_KEY = "bmkg_tews_v1";
export const BMKG_CACHE_TTL_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4500;

export interface BmkgQuakeItem {
  tanggal: string;
  jam: string;
  dateTime: string;
  coordinates: string;
  lintang: string;
  bujur: string;
  magnitude: string;
  kedalaman: string;
  wilayah: string;
  potensi: string;
  dirasakan: string;
  shakemap?: string;
}

export interface BmkgLivePayload {
  ok: true;
  source: "live" | "cache" | "snapshot";
  statusLabel: "Live BMKG" | "Cache Luring";
  officialStatusLabel: string;
  isOfflineFallback: boolean;
  cached: boolean;
  fetchedAt: string;
  cacheTtlSeconds: number;
  fallbackReason?: string;
  latest: BmkgQuakeItem;
  feltList: BmkgQuakeItem[];
  sourcesStatus?: Record<string, LiveSourceStatusEntry>;
}

interface RawBmkgGempa {
  Tanggal?: string;
  Jam?: string;
  DateTime?: string;
  Coordinates?: string;
  Lintang?: string;
  Bujur?: string;
  Magnitude?: string;
  Kedalaman?: string;
  Wilayah?: string;
  Potensi?: string;
  Dirasakan?: string;
  Shakemap?: string;
}

interface StoredBmkgData {
  fetchedAtMs: number;
  latest: BmkgQuakeItem;
  feltList: BmkgQuakeItem[];
}

const OFFLINE_SNAPSHOT_DATA: {
  fetchedAt: string;
  latest: BmkgQuakeItem;
  feltList: BmkgQuakeItem[];
} = {
  fetchedAt: "2026-12-06T22:00:00.000Z",
  latest: {
    tanggal: "06 Des 2026",
    jam: "22:00:00 WIB",
    dateTime: "2026-12-06T15:00:00+00:00",
    coordinates: "-8.78,110.21",
    lintang: "8.78 LS",
    bujur: "110.21 BT",
    magnitude: "4.6",
    kedalaman: "24 km",
    wilayah: "Pusat gempa berada di laut 95 km BaratDaya Bantul (Snapshot Luring)",
    potensi: "Tidak berpotensi tsunami",
    dirasakan: "II-III Bantul, II Gunungkidul, II Yogyakarta",
  },
  feltList: [
    {
      tanggal: "06 Des 2026",
      jam: "22:00:00 WIB",
      dateTime: "2026-12-06T15:00:00+00:00",
      coordinates: "-8.78,110.21",
      lintang: "8.78 LS",
      bujur: "110.21 BT",
      magnitude: "4.6",
      kedalaman: "24 km",
      wilayah:
        "Pusat gempa berada di laut 95 km BaratDaya Bantul (Snapshot Luring)",
      potensi: "Tidak berpotensi tsunami",
      dirasakan: "II-III Bantul, II Gunungkidul, II Yogyakarta",
    },
    {
      tanggal: "05 Des 2026",
      jam: "14:22:10 WIB",
      dateTime: "2026-12-05T07:22:10+00:00",
      coordinates: "-8.12,107.88",
      lintang: "8.12 LS",
      bujur: "107.88 BT",
      magnitude: "4.9",
      kedalaman: "32 km",
      wilayah:
        "Pusat gempa berada di laut 78 km BaratDaya Garut (Snapshot Luring)",
      potensi: "Tidak berpotensi tsunami",
      dirasakan: "III Garut, II Tasikmalaya, II Bandung",
    },
    {
      tanggal: "04 Des 2026",
      jam: "09:41:05 WIB",
      dateTime: "2026-12-04T02:41:05+00:00",
      coordinates: "-8.65,116.42",
      lintang: "8.65 LS",
      bujur: "116.42 BT",
      magnitude: "4.3",
      kedalaman: "16 km",
      wilayah:
        "Pusat gempa berada di darat 18 km TimurLaut Lombok Timur (Snapshot Luring)",
      potensi: "Gempa ini dirasakan untuk diteruskan pada masyarakat",
      dirasakan: "III Lombok Timur, II Mataram",
    },
  ],
};

let memoryCache: StoredBmkgData | null = null;

export function clearBmkgMemoryCache(): void {
  memoryCache = null;
  clearConditionalSourceCache(["bmkg_autogempa", "bmkg_dirasakan"]);
}

function normalizeGempa(raw: RawBmkgGempa | undefined): BmkgQuakeItem | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const magnitude = String(raw.Magnitude ?? "").trim();
  const wilayah = String(raw.Wilayah ?? "").trim();
  if (!magnitude || !wilayah) {
    return null;
  }
  return {
    tanggal: String(raw.Tanggal ?? "-").trim(),
    jam: String(raw.Jam ?? "-").trim(),
    dateTime: String(raw.DateTime ?? "").trim(),
    coordinates: String(raw.Coordinates ?? "-").trim(),
    lintang: String(raw.Lintang ?? "-").trim(),
    bujur: String(raw.Bujur ?? "-").trim(),
    magnitude,
    kedalaman: String(raw.Kedalaman ?? "-").trim(),
    wilayah,
    potensi: String(raw.Potensi ?? "Belum ada keterangan potensi").trim(),
    dirasakan: String(raw.Dirasakan ?? "-").trim(),
    shakemap: raw.Shakemap ? String(raw.Shakemap).trim() : undefined,
  };
}

async function fetchJsonWithTimeout(
  url: string,
  fetchFn: typeof fetch
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetchFn(url, {
      signal: controller.signal,
      headers: {
        accept: "application/json",
        "user-agent": "MDIS-MDMC/0.1 (LiveMonitor)",
      },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`BMKG HTTP ${res.status} untuk ${url}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function readDbCache(): Promise<StoredBmkgData | null> {
  try {
    const { db } = await getReadyOpsDb();
    const rows = await db
      .select()
      .from(liveCache)
      .where(eq(liveCache.key, BMKG_CACHE_KEY))
      .limit(1);
    const row = rows[0];
    if (!row) {
      return null;
    }
    const parsed = JSON.parse(row.payloadJson) as {
      latest?: BmkgQuakeItem;
      feltList?: BmkgQuakeItem[];
    };
    if (!parsed.latest || !Array.isArray(parsed.feltList)) {
      return null;
    }
    return {
      fetchedAtMs: row.fetchedAt,
      latest: parsed.latest,
      feltList: parsed.feltList,
    };
  } catch {
    return null;
  }
}

async function writeDbCache(data: StoredBmkgData): Promise<void> {
  try {
    const { db } = await getReadyOpsDb();
    const payloadJson = JSON.stringify({
      latest: data.latest,
      feltList: data.feltList,
    });
    await db
      .insert(liveCache)
      .values({
        key: BMKG_CACHE_KEY,
        payloadJson,
        fetchedAt: data.fetchedAtMs,
        source: "live",
      })
      .onConflictDoUpdate({
        target: liveCache.key,
        set: {
          payloadJson,
          fetchedAt: data.fetchedAtMs,
          source: "live",
        },
      });
  } catch {
    // Tetap lanjut memakai memory cache jika penulisan cache DB gagal
  }
}

export interface GetBmkgOptions {
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  forceRefresh?: boolean;
  ttlMs?: number;
  useConditionalCache?: boolean;
}

export async function getBmkgLiveData(
  options: GetBmkgOptions = {}
): Promise<BmkgLivePayload> {
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const now = (options.nowMs ?? (() => Date.now()))();
  const effectiveTtlMs = options.ttlMs ?? BMKG_CACHE_TTL_MS;

  if (
    !options.forceRefresh &&
    memoryCache &&
    now - memoryCache.fetchedAtMs < effectiveTtlMs
  ) {
    return {
      ok: true,
      source: "live",
      statusLabel: "Live BMKG",
      officialStatusLabel: "Status Resmi: BMKG (TEWS)",
      isOfflineFallback: false,
      cached: true,
      fetchedAt: new Date(memoryCache.fetchedAtMs).toISOString(),
      cacheTtlSeconds: Math.floor(effectiveTtlMs / 1000),
      latest: memoryCache.latest,
      feltList: memoryCache.feltList,
    };
  }

  let conditionalSourcesStatus: Record<string, LiveSourceStatusEntry> | undefined;

  try {
    let autoRaw: unknown;
    let feltRaw: unknown;
    let allNotModified = false;

    if (options.useConditionalCache) {
      const [autoRes, feltRes] = await Promise.all([
        fetchSourceWithConditionalCache<unknown>({
          sourceKey: "bmkg_autogempa",
          url: BMKG_AUTOGEMPA_URL,
          headers: {
            accept: "application/json",
            "user-agent": "MDIS-MDMC/0.1 (LiveMonitor)",
          },
          timeoutMs: FETCH_TIMEOUT_MS,
          fetchFn,
          nowMs: () => now,
          parseResponse: (res) => res.json(),
        }),
        fetchSourceWithConditionalCache<unknown>({
          sourceKey: "bmkg_dirasakan",
          url: BMKG_DIRASAKAN_URL,
          headers: {
            accept: "application/json",
            "user-agent": "MDIS-MDMC/0.1 (LiveMonitor)",
          },
          timeoutMs: FETCH_TIMEOUT_MS,
          fetchFn,
          nowMs: () => now,
          parseResponse: (res) => res.json(),
        }),
      ]);

      conditionalSourcesStatus = {
        bmkg_autogempa: autoRes.health,
        bmkg_dirasakan: feltRes.health,
      };

      if (!autoRes.ok && !feltRes.ok) {
        throw new Error(
          autoRes.errorMessage ||
            feltRes.errorMessage ||
            "Koneksi ke feed resmi BMKG gagal"
        );
      }

      autoRaw = autoRes.value;
      feltRaw = feltRes.value;
      allNotModified =
        (autoRes.notModified || !autoRes.ok) &&
        (feltRes.notModified || !feltRes.ok) &&
        (autoRes.notModified || feltRes.notModified);
    } else {
      [autoRaw, feltRaw] = await Promise.all([
        fetchJsonWithTimeout(BMKG_AUTOGEMPA_URL, fetchFn),
        fetchJsonWithTimeout(BMKG_DIRASAKAN_URL, fetchFn),
      ]);
    }

    const autoGempa = normalizeGempa(
      (autoRaw as { Infogempa?: { gempa?: RawBmkgGempa } })?.Infogempa?.gempa
    );
    const feltArrayRaw = (
      feltRaw as { Infogempa?: { gempa?: RawBmkgGempa[] | RawBmkgGempa } }
    )?.Infogempa?.gempa;

    const feltNormalized = (
      Array.isArray(feltArrayRaw)
        ? feltArrayRaw
        : feltArrayRaw
          ? [feltArrayRaw]
          : []
    )
      .map(normalizeGempa)
      .filter((item): item is BmkgQuakeItem => item !== null)
      .slice(0, 10);

    const latest = autoGempa ?? feltNormalized[0];
    if (!latest) {
      throw new Error("Respons BMKG tidak memuat data gempa yang valid.");
    }

    const stored: StoredBmkgData = {
      fetchedAtMs: now,
      latest,
      feltList: feltNormalized.length > 0 ? feltNormalized : [latest],
    };

    memoryCache = stored;
    await writeDbCache(stored);

    return {
      ok: true,
      source: "live",
      statusLabel: "Live BMKG",
      officialStatusLabel: "Status Resmi: BMKG (TEWS)",
      isOfflineFallback: false,
      cached: allNotModified,
      fetchedAt: new Date(now).toISOString(),
      cacheTtlSeconds: Math.floor(effectiveTtlMs / 1000),
      latest: stored.latest,
      feltList: stored.feltList,
      sourcesStatus: conditionalSourcesStatus,
    };
  } catch (err: unknown) {
    const reason =
      err instanceof Error ? err.message : "Koneksi ke feed resmi BMKG gagal";

    const cachedData = memoryCache ?? (await readDbCache());
    if (cachedData) {
      memoryCache = cachedData;
      return {
        ok: true,
        source: "cache",
        statusLabel: "Cache Luring",
        officialStatusLabel: "Status Resmi: BMKG (TEWS) — Cache Terakhir",
        isOfflineFallback: true,
        cached: true,
        fetchedAt: new Date(cachedData.fetchedAtMs).toISOString(),
        cacheTtlSeconds: Math.floor(effectiveTtlMs / 1000),
        fallbackReason: reason,
        latest: cachedData.latest,
        feltList: cachedData.feltList,
        sourcesStatus: conditionalSourcesStatus,
      };
    }

    return {
      ok: true,
      source: "snapshot",
      statusLabel: "Cache Luring",
      officialStatusLabel: "Status Resmi: BMKG (TEWS) — Snapshot Luring",
      isOfflineFallback: true,
      cached: true,
      fetchedAt: OFFLINE_SNAPSHOT_DATA.fetchedAt,
      cacheTtlSeconds: Math.floor(effectiveTtlMs / 1000),
      fallbackReason: reason,
      latest: OFFLINE_SNAPSHOT_DATA.latest,
      feltList: OFFLINE_SNAPSHOT_DATA.feltList,
      sourcesStatus: conditionalSourcesStatus,
    };
  }
}
