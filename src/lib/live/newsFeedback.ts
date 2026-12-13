/**
 * Umpan balik manusia pada berita Live (N20-3) — LOGIKA MURNI.
 *
 * Tanpa DB, jaringan, jam sistem, maupun acak (AGENTS.md §4.6): hasil hanya bergantung pada masukan, sehingga
 * dua pemanggilan dengan masukan sama selalu identik. Isi:
 *  - ekstraksi KANDIDAT kamus (n-gram judul yang berulang pada ≥ 2 insiden berbeda yang ditolak manusia);
 *  - validasi frasa (juga dijalankan ulang saat pengesahan);
 *  - ringkasan/pengelompokan antrean tinjauan;
 *  - kandidat golden set dari umpan balik (`npm run audit:news -- --export-feedback`).
 *
 * PRINSIP KUNCI: tidak ada pembelajaran otomatis. Kandidat hanyalah USULAN; ia baru memengaruhi gerbang berita
 * setelah DISAHKAN lewat klik manusia berwenang (`admin_pusat`/`pimpinan_pwm`, izin `rule:ratify`) dan masuk ke
 * `NewsGateOptions.extraRejectPhrases`. Konstanta, label, dan predikat peran yang aman-klien ada di
 * `newsFeedbackReasons.ts` (diekspor ulang di sini).
 */

import { geocodeIndonesiaText } from "@/lib/live/indonesiaGeocoder";
import { extractDedupeTokens, isFillerToken } from "@/lib/live/newsDedupe";
import { AUDIT_HAZARDS, type RejectCategory } from "@/lib/live/newsAudit";
import { normalizeLexiconText, stripPublisherFromNewsText } from "@/lib/live/newsFilterLexicon";
import {
  NEWS_FEEDBACK_REASONS,
  NEWS_FEEDBACK_REASON_LABELS,
  isRejectingReason,
  type DictionaryCandidateKind,
  type NewsFeedbackEntry,
  type NewsFeedbackReason,
} from "@/lib/live/newsFeedbackReasons";
import type { HazardType } from "@/lib/types/incident";

export * from "@/lib/live/newsFeedbackReasons";

/* -------------------------------------------------------------------------------------------------
 * Validasi frasa kamus
 * ----------------------------------------------------------------------------------------------- */

/** Batas ekstraksi kandidat (tetap, bukan hasil pelatihan). */
export const DICTIONARY_CANDIDATE_DEFAULTS = {
  /** Jumlah insiden BERBEDA minimum yang harus ditolak dengan jenis sama dan memuat frasa itu. */
  minSupport: 2,
  minWords: 2,
  maxWords: 3,
  /** Judul contoh yang ditampilkan per kandidat. */
  maxExamples: 3,
} as const;

export interface DictionaryCandidateOptions {
  minSupport?: number;
  minWords?: number;
  maxWords?: number;
  maxExamples?: number;
}

export type PhraseValidation = { ok: true; phrase: string } | { ok: false; reason: string };

/**
 * Memeriksa apakah sebuah frasa layak menjadi aturan penolakan judul. Pemeriksaan konservatif: lebih baik
 * melewatkan kandidat daripada menolak berita bencana sungguhan secara massal.
 *  - 2–3 kata, tanpa angka;
 *  - tidak diawali/diakhiri kata pengisi (kata sambung, "kota", "terbaru", dst.);
 *  - memuat ≥ 1 kata PEMBEDA (bukan kosakata bencana/dampak umum);
 *  - tidak memuat nama tempat (agar tidak menolak seluruh kejadian di satu wilayah).
 */
export function validateDictionaryPhrase(
  raw: string,
  limits: Pick<DictionaryCandidateOptions, "minWords" | "maxWords"> = {}
): PhraseValidation {
  const minWords = limits.minWords ?? DICTIONARY_CANDIDATE_DEFAULTS.minWords;
  const maxWords = limits.maxWords ?? DICTIONARY_CANDIDATE_DEFAULTS.maxWords;
  const phrase = normalizeLexiconText(typeof raw === "string" ? raw : "");
  if (!phrase) return { ok: false, reason: "Frasa kosong." };
  const words = phrase.split(" ");
  if (words.some((word) => /\d/.test(word))) {
    return { ok: false, reason: "Frasa tidak boleh memuat angka." };
  }
  if (words.length < minWords) {
    return { ok: false, reason: `Frasa minimal ${minWords} kata agar tidak terlalu luas.` };
  }
  if (words.length > maxWords) {
    return { ok: false, reason: `Frasa maksimal ${maxWords} kata.` };
  }
  if (isFillerToken(words[0]) || isFillerToken(words[words.length - 1])) {
    return { ok: false, reason: "Frasa tidak boleh diawali atau diakhiri kata sambung/pengisi umum." };
  }
  if (extractDedupeTokens(phrase).length === 0) {
    return {
      ok: false,
      reason:
        "Frasa hanya berisi kosakata bencana/pemberitaan umum — terlalu luas dan dapat menolak berita bencana sungguhan.",
    };
  }
  if (geocodeIndonesiaText(phrase, "NASIONAL").matched) {
    return {
      ok: false,
      reason: "Frasa memuat nama tempat — dapat menolak seluruh kejadian di wilayah itu.",
    };
  }
  return { ok: true, phrase };
}

