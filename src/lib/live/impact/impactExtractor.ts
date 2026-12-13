/**
 * N25-4 - ekstraktor angka dampak unit-sadar (prompt N25 §3.3).
 *
 * `extractImpact(text, ctx)` mengubah teks berita/laporan menjadi daftar angka dampak per BIDANG dengan satuan tetap
 * (`IMPACT_FIELD_UNIT`): rumah/KK/jiwa tidak pernah menjadi cm (ANTI-BUG #1 BNPB berlaku untuk semua pengekstrak).
 * Murni dan deterministik: tanpa jaringan, tanpa jam, tanpa acak. Hasil selalu `DILAPORKAN` (tidak pernah `RESMI`).
 *
 * Yang sengaja TIDAK dilakukan: kalimat prakiraan murni ("berpotensi merendam 500 rumah", "120 rumah terancam")
 * tidak menghasilkan angka; nol/"nihil"/"tidak ada" tidak diekstrak; "x dari y" menghasilkan x (y = `ofTotal`).
 */
import {
  ACTUAL_CUE_REGEX,
  AFFECTED_CUE_REGEX,
  AID_OR_BUILD_CUE_REGEX,
  AREA_IMPACT_CUE_REGEX,
  DAMAGE_CUE_FOR_FACILITY_REGEX,
  DEATH_CUE_REGEX,
  EVACUATION_CUE_REGEX,
  FORECAST_MARKER_REGEX,
  GAUGE_CONTEXT_REGEX,
  HEIGHT_CUE_REGEX,
  INJURY_CUE_REGEX,
  LEVEL_DELTA_CUE_REGEX,
  MISSING_CUE_REGEX,
  NON_HEIGHT_BLOCK_REGEX,
  NUMBER_WORD_VALUES,
  PHASE_PEAK_REGEX,
  PHASE_RECEDING_NEGATION_REGEX,
  PHASE_RECEDING_REGEX,
  PHASE_RECOVERED_REGEX,
  PHASE_RISING_REGEX,
  ROUGH_NUMBER_RANGES,
  SCOPE_ADMIN_WORDS,
  SCOPE_STOP_WORDS,
  SENTENCE_ABBREVIATIONS,
  WATER_CONTEXT_REGEX,
} from "@/lib/live/impact/impactLexicon";
import {
  IMPACT_FIELD_UNIT,
  type ExtractImpactContext,
  type ExtractedImpact,
  type ImpactField,
  type ImpactPhase,
  type ImpactQualifier,
} from "@/lib/live/impact/impactTypes";

/* ------------------------------------------------------------------------------------------------
 * Fase (D-4): "surut/tersisa" adalah penanda FASE, bukan penutupan. Sengaja TIDAK masuk RESOLUTION_CUES
 * (yang memicu SELESAI_ARSIP pada lifecycleEngine): insiden dengan sisa genangan tetap dipantau.
 * ---------------------------------------------------------------------------------------------- */

function stripNegatedReceding(lower: string): string {
  return lower.replace(new RegExp(PHASE_RECEDING_NEGATION_REGEX.source, "g"), " ");
}

/** Fase keseluruhan teks (prioritas: PULIH > SURUT > MENINGKAT > PUNCAK > TAK_DIKETAHUI). */
export function detectImpactPhase(text: string): ImpactPhase {
  const lower = stripNegatedReceding(text.toLowerCase());
  if (PHASE_RECOVERED_REGEX.test(lower)) return "PULIH";
  if (PHASE_RECEDING_REGEX.test(lower)) return "SURUT";
  if (PHASE_RISING_REGEX.test(lower)) return "MENINGKAT";
  if (PHASE_PEAK_REGEX.test(lower)) return "PUNCAK";
  return "TAK_DIKETAHUI";
}

/* ------------------------------------------------------------------------------------------------
 * Pemisahan kalimat dan klausa
 * ---------------------------------------------------------------------------------------------- */

const DOT_GUARD = "\u0001";

function protectAbbreviations(text: string): string {
  const abbreviations = new RegExp(`\\b(${SENTENCE_ABBREVIATIONS.join("|")})\\.`, "gi");
  return text.replace(abbreviations, `$1${DOT_GUARD}`).replace(/\bs\.d\./gi, `s${DOT_GUARD}d${DOT_GUARD}`);
}

