/**
 * Deduplikasi berita lintas media (N20-2): mengenali judul berbeda yang melaporkan KEJADIAN YANG SAMA agar
 * satu kejadian = satu pin, bukan puluhan (tangkapan RSS nyata 13 Des 2026: ±25 judul untuk satu puting beliung
 * di Sumedang). Fungsi di sini MURNI (tanpa jaringan/jam/acak) dan deterministik.
 *
 * Kriteria "kejadian yang sama" (semuanya harus terpenuhi; ambang tetap, bukan hasil pelatihan):
 *  1. Keluarga bahaya sama (hidro: banjir/bandang/longsor/lahar dingin; gempa: gempa/tsunami/likuifaksi; lainnya
 *     per jenis) — liputan majemuk "banjir dan longsor" sering diklasifikasi berbeda antarmedia.
 *  2. Selisih waktu terbit ≤ `windowHours` (default 48 jam; rantai: A~B dan B~C ⇒ satu kelompok).
 *  3. Provinsi hasil geokode sama (kejadian berbeda di provinsi berbeda tidak pernah digabung) — kecuali keluarga
 *     gempa, yang provinsinya bisa berbeda karena laporan "dirasakan hingga ..." (token pembeda tetap wajib).
 *  4. Berbagi ≥ `minSharedTokens` (default 1) token PEMBEDA pada judul — token selain kata umum (kata tugas,
 *     kata administratif, kata bahaya/kejadian/dampak) dan selain nama provinsi, sehingga yang tersisa pada
 *     praktiknya nama tempat/tokoh/objek ("sumedang", "rancakalong", "udin", "kali code").
 *
 * Penggabungannya sendiri (sumber penguat, tingkat kepercayaan) dilakukan `trustEngine.ts` agar semantik
 * Tier N17 tetap satu tempat; modul ini hanya MENGELOMPOKKAN.
 */

import {
  EVENT_VERBS,
  HAZARD_SPECIFIC_CUES,
  IMPACT_CUES,
  normalizeLexiconText,
} from "@/lib/live/newsFilterLexicon";
import type { HazardType } from "@/lib/types/incident";

export interface NewsDedupeOptions {
  /** Selisih waktu terbit maksimum antar dua butir dari kejadian yang sama (jam). Default 48. */
  windowHours?: number;
  /** Jumlah minimum token pembeda yang dibagi dua judul. Default 1. */
  minSharedTokens?: number;
}

export const NEWS_DEDUPE_DEFAULTS = {
  windowHours: 48,
  minSharedTokens: 1,
} as const;

/** Bagian `IncidentRecord` yang dibutuhkan pengelompokan (agar mudah diuji tanpa membangun insiden utuh). */
export interface NewsDedupeCandidate {
  id: string;
  title: string;
  hazard: HazardType;
  occurredAt: string;
  provinceName?: string | null;
}

/* -------------------------------------------------------------------------------------------------
 * Token pembeda
 * ----------------------------------------------------------------------------------------------- */

const STOPWORDS =
  "di ke dari yang dan dengan untuk pada akibat saat usai oleh dalam ini itu tak tidak ada atau juga sudah telah masih kembali hingga sampai sejumlah beberapa seluruh semua para kini hari lalu baru lagi pun akan bisa dapat harus karena sebagai antara serta namun setelah sebelum ketika sambil agar supaya bahwa adalah yakni yaitu jadi menjadi mulai terus makin semakin amat sangat paling lebih kurang dekat atas bawah depan belakang dua tiga empat lima enam tujuh delapan sembilan sepuluh puluhan ratusan ribuan ribu juta sempat bakal belum kena sebuah satu dalam menjadi tanpa sebut ungkap ujar kata minta diminta dilaporkan melaporkan";

const ADMIN_WORDS =
  "kota kabupaten kab kec kecamatan desa kelurahan kalurahan dusun kampung provinsi wilayah daerah pesisir lokasi permukiman pemukiman kawasan area sekitar";

const NEWS_WORDS =
  "update terbaru terkini video foto live kronologi detik menit jam pagi siang sore malam dini bupati wali gubernur camat lurah kades presiden menteri bpbd bnpb bmkg basarnas tim petugas polisi polres polsek tni relawan posko bantuan status siaga darurat tanggap penanganan penyebab ancaman peringatan potensi kondisi situasi sepekan sepanjang sejak";