/* -------------------------------------------------------------------------------------------------
 * Ekstraksi kandidat kamus (n-gram)
 * ----------------------------------------------------------------------------------------------- */

/** Hanya empat alasan yang bisa menghasilkan kandidat; `USANG` (soal waktu) dan `SUDAH_BENAR` tidak. */
const KIND_BY_REASON: Readonly<Partial<Record<NewsFeedbackReason, DictionaryCandidateKind>>> = {
  BUKAN_BENCANA_ALAM: "non_alam",
  METAFORA: "metafora",
  SEREMONIAL: "seremonial",
  LUAR_CAKUPAN: "luar_cakupan",
};

export interface DictionaryCandidateDraft {
  /** `nkc_<kind>_<frasa_bergaris_bawah>` — stabil antar-pemanggilan sehingga keputusan manusia tidak hilang. */
  id: string;
  /** Frasa ternormalisasi (huruf kecil, spasi tunggal). */
  phrase: string;
  kind: DictionaryCandidateKind;
  supportCount: number;
  /** Id insiden pendukung (terurut). */
  incidentIds: string[];
  /** Hingga `maxExamples` judul pendukung (terurut menurut id insiden). */
  exampleTitles: string[];
}

export function candidateIdFor(kind: DictionaryCandidateKind, phrase: string): string {
  const slug = normalizeLexiconText(phrase).replace(/ /g, "_");
  return `nkc_${kind}_${slug}`;
}

function compareEntries(a: NewsFeedbackEntry, b: NewsFeedbackEntry): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** N-gram 2–3 kata dari satu judul; jendela diputus oleh token yang memuat angka. */
function ngramsOfTitle(
  title: string,
  publisher: string,
  minWords: number,
  maxWords: number
): Set<string> {
  const cleaned = stripPublisherFromNewsText(title, publisher) || title;
  const tokens = normalizeLexiconText(cleaned).split(" ").filter(Boolean);
  const grams = new Set<string>();
  let segment: string[] = [];
  const flush = (): void => {
    for (let size = minWords; size <= maxWords; size += 1) {
      for (let start = 0; start + size <= segment.length; start += 1) {
        grams.add(segment.slice(start, start + size).join(" "));
      }
    }
    segment = [];
  };
  for (const token of tokens) {
    if (/\d/.test(token)) flush();
    else segment.push(token);
  }
  flush();
  return grams;
}

/**
 * Menurunkan kandidat kamus dari umpan balik yang MENOLAK. Aturan:
 *  1. Dukungan dihitung per JENIS (alasan yang dipetakan) dan per INSIDEN berbeda — beberapa peran yang
 *     melaporkan insiden yang sama tidak menambah dukungan.
 *  2. Hanya frasa yang lolos `validateDictionaryPhrase` dan didukung ≥ `minSupport` insiden.
 *  3. Frasa "tertutup": frasa yang termuat dalam frasa lebih panjang dengan dukungan IDENTIK dibuang (yang
 *     panjang lebih spesifik ⇒ lebih aman); frasa pendek muncul sendiri begitu ada bukti yang lebih luas.
 *  4. Urutan deterministik: dukungan menurun, jumlah kata menaik, frasa menaik.
 */
