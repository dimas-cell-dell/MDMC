/**
 * Gerbang berita berlapis (N20-2): satu-satunya urutan keputusan untuk berita media — dipakai
 * IDENTIK oleh produksi (`fetchNewsIncidents`) dan audit presisi (`newsAudit.decideNewsItem`).
 *
 * Urutan (murah → mahal), setiap tahap bisa menolak dan tahap tempat penolakan dicatat:
 *   1. `prefilter`  — kosakata bahaya terpusat (`HAZARD_VOCABULARY_*`); dibuang diam-diam.
 *   2. `usia`       — berita lebih tua dari horizon pemantauan (2× jendela segar per bahaya: 96/144/672 jam,
 *                     atau penimpaan datar `maxAgeHours`) ditolak `DITOLAK_USANG`; yang hanya melewati jendela
 *                     segar tetap lolos dan ditandai `PEMANTAUAN_LANJUTAN` oleh siklus hidup N13 (bukan aktif).
 *   3. `relevansi`  — saringan semantik fail-closed `evaluateNewsRelevance` (lapisan tolak judul, dst.).
 *   4. `lokasi`     — geokode Indonesia tanpa fallback (`DITOLAK_LOKASI_TIDAK_DIKENAL`).
 *
 * Murni & deterministik: TIDAK membaca jam/jaringan sendiri. Pemanggil menyuntikkan `nowMs`
 * (produksi: `Date.now()`; audit: `referenceNow` golden set) sehingga hasil audit identik antar-putaran.
 */

import { classifyHazardFromText } from "@/lib/live/indonesiaGeocoder";
import { geocodeNewsArticle } from "@/lib/live/newsGeocoder";
import { getFreshnessWindowHours } from "@/lib/live/lifecycleEngine";
import { evaluateNewsRelevance } from "@/lib/live/newsFilterEngine";
import {
  HAZARD_VOCABULARY_PATTERNS,
  HAZARD_VOCABULARY_PHRASES,
  matchLexiconPhrases,
  normalizeLexiconText,
  stripPublisherFromNewsText,
} from "@/lib/live/newsFilterLexicon";
import type { HazardType, NewsRejectCode } from "@/lib/types/incident";

/**
 * Faktor horizon pemantauan: berita lebih tua dari `FAKTOR × jendela segar bahaya` pasti diarsipkan otomatis
 * oleh mesin siklus hidup N13 (`ageHours > freshnessWindowHours * 2` → `SELESAI_ARSIP`), sehingga tidak ada
 * gunanya membentuk insiden baru darinya.
 */
export const NEWS_MONITOR_HORIZON_FACTOR = 2;

const MS_PER_HOUR = 3_600_000;

/* -------------------------------------------------------------------------------------------------
 * Tahap 1 — prasaring kosakata bahaya
 * ----------------------------------------------------------------------------------------------- */

/**
 * Benar bila teks memuat setidaknya satu frasa/pola kosakata bahaya (batas kata utuh, ternormalisasi).
 * Hanya melebarkan jangkauan analisis — TIDAK pernah menerima berita sendirian.
 */
export function hasHazardVocabulary(rawText: string): boolean {
  const norm = normalizeLexiconText(rawText);
  if (!norm) return false;
  if (matchLexiconPhrases(norm, HAZARD_VOCABULARY_PHRASES).length > 0) return true;
  return HAZARD_VOCABULARY_PATTERNS.some((pattern) => pattern.test(norm));
}

/* -------------------------------------------------------------------------------------------------
 * Tahap 2 — usia berita
 * ----------------------------------------------------------------------------------------------- */

/**
 * Status kesegaran berita (selaras dengan mesin siklus hidup N13, `lifecycleEngine.ts`):
 *  - `segar`          : usia ≤ jendela segar bahaya (48/72/336 jam; D2 "72 jam" = jendela medium).
 *  - `lewat_jendela`  : melewati jendela tetapi masih ≤ horizon pemantauan → LOLOS gerbang; siklus hidup
 *                       menetapkan `PEMANTAUAN_LANJUTAN` (tidak pernah `AKTIF_TERKONFIRMASI` untuk Tier 3).
 *  - `kedaluwarsa`    : melewati horizon (2× jendela) → `DITOLAK_USANG`; pasti diarsipkan otomatis.
 *  - `tanpa_tanggal`  : tanggal terbit hilang/tak terbaca → tidak ditolak karena usia (tidak dapat dibuktikan).
 */
export type NewsFreshnessStatus = "segar" | "lewat_jendela" | "kedaluwarsa" | "tanpa_tanggal";

export interface NewsFreshness {
  status: NewsFreshnessStatus;
  /** Usia dalam jam (negatif = tampak di masa depan); `null` bila tanggal tidak tersedia/tak valid. */
  ageHours: number | null;
  /** Jendela segar yang dipakai (jam). */
  windowHours: number | null;
  /** Horizon penolakan yang dipakai (jam). */
  horizonHours: number | null;
}