function splitSentences(text: string): string[] {
  const protectedText = protectAbbreviations(text);
  return protectedText
    .split(/(?<=[.!?])\s+(?=[A-Z"'(\d])|\n+|(?<!\d)\s[-–—|]\s(?!\d)/)
    .map((part) => part.split(DOT_GUARD).join(".").trim())
    .filter((part) => part.length > 0);
}

interface Span {
  start: number;
  end: number;
}

function clauseSpans(sentence: string): Span[] {
  const spans: Span[] = [];
  const boundary = /,\s|;\s?|:\s|\s[-–—]\s/g;
  let cursor = 0;
  for (const match of sentence.matchAll(boundary)) {
    const index = match.index ?? 0;
    spans.push({ start: cursor, end: index });
    cursor = index + match[0].length;
  }
  spans.push({ start: cursor, end: sentence.length });
  return spans.filter((span) => span.end > span.start);
}

/* ------------------------------------------------------------------------------------------------
 * Angka: digit, kata bilangan, kata kasar, pengali ribu/juta
 * ---------------------------------------------------------------------------------------------- */

const WORD_ATOMS = "satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|seratus|seribu|belas|puluh|ratus|ribu|nol";
const NUMBER_SOURCE =
  "(?:(?<rough>puluhan|belasan|ratusan|ribuan)(?:\\s+(?<rmult>ribu|juta)\\b)?" +
  "|(?<digit>\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?)(?:\\s*(?<dmult>ribu|juta)\\b)?" +
  `|(?<word>(?:(?:${WORD_ATOMS})\\b\\s*)+))`;

interface ParsedNumber {
  start: number;
  end: number;
  min: number;
  max: number;
  rough: boolean;
  word: boolean;
}

function multiplier(name: string | undefined): number {
  if (name === "ribu") return 1000;
  if (name === "juta") return 1_000_000;
  return 1;
}

function parseDigits(token: string): number {
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(token)) return Number(token.replace(/\./g, "").replace(",", "."));
  return Number(token.replace(",", "."));
}

/** Kata bilangan Indonesia -> angka ("dua puluh lima" = 25, "seratus dua puluh" = 120). null bila tidak sahih. */
function parseWordNumber(sequence: string): number | null {
  const tokens = sequence.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || tokens[0] === "puluh" || tokens[0] === "belas") return null;
  let total = 0;
  let group = 0;
  let current = 0;
  for (const token of tokens) {
    const digit = NUMBER_WORD_VALUES[token];
    if (digit !== undefined) current += digit;
    else if (token === "sepuluh") current += 10;
    else if (token === "sebelas") current += 11;
    else if (token === "belas") current += 10;
    else if (token === "puluh") current = (current || 1) * 10;
    else if (token === "seratus") group += 100;
    else if (token === "ratus") {
      group += (current || 1) * 100;
      current = 0;
    } else if (token === "seribu") total += 1000;
    else if (token === "ribu") {
      total += (group + current || 1) * 1000;
      group = 0;
      current = 0;
    } else return null;
  }
  return total + group + current;
}

function readNumber(lower: string, index: number, sticky: boolean): ParsedNumber | null {
  const regex = new RegExp(sticky ? NUMBER_SOURCE : `(?<![\\p{L}\\d])${NUMBER_SOURCE}`, sticky ? "uy" : "u");
  regex.lastIndex = index;
  const source = sticky ? lower : lower.slice(index);
  const match = regex.exec(source);
  if (!match || !match.groups) return null;
  const offset = sticky ? 0 : index;
  const start = (match.index ?? 0) + offset;
  const end = start + match[0].length;
  const groups = match.groups;
  if (groups.rough) {
    const [low, high] = ROUGH_NUMBER_RANGES[groups.rough];
    const mult = multiplier(groups.rmult);
    return { start, end, min: low * mult, max: high * mult, rough: true, word: true };
  }
  if (groups.digit) {
    const value = parseDigits(groups.digit) * multiplier(groups.dmult);
    return { start, end, min: value, max: value, rough: false, word: false };
  }
  if (groups.word) {
    const value = parseWordNumber(groups.word);
    if (value === null) return null;
    return { start, end: start + groups.word.trimEnd().length, min: value, max: value, rough: false, word: true };
  }
  return null;
}

function allNumbers(lower: string): ParsedNumber[] {
  const result: ParsedNumber[] = [];
  const regex = new RegExp(`(?<![\\p{L}\\d])${NUMBER_SOURCE}`, "gu");
  for (const match of lower.matchAll(regex)) {
    const parsed = readNumber(lower, match.index ?? 0, false);
    if (parsed) {
      result.push(parsed);
    }
  }
  return result;
}

/* ------------------------------------------------------------------------------------------------
 * Satuan
 * ---------------------------------------------------------------------------------------------- */

type UnitKind =
  | "casualty"
  | "kk"
  | "rt"
  | "rw"
  | "person"
  | "house"
  | "houseDirect"
  | "desa"
  | "dusun"
  | "kecamatan"
  | "cm"
  | "meter"
  | "ha"
  | "fasum";

const CASUALTY_UNIT =
  /^\s*(?:(?:orang|warga|korban|di antaranya)\s+)?(?:yang\s+)?(?:masih\s+)?(?:mengalami\s+)?(meninggal(?:\s+dunia)?|tewas|luka(?:-luka)?(?:\s+(?:ringan|berat))?|terluka|hilang|dinyatakan\s+hilang|korban\s+jiwa|korban\s+tewas|korban\s+luka|korban\s+hilang|korban\s+meninggal(?:\s+dunia)?)\b/;

const UNIT_PATTERNS: ReadonlyArray<{ kind: UnitKind; re: RegExp }> = [
  { kind: "casualty", re: CASUALTY_UNIT },
  { kind: "kk", re: /^\s*(?:kk|kepala\s+keluarga|keluarga)\b/ },
  { kind: "rt", re: /^\s*(?:rt|rukun\s+tetangga)\b(?!\s*\.?\s*\d)/ },
  { kind: "rw", re: /^\s*(?:rw|rukun\s+warga)\b(?!\s*\.?\s*\d)/ },
  { kind: "person", re: /^\s*(?:jiwa|orang|warga|penduduk|korban|pengungsi|penyintas)\b/ },
  {
    kind: "house",
    re: /^\s*(?:unit\s+|buah\s+)?(?:rumah(?!\s+sakit)(?:\s+(?:warga|penduduk|tinggal|permanen|semi\s+permanen))?|bangunan|hunian)\b/,
  },
  { kind: "houseDirect", re: /^\s*(?:unit\s+)?(?:rusak\s+(?:ringan|sedang|berat)|hanyut|roboh|hancur|ambruk|terendam)\b/ },
  { kind: "desa", re: /^\s*(?:desa|kelurahan|kalurahan|nagari|gampong|kampung)\b/ },
  { kind: "dusun", re: /^\s*(?:dusun|dukuh|pedukuhan)\b/ },
  { kind: "kecamatan", re: /^\s*(?:kecamatan|kapanewon|distrik)\b/ },
  { kind: "cm", re: /^\s*(?:cm|centimeter|sentimeter|senti)\b/ },
  { kind: "meter", re: /^\s*(?:meter|m)\b(?![\w²])/ },
  { kind: "ha", re: /^\s*(?:hektare|hektar|ha)\b/ },
  {
    kind: "fasum",
    re: /^\s*(?:unit\s+|buah\s+|titik\s+|ruas\s+)?(?:sekolah|madrasah|jembatan|jalan|puskesmas|masjid|musala|mushola|gereja|pasar|kantor|fasilitas(?:\s+umum)?|fasum|tanggul|irigasi|saluran|gedung)\b/,
  },
];

interface UnitMatch {
  kind: UnitKind;
  /** Teks satuan yang cocok (huruf kecil, tanpa spasi awal). */
  token: string;
  end: number;
}

function matchUnit(lower: string, position: number): UnitMatch | null {
  const rest = lower.slice(position);
  for (const { kind, re } of UNIT_PATTERNS) {
    const match = re.exec(rest);
    if (match) return { kind, token: match[0].trim(), end: position + match[0].length };
  }
  return null;
}

/* ------------------------------------------------------------------------------------------------
 * Konteks sekitar angka
 * ---------------------------------------------------------------------------------------------- */

interface NamedCue<T extends string> {
  name: T;
  re: RegExp;
}

/**
 * Cue terdekat dengan angka. Jarak: sesudah = karakter dari awal jendela; sebelum = karakter dari akhir cue ke angka.
 * Yang lebih dekat menang (seri -> sesudah): "menewaskan 3 orang dan melukai 5 orang" -> 3 = meninggal, 5 = luka.
 */
function nearestCue<T extends string>(after: string, before: string, cues: ReadonlyArray<NamedCue<T>>): T | null {
  let bestAfter: { name: T; distance: number } | null = null;
  let bestBefore: { name: T; distance: number } | null = null;
  for (const cue of cues) {
    const match = cue.re.exec(after);
    if (match && (bestAfter === null || match.index < bestAfter.distance)) bestAfter = { name: cue.name, distance: match.index };
    let lastEnd: number | null = null;
    for (const found of before.matchAll(new RegExp(cue.re.source, "g"))) lastEnd = (found.index ?? 0) + found[0].length;
    if (lastEnd !== null) {
      const distance = before.length - lastEnd;
      if (bestBefore === null || distance < bestBefore.distance) bestBefore = { name: cue.name, distance };
    }
  }
  if (bestAfter && bestBefore) return bestBefore.distance < bestAfter.distance ? bestBefore.name : bestAfter.name;
  return bestAfter ? bestAfter.name : bestBefore ? bestBefore.name : null;
}

type PersonCue = "death" | "injury" | "missing" | "evac" | "affected";
const PERSON_CUES: ReadonlyArray<NamedCue<PersonCue>> = [
  { name: "death", re: DEATH_CUE_REGEX },
  { name: "injury", re: INJURY_CUE_REGEX },
  { name: "missing", re: MISSING_CUE_REGEX },
  { name: "evac", re: EVACUATION_CUE_REGEX },
  { name: "affected", re: AFFECTED_CUE_REGEX },
];

const HOUSE_CLASS_REGEX =
  /hanyut|menghanyutkan|rusak\s+berat|hancur|roboh|ambruk|rubuh|rata\s+dengan\s+tanah|rusak\s+sedang|rusak\s+ringan|merusak|rusak|terendam|tergenang|kebanjiran|direndam|merendam|rendam|menggenangi|retak|tertimbun|tertimpa|menimbun|menimpa|terdampak|terkena/;

function houseFieldFromCue(cue: string): ImpactField {
  if (/hanyut|menghanyutkan/.test(cue)) return "rumahHanyut";
  if (/rusak\s+berat|hancur|roboh|ambruk|rubuh|rata/.test(cue)) return "rumahRusakBerat";
  if (/rusak\s+sedang/.test(cue)) return "rumahRusakSedang";
  if (/rusak\s+ringan/.test(cue)) return "rumahRusakRingan";
  if (/rusak|merusak/.test(cue)) return "rumahRusak";
  if (/terendam|tergenang|kebanjiran|direndam|merendam|rendam|menggenangi/.test(cue)) return "rumahTerendam";
  return "rumahTerdampak";
}

function nearestHouseCue(after: string, before: string): string | null {
  const first = HOUSE_CLASS_REGEX.exec(after);
  let lastText: string | null = null;
  let lastDistance = Number.POSITIVE_INFINITY;
  for (const match of before.matchAll(new RegExp(HOUSE_CLASS_REGEX.source, "g"))) {
    lastText = match[0];
    lastDistance = before.length - ((match.index ?? 0) + match[0].length);
  }
  if (first && lastText !== null) return lastDistance < first.index ? lastText : first[0];
  return first ? first[0] : lastText;
}
/* ------------------------------------------------------------------------------------------------
 * Lokasi (scope) dekat angka
 * ---------------------------------------------------------------------------------------------- */

const SCOPE_PATTERN =
  /(?:\b[Dd]i|\b[Dd]esa|\b[Kk]elurahan|\b[Kk]el\.|\b[Kk]alurahan|\b[Kk]ecamatan|\b[Kk]ec\.|\b[Dd]usun|\b[Dd]ukuh|\b[Kk]ampung|\b[Kk]ab\.|\b[Kk]abupaten|\b[Kk]ota|\b[Ww]ilayah)\s+((?:[A-Z][\p{L}'’-]*)(?:\s+[A-Z][\p{L}'’-]*){0,3})/gu;

function cleanScope(raw: string): string | null {
  const words = raw.split(/\s+/);
  const kept: string[] = [];
  for (const word of words) {
    const lowerWord = word.toLowerCase();
    if (SCOPE_STOP_WORDS.has(lowerWord)) break;
    if (kept.length === 0 && SCOPE_ADMIN_WORDS.has(lowerWord)) continue;
    kept.push(word);
  }
  return kept.length > 0 ? kept.join(" ") : null;
}

function findScope(sentence: string, figureStart: number, figureEnd: number): string | null {
  let best: { scope: string; distance: number; before: boolean } | null = null;
  for (const match of sentence.matchAll(SCOPE_PATTERN)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const scope = cleanScope(match[1]);
    if (!scope) continue;
    const before = end <= figureStart;
    const distance = before ? figureStart - end : start >= figureEnd ? start - figureEnd : 0;
    if (distance > 70) continue;
    if (!best || distance < best.distance || (distance === best.distance && before && !best.before)) {
      best = { scope, distance, before };
    }
  }
  return best ? best.scope : null;
}

/* ------------------------------------------------------------------------------------------------
 * Pengekstrak per kalimat
 * ---------------------------------------------------------------------------------------------- */

interface Candidate {
  number: ParsedNumber;
  rangeEnd: number;
  min: number;
  max: number;
  rough: boolean;
  word: boolean;
  isRange: boolean;
  ofTotal?: number;
  unit: UnitMatch;
}

const RANGE_SEPARATOR = /^\s*(?:(?:cm|centimeter|sentimeter|meter|m)\s*)?(?:-|–|—|sampai\s+dengan|sampai|hingga|s\.d\.?|s\/d|sd)\s*/;

function findCandidates(lower: string): Candidate[] {
  const candidates: Candidate[] = [];
  let consumedUntil = 0;
  for (const first of allNumbers(lower)) {
    if (first.start < consumedUntil) continue;
    // Nomor alamat ("RT 05", "RW 03", "No. 12", "Blok 4") bukan jumlah.
    if (/\b(?:rt|rw|no|nomor|blok|kav|kavling|lantai|km|kilometer)\.?\s*$/.test(lower.slice(Math.max(0, first.start - 14), first.start))) continue;
    let min = first.min;
    let max = first.max;
    let rough = first.rough;
    let word = first.word;
    let isRange = false;
    let ofTotal: number | undefined;
    let endIndex = first.end;

    const ofMatch = /^\s+dari\s+/.exec(lower.slice(first.end));
    if (ofMatch) {
      const second = readNumber(lower, first.end + ofMatch[0].length, true);
      if (second) {
        ofTotal = second.max;
        endIndex = second.end;
      }
    } else {
      const separator = RANGE_SEPARATOR.exec(lower.slice(first.end));
      if (separator) {
        const second = readNumber(lower, first.end + separator[0].length, true);
        if (second && second.max > first.max && !first.rough && !second.rough) {
          max = second.max;
          isRange = true;
          word = first.word && second.word;
          endIndex = second.end;
        }
      }
    }

    const unit = matchUnit(lower, endIndex);
    if (!unit) continue;
    consumedUntil = endIndex;
    candidates.push({ number: first, rangeEnd: endIndex, min, max, rough, word, isRange, ofTotal, unit });
  }
  return candidates;
}

function qualifierFor(
  before: string,
  candidate: Candidate
): { qualifier: ImpactQualifier; peak: boolean; explicitness: number } {
  if (candidate.rough) return { qualifier: "kata_kasar", peak: false, explicitness: 0.4 };
  if (candidate.isRange) return { qualifier: "rentang", peak: false, explicitness: 0.85 };
  const tail = before.trimEnd();
  if (/(?:±|sekitar|sekira|kira-kira|kurang\s+lebih|lebih\s+kurang|\bca\.?|taksiran|hampir|nyaris|mendekati|diperkirakan|estimasi)$/.test(tail)) {
    return { qualifier: "perkiraan", peak: false, explicitness: 0.8 };
  }
  if (/(?:lebih\s+dari|\blebih|di\s+atas|melebihi|minimal|setidaknya|sedikitnya|paling\s+sedikit|paling\s+tidak|tidak\s+kurang\s+dari|tak\s+kurang\s+dari)$/.test(tail)) {
    return { qualifier: "batas_bawah", peak: false, explicitness: 0.7 };
  }
  if (/(?:mencapai|capai)$/.test(tail)) return { qualifier: "pasti", peak: true, explicitness: candidate.word ? 0.95 : 1 };
  if (/(?:kurang\s+dari|di\s+bawah|paling\s+banyak|tak\s+lebih\s+dari|tidak\s+lebih\s+dari|maksimal|maksimum|maks\.?|hingga|sampai)$/.test(tail)) {
    return { qualifier: "batas_atas", peak: /(?:maksimal|maksimum|maks\.?|hingga|sampai)$/.test(tail), explicitness: 0.7 };
  }
  return { qualifier: "pasti", peak: false, explicitness: candidate.word ? 0.95 : 1 };
}

function phaseFor(clauseLower: string, sentenceLower: string, peakByQualifier: boolean): ImpactPhase {
  const clause = stripNegatedReceding(clauseLower);
  const near = nearestPhase(clause);
  if (near) return near;
  if (peakByQualifier) return "PUNCAK";
  const sentence = stripNegatedReceding(sentenceLower);
  if (PHASE_RECOVERED_REGEX.test(sentence)) return "PULIH";
  if (PHASE_RECEDING_REGEX.test(sentence)) return "SURUT";
  if (PHASE_RISING_REGEX.test(sentence)) return "MENINGKAT";
  return "TAK_DIKETAHUI";
}

function nearestPhase(clause: string): ImpactPhase | null {
  if (PHASE_RECOVERED_REGEX.test(clause)) return "PULIH";
  const receding = PHASE_RECEDING_REGEX.test(clause);
  const peak = PHASE_PEAK_REGEX.test(clause);
  if (receding && !peak) return "SURUT";
  if (peak && !receding) return "PUNCAK";
  if (receding && peak) return "SURUT";
  if (PHASE_RISING_REGEX.test(clause)) return "MENINGKAT";
  return null;
}

function isForecastClause(clauseLower: string): boolean {
  const marker = FORECAST_MARKER_REGEX.exec(clauseLower);
  if (!marker) return false;
  const before = clauseLower.slice(0, marker.index);
  return !ACTUAL_CUE_REGEX.test(before);
}

function clip(text: string): string {
  const trimmed = text.trim();
  return trimmed.length <= 200 ? trimmed : `${trimmed.slice(0, 197)}...`;
}

function extractFromSentence(sentence: string, ctx: ExtractImpactContext): ExtractedImpact[] {
  const lower = sentence.toLowerCase();
  const sameLength = lower.length === sentence.length;
  const original = sameLength ? sentence : lower;
  const candidates = findCandidates(lower);
  if (candidates.length === 0) return [];
  const clauses = clauseSpans(lower);
  const hasHouseMention = /\b(?:rumah|bangunan|hunian)\b/.test(lower);
  const results: ExtractedImpact[] = [];

  candidates.forEach((candidate, index) => {
    const figureStart = candidate.number.start;
    const clause = clauses.find((span) => figureStart >= span.start && figureStart < span.end) ?? { start: 0, end: lower.length };
    const clauseLower = lower.slice(clause.start, clause.end);
    if (isForecastClause(clauseLower)) return;

    const previous = candidates[index - 1];
    const next = candidates[index + 1];
    const afterLimit = Math.min(clause.end, next && next.number.start > candidate.unit.end ? next.number.start : clause.end);
    const beforeLimit = Math.max(clause.start, previous && previous.unit.end < figureStart ? previous.unit.end : clause.start);
    const after = lower.slice(candidate.unit.end, afterLimit);
    const before = lower.slice(beforeLimit, figureStart);
    const clauseAfter = lower.slice(candidate.unit.end, clause.end);
    const clauseBefore = lower.slice(clause.start, figureStart);
    const modifierBefore = lower.slice(clause.start, figureStart);

    const { qualifier, peak, explicitness } = qualifierFor(modifierBefore, candidate);
    let min = candidate.min;
    let max = candidate.max;
    let field: ImpactField | null = null;

    switch (candidate.unit.kind) {
      case "casualty": {
        const token = candidate.unit.token;
        if (/hilang/.test(token)) field = "hilang";
        else if (/luka/.test(token)) field = "lukaLuka";
        else field = "meninggal";
        break;
      }
      case "kk": {
        const cue = nearestCue(after, before, PERSON_CUES) ?? nearestCue(clauseAfter, clauseBefore, PERSON_CUES);
        field = cue === "evac" ? "mengungsiKk" : "kkTerdampak";
        break;
      }
      case "rt":
        field = "rtTerdampak";
        break;
      case "rw":
        field = "rwTerdampak";
        break;
      case "person": {
        const token = candidate.unit.token;
        if (token === "pengungsi") {
          field = "mengungsiJiwa";
          break;
        }
        const cue = nearestCue(after, before, PERSON_CUES) ?? nearestCue(clauseAfter, clauseBefore, PERSON_CUES);
        if (cue === "death") field = "meninggal";
        else if (cue === "injury") field = "lukaLuka";
        else if (cue === "missing") field = "hilang";
        else if (cue === "evac") field = "mengungsiJiwa";
        else if (cue === "affected") field = "jiwaTerdampak";
        else if (token === "jiwa" || token === "penduduk") field = "jiwaTerdampak";
        break;
      }
      case "house": {
        if (AID_OR_BUILD_CUE_REGEX.test(clauseLower)) break;
        const cue = nearestHouseCue(after, before) ?? nearestHouseCue(clauseAfter, clauseBefore);
        field = cue ? houseFieldFromCue(cue) : "rumahTerdampak";
        break;
      }
      case "houseDirect": {
        if (!hasHouseMention) break;
        field = houseFieldFromCue(candidate.unit.token);
        break;
      }
      case "desa":
        field = "desaTerdampak";
        break;
      case "dusun":
        field = "dusunTerdampak";
        break;
      case "kecamatan":
        field = "kecamatanTerdampak";
        break;
      case "cm":
      case "meter": {
        const sentenceBefore = lower.slice(Math.max(0, figureStart - 120), figureStart);
        if (!WATER_CONTEXT_REGEX.test(lower)) break;
        if (!HEIGHT_CUE_REGEX.test(sentenceBefore)) break;
        if (NON_HEIGHT_BLOCK_REGEX.test(clauseBefore.slice(-30))) break;
        if (GAUGE_CONTEXT_REGEX.test(lower)) break;
        if (LEVEL_DELTA_CUE_REGEX.test(clauseBefore) || /\bmenjadi\s*$/.test(clauseBefore)) break;
        if (candidate.unit.kind === "meter") {
          min *= 100;
          max *= 100;
        }
        field = "tinggiAirCm";
        break;
      }
      case "ha": {
        if (!AREA_IMPACT_CUE_REGEX.test(clauseLower)) break;
        field = "lahanHa";
        break;
      }
      case "fasum": {
        if (!DAMAGE_CUE_FOR_FACILITY_REGEX.test(clauseLower)) break;
        field = "fasumRusak";
        break;
      }
      default:
        break;
    }

    if (!field || max <= 0) return;
    const peakByQualifier = peak && (field === "tinggiAirCm" || qualifier === "pasti");
    const phase = phaseFor(clauseLower, lower, peakByQualifier);
    results.push({
      field,
      min,
      max,
      unit: IMPACT_FIELD_UNIT[field],
      basis: "DILAPORKAN",
      phase,
      qualifier: field === "tinggiAirCm" && qualifier === "batas_atas" && peak ? "pasti" : qualifier,
      explicitness,
      scope: findScope(original, figureStart, candidate.rangeEnd),
      span: clip(sentence.slice(clause.start, clause.end)),
      asOf: ctx.publishedAt,
      sourceName: ctx.sourceName,
      ...(candidate.ofTotal !== undefined ? { ofTotal: candidate.ofTotal } : {}),
    });
  });
  return results;
}

/** Angka yang sama di judul DAN isi dihitung sekali (bidang + nilai + lokasi + asOf); lokasi berbeda tetap terpisah. */
function dedupe(items: ExtractedImpact[]): ExtractedImpact[] {
  const kept: ExtractedImpact[] = [];
  for (const item of items) {
    const duplicate = kept.find(
      (existing) =>
        existing.field === item.field &&
        existing.min === item.min &&
        existing.max === item.max &&
        existing.asOf === item.asOf &&
        (existing.scope === item.scope || existing.scope === null || item.scope === null)
    );
    if (!duplicate) {
      kept.push(item);
      continue;
    }
    if (duplicate.scope === null && item.scope !== null) duplicate.scope = item.scope;
    if (duplicate.phase === "TAK_DIKETAHUI" && item.phase !== "TAK_DIKETAHUI") duplicate.phase = item.phase;
  }
  return kept;
}

export function extractImpact(text: string, ctx: ExtractImpactContext): ExtractedImpact[] {
  if (!text || !text.trim()) return [];
  const all: ExtractedImpact[] = [];
  for (const sentence of splitSentences(text)) all.push(...extractFromSentence(sentence, ctx));
  return dedupe(all);
}
