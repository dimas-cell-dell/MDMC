/**
 * N25-5 - fusi multi-sumber (prompt N25 §3.4, keyakinan §3.6). Murni dan deterministik: waktu "sekarang" selalu
 * disuntikkan (`nowMs`), tanpa jaringan.
 *
 * Aturan:
 * 1. Prioritas per bidang: RESMI > TERVERIFIKASI > MEDIA. Yang lebih rendah TIDAK dihapus: bila berbeda > 25% ia dicatat
 *    sebagai pembanding pada `conflicts`.
 * 2. Sumber sama, waktu beda: kondisi SEKARANG = laporan terbaru menurut `asOf`; PUNCAK disimpan terpisah (`peaks`) dan
 *    pada `history`. Dalam satu laporan yang memuat "sempat 32 RT ... tersisa 28 RT", 28 = sekarang, 32 = puncak.
 * 3. Sumber berbeda, nilai berbeda: sumber SETINGKAT yang rentangnya tumpang tindih digabung menjadi rentang gabungan
 *    (dengan `conflicts`); yang terpisah tidak pernah dirata-ratakan (nilai berprioritas tertinggi menang + peringatan).
 * 4. Tidak ada penjumlahan lintas-sumber untuk kejadian yang sama. Penjumlahan hanya antar-LOKASI berbeda dalam satu
 *    sumber dan satu waktu, pada bidang hitungan (bukan `tinggiAirCm`, yang diambil maksimum), dengan nilai berbeda dan
 *    tanpa lokasi tingkat wilayah (kabupaten/provinsi) agar bagian + agregat tidak dijumlahkan.
 */
import {
  IMPACT_FIELD_UNIT,
  IMPACT_FIELDS,
  type ImpactBasis,
  type ImpactCandidate,
  type ImpactConflict,
  type ImpactEvidence,
  type ImpactField,
  type ImpactPhase,
  type ImpactQualifier,
  type ImpactSnapshot,
  type ImpactSourceTier,
  type ImpactValue,
} from "@/lib/live/impact/impactTypes";

export const TIER_RANK: Readonly<Record<ImpactSourceTier, number>> = { RESMI: 3, TERVERIFIKASI: 2, MEDIA: 1 };

/** Dasar keyakinan per tingkat sumber (asumsi model §3.6, bukan fakta). */
export const BASE_CONFIDENCE: Readonly<Record<ImpactSourceTier | "TURUNAN" | "MODEL", number>> = {
  RESMI: 0.95,
  TERVERIFIKASI: 0.8,
  MEDIA: 0.6,
  TURUNAN: 0.4,
  MODEL: 0.2,
};

/** Selisih relatif minimum agar sumber berprioritas rendah dicatat sebagai pembanding. */
export const COMPARATOR_DIFFERENCE = 0.25;
/** Rasio pemisahan jauh: nilai terpisah > 2x tidak pernah digabung. */
export const FAR_APART_RATIO = 2;

const NON_SUMMABLE: ReadonlySet<ImpactField> = new Set<ImpactField>(["tinggiAirCm"]);

export interface FusionOptions {
  nowMs: number;
  freshWindowHours: number;
  /** Apakah nama lokasi berupa wilayah luas (kabupaten/kota/provinsi)? Bagian + agregat tidak dijumlahkan. */
  isAggregateScope?: (scope: string) => boolean;
}

export interface FusionResult {
  fields: Partial<Record<ImpactField, ImpactValue>>;
  peaks: Partial<Record<ImpactField, ImpactValue>>;
  history: ImpactSnapshot[];
  conflicts: ImpactConflict[];
}

