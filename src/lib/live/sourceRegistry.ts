/**
 * Registri Sumber Tunggal Mode Live (N20-4).
 *
 * SATU-SATUNYA daftar sumber data eksternal MDIS. Dibaca oleh:
 *  - `newsScraper.ts` / `feedAdapter.ts` — sumber feed aktif yang diambil tiap siklus Live;
 *  - `trustEngine.ts` — whitelist domain & kunci penerbit kredibel DITURUNKAN dari sini (bukan daftar manual);
 *  - `directoryHelpers.ts` — katalog `/sumber-data` (`MDIS_LIVE_SOURCE_CATALOG`);
 *  - `GET /api/v1/live/sources` dan panel `/sumber-data` — sumber `tidak_tersedia` dan metadata verifikasi.
 *
 * MODUL DAUN: tidak mengimpor modul `live/` lain (menghindari impor melingkar dengan `trustEngine`/`newsScraper`)
 * dan aman dibawa ke bundel klien (hanya data + fungsi murni).
 *
 * ATURAN PENCATATAN (prosedur wajib L2 N20-4):
 *  1. Sumber hanya didaftarkan `tersedia` bila feed/API publiknya BENAR-BENAR terbukti dapat diakses tanpa API key
 *     (probe respons nyata, `verifiedAt` mencatat tanggalnya) dan `robots.txt` tidak melarang.
 *  2. Kandidat yang tidak ada/diblokir/berbayar dicatat `tidak_tersedia` + alasan nyata — TIDAK dipaksakan,
 *     bot-protection TIDAK dielakkan, dan URL feed TIDAK PERNAH dikarang.
 *  3. Hanya judul + cuplikan + tautan + metadata yang diambil; atribusi penerbit selalu ditampilkan.
 *  4. Semua sumber `requiresKey: false` (invarian master I-4).
 */

import { buildNewsQueries, type NewsQuerySpec } from "./newsQueries";

// ---------------------------------------------------------------------------------------------------------------
// Tipe
// ---------------------------------------------------------------------------------------------------------------

export type LiveSourceCategory =
  | "Otoritas Resmi Indonesia"
  | "Otoritas & Kemanusiaan Global"
  | "Kualitas Udara & Lingkungan"
  | "Media Kredibel Terverifikasi"
  | "Media Lokal & Nasional Tambahan"
  | "Siaran Pers Otoritas Daerah"
  | "Kanal Persyarikatan";

export const LIVE_SOURCE_CATEGORIES: readonly LiveSourceCategory[] = [
  "Otoritas Resmi Indonesia",
  "Otoritas & Kemanusiaan Global",
  "Kualitas Udara & Lingkungan",
  "Media Kredibel Terverifikasi",
  "Media Lokal & Nasional Tambahan",
  "Siaran Pers Otoritas Daerah",
  "Kanal Persyarikatan",
];

/** Kelompok menurut L2 N20-4: Media lokal DIY, Media nasional, Otoritas, Persyarikatan, Tambahan. */
export type LiveSourceGroup = "otoritas" | "media_lokal_diy" | "media_nasional" | "persyarikatan" | "tambahan";

export const LIVE_SOURCE_GROUPS: readonly LiveSourceGroup[] = [
  "otoritas",
  "media_lokal_diy",
  "media_nasional",
  "persyarikatan",
  "tambahan",
];

/**
 * Kelas kepercayaan sumber (menentukan peran di mesin kepercayaan):
 *  - `OTORITAS`: adaptor terstruktur resmi (BMKG/BNPB/PVMBG/…) ⇒ Tier-1;
 *  - `SENSOR`: sensor lingkungan (bukan kejadian);
 *  - `KREDIBEL`: whitelist Fast-Track (media kredibel, siaran pers otoritas, kanal Persyarikatan) ⇒ Tier-2 MAKSIMUM,
 *    hanya bila lolos syarat Fast-Track yang sama (skor, nol kata negatif, bukti dampak keras);
 *  - `MEDIA`: media umum/agregator ⇒ Tier-3 sampai terkonfirmasi ≥ 2 penerbit berbeda.
 */
export type LiveSourceTrustClass = "OTORITAS" | "SENSOR" | "KREDIBEL" | "MEDIA";

export type LiveSourceAdapter = "dedicated" | "feed";
export type LiveSourceAvailability = "tersedia" | "tidak_tersedia";

export interface LiveFeedSpec {
  /** Cakupan feed (informatif; wilayah insiden ditentukan oleh geocoding isi berita, bukan feed). */
  scope: "DIY" | "NASIONAL";
  /** Atribusi penerbit — dipakai sebagai `sourceName` bila item tidak membawa `<source>` sendiri. */
  defaultPublisher: string;
  /** `true` hanya untuk agregator/feed lama yang menaruh " - Penerbit" pada judul. */
  titleSuffixPublisher: boolean;
  /** Batas cuplikan (karakter); kosong = perilaku lama tanpa batas. */
  snippetMaxChars?: number;
}

export interface LiveSourceDef {
  /** Kunci unik; SAMA dengan `sourceKey` pada `fetchSourceWithConditionalCache`. */
  id: string;
  name: string;
  provider: string;
  group: LiveSourceGroup;
  category: LiveSourceCategory;
  trustClass: LiveSourceTrustClass;
  trustTierLabel: string;
  /** Endpoint yang diambil (atau, untuk `tidak_tersedia`, URL yang DIPERIKSA saat verifikasi). */
  url: string;
  /** URL ringkas untuk ditampilkan di `/sumber-data` (mis. tanpa kueri panjang Google News); kosong = pakai `url`. */
  displayUrl?: string;
  /** Interval minimum antarpermintaan jaringan ke sumber ini. */
  intervalSec: number;
  refreshCadence: string;
  description: string;
  /** Teks atribusi penerbit/penyedia yang ditampilkan pada `/sumber-data`. */
  attribution: string;
  /** `false` ⇒ tidak diambil Mode Live (mis. dijeda manual/otomatis pada N20-5). */
  enabled: boolean;
  /** Invarian master I-4: tidak ada sumber yang membutuhkan API key. */
  requiresKey: false;
  adapter: LiveSourceAdapter;
  availability: LiveSourceAvailability;
  /** Alasan nyata (HTTP/koneksi/tanpa feed/izin) — hanya untuk `tidak_tersedia`. */
  unavailableReason?: string;
  /** Tanggal (YYYY-MM-DD) probe respons nyata yang membuktikan status sumber. */
  verifiedAt?: string;
  /** Hasil pemeriksaan robots.txt untuk jalur feed saat verifikasi. */
  robots?: "mengizinkan" | "tidak_ada";
  feed?: LiveFeedSpec;
  /** Domain penerbit (huruf kecil, tanpa skema/jalur); dipakai whitelist bila `trustClass === "KREDIBEL"`. */
  domains: readonly string[];
  /** Kunci penerbit kanonis untuk penghitungan konfirmasi multi-sumber. */
  publisherKey?: string;
  /** Alias berbentuk "mengandung" (dinormalisasi: huruf kecil, non-alfanumerik → spasi). */
  publisherAliases?: readonly string[];
  /** Alias yang harus SAMA PERSIS dengan seluruh nama penerbit (menghindari kecocokan terlalu longgar). */
  publisherExactAliases?: readonly string[];
  /**
   * Ambang "sepi yang wajar" (jam) untuk pemantau N20-5: feed yang masih merespons tetapi butir terbarunya lebih tua
   * daripada ini ditandai "tanpa data baru". Hanya untuk feed; kosong ⇒ `QUIET_HOURS_DEFAULT` (24 jam, spesifikasi L2).
   * Nilai tiap kanal ≈ 3× jarak rata-rata antaritem yang teramati pada probe 2026-12-13, dibulatkan ke hari (media
   * harian tetap 24 jam). Untuk umpan lama (Antara/CNN/Google News) yang belum diukur, nilainya perkiraan konservatif.
   */
  quietThresholdHours?: number;
}

