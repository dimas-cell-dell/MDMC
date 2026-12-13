/**
 * Adaptor feed berbasis registri (N20-4).
 *
 * SATU adaptor generik untuk SEMUA sumber `adapter: "feed"` di `sourceRegistry.ts` (media lokal, media nasional,
 * siaran pers BPBD, kanal Persyarikatan, dan feed berita lama). Spesifikasi per sumber (URL, interval, penerbit bawaan,
 * batas cuplikan, perlakuan akhiran penerbit) hidup di registri — bukan di satu berkas per sumber — sehingga menambah
 * atau menonaktifkan sumber cukup mengubah data, tanpa kode baru yang rawan menyimpang.
 *
 * Jaminan (semuanya diuji tanpa jaringan di `tests/unit/n20-feed-adapter.test.ts`):
 *  - Tidak pernah melempar: kegagalan jaringan/HTTP/parse menjadi hasil `ok: false` dengan status kesehatan.
 *  - Hanya HTTP GET dengan header `accept` + `user-agent` generik; tanpa kredensial, cookie, atau kunci.
 *  - Timeout ≤ 6 detik per sumber; backoff per sumber 120→300→600 dtk (429 menghormati Retry-After); ETag/If-Modified-Since.
 *  - Interval minimum per sumber (`intervalSec`) — situs kecil tidak dipukul tiap siklus Live 60 detik.
 *  - Respons 200 yang bukan feed (halaman tantangan WAF, soft-404) dan respons terlalu besar ditolak sebagai kegagalan,
 *    BUKAN dianggap "feed kosong" — agar pemantau kesehatan (N20-5) dapat menandainya.
 *  - Konkurensi dibatasi (`FEED_MAX_CONCURRENCY`) agar puluhan feed tidak membuka puluhan koneksi sekaligus.
 *  - Konten web diperlakukan sebagai DATA tak tepercaya: hanya judul + cuplikan + tautan + metadata yang diambil;
 *    `content:encoded` (isi penuh artikel) tidak pernah dibaca atau disimpan.
 */
import {
  fetchSourceWithConditionalCache,
  type ConditionalFetchResult,
  type LiveSourceStatusEntry,
} from "./singleFlight";
import { decodeFeedBytes, looksLikeFeed, parseRssXml, type RawRssItem } from "./rssParser";
import { type LiveSourceDef } from "./sourceRegistry";

/** Batas waktu satu permintaan feed (milidetik) — sama dengan perilaku sebelum N20-4. */
export const FEED_FETCH_TIMEOUT_MS = 6000;
/** Maksimum feed yang diambil bersamaan dalam satu siklus. */
export const FEED_MAX_CONCURRENCY = 8;
/** Ukuran maksimum badan respons feed (byte); lebih besar ditolak sebelum diparse. */
export const FEED_MAX_BYTES = 3 * 1024 * 1024;
/** Identitas klien generik — tanpa nama pengguna, proyek, atau surel (privasi). */
export const FEED_USER_AGENT = "MDIS-MDMC/0.1 (DisasterNewsMonitor)";

const FEED_ACCEPT = "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8";

export function buildFeedRequestHeaders(): Record<string, string> {
  return {
    accept: FEED_ACCEPT,
    "user-agent": FEED_USER_AGENT,
  };
}

/** Timeout efektif: bilangan positif hingga `FEED_FETCH_TIMEOUT_MS`; selain itu nilai bawaan. */
export function resolveFeedTimeoutMs(requested?: number): number {
  if (requested === undefined || !Number.isFinite(requested) || requested <= 0) return FEED_FETCH_TIMEOUT_MS;
  return Math.min(requested, FEED_FETCH_TIMEOUT_MS);
}

