/**
 * N25-5 - turunan berlabel (prompt N25 §3.5). Hanya mengisi bidang yang KOSONG; tidak pernah menimpa angka
 * `RESMI`/`DILAPORKAN`; rantai turunan maksimum 1 tingkat (turunan tidak pernah menjadi masukan turunan lain).
 *
 * Konstanta di sini adalah CADANGAN berlabel ASUMSI (spanduk "BELUM TERKALIBRASI"). Bila data paparan wilayah dan
 * kalibrasi empiris tersedia (N25-6), pemanggil menyuntikkan `ratios` yang menggantikannya.
 */
import { getHazardRates, type HazardType } from "@/lib/engines/impact";
import { BASE_CONFIDENCE, recencyFactor } from "@/lib/live/impact/impactFusion";
import {
  IMPACT_FIELD_UNIT,
  type ImpactEvidence,
  type ImpactField,
  type ImpactValue,
} from "@/lib/live/impact/impactTypes";

export type RatioRange = readonly [number, number];

export interface DerivationRatios {
  /** jiwa per KK. */
  jiwaPerKk: RatioRange;
  /** KK per RT. */
  kkPerRt: RatioRange;
  /** KK per rumah terendam. */
  kkPerRumah: RatioRange;
  /** Pengali laju pengungsian relatif terhadap `getHazardRates` (asumsi, rentang). */
  displacedRateSpread: RatioRange;
  /** Asal konstanta, ditampilkan di antarmuka. */
  origin: "ASUMSI" | "TERKALIBRASI";
  note: string;
}

export const DEFAULT_RATIOS: DerivationRatios = {
  jiwaPerKk: [3.5, 4.5],
  kkPerRt: [25, 60],
  kkPerRumah: [0.8, 1.2],
  displacedRateSpread: [0.5, 1.5],
  origin: "ASUMSI",
  note: "Konstanta asumsi model (BELUM TERKALIBRASI); ganti dengan data paparan wilayah dan kalibrasi riwayat BNPB (docs/DATA-PAPARAN.md).",
};

export interface DerivationInput {
  fields: Partial<Record<ImpactField, ImpactValue>>;
  hazard: string;
  nowMs: number;
  freshWindowHours: number;
  ratios?: DerivationRatios;
}

export interface DerivationResult {
  derived: Partial<Record<ImpactField, ImpactValue>>;
  notes: string[];
  uncalibrated: boolean;
}

function parseMs(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isMeasured(value: ImpactValue | undefined): value is ImpactValue {
  return Boolean(value) && (value?.basis === "RESMI" || value?.basis === "DILAPORKAN");
}

function usableForDerivation(value: ImpactValue): boolean {
  return value.qualifier !== "batas_bawah" && value.qualifier !== "batas_atas" && value.qualifier !== "kata_kasar";
}

function fmt(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100).replace(".", ",");
}

function derive(
  source: ImpactValue,
  sourceField: ImpactField,
  target: ImpactField,
  range: RatioRange,
  cap: number,
  rule: string,
  opts: DerivationInput,
  basis: "TURUNAN" | "MODEL" = "TURUNAN"
): ImpactValue {
  const ageHours = (opts.nowMs - parseMs(source.asOf)) / 3_600_000;
  const confidence = Math.round(Math.min(cap, BASE_CONFIDENCE[basis] * recencyFactor(ageHours, opts.freshWindowHours)) * 100) / 100;
  const evidence: ImpactEvidence[] = [
    {
      sourceId: source.evidence[0]?.sourceId ?? "turunan",
      sourceName: source.evidence[0]?.sourceName ?? "turunan",
      span: `${rule}: ${fmt(source.min)}${source.min === source.max ? "" : `-${fmt(source.max)}`} ${sourceField} x ${fmt(range[0])}-${fmt(range[1])}`.slice(0, 200),
      kind: "turunan",
    },
  ];
  return {
    min: Math.floor(source.min * range[0]),
    max: Math.ceil(source.max * range[1]),
    unit: IMPACT_FIELD_UNIT[target],
    basis,
    confidence,
    asOf: source.asOf,
    phase: source.phase,
    scope: source.scope,
    evidence,
    derivedFrom: [sourceField, rule],
    qualifier: "rentang",
    assumption: rule,
  };
}