/** Ambang bawaan pemantau "tanpa data berarti" (jam) — spesifikasi L2 `N20-5` (> 24 jam). */
export const QUIET_HOURS_DEFAULT = 24;

/** Ambang "sepi yang wajar" sebuah sumber (jam); bawaan 24 jam bila tak ditetapkan atau sumber tak dikenal. */
export function getQuietThresholdHours(def: Pick<LiveSourceDef, "quietThresholdHours"> | undefined): number {
  const value = def?.quietThresholdHours;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : QUIET_HOURS_DEFAULT;
}

// ---------------------------------------------------------------------------------------------------------------
// URL sumber lama (diekspor ulang oleh `newsScraper.ts` demi kompatibilitas)
// ---------------------------------------------------------------------------------------------------------------

// N20-2: query dipersempit — kata tunggal ambigu ("banjir", "longsor", "gempa", "tsunami", "merapi", "lahar") diganti
// frasa kejadian ("banjir bandang", "rumah terendam", "tanah longsor", "gempa bumi", "awan panas", ...) dan semua
// query memakai operator `when:` (DIY 7 hari karena kekeringan/erupsi lambat; nasional 3 hari). Hanya struktur
// query yang diuji (tanpa jaringan); mutu hasil dijaga saringan berlapis di `newsGate.ts`, bukan query.
export const GOOGLE_NEWS_DIY_RSS =
  "https://news.google.com/rss/search?q=(%22banjir+bandang%22+OR+%22banjir+rendam%22+OR+%22rumah+terendam%22+OR+%22tanah+longsor%22+OR+%22gempa+bumi%22+OR+%22angin+kencang%22+OR+%22puting+beliung%22+OR+%22awan+panas%22+OR+%22banjir+lahar%22+OR+%22krisis+air+bersih%22+OR+%22pohon+tumbang%22)+(Yogyakarta+OR+Sleman+OR+Bantul+OR+%22Kulon+Progo%22+OR+Gunungkidul+OR+%22Kali+Code%22)+when:7d&hl=id&gl=ID&ceid=ID:id";

export const GOOGLE_NEWS_NASIONAL_RSS =
  "https://news.google.com/rss/search?q=(%22banjir+bandang%22+OR+%22banjir+rendam%22+OR+%22rumah+terendam%22+OR+%22tanah+longsor%22+OR+%22gempa+bumi%22+OR+%22gempa+magnitudo%22+OR+erupsi+OR+karhutla+OR+%22puting+beliung%22+OR+%22angin+kencang%22+OR+%22gelombang+tinggi%22)+(Indonesia+OR+Aceh+OR+Sumatra+OR+Kalimantan+OR+Sulawesi+OR+Papua+OR+Jawa+OR+NTT+OR+NTB)+when:3d&hl=id&gl=ID&ceid=ID:id";

export const GOOGLE_NEWS_BANJIR_LONGSOR_RSS =
  "https://news.google.com/rss/search?q=(%22banjir+bandang%22+OR+%22tanah+longsor%22+OR+%22jembatan+putus%22+OR+%22akses+terputus%22)+(Aceh+OR+Sumatra+OR+Kalimantan+OR+Sulawesi+OR+Papua+OR+Jawa+OR+NTT+OR+NTB)+when:3d&hl=id&gl=ID&ceid=ID:id";

export const GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS =
  "https://news.google.com/rss/search?q=(%22banjir+bandang%22+OR+%22rumah+terendam%22+OR+%22tanah+longsor%22+OR+%22gempa+bumi%22+OR+%22gempa+magnitudo%22+OR+erupsi+OR+karhutla+OR+%22puting+beliung%22)+(site:regional.kompas.com+OR+site:antaranews.com+OR+site:detik.com+OR+site:cnnindonesia.com+OR+site:tempo.co+OR+site:republika.co.id)+when:3d&hl=id&gl=ID&ceid=ID:id";

/** URL ringkas Google News untuk tampilan (kueri panjang disembunyikan; kueri sebenarnya ada di konstanta di atas). */
export const GOOGLE_NEWS_DISPLAY_URL = "https://news.google.com/rss/search";

export const ANTARA_TERKINI_RSS = "https://www.antaranews.com/rss/terkini.xml";
export const ANTARA_JOGJA_TERKINI_RSS = "https://jogja.antaranews.com/rss/terkini.xml";
export const ANTARA_JOGJA_PERISTIWA_RSS = "https://jogja.antaranews.com/rss/peristiwa.xml";
export const CNN_INDONESIA_NASIONAL_RSS = "https://www.cnnindonesia.com/nasional/rss";

// ---------------------------------------------------------------------------------------------------------------
// Pembangun entri (mengurangi pengulangan; hasil akhir tetap objek biasa yang dapat diperiksa tes)
// ---------------------------------------------------------------------------------------------------------------

const VERIFIED_AT = "2026-12-13";
const SNIPPET_MAX_CHARS = 500;
const POLITE_INTERVAL_MEDIA_SEC = 300;
const POLITE_INTERVAL_OFFICIAL_SEC = 600;

function cadenceText(intervalSec: number, conditional: string): string {
  const human = intervalSec < 120 ? `${intervalSec} detik` : `${Math.round(intervalSec / 60)} menit`;
  return `${human} (${conditional})`;
}

interface DedicatedInput {
  id: string;
  name: string;
  provider: string;
  group: LiveSourceGroup;
  category: LiveSourceCategory;
  trustClass: "OTORITAS" | "SENSOR";
  trustTierLabel: string;
  url: string;
  refreshCadence: string;
  description: string;
  intervalSec?: number;
}

function dedicated(input: DedicatedInput): LiveSourceDef {
  return {
    id: input.id,
    name: input.name,
    provider: input.provider,
    group: input.group,
    category: input.category,
    trustClass: input.trustClass,
    trustTierLabel: input.trustTierLabel,
    url: input.url,
    intervalSec: input.intervalSec ?? 60,
    refreshCadence: input.refreshCadence,
    description: input.description,
    attribution: `Sumber: ${input.provider} — data ditampilkan apa adanya dengan tautan rujukan; tidak disalin menjadi status internal MDMC.`,
    enabled: true,
    requiresKey: false,
    adapter: "dedicated",
    availability: "tersedia",
    domains: [],
  };
}

interface FeedInput {
  id: string;
  name: string;
  provider: string;
  group: LiveSourceGroup;
  category: LiveSourceCategory;
  trustClass: "KREDIBEL" | "MEDIA";
  trustTierLabel: string;
  url: string;
  displayUrl?: string;
  description: string;
  scope: "DIY" | "NASIONAL";
  publisher: string;
  domains?: readonly string[];
  publisherKey?: string;
  publisherAliases?: readonly string[];
  publisherExactAliases?: readonly string[];
  /** Ambang "sepi yang wajar" (jam) untuk pemantau N20-5; lihat `LiveSourceDef.quietThresholdHours`. */
  quietHours?: number;
}