/** Membaca badan respons sebagai teks dengan menghormati encoding feed (BOM/deklarasi XML) dan batas ukuran. */
export async function readFeedResponseText(res: Response, sourceId = "feed"): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > FEED_MAX_BYTES) {
    throw new Error(`Respons ${sourceId} terlalu besar (${declared} byte > batas ${FEED_MAX_BYTES} byte); ditolak`);
  }
  if (typeof res.arrayBuffer !== "function") return res.text();
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > FEED_MAX_BYTES) {
    throw new Error(`Respons ${sourceId} terlalu besar (${bytes.byteLength} byte > batas ${FEED_MAX_BYTES} byte); ditolak`);
  }
  return decodeFeedBytes(bytes);
}

export interface FetchRegistryFeedOptions {
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  /** Dibatasi ≤ `FEED_FETCH_TIMEOUT_MS`. */
  timeoutMs?: number;
}

export type RegistryFeedResult = ConditionalFetchResult<RawRssItem[]>;

function refusedResult(def: LiveSourceDef, reason: string): RegistryFeedResult {
  const health: LiveSourceStatusEntry = { status: "offline", lastSuccessAt: null, nextRetryAt: null };
  return {
    ok: false,
    value: undefined,
    notModified: false,
    skippedDueToBackoff: false,
    health,
    errorMessage: `Sumber ${def.id} tidak diambil: ${reason}`,
  };
}

/**
 * Mengambil SATU feed registri. Tidak pernah melempar. Sumber `tidak_tersedia`, nonaktif, atau tanpa spesifikasi feed
 * ditolak TANPA menyentuh jaringan.
 */
export async function fetchRegistryFeed(
  def: LiveSourceDef,
  options: FetchRegistryFeedOptions = {}
): Promise<RegistryFeedResult> {
  const feed = def.feed;
  if (def.adapter !== "feed" || !feed) return refusedResult(def, "bukan sumber feed");
  if (def.availability !== "tersedia") return refusedResult(def, "tidak tersedia");
  if (!def.enabled) return refusedResult(def, "dinonaktifkan");

  return fetchSourceWithConditionalCache<RawRssItem[]>({
    sourceKey: def.id,
    url: def.url,
    headers: buildFeedRequestHeaders(),
    timeoutMs: resolveFeedTimeoutMs(options.timeoutMs),
    // Sumber berinterval 60 detik (feed lama) berperilaku seperti sebelumnya; interval lebih panjang ditegakkan di sini.
    minIntervalMs: def.intervalSec > 60 ? def.intervalSec * 1000 : undefined,
    fetchFn: options.fetchFn,
    nowMs: options.nowMs,
    parseResponse: async (res) => {
      const text = await readFeedResponseText(res, def.id);
      if (!looksLikeFeed(text)) {
        throw new Error(
          `Respons ${def.id} bukan feed RSS/Atom (kemungkinan halaman tantangan bot, soft-404, atau perubahan alamat)`
        );
      }
      return parseRssXml(text, feed.defaultPublisher, {
        titleSuffixPublisher: feed.titleSuffixPublisher,
        snippetMaxChars: feed.snippetMaxChars,
      });
    },
  });
}

/**
 * Menjalankan `fn` atas `items` dengan paling banyak `limit` pekerjaan bersamaan; hasil searah urutan `items`.
 * `limit` tidak sah (≤ 0, NaN) dipaksa menjadi 1 agar tidak menggantung.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  if (items.length === 0) return results;
  const normalized = Number.isFinite(limit) ? Math.floor(limit) : 1;
  const workers = Math.max(1, Math.min(normalized, items.length));
  let cursor = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}

export interface FetchRegistryFeedsOptions extends FetchRegistryFeedOptions {
  concurrency?: number;
}

/** Mengambil banyak feed paralel (dibatasi); hasil searah urutan `defs`; satu sumber gagal tidak mengganggu yang lain. */
export function fetchRegistryFeeds(
  defs: readonly LiveSourceDef[],
  options: FetchRegistryFeedsOptions = {}
): Promise<RegistryFeedResult[]> {
  const { concurrency = FEED_MAX_CONCURRENCY, ...single } = options;
  return mapWithConcurrency(defs, concurrency, (def) => fetchRegistryFeed(def, single));
}
