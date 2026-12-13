import { createHash } from "node:crypto";
import {
  CONDITIONAL_HARD_REJECT_DESTANA,
  ESCALATION_REVERSAL_CUES,
  EVENT_VERBS,
  FOREIGN_COUNTRY_TERMS,
  HARD_REJECT_BUDGET_NO_EVENT,
  HARD_REJECT_CORE_PHRASES,
  HARD_REJECT_MITIGATION_ADVISORY,
  HARD_REJECT_PREVENTION_INFRA,
  HAZARD_SPECIFIC_CUES,
  IMPACT_CUES,
  IMPACT_CUES_CASUALTY,
  IMPACT_CUES_DAMAGE,
  IMPACT_CUES_EMERGENCY_OPS,
  matchImpactFigures,
  PREVENTION_REGEX_RULES,
  RESOLUTION_CUES,
  SOFT_PENALTY_PHRASES,
  STRONG_IMPACT_CUES,
  TITLE_PREVENTION_PREFIX_REGEX,
  WEAK_IMPACT_CUES,
  isBlockedDomain,
  matchEventVerbsWithMorphology,
  matchLexiconPhrases,
  normalizeLexiconText,
  stripPublisherFromNewsText,
} from "@/lib/live/newsFilterLexicon";
import {
  detectHazardOccurrence,
  detectNewsRejectLayers,
  extractMainClause,
  hasActualHazardNoun,
  neutralizeSusceptibilityPhrases,
  stripBeneficiaryHazards,
  stripRepairObjects,
} from "@/lib/live/newsRejectRules";
import { geocodeIndonesiaText } from "@/lib/live/indonesiaGeocoder";
import { geocodeNewsArticle } from "@/lib/live/newsGeocoder";
import type {
  IncidentSourceType,
  LifecycleStatus,
  NewsFilterAudit,
  NewsRejectCode,
} from "@/lib/types/incident";

export interface NewsFilterInput {
  title: string;
  description?: string;
  summary?: string;
  sourceUrl?: string;
  publisher?: string;
  sourceName?: string;
  rubric?: string;
  sourceType?: IncidentSourceType;
}

export interface NewsRelevanceResult extends NewsFilterAudit {
  rejectCode: NewsRejectCode | null;
  cleanedTitle: string;
  lifecycleSuggestion: Exclude<LifecycleStatus, "PEMANTAUAN_LANJUTAN">;
  hasEscalationSignal: boolean;
  isAmbiguousZone: boolean;
  matchedEmergencyOpsCues: string[];
}

/**
 * Kata kerja kejadian yang juga lazim pada kalimat prakiraan/ancaman ("Hujan Berpotensi Meluas", "Banjir
 * Mengancam ...") — tidak dihitung sebagai bukti kejadian KONKRET oleh lapisan tolak "prakiraan" (N20-2).
 * "guyur/mengguyur/diguyur" (N20-6): prakiraan cuaca BMKG lazim berbunyi "Hujan Guyur Kota X Hari Ini, Waspada Petir";
 * dampak konkret ("banjir rendam", "pohon tumbang") tetap dihitung lewat kata kerja lain.
 */
const FORECAST_SOFT_VERBS: readonly string[] = [
  "meluas",
  "meluber",
  "luber",
  "mengancam",
  "mengintai",
  "terancam",
  "guyur",
  "mengguyur",
  "diguyur",
];

/** Istilah vulkanologi "kolom abu/debu/asap/erupsi ..." (bukan rubrik opini "kolom"). */
const VOLCANIC_COLUMN_REGEX =
  /\bkolom (?:abu|debu|asap|api|awan|erupsi|lava|pijar|air|letusan|vulkanik|gas)\b/g;

export type AiNewsCategory =
  | "KEJADIAN_AKTIF"
  | "PERINGATAN_DINI"
  | "NON_KEJADIAN";

export interface AiNewsClassificationResult {
  category: AiNewsCategory;
  usedAi: boolean;
  mode: "gemini" | "offline_deterministic_fallback";
  reason: string;
}

export interface AiNewsStructuredResult {
  isActiveIndonesiaDisaster: boolean;
  reason: string;
  province?: string;
  regency?: string;
  usedAi: boolean;
  cached: boolean;
  mode: "gemini" | "offline_deterministic_fallback";
}