/** Feed berita yang sudah ada sebelum N20-4: perilaku lama dipertahankan persis (60 dtk, akhiran penerbit, tanpa batas). */
function legacyFeed(input: FeedInput): LiveSourceDef {
  return {
    id: input.id,
    name: input.name,
    provider: input.provider,
    group: input.group,
    category: input.category,
    trustClass: input.trustClass,
    trustTierLabel: input.trustTierLabel,
    url: input.url,
    displayUrl: input.displayUrl,
    intervalSec: 60,
    refreshCadence: cadenceText(60, "ETag/304"),
    description: input.description,
    attribution: `Sumber: ${input.publisher} — judul, cuplikan, dan tautan; isi lengkap hanya di situs penerbit.`,
    enabled: true,
    requiresKey: false,
    adapter: "feed",
    availability: "tersedia",
    feed: { scope: input.scope, defaultPublisher: input.publisher, titleSuffixPublisher: true },
    domains: input.domains ?? [],
    publisherKey: input.publisherKey,
    publisherAliases: input.publisherAliases,
    publisherExactAliases: input.publisherExactAliases,
    quietThresholdHours: input.quietHours,
  };
}

interface NewFeedInput extends FeedInput {
  intervalSec: number;
  host: string;
  robots: "mengizinkan" | "tidak_ada";
}

/** Feed baru N20-4: terverifikasi 2026-12-13, interval sopan, cuplikan dibatasi, atribusi = penerbit bawaan. */
function newFeed(input: NewFeedInput): LiveSourceDef {
  return {
    id: input.id,
    name: input.name,
    provider: input.provider,
    group: input.group,
    category: input.category,
    trustClass: input.trustClass,
    trustTierLabel: input.trustTierLabel,
    url: input.url,
    intervalSec: input.intervalSec,
    refreshCadence: cadenceText(input.intervalSec, "ETag/304 bila didukung"),
    description: input.description,
    attribution: `Sumber: ${input.publisher} (${input.host}) — hanya judul, cuplikan singkat, dan tautan; isi lengkap hanya di situs penerbit.`,
    enabled: true,
    requiresKey: false,
    adapter: "feed",
    availability: "tersedia",
    verifiedAt: VERIFIED_AT,
    robots: input.robots,
    feed: {
      scope: input.scope,
      defaultPublisher: input.publisher,
      titleSuffixPublisher: false,
      snippetMaxChars: SNIPPET_MAX_CHARS,
    },
    domains: input.domains ?? [input.host],
    publisherKey: input.publisherKey,
    publisherAliases: input.publisherAliases,
    publisherExactAliases: input.publisherExactAliases,
    quietThresholdHours: input.quietHours,
  };
}

interface UnavailableInput {
  id: string;
  name: string;
  provider: string;
  group: LiveSourceGroup;
  category: LiveSourceCategory;
  trustClass: "KREDIBEL" | "MEDIA";
  trustTierLabel: string;
  url: string;
  reason: string;
  /** Cakupan feed seandainya sumber ini kelak tersedia (informatif). */
  scope: "DIY" | "NASIONAL";
  domains?: readonly string[];
  publisherKey?: string;
  publisherAliases?: readonly string[];
  publisherExactAliases?: readonly string[];
}

/**
 * Kandidat yang diperiksa tetapi tidak dapat dipakai: dicatat jujur, TIDAK diambil (`enabled: false`).
 * Spesifikasi feed tetap diisi (adaptor `feed` + cakupan + penerbit) supaya sumber dapat diaktifkan tanpa perubahan
 * bentuk data bila kelak tersedia; `getEnabledFeedSources()` tidak pernah menyertakannya.
 */
function unavailable(input: UnavailableInput): LiveSourceDef {
  return {
    id: input.id,
    name: input.name,
    provider: input.provider,
    group: input.group,
    category: input.category,
    trustClass: input.trustClass,
    trustTierLabel: input.trustTierLabel,
    url: input.url,
    intervalSec: 3600,
    refreshCadence: "Tidak diambil (tidak tersedia)",
    description: `Kandidat sumber yang diperiksa pada ${VERIFIED_AT} dan tidak dapat dipakai; dicatat jujur, tidak dipaksakan.`,
    attribution: "Tidak ada data yang diambil dari sumber ini.",
    enabled: false,
    requiresKey: false,
    adapter: "feed",
    availability: "tidak_tersedia",
    unavailableReason: input.reason,
    verifiedAt: VERIFIED_AT,
    feed: { scope: input.scope, defaultPublisher: input.provider, titleSuffixPublisher: false },
    domains: input.domains ?? [],
    publisherKey: input.publisherKey,
    publisherAliases: input.publisherAliases,
    publisherExactAliases: input.publisherExactAliases,
  };
}

/**
 * Umpan kueri Google News baru N25-2 (keluarga bahaya + gelombang wilayah). Perilaku mengikuti umpan Google lama
 * (akhiran penerbit dibaca dari judul, tanpa domain tetap) tetapi dengan interval sopan >= 300 dtk per kueri.
 */
function newsQueryFeed(spec: NewsQuerySpec): LiveSourceDef {
  return {
    id: spec.id,
    name: spec.label,
    provider: "Agregasi Berita Nasional",
    group: "media_nasional",
    category: "Media Kredibel Terverifikasi",
    trustClass: "MEDIA",
    trustTierLabel: "Tier 2/3 · Media",
    url: spec.url,
    displayUrl: GOOGLE_NEWS_DISPLAY_URL,
    intervalSec: spec.intervalSec,
    refreshCadence: cadenceText(spec.intervalSec, "ETag/304"),
    description:
      spec.kind === "keluarga_bahaya"
        ? `Kueri keluarga bahaya tanpa kata wilayah (jendela 2 hari): menangkap kejadian di mana pun di Indonesia. ${spec.label}.`
        : `Kueri gelombang wilayah (jendela 2 hari) yang melengkapi cakupan 38 provinsi. ${spec.label}.`,
    attribution: "Sumber: Google News Indonesia — judul, cuplikan, dan tautan; isi lengkap hanya di situs penerbit.",
    enabled: true,
    requiresKey: false,
    adapter: "feed",
    availability: "tersedia",
    feed: { scope: "NASIONAL", defaultPublisher: "Google News Indonesia", titleSuffixPublisher: true },
    domains: [],
    quietThresholdHours: 72,
  };
}

const TIER_MEDIA_LEGACY = "Tier 2/3 · Media";
const TIER_MEDIA_NEW = "Tier 3 · Media (perlu konfirmasi)";
const TIER_PRESS_AUTHORITY = "Tier 2 maks. · Siaran pers otoritas";
const TIER_PERSYARIKATAN = "Tier 2 maks. · Kanal Persyarikatan";

// ---------------------------------------------------------------------------------------------------------------
// REGISTRI
// ---------------------------------------------------------------------------------------------------------------