export interface NewsFreshnessContext {
  hazard: HazardType;
  title: string;
  summary?: string;
  /**
   * Penimpaan datar (jam): bila diisi, jendela = horizon = nilai ini (mis. 72 untuk kebijakan D2 yang ketat).
   * Bila kosong (default), jendela & horizon mengikuti `getFreshnessWindowHours` per jenis bahaya.
   */
  maxAgeHours?: number;
}

/**
 * Menilai kesegaran berita dari string tanggal terbit mentah (RFC 822/ISO).
 * Kebijakan: tanggal yang hilang/tak terbaca TIDAK menolak berita (usia tak dapat dibuktikan; keputusan
 * dicatat sebagai `tanpa_tanggal` agar terlihat di audit); tanggal yang tampak di masa depan dianggap segar.
 */
export function assessNewsFreshness(
  pubDateRaw: string | null | undefined,
  nowMs: number,
  context: NewsFreshnessContext
): NewsFreshness {
  const raw = (pubDateRaw ?? "").trim();
  if (!raw) return { status: "tanpa_tanggal", ageHours: null, windowHours: null, horizonHours: null };
  const publishedMs = Date.parse(raw);
  if (!Number.isFinite(publishedMs)) {
    return { status: "tanpa_tanggal", ageHours: null, windowHours: null, horizonHours: null };
  }
  const ageHours = (nowMs - publishedMs) / MS_PER_HOUR;

  const flat = context.maxAgeHours;
  const windowHours =
    typeof flat === "number" && Number.isFinite(flat) && flat > 0
      ? flat
      : getFreshnessWindowHours({
          hazard: context.hazard,
          title: context.title,
          summary: context.summary ?? "",
          officialStatus: null,
          severity: "waspada",
        });
  const horizonHours =
    typeof flat === "number" && Number.isFinite(flat) && flat > 0
      ? flat
      : windowHours * NEWS_MONITOR_HORIZON_FACTOR;

  if (ageHours > horizonHours) return { status: "kedaluwarsa", ageHours, windowHours, horizonHours };
  if (ageHours > windowHours) return { status: "lewat_jendela", ageHours, windowHours, horizonHours };
  return { status: "segar", ageHours, windowHours, horizonHours };
}

/**
 * Kesegaran satu butir berita mentah: membersihkan nama media, menebak jenis bahaya (sama dengan produksi),
 * lalu memakai `assessNewsFreshness`. Dipakai identik oleh gerbang (`evaluateNewsGate`) dan scraper produksi.
 */
export function assessNewsItemFreshness(
  item: { title: string; description: string; publisher: string; pubDate?: string | null },
  nowMs: number,
  maxAgeHours?: number
): NewsFreshness {
  const cleanTitle = stripPublisherFromNewsText(item.title, item.publisher) || item.title;
  const cleanDescription = stripPublisherFromNewsText(item.description, item.publisher);
  const hazard = classifyHazardFromText(`${cleanTitle} ${cleanDescription}`.trim());
  return assessNewsFreshness(item.pubDate, nowMs, {
    hazard,
    title: cleanTitle,
    summary: cleanDescription,
    maxAgeHours,
  });
}

/* -------------------------------------------------------------------------------------------------
 * Frasa kamus tinjauan manusia (N20-3)
 * ----------------------------------------------------------------------------------------------- */

/**
 * Frasa kamus berstatus DISAHKAN pertama yang termuat (batas kata utuh, huruf besar/kecil & tanda baca diabaikan)
 * pada JUDUL bersih, dikembalikan dalam bentuk ternormalisasi; `undefined` bila tidak ada/daftar kosong.
 * Dipakai IDENTIK oleh `evaluateNewsGate` dan `fetchNewsIncidents` agar audit & produksi tidak menyimpang.
 */
export function findApprovedRejectPhrase(
  cleanTitle: string,
  phrases?: readonly string[]
): string | undefined {
  if (!phrases || phrases.length === 0) return undefined;
  const matched = matchLexiconPhrases(normalizeLexiconText(cleanTitle), phrases)[0];
  return matched === undefined ? undefined : normalizeLexiconText(matched);
}

export function approvedRejectPhraseReason(phrase: string): string {
  return `Ditolak (DITOLAK_NON_KEJADIAN): judul memuat frasa kamus tinjauan manusia berstatus DISAHKAN "${phrase}".`;
}

/* -------------------------------------------------------------------------------------------------
 * Keputusan gerbang
 * ----------------------------------------------------------------------------------------------- */

export type NewsGateVerdict = "LOLOS" | "TOLAK";
export type NewsGateStage = "prefilter" | "usia" | "relevansi" | "lokasi" | "lolos";

export interface NewsGateInput {
  title: string;
  description: string;
  publisher: string;
  link?: string;
  /** Tanggal terbit mentah dari RSS; opsional (tanpa tanggal ⇒ tahap usia dilewati). */
  pubDate?: string | null;
}

