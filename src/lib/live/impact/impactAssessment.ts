/**
 * N25-5 - perakit `ImpactAssessment` (prompt N25 §3.2/§3.4/§3.5/§3.7): angka dari teks (ekstraktor N25-4) atau umpan
 * terstruktur -> fusi -> turunan berlabel -> headline yang kompatibel mundur dengan `affected*`.
 *
 * Penilaian dampak adalah INTERNAL MDMC (usulan). `RESMI` hanya berasal dari sumber berjenjang `RESMI` yang diberikan
 * pemanggil (umpan terstruktur otoritas atau impor manusia berwenang, N25-10); teks media tidak pernah menjadi `RESMI`.
 * Tidak ada angka karangan: tanpa angka dasar, headline = `TIDAK_ADA` dan `affected = 0` dengan label "Belum ada angka dampak".
 */
import type { ExposureLookup } from "@/lib/live/exposure/exposureTypes";
import {
  CORRECTION_LABEL,
  annotateVerification,
  applyCorrectionsToCandidates,
  correctionViews,
  dropRejectedDerived,
} from "@/lib/live/impact/impactCorrection";
import { deriveImpact, type DerivationRatios } from "@/lib/live/impact/impactDerivation";
import { extractImpact } from "@/lib/live/impact/impactExtractor";
import { BASE_CONFIDENCE, fuseImpact } from "@/lib/live/impact/impactFusion";
import {
  IMPACT_FIELD_UNIT,
  type ExtractedImpact,
  type ImpactAssessment,
  type ImpactBasis,
  type ImpactCandidate,
  type ImpactCorrection,
  type ImpactField,
  type ImpactPhase,
  type ImpactSourceTier,
  type ImpactValue,
} from "@/lib/live/impact/impactTypes";

export const NO_IMPACT_LABEL = "Belum ada angka dampak";

export interface StructuredImpactItem {
  field: ImpactField;
  min: number;
  max: number;
  scope?: string | null;
  phase?: ImpactPhase;
  span?: string;
}

export interface ImpactSourceInput {
  sourceId: string;
  sourceName: string;
  url?: string;
  tier: ImpactSourceTier;
  /** Waktu terbit/berlaku sumber (BUKAN waktu ambil). */
  publishedAt: string;
  /** Teks yang diekstrak (judul + isi). */
  text?: string;
  /** Angka terstruktur (atribut umpan resmi, impor manusia, laporan relawan). */
  structured?: StructuredImpactItem[];
  /** 0..1; bawaan: RESMI/TERVERIFIKASI 1, MEDIA 0,9. */
  reliability?: number;
}

export interface BuildImpactOptions {
  incidentId: string;
  hazard: string;
  nowMs: number;
  freshWindowHours?: number;
  ratios?: DerivationRatios;
  /** N25-6: data paparan wilayah untuk turunan (disuntikkan pemanggil sisi-server). */
  exposure?: ExposureLookup;
  /** N25-7: koreksi manusia tersimpan untuk insiden ini (diterapkan di atas kandidat mentah). */
  corrections?: readonly ImpactCorrection[];
  isAggregateScope?: (scope: string) => boolean;
}

const DEFAULT_FRESH_WINDOW_HOURS = 72;
/** Batas angka sumber yang disimpan pada penilaian (menjaga ukuran muatan API). */
const MAX_STORED_CANDIDATES = 24;

function candidatesFromText(source: ImpactSourceInput, hazard: string): ImpactCandidate[] {
  if (!source.text) return [];
  const extracted: ExtractedImpact[] = extractImpact(source.text, {
    publishedAt: source.publishedAt,
    hazard,
    sourceName: source.sourceName,
  });
  const reliability = source.reliability ?? (source.tier === "MEDIA" ? 0.9 : 1);
  return extracted.map((item) => ({
    field: item.field,
    min: item.min,
    max: item.max,
    unit: item.unit,
    sourceTier: source.tier,
    sourceId: source.sourceId,
    sourceName: source.sourceName,
    ...(source.url ? { url: source.url } : {}),
    asOf: item.asOf,
    phase: item.phase,
    scope: item.scope,
    qualifier: item.qualifier,
    explicitness: item.explicitness,
    reliability,
    span: item.span,
  }));
}

function candidatesFromStructured(source: ImpactSourceInput): ImpactCandidate[] {
  const reliability = source.reliability ?? 1;
  return (source.structured ?? [])
    .filter((item) => Number.isFinite(item.min) && Number.isFinite(item.max) && item.max > 0)
    .map((item) => ({
      field: item.field,
      min: item.min,
      max: item.max,
      unit: IMPACT_FIELD_UNIT[item.field],
      sourceTier: source.tier,
      sourceId: source.sourceId,
      sourceName: source.sourceName,
      ...(source.url ? { url: source.url } : {}),
      asOf: source.publishedAt,
      phase: item.phase ?? "TAK_DIKETAHUI",
      scope: item.scope ?? null,
      qualifier: item.min === item.max ? ("pasti" as const) : ("rentang" as const),
      explicitness: 1,
      reliability,
      span: item.span ?? `${source.sourceName}: ${item.field} ${item.min === item.max ? item.min : `${item.min}-${item.max}`}`,
    }));
}