export const LIVE_SOURCE_REGISTRY: readonly LiveSourceDef[] = [
  // ===== Adaptor khusus (modul sendiri; kunci = sourceKey adaptor) — urutan & teks lama dipertahankan =====
  dedicated({
    id: "bmkg_autogempa",
    name: "BMKG TEWS Autogempa",
    provider: "BMKG Indonesia",
    group: "otoritas",
    category: "Otoritas Resmi Indonesia",
    trustClass: "OTORITAS",
    trustTierLabel: "Tier 1 · Otoritas",
    url: "https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json",
    refreshCadence: "60 detik (ETag/304)",
    description: "Gempa bumi terbaru (M ≥ 5,0), koordinat, potensi tsunami, MMI, & ShakeMap resmi.",
  }),
  dedicated({
    id: "bmkg_dirasakan",
    name: "BMKG Gempa Dirasakan",
    provider: "BMKG Indonesia",
    group: "otoritas",
    category: "Otoritas Resmi Indonesia",
    trustClass: "OTORITAS",
    trustTierLabel: "Tier 1 · Otoritas",
    url: "https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json",
    refreshCadence: "60 detik (ETag/304)",
    description: "Daftar 15 gempa bumi dirasakan di Indonesia lengkap dengan laporan skala MMI.",
  }),
  dedicated({
    id: "bmkg_nowcast",
    name: "BMKG Nowcast Cuaca (CAP XML)",
    provider: "BMKG Indonesia",
    group: "otoritas",
    category: "Otoritas Resmi Indonesia",
    trustClass: "OTORITAS",
    trustTierLabel: "Tier 1 · Otoritas",
    url: "https://www.bmkg.go.id/alerts/nowcast/id",
    refreshCadence: "60 detik (ETag/304)",
    description: "Peringatan dini cuaca ekstrem format Common Alerting Protocol (WIB + masa berlaku).",
  }),
  dedicated({
    id: "bnpb_geoportal",
    name: "BNPB Geoportal ArcGIS",
    provider: "BNPB Indonesia",
    group: "otoritas",
    category: "Otoritas Resmi Indonesia",
    trustClass: "OTORITAS",
    trustTierLabel: "Tier 1 · Otoritas",
    url: "https://gis.bnpb.go.id/server/rest/services/Bencana/",
    refreshCadence: "60 detik (ETag/304)",
    description: "Data kejadian resmi BNPB/BPBD dengan pemisahan ketat rumah terendam vs tinggi air cm.",
  }),
  dedicated({
    id: "pvmbg_magma",
    name: "PVMBG / MAGMA Indonesia",
    provider: "PVMBG — Kementerian ESDM",
    group: "otoritas",
    category: "Otoritas Resmi Indonesia",
    trustClass: "OTORITAS",
    trustTierLabel: "Tier 1 · Otoritas",
    url: "https://magma.esdm.go.id/v1/gunung-api/tingkat-aktivitas",
    refreshCadence: "60 detik + katalog luring jujur",
    description: "Status aktivitas 45 gunung api Indonesia (Level I–IV) & radius bahaya kawah.",
  }),
  dedicated({
    id: "darwin_vaac",
    name: "Darwin VAAC Abu Vulkanik",
    provider: "Bureau of Meteorology Australia (ICAO)",
    group: "otoritas",
    category: "Otoritas & Kemanusiaan Global",
    trustClass: "OTORITAS",
    trustTierLabel: "Tier 1 · Otoritas",
    url: "https://www.bom.gov.au/aviation/volcanic-ash/darwin-va-advisory/",
    refreshCadence: "60 detik (ETag/304)",
    description: "Poligon sebaran abu vulkanik observed & prakiraan +6/+12/+18 jam; buletin berakhir diarsipkan.",
  }),
  dedicated({
    id: "usgs",
    name: "USGS Earthquake GeoJSON",
    provider: "U.S. Geological Survey",
    group: "otoritas",
    category: "Otoritas & Kemanusiaan Global",
    trustClass: "OTORITAS",
    trustTierLabel: "Tier 1 · Otoritas",
    url: "https://earthquake.usgs.gov/fdsnws/event/1/query",
    refreshCadence: "60 detik (ETag/304)",
    description: "Cross-check gempa seismik regional kotak geografis Indonesia (M ≥ 4,5).",
  }),
  dedicated({
    id: "gdacs",
    name: "GDACS Global Disaster Alert",
    provider: "UN OCHA & European Commission",
    group: "otoritas",
    category: "Otoritas & Kemanusiaan Global",
    trustClass: "OTORITAS",
    trustTierLabel: "Tier 1 · Otoritas",
    url: "https://www.gdacs.org/xml/rss.xml",
    refreshCadence: "60 detik (ETag/304)",
    description: "Peringatan bencana global tersaring ketat khusus koordinat & wilayah Indonesia.",
  }),
  dedicated({
    id: "reliefweb",
    name: "ReliefWeb OCHA Indonesia",
    provider: "UN OCHA ReliefWeb",
    group: "otoritas",
    category: "Otoritas & Kemanusiaan Global",
    trustClass: "OTORITAS",
    trustTierLabel: "Tier 1 · Otoritas",
    url: "https://api.reliefweb.int/v1/disasters",
    refreshCadence: "60 detik (ETag/304)",
    description: "Buletin dan klasifikasi darurat kemanusiaan internasional untuk Indonesia.",
  }),
  dedicated({
    id: "open_meteo_air_quality",
    name: "Open-Meteo Air Quality (ISPU)",
    provider: "Open-Meteo (Gratis / Tanpa API Key)",
    group: "tambahan",
    category: "Kualitas Udara & Lingkungan",
    trustClass: "SENSOR",
    trustTierLabel: "Sensor Lingkungan",
    url: "https://air-quality-api.open-meteo.com/v1/air-quality",
    refreshCadence: "15 menit (cache + fallback luring)",
    description: "Konsentrasi PM2.5, PM10, CO, NO2, SO2, O3 dikonversi ke indeks ISPU Permen LHK 14/2020.",
    intervalSec: 900,
  }),

  // ===== Feed berita lama (perilaku dipertahankan persis; kini dikelola registri) =====
  legacyFeed({
    id: "antara_jogja_terkini",
    quietHours: 48,
    name: "ANTARA Yogyakarta — Terkini",
    provider: "LKBN ANTARA DIY",
    group: "media_lokal_diy",
    category: "Media Kredibel Terverifikasi",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_MEDIA_LEGACY,
    url: ANTARA_JOGJA_TERKINI_RSS,
    description: "Berita daerah DIY disaring mesin Fail-Closed anti-false positive N13.",
    scope: "DIY",
    publisher: "ANTARA Yogyakarta",
    domains: ["antaranews.com"],
    publisherKey: "antara",
    publisherAliases: ["antara"],
  }),
  legacyFeed({
    id: "antara_jogja_peristiwa",
    quietHours: 48,
    name: "ANTARA Yogyakarta — Peristiwa",
    provider: "LKBN ANTARA DIY",
    group: "media_lokal_diy",
    category: "Media Kredibel Terverifikasi",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_MEDIA_LEGACY,
    url: ANTARA_JOGJA_PERISTIWA_RSS,
    description: "Kanal peristiwa lokal DIY untuk deteksi banjir, lahar, longsor, & cuaca ekstrem.",
    scope: "DIY",
    publisher: "ANTARA Yogyakarta",
    domains: ["antaranews.com"],
    publisherKey: "antara",
  }),
  legacyFeed({
    id: "google_news_diy",
    quietHours: 168,
    name: "Google News RSS — Bencana DIY",
    provider: "Agregasi Berita DIY",
    group: "media_lokal_diy",
    category: "Media Kredibel Terverifikasi",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_LEGACY,
    url: GOOGLE_NEWS_DIY_RSS,
    displayUrl: GOOGLE_NEWS_DISPLAY_URL,
    description: "Kueri terkurasi kebencanaan DIY dengan filter morfologi & validasi lokasi ketat.",
    scope: "DIY",
    publisher: "Google News DIY",
  }),
  legacyFeed({
    id: "antara_terkini",
    quietHours: 24,
    name: "ANTARA News — Nasional",
    provider: "LKBN ANTARA",
    group: "media_nasional",
    category: "Media Kredibel Terverifikasi",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_MEDIA_LEGACY,
    url: ANTARA_TERKINI_RSS,
    description: "Feed kantor berita nasional untuk koroborasi multi-media dan fusi BMKG × Berita.",
    scope: "NASIONAL",
    publisher: "ANTARA News",
    domains: ["antaranews.com"],
    publisherKey: "antara",
  }),
  legacyFeed({
    id: "cnn_indonesia",
    quietHours: 24,
    name: "CNN Indonesia — Nasional",
    provider: "CNN Indonesia",
    group: "media_nasional",
    category: "Media Kredibel Terverifikasi",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_MEDIA_LEGACY,
    url: CNN_INDONESIA_NASIONAL_RSS,
    description: "Media nasional kredibel untuk koroborasi kejadian bencana skala provinsi/nasional.",
    scope: "NASIONAL",
    publisher: "CNN Indonesia",
    domains: ["cnnindonesia.com"],
    publisherKey: "cnn",
    publisherAliases: ["cnn"],
  }),
  legacyFeed({
    id: "google_news_nasional",
    quietHours: 72,
    name: "Google News RSS — Bencana Nasional",
    provider: "Agregasi Berita Nasional",
    group: "media_nasional",
    category: "Media Kredibel Terverifikasi",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_LEGACY,
    url: GOOGLE_NEWS_NASIONAL_RSS,
    displayUrl: GOOGLE_NEWS_DISPLAY_URL,
    description: "Pemantauan nasional 72 jam terakhir terhadap 12 kategori bencana Indonesia.",
    scope: "NASIONAL",
    publisher: "Google News Indonesia",
  }),
  legacyFeed({
    id: "google_news_banjir_longsor",
    quietHours: 72,
    name: "Google News RSS — Banjir & Longsor",
    provider: "Agregasi Media Regional",
    group: "media_nasional",
    category: "Media Kredibel Terverifikasi",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_LEGACY,
    url: GOOGLE_NEWS_BANJIR_LONGSOR_RSS,
    displayUrl: GOOGLE_NEWS_DISPLAY_URL,
    description: "Kueri khusus banjir bandang, longsor, dan jalan terputus di seluruh 38 provinsi.",
    scope: "NASIONAL",
    publisher: "Google News Banjir & Longsor",
  }),
  legacyFeed({
    id: "google_news_credible_regional",
    quietHours: 72,
    name: "Google News RSS — Whitelist Media Kredibel",
    provider: "Kompas / Tempo / Detik / Antara / Republika",
    group: "media_nasional",
    category: "Media Kredibel Terverifikasi",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_LEGACY,
    url: GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS,
    displayUrl: GOOGLE_NEWS_DISPLAY_URL,
    description: "Fusi cepat berita dampak nyata (korban/akses putus) dengan peringatan BMKG Nowcast.",
    scope: "NASIONAL",
    publisher: "Media Kredibel Regional",
  }),

  // ===== Feed baru N20-4 — media lokal DIY (Tier-3, dedup dengan media nasional) =====
  newFeed({
    id: "harian_jogja",
    quietHours: 24,
    name: "Harian Jogja — RSS",
    provider: "Harian Jogja",
    group: "media_lokal_diy",
    category: "Media Lokal & Nasional Tambahan",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_NEW,
    url: "https://www.harianjogja.com/rss",
    description: "Berita harian DIY (judul + cuplikan + tautan); disaring gerbang N20-2, Tier-3 sampai terkonfirmasi.",
    scope: "DIY",
    publisher: "Harian Jogja",
    host: "harianjogja.com",
    domains: ["harianjogja.com"],
    intervalSec: POLITE_INTERVAL_MEDIA_SEC,
    robots: "mengizinkan",
    publisherKey: "harianjogja",
    publisherAliases: ["harian jogja", "harianjogja"],
  }),
  newFeed({
    id: "radar_jogja",
    quietHours: 24,
    name: "Radar Jogja — RSS",
    provider: "Radar Jogja (JawaPos)",
    group: "media_lokal_diy",
    category: "Media Lokal & Nasional Tambahan",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_NEW,
    url: "https://radarjogja.jawapos.com/rss.xml",
    description: "Berita DIY dari Radar Jogja (judul + cuplikan + tautan); Tier-3 sampai terkonfirmasi.",
    scope: "DIY",
    publisher: "Radar Jogja",
    host: "radarjogja.jawapos.com",
    domains: ["radarjogja.jawapos.com"],
    intervalSec: POLITE_INTERVAL_MEDIA_SEC,
    robots: "mengizinkan",
    publisherKey: "radarjogja",
    publisherAliases: ["radar jogja", "radarjogja"],
  }),

  // ===== Feed baru N20-4 — media nasional (Tier-3) =====
  newFeed({
    id: "liputan6_news",
    quietHours: 24,
    name: "Liputan6 — Berita Terbaru",
    provider: "Liputan6.com",
    group: "media_nasional",
    category: "Media Lokal & Nasional Tambahan",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_NEW,
    url: "https://feed.liputan6.com/rss/news",
    description: "Kanal berita umum Liputan6 untuk koroborasi lintas media; kanal non-berita tidak diambil.",
    scope: "NASIONAL",
    publisher: "Liputan6.com",
    host: "liputan6.com",
    domains: ["liputan6.com"],
    intervalSec: POLITE_INTERVAL_MEDIA_SEC,
    robots: "mengizinkan",
    publisherKey: "liputan6",
    publisherAliases: ["liputan6"],
  }),
  newFeed({
    id: "okezone_news",
    quietHours: 24,
    name: "Okezone — Berita",
    provider: "Okezone.com",
    group: "media_nasional",
    category: "Media Lokal & Nasional Tambahan",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_NEW,
    url: "https://sindikasi.okezone.com/index.php/rss/0/RSS2.0",
    description: "Kanal sindikasi berita Okezone untuk koroborasi lintas media (Tier-3).",
    scope: "NASIONAL",
    publisher: "Okezone",
    host: "okezone.com",
    domains: ["okezone.com"],
    intervalSec: POLITE_INTERVAL_MEDIA_SEC,
    robots: "mengizinkan",
    publisherKey: "okezone",
    publisherAliases: ["okezone"],
  }),
  newFeed({
    id: "sindonews",
    quietHours: 24,
    name: "Sindonews — Berita",
    provider: "Sindonews.com",
    group: "media_nasional",
    category: "Media Lokal & Nasional Tambahan",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_NEW,
    url: "https://www.sindonews.com/feed",
    description: "Feed berita Sindonews untuk koroborasi lintas media (Tier-3).",
    scope: "NASIONAL",
    publisher: "Sindonews",
    host: "sindonews.com",
    domains: ["sindonews.com"],
    intervalSec: POLITE_INTERVAL_MEDIA_SEC,
    robots: "mengizinkan",
    publisherKey: "sindonews",
    publisherAliases: ["sindonews", "sindo"],
  }),
  newFeed({
    id: "tempo_nasional",
    quietHours: 72,
    name: "Tempo.co — Nasional",
    provider: "Tempo.co",
    group: "media_nasional",
    category: "Media Kredibel Terverifikasi",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_MEDIA_LEGACY,
    url: "https://rss.tempo.co/nasional",
    description: "Kanal nasional Tempo (anggota whitelist media kredibel sejak N17-1) kini juga tersedia sebagai feed langsung.",
    scope: "NASIONAL",
    publisher: "Tempo.co",
    host: "tempo.co",
    domains: ["tempo.co"],
    intervalSec: POLITE_INTERVAL_MEDIA_SEC,
    robots: "mengizinkan",
    publisherKey: "tempo",
    publisherAliases: ["tempo"],
  }),
  newFeed({
    id: "kumparan",
    quietHours: 24,
    name: "Kumparan — Berita Terbaru",
    provider: "kumparan.com",
    group: "media_nasional",
    category: "Media Lokal & Nasional Tambahan",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_NEW,
    url: "https://lapi.kumparan.com/v2.0/rss/",
    description: "Feed umum kumparan (semua kategori; disaring ketat oleh gerbang N20-2, Tier-3).",
    scope: "NASIONAL",
    publisher: "Kumparan",
    host: "kumparan.com",
    domains: ["kumparan.com"],
    intervalSec: POLITE_INTERVAL_MEDIA_SEC,
    robots: "tidak_ada",
    publisherKey: "kumparan",
    publisherAliases: ["kumparan"],
  }),

  // ===== Feed baru N20-4 — siaran pers otoritas daerah (Tier-2 maksimum; BUKAN data terstruktur ⇒ tidak pernah Tier-1) =====
  newFeed({
    id: "bpbd_diy",
    quietHours: 72,
    name: "BPBD DIY — Berita Resmi",
    provider: "BPBD Daerah Istimewa Yogyakarta",
    group: "otoritas",
    category: "Siaran Pers Otoritas Daerah",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PRESS_AUTHORITY,
    url: "https://bpbd.jogjaprov.go.id/rss.xml",
    description: "Siaran pers/berita situs resmi BPBD DIY; sinyal resmi tak-terstruktur, tidak menggantikan data BNPB/BMKG.",
    scope: "DIY",
    publisher: "BPBD DIY",
    host: "bpbd.jogjaprov.go.id",
    intervalSec: POLITE_INTERVAL_OFFICIAL_SEC,
    robots: "mengizinkan",
    publisherKey: "bpbd_diy",
    publisherAliases: ["bpbd diy", "bpbd daerah istimewa yogyakarta", "bpbd jogjaprov", "bpbd prov diy"],
  }),
  newFeed({
    id: "bpbd_kulonprogo",
    quietHours: 144,
    name: "BPBD Kulon Progo — Berita Resmi",
    provider: "BPBD Kabupaten Kulon Progo",
    group: "otoritas",
    category: "Siaran Pers Otoritas Daerah",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PRESS_AUTHORITY,
    url: "https://bpbd.kulonprogokab.go.id/rss.xml",
    description: "Siaran pers/berita situs resmi BPBD Kulon Progo; sinyal resmi tak-terstruktur (latensi feed ±4 dtk).",
    scope: "DIY",
    publisher: "BPBD Kulon Progo",
    host: "bpbd.kulonprogokab.go.id",
    intervalSec: POLITE_INTERVAL_OFFICIAL_SEC,
    robots: "mengizinkan",
    publisherKey: "bpbd_kulonprogo",
    publisherAliases: ["bpbd kulon progo", "bpbd kabupaten kulon progo", "bpbd kulonprogo"],
  }),
  newFeed({
    id: "bpbd_bantul",
    quietHours: 696,
    name: "BPBD Bantul — Berita Resmi",
    provider: "BPBD Kabupaten Bantul",
    group: "otoritas",
    category: "Siaran Pers Otoritas Daerah",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PRESS_AUTHORITY,
    url: "https://bpbd.bantulkab.go.id/feed/",
    description: "Siaran pers/berita situs resmi BPBD Bantul; sinyal resmi tak-terstruktur (situs jarang memperbarui).",
    scope: "DIY",
    publisher: "BPBD Bantul",
    host: "bpbd.bantulkab.go.id",
    intervalSec: POLITE_INTERVAL_OFFICIAL_SEC,
    robots: "mengizinkan",
    publisherKey: "bpbd_bantul",
    publisherAliases: ["bpbd bantul", "bpbd kabupaten bantul", "bpbd bantulkab"],
  }),
  newFeed({
    id: "bpbd_gunungkidul",
    quietHours: 408,
    name: "BPBD Gunungkidul — Berita Resmi",
    provider: "BPBD Kabupaten Gunungkidul",
    group: "otoritas",
    category: "Siaran Pers Otoritas Daerah",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PRESS_AUTHORITY,
    url: "https://bpbd.gunungkidulkab.go.id/feed/",
    description: "Siaran pers/berita situs resmi BPBD Gunungkidul; sinyal resmi tak-terstruktur.",
    scope: "DIY",
    publisher: "BPBD Gunungkidul",
    host: "bpbd.gunungkidulkab.go.id",
    intervalSec: POLITE_INTERVAL_OFFICIAL_SEC,
    robots: "mengizinkan",
    publisherKey: "bpbd_gunungkidul",
    publisherAliases: ["bpbd gunungkidul", "bpbd kabupaten gunungkidul", "bpbd gunungkidulkab"],
  }),

  // ===== Feed baru N20-4 — kanal Persyarikatan (Tier-2 informatif; memperkaya konteks, bukan menggantikan data resmi) =====
  newFeed({
    id: "muhammadiyah",
    quietHours: 24,
    name: "Muhammadiyah — Kabar Persyarikatan",
    provider: "Persyarikatan Muhammadiyah",
    group: "persyarikatan",
    category: "Kanal Persyarikatan",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PERSYARIKATAN,
    url: "https://muhammadiyah.or.id/feed/",
    description: "Kanal berita resmi Persyarikatan; konteks respons organisasi, bukan data resmi pemerintah.",
    scope: "NASIONAL",
    publisher: "Muhammadiyah",
    host: "muhammadiyah.or.id",
    intervalSec: POLITE_INTERVAL_OFFICIAL_SEC,
    robots: "mengizinkan",
    publisherKey: "muhammadiyah",
    // Pencocokan PERSIS: "Universitas/RS/Sekolah Muhammadiyah …" bukan kanal Persyarikatan pusat.
    publisherExactAliases: ["muhammadiyah", "muhammadiyah or id", "pp muhammadiyah", "persyarikatan muhammadiyah"],
  }),
  newFeed({
    id: "mdmc_pp",
    quietHours: 480,
    name: "MDMC PP Muhammadiyah — Berita",
    provider: "MDMC PP Muhammadiyah",
    group: "persyarikatan",
    category: "Kanal Persyarikatan",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PERSYARIKATAN,
    url: "https://mdmc.or.id/feed/",
    description: "Berita kegiatan MDMC (respons bencana, relawan); konteks respons organisasi, bukan data resmi pemerintah.",
    scope: "NASIONAL",
    publisher: "MDMC",
    host: "mdmc.or.id",
    intervalSec: POLITE_INTERVAL_OFFICIAL_SEC,
    robots: "mengizinkan",
    publisherKey: "mdmc",
    publisherAliases: ["mdmc pp muhammadiyah", "muhammadiyah disaster management center", "mdmc"],
  }),
  newFeed({
    id: "lazismu",
    quietHours: 72,
    name: "Lazismu — Berita",
    provider: "Lazismu",
    group: "persyarikatan",
    category: "Kanal Persyarikatan",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PERSYARIKATAN,
    url: "https://lazismu.org/feed/",
    description: "Berita lembaga zakat Persyarikatan (penyaluran bantuan bencana); konteks respons, bukan data resmi pemerintah.",
    scope: "NASIONAL",
    publisher: "Lazismu",
    host: "lazismu.org",
    intervalSec: POLITE_INTERVAL_OFFICIAL_SEC,
    robots: "tidak_ada",
    publisherKey: "lazismu",
    publisherAliases: ["lazismu"],
  }),

  // ===== Kandidat TIDAK TERSEDIA — dicatat jujur; tidak dipaksakan; bot-protection tidak dielakkan =====
  unavailable({
    id: "tribun_jogja",
    scope: "DIY",
    name: "Tribun Jogja",
    provider: "Tribun Jogja",
    group: "media_lokal_diy",
    category: "Media Lokal & Nasional Tambahan",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_NEW,
    url: "https://jogja.tribunnews.com/",
    reason: "HTTP 403 pada beranda dan seluruh jalur feed konvensional (kemungkinan perlindungan bot); tidak dielakkan. Artikelnya masih dapat masuk lewat agregator Google News.",
    publisherKey: "tribun",
    publisherAliases: ["tribun"],
  }),
  unavailable({
    id: "kr_jogja",
    scope: "DIY",
    name: "Kedaulatan Rakyat",
    provider: "Kedaulatan Rakyat (KR Jogja)",
    group: "media_lokal_diy",
    category: "Media Lokal & Nasional Tambahan",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_NEW,
    url: "https://www.krjogja.com/",
    reason: "Tidak ada feed RSS/Atom valid: /feed HTTP 404 dan /rss mengembalikan halaman HTML (bukan feed). URL feed tidak dikarang.",
    publisherKey: "krjogja",
    publisherAliases: ["krjogja", "kedaulatan rakyat"],
  }),
  unavailable({
    id: "detik_com",
    scope: "NASIONAL",
    name: "detik.com / detikJogja",
    provider: "detikcom",
    group: "media_nasional",
    category: "Media Kredibel Terverifikasi",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_MEDIA_LEGACY,
    url: "https://rss.detik.com/index.php/detikcom",
    reason: "Host rss.detik.com gagal koneksi (fetch failed) dan jalur feed konvensional di detik.com HTTP 404; tidak ada feed valid terverifikasi. Tetap berstatus media kredibel bila muncul lewat agregator Google News.",
    domains: ["detik.com"],
    publisherKey: "detik",
    publisherAliases: ["detik"],
  }),
  unavailable({
    id: "kompas_regional",
    scope: "DIY",
    name: "Kompas.com — Regional (Jogja)",
    provider: "Kompas.com",
    group: "media_lokal_diy",
    category: "Media Kredibel Terverifikasi",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_MEDIA_LEGACY,
    url: "https://regional.kompas.com/",
    reason: "Jalur feed konvensional HTTP 404 dan tidak ada tautan alternate RSS pada beranda; tidak ada feed valid terverifikasi. Tetap berstatus media kredibel bila muncul lewat Google News.",
    domains: ["regional.kompas.com", "kompas.com"],
    publisherKey: "kompas",
    publisherAliases: ["kompas"],
  }),
  unavailable({
    id: "suara_com",
    scope: "NASIONAL",
    name: "Suara.com",
    provider: "Suara.com",
    group: "media_nasional",
    category: "Media Lokal & Nasional Tambahan",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_NEW,
    url: "https://www.suara.com/",
    reason: "Tidak ada feed RSS/Atom valid: /rss.xml menjawab HTTP 200 tetapi isinya bukan feed. URL feed tidak dikarang.",
    publisherKey: "suara",
    publisherAliases: ["suara"],
  }),
  unavailable({
    id: "merdeka",
    scope: "NASIONAL",
    name: "Merdeka.com",
    provider: "Merdeka.com",
    group: "media_nasional",
    category: "Media Lokal & Nasional Tambahan",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_NEW,
    url: "https://www.merdeka.com/",
    reason: "Tidak ada feed RSS/Atom valid: /feed/ HTTP 404 dan beranda tanpa tautan alternate RSS.",
    publisherKey: "merdeka",
    publisherAliases: ["merdeka"],
  }),
  unavailable({
    id: "republika",
    scope: "NASIONAL",
    name: "Republika",
    provider: "Republika Online",
    group: "media_nasional",
    category: "Media Kredibel Terverifikasi",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_MEDIA_LEGACY,
    url: "https://www.republika.co.id/",
    reason: "HTTP 403 pada beranda dan robots.txt (kemungkinan perlindungan bot); tidak dielakkan. Tetap berstatus media kredibel bila muncul lewat Google News.",
    domains: ["republika.co.id"],
    publisherKey: "republika",
    publisherAliases: ["republika"],
  }),
  unavailable({
    id: "bnpb_siaran_pers",
    scope: "NASIONAL",
    name: "BNPB — Siaran Pers / Informasi Bencana",
    provider: "BNPB",
    group: "otoritas",
    category: "Siaran Pers Otoritas Daerah",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PRESS_AUTHORITY,
    url: "https://bnpb.go.id/",
    reason: "HTTP 403 pada situs web BNPB (kemungkinan perlindungan bot); tidak dielakkan. Data kejadian resmi BNPB/BPBD tetap masuk lewat adaptor bnpb_geoportal (ArcGIS).",
  }),
  unavailable({
    id: "bpbd_sleman",
    scope: "DIY",
    name: "BPBD Sleman — Berita Resmi",
    provider: "BPBD Kabupaten Sleman",
    group: "otoritas",
    category: "Siaran Pers Otoritas Daerah",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PRESS_AUTHORITY,
    url: "https://bpbd.slemankab.go.id/",
    reason: "HTTP 403 pada beranda dan robots.txt (kemungkinan perlindungan bot); tidak dielakkan.",
    publisherKey: "bpbd_sleman",
    publisherAliases: ["bpbd sleman", "bpbd kabupaten sleman"],
  }),
  unavailable({
    id: "bpbd_kota_yogyakarta",
    scope: "DIY",
    name: "BPBD Kota Yogyakarta — Berita Resmi",
    provider: "BPBD Kota Yogyakarta",
    group: "otoritas",
    category: "Siaran Pers Otoritas Daerah",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PRESS_AUTHORITY,
    url: "https://bpbd.jogjakota.go.id/",
    reason: "Beranda dan robots.txt HTTP 200 tanpa tautan alternate RSS, tetapi seluruh jalur feed konvensional (/feed, /rss, /rss.xml, /atom.xml, dll.) menjawab HTTP 500; tidak ada feed yang dapat diverifikasi.",
    publisherKey: "bpbd_kota_yogyakarta",
    publisherAliases: ["bpbd kota yogyakarta", "bpbd kota jogja", "bpbd jogjakota"],
  }),
  unavailable({
    id: "bpptkg",
    scope: "DIY",
    name: "BPPTKG — Aktivitas Merapi",
    provider: "BPPTKG (Kementerian ESDM)",
    group: "otoritas",
    category: "Siaran Pers Otoritas Daerah",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PRESS_AUTHORITY,
    url: "https://bpptkg.esdm.go.id/",
    reason: "Gagal koneksi (fetch failed) saat verifikasi; tidak ada feed yang dapat diverifikasi. Status aktivitas gunung api tetap dari adaptor pvmbg_magma (PVMBG/MAGMA).",
  }),
  unavailable({
    id: "bmkg_web_berita",
    scope: "NASIONAL",
    name: "BMKG — Berita & Siaran Pers (situs web)",
    provider: "BMKG",
    group: "otoritas",
    category: "Siaran Pers Otoritas Daerah",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PRESS_AUTHORITY,
    url: "https://www.bmkg.go.id/",
    reason: "HTTP 403 pada beranda dan robots.txt situs web (kemungkinan perlindungan bot); tidak dielakkan. Peringatan dini cuaca/CAP tetap dari adaptor bmkg_nowcast (indeks CAP nasional terverifikasi HTTP 200 pada 2026-12-13).",
  }),
  unavailable({
    id: "basarnas",
    scope: "NASIONAL",
    name: "Basarnas — Operasi SAR",
    provider: "Basarnas",
    group: "otoritas",
    category: "Siaran Pers Otoritas Daerah",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PRESS_AUTHORITY,
    url: "https://basarnas.go.id/",
    reason: "Tidak ada feed RSS/Atom valid: jalur feed konvensional HTTP 404 dan beranda tanpa tautan alternate RSS.",
  }),
  unavailable({
    id: "sipongi",
    scope: "NASIONAL",
    name: "KLHK SiPongi — Karhutla/Hotspot",
    provider: "Kementerian Kehutanan/KLHK (SiPongi)",
    group: "otoritas",
    category: "Siaran Pers Otoritas Daerah",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PRESS_AUTHORITY,
    url: "https://sipongi.menlhk.go.id/",
    reason: "Gagal koneksi (fetch failed) saat verifikasi; tidak ada API/feed tanpa kunci yang dapat diverifikasi.",
  }),
  unavailable({
    id: "suara_muhammadiyah",
    scope: "NASIONAL",
    name: "Suara Muhammadiyah",
    provider: "Suara Muhammadiyah",
    group: "persyarikatan",
    category: "Kanal Persyarikatan",
    trustClass: "KREDIBEL",
    trustTierLabel: TIER_PERSYARIKATAN,
    url: "https://suaramuhammadiyah.id/",
    reason: "Tidak ada feed RSS/Atom valid: jalur feed konvensional HTTP 404 dan beranda tanpa tautan alternate RSS.",
    domains: ["suaramuhammadiyah.id"],
    publisherKey: "suaramuhammadiyah",
    publisherAliases: ["suara muhammadiyah", "suaramuhammadiyah"],
  }),
  unavailable({
    id: "petabencana",
    scope: "NASIONAL",
    name: "PetaBencana.id (laporan banjir crowdsourced)",
    provider: "PetaBencana.id",
    group: "tambahan",
    category: "Media Lokal & Nasional Tambahan",
    trustClass: "MEDIA",
    trustTierLabel: TIER_MEDIA_NEW,
    url: "https://petabencana.id/",
    reason: "Tidak ada feed RSS/Atom valid (seluruh jalur feed konvensional menjawab HTTP 200 berisi halaman HTML, bukan feed). Cakupan wilayah dan izin/ketentuan penggunaan API-nya belum terverifikasi, sehingga tidak dipaksakan (L2 N20-4: opsional hanya bila cakupan dan izin terverifikasi).",
  }),

  // ===== Kueri nasional N25-2 — keluarga bahaya tanpa kata wilayah + gelombang wilayah (lihat newsQueries.ts) =====
  ...buildNewsQueries().map(newsQueryFeed),
];