const HAZARD_AND_IMPACT_WORDS =
  "banjir bandang longsor gempa bumi bumi tsunami erupsi letusan meletus gunung awan panas abu vulkanik lahar puting beliung angin kencang ribut topan badai siklon cuaca ekstrem gelombang tinggi pasang rob abrasi kekeringan kemarau karhutla kebakaran hutan lahan kabut asap hotspot titik tanah likuifaksi hujan deras lebat air sungai meluap magnitudo guncang guncangan getaran dirasakan rumah bangunan warga penduduk korban jiwa luka meninggal tewas hilang mengungsi pengungsi terdampak dampak evakuasi jalan jembatan putus tutup akses lumpuh listrik padam rusak parah roboh ambruk tumbang terendam tergenang rendam genangan terjang landa hanyut hantam sapu porak poranda hancur";

function tokensOf(phrases: readonly string[] | string): string[] {
  const text = Array.isArray(phrases) ? phrases.join(" ") : (phrases as string);
  return normalizeLexiconText(text).split(" ").filter(Boolean);
}

/** Token umum (tidak membedakan kejadian). Diturunkan dari kamus saringan + daftar tetap; dihitung sekali. */
const GENERIC_TOKENS: ReadonlySet<string> = new Set([
  ...tokensOf(STOPWORDS),
  ...tokensOf(ADMIN_WORDS),
  ...tokensOf(NEWS_WORDS),
  ...tokensOf(HAZARD_AND_IMPACT_WORDS),
  ...tokensOf(EVENT_VERBS),
  ...tokensOf(IMPACT_CUES),
  ...tokensOf(HAZARD_SPECIFIC_CUES),
]);

/** Kata pengisi: kata tugas, kata administratif, dan kata pemberitaan umum (tanpa kata bahaya/dampak). */
const FILLER_TOKENS: ReadonlySet<string> = new Set([
  ...tokensOf(STOPWORDS),
  ...tokensOf(ADMIN_WORDS),
  ...tokensOf(NEWS_WORDS),
]);

/**
 * Benar bila token adalah kata pengisi (kata sambung/tugas, kata administratif seperti "kota", atau kata
 * pemberitaan umum seperti "terbaru"). Dipakai N20-3 agar frasa kamus tidak dibuka/ditutup oleh kata pengisi.
 */
export function isFillerToken(token: string): boolean {
  return FILLER_TOKENS.has(token);
}

/**
 * Token pembeda sebuah judul (terurut, unik): huruf kecil `a-z0-9`, panjang ≥ 3, bukan angka murni, bukan token
 * umum, dan bukan bagian nama provinsi (nama provinsi sama pada semua butir sewilayah sehingga tidak membedakan).
 */
export function extractDedupeTokens(title: string, provinceName?: string | null): string[] {
  const provinceTokens = new Set(tokensOf(provinceName ?? ""));
  const tokens = new Set<string>();
  for (const token of normalizeLexiconText(title).split(" ")) {
    if (token.length < 3) continue;
    if (/^\d+$/.test(token)) continue;
    if (GENERIC_TOKENS.has(token) || provinceTokens.has(token)) continue;
    tokens.add(token);
  }
  return Array.from(tokens).sort();
}

/* -------------------------------------------------------------------------------------------------
 * Keluarga bahaya
 * ----------------------------------------------------------------------------------------------- */

const HAZARD_FAMILY: Readonly<Record<HazardType, string>> = {
  banjir: "hidro",
  banjir_bandang: "hidro",
  longsor: "hidro",
  lahar_dingin: "hidro",
  gempa: "gempa",
  tsunami: "gempa",
  likuifaksi: "gempa",
  erupsi: "erupsi",
  cuaca_ekstrem: "cuaca",
  gelombang_ekstrem: "gelombang",
  kekeringan: "kekeringan",
  karhutla: "karhutla",
};

export function hazardFamilyOf(hazard: HazardType): string {
  return HAZARD_FAMILY[hazard] ?? hazard;
}

/* -------------------------------------------------------------------------------------------------
 * Perbandingan & pengelompokan
 * ----------------------------------------------------------------------------------------------- */

export interface NewsEventComparison {
  same: boolean;
  /** Token pembeda yang dibagi kedua judul (kosong bila tidak sama). */
  sharedTokens: string[];
  /** Alasan singkat (Bahasa Indonesia) — mengapa sama atau mengapa tidak. */
  reason: string;
}