function formatRange(value: ImpactValue): string {
  const f = (n: number): string => n.toLocaleString("id-ID");
  if (value.qualifier === "batas_bawah") return `lebih dari ${f(value.min)}`;
  if (value.qualifier === "batas_atas") return `hingga ${f(value.max)}`;
  return value.min === value.max ? f(value.min) : `${f(value.min)}-${f(value.max)}`;
}

function headlineOf(fields: Partial<Record<ImpactField, ImpactValue>>, completeness: number): ImpactAssessment["headline"] {
  const people = fields.jiwaTerdampak;
  if (people && people.basis !== "MODEL" && people.basis !== "TIDAK_ADA") {
    const exact = people.min === people.max && (people.qualifier === "pasti" || people.qualifier === "perkiraan" || people.qualifier === undefined);
    const basis: ImpactBasis = people.basis;
    const verified = people.verification
      ? `Dilaporkan: ${formatRange(people)} jiwa terdampak - ${people.verification.status === "DIKOREKSI" ? "dikoreksi" : "disetujui"} koordinator MDMC (${CORRECTION_LABEL}; bukan Status Resmi)`
      : null;
    const label =
      basis === "RESMI"
        ? `Angka resmi: ${formatRange(people)} jiwa terdampak`
        : basis === "TURUNAN"
          ? `Turunan (bukan laporan): ${formatRange(people)} jiwa terdampak - ${people.assumption ?? "asumsi model"}`
          : (verified ?? `Dilaporkan: ${formatRange(people)} jiwa terdampak (belum terverifikasi MDMC)`);
    return {
      affectedLow: people.min,
      affectedHigh: people.max,
      affectedBest: basis === "TURUNAN" ? null : exact ? people.min : null,
      basis,
      label,
    };
  }
  const modelPeople = people && people.basis === "MODEL" ? people : undefined;
  if (modelPeople) {
    return {
      affectedLow: modelPeople.min,
      affectedHigh: modelPeople.max,
      affectedBest: null,
      basis: "MODEL",
      label: `Model (bukan laporan): ${formatRange(modelPeople)} jiwa - ${modelPeople.assumption ?? "asumsi model"}`,
    };
  }
  return {
    affectedLow: 0,
    affectedHigh: 0,
    affectedBest: null,
    basis: "TIDAK_ADA",
    label: completeness > 0 ? "Jumlah warga terdampak belum dilaporkan" : NO_IMPACT_LABEL,
  };
}

const CORE_GROUPS: ReadonlyArray<{ id: string; fields: readonly ImpactField[]; appliesTo?: (hazard: string) => boolean }> = [
  { id: "warga", fields: ["jiwaTerdampak", "kkTerdampak", "rtTerdampak", "rwTerdampak"] },
  {
    id: "rumah",
    fields: ["rumahTerdampak", "rumahTerendam", "rumahRusak", "rumahRusakRingan", "rumahRusakSedang", "rumahRusakBerat", "rumahHanyut"],
  },
  { id: "pengungsi", fields: ["mengungsiKk", "mengungsiJiwa"] },
  { id: "korban", fields: ["meninggal", "lukaLuka", "hilang"] },
  { id: "sebaran", fields: ["desaTerdampak", "dusunTerdampak", "kecamatanTerdampak"] },
  { id: "intensitas", fields: ["tinggiAirCm"], appliesTo: (hazard) => hazard === "banjir" || hazard === "banjir_bandang" },
];

function completenessOf(fields: Partial<Record<ImpactField, ImpactValue>>, hazard: string): number {
  const groups = CORE_GROUPS.filter((group) => !group.appliesTo || group.appliesTo(hazard));
  const filled = groups.filter((group) => group.fields.some((field) => fields[field] && fields[field]?.basis !== "TIDAK_ADA")).length;
  return Math.round((filled / groups.length) * 100) / 100;
}

function assemble(candidates: ImpactCandidate[], options: BuildImpactOptions): ImpactAssessment {
  const freshWindowHours = options.freshWindowHours ?? DEFAULT_FRESH_WINDOW_HOURS;
  const corrections = options.corrections ?? [];
  // Kandidat mentah disimpan apa adanya; koreksi selalu diterapkan ulang di atasnya (idempoten, nilai sumber tidak hilang).
  const effective = corrections.length > 0 ? applyCorrectionsToCandidates(candidates, corrections) : candidates;
  const fusion = fuseImpact(effective, {
    nowMs: options.nowMs,
    freshWindowHours,
    isAggregateScope: options.isAggregateScope,
  });
  const derivation = deriveImpact({
    fields: fusion.fields,
    hazard: options.hazard,
    nowMs: options.nowMs,
    freshWindowHours,
    ratios: options.ratios,
    exposure: options.exposure,
  });
  if (corrections.length > 0) dropRejectedDerived(derivation.derived, corrections);
  const fields = { ...derivation.derived, ...fusion.fields };
  if (corrections.length > 0) annotateVerification(fields, corrections);
  const completeness = completenessOf(fields, options.hazard);
  return {
    incidentId: options.incidentId,
    fields,
    history: fusion.history,
    headline: headlineOf(fields, completeness),
    completeness,
    conflicts: fusion.conflicts,
    peaks: fusion.peaks,
    candidates: candidates.slice(-MAX_STORED_CANDIDATES),
    notes: derivation.notes,
    computedAt: new Date(options.nowMs).toISOString(),
    uncalibrated: derivation.uncalibrated,
    ...(derivation.uncertaintyDrivers.length > 0 ? { uncertaintyDrivers: derivation.uncertaintyDrivers } : {}),
    ...(corrections.length > 0 ? { corrections: correctionViews(corrections) } : {}),
  };
}