// ---------------------------------------------------------------------------------------------------------------
// Akses terkurasi
// ---------------------------------------------------------------------------------------------------------------

const REGISTRY_BY_ID: ReadonlyMap<string, LiveSourceDef> = new Map(LIVE_SOURCE_REGISTRY.map((s) => [s.id, s]));

export function getRegistrySource(id: string): LiveSourceDef | undefined {
  return REGISTRY_BY_ID.get(id);
}

export function getAvailableSources(): readonly LiveSourceDef[] {
  return LIVE_SOURCE_REGISTRY.filter((s) => s.availability === "tersedia");
}

export function getUnavailableSources(): readonly LiveSourceDef[] {
  return LIVE_SOURCE_REGISTRY.filter((s) => s.availability === "tidak_tersedia");
}

export type LiveFeedSourceDef = LiveSourceDef & { feed: LiveFeedSpec };

export function hasFeedSpec(def: LiveSourceDef): def is LiveFeedSourceDef {
  return def.adapter === "feed" && def.feed !== undefined;
}

/** Feed yang diambil Mode Live: tersedia, aktif, dan punya spesifikasi feed. */
export function getEnabledFeedSources(): readonly LiveFeedSourceDef[] {
  return LIVE_SOURCE_REGISTRY.filter(
    (s): s is LiveFeedSourceDef => s.availability === "tersedia" && s.enabled && hasFeedSpec(s)
  );
}

