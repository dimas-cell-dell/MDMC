/**
 * Audit presisi saringan berita bencana alam (kartu N20-1).
 *
 * Modul MURNI: tanpa I/O berkas, tanpa jaringan, tanpa jam sistem, tanpa acak, sehingga dua putaran
 * pada golden set yang sama selalu menghasilkan keluaran identik (AGENTS.md §4.6, master I-5).
 * Pemuatan berkas JSON dilakukan oleh pemanggil (skrip CLI atau tes) lalu divalidasi lewat
 * `parseGoldenSet`.
 *
 * Jalur keputusan sengaja identik dengan `fetchNewsIncidents` (newsScraper.ts):
 *   prasaring kosakata → `evaluateNewsRelevance` → `geocodeCleanNewsText` (tanpa fallback DIY).
 * Lapis AI opsional (Gemini) TIDAK diukur: ia butuh kunci/jaringan dan bukan bagian jalur deterministik.
 */

import {
  classifyHazardFromText,
  geocodeCleanNewsText,
} from "@/lib/live/indonesiaGeocoder";
import { evaluateNewsRelevance } from "@/lib/live/newsFilterEngine";
import { stripPublisherFromNewsText } from "@/lib/live/newsFilterLexicon";
import { isDisasterRelevant } from "@/lib/live/newsScraper";
import type { HazardType, NewsRejectCode } from "@/lib/types/incident";

/* -------------------------------------------------------------------------------------------------
 * Definisi cakupan (prompt N20 §2)
 * ----------------------------------------------------------------------------------------------- */

/** Delapan kategori tolak pada tabel cakupan L2 §2. */
export const REJECT_CATEGORIES = [
  "bukan_bencana_alam",
  "metafora",
  "seremonial",
  "anggaran_kebijakan",
  "retrospektif_usang",
  "opini_advertorial",
  "luar_cakupan",
  "hoaks",
] as const;
export type RejectCategory = (typeof REJECT_CATEGORIES)[number];

export const REJECT_CATEGORY_LABELS: Record<RejectCategory, string> = {
  bukan_bencana_alam: "Bukan bencana alam (kecelakaan, kriminal, kebakaran gedung, keracunan, dll.)",
  metafora: "Metafora & kiasan (banjir promo, gempa politik, dll.)",
  seremonial: "Seremonial / non-kejadian (simulasi, gladi, sosialisasi, imbauan, dll.)",
  anggaran_kebijakan: "Anggaran / kebijakan tanpa kejadian",
  retrospektif_usang: "Retrospektif / usang (N tahun lalu, kilas balik, lewat batas usia)",
  opini_advertorial: "Opini / advertorial / jualan",
  luar_cakupan: "Luar cakupan geografis (bencana luar negeri)",
  hoaks: "Hoaks teridentifikasi",
};

/** Kategori yang toleransinya NOL false positive (L2 N20-1). */
export const CRITICAL_REJECT_CATEGORIES: readonly RejectCategory[] = [
  "bukan_bencana_alam",
  "metafora",
  "seremonial",
];

/** Dua belas `HazardType` MDIS (dikonfirmasi cocok dengan `src/lib/types/incident.ts`). */
export const AUDIT_HAZARDS = [
  "banjir",
  "banjir_bandang",
  "lahar_dingin",
  "longsor",
  "gempa",
  "tsunami",
  "likuifaksi",
  "erupsi",
  "cuaca_ekstrem",
  "gelombang_ekstrem",
  "kekeringan",
  "karhutla",
] as const satisfies readonly HazardType[];

/** Ambang mutu yang dijaga tes otomatis (L2 N20-1/N20-2). */
export const AUDIT_THRESHOLDS = {
  precision: 0.95,
  recall: 0.85,
  /** Jumlah false positive yang diizinkan pada tiap kategori kritis. */
  criticalFalsePositives: 0,
} as const;

/* -------------------------------------------------------------------------------------------------
 * Golden set
 * ----------------------------------------------------------------------------------------------- */

export type GoldenRegion = "DIY" | "NASIONAL";