function parseMs(iso: string): number | null {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function normalizeProvince(raw?: string | null): string {
  return normalizeLexiconText(raw ?? "");
}

export function compareNewsEvents(
  a: NewsDedupeCandidate,
  b: NewsDedupeCandidate,
  options: NewsDedupeOptions = {}
): NewsEventComparison {
  const windowMs = (options.windowHours ?? NEWS_DEDUPE_DEFAULTS.windowHours) * 3_600_000;
  const minShared = options.minSharedTokens ?? NEWS_DEDUPE_DEFAULTS.minSharedTokens;

  if (hazardFamilyOf(a.hazard) !== hazardFamilyOf(b.hazard)) {
    return { same: false, sharedTokens: [], reason: "keluarga bahaya berbeda" };
  }
  const provinceA = normalizeProvince(a.provinceName);
  const provinceB = normalizeProvince(b.provinceName);
  if (!provinceA || !provinceB) {
    return { same: false, sharedTokens: [], reason: "provinsi tidak diketahui" };
  }
  // Gempa: laporan "dirasakan hingga <wilayah lain>" memetakan berita ke provinsi tempat gempa DIRASAKAN, bukan
  // pusatnya (gempa Pacitan, Jawa Timur, juga terbit sebagai berita "DIY"). Untuk keluarga gempa provinsi boleh
  // berbeda selama berbagi token pembeda (nama pusat gempa); bahaya lain wajib satu provinsi.
  if (provinceA !== provinceB && hazardFamilyOf(a.hazard) !== "gempa") {
    return { same: false, sharedTokens: [], reason: "provinsi berbeda" };
  }
  const msA = parseMs(a.occurredAt);
  const msB = parseMs(b.occurredAt);
  if (msA !== null && msB !== null && Math.abs(msA - msB) > windowMs) {
    return { same: false, sharedTokens: [], reason: "selisih waktu terbit melewati jendela" };
  }
  const tokensA = extractDedupeTokens(a.title, a.provinceName);
  const tokensB = new Set(extractDedupeTokens(b.title, b.provinceName));
  const shared = tokensA.filter((token) => tokensB.has(token));
  if (shared.length < minShared) {
    return { same: false, sharedTokens: [], reason: "tidak ada token pembeda yang sama" };
  }
  return {
    same: true,
    sharedTokens: shared,
    reason: `bahaya, provinsi, dan waktu sama; token pembeda bersama: ${shared.join(", ")}`,
  };
}

/** Urutan deterministik: waktu terbit naik (yang tak terbaca di depan), lalu id. */
function compareByOccurredThenId(a: NewsDedupeCandidate, b: NewsDedupeCandidate): number {
  const msA = parseMs(a.occurredAt) ?? 0;
  const msB = parseMs(b.occurredAt) ?? 0;
  if (msA !== msB) return msA - msB;
  return a.id.localeCompare(b.id);
}

/**
 * Mengelompokkan butir yang melaporkan kejadian sama (rantai transitif via union-find). Hasil deterministik:
 * anggota tiap kelompok terurut (waktu naik, id), dan kelompok terurut menurut anggota pertamanya.
 * Butir tunggal menjadi kelompok beranggota satu.
 */
export function groupNewsDuplicates<T extends NewsDedupeCandidate>(
  items: readonly T[],
  options: NewsDedupeOptions = {}
): T[][] {
  const sorted = [...items].sort(compareByOccurredThenId);
  const parent = sorted.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    let cursor = index;
    while (parent[cursor] !== root) {
      const next = parent[cursor];
      parent[cursor] = root;
      cursor = next;
    }
    return root;
  };

  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length; j += 1) {
      const rootI = find(i);
      const rootJ = find(j);
      if (rootI === rootJ) continue;
      if (compareNewsEvents(sorted[i], sorted[j], options).same) {
        // Akar yang lebih kecil (anggota lebih awal) menjadi induk agar urutan kelompok stabil.
        if (rootI < rootJ) parent[rootJ] = rootI;
        else parent[rootI] = rootJ;
      }
    }
  }

  const groups = new Map<number, T[]>();
  for (let index = 0; index < sorted.length; index += 1) {
    const root = find(index);
    const list = groups.get(root) ?? [];
    list.push(sorted[index]);
    groups.set(root, list);
  }
  return Array.from(groups.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, members]) => members);
}