export interface RegistrySummary {
  total: number;
  tersedia: number;
  tidakTersedia: number;
  /** Feed berita/siaran pers yang aktif diambil tiap siklus. */
  feedAktif: number;
  /** Adaptor khusus (BMKG/BNPB/PVMBG/…); diambil modul masing-masing. */
  adaptorKhusus: number;
}

export function summarizeRegistry(): RegistrySummary {
  const available = getAvailableSources();
  return {
    total: LIVE_SOURCE_REGISTRY.length,
    tersedia: available.length,
    tidakTersedia: LIVE_SOURCE_REGISTRY.length - available.length,
    feedAktif: getEnabledFeedSources().length,
    adaptorKhusus: available.filter((s) => s.adapter === "dedicated").length,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Whitelist & kunci penerbit — DITURUNKAN dari registri
// ---------------------------------------------------------------------------------------------------------------

/**
 * Domain media/otoritas kredibel (Fast-Track Tier-2). Diturunkan dari SEMUA sumber berkelas `KREDIBEL` — termasuk yang
 * feed langsungnya `tidak_tersedia` (mis. detik/Kompas/Republika tetap kredibel saat muncul lewat agregator).
 */
export const CREDIBLE_MEDIA_WHITELIST_DOMAINS: readonly string[] = [
  ...new Set(LIVE_SOURCE_REGISTRY.filter((s) => s.trustClass === "KREDIBEL").flatMap((s) => [...s.domains])),
];

/** Kunci penerbit kredibel (hasil `normalizePublisherKey`), diturunkan dari registri. */
export const CREDIBLE_PUBLISHER_KEYS: ReadonlySet<string> = new Set(
  LIVE_SOURCE_REGISTRY.filter((s) => s.trustClass === "KREDIBEL" && s.publisherKey).map((s) => s.publisherKey as string)
);

function plainPublisherText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface AliasRule {
  key: string;
  alias: string;
  exact: boolean;
}

/** Penerbit yang hanya muncul lewat agregator (tidak punya entri registri) — perilaku lama dipertahankan. */
const EXTRA_PUBLISHER_ALIASES: ReadonlyArray<{ key: string; aliases: readonly string[] }> = [
  { key: "metrotv", aliases: ["metrotv", "metro tv"] },
  { key: "tvone", aliases: ["tvone"] },
];

function buildAliasRules(): readonly AliasRule[] {
  const rules: AliasRule[] = [];
  for (const s of LIVE_SOURCE_REGISTRY) {
    if (!s.publisherKey) continue;
    for (const alias of s.publisherAliases ?? []) {
      const plain = plainPublisherText(alias);
      if (plain) rules.push({ key: s.publisherKey, alias: plain, exact: false });
    }
    for (const alias of s.publisherExactAliases ?? []) {
      const plain = plainPublisherText(alias);
      if (plain) rules.push({ key: s.publisherKey, alias: plain, exact: true });
    }
  }
  for (const extra of EXTRA_PUBLISHER_ALIASES) {
    for (const alias of extra.aliases) rules.push({ key: extra.key, alias: plainPublisherText(alias), exact: false });
  }
  // Pencocokan PERSIS lebih dulu (tidak bisa berbenturan), lalu alias terpanjang lebih dulu agar
  // "suara muhammadiyah" mengalahkan "suara" dan "mdmc pp muhammadiyah" mengalahkan "mdmc".
  return rules.sort((a, b) => Number(b.exact) - Number(a.exact) || b.alias.length - a.alias.length);
}

const ALIAS_RULES: readonly AliasRule[] = buildAliasRules();

/**
 * Kunci penerbit kanonis dari teks nama/domain penerbit, atau `null` bila tidak dikenal. Murni dan deterministik.
 */
export function resolvePublisherKey(text: string): string | null {
  const plain = plainPublisherText(text);
  if (!plain) return null;
  for (const rule of ALIAS_RULES) {
    if (rule.exact ? plain === rule.alias : plain.includes(rule.alias)) return rule.key;
  }
  return null;
}
