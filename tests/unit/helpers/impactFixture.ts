/**
 * Pembantu tes N25-8: membangun `ImpactAssessment` sintetis dari spesifikasi ringkas (tanpa jaringan, tanpa nama orang).
 */
import {
  IMPACT_FIELD_UNIT,
  type ImpactAssessment,
  type ImpactBasis,
  type ImpactField,
  type ImpactPhase,
  type ImpactValue,
} from "@/lib/live/impact/impactTypes";

export const FIXTURE_NOW_ISO = "2026-12-13T06:00:00.000Z";
export const FIXTURE_NOW_MS = Date.parse(FIXTURE_NOW_ISO);

export interface FieldSpec {
  min: number;
  max?: number;
  basis?: ImpactBasis;
  phase?: ImpactPhase;
  confidence?: number;
  sourceName?: string;
}

export function makeValue(field: ImpactField, spec: FieldSpec): ImpactValue {
  const basis = spec.basis ?? "DILAPORKAN";
  return {
    min: spec.min,
    max: spec.max ?? spec.min,
    unit: IMPACT_FIELD_UNIT[field],
    basis,
    confidence: spec.confidence ?? (basis === "RESMI" ? 0.95 : basis === "DILAPORKAN" ? 0.6 : 0.3),
    asOf: FIXTURE_NOW_ISO,
    phase: spec.phase ?? "TAK_DIKETAHUI",
    scope: null,
    evidence: [
      {
        sourceId: `src_${field}`,
        sourceName: spec.sourceName ?? "Media nasional (fixture)",
        span: `fixture ${field}`,
        kind: basis === "TURUNAN" ? "turunan" : "kutipan-langsung",
      },
    ],
    ...(basis === "TURUNAN" || basis === "MODEL" ? { assumption: "turunan uji" } : {}),
  };
}

export function makeAssessment(
  incidentId: string,
  fields: Partial<Record<ImpactField, FieldSpec>>,
  extra: { completeness?: number; conflicts?: ImpactAssessment["conflicts"] } = {}
): ImpactAssessment {
  const built: Partial<Record<ImpactField, ImpactValue>> = {};
  for (const [key, spec] of Object.entries(fields) as Array<[ImpactField, FieldSpec]>) {
    built[key] = makeValue(key, spec);
  }
  const keys = Object.keys(built) as ImpactField[];
  const best = keys.length ? built[keys[0]!]! : undefined;
  return {
    incidentId,
    fields: built,
    history: [],
    headline: {
      affectedLow: best?.min ?? 0,
      affectedHigh: best?.max ?? 0,
      affectedBest: best ? (best.min + best.max) / 2 : null,
      basis: best?.basis ?? "TIDAK_ADA",
      label: best ? "uji" : "Belum ada angka dampak",
    },
    completeness: extra.completeness ?? Math.min(1, keys.length / 5),
    conflicts: extra.conflicts ?? [],
    uncalibrated: true,
  };
}