/** Kelas kerusakan indikatif dari tinggi air (bukan penilaian resmi; hanya urutan prioritas kaji cepat). */
export function indicativeDamageClass(heightCm: number): string {
  if (heightCm < 30) return "ringan";
  if (heightCm <= 100) return "sedang";
  return "berat";
}

export function deriveImpact(input: DerivationInput): DerivationResult {
  const ratios = input.ratios ?? DEFAULT_RATIOS;
  const f = input.fields;
  const derived: Partial<Record<ImpactField, ImpactValue>> = {};
  const notes: string[] = [];
  const empty = (field: ImpactField): boolean => f[field] === undefined;

  const kk = f.kkTerdampak;
  if (empty("jiwaTerdampak") && isMeasured(kk) && usableForDerivation(kk)) {
    derived.jiwaTerdampak = derive(
      kk,
      "kkTerdampak",
      "jiwaTerdampak",
      ratios.jiwaPerKk,
      0.5,
      `KK x jiwa/KK ${fmt(ratios.jiwaPerKk[0])}-${fmt(ratios.jiwaPerKk[1])} (${ratios.origin})`,
      input
    );
  }

  const rt = f.rtTerdampak;
  const peopleMeasured = isMeasured(f.jiwaTerdampak) || isMeasured(f.mengungsiJiwa) || isMeasured(f.mengungsiKk);
  if (empty("kkTerdampak") && isMeasured(rt) && usableForDerivation(rt) && !peopleMeasured) {
    derived.kkTerdampak = derive(
      rt,
      "rtTerdampak",
      "kkTerdampak",
      ratios.kkPerRt,
      0.3,
      `RT x KK/RT ${fmt(ratios.kkPerRt[0])}-${fmt(ratios.kkPerRt[1])} (${ratios.origin}; RT per kelurahan tidak diketahui)`,
      input
    );
  } else if (empty("kkTerdampak") && isMeasured(f.rumahTerendam) && usableForDerivation(f.rumahTerendam) && !peopleMeasured) {
    derived.kkTerdampak = derive(
      f.rumahTerendam,
      "rumahTerendam",
      "kkTerdampak",
      ratios.kkPerRumah,
      0.35,
      `rumah terendam x KK/rumah ${fmt(ratios.kkPerRumah[0])}-${fmt(ratios.kkPerRumah[1])} (${ratios.origin})`,
      input
    );
  }

  const noDisplacementReported = empty("mengungsiJiwa") && empty("mengungsiKk");
  const people = f.jiwaTerdampak;
  if (noDisplacementReported && isMeasured(people) && usableForDerivation(people)) {
    const rate = getHazardRates(input.hazard as HazardType).displacedRate;
    if (rate > 0) {
      const range: RatioRange = [rate * ratios.displacedRateSpread[0], Math.min(1, rate * ratios.displacedRateSpread[1])];
      derived.mengungsiJiwa = derive(
        people,
        "jiwaTerdampak",
        "mengungsiJiwa",
        range,
        0.3,
        `laju pengungsian model ${fmt(Math.round(range[0] * 1000) / 1000)}-${fmt(Math.round(range[1] * 1000) / 1000)} (MODEL, asumsi)`,
        input,
        "MODEL"
      );
    }
  }

  const height = f.tinggiAirCm;
  if (isMeasured(height)) {
    const top = height.max;
    notes.push(
      `Tinggi air hingga ${fmt(top)} cm: kelas kerusakan INDIKATIF ${indicativeDamageClass(top)} (<30 ringan; 30-100 sedang; >100 berat) - untuk urutan prioritas kaji cepat, bukan penilaian resmi.`
    );
  }

  const uncalibrated = Object.values(derived).length > 0 && ratios.origin === "ASUMSI";
  if (uncalibrated) notes.push(`${ratios.note}`);
  return { derived, notes, uncalibrated };
}