/** Membangun penilaian dari satu atau lebih sumber (teks dan/atau terstruktur). */
export function buildImpactAssessment(sources: readonly ImpactSourceInput[], options: BuildImpactOptions): ImpactAssessment {
  const candidates: ImpactCandidate[] = [];
  for (const source of sources) {
    candidates.push(...candidatesFromStructured(source), ...candidatesFromText(source, options.hazard));
  }
  return assemble(candidates, options);
}

/** Penilaian dari kandidat angka mentah (mis. dipulihkan dari snapshot tersimpan); koreksi tersimpan ikut diterapkan. */
export function assessFromCandidates(candidates: readonly ImpactCandidate[], options: BuildImpactOptions): ImpactAssessment {
  return assemble([...candidates], options);
}

/** Menggabungkan ulang penilaian beberapa anggota klaster (fusi eksak atas seluruh angka sumber). */
export function mergeImpactAssessments(
  assessments: ReadonlyArray<ImpactAssessment | undefined>,
  options: BuildImpactOptions
): ImpactAssessment {
  const candidates: ImpactCandidate[] = [];
  for (const assessment of assessments) if (assessment?.candidates) candidates.push(...assessment.candidates);
  return assemble(candidates, options);
}

/** Angka tambahan dari model fisik (MODEL) hanya bila tidak ada angka warga terdampak yang diukur. */
export function withModelEstimate(
  assessment: ImpactAssessment,
  model: { affectedLow: number; affectedHigh: number; asOf: string; label: string }
): ImpactAssessment {
  const existing = assessment.fields.jiwaTerdampak;
  if (existing && existing.basis !== "MODEL") return assessment;
  const value: ImpactValue = {
    min: model.affectedLow,
    max: model.affectedHigh,
    unit: "jiwa",
    basis: "MODEL",
    confidence: BASE_CONFIDENCE.MODEL,
    asOf: model.asOf,
    phase: "TAK_DIKETAHUI",
    scope: null,
    evidence: [],
    qualifier: "rentang",
    assumption: model.label,
  };
  const fields = { ...assessment.fields, jiwaTerdampak: value };
  return { ...assessment, fields, headline: headlineOf(fields, assessment.completeness) };
}

export interface LegacyImpactFields {
  affected: number;
  affectedLow: number;
  affectedHigh: number;
  displaced: number;
  damagedHouses?: number;
  submergedHouses?: number | null;
  waterLevelCm?: number | null;
  vulnerable: { lansia: number; balita: number; ibuHamil: number; disabilitas: number };
}

function measuredMid(value: ImpactValue | undefined): number | null {
  if (!value || value.basis === "MODEL" || value.basis === "TIDAK_ADA") return null;
  return Math.round((value.min + value.max) / 2);
}

/** Memetakan headline/bidang ke kolom lama `IncidentRecord` (kompatibel mundur; tanpa kepadatan generik). */
export function legacyImpactFields(assessment: ImpactAssessment): LegacyImpactFields {
  const headline = assessment.headline;
  const hasPeople = headline.basis !== "TIDAK_ADA";
  const affected = hasPeople ? (headline.affectedBest ?? Math.round((headline.affectedLow + headline.affectedHigh) / 2)) : 0;
  const displaced = measuredMid(assessment.fields.mengungsiJiwa) ?? 0;
  const damaged = (["rumahRusak", "rumahRusakRingan", "rumahRusakSedang", "rumahRusakBerat", "rumahHanyut"] as const)
    .map((field) => measuredMid(assessment.fields[field]))
    .filter((n): n is number => n !== null);
  const submerged = measuredMid(assessment.fields.rumahTerendam);
  const height = assessment.fields.tinggiAirCm;
  const vulnerableBase = displaced > 0 ? displaced : affected;
  return {
    affected,
    affectedLow: hasPeople ? headline.affectedLow : 0,
    affectedHigh: hasPeople ? headline.affectedHigh : 0,
    displaced,
    ...(damaged.length > 0 ? { damagedHouses: damaged.reduce((a, b) => a + b, 0) } : {}),
    ...(submerged !== null ? { submergedHouses: submerged } : {}),
    ...(height && height.basis !== "MODEL" ? { waterLevelCm: height.max } : {}),
    vulnerable: {
      lansia: Math.round(vulnerableBase * 0.12),
      balita: Math.round(vulnerableBase * 0.08),
      ibuHamil: Math.round(vulnerableBase * 0.02),
      disabilitas: Math.round(vulnerableBase * 0.03),
    },
  };
}