interface GoldenItemCommon {
  id: string;
  title: string;
  snippet: string;
  publisher: string;
  /** ISO 8601 (UTC). Dipakai `N20-2` untuk uji usia berita terhadap `referenceNow`. */
  pubDate: string;
}

export interface GoldenPositive extends GoldenItemCommon {
  expected: "LOLOS";
  hazard: HazardType;
  region: GoldenRegion;
}

export interface GoldenNegative extends GoldenItemCommon {
  expected: "TOLAK";
  rejectCategory: RejectCategory;
}

export type GoldenItem = GoldenPositive | GoldenNegative;

export interface GoldenSet {
  versi: number;
  catatan: string;
  /** "Sekarang" tetap untuk golden set (bukan jam sistem) agar uji usia deterministik. */
  referenceNow: string;
  items: GoldenItem[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isIsoDate(value: unknown): value is string {
  return isNonEmptyString(value) && Number.isFinite(Date.parse(value));
}

/**
 * Memvalidasi struktur golden set hasil `JSON.parse`. Melempar `Error` yang mendaftar SEMUA masalah
 * sekaligus (bukan hanya yang pertama) agar perbaikan fixture cepat.
 */
export function parseGoldenSet(raw: unknown): GoldenSet {
  const problems: string[] = [];
  if (!isRecord(raw)) {
    throw new Error("Golden set tidak valid: akar dokumen harus berupa objek.");
  }
  if (typeof raw.versi !== "number") problems.push("`versi` harus berupa angka");
  if (!isNonEmptyString(raw.catatan)) problems.push("`catatan` wajib diisi");
  if (!isIsoDate(raw.referenceNow)) problems.push("`referenceNow` harus ISO 8601 yang valid");
  if (!Array.isArray(raw.items)) {
    problems.push("`items` harus berupa larik");
    throw new Error(`Golden set tidak valid: ${problems.join("; ")}`);
  }

  const seenIds = new Set<string>();
  const items: GoldenItem[] = [];
  raw.items.forEach((entry: unknown, index: number) => {
    const where = `items[${index}]`;
    if (!isRecord(entry)) {
      problems.push(`${where} bukan objek`);
      return;
    }
    const id = isNonEmptyString(entry.id) ? entry.id : `#${index}`;
    const label = `${where} (${id})`;
    if (!isNonEmptyString(entry.id)) problems.push(`${label}: id kosong`);
    else if (seenIds.has(entry.id)) problems.push(`${label}: id ganda`);
    else seenIds.add(entry.id);
    for (const field of ["title", "snippet", "publisher"] as const) {
      if (!isNonEmptyString(entry[field])) problems.push(`${label}: \`${field}\` kosong`);
    }
    if (!isIsoDate(entry.pubDate)) problems.push(`${label}: \`pubDate\` bukan ISO 8601`);

    if (entry.expected === "LOLOS") {
      const hazard = entry.hazard;
      const region = entry.region;
      if (
        typeof hazard !== "string" ||
        !(AUDIT_HAZARDS as readonly string[]).includes(hazard)
      ) {
        problems.push(`${label}: \`hazard\` bukan salah satu dari 12 HazardType`);
      }
      if (region !== "DIY" && region !== "NASIONAL") {
        problems.push(`${label}: \`region\` harus DIY atau NASIONAL`);
      }
    } else if (entry.expected === "TOLAK") {
      const category = entry.rejectCategory;
      if (
        typeof category !== "string" ||
        !(REJECT_CATEGORIES as readonly string[]).includes(category)
      ) {
        problems.push(`${label}: \`rejectCategory\` tidak dikenal`);
      }
    } else {
      problems.push(`${label}: \`expected\` harus LOLOS atau TOLAK`);
    }
    items.push(entry as unknown as GoldenItem);
  });

  if (problems.length > 0) {
    throw new Error(
      `Golden set tidak valid (${problems.length} masalah):\n- ${problems.join("\n- ")}`
    );
  }
  return {
    versi: raw.versi as number,
    catatan: raw.catatan as string,
    referenceNow: raw.referenceNow as string,
    items,
  };
}

/* -------------------------------------------------------------------------------------------------
 * Keputusan saringan (jalur identik produksi)
 * ----------------------------------------------------------------------------------------------- */

export type NewsVerdict = "LOLOS" | "TOLAK";
export type DecisionStage = "prefilter" | "relevansi" | "lokasi" | "lolos";

export interface NewsDecisionInput {
  title: string;
  description: string;
  publisher: string;
  link?: string;
}

export interface NewsDecisionSignals {
  eventVerbs: string[];
  impactCues: string[];
  hazardCues: string[];
  hardRejects: string[];
  softPenalties: string[];
}

export interface NewsDecision {
  verdict: NewsVerdict;
  /** Tahap tempat keputusan jatuh (untuk analisis akar masalah). */
  stage: DecisionStage;
  rejectCode: NewsRejectCode | null;
  reason: string;
  score: number;
  /** Tebakan jenis bahaya (informatif; sama dengan yang dipakai produksi untuk pin). */
  hazard: HazardType;
  signals: NewsDecisionSignals;
}

const NO_SIGNALS: NewsDecisionSignals = {
  eventVerbs: [],
  impactCues: [],
  hazardCues: [],
  hardRejects: [],
  softPenalties: [],
};

/**
 * Menjalankan satu butir berita melalui jalur yang sama dengan `fetchNewsIncidents`:
 * prasaring → saringan semantik fail-closed → geokode Indonesia tanpa fallback.
 */
export function decideNewsItem(input: NewsDecisionInput): NewsDecision {
  const cleanTitle =
    stripPublisherFromNewsText(input.title, input.publisher) || input.title;
  const cleanDescription = stripPublisherFromNewsText(input.description, input.publisher);
  const hazard = classifyHazardFromText(`${cleanTitle} ${cleanDescription}`.trim());

  if (!isDisasterRelevant(`${input.title} ${input.description}`)) {
    return {
      verdict: "TOLAK",
      stage: "prefilter",
      rejectCode: null,
      reason: "Tidak memuat kosakata bahaya pada prasaring (dibuang diam-diam oleh produksi).",
      score: 0,
      hazard,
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
  const signals: NewsDecisionSignals = {
    eventVerbs: relevance.matchedEventVerbs,
    impactCues: relevance.matchedImpactCues,
    hazardCues: relevance.matchedHazardCues,
    hardRejects: relevance.matchedHardRejects,
    softPenalties: relevance.matchedSoftPenalties,
  };

  if (!relevance.accepted && !relevance.hasResolutionSignal) {
    return {
      verdict: "TOLAK",
      stage: "relevansi",
      rejectCode: relevance.rejectCode,
      reason: relevance.reason,
      score: relevance.score,
      hazard,
      signals,
    };
  }

  const geo = geocodeCleanNewsText(input.title, input.description, input.publisher);
  if (!geo) {
    return {
      verdict: "TOLAK",
      stage: "lokasi",
      rejectCode: "DITOLAK_LOKASI_TIDAK_DIKENAL",
      reason: "Lokasi Indonesia spesifik tidak dikenali pada teks bersih (fallback DIY dilarang).",
      score: relevance.score,
      hazard,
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
    signals,
  };
}

export function decideGoldenItem(item: GoldenItem): NewsDecision {
  return decideNewsItem({
    title: item.title,
    description: item.snippet,
    publisher: item.publisher,
  });
}

/* -------------------------------------------------------------------------------------------------
 * Metrik
 * ----------------------------------------------------------------------------------------------- */

export interface AuditEntry {
  id: string;
  title: string;
  expected: NewsVerdict;
  actual: NewsVerdict;
  stage: DecisionStage;
  rejectCode: NewsRejectCode | null;
  score: number;
  reason: string;
  signals: NewsDecisionSignals;
  /** Hanya untuk negatif. */
  rejectCategory?: RejectCategory;
  /** Hanya untuk positif. */
  hazardExpected?: HazardType;
  hazardGuess: HazardType;
}

export interface CategoryLeak {
  total: number;
  leaked: number;
  leakedIds: string[];
}

export interface HazardRecall {
  total: number;
  accepted: number;
}

export interface AuditMetrics {
  total: number;
  positives: number;
  negatives: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number;
  recall: number;
  f1: number;
  accuracy: number;
  perCategory: Record<RejectCategory, CategoryLeak>;
  perHazard: Record<HazardType, HazardRecall>;
  /** False positive pada kategori kritis (jumlah total). */
  criticalFalsePositives: number;
  /** Akurasi klasifikasi jenis bahaya pada positif yang LOLOS (informatif). */
  hazardClassification: { evaluated: number; correct: number; ratio: number };
  /** Di tahap mana positif yang TERTOLAK gugur. */
  falseNegativeStages: Record<DecisionStage, number>;
}

export interface AuditResult {
  metrics: AuditMetrics;
  entries: AuditEntry[];
  falsePositives: AuditEntry[];
  falseNegatives: AuditEntry[];
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

function emptyCategoryLeaks(): Record<RejectCategory, CategoryLeak> {
  return {
    bukan_bencana_alam: { total: 0, leaked: 0, leakedIds: [] },
    metafora: { total: 0, leaked: 0, leakedIds: [] },
    seremonial: { total: 0, leaked: 0, leakedIds: [] },
    anggaran_kebijakan: { total: 0, leaked: 0, leakedIds: [] },
    retrospektif_usang: { total: 0, leaked: 0, leakedIds: [] },
    opini_advertorial: { total: 0, leaked: 0, leakedIds: [] },
    luar_cakupan: { total: 0, leaked: 0, leakedIds: [] },
    hoaks: { total: 0, leaked: 0, leakedIds: [] },
  };
}

function emptyHazardRecall(): Record<HazardType, HazardRecall> {
  return {
    banjir: { total: 0, accepted: 0 },
    banjir_bandang: { total: 0, accepted: 0 },
    lahar_dingin: { total: 0, accepted: 0 },
    longsor: { total: 0, accepted: 0 },
    gempa: { total: 0, accepted: 0 },
    tsunami: { total: 0, accepted: 0 },
    likuifaksi: { total: 0, accepted: 0 },
    erupsi: { total: 0, accepted: 0 },
    cuaca_ekstrem: { total: 0, accepted: 0 },
    gelombang_ekstrem: { total: 0, accepted: 0 },
    kekeringan: { total: 0, accepted: 0 },
    karhutla: { total: 0, accepted: 0 },
  };
}

/** Menghitung metrik dari entri hasil keputusan (fungsi murni; diuji sendiri). */
export function computeAuditMetrics(entries: readonly AuditEntry[]): AuditResult {
  const perCategory = emptyCategoryLeaks();
  const perHazard = emptyHazardRecall();
  const falseNegativeStages: Record<DecisionStage, number> = {
    prefilter: 0,
    relevansi: 0,
    lokasi: 0,
    lolos: 0,
  };
  const falsePositives: AuditEntry[] = [];
  const falseNegatives: AuditEntry[] = [];
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  let hazardEvaluated = 0;
  let hazardCorrect = 0;

  for (const entry of entries) {
    if (entry.expected === "LOLOS") {
      if (entry.hazardExpected) {
        perHazard[entry.hazardExpected].total += 1;
      }
      if (entry.actual === "LOLOS") {
        tp += 1;
        if (entry.hazardExpected) {
          perHazard[entry.hazardExpected].accepted += 1;
          hazardEvaluated += 1;
          if (entry.hazardGuess === entry.hazardExpected) hazardCorrect += 1;
        }
      } else {
        fn += 1;
        falseNegatives.push(entry);
        falseNegativeStages[entry.stage] += 1;
      }
    } else {
      const bucket = entry.rejectCategory ? perCategory[entry.rejectCategory] : undefined;
      if (bucket) bucket.total += 1;
      if (entry.actual === "LOLOS") {
        fp += 1;
        falsePositives.push(entry);
        if (bucket) {
          bucket.leaked += 1;
          bucket.leakedIds.push(entry.id);
        }
      } else {
        tn += 1;
      }
    }
  }

  const precision = ratio(tp, tp + fp);
  const recall = ratio(tp, tp + fn);
  const f1 = ratio(2 * precision * recall, precision + recall);
  const criticalFalsePositives = CRITICAL_REJECT_CATEGORIES.reduce(
    (sum, category) => sum + perCategory[category].leaked,
    0
  );

  return {
    metrics: {
      total: entries.length,
      positives: tp + fn,
      negatives: fp + tn,
      tp,
      fp,
      fn,
      tn,
      precision,
      recall,
      f1,
      accuracy: ratio(tp + tn, entries.length),
      perCategory,
      perHazard,
      criticalFalsePositives,
      hazardClassification: {
        evaluated: hazardEvaluated,
        correct: hazardCorrect,
        ratio: ratio(hazardCorrect, hazardEvaluated),
      },
      falseNegativeStages,
    },
    entries: [...entries],
    falsePositives,
    falseNegatives,
  };
}

/** Menjalankan keputusan pada seluruh golden set lalu menghitung metrik. */
export function runGoldenAudit(
  set: GoldenSet,
  decide: (item: GoldenItem) => NewsDecision = decideGoldenItem
): AuditResult {
  const entries: AuditEntry[] = set.items.map((item) => {
    const decision = decide(item);
    const entry: AuditEntry = {
      id: item.id,
      title: item.title,
      expected: item.expected,
      actual: decision.verdict,
      stage: decision.stage,
      rejectCode: decision.rejectCode,
      score: decision.score,
      reason: decision.reason,
      signals: decision.signals,
      hazardGuess: decision.hazard,
    };
    if (item.expected === "LOLOS") {
      entry.hazardExpected = item.hazard;
    } else {
      entry.rejectCategory = item.rejectCategory;
    }
    return entry;
  });
  return computeAuditMetrics(entries);
}

export interface ThresholdCheck {
  name: string;
  actual: number;
  required: string;
  pass: boolean;
}

/** Memeriksa ambang mutu L2 pada hasil audit. */
export function checkAuditThresholds(metrics: AuditMetrics): ThresholdCheck[] {
  const checks: ThresholdCheck[] = [
    {
      name: "presisi",
      actual: metrics.precision,
      required: `>= ${AUDIT_THRESHOLDS.precision}`,
      pass: metrics.precision >= AUDIT_THRESHOLDS.precision,
    },
    {
      name: "recall",
      actual: metrics.recall,
      required: `>= ${AUDIT_THRESHOLDS.recall}`,
      pass: metrics.recall >= AUDIT_THRESHOLDS.recall,
    },
  ];
  for (const category of CRITICAL_REJECT_CATEGORIES) {
    const leaked = metrics.perCategory[category].leaked;
    checks.push({
      name: `false positive ${category}`,
      actual: leaked,
      required: `<= ${AUDIT_THRESHOLDS.criticalFalsePositives}`,
      pass: leaked <= AUDIT_THRESHOLDS.criticalFalsePositives,
    });
  }
  return checks;
}

/* -------------------------------------------------------------------------------------------------
 * Laporan teks
 * ----------------------------------------------------------------------------------------------- */

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function pad(text: string, width: number): string {
  return text.length >= width ? text : text + " ".repeat(width - text.length);
}

function shortSignals(entry: AuditEntry): string {
  const parts: string[] = [];
  if (entry.signals.eventVerbs.length > 0) parts.push(`kerja=[${entry.signals.eventVerbs.join(",")}]`);
  if (entry.signals.impactCues.length > 0) parts.push(`dampak=[${entry.signals.impactCues.join(",")}]`);
  if (entry.signals.hazardCues.length > 0) parts.push(`bahaya=[${entry.signals.hazardCues.join(",")}]`);
  if (entry.signals.hardRejects.length > 0) parts.push(`tolak=[${entry.signals.hardRejects.join(",")}]`);
  return parts.length > 0 ? parts.join(" ") : "(tanpa sinyal)";
}

export interface FormatOptions {
  /** Batas daftar FP/FN yang dicetak; default semua. */
  maxList?: number;
}

/** Laporan teks untuk terminal (`npm run audit:news`). */
export function formatAuditReport(
  set: GoldenSet,
  result: AuditResult,
  options: FormatOptions = {}
): string {
  const { metrics } = result;
  const maxList = options.maxList ?? Number.POSITIVE_INFINITY;
  const lines: string[] = [];
  lines.push(
    `AUDIT FILTER BERITA BENCANA ALAM — golden set v${set.versi}: ${metrics.total} butir (${metrics.positives} positif / ${metrics.negatives} negatif)`
  );
  lines.push("Jalur: prasaring kosakata → evaluateNewsRelevance → geocodeCleanNewsText (deterministik; tanpa AI/jaringan)");
  lines.push("");
  lines.push(`Matriks   : TP=${metrics.tp}  FP=${metrics.fp}  FN=${metrics.fn}  TN=${metrics.tn}`);
  for (const check of checkAuditThresholds(metrics)) {
    const shown =
      check.name === "presisi" || check.name === "recall"
        ? pct(check.actual)
        : String(check.actual);
    lines.push(
      `${pad(check.name, 36)}: ${pad(shown, 7)} (ambang ${check.required})  ${check.pass ? "LULUS" : "GAGAL"}`
    );
  }
  lines.push(`F1 ${pct(metrics.f1)} · akurasi ${pct(metrics.accuracy)}`);
  lines.push("");
  lines.push("Kebocoran per kategori tolak (negatif yang salah LOLOS):");
  for (const category of REJECT_CATEGORIES) {
    const bucket = metrics.perCategory[category];
    lines.push(
      `  ${pad(category, 20)} ${pad(`${bucket.leaked}/${bucket.total}`, 7)} ${pad(pct(ratio(bucket.leaked, bucket.total)), 7)}${CRITICAL_REJECT_CATEGORIES.includes(category) ? "  [kritis]" : ""}`
    );
  }
  lines.push("");
  lines.push("Recall per jenis bahaya (positif yang benar LOLOS):");
  for (const hazard of AUDIT_HAZARDS) {
    const bucket = metrics.perHazard[hazard];
    lines.push(
      `  ${pad(hazard, 20)} ${pad(`${bucket.accepted}/${bucket.total}`, 7)} ${pad(pct(ratio(bucket.accepted, bucket.total)), 7)}`
    );
  }
  lines.push("");
  lines.push(
    `Klasifikasi jenis bahaya (informatif): ${metrics.hazardClassification.correct}/${metrics.hazardClassification.evaluated} (${pct(metrics.hazardClassification.ratio)})`
  );
  lines.push(
    `Positif yang gugur per tahap: prasaring=${metrics.falseNegativeStages.prefilter} · relevansi=${metrics.falseNegativeStages.relevansi} · lokasi=${metrics.falseNegativeStages.lokasi}`
  );
  lines.push("");
  lines.push(`FALSE POSITIVE (${result.falsePositives.length}) — seharusnya TOLAK tetapi LOLOS:`);
  for (const entry of result.falsePositives.slice(0, maxList)) {
    lines.push(
      `  ${entry.id} [${entry.rejectCategory ?? "?"}] skor=${entry.score} ${shortSignals(entry)}`
    );
    lines.push(`      ${entry.title}`);
  }
  lines.push("");
  lines.push(`FALSE NEGATIVE (${result.falseNegatives.length}) — seharusnya LOLOS tetapi TOLAK:`);
  for (const entry of result.falseNegatives.slice(0, maxList)) {
    lines.push(
      `  ${entry.id} [${entry.hazardExpected ?? "?"}] tahap=${entry.stage} kode=${entry.rejectCode ?? "-"} skor=${entry.score} ${shortSignals(entry)}`
    );
    lines.push(`      ${entry.title}`);
  }
  return lines.join("\n");
}