export function extractDictionaryCandidates(
  entries: readonly NewsFeedbackEntry[],
  options: DictionaryCandidateOptions = {}
): DictionaryCandidateDraft[] {
  const minSupport = options.minSupport ?? DICTIONARY_CANDIDATE_DEFAULTS.minSupport;
  const minWords = options.minWords ?? DICTIONARY_CANDIDATE_DEFAULTS.minWords;
  const maxWords = options.maxWords ?? DICTIONARY_CANDIDATE_DEFAULTS.maxWords;
  const maxExamples = options.maxExamples ?? DICTIONARY_CANDIDATE_DEFAULTS.maxExamples;

  // incidentId → {judul, penerbit}, per jenis. Entri terurut agar hasil tidak bergantung urutan masukan.
  const incidentsByKind = new Map<DictionaryCandidateKind, Map<string, { title: string; publisher: string }>>();
  for (const entry of [...entries].sort(compareEntries)) {
    const kind = KIND_BY_REASON[entry.reason];
    if (!kind) continue;
    if (!entry.incidentTitle || !entry.incidentTitle.trim()) continue;
    const bucket = incidentsByKind.get(kind) ?? new Map<string, { title: string; publisher: string }>();
    if (!bucket.has(entry.incidentId)) {
      bucket.set(entry.incidentId, { title: entry.incidentTitle, publisher: entry.sourceName ?? "" });
    }
    incidentsByKind.set(kind, bucket);
  }

  const drafts: DictionaryCandidateDraft[] = [];
  for (const [kind, incidents] of incidentsByKind) {
    const support = new Map<string, Set<string>>();
    for (const [incidentId, { title, publisher }] of incidents) {
      for (const gram of ngramsOfTitle(title, publisher, minWords, maxWords)) {
        const holders = support.get(gram) ?? new Set<string>();
        holders.add(incidentId);
        support.set(gram, holders);
      }
    }

    // Pemeriksaan mahal (geokode) hanya untuk n-gram yang cukup sering.
    const eligible = new Map<string, Set<string>>();
    for (const [gram, holders] of support) {
      if (holders.size < minSupport) continue;
      if (!validateDictionaryPhrase(gram, { minWords, maxWords }).ok) continue;
      eligible.set(gram, holders);
    }

    const grams = Array.from(eligible.keys());
    for (const gram of grams) {
      const holders = eligible.get(gram)!;
      const padded = ` ${gram} `;
      const absorbed = grams.some(
        (other) =>
          other !== gram &&
          other.length > gram.length &&
          ` ${other} `.includes(padded) &&
          eligible.get(other)!.size === holders.size
      );
      if (absorbed) continue;
      const incidentIds = Array.from(holders).sort();
      drafts.push({
        id: candidateIdFor(kind, gram),
        phrase: gram,
        kind,
        supportCount: holders.size,
        incidentIds,
        exampleTitles: incidentIds.slice(0, maxExamples).map((id) => incidents.get(id)!.title),
      });
    }
  }

  return drafts.sort(
    (a, b) =>
      b.supportCount - a.supportCount ||
      a.phrase.split(" ").length - b.phrase.split(" ").length ||
      (a.phrase < b.phrase ? -1 : a.phrase > b.phrase ? 1 : 0) ||
      (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0)
  );
}

/* -------------------------------------------------------------------------------------------------
 * Ringkasan & pengelompokan antrean tinjauan
 * ----------------------------------------------------------------------------------------------- */

export interface NewsFeedbackSummary {
  total: number;
  /** Umpan balik yang menolak insiden (lima alasan pertama). */
  rejecting: number;
  /** Umpan balik `SUDAH_BENAR`. */
  confirmed: number;
  distinctIncidents: number;
  byReason: Record<NewsFeedbackReason, number>;
}

export function summarizeNewsFeedback(entries: readonly NewsFeedbackEntry[]): NewsFeedbackSummary {
  const byReason = Object.fromEntries(NEWS_FEEDBACK_REASONS.map((reason) => [reason, 0])) as Record<
    NewsFeedbackReason,
    number
  >;
  const incidents = new Set<string>();
  for (const entry of entries) {
    byReason[entry.reason] += 1;
    incidents.add(entry.incidentId);
  }
  const confirmed = byReason.SUDAH_BENAR;
  return {
    total: entries.length,
    rejecting: entries.length - confirmed,
    confirmed,
    distinctIncidents: incidents.size,
    byReason,
  };
}

export interface NewsFeedbackGroup {
  reason: NewsFeedbackReason;
  label: string;
  count: number;
  /** Butir terbaru lebih dahulu, dibatasi `perGroup`. */
  items: NewsFeedbackEntry[];
}

export function groupNewsFeedback(
  entries: readonly NewsFeedbackEntry[],
  options: { perGroup?: number } = {}
): NewsFeedbackGroup[] {
  const perGroup = options.perGroup ?? 10;
  const newestFirst = [...entries].sort((a, b) => compareEntries(b, a));
  return NEWS_FEEDBACK_REASONS.map((reason) => {
    const inGroup = newestFirst.filter((entry) => entry.reason === reason);
    return {
      reason,
      label: NEWS_FEEDBACK_REASON_LABELS[reason],
      count: inGroup.length,
      items: inGroup.slice(0, perGroup),
    };
  });
}

/* -------------------------------------------------------------------------------------------------
 * Kandidat golden set
 * ----------------------------------------------------------------------------------------------- */

const REJECT_CATEGORY_BY_REASON: Readonly<Record<Exclude<NewsFeedbackReason, "SUDAH_BENAR">, RejectCategory>> = {
  BUKAN_BENCANA_ALAM: "bukan_bencana_alam",
  METAFORA: "metafora",
  SEREMONIAL: "seremonial",
  USANG: "retrospektif_usang",
  LUAR_CAKUPAN: "luar_cakupan",
};