/** Peluruhan kesegaran: 1 -> 0,7 pada batas jendela segar, 0,7 -> 0,4 pada 2x jendela, lalu 0,4. */
export function recencyFactor(ageHours: number, windowHours: number): number {
  const window = Math.max(1, windowHours);
  if (!(ageHours > 0)) return 1;
  if (ageHours <= window) return round2(1 - 0.3 * (ageHours / window));
  if (ageHours <= 2 * window) return round2(0.7 - 0.3 * ((ageHours - window) / window));
  return 0.4;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function parseMs(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mid(min: number, max: number): number {
  return (min + max) / 2;
}

function overlaps(aMin: number, aMax: number, bMin: number, bMax: number): boolean {
  return aMin <= bMax && bMin <= aMax;
}

interface SourceValue {
  sourceId: string;
  sourceName: string;
  tier: ImpactSourceTier;
  url?: string;
  min: number;
  max: number;
  asOf: string;
  phase: ImpactPhase;
  scope: string | null;
  qualifier: ImpactQualifier;
  explicitness: number;
  reliability: number;
  items: ImpactCandidate[];
}

function dedupeExact(candidates: readonly ImpactCandidate[]): ImpactCandidate[] {
  const seen = new Set<string>();
  const result: ImpactCandidate[] = [];
  for (const item of candidates) {
    const key = [item.field, item.min, item.max, item.sourceId, item.asOf, item.phase, item.scope ?? ""].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

/** Kondisi "sekarang" satu sumber untuk satu bidang. */
function currentOfSource(items: ImpactCandidate[], field: ImpactField, opts: FusionOptions): SourceValue {
  const latestAsOf = items.reduce((best, item) => (parseMs(item.asOf) > parseMs(best) ? item.asOf : best), items[0].asOf);
  const latest = items.filter((item) => item.asOf === latestAsOf);
  const notPeak = latest.filter((item) => item.phase !== "PUNCAK");
  const chosen = notPeak.length > 0 ? notPeak : latest;
  const head = chosen[0];

  const uniqueValues = new Set(chosen.map((item) => `${item.min}-${item.max}`));
  let min = head.min;
  let max = head.max;
  let qualifier: ImpactQualifier = head.qualifier;
  let scope: string | null = head.scope;
  let phase: ImpactPhase = head.phase;

  if (chosen.length > 1 && uniqueValues.size > 1) {
    if (NON_SUMMABLE.has(field)) {
      const top = chosen.reduce((best, item) => (item.max > best.max ? item : best), head);
      min = top.min;
      max = top.max;
      scope = top.scope;
      qualifier = top.qualifier;
      phase = top.phase;
    } else {
      const scopes = chosen.map((item) => item.scope);
      const distinctScopes = new Set(scopes.filter((s): s is string => s !== null));
      const canSum =
        scopes.every((s) => s !== null) &&
        distinctScopes.size === chosen.length &&
        chosen.every((item) => item.qualifier === "pasti" || item.qualifier === "perkiraan") &&
        !(opts.isAggregateScope && [...distinctScopes].some((s) => opts.isAggregateScope?.(s)));
      if (canSum) {
        min = chosen.reduce((total, item) => total + item.min, 0);
        max = chosen.reduce((total, item) => total + item.max, 0);
        qualifier = "pasti";
        scope = [...distinctScopes].join(" + ");
      } else {
        min = Math.min(...chosen.map((item) => item.min));
        max = Math.max(...chosen.map((item) => item.max));
        qualifier = "rentang";
        scope = null;
      }
    }
  }

  return {
    sourceId: head.sourceId,
    sourceName: head.sourceName,
    tier: head.sourceTier,
    url: head.url,
    min,
    max,
    asOf: latestAsOf,
    phase,
    scope,
    qualifier,
    explicitness: Math.min(...chosen.map((item) => item.explicitness)),
    reliability: head.reliability,
    items: chosen,
  };
}

function evidenceOf(items: readonly ImpactCandidate[]): ImpactEvidence[] {
  const seen = new Set<string>();
  const evidence: ImpactEvidence[] = [];
  for (const item of items) {
    const key = `${item.sourceId}|${item.span}`;
    if (seen.has(key)) continue;
    seen.add(key);
    evidence.push({
      sourceId: item.sourceId,
      sourceName: item.sourceName,
      ...(item.url ? { url: item.url } : {}),
      span: item.span.length <= 200 ? item.span : `${item.span.slice(0, 197)}...`,
      kind: "kutipan-langsung",
    });
    if (evidence.length >= 5) break;
  }
  return evidence;
}

function confidenceOf(value: Pick<SourceValue, "tier" | "reliability" | "asOf" | "explicitness">, opts: FusionOptions, consistency: number): number {
  const ageHours = (opts.nowMs - parseMs(value.asOf)) / 3_600_000;
  const raw =
    BASE_CONFIDENCE[value.tier] *
    value.reliability *
    recencyFactor(ageHours, opts.freshWindowHours) *
    value.explicitness *
    consistency;
  return round2(Math.max(0, Math.min(1, raw)));
}

function toImpactValue(source: SourceValue, field: ImpactField, opts: FusionOptions, consistency: number, combined?: { min: number; max: number }): ImpactValue {
  const basis: ImpactBasis = source.tier === "RESMI" ? "RESMI" : "DILAPORKAN";
  return {
    min: combined ? combined.min : source.min,
    max: combined ? combined.max : source.max,
    unit: IMPACT_FIELD_UNIT[field],
    basis,
    confidence: confidenceOf(source, opts, consistency),
    asOf: source.asOf,
    phase: source.phase,
    scope: source.scope,
    evidence: evidenceOf(source.items),
    qualifier: combined && (combined.min !== source.min || combined.max !== source.max) ? "rentang" : source.qualifier,
  };
}

function rankSources(sources: SourceValue[]): SourceValue[] {
  return [...sources].sort(
    (a, b) =>
      TIER_RANK[b.tier] - TIER_RANK[a.tier] ||
      b.reliability * b.explicitness - a.reliability * a.explicitness ||
      parseMs(b.asOf) - parseMs(a.asOf) ||
      a.sourceId.localeCompare(b.sourceId)
  );
}

function fuseField(field: ImpactField, items: ImpactCandidate[], opts: FusionOptions) {
  const bySource = new Map<string, ImpactCandidate[]>();
  for (const item of items) {
    const list = bySource.get(item.sourceId) ?? [];
    list.push(item);
    bySource.set(item.sourceId, list);
  }
  const sources = rankSources([...bySource.values()].map((group) => currentOfSource(group, field, opts)));
  const primary = sources[0];
  const conflicts: ImpactConflict[] = [];
  let combined: { min: number; max: number } | undefined;

  for (const other of sources.slice(1)) {
    const primaryMid = mid(primary.min, primary.max);
    const otherMid = mid(other.min, other.max);
    const sameValue = other.min === primary.min && other.max === primary.max;
    if (sameValue) continue;
    const relative = Math.abs(otherMid - primaryMid) / Math.max(1, Math.max(primaryMid, otherMid));
    if (relative <= COMPARATOR_DIFFERENCE) continue;
    const bothOverlap = overlaps(primary.min, primary.max, other.min, other.max);
    const ratio = Math.max(primaryMid, otherMid) / Math.max(1, Math.min(primaryMid, otherMid));
    let note: string;
    if (other.tier === primary.tier && bothOverlap) {
      const base = combined ?? { min: primary.min, max: primary.max };
      combined = { min: Math.min(base.min, other.min), max: Math.max(base.max, other.max) };
      note = "Angka berbeda antar-sumber setingkat; rentang gabungan dipakai (tidak dirata-ratakan).";
    } else if (ratio > FAR_APART_RATIO) {
      note = "Angka bertentangan antar-sumber (selisih > 2x); nilai sumber berprioritas tertinggi dipakai, tidak dirata-ratakan.";
    } else {
      note = "Sumber berprioritas lebih rendah melaporkan angka berbeda (> 25%); ditampilkan sebagai pembanding.";
    }
    conflicts.push({
      field,
      values: [primary, other].map((s) => ({
        min: s.min,
        max: s.max,
        basis: s.tier === "RESMI" ? ("RESMI" as const) : ("DILAPORKAN" as const),
        sourceName: s.sourceName,
      })),
      note,
    });
  }

  const consistency = conflicts.length > 0 ? 0.75 : 1;
  const value = toImpactValue(primary, field, opts, consistency, combined);
  return { value, conflicts, sources };
}

function peakOf(field: ImpactField, items: ImpactCandidate[], current: ImpactValue, opts: FusionOptions): ImpactValue | null {
  let best: ImpactCandidate | null = null;
  for (const item of items) {
    if (!best || item.max > best.max || (item.max === best.max && TIER_RANK[item.sourceTier] > TIER_RANK[best.sourceTier])) best = item;
  }
  if (!best) return null;
  const isPeakLabelled = best.phase === "PUNCAK";
  const exceedsCurrent = best.max > current.max;
  if (!(exceedsCurrent || (isPeakLabelled && current.phase !== "PUNCAK" && (best.min !== current.min || best.max !== current.max)))) return null;
  const source: SourceValue = {
    sourceId: best.sourceId,
    sourceName: best.sourceName,
    tier: best.sourceTier,
    url: best.url,
    min: best.min,
    max: best.max,
    asOf: best.asOf,
    phase: "PUNCAK",
    scope: best.scope,
    qualifier: best.qualifier,
    explicitness: best.explicitness,
    reliability: best.reliability,
    items: [best],
  };
  return toImpactValue(source, field, opts, 1);
}

function snapshotsOf(candidates: readonly ImpactCandidate[], opts: FusionOptions): ImpactSnapshot[] {
  const groups = new Map<string, ImpactCandidate[]>();
  for (const item of candidates) {
    const key = `${item.asOf}|${item.phase}`;
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  const snapshots: ImpactSnapshot[] = [];
  for (const [key, group] of groups) {
    const [asOf, phase] = key.split("|") as [string, ImpactPhase];
    const fields: Partial<Record<ImpactField, ImpactValue>> = {};
    for (const field of IMPACT_FIELDS) {
      const ofField = group.filter((item) => item.field === field);
      if (ofField.length === 0) continue;
      const top = [...ofField].sort((a, b) => TIER_RANK[b.sourceTier] - TIER_RANK[a.sourceTier] || b.max - a.max)[0];
      fields[field] = toImpactValue(
        {
          sourceId: top.sourceId,
          sourceName: top.sourceName,
          tier: top.sourceTier,
          url: top.url,
          min: top.min,
          max: top.max,
          asOf: top.asOf,
          phase: top.phase,
          scope: top.scope,
          qualifier: top.qualifier,
          explicitness: top.explicitness,
          reliability: top.reliability,
          items: [top],
        },
        field,
        opts,
        1
      );
    }
    snapshots.push({ asOf, phase, fields });
  }
  const phaseOrder: Record<ImpactPhase, number> = { MENINGKAT: 0, PUNCAK: 1, SURUT: 2, PULIH: 3, TAK_DIKETAHUI: 4 };
  return snapshots
    .sort((a, b) => parseMs(a.asOf) - parseMs(b.asOf) || phaseOrder[a.phase] - phaseOrder[b.phase])
    .slice(-12);
}

export function fuseImpact(candidates: readonly ImpactCandidate[], opts: FusionOptions): FusionResult {
  const unique = dedupeExact(candidates);
  const fields: Partial<Record<ImpactField, ImpactValue>> = {};
  const peaks: Partial<Record<ImpactField, ImpactValue>> = {};
  const conflicts: ImpactConflict[] = [];
  for (const field of IMPACT_FIELDS) {
    const ofField = unique.filter((item) => item.field === field);
    if (ofField.length === 0) continue;
    const fused = fuseField(field, ofField, opts);
    fields[field] = fused.value;
    conflicts.push(...fused.conflicts);
    const peak = peakOf(field, ofField, fused.value, opts);
    if (peak) peaks[field] = peak;
  }
  return { fields, peaks, history: snapshotsOf(unique, opts), conflicts };
}