export interface NewsGateOptions {
  /** Waktu acuan (ms epoch) yang DISUNTIKKAN pemanggil. */
  nowMs: number;
  /**
   * Penimpaan datar batas usia (jam; mis. 72 = D2 ketat). Default kosong = jendela segar per bahaya
   * (48/72/336 jam) dengan horizon penolakan 2× jendela, selaras dengan mesin siklus hidup N13.
   */
  maxAgeHours?: number;
  /**
   * N20-3: frasa kamus tinjauan manusia berstatus DISAHKAN (`loadApprovedRejectPhrases`). Bila JUDUL bersih
   * memuat salah satu frasa (batas kata utuh, huruf besar/kecil diabaikan) ⇒ TOLAK `DITOLAK_NON_KEJADIAN`.
   * Kosong/tidak diisi = tidak berpengaruh; kandidat berstatus USULAN TIDAK PERNAH masuk ke sini.
   */
  extraRejectPhrases?: readonly string[];
}

export interface NewsGateSignals {
  eventVerbs: string[];
  impactCues: string[];
  hazardCues: string[];
  hardRejects: string[];
  softPenalties: string[];
}

export interface NewsGateDecision {
  verdict: NewsGateVerdict;
  /** Tahap tempat keputusan jatuh (untuk analisis akar masalah). */
  stage: NewsGateStage;
  rejectCode: NewsRejectCode | null;
  reason: string;
  score: number;
  /** Tebakan jenis bahaya (informatif; sama dengan yang dipakai produksi untuk pin). */
  hazard: HazardType;
  freshness: NewsFreshness;
  signals: NewsGateSignals;
}

const NO_SIGNALS: NewsGateSignals = {
  eventVerbs: [],
  impactCues: [],
  hazardCues: [],
  hardRejects: [],
  softPenalties: [],
};

/**
 * Menjalankan satu butir berita melalui seluruh gerbang. Fungsi murni: hasil hanya bergantung pada
 * `input` dan `options` (termasuk `nowMs`).
 */
export function evaluateNewsGate(
  input: NewsGateInput,
  options: NewsGateOptions
): NewsGateDecision {
  const cleanTitle = stripPublisherFromNewsText(input.title, input.publisher) || input.title;
  const cleanDescription = stripPublisherFromNewsText(input.description, input.publisher);
  const hazard = classifyHazardFromText(`${cleanTitle} ${cleanDescription}`.trim());
  const freshness = assessNewsItemFreshness(input, options.nowMs, options.maxAgeHours);

  if (!hasHazardVocabulary(`${input.title} ${input.description}`)) {
    return {
      verdict: "TOLAK",
      stage: "prefilter",
      rejectCode: null,
      reason: "Tidak memuat kosakata bahaya pada prasaring (dibuang diam-diam oleh produksi).",
      score: 0,
      hazard,
      freshness,
      signals: NO_SIGNALS,
    };
  }

  if (freshness.status === "kedaluwarsa") {
    const days = freshness.ageHours === null ? 0 : Math.floor(freshness.ageHours / 24);
    return {
      verdict: "TOLAK",
      stage: "usia",
      rejectCode: "DITOLAK_USANG",
      reason: `Ditolak (DITOLAK_USANG): berita terbit sekitar ${days} hari lalu, melewati horizon pemantauan ${freshness.horizonHours} jam (jendela segar ${freshness.windowHours} jam) untuk jenis bahaya ini.`,
      score: 0,
      hazard,
      freshness,
      signals: NO_SIGNALS,
    };
  }

  const approvedPhrase = findApprovedRejectPhrase(cleanTitle, options.extraRejectPhrases);
  if (approvedPhrase) {
    return {
      verdict: "TOLAK",
      stage: "relevansi",
      rejectCode: "DITOLAK_NON_KEJADIAN",
      reason: approvedRejectPhraseReason(approvedPhrase),
      score: 0,
      hazard,
      freshness,
      signals: NO_SIGNALS,
    };
  }

  const relevance = evaluateNewsRelevance({
    title: input.title,
    description: input.description,
    sourceUrl: input.link,
    publisher: input.publisher,
    sourceType: "BERITA",
  });
  const signals: NewsGateSignals = {
    eventVerbs: relevance.matchedEventVerbs,
    impactCues: relevance.matchedImpactCues,
    hazardCues: relevance.matchedHazardCues,
    hardRejects: relevance.matchedHardRejects,
    softPenalties: relevance.matchedSoftPenalties,
  };

  // Butir dengan sinyal penutupan tetap diteruskan (produksi menyimpannya sebagai pemantauan lanjutan).
  if (!relevance.accepted && !relevance.hasResolutionSignal) {
    return {
      verdict: "TOLAK",
      stage: "relevansi",
      rejectCode: relevance.rejectCode,
      reason: relevance.reason,
      score: relevance.score,
      hazard,
      freshness,
      signals,
    };
  }

  const geo = geocodeNewsArticle(input.title, input.description, input.publisher);
  if (!geo) {
    return {
      verdict: "TOLAK",
      stage: "lokasi",
      rejectCode: "DITOLAK_LOKASI_TIDAK_DIKENAL",
      reason: "Lokasi Indonesia spesifik tidak dikenali pada teks bersih (fallback DIY dilarang).",
      score: relevance.score,
      hazard,
      freshness,
      signals,
    };
  }

  return {
    verdict: "LOLOS",
    stage: "lolos",
    rejectCode: null,
    reason: relevance.reason,
    score: relevance.score,
    hazard,
    freshness,
    signals,
  };
}
