/**
 * N25-5 - penyambung `ImpactAssessment` ke `IncidentRecord` (sisi server). Menggantikan rumus kepadatan generik
 * (`estimatePreliminaryLiveImpact`) pada jalur berita, koordinator, relawan, OSINT, dan BNPB Geoportal; rumus itu
 * dipertahankan HANYA untuk sumber model-fisik (gempa/gunung api/nowcast) yang memberi label MODEL.
 *
 * Penilaian Dampak adalah INTERNAL MDMC (usulan): tidak pernah menyalin atau menyamar sebagai Status Resmi.
 */
import { loadCalibration, ratiosForHazard } from "@/lib/live/exposure/calibrationRatios";
import { createExposureLookup } from "@/lib/live/exposure/exposureEstimate";
import { loadExposureIndex } from "@/lib/live/exposure/exposureLoader";
import type { ExposureLookup } from "@/lib/live/exposure/exposureTypes";
import { findRegencyMentions } from "@/lib/live/regencyGazetteer";
import { INDONESIA_38_PROVINCES } from "@/lib/live/indonesiaGeocoder";
import { getFreshnessWindowHours } from "@/lib/live/lifecycleEngine";
import {
  buildImpactAssessment,
  legacyImpactFields,
  mergeImpactAssessments,
  type BuildImpactOptions,
  type ImpactSourceInput,
  type StructuredImpactItem,
} from "@/lib/live/impact/impactAssessment";
import type { ImpactAssessment, ImpactCorrection, ImpactSourceTier } from "@/lib/live/impact/impactTypes";
import type { IncidentRecord } from "@/lib/types/incident";

const PROVINCES_LOWER: ReadonlySet<string> = new Set(INDONESIA_38_PROVINCES.map((name) => name.toLowerCase()));

/** Lokasi tingkat wilayah luas (kabupaten/kota/provinsi): bagian + agregat tidak dijumlahkan. */
export function isAggregateScope(scope: string): boolean {
  const lower = scope.trim().toLowerCase();
  if (PROVINCES_LOWER.has(lower)) return true;
  if (/^(?:kota|kabupaten|kab\.?|provinsi)\s/.test(lower)) return true;
  return findRegencyMentions(scope).length > 0;
}

export function freshWindowForHazard(hazard: IncidentRecord["hazard"]): number {
  return getFreshnessWindowHours({
    hazard,
    title: "",
    summary: "",
    officialStatus: null,
    severity: "waspada",
  });
}

/**
 * Data paparan untuk wilayah insiden (N25-6): kabupaten/kota pertama pada `kabupatenNames` yang punya data paparan.
 * Tanpa `data/exposure/exposure.json` atau wilayahnya tidak ada => `undefined` (turunan memakai konstanta ASUMSI).
 */
export function exposureLookupFor(
  incident: Pick<IncidentRecord, "kabupatenNames" | "kalurahanNames">
): ExposureLookup | undefined {
  const index = loadExposureIndex();
  if (!index) return undefined;
  for (const name of incident.kabupatenNames ?? []) {
    for (const mention of findRegencyMentions(name)) {
      if (index.byRegency.has(mention.regency.kode)) {
        return createExposureLookup(index, {
          regencyKode: mention.regency.kode,
          regencyName: mention.regency.nama,
          kelurahanNames: incident.kalurahanNames ?? [],
        });
      }
    }
  }
  return undefined;
}

export function impactOptions(
  incident: Pick<IncidentRecord, "id" | "hazard"> & Partial<Pick<IncidentRecord, "kabupatenNames" | "kalurahanNames">>,
  nowMs: number,
  overrides: Partial<BuildImpactOptions> = {}
): BuildImpactOptions {
  const exposure = exposureLookupFor({
    kabupatenNames: incident.kabupatenNames ?? [],
    kalurahanNames: incident.kalurahanNames ?? [],
  });
  return {
    incidentId: incident.id,
    hazard: incident.hazard,
    nowMs,
    freshWindowHours: freshWindowForHazard(incident.hazard),
    ratios: ratiosForHazard(loadCalibration().calibration, incident.hazard),
    ...(exposure ? { exposure } : {}),
    isAggregateScope,
    ...overrides,
  };
}

/** Menempelkan penilaian dan mengisi kolom lama (`affected*`, `displaced`, rumah, tinggi air) dari headline. */
export function applyImpactAssessment(incident: IncidentRecord, assessment: ImpactAssessment): IncidentRecord {
  const legacy = legacyImpactFields(assessment);
  return {
    ...incident,
    impactAssessment: assessment,
    affected: legacy.affected,
    affectedLow: legacy.affectedLow,
    affectedHigh: legacy.affectedHigh,
    displaced: legacy.displaced,
    vulnerable: legacy.vulnerable,
    ...(legacy.damagedHouses !== undefined ? { damagedHouses: legacy.damagedHouses } : {}),
    ...(legacy.submergedHouses !== undefined ? { submergedHouses: legacy.submergedHouses } : {}),
    ...(legacy.waterLevelCm !== undefined ? { waterLevelCm: legacy.waterLevelCm } : {}),
  };
}