export interface GoldenCandidate {
  /** `FB-<id insiden>` — awalan FB menandai asal umpan balik (bukan butir P/N golden set bawaan). */
  id: string;
  incidentId: string;
  title: string;
  /** Cuplikan tidak disimpan oleh umpan balik; penulis ulang wajib mengisinya. */
  snippet: string;
  publisher: string;
  pubDate: string;
  expected: "LOLOS" | "TOLAK";
  /** Hanya untuk `LOLOS` dan hanya bila potret jenis bahaya valid. */
  hazard?: HazardType;
  region: "NASIONAL";
  /** Hanya untuk `TOLAK`. */
  rejectCategory?: RejectCategory;
  source: "news_feedback";
  reportedByRole: string;
  reportedAt: string;
  reviewNote: string;
}

export const GOLDEN_CANDIDATE_REVIEW_NOTE =
  "Tulis ulang judul dan cuplikan dengan kata sendiri (jangan salin artikel), tetapkan region serta jenis bahaya yang benar, lalu tambahkan ke data/fixtures/news-golden.json (master I-19).";

/**
 * Mengubah umpan balik menjadi KANDIDAT butir golden set (bukan butir resmi — perlu ditulis ulang manusia).
 * Satu butir per insiden: umpan balik TERBARU yang menang. `SUDAH_BENAR` → `LOLOS`; alasan lain → `TOLAK`.
 */
export function buildGoldenCandidates(entries: readonly NewsFeedbackEntry[]): GoldenCandidate[] {
  const latestByIncident = new Map<string, NewsFeedbackEntry>();
  for (const entry of [...entries].sort(compareEntries)) {
    latestByIncident.set(entry.incidentId, entry);
  }
  const candidates: GoldenCandidate[] = [];
  for (const entry of latestByIncident.values()) {
    const base = {
      id: `FB-${entry.incidentId.replace(/[^A-Za-z0-9_-]+/g, "-")}`,
      incidentId: entry.incidentId,
      title: entry.incidentTitle,
      snippet: "",
      publisher: entry.sourceName,
      pubDate: entry.occurredAt,
      region: "NASIONAL" as const,
      source: "news_feedback" as const,
      reportedByRole: entry.reportedByRole,
      reportedAt: entry.createdAt,
      reviewNote: GOLDEN_CANDIDATE_REVIEW_NOTE,
    };
    if (isRejectingReason(entry.reason)) {
      candidates.push({ ...base, expected: "TOLAK", rejectCategory: REJECT_CATEGORY_BY_REASON[entry.reason] });
    } else {
      const hazard = (AUDIT_HAZARDS as readonly string[]).includes(entry.hazardType)
        ? (entry.hazardType as HazardType)
        : undefined;
      candidates.push(hazard ? { ...base, expected: "LOLOS", hazard } : { ...base, expected: "LOLOS" });
    }
  }
  return candidates.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/* -------------------------------------------------------------------------------------------------
 * Ekspor kandidat golden set (`npm.cmd run audit:news -- --export-feedback`)
 * ----------------------------------------------------------------------------------------------- */

export interface FeedbackExport {
  generatedAt: string;
  /** Pengingat wajib: ekspor ini BUKAN golden set, dan tidak boleh di-commit apa adanya. */
  catatan: string;
  jumlahUmpanBalik: number;
  jumlahKandidat: number;
  kandidatLolos: number;
  kandidatTolak: number;
  kandidat: GoldenCandidate[];
}

export const FEEDBACK_EXPORT_NOTE =
  "Kandidat dari umpan balik manusia, BUKAN butir golden set. Judul adalah potret saat umpan balik dikirim dan cuplikan kosong: tulis ulang dengan kata sendiri, tetapkan region serta jenis bahaya yang benar, lalu tambahkan ke data/fixtures/news-golden.json. Jangan commit berkas ekspor ini (master I-19).";

/**
 * Menyusun paket ekspor kandidat golden set dari umpan balik. Murni: waktu dibangkitkan dipasok pemanggil
 * sehingga hasilnya dapat diuji dan stabil untuk masukan yang sama.
 */
export function buildFeedbackExport(entries: readonly NewsFeedbackEntry[], generatedAt: string): FeedbackExport {
  const kandidat = buildGoldenCandidates(entries);
  return {
    generatedAt,
    catatan: FEEDBACK_EXPORT_NOTE,
    jumlahUmpanBalik: entries.length,
    jumlahKandidat: kandidat.length,
    kandidatLolos: kandidat.filter((item) => item.expected === "LOLOS").length,
    kandidatTolak: kandidat.filter((item) => item.expected === "TOLAK").length,
    kandidat,
  };
}