export interface ClassifyAmbiguousAiOptions {
  apiKey?: string;
  model?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

const SCORE_ACCEPT_THRESHOLD = 2;
const AMBIGUOUS_MIN_SCORE = 1;
const AMBIGUOUS_MAX_SCORE = 3;
const DEFAULT_GEMINI_MODEL = "gemini-2.0-flash";
const DEFAULT_AI_TIMEOUT_MS = 4000;
const AI_CACHE_MAX_ENTRIES = 500;

const aiVerificationCache = new Map<string, AiNewsStructuredResult>();

export function clearAiNewsClassificationCache(): void {
  aiVerificationCache.clear();
}

function buildAiCacheKey(item: NewsFilterInput): string {
  const canonical = item.sourceUrl?.trim().toLowerCase()
    ? `url:${item.sourceUrl.trim().toLowerCase()}`
    : `title:${normalizeLexiconText(stripPublisherFromNewsText(item.title, item.publisher ?? item.sourceName))}`;
  return createHash("sha256").update(canonical).digest("hex");
}

function setAiCacheEntry(key: string, value: AiNewsStructuredResult): void {
  if (aiVerificationCache.size >= AI_CACHE_MAX_ENTRIES) {
    const oldestKey = aiVerificationCache.keys().next().value;
    if (oldestKey) {
      aiVerificationCache.delete(oldestKey);
    }
  }
  aiVerificationCache.set(key, value);
}

/**
 * Helper murni untuk mendeteksi sinyal penutupan (*Resolution Cues*) dan eskalasi ulang
 * pada teks berita maupun laporan lanjutan sumber *trusted*.
 */
export function detectResolutionSignal(text: string): {
  matchedResolutionCues: string[];
  matchedEscalationCues: string[];
  hasResolutionSignal: boolean;
  hasEscalationSignal: boolean;
} {
  const normalized = normalizeLexiconText(text);
  const matchedResolutionCues = matchLexiconPhrases(normalized, RESOLUTION_CUES);
  const matchedEscalationCues = matchLexiconPhrases(
    normalized,
    ESCALATION_REVERSAL_CUES
  );
  const hasEscalationSignal = matchedEscalationCues.length > 0;
  const hasResolutionSignal =
    matchedResolutionCues.length > 0 && !hasEscalationSignal;

  return {
    matchedResolutionCues,
    matchedEscalationCues,
    hasResolutionSignal,
    hasEscalationSignal,
  };
}

/**
 * Mesin Evaluasi Relevansi Berita Fail-Closed (Anti-Mitigasi, Anti-Luar-Negeri, Anti-Self-Matching):
 * 1. Sensor resmi (BMKG/USGS) melewati filter teks media.
 * 2. Nama penerbit & dateline dipotong sebelum cek luar negeri dan geocoding.
 * 3. Berita luar negeri tanpa wilayah Indonesia -> `DITOLAK_LUAR_NEGERI` (`geoMatched: null`).
 * 4. Domain terblokir, metafora, seremonial, arsip, konflik sosial -> `DITOLAK_NON_KEJADIAN`.
 * 5. Pencegahan, mitigasi, penghijauan/tanam pohon, imbauan/rawan, atau prefix judul
 *    (`Cegah ...`, `Antisipasi ...`, `Atasi ...`, `Waspada ...`, dll.) -> `DITOLAK_MITIGASI_PENCEGAHAN`
 *    (pengecualian mitigasi/imbauan di isi hanya bila judul bersih memuat bukti kejadian fisik aktual).
 * 6. Fail-closed: kata benda bencana TIDAK dihitung sebagai Event Verb; berita WAJIB memuat
 *    minimal 1 Event Verb aktual atau 1 Impact Cue aktual (atau Hazard Cue + Operasi Darurat),
 *    bila tidak -> `DITOLAK_TANPA_BUKTI_KEJADIAN`.
 * 7. Ambang skor minimum `score >= 2`.
 */
export function evaluateNewsRelevance(
  item: NewsFilterInput
): NewsRelevanceResult {
  const publisher = item.publisher ?? item.sourceName;
  const cleanedTitle = stripPublisherFromNewsText(item.title, publisher);
  const cleanedDesc = stripPublisherFromNewsText(item.description ?? "", publisher);
  const cleanedSummary = stripPublisherFromNewsText(item.summary ?? "", publisher);

  // Teks pindai untuk penalti lunak & hard-reject inti: judul/deskripsi/ringkasan BERSIH (tanpa nama penerbit,
  // dateline, tag, URL) ditambah rubrik. Nama penerbit ("Jurnal Aceh", "The Opini") bukan isi berita dan tidak
  // boleh memicu penalti rubrik opini/jurnal (N20-6; sebelumnya memakai judul/deskripsi MENTAH).
  const scanCombined = [cleanedTitle, item.rubric ?? "", cleanedDesc, cleanedSummary]
    .filter((part) => part && part.trim().length > 0)
    .join(" ");

  const cleanCombined = [cleanedTitle, cleanedDesc, cleanedSummary]
    .filter((part) => part && part.trim().length > 0)
    .join(" ");

  const normScan = normalizeLexiconText(scanCombined);
  const normClean = normalizeLexiconText(cleanCombined);
  const normCleanTitle = normalizeLexiconText(cleanedTitle);
  // Bukti kejadian dihitung dari teks yang sudah dibuang frasa kerentanan ("rawan pohon tumbang" = sifat tempat,
  // bukan kejadian; N20-6). Deteksi imbauan/mitigasi dan lapisan tolak tetap membaca `normClean`/`normCleanTitle`.
  const evidenceClean = neutralizeSusceptibilityPhrases(normClean);
  const evidenceTitle = neutralizeSusceptibilityPhrases(normCleanTitle);
  const resolution = detectResolutionSignal(cleanCombined || scanCombined);

  // Geocoding bersih (tanpa nama media/penerbit dan tanpa fallback DIY!)
  const geoRaw = geocodeNewsArticle(
    item.title,
    item.description ?? item.summary,
    publisher
  );
  const geoMatched = geoRaw
    ? {
        region: geoRaw.region,
        provinceName: geoRaw.provinceName,
        kabupatenNames: geoRaw.kabupatenNames,
      }
    : null;

  // Sensor resmi otoritas (BMKG/USGS/BNPB/PVMBG/VAAC) tidak terkena saringan kata kunci media
  if (
    item.sourceType === "BMKG" ||
    item.sourceType === "USGS" ||
    item.sourceType === "BNPB" ||
    item.sourceType === "PVMBG" ||
    item.sourceType === "VAAC"
  ) {
    return {
      accepted: true,
      rejectCode: null,
      cleanedTitle,
      geoMatched,
      lifecycleSuggestion: resolution.hasResolutionSignal
        ? "SELESAI_ARSIP"
        : "AKTIF_TERKONFIRMASI",
      score: 10,
      reason: `Sumber sensor otoritas resmi (${item.sourceType}) melewati filter teks media.`,
      hasResolutionSignal: resolution.hasResolutionSignal,
      hasEscalationSignal: resolution.hasEscalationSignal,
      isAmbiguousZone: false,
      matchedBlockedDomains: [],
      matchedHardRejects: [],
      matchedSoftPenalties: [],
      matchedEventVerbs: [],
      matchedImpactCues: [],
      matchedHazardCues: [],
      matchedResolutionCues: resolution.matchedResolutionCues,
      matchedEmergencyOpsCues: [],
    };
  }

  // Pencocokan sinyal kejadian aktual pada teks bersih (morfologi aktif/pasif + tanpa self-matching kata benda bencana!)
  const matchedEventVerbs = matchEventVerbsWithMorphology(evidenceClean);
  // N25-3: angka dampak eksplisit ("116 KK", "108 cm") adalah bukti kejadian bila teks juga menyebut bahaya aktual.
  const impactFigureLabels = hasActualHazardNoun(evidenceClean) ? matchImpactFigures(evidenceClean) : [];
  const matchedImpactCues = [...matchLexiconPhrases(evidenceClean, IMPACT_CUES), ...impactFigureLabels];
  const matchedEmergencyOpsCues = matchLexiconPhrases(
    evidenceClean,
    IMPACT_CUES_EMERGENCY_OPS
  );
  // Isyarat bahaya = kosakata khusus bahaya + bukti kejadian yang dilaporkan lewat kata benda
  // ("Gempa M5,3 ... Dirasakan", "Karhutla Terjadi di ...", N20-2). Label kejadian diberi awalan agar terbaca di audit.
  // Judul diperiksa sendiri juga: penanda imbauan di isi ("warga diimbau ...") tidak boleh menggugurkan hitungan
  // kejadian vulkanik yang tertulis di judul (aturan hitungan sengaja dilewati pada teks berpenanda prakiraan).
  const occurrenceLabels = Array.from(
    new Set([...detectHazardOccurrence(evidenceClean), ...detectHazardOccurrence(evidenceTitle)])
  );
  const matchedHazardCues = [
    ...matchLexiconPhrases(evidenceClean, HAZARD_SPECIFIC_CUES),
    ...occurrenceLabels.map((label) => `kejadian: ${label}`),
  ];
  // "kolom" pada daftar penalti adalah rubrik opini; "kolom abu/debu/asap/erupsi ..." adalah istilah vulkanologi
  // (laporan letusan) sehingga dibuang dulu sebelum mencocokkan penalti.
  const normForPenalty = normScan.replace(VOLCANIC_COLUMN_REGEX, " ");
  const matchedSoftPenalties = matchLexiconPhrases(normForPenalty, SOFT_PENALTY_PHRASES);

  // Bukti kejadian fisik aktual langsung di judul bersih (pengecualian untuk kata imbauan/siagakan pendamping)
  const titleEventVerbs = matchEventVerbsWithMorphology(evidenceTitle);
  const titlePhysicalImpacts = matchLexiconPhrases(evidenceTitle, [
    ...IMPACT_CUES_CASUALTY,
    ...IMPACT_CUES_DAMAGE,
  ]);
  const hasActualEventInTitle =
    titleEventVerbs.length > 0 || titlePhysicalImpacts.length > 0;
  // Bukti KUAT: kata kerja kejadian atau korban/kerusakan fisik — "terdampak"/"pengungsi" saja tidak cukup
  // (berita bantuan & kunjungan pejabat selalu memuatnya).
  const hasStrongEventInTitle =
    titleEventVerbs.length > 0 ||
    matchLexiconPhrases(evidenceTitle, STRONG_IMPACT_CUES).length > 0;
  // Bukti KONKRET: kata kerja yang tidak lazim pada prakiraan ("Hujan Berpotensi Meluas", "Banjir Mengancam",
  // "Hujan Guyur ..., Waspada Petir"), dampak kuat, atau bukti kejadian berbentuk kata benda — dipakai lapisan "prakiraan".
  const concreteTitleVerbs = titleEventVerbs.filter(
    (verb) => !FORECAST_SOFT_VERBS.includes(verb)
  );
  const hasConcreteEventInTitle =
    concreteTitleVerbs.length > 0 ||
    matchLexiconPhrases(evidenceTitle, STRONG_IMPACT_CUES).length > 0 ||
    detectHazardOccurrence(evidenceTitle).length > 0;
  // Klausa utama judul ("Kementerian PU percepat jembatan YANG rusak diterjang banjir" -> klausa utama = pemulihan).
  // Objek pekerjaan perbaikan ("PLN perbaiki jaringan RUSAK dan salurkan bantuan") dan bahaya pada frasa penerima bantuan
  // ("salurkan bantuan untuk korban PUTING BELIUNG dan POHON TUMBANG") bukan kejadian yang dilaporkan (N20-6).
  const mainClause = stripBeneficiaryHazards(stripRepairObjects(extractMainClause(evidenceTitle)));
  const hasStrongEventInMainClause =
    matchEventVerbsWithMorphology(mainClause).length > 0 ||
    matchLexiconPhrases(mainClause, STRONG_IMPACT_CUES).length > 0;

  // 1. Domain terblokir
  const matchedBlockedDomains: string[] = [];
  const blockedMatch = isBlockedDomain(item.sourceUrl, publisher);
  if (blockedMatch) {
    matchedBlockedDomains.push(blockedMatch);
  }

  // 2. Cek Luar Negeri pada judul bersih (dan deskripsi bersih bila tidak ada lokasi Indonesia)
  const foreignInTitle = matchLexiconPhrases(
    normCleanTitle,
    FOREIGN_COUNTRY_TERMS
  );
  const titleGeo = geocodeIndonesiaText(cleanedTitle, "NASIONAL");
  const foreignInBody =
    !titleGeo.matched && geoRaw === null
      ? matchLexiconPhrases(normClean, FOREIGN_COUNTRY_TERMS)
      : [];
  const matchedForeignTerms =
    foreignInTitle.length > 0 && !titleGeo.matched
      ? foreignInTitle
      : foreignInBody;
  const isForeignNews = matchedForeignTerms.length > 0;

  // 3. Hard reject inti (metafora, seremonial, arsip "dari media", kerusuhan non-bencana alam)
  const coreHardRejects = matchLexiconPhrases(normScan, HARD_REJECT_CORE_PHRASES);

  // 3b. Berita anggaran pada judul TANPA bukti kejadian fisik aktual di judul -> Hard Reject tegas
  if (!hasActualEventInTitle) {
    const budgetInTitle = matchLexiconPhrases(
      normCleanTitle,
      HARD_REJECT_BUDGET_NO_EVENT
    );
    for (const hit of budgetInTitle) {
      if (!coreHardRejects.includes(hit)) {
        coreHardRejects.push(hit);
      }
    }
  }

  // 3c. Lapisan tolak berbasis judul (N20-2): kejadian bukan bencana alam, metafora, hoaks/klarifikasi,
  //     genre non-laporan (opini/iklan/kisah), respons/bantuan/kunjungan, dan retrospektif/pemulihan.
  //     Lapisan "prakiraan" (peringatan/imbauan/ancaman, belum terjadi) termasuk keluarga mitigasi/kesiapsiagaan:
  //     ia dirutekan ke `DITOLAK_MITIGASI_PENCEGAHAN` (lihat langkah 4), bukan `DITOLAK_NON_KEJADIAN`.
  const mitigationFamilyHits: string[] = [];
  for (const hit of detectNewsRejectLayers({
    normTitle: normCleanTitle,
    normBody: normClean,
    hasActualEventInTitle,
    hasStrongEventInTitle,
    hasConcreteEventInTitle,
    hasStrongEventInMainClause,
  })) {
    if (hit.layer === "prakiraan" || hit.layer === "pemulihan") {
      mitigationFamilyHits.push(hit.label);
    } else if (!coreHardRejects.includes(hit.label)) {
      coreHardRejects.push(hit.label);
    }
  }

  // Aturan khusus `destana`: ditolak hanya bila tidak ada satupun Event Verb atau Impact Cue
  const hasDestana =
    matchLexiconPhrases(normClean, [CONDITIONAL_HARD_REJECT_DESTANA]).length > 0;
  if (
    hasDestana &&
    matchedEventVerbs.length === 0 &&
    matchedImpactCues.length === 0
  ) {
    coreHardRejects.push(CONDITIONAL_HARD_REJECT_DESTANA);
  }

  // 4. Mitigasi, pencegahan, penghijauan, infrastruktur preventif, & imbauan pra-bencana
  const mitigationHardRejects: string[] = [];
  const pushMitigation = (label: string): void => {
    if (!mitigationHardRejects.includes(label)) {
      mitigationHardRejects.push(label);
    }
  };

  // 4-0. Prakiraan/peringatan/ancaman tanpa bukti kejadian konkret dan pekerjaan pemulihan pascakejadian
  //      (lapisan N20-2 "prakiraan" & "pemulihan"): keluarga mitigasi/kesiapsiagaan.
  for (const label of mitigationFamilyHits) {
    pushMitigation(label);
  }

  // 4a. Frasa awal judul: "Cegah ...", "Antisipasi ...", "Atasi ...", "Hadapi ...", "Waspada ...", "Mitigasi ..."
  if (TITLE_PREVENTION_PREFIX_REGEX.test(cleanedTitle)) {
    const prefixMatch = TITLE_PREVENTION_PREFIX_REGEX.exec(cleanedTitle)?.[0];
    pushMitigation(`prefix judul pencegahan (${prefixMatch?.toLowerCase() ?? "cegah"})`);
  }

  // 4b. Penghijauan & infrastruktur preventif (selalu ditolak bila muncul di judul, atau di teks tanpa kejadian fisik di judul)
  const infraInTitle = matchLexiconPhrases(
    normCleanTitle,
    HARD_REJECT_PREVENTION_INFRA
  );
  const infraInBody = matchLexiconPhrases(
    normClean,
    HARD_REJECT_PREVENTION_INFRA
  );
  for (const hit of infraInTitle) {
    pushMitigation(hit);
  }
  if (!hasActualEventInTitle) {
    for (const hit of infraInBody) {
      pushMitigation(hit);
    }
  }

  // 4c. Pola regex pencegahan dinamis (mis. "Tanam 6.260 Pohon", "Cegah Longsor", "Peringatan 20 Tahun Gempa")
  for (const rule of PREVENTION_REGEX_RULES) {
    const titleHit = rule.regex.test(normCleanTitle);
    const bodyHit = rule.regex.test(normClean) && !hasActualEventInTitle;
    if (titleHit || bodyHit) {
      if (rule.label === "peringatan/refleksi tahunan gempa") {
        if (!coreHardRejects.includes(rule.label)) {
          coreHardRejects.push(rule.label);
        }
      } else {
        pushMitigation(rule.label);
      }
    }
  }

  // 4d. Frasa mitigasi / kesiapsiagaan / imbauan / kawasan rawan
  //     (dikecualikan HANYA jika di judul bersih yang sama sudah ada bukti kejadian fisik aktual!)
  if (!hasActualEventInTitle) {
    const advisoryHits = matchLexiconPhrases(
      normClean,
      HARD_REJECT_MITIGATION_ADVISORY
    );
    for (const hit of advisoryHits) {
      pushMitigation(hit);
    }
  }

  const matchedHardRejects: string[] = [
    ...(isForeignNews ? [`luar negeri (${matchedForeignTerms[0]})`] : []),
    ...coreHardRejects,
    ...mitigationHardRejects,
  ];

  const score =
    matchedEventVerbs.length * 3 +
    matchedImpactCues.length * 3 +
    matchedHazardCues.length * 2 -
    matchedSoftPenalties.length * 3;

  // Keputusan Penolakan 1: Berita Luar Negeri (DITOLAK_LUAR_NEGERI)
  if (isForeignNews) {
    return {
      accepted: false,
      rejectCode: "DITOLAK_LUAR_NEGERI",
      cleanedTitle,
      geoMatched: null,
      lifecycleSuggestion: "DITOLAK_NON_KEJADIAN",
      score,
      reason: `Ditolak (DITOLAK_LUAR_NEGERI): berita mancanegara (${matchedForeignTerms.join(", ")}) di luar wilayah Indonesia.`,
      hasResolutionSignal: false,
      hasEscalationSignal: resolution.hasEscalationSignal,
      isAmbiguousZone: false,
      matchedBlockedDomains,
      matchedHardRejects,
      matchedSoftPenalties,
      matchedEventVerbs,
      matchedImpactCues,
      matchedHazardCues,
      matchedResolutionCues: resolution.matchedResolutionCues,
      matchedEmergencyOpsCues,
    };
  }

  // Keputusan Penolakan 2: Domain Terblokir / Core Hard Reject (BPK, Metafora, Seremonial, Arsip, Kerusuhan)
  if (matchedBlockedDomains.length > 0 || coreHardRejects.length > 0) {
    const reasons: string[] = [];
    if (matchedBlockedDomains.length > 0) {
      reasons.push(`domain terblokir (${matchedBlockedDomains.join(", ")})`);
    }
    if (matchedHardRejects.length > 0) {
      reasons.push(`hard reject (${matchedHardRejects.join(", ")})`);
    }
    return {
      accepted: false,
      rejectCode: "DITOLAK_NON_KEJADIAN",
      cleanedTitle,
      geoMatched,
      lifecycleSuggestion: "DITOLAK_NON_KEJADIAN",
      score,
      reason: `Ditolak (DITOLAK_NON_KEJADIAN): ${reasons.join(" + ")}.`,
      hasResolutionSignal: false,
      hasEscalationSignal: resolution.hasEscalationSignal,
      isAmbiguousZone: false,
      matchedBlockedDomains,
      matchedHardRejects,
      matchedSoftPenalties,
      matchedEventVerbs,
      matchedImpactCues,
      matchedHazardCues,
      matchedResolutionCues: resolution.matchedResolutionCues,
      matchedEmergencyOpsCues,
    };
  }

  // Keputusan Penolakan 3: Berita Mitigasi, Pencegahan, Penghijauan, & Imbauan (DITOLAK_MITIGASI_PENCEGAHAN)
  if (mitigationHardRejects.length > 0) {
    return {
      accepted: false,
      rejectCode: "DITOLAK_MITIGASI_PENCEGAHAN",
      cleanedTitle,
      geoMatched,
      lifecycleSuggestion: "DITOLAK_NON_KEJADIAN",
      score,
      reason: `Ditolak (DITOLAK_MITIGASI_PENCEGAHAN): aktivitas pencegahan/mitigasi/imbauan (${mitigationHardRejects.join(", ")}).`,
      hasResolutionSignal: false,
      hasEscalationSignal: resolution.hasEscalationSignal,
      isAmbiguousZone: false,
      matchedBlockedDomains,
      matchedHardRejects,
      matchedSoftPenalties,
      matchedEventVerbs,
      matchedImpactCues,
      matchedHazardCues,
      matchedResolutionCues: resolution.matchedResolutionCues,
      matchedEmergencyOpsCues,
    };
  }

  const isAmbiguousZone =
    score >= AMBIGUOUS_MIN_SCORE && score <= AMBIGUOUS_MAX_SCORE;

  // Dampak LEMAH ("terdampak", "pengungsi", "evakuasi", ...) hanya sah sebagai bukti kejadian bila teks juga
  // menyebut bahaya konkret ("terdampak banjir"). "Warga terdampak bencana ..." tanpa nama bahaya tidak cukup:
  // kejadiannya tidak dapat dikenali, jadi tidak boleh membentuk pin.
  const strongImpactMatched = matchedImpactCues.filter((cue) => !WEAK_IMPACT_CUES.includes(cue));
  const hasWeakImpactWithHazard =
    matchedImpactCues.length > strongImpactMatched.length && hasActualHazardNoun(evidenceClean);
  const hasActionOrImpact =
    matchedEventVerbs.length > 0 ||
    strongImpactMatched.length > 0 ||
    hasWeakImpactWithHazard ||
    occurrenceLabels.length > 0 ||
    (matchedHazardCues.length > 0 && matchedEmergencyOpsCues.length > 0);

  // Keputusan 4: Berita penutupan murni (Resolution Cues tanpa eskalasi baru) -> tandai SELESAI_ARSIP
  if (resolution.hasResolutionSignal) {
    const acceptedResolution =
      hasActionOrImpact && score >= SCORE_ACCEPT_THRESHOLD;
    return {
      accepted: acceptedResolution,
      rejectCode: null,
      cleanedTitle,
      geoMatched,
      lifecycleSuggestion: "SELESAI_ARSIP",
      score,
      reason: `Terdeteksi sinyal penutupan/selesai (${resolution.matchedResolutionCues.join(", ")}).`,
      hasResolutionSignal: true,
      hasEscalationSignal: false,
      isAmbiguousZone,
      matchedBlockedDomains,
      matchedHardRejects,
      matchedSoftPenalties,
      matchedEventVerbs,
      matchedImpactCues,
      matchedHazardCues,
      matchedResolutionCues: resolution.matchedResolutionCues,
      matchedEmergencyOpsCues,
    };
  }

  // Keputusan Penolakan 5 (Fail-Closed): Wajib minimal 1 Event Verb atau 1 Impact Cue aktual
  if (!hasActionOrImpact) {
    return {
      accepted: false,
      rejectCode: "DITOLAK_TANPA_BUKTI_KEJADIAN",
      cleanedTitle,
      geoMatched,
      lifecycleSuggestion: "DITOLAK_NON_KEJADIAN",
      score,
      reason:
        matchedSoftPenalties.length > 0
          ? `Ditolak (DITOLAK_TANPA_BUKTI_KEJADIAN): tidak ada Event Verb/Impact Cue aktual dan terkena penalti (${matchedSoftPenalties.join(", ")}).`
          : "Ditolak (DITOLAK_TANPA_BUKTI_KEJADIAN): tidak ditemukan kata kerja kejadian aktif maupun dampak aktual.",
      hasResolutionSignal: false,
      hasEscalationSignal: resolution.hasEscalationSignal,
      isAmbiguousZone: false,
      matchedBlockedDomains,
      matchedHardRejects,
      matchedSoftPenalties,
      matchedEventVerbs,
      matchedImpactCues,
      matchedHazardCues,
      matchedResolutionCues: resolution.matchedResolutionCues,
      matchedEmergencyOpsCues,
    };
  }

  // Keputusan Penolakan 6: Ambang skor minimum >= 2
  if (score < SCORE_ACCEPT_THRESHOLD) {
    return {
      accepted: false,
      rejectCode: "DITOLAK_NON_KEJADIAN",
      cleanedTitle,
      geoMatched,
      lifecycleSuggestion: "DITOLAK_NON_KEJADIAN",
      score,
      reason: `Ditolak (DITOLAK_NON_KEJADIAN): skor relevansi ${score} < ${SCORE_ACCEPT_THRESHOLD} (penalti: ${matchedSoftPenalties.join(", ") || "tidak mencukupi"}).`,
      hasResolutionSignal: false,
      hasEscalationSignal: resolution.hasEscalationSignal,
      isAmbiguousZone,
      matchedBlockedDomains,
      matchedHardRejects,
      matchedSoftPenalties,
      matchedEventVerbs,
      matchedImpactCues,
      matchedHazardCues,
      matchedResolutionCues: resolution.matchedResolutionCues,
      matchedEmergencyOpsCues,
    };
  }

  return {
    accepted: true,
    rejectCode: null,
    cleanedTitle,
    geoMatched,
    lifecycleSuggestion: "AKTIF_TERKONFIRMASI",
    score,
    reason: `Lolos saringan fail-closed (skor ${score}): ${matchedEventVerbs.length} event verb, ${matchedImpactCues.length} impact cue, ${matchedHazardCues.length} hazard cue, ${matchedSoftPenalties.length} soft penalty.`,
    hasResolutionSignal: false,
    hasEscalationSignal: resolution.hasEscalationSignal,
    isAmbiguousZone,
    matchedBlockedDomains,
    matchedHardRejects,
    matchedSoftPenalties,
    matchedEventVerbs,
    matchedImpactCues,
    matchedHazardCues,
    matchedResolutionCues: resolution.matchedResolutionCues,
    matchedEmergencyOpsCues,
  };
}

function deterministicFallbackClassification(
  item: NewsFilterInput,
  baseEval: NewsRelevanceResult
): AiNewsClassificationResult {
  if (
    baseEval.matchedBlockedDomains.length > 0 ||
    baseEval.matchedHardRejects.length > 0 ||
    !baseEval.accepted
  ) {
    return {
      category: "NON_KEJADIAN",
      usedAi: false,
      mode: "offline_deterministic_fallback",
      reason: `Fallback deterministik luring: ${baseEval.reason}`,
    };
  }

  const normalized = normalizeLexiconText(
    `${item.title} ${item.description ?? ""} ${item.summary ?? ""}`
  );
  const earlyWarningCues = [
    "peringatan dini",
    "berpotensi",
    "waspada potensi",
    "diprakirakan",
    "potensi hujan",
    "potensi banjir",
  ];
  const hasEarlyWarningCue =
    matchLexiconPhrases(normalized, earlyWarningCues).length > 0;
  const hasDirectPhysicalImpact =
    baseEval.matchedEventVerbs.length > 0 ||
    baseEval.matchedImpactCues.some(
      (c) => !baseEval.matchedEmergencyOpsCues.includes(c)
    );

  if (hasEarlyWarningCue && !hasDirectPhysicalImpact) {
    return {
      category: "PERINGATAN_DINI",
      usedAi: false,
      mode: "offline_deterministic_fallback",
      reason:
        "Fallback deterministik luring: mengandung indikator peringatan dini tanpa dampak fisik langsung.",
    };
  }

  return {
    category: "KEJADIAN_AKTIF",
    usedAi: false,
    mode: "offline_deterministic_fallback",
    reason: `Fallback deterministik luring: ${baseEval.reason}`,
  };
}

function parseAiCategoryFromText(raw: string): AiNewsCategory | null {
  const upper = raw.toUpperCase();
  if (upper.includes("KEJADIAN_AKTIF")) return "KEJADIAN_AKTIF";
  if (upper.includes("PERINGATAN_DINI")) return "PERINGATAN_DINI";
  if (upper.includes("NON_KEJADIAN")) return "NON_KEJADIAN";
  return null;
}

function parseStructuredAiJson(
  raw: string
): {
  isActiveIndonesiaDisaster: boolean;
  reason: string;
  province?: string;
  regency?: string;
} | null {
  const trimmed = raw.trim();
  const jsonMatch = /\{[\s\S]*\}/.exec(trimmed);
  if (!jsonMatch) return null;
  try {
    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    if (typeof parsed.isActiveIndonesiaDisaster !== "boolean") {
      return null;
    }
    return {
      isActiveIndonesiaDisaster: parsed.isActiveIndonesiaDisaster,
      reason:
        typeof parsed.reason === "string" && parsed.reason.trim().length > 0
          ? parsed.reason.trim()
          : parsed.isActiveIndonesiaDisaster
            ? "Terkonfirmasi kejadian bencana aktif di Indonesia oleh AI."
            : "Bukan kejadian bencana aktif di Indonesia menurut AI.",
      province:
        typeof parsed.province === "string" && parsed.province.trim().length > 0
          ? parsed.province.trim()
          : undefined,
      regency:
        typeof parsed.regency === "string" && parsed.regency.trim().length > 0
          ? parsed.regency.trim()
          : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Opsional Lapis Verifikasi AI ber-cache per URL/hash berita (ketika `GEMINI_API_KEY` tersedia).
 * Menjawab JSON `{ isActiveIndonesiaDisaster, reason, province?, regency? }`.
 * Jika API key kosong, gagal, atau luring -> fallback 100% deterministik ke hasil rule-based fail-closed.
 */
export async function verifyAmbiguousNewsWithAI(
  item: NewsFilterInput,
  baseEval?: NewsRelevanceResult,
  options: ClassifyAmbiguousAiOptions = {}
): Promise<AiNewsStructuredResult> {
  const evaluated = baseEval ?? evaluateNewsRelevance(item);
  const fallback: AiNewsStructuredResult = {
    isActiveIndonesiaDisaster: evaluated.accepted && evaluated.geoMatched !== null,
    reason: `Fallback deterministik luring: ${evaluated.reason}`,
    province: evaluated.geoMatched?.provinceName,
    regency: evaluated.geoMatched?.kabupatenNames[0],
    usedAi: false,
    cached: false,
    mode: "offline_deterministic_fallback",
  };

  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey || !evaluated.isAmbiguousZone) {
    return fallback;
  }

  const cacheKey = buildAiCacheKey(item);
  const cachedHit = aiVerificationCache.get(cacheKey);
  if (cachedHit) {
    return { ...cachedHit, cached: true };
  }

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const model = options.model ?? DEFAULT_GEMINI_MODEL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const promptText = [
      "Anda adalah gatekeeper fail-closed sistem kebencanaan MDMC Indonesia.",
      "Tentukan apakah berita berikut adalah KEJADIAN BENCANA ALAM AKTUAL di wilayah INDONESIA (bukan mitigasi, tanam pohon, imbauan, anggaran, seremonial, atau luar negeri).",
      'Balas HANYA JSON valid: {"isActiveIndonesiaDisaster": boolean, "reason": string, "province": string|null, "regency": string|null}.',
      `Judul bersih: ${evaluated.cleanedTitle}`,
      item.description ? `Ringkasan: ${stripPublisherFromNewsText(item.description, item.publisher ?? item.sourceName)}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const response = await fetchFn(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 160 },
      }),
    });

    if (!response.ok) {
      return fallback;
    }

    const json = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text =
      json.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join(" ") ?? "";
    const structured = parseStructuredAiJson(text);

    if (!structured) {
      return fallback;
    }

    const result: AiNewsStructuredResult = {
      ...structured,
      usedAi: true,
      cached: false,
      mode: "gemini",
    };
    setAiCacheEntry(cacheKey, result);
    return result;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Opsional AI Copilot (§2.7 poin 4, backward-compatible untuk N13-1):
 * Dipanggil ketika `GEMINI_API_KEY` aktif dan item berada pada zona abu-abu (`score` 1–3).
 * Selalu jatuh ke fallback deterministik penuh saat luring, key kosong, atau timeout.
 */
export async function classifyAmbiguousNewsWithAI(
  item: NewsFilterInput,
  baseEval?: NewsRelevanceResult,
  options: ClassifyAmbiguousAiOptions = {}
): Promise<AiNewsClassificationResult> {
  const evaluated = baseEval ?? evaluateNewsRelevance(item);
  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();

  if (!apiKey || !evaluated.isAmbiguousZone) {
    return deterministicFallbackClassification(item, evaluated);
  }

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const model = options.model ?? DEFAULT_GEMINI_MODEL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const promptText = [
      "Klasifikasikan artikel berita kebencanaan Indonesia berikut ke TEPAT SATU label:",
      "KEJADIAN_AKTIF | PERINGATAN_DINI | NON_KEJADIAN",
      "Jawab hanya label tersebut.",
      `Judul: ${evaluated.cleanedTitle}`,
      item.description ? `Ringkasan: ${item.description}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const response = await fetchFn(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 16 },
      }),
    });

    if (!response.ok) {
      return deterministicFallbackClassification(item, evaluated);
    }

    const json = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text =
      json.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join(" ") ?? "";
    const parsed = parseAiCategoryFromText(text);

    if (!parsed) {
      return deterministicFallbackClassification(item, evaluated);
    }

    return {
      category: parsed,
      usedAi: true,
      mode: "gemini",
      reason: `Klasifikasi Gemini (${model}) untuk zona abu-abu (skor ${evaluated.score}): ${parsed}.`,
    };
  } catch {
    return deterministicFallbackClassification(item, evaluated);
  } finally {
    clearTimeout(timer);
  }
}