export interface TextImpactInput {
  tier: ImpactSourceTier;
  text: string;
  sourceId?: string;
  reliability?: number;
}

/** Penilaian dari teks satu insiden (judul + isi). Bila tidak ada angka, hasilnya `TIDAK_ADA` (affected = 0). */
export function attachTextImpact(incident: IncidentRecord, input: TextImpactInput, nowMs: number): IncidentRecord {
  const source: ImpactSourceInput = {
    sourceId: input.sourceId ?? incident.id,
    sourceName: incident.sourceName,
    ...(incident.sourceUrl ? { url: incident.sourceUrl } : {}),
    tier: input.tier,
    publishedAt: incident.occurredAt,
    text: input.text,
    ...(input.reliability !== undefined ? { reliability: input.reliability } : {}),
  };
  return applyImpactAssessment(incident, buildImpactAssessment([source], impactOptions(incident, nowMs)));
}

/** Penilaian dari angka terstruktur umpan resmi (atribut ArcGIS BNPB dsb.): satu-satunya jalur basis `RESMI` otomatis. */
export function attachStructuredImpact(
  incident: IncidentRecord,
  structured: StructuredImpactItem[],
  nowMs: number
): IncidentRecord {
  const source: ImpactSourceInput = {
    sourceId: incident.id,
    sourceName: incident.sourceName,
    ...(incident.sourceUrl ? { url: incident.sourceUrl } : {}),
    tier: "RESMI",
    publishedAt: incident.occurredAt,
    structured,
  };
  return applyImpactAssessment(incident, buildImpactAssessment([source], impactOptions(incident, nowMs)));
}

/**
 * Menerapkan koreksi koordinator tersimpan (N25-7) pada insiden yang sudah memiliki penilaian. Insiden tanpa penilaian
 * (mis. gempa berbasis model fisik) tidak diubah: kolom lama dampaknya bukan berasal dari `ImpactAssessment`.
 */
export function applyStoredCorrections(
  incident: IncidentRecord,
  corrections: readonly ImpactCorrection[] | undefined,
  nowMs: number
): IncidentRecord {
  if (!corrections || corrections.length === 0 || !incident.impactAssessment) return incident;
  const assessment = mergeImpactAssessments([incident.impactAssessment], { ...impactOptions(incident, nowMs), corrections });
  return applyImpactAssessment(incident, assessment);
}

/** Menambahkan angka terstruktur tingkat TERVERIFIKASI (mis. hasil ground check relawan) ke penilaian yang ada. */
export function attachVerifiedStructuredImpact(
  incident: IncidentRecord,
  structured: StructuredImpactItem[],
  source: { sourceId: string; sourceName: string },
  nowMs: number
): IncidentRecord {
  if (structured.length === 0) return incident;
  const options = impactOptions(incident, nowMs);
  const built = buildImpactAssessment(
    [{ ...source, tier: "TERVERIFIKASI", publishedAt: new Date(nowMs).toISOString(), structured }],
    options
  );
  return applyImpactAssessment(incident, mergeImpactAssessments([incident.impactAssessment, built], options));
}

/** Waktu acuan penggabungan ulang: `computedAt` terbaru anggota (deterministik), bukan jam sistem. */
function referenceNowMs(assessments: ReadonlyArray<ImpactAssessment | undefined>): number {
  let latest = 0;
  for (const assessment of assessments) {
    latest = Math.max(latest, Date.parse(assessment?.computedAt ?? "") || 0);
    for (const candidate of assessment?.candidates ?? []) latest = Math.max(latest, Date.parse(candidate.asOf) || 0);
  }
  return latest;
}

/** Fusi ulang penilaian anggota klaster ke insiden primer. Tanpa angka pada anggota mana pun, insiden tidak diubah. */
export function mergeIncidentImpacts(
  primary: IncidentRecord,
  members: ReadonlyArray<IncidentRecord>,
  nowMs?: number
): IncidentRecord {
  const assessments = members.map((member) => member.impactAssessment);
  if (assessments.every((assessment) => !assessment || (assessment.candidates ?? []).length === 0)) return primary;
  const when = nowMs ?? referenceNowMs(assessments);
  return applyImpactAssessment(primary, mergeImpactAssessments(assessments, impactOptions(primary, when)));
}
