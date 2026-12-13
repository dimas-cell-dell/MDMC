/**
 * N25-8 - kalkulator kebutuhan dasar pengungsi untuk Mode Live (rentang jiwa x standar). Tiga standar Sphere 2018
 * berlabel `BERSUMBER`; seluruh standar lain berlabel `ASUMSI`. Tidak ada angka dari jam/acak; murni fungsi.
 */
import {
  SPHERE_PERSONS_PER_LATRINE,
  SPHERE_SHELTER_SQM_PER_PERSON,
  SPHERE_STANDARD_SOURCE,
  SPHERE_WATER_LITERS_PER_PERSON_PER_DAY,
} from "@/lib/engines/sphereStandards";

export interface PeopleRange {
  min: number;
  max: number;
}

export interface NeedItem {
  key: "air_bersih" | "hunian" | "jamban" | "tenda" | "makanan";
  label: string;
  unit: string;
  min: number;
  max: number;
  basis: "BERSUMBER" | "ASUMSI";
  standard: string;
}

/** Orang per tenda dan porsi per orang per hari: sama dengan mesin kebutuhan Simulasi (ASUMSI, bukan Sphere). */
export const ASSUMED_PERSONS_PER_TENT = 5;
export const ASSUMED_MEALS_PER_PERSON_PER_DAY = 3;

function assertRange(range: PeopleRange): void {
  if (!Number.isFinite(range.min) || !Number.isFinite(range.max) || range.min < 0 || range.max < range.min) {
    throw new Error("Rentang jiwa tidak sah untuk perhitungan kebutuhan.");
  }
}

export function computeBasicNeeds(people: PeopleRange): NeedItem[] {
  assertRange(people);
  const round1 = (n: number): number => Math.round(n * 10) / 10;
  return [
    {
      key: "air_bersih",
      label: "Air bersih",
      unit: "liter/hari",
      min: people.min * SPHERE_WATER_LITERS_PER_PERSON_PER_DAY,
      max: people.max * SPHERE_WATER_LITERS_PER_PERSON_PER_DAY,
      basis: "BERSUMBER",
      standard: `${SPHERE_WATER_LITERS_PER_PERSON_PER_DAY} liter/orang/hari (${SPHERE_STANDARD_SOURCE})`,
    },
    {
      key: "hunian",
      label: "Ruang hunian",
      unit: "m²",
      min: round1(people.min * SPHERE_SHELTER_SQM_PER_PERSON),
      max: round1(people.max * SPHERE_SHELTER_SQM_PER_PERSON),
      basis: "BERSUMBER",
      standard: `${String(SPHERE_SHELTER_SQM_PER_PERSON).replace(".", ",")} m²/orang (${SPHERE_STANDARD_SOURCE})`,
    },
    {
      key: "jamban",
      label: "Jamban",
      unit: "unit",
      min: Math.ceil(people.min / SPHERE_PERSONS_PER_LATRINE),
      max: Math.ceil(people.max / SPHERE_PERSONS_PER_LATRINE),
      basis: "BERSUMBER",
      standard: `1 jamban per ${SPHERE_PERSONS_PER_LATRINE} orang (${SPHERE_STANDARD_SOURCE})`,
    },
    {
      key: "tenda",
      label: "Tenda keluarga",
      unit: "unit",
      min: Math.ceil(people.min / ASSUMED_PERSONS_PER_TENT),
      max: Math.ceil(people.max / ASSUMED_PERSONS_PER_TENT),
      basis: "ASUMSI",
      standard: `${ASSUMED_PERSONS_PER_TENT} orang per tenda (asumsi mesin kebutuhan MDMC)`,
    },
    {
      key: "makanan",
      label: "Makanan siap saji",
      unit: "porsi/hari",
      min: people.min * ASSUMED_MEALS_PER_PERSON_PER_DAY,
      max: people.max * ASSUMED_MEALS_PER_PERSON_PER_DAY,
      basis: "ASUMSI",
      standard: `${ASSUMED_MEALS_PER_PERSON_PER_DAY} porsi/orang/hari (asumsi mesin kebutuhan MDMC)`,
    },
  ];
}

export interface VulnerableGroup {
  key: "balita" | "lansia" | "ibuHamil" | "disabilitas";
  label: string;
  min: number;
  max: number;
  basis: "ASUMSI";
  fraction: number;
}

export interface VulnerableFractions {
  balita: number;
  lansia: number;
  ibuHamil: number;
  disabilitas: number;
}

const GROUP_LABEL: Record<keyof VulnerableFractions, string> = {
  balita: "Balita",
  lansia: "Lansia",
  ibuHamil: "Ibu hamil",
  disabilitas: "Penyandang disabilitas",
};

/** Proporsi kelompok rentan (ASUMSI) dengan pelebaran +/- `spread` (mis. 0,5 = +/-50%). */
export function computeVulnerableGroups(
  people: PeopleRange,
  fractions: VulnerableFractions = { balita: 0.08, lansia: 0.12, ibuHamil: 0.02, disabilitas: 0.03 },
  spread = 0.5
): VulnerableGroup[] {
  assertRange(people);
  return (Object.keys(GROUP_LABEL) as Array<keyof VulnerableFractions>).map((key) => ({
    key,
    label: GROUP_LABEL[key],
    min: Math.max(0, Math.floor(people.min * fractions[key] * (1 - spread))),
    max: Math.ceil(people.max * fractions[key] * (1 + spread)),
    basis: "ASUMSI" as const,
    fraction: fractions[key],
  }));
}
