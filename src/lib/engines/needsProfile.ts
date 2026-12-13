import { asc } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { aumAssets, orgUnits } from "@/db/schema";
import type { LiveCapacityOverlay } from "@/lib/resources/overlay";
import {
  SPHERE_PERSONS_PER_LATRINE,
  SPHERE_SHELTER_SQM_PER_PERSON,
  SPHERE_WATER_LITERS_PER_PERSON_PER_DAY,
} from "@/lib/engines/sphereStandards";
import {
  buildRange,
  getGempaDisplacedRateByMmi,
  getHazardRates,
  type HazardType,
} from "./impact";

export const ALL_HAZARD_TYPES: readonly HazardType[] = [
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
] as const;

export type HazardCategory =
  | "geologi"
  | "hidrometeorologi_basah"
  | "hidrometeorologi_kering";

export interface HazardProfileMeta {
  hazardType: HazardType;
  label: string;
  category: HazardCategory;
  shortDesc: string;
  displacedRateLabel: string;
  injuryRateLabel: string;
  generalVolunteerRule: string;
  sarRule: string;
  rubberBoatRule: string;
  ambulanceRule: string;
  doctorRule: string;
  nurseRule: string;
  heavyEquipmentRule: string;
  specialEquipmentRule: string;
  operationDays: number;
  primarySources: string;
  dataStatus: "SIMULASI";
}

export const HAZARD_PROFILE_META: Record<HazardType, HazardProfileMeta> = {
  banjir: {
    hazardType: "banjir",
    label: "Banjir Sungai & Genangan",
    category: "hidrometeorologi_basah",
    shortDesc: "Genangan DAS/permukiman (butuh perahu karet, pompa air & SAR air)",
    displacedRateLabel: "0,142",
    injuryRateLabel: "0,002",
    generalVolunteerRule: "1 / 10 pengungsi",
    sarRule: "perahu karet × 3",
    rubberBoatRule: "pengungsi / 150",
    ambulanceRule: "terdampak / 1.500 (min 1)",
    doctorRule: "pengungsi / 120",
    nurseRule: "pengungsi / 50",
    heavyEquipmentRule: "0",
    specialEquipmentRule: "Perahu karet (pengungsi/150), pompa air",
    operationDays: 3,
    primarySources: "BMKG Nowcast, BPBD, ANTARA, PetaBencana",
    dataStatus: "SIMULASI",
  },
  banjir_bandang: {
    hazardType: "banjir_bandang",
    label: "Banjir Bandang",
    category: "hidrometeorologi_basah",
    shortDesc: "Aliran deras hulu–lembah membawa lumpur & kayu (SAR deras, alat berat & gergaji mesin)",
    displacedRateLabel: "0,45",
    injuryRateLabel: "0,015",
    generalVolunteerRule: "1 / 8 pengungsi",
    sarRule: "18 / titik",
    rubberBoatRule: "pengungsi / 250",
    ambulanceRule: "luka / 8 (min 2)",
    doctorRule: "luka / 25",
    nurseRule: "luka / 10",
    heavyEquipmentRule: "1 / 2 titik",
    specialEquipmentRule: "Alat berat (1/2 titik), perahu karet (pengungsi/250), gergaji mesin",
    operationDays: 7,
    primarySources: "BMKG Nowcast, BNPB, ANTARA, Google News RSS",
    dataStatus: "SIMULASI",
  },
  lahar_dingin: {
    hazardType: "lahar_dingin",
    label: "Banjir Lahar Dingin",
    category: "hidrometeorologi_basah",
    shortDesc: "Aliran sedimen vulkanik sungai Merapi (butuh SAR aliran, alat berat & masker abu)",
    displacedRateLabel: "0,30",
    injuryRateLabel: "0,004",
    generalVolunteerRule: "1 / 10 pengungsi",
    sarRule: "12 / titik aliran",
    rubberBoatRule: "0",
    ambulanceRule: "luka / 10 (min 2)",
    doctorRule: "pengungsi / 120 + luka / 50",
    nurseRule: "pengungsi / 50",
    heavyEquipmentRule: "1 per 2 km aliran",
    specialEquipmentRule: "Alat berat (1/2 km aliran), masker abu",
    operationDays: 7,
    primarySources: "BPPTKG, MAGMA, BPBD DIY, ANTARA Jogja",
    dataStatus: "SIMULASI",
  },
  longsor: {
    hazardType: "longsor",
    label: "Tanah Longsor",
    category: "hidrometeorologi_basah",
    shortDesc: "Gerakan tanah/tebing (luka berat tinggi, SAR vertikal, extrication kit & alat berat)",
    displacedRateLabel: "0,50",
    injuryRateLabel: "0,020",
    generalVolunteerRule: "1 / 8 pengungsi",
    sarRule: "20 / titik longsor",
    rubberBoatRule: "0",
    ambulanceRule: "luka / 5 (min 2)",
    doctorRule: "luka / 20",
    nurseRule: "luka / 8",
    heavyEquipmentRule: "1 / lokasi",
    specialEquipmentRule: "Alat berat (1/lokasi), extrication kit",
    operationDays: 5,
    primarySources: "MAGMA Gerakan Tanah, BMKG, BPBD, ANTARA",
    dataStatus: "SIMULASI",
  },
  gempa: {
    hazardType: "gempa",
    label: "Gempa Bumi Tektonik",
    category: "geologi",
    shortDesc: "Guncangan tektonik berbasis MMI (USAR bangunan, tenda keluarga & medis trauma)",
    displacedRateLabel: "f(MMI) 0,15–0,60",
    injuryRateLabel: "0,010 (MMI VII)",
    generalVolunteerRule: "1 / 10 pengungsi",
    sarRule: "15 / 1.000 rumah rusak",
    rubberBoatRule: "0",
    ambulanceRule: "luka / 10 (min 2)",
    doctorRule: "luka / 30",
    nurseRule: "luka / 10",
    heavyEquipmentRule: "1 / 500 rumah rusak",
    specialEquipmentRule: "Alat berat (1/500 rumah rusak), tenda keluarga, trauma kit",
    operationDays: 14,
    primarySources: "BMKG autogempa, USGS GeoJSON, GDACS",
    dataStatus: "SIMULASI",
  },
  tsunami: {
    hazardType: "tsunami",
    label: "Tsunami",
    category: "geologi",
    shortDesc: "Gelombang tsunami pesisir (evakuasi masif 85%, SAR pesisir, perahu, alat berat & mobile clinic)",
    displacedRateLabel: "0,85",
    injuryRateLabel: "0,035",
    generalVolunteerRule: "1 / 6 pengungsi",
    sarRule: "25 / sektor pesisir",
    rubberBoatRule: "pengungsi / 120",
    ambulanceRule: "luka / 6 (min 4)",
    doctorRule: "luka / 20",
    nurseRule: "luka / 8",
    heavyEquipmentRule: "1 / 3 km pantai",
    specialEquipmentRule: "Perahu karet (pengungsi/120), alat berat (1/3 km pantai), kantong jenazah, mobile clinic",
    operationDays: 21,
    primarySources: "BMKG TEWS, USGS, GDACS, ReliefWeb",
    dataStatus: "SIMULASI",
  },
  likuifaksi: {
    hazardType: "likuifaksi",
    label: "Likuifaksi Tanah",
    category: "geologi",
    shortDesc: "Peluluhan lapisan pasir jenuh air pascagempa (alat berat, jembatan darurat & rescue tripod)",
    displacedRateLabel: "0,80",
    injuryRateLabel: "0,025",
    generalVolunteerRule: "1 / 8 pengungsi",
    sarRule: "20 / sektor",
    rubberBoatRule: "0",
    ambulanceRule: "luka / 8 (min 3)",
    doctorRule: "luka / 25",
    nurseRule: "luka / 10",
    heavyEquipmentRule: "1 / lokasi",
    specialEquipmentRule: "Alat berat (1/lokasi), jembatan darurat, rescue tripod",
    operationDays: 21,
    primarySources: "BMKG, Badan Geologi/PVMBG, BNPB, ANTARA",
    dataStatus: "SIMULASI",
  },
  erupsi: {
    hazardType: "erupsi",
    label: "Erupsi Gunung Api",
    category: "geologi",
    shortDesc: "Evakuasi massal KRB III (90% mengungsi, masker N95, truk tangki air & kesehatan)",
    displacedRateLabel: "0,90 (KRB)",
    injuryRateLabel: "0,003",
    generalVolunteerRule: "1 / 12 pengungsi",
    sarRule: "10 / sektor",
    rubberBoatRule: "0",
    ambulanceRule: "pengungsi / 1.000 (min 2)",
    doctorRule: "pengungsi / 100",
    nurseRule: "pengungsi / 40",
    heavyEquipmentRule: "0",
    specialEquipmentRule: "Masker N95 (terdampak × 2), truk tangki air, kacamata pelindung",
    operationDays: 30,
    primarySources: "MAGMA Indonesia, BPPTKG, BMKG, ANTARA",
    dataStatus: "SIMULASI",
  },
  cuaca_ekstrem: {
    hazardType: "cuaca_ekstrem",
    label: "Cuaca Ekstrem / Puting Beliung / Siklon",
    category: "hidrometeorologi_basah",
    shortDesc: "Angin kencang, puting beliung & hujan ekstrem (gergaji mesin & terpal atap darurat)",
    displacedRateLabel: "0,05",
    injuryRateLabel: "0,001",
    generalVolunteerRule: "1 / 20 pengungsi",
    sarRule: "4 / titik",
    rubberBoatRule: "0",
    ambulanceRule: "1 / kabupaten",
    doctorRule: "pengungsi / 200",
    nurseRule: "pengungsi / 100",
    heavyEquipmentRule: "0",
    specialEquipmentRule: "Gergaji mesin (1/2 kalurahan), terpal atap darurat",
    operationDays: 2,
    primarySources: "BMKG CAP Nowcast, RainViewer, GDACS, ANTARA",
    dataStatus: "SIMULASI",
  },
  gelombang_ekstrem: {
    hazardType: "gelombang_ekstrem",
    label: "Gelombang Ekstrem & Abrasi",
    category: "hidrometeorologi_basah",
    shortDesc: "Gelombang tinggi & abrasi pesisir selatan (perahu penyelamat 2/sektor & karung pasir/geobag)",
    displacedRateLabel: "0,10",
    injuryRateLabel: "0,002",
    generalVolunteerRule: "1 / 15 pengungsi",
    sarRule: "8 / sektor pantai",
    rubberBoatRule: "2 perahu penyelamat / sektor",
    ambulanceRule: "1 / kabupaten",
    doctorRule: "pengungsi / 150",
    nurseRule: "pengungsi / 60",
    heavyEquipmentRule: "0",
    specialEquipmentRule: "Perahu penyelamat (2/sektor), karung pasir/geobag",
    operationDays: 4,
    primarySources: "BMKG Maritim, BPBD DIY, ANTARA Jogja",
    dataStatus: "SIMULASI",
  },
  kekeringan: {
    hazardType: "kekeringan",
    label: "Kekeringan Ekstrem",
    category: "hidrometeorologi_kering",
    shortDesc: "Defisit air bersih tanpa pengungsian (prioritas truk tangki air 5.000 L & tandon portabel)",
    displacedRateLabel: "0",
    injuryRateLabel: "0",
    generalVolunteerRule: "1 / 200 terdampak",
    sarRule: "0",
    rubberBoatRule: "0",
    ambulanceRule: "0",
    doctorRule: "0",
    nurseRule: "0",
    heavyEquipmentRule: "0",
    specialEquipmentRule: "Truk tangki air 5.000 L (ceil(terdampak × 15 / 5000) trip/hari), tandon portabel",
    operationDays: 30,
    primarySources: "BMKG Iklim, BPBD DIY, ANTARA, Google News RSS",
    dataStatus: "SIMULASI",
  },
  karhutla: {
    hazardType: "karhutla",
    label: "Karhutla & Kabut Asap",
    category: "hidrometeorologi_kering",
    shortDesc: "Kebakaran hutan/lahan & paparan asap ISPA (masker N95, pompa pemadam & oxygen concentrator)",
    displacedRateLabel: "0,08",
    injuryRateLabel: "0,005 (ISPA)",
    generalVolunteerRule: "1 / 50 terdampak",
    sarRule: "12 (tim pemadam & mopping up)",
    rubberBoatRule: "0",
    ambulanceRule: "1 / kabupaten",
    doctorRule: "terdampak / 500",
    nurseRule: "terdampak / 200",
    heavyEquipmentRule: "0",
    specialEquipmentRule: "Masker N95 (terdampak × 2), pompa pemadam portabel, oxygen concentrator (ISPA)",
    operationDays: 14,
    primarySources: "SiPongi+, NASA FIRMS, BMKG, ANTARA, ReliefWeb",
    dataStatus: "SIMULASI",
  },
};

export type NeedGroup =
  | "kompetensi"
  | "spm"
  | "fasilitas"
  | "peralatan"
  | "tenaga_medis";

export type NeedTab = "kompetensi" | "spm" | "fasilitas";

export interface NeedRow {
  key: string;
  label: string;
  group: NeedGroup;
  tab: NeedTab;
  unit: string;
  required: number;
  low: number;
  high: number;
  available: number | null;
  gap: number | null;
  formula: string;
  params: Record<string, number | string>;
  sourceRef: string;
  dataStatus: "SIMULASI" | "BERSUMBER";
}

export interface CapacityUnitRecord {
  id: string;
  name: string;
  kind: "org_unit" | "aum_asset";
  kabupaten: string | null;
  capacityStatus: string;
  capacity: Record<string, number> | null;
}

export interface UnknownUnitInfo {
  id: string;
  name: string;
  kind: "org_unit" | "aum_asset";
  kabupaten: string;
}

export interface CapacityTotals {
  relawan: number;
  sar: number;
  dokter: number;
  perawat: number;
  ambulans: number;
  perahuKaret: number;
  dapurUmum: number;
  posyanTim: number;
  kapasitasPengungsi: number;
  kapasitasPoskor: number;
  alatBerat: number;
}

export interface BackupRegionCapacity {
  kabupaten: string;
  availableVolunteers: number;
  availableSar: number;
  availableMedical: number;
  knownUnitCount: number;
  suggestedContribution: number;
}

export interface SpecialistShortfallItem {
  key: string;
  label: string;
  required: number;
  available: number;
  gap: number;
}

export interface VolunteerMobilizationSummary {
  requiredVolunteers: number;
  availableLocalVolunteers: number;
  generalShortfall: number;
  specialistShortfallTotal: number;
  needFromOtherRegions: number;
  shortfallReason: "cukup" | "defisit_total" | "defisit_kompetensi" | "luar_basis_data_diy";
  affectedKabupaten: string[];
  unknownLocalUnitCount: number;
  specialistShortfalls: SpecialistShortfallItem[];
  backupRegions: BackupRegionCapacity[];
  backupAvailableTotal: number;
  coveredByDiyBackup: number;
  needCrossProvinceEscalation: number;
  recommendationNote: string;
  dataStatus: "SIMULASI";
}

export interface AvailableCapacitySummary {
  kabupatenList: string[];
  knownUnitCount: number;
  unknownUnitCount: number;
  unknownUnits: UnknownUnitInfo[];
  unknownWarning: string | null;
  totals: CapacityTotals;
  backupRegions?: BackupRegionCapacity[];
  dataStatus: "SIMULASI";
}

export interface NeedsProfileInput {
  hazardType: HazardType;
  affectedPeople: number;
  kalurahanCount: number;
  kabupatenList?: readonly string[];
  displacedPeople?: number;
  injuredPeople?: number;
  householdsAffected?: number;
  childrenCount?: number;
  mmi?: number;
  riverLengthKm?: number;
  riverCount?: number;
  sitesCount?: number;
  sarSites?: number;
  scale?: "daerah" | "wilayah" | "nasional";
  capacitySummary?: AvailableCapacitySummary;
}

export interface NeedsProfileResult {
  hazardType: HazardType;
  hazardMeta: HazardProfileMeta;
  inputSummary: {
    affectedPeople: number;
    displacedPeople: number;
    injuredPeople: number;
    householdsAffected: number;
    childrenCount: number;
    kalurahanCount: number;
    kabupatenList: string[];
    scale: "daerah" | "wilayah" | "nasional";
    mmi: number;
    riverLengthKm: number;
    sarSites: number;
    sitesCount: number;
  };
  totals: {
    totalKompetensiRelawan: number;
    relawanUmum: number;
    tenagaMedisTotal: number;
    poskorCount: number;
    posyanCount: number;
    dapurUmumTeams: number;
    waterLitersPerDay: number;
    shelterSqm: number;
    latrinesNeeded: number;
  };
  rows: NeedRow[];
  tabs: {
    kompetensi: NeedRow[];
    spm: NeedRow[];
    fasilitas: NeedRow[];
  };
  capacitySummary: AvailableCapacitySummary | null;
  volunteerMobilization: VolunteerMobilizationSummary;
  unknownWarning: string | null;
  parameterDisclaimer: string;
  dataStatus: "SIMULASI";
  officialStatus: null;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function normalizeKab(kab: string | null | undefined): string {
  return (kab ?? "").trim().toLowerCase();
}

export function aggregateAvailableCapacity(
  units: readonly CapacityUnitRecord[],
  kabupatenFilter?: readonly string[]
): AvailableCapacitySummary {
  const normalizedFilter = (kabupatenFilter ?? [])
    .map((k) => normalizeKab(k))
    .filter((k) => k.length > 0);

  const totals: CapacityTotals = {
    relawan: 0,
    sar: 0,
    dokter: 0,
    perawat: 0,
    ambulans: 0,
    perahuKaret: 0,
    dapurUmum: 0,
    posyanTim: 0,
    kapasitasPengungsi: 0,
    kapasitasPoskor: 0,
    alatBerat: 0,
  };

  let knownUnitCount = 0;
  const unknownUnits: UnknownUnitInfo[] = [];
  const backupMap = new Map<
    string,
    {
      kabupaten: string;
      availableVolunteers: number;
      availableSar: number;
      availableMedical: number;
      knownUnitCount: number;
    }
  >();

  for (const unit of units) {
    const kabNorm = normalizeKab(unit.kabupaten);
    const inTargetRegion =
      normalizedFilter.length === 0 || normalizedFilter.includes(kabNorm);

    if (!inTargetRegion) {
      // Kumpulkan kapasitas unit 'known' di daerah penyangga lain (untuk rekomendasi mobilisasi luar daerah)
      if (unit.capacityStatus === "known" && unit.capacity && unit.kabupaten) {
        const cleanKab = unit.kabupaten.trim();
        const prev = backupMap.get(kabNorm) ?? {
          kabupaten: cleanKab,
          availableVolunteers: 0,
          availableSar: 0,
          availableMedical: 0,
          knownUnitCount: 0,
        };
        const cap = unit.capacity;
        prev.availableVolunteers +=
          Number(cap.relawan ?? 0) + Number(cap.relawanMahasiswa ?? 0);
        prev.availableSar += Number(cap.sar ?? 0);
        prev.availableMedical +=
          Number(cap.dokter ?? 0) + Number(cap.perawat ?? 0);
        prev.knownUnitCount += 1;
        backupMap.set(kabNorm, prev);
      }
      continue;
    }

    // ATURAN MUTLAK (AGENTS.md §4.8): unit berstatus unknown TIDAK PERNAH dihitung sebagai tersedia
    if (unit.capacityStatus !== "known" || !unit.capacity) {
      unknownUnits.push({
        id: unit.id,
        name: unit.name,
        kind: unit.kind,
        kabupaten: unit.kabupaten ?? "-",
      });
      continue;
    }

    knownUnitCount += 1;
    const cap = unit.capacity;
    totals.relawan += Number(cap.relawan ?? 0) + Number(cap.relawanMahasiswa ?? 0);
    totals.sar += Number(cap.sar ?? 0);
    totals.dokter += Number(cap.dokter ?? 0);
    totals.perawat += Number(cap.perawat ?? 0);
    totals.ambulans += Number(cap.ambulans ?? 0);
    totals.perahuKaret += Number(cap.perahuKaret ?? 0);
    totals.dapurUmum += Number(cap.dapurUmum ?? 0);
    totals.posyanTim += Number(cap.posyanTim ?? 0);
    totals.kapasitasPengungsi += Number(cap.kapasitasPengungsi ?? 0);
    totals.kapasitasPoskor += Number(cap.kapasitasPoskor ?? 0);
    totals.alatBerat += Number(cap.alatBerat ?? 0);
  }

  const backupRegions: BackupRegionCapacity[] = Array.from(backupMap.values())
    .filter((b) => b.availableVolunteers > 0)
    .sort(
      (a, b) =>
        b.availableVolunteers - a.availableVolunteers ||
        a.kabupaten.localeCompare(b.kabupaten)
    )
    .map((b) => ({
      ...b,
      suggestedContribution: 0,
    }));

  const unknownUnitCount = unknownUnits.length;
  const unknownWarning =
    unknownUnitCount > 0
      ? `sebagian kapasitas tidak diketahui (${unknownUnitCount} unit)`
      : null;

  return {
    kabupatenList: kabupatenFilter ? [...kabupatenFilter] : [],
    knownUnitCount,
    unknownUnitCount,
    unknownUnits,
    unknownWarning,
    totals,
    backupRegions,
    dataStatus: "SIMULASI",
  };
}

function parseCapacityJson(raw: string | null): Record<string, number> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const num = Number(v);
      if (Number.isFinite(num)) {
        result[k] = num;
      }
    }
    return result;
  } catch {
    return null;
  }
}

/**
 * Memuat kapasitas tersedia. Tanpa `options.overlay` (Mode Simulasi) memakai data seed. Dengan `overlay` (Mode Live,
 * N21-5) kapasitas unit organisasi hanya dari registri sumber daya Live; entri basi/unit tanpa entri = `unknown` dan
 * tidak pernah dihitung tersedia.
 */
export async function loadAvailableCapacityFromDb(
  db: MdisDb,
  kabupatenFilter?: readonly string[],
  options: { overlay?: LiveCapacityOverlay } = {}
): Promise<AvailableCapacitySummary> {
  const [orgs, assets] = await Promise.all([
    db
      .select({
        id: orgUnits.id,
        name: orgUnits.name,
        kabupaten: orgUnits.kabupaten,
        capacityStatus: orgUnits.capacityStatus,
        capacityJson: orgUnits.capacityJson,
      })
      .from(orgUnits)
      .orderBy(asc(orgUnits.id)),
    db
      .select({
        id: aumAssets.id,
        name: aumAssets.name,
        kabupaten: aumAssets.kabupaten,
        capacityStatus: aumAssets.capacityStatus,
        capacityJson: aumAssets.capacityJson,
      })
      .from(aumAssets)
      .orderBy(asc(aumAssets.id)),
  ]);

  const overlay = options.overlay;
  const records: CapacityUnitRecord[] = [
    ...(overlay ? orgs.map((o) => overlay.apply(o)) : orgs).map((o) => ({
      id: o.id,
      name: o.name,
      kind: "org_unit" as const,
      kabupaten: o.kabupaten,
      capacityStatus: o.capacityStatus,
      capacity: o.capacityStatus === "known" ? parseCapacityJson(o.capacityJson) : null,
    })),
    ...(overlay ? assets.map((a) => overlay.applyAsset(a)) : assets).map((a) => ({
      id: a.id,
      name: a.name,
      kind: "aum_asset" as const,
      kabupaten: a.kabupaten,
      capacityStatus: a.capacityStatus,
      capacity: a.capacityStatus === "known" ? parseCapacityJson(a.capacityJson) : null,
    })),
  ];

  return aggregateAvailableCapacity(records, kabupatenFilter);
}

function makeRow(args: {
  key: string;
  label: string;
  group: NeedGroup;
  tab: NeedTab;
  unit: string;
  required: number;
  available: number | null;
  formula: string;
  params: Record<string, number | string>;
  sourceRef: string;
  dataStatus: "SIMULASI" | "BERSUMBER";
  decimals?: number;
}): NeedRow {
  const range = buildRange(args.required, 15, args.decimals ?? 0);
  const gap =
    args.available === null
      ? null
      : Math.max(0, Number((args.required - args.available).toFixed(args.decimals ?? 0)));

  return {
    key: args.key,
    label: args.label,
    group: args.group,
    tab: args.tab,
    unit: args.unit,
    required: range.estimate,
    low: range.low,
    high: range.high,
    available: args.available,
    gap,
    formula: args.formula,
    params: args.params,
    sourceRef: args.sourceRef,
    dataStatus: args.dataStatus,
  };
}

export function computeNeedsProfile(
  input: NeedsProfileInput
): NeedsProfileResult {
  const hazardType = input.hazardType;
  const meta = HAZARD_PROFILE_META[hazardType];
  const affectedPeople = Math.max(0, Math.round(input.affectedPeople));
  const kalurahanCount = Math.max(0, Math.round(input.kalurahanCount));
  const kabupatenList =
    input.kabupatenList && input.kabupatenList.length > 0
      ? [...input.kabupatenList]
      : ["Sleman"];
  const kabupatenCount = Math.max(1, kabupatenList.length);
  const mmi = input.mmi ?? 6;
  const rates = getHazardRates(hazardType, mmi);

  const displacedPeople =
    input.displacedPeople !== undefined
      ? Math.max(0, Math.round(input.displacedPeople))
      : Math.round(affectedPeople * rates.displacedRate);

  const injuredPeople =
    input.injuredPeople !== undefined
      ? Math.max(0, Math.round(input.injuredPeople))
      : rates.injuryRate > 0 && affectedPeople > 0
        ? Math.max(1, Math.round(affectedPeople * rates.injuryRate))
        : 0;

  const householdsAffected =
    input.householdsAffected !== undefined
      ? Math.max(0, Math.round(input.householdsAffected))
      : Math.ceil(affectedPeople / 3.2);

  const childrenCount =
    input.childrenCount !== undefined
      ? Math.max(0, Math.round(input.childrenCount))
      : Math.round(displacedPeople * 0.3);

  const scale: "daerah" | "wilayah" | "nasional" =
    input.scale ?? (kabupatenCount >= 2 ? "wilayah" : "daerah");

  const riverLengthKm =
    input.riverLengthKm !== undefined
      ? Math.max(0, input.riverLengthKm)
      : Math.max(2, kalurahanCount * 2);

  const sitesCount =
    input.sitesCount !== undefined
      ? Math.max(1, Math.round(input.sitesCount))
      : Math.max(1, kalurahanCount);

  const sarSites =
    input.sarSites !== undefined
      ? Math.max(1, Math.round(input.sarSites))
      : hazardType === "lahar_dingin"
        ? Math.max(1, input.riverCount ?? 2)
        : Math.max(1, Math.ceil(kalurahanCount / 2));

  // === Fasilitas inti (PDB2019 hlm. 16, 24, 31) ===
  const poskorCount = affectedPeople > 0 || kalurahanCount > 0 ? 1 : 0;
  const posyanByDisplaced = Math.ceil(displacedPeople / 1000);
  const posyanByKalurahan = Math.ceil(kalurahanCount / 2); // batas maks 2 kalurahan/Posyan (PDB2019 hlm. 31)
  const posyanCount =
    displacedPeople > 0 || kalurahanCount > 0
      ? Math.max(posyanByDisplaced, posyanByKalurahan)
      : 0;

  const dapurUmumTeams =
    displacedPeople > 0 ? Math.max(1, Math.ceil(displacedPeople / 500)) : 0;
  const posKesehatanCount =
    displacedPeople > 0 || injuredPeople > 0 ? Math.max(1, posyanCount) : 0;

  // === Peralatan & tenaga medis berbasis matriks 12 bencana Indonesia (InaRISK BNPB · Fase N12) ===
  let perahuKaret = 0;
  let perahuFormula = "0 unit (tidak diperlukan untuk profil bencana ini)";

  let perahuPenyelamat = 0;
  let perahuPenyelamatFormula = "0 unit (tidak diperlukan untuk profil bencana ini)";

  let sarRequired = 0;
  let sarFormula = "0 orang";

  let ambulansRequired = 0;
  let ambulansFormula = "0 unit";

  let dokterRequired = 0;
  let dokterFormula = "0 orang";

  let perawatRequired = 0;
  let perawatFormula = "0 orang";

  let alatBeratRequired = 0;
  let alatBeratFormula = "0 unit";

  let trukTangkiAirTrips = 0;
  let trukTangkiAirFormula = "0 trip/hari (tidak wajib armada tangki khusus)";

  let maskerN95Required = 0;
  let maskerN95Formula = "0 buah (tidak ada paparan asap/abu dominan)";

  let pompaKarhutlaRequired = 0;
  let pompaKarhutlaFormula = "0 unit (khusus operasi pemadaman karhutla)";

  let oxygenIspaRequired = 0;
  let oxygenIspaFormula = "0 unit (khusus layanan gangguan pernapasan ISPA/abu)";

  let gergajiMesinRequired = 0;
  let gergajiMesinFormula = "0 unit (tidak wajib pembersihan material kayu/pohon)";

  let relawanUmumRequired = 0;
  let relawanUmumFormula = "0 orang";

  switch (hazardType) {
    case "banjir": {
      perahuKaret = displacedPeople > 0 ? Math.max(1, Math.ceil(displacedPeople / 150)) : 0;
      perahuFormula = `ceil(${displacedPeople} pengungsi / 150) = ${perahuKaret} unit`;

      sarRequired = perahuKaret * 3;
      sarFormula = `${perahuKaret} perahu karet × 3 personel = ${sarRequired} orang`;

      ambulansRequired = affectedPeople > 0 ? Math.max(1, Math.ceil(affectedPeople / 1500)) : 0;
      ambulansFormula = `max(1, ceil(${affectedPeople} terdampak / 1.500)) = ${ambulansRequired} unit`;

      dokterRequired = displacedPeople > 0 ? Math.ceil(displacedPeople / 120) : 0;
      dokterFormula = `ceil(${displacedPeople} pengungsi / 120) = ${dokterRequired} dokter`;

      perawatRequired = displacedPeople > 0 ? Math.ceil(displacedPeople / 50) : 0;
      perawatFormula = `ceil(${displacedPeople} pengungsi / 50) = ${perawatRequired} perawat`;

      alatBeratRequired = 0;
      alatBeratFormula = "0 unit (profil banjir tidak mewajibkan alat berat)";

      relawanUmumRequired = Math.ceil(displacedPeople / 10);
      relawanUmumFormula = `ceil(${displacedPeople} pengungsi / 10) = ${relawanUmumRequired} orang`;
      break;
    }
    case "banjir_bandang": {
      perahuKaret = displacedPeople > 0 ? Math.max(1, Math.ceil(displacedPeople / 250)) : 0;
      perahuFormula = `ceil(${displacedPeople} pengungsi / 250) = ${perahuKaret} unit`;

      sarRequired = 18 * sarSites;
      sarFormula = `18 personel/titik × ${sarSites} titik aliran deras = ${sarRequired} orang`;

      ambulansRequired = Math.max(2, Math.ceil(injuredPeople / 8));
      ambulansFormula = `max(2, ceil(${injuredPeople} luka / 8)) = ${ambulansRequired} unit`;

      dokterRequired = injuredPeople > 0 ? Math.max(1, Math.ceil(injuredPeople / 25)) : 0;
      dokterFormula = `ceil(${injuredPeople} luka / 25) = ${dokterRequired} dokter`;

      perawatRequired = injuredPeople > 0 ? Math.max(1, Math.ceil(injuredPeople / 10)) : 0;
      perawatFormula = `ceil(${injuredPeople} luka / 10) = ${perawatRequired} perawat`;

      alatBeratRequired = Math.max(1, Math.ceil(sitesCount / 2));
      alatBeratFormula = `ceil(${sitesCount} titik / 2 titik per unit) = ${alatBeratRequired} unit`;

      gergajiMesinRequired = Math.max(1, Math.ceil(kalurahanCount / 2));
      gergajiMesinFormula = `ceil(${kalurahanCount} kalurahan / 2) = ${gergajiMesinRequired} unit (pembersihan batang/puing)`;

      relawanUmumRequired = Math.ceil(displacedPeople / 8);
      relawanUmumFormula = `ceil(${displacedPeople} pengungsi / 8) = ${relawanUmumRequired} orang`;
      break;
    }
    case "lahar_dingin": {
      perahuKaret = 0;
      perahuFormula = "0 unit (aliran sedimen padat lahar dingin tidak memakai perahu karet)";

      sarRequired = 12 * sarSites;
      sarFormula = `12 personel/titik × ${sarSites} koridor aliran = ${sarRequired} orang`;

      ambulansRequired = Math.max(2, Math.ceil(injuredPeople / 10));
      ambulansFormula = `max(2, ceil(${injuredPeople} luka / 10)) = ${ambulansRequired} unit`;

      const docDisplaced = Math.ceil(displacedPeople / 120);
      const docInjured = Math.ceil(injuredPeople / 50);
      dokterRequired = docDisplaced + docInjured;
      dokterFormula = `ceil(${displacedPeople} pengungsi / 120) + ceil(${injuredPeople} luka / 50) = ${docDisplaced} + ${docInjured} = ${dokterRequired} dokter`;

      perawatRequired = Math.ceil(displacedPeople / 50);
      perawatFormula = `ceil(${displacedPeople} pengungsi / 50) = ${perawatRequired} perawat`;

      alatBeratRequired = Math.max(1, Math.ceil(riverLengthKm / 2));
      alatBeratFormula = `ceil(${riverLengthKm} km aliran / 2 km per unit) = ${alatBeratRequired} unit`;

      maskerN95Required = affectedPeople;
      maskerN95Formula = `${affectedPeople} terdampak × 1 masker abu = ${maskerN95Required} buah`;

      relawanUmumRequired = Math.ceil(displacedPeople / 10);
      relawanUmumFormula = `ceil(${displacedPeople} pengungsi / 10) = ${relawanUmumRequired} orang`;
      break;
    }
    case "longsor": {
      sarRequired = 20 * sarSites;
      sarFormula = `20 personel/titik × ${sarSites} titik longsor = ${sarRequired} orang`;

      ambulansRequired = Math.max(2, Math.ceil(injuredPeople / 5));
      ambulansFormula = `max(2, ceil(${injuredPeople} luka / 5)) = ${ambulansRequired} unit`;

      dokterRequired = Math.max(1, Math.ceil(injuredPeople / 20));
      dokterFormula = `ceil(${injuredPeople} luka / 20) = ${dokterRequired} dokter`;

      perawatRequired = Math.max(1, Math.ceil(injuredPeople / 8));
      perawatFormula = `ceil(${injuredPeople} luka / 8) = ${perawatRequired} perawat`;

      alatBeratRequired = sitesCount;
      alatBeratFormula = `1 unit/lokasi × ${sitesCount} lokasi = ${alatBeratRequired} unit`;

      relawanUmumRequired = Math.ceil(displacedPeople / 8);
      relawanUmumFormula = `ceil(${displacedPeople} pengungsi / 8) = ${relawanUmumRequired} orang`;
      break;
    }
    case "gempa": {
      sarRequired = Math.max(1, Math.ceil((householdsAffected / 1000) * 15));
      sarFormula = `ceil((${householdsAffected} rumah / 1.000) × 15) = ${sarRequired} orang (MMI ${mmi}, displaced_rate=${getGempaDisplacedRateByMmi(mmi)})`;

      ambulansRequired = Math.max(2, Math.ceil(injuredPeople / 10));
      ambulansFormula = `max(2, ceil(${injuredPeople} luka / 10)) = ${ambulansRequired} unit`;

      dokterRequired = Math.max(1, Math.ceil(injuredPeople / 30));
      dokterFormula = `ceil(${injuredPeople} luka / 30) = ${dokterRequired} dokter`;

      perawatRequired = Math.max(1, Math.ceil(injuredPeople / 10));
      perawatFormula = `ceil(${injuredPeople} luka / 10) = ${perawatRequired} perawat`;

      alatBeratRequired = Math.max(1, Math.ceil(householdsAffected / 500));
      alatBeratFormula = `ceil(${householdsAffected} rumah / 500) = ${alatBeratRequired} unit`;

      relawanUmumRequired = Math.ceil(displacedPeople / 10);
      relawanUmumFormula = `ceil(${displacedPeople} pengungsi / 10) = ${relawanUmumRequired} orang`;
      break;
    }
    case "tsunami": {
      perahuKaret = displacedPeople > 0 ? Math.max(1, Math.ceil(displacedPeople / 120)) : 0;
      perahuFormula = `ceil(${displacedPeople} pengungsi / 120) = ${perahuKaret} unit`;

      perahuPenyelamat = 2 * sarSites;
      perahuPenyelamatFormula = `2 perahu penyelamat/sektor × ${sarSites} sektor pesisir = ${perahuPenyelamat} unit`;

      sarRequired = 25 * sarSites;
      sarFormula = `25 personel/sektor pesisir × ${sarSites} sektor = ${sarRequired} orang`;

      ambulansRequired = Math.max(4, Math.ceil(injuredPeople / 6));
      ambulansFormula = `max(4, ceil(${injuredPeople} luka / 6)) = ${ambulansRequired} unit`;

      dokterRequired = injuredPeople > 0 ? Math.max(1, Math.ceil(injuredPeople / 20)) : 0;
      dokterFormula = `ceil(${injuredPeople} luka / 20) = ${dokterRequired} dokter (dukungan mobile clinic)`;

      perawatRequired = injuredPeople > 0 ? Math.max(1, Math.ceil(injuredPeople / 8)) : 0;
      perawatFormula = `ceil(${injuredPeople} luka / 8) = ${perawatRequired} perawat`;

      const coastLengthKm = Math.max(3, riverLengthKm);
      alatBeratRequired = Math.max(1, Math.ceil(coastLengthKm / 3));
      alatBeratFormula = `ceil(${coastLengthKm} km garis pantai / 3 km per unit) = ${alatBeratRequired} unit`;

      relawanUmumRequired = Math.ceil(displacedPeople / 6);
      relawanUmumFormula = `ceil(${displacedPeople} pengungsi / 6) = ${relawanUmumRequired} orang`;
      break;
    }
    case "likuifaksi": {
      sarRequired = 20 * sarSites;
      sarFormula = `20 personel/sektor × ${sarSites} sektor likuifaksi = ${sarRequired} orang`;

      ambulansRequired = Math.max(3, Math.ceil(injuredPeople / 8));
      ambulansFormula = `max(3, ceil(${injuredPeople} luka / 8)) = ${ambulansRequired} unit`;

      dokterRequired = injuredPeople > 0 ? Math.max(1, Math.ceil(injuredPeople / 25)) : 0;
      dokterFormula = `ceil(${injuredPeople} luka / 25) = ${dokterRequired} dokter`;

      perawatRequired = injuredPeople > 0 ? Math.max(1, Math.ceil(injuredPeople / 10)) : 0;
      perawatFormula = `ceil(${injuredPeople} luka / 10) = ${perawatRequired} perawat`;

      alatBeratRequired = sitesCount;
      alatBeratFormula = `1 unit/lokasi × ${sitesCount} lokasi = ${alatBeratRequired} unit (+ jembatan darurat & rescue tripod)`;

      relawanUmumRequired = Math.ceil(displacedPeople / 8);
      relawanUmumFormula = `ceil(${displacedPeople} pengungsi / 8) = ${relawanUmumRequired} orang`;
      break;
    }
    case "erupsi": {
      sarRequired = 10 * sarSites;
      sarFormula = `10 personel/titik × ${sarSites} sektor evakuasi = ${sarRequired} orang`;

      ambulansRequired = Math.max(2, Math.ceil(displacedPeople / 1000));
      ambulansFormula = `max(2, ceil(${displacedPeople} pengungsi / 1.000)) = ${ambulansRequired} unit`;

      dokterRequired = Math.ceil(displacedPeople / 100);
      dokterFormula = `ceil(${displacedPeople} pengungsi / 100) = ${dokterRequired} dokter`;

      perawatRequired = Math.ceil(displacedPeople / 40);
      perawatFormula = `ceil(${displacedPeople} pengungsi / 40) = ${perawatRequired} perawat`;

      alatBeratRequired = 0;
      alatBeratFormula = "0 unit (fase darurat erupsi fokus evakuasi & hunian)";

      maskerN95Required = affectedPeople * 2;
      maskerN95Formula = `${affectedPeople} terdampak × 2 masker N95 = ${maskerN95Required} buah`;

      trukTangkiAirTrips =
        displacedPeople > 0 ? Math.max(1, Math.ceil((displacedPeople * 15) / 5000)) : 0;
      trukTangkiAirFormula = `ceil(${displacedPeople} pengungsi × 15 L / 5.000 L per tangki) = ${trukTangkiAirTrips} trip/hari`;

      oxygenIspaRequired = injuredPeople > 0 ? Math.max(1, Math.ceil(injuredPeople / 15)) : 0;
      oxygenIspaFormula = `max(1, ceil(${injuredPeople} kasus saluran napas / 15)) = ${oxygenIspaRequired} unit`;

      relawanUmumRequired = Math.ceil(displacedPeople / 12);
      relawanUmumFormula = `ceil(${displacedPeople} pengungsi / 12) = ${relawanUmumRequired} orang`;
      break;
    }
    case "cuaca_ekstrem": {
      sarRequired = 4 * sarSites;
      sarFormula = `4 personel/titik × ${sarSites} titik = ${sarRequired} orang`;

      ambulansRequired = kabupatenCount;
      ambulansFormula = `1 unit/kabupaten × ${kabupatenCount} kab = ${ambulansRequired} unit`;

      dokterRequired = displacedPeople > 0 ? Math.ceil(displacedPeople / 200) : 0;
      dokterFormula = `ceil(${displacedPeople} pengungsi / 200) = ${dokterRequired} dokter`;

      perawatRequired = displacedPeople > 0 ? Math.ceil(displacedPeople / 100) : 0;
      perawatFormula = `ceil(${displacedPeople} pengungsi / 100) = ${perawatRequired} perawat`;

      alatBeratRequired = 0;
      alatBeratFormula = "0 unit (pembersihan manual/gergaji mesin)";

      gergajiMesinRequired = Math.max(1, Math.ceil(kalurahanCount / 2));
      gergajiMesinFormula = `ceil(${kalurahanCount} kalurahan / 2) = ${gergajiMesinRequired} unit (evakuasi pohon tumbang)`;

      relawanUmumRequired = Math.ceil(displacedPeople / 20);
      relawanUmumFormula = `ceil(${displacedPeople} pengungsi / 20) = ${relawanUmumRequired} orang`;
      break;
    }
    case "gelombang_ekstrem": {
      perahuPenyelamat = 2 * sarSites;
      perahuPenyelamatFormula = `2 perahu penyelamat/sektor × ${sarSites} sektor pantai = ${perahuPenyelamat} unit`;

      sarRequired = 8 * sarSites;
      sarFormula = `8 personel/sektor pantai × ${sarSites} sektor = ${sarRequired} orang`;

      ambulansRequired = kabupatenCount;
      ambulansFormula = `1 unit/kabupaten × ${kabupatenCount} kab = ${ambulansRequired} unit`;

      dokterRequired = displacedPeople > 0 ? Math.ceil(displacedPeople / 150) : 0;
      dokterFormula = `ceil(${displacedPeople} pengungsi / 150) = ${dokterRequired} dokter`;

      perawatRequired = displacedPeople > 0 ? Math.ceil(displacedPeople / 60) : 0;
      perawatFormula = `ceil(${displacedPeople} pengungsi / 60) = ${perawatRequired} perawat`;

      alatBeratRequired = 0;
      alatBeratFormula = "0 unit (fokus tanggul darurat karung pasir/geobag)";

      relawanUmumRequired = Math.ceil(displacedPeople / 15);
      relawanUmumFormula = `ceil(${displacedPeople} pengungsi / 15) = ${relawanUmumRequired} orang`;
      break;
    }
    case "kekeringan": {
      perahuKaret = 0;
      sarRequired = 0;
      sarFormula = "0 orang (kekeringan tidak memerlukan operasi SAR)";
      ambulansRequired = 0;
      ambulansFormula = "0 unit (kekeringan tanpa korban luka darurat)";
      dokterRequired = 0;
      dokterFormula = "0 dokter (layanan reguler puskesmas)";
      perawatRequired = 0;
      perawatFormula = "0 perawat";
      alatBeratRequired = 0;
      alatBeratFormula = "0 unit (prioritas armada tangki air)";
      trukTangkiAirTrips =
        affectedPeople > 0 ? Math.ceil((affectedPeople * 15) / 5000) : 0;
      trukTangkiAirFormula = `ceil(${affectedPeople} terdampak × 15 L / 5.000 L) = ${trukTangkiAirTrips} trip/hari`;
      relawanUmumRequired = Math.ceil(affectedPeople / 200);
      relawanUmumFormula = `ceil(${affectedPeople} terdampak / 200) = ${relawanUmumRequired} orang`;
      break;
    }
    case "karhutla": {
      perahuKaret = 0;
      sarRequired = affectedPeople > 0 ? 12 * Math.max(1, Math.ceil(sitesCount / 10)) : 0;
      sarFormula = `12 personel tim pemadam & mopping up × ${Math.max(1, Math.ceil(sitesCount / 10))} sektor = ${sarRequired} orang`;

      ambulansRequired = kabupatenCount;
      ambulansFormula = `1 unit/kabupaten × ${kabupatenCount} kab = ${ambulansRequired} unit`;

      dokterRequired = affectedPeople > 0 ? Math.max(1, Math.ceil(affectedPeople / 500)) : 0;
      dokterFormula = `ceil(${affectedPeople} terdampak / 500) = ${dokterRequired} dokter (layanan ISPA)`;

      perawatRequired = affectedPeople > 0 ? Math.max(1, Math.ceil(affectedPeople / 200)) : 0;
      perawatFormula = `ceil(${affectedPeople} terdampak / 200) = ${perawatRequired} perawat (layanan ISPA)`;

      alatBeratRequired = 0;
      alatBeratFormula = "0 unit (prioritas pompa pemadam & sekat bakar)";

      maskerN95Required = affectedPeople * 2;
      maskerN95Formula = `${affectedPeople} terdampak × 2 masker N95 = ${maskerN95Required} buah`;

      pompaKarhutlaRequired = Math.max(2, Math.ceil(kalurahanCount / 2));
      pompaKarhutlaFormula = `max(2, ceil(${kalurahanCount} desa/kelurahan / 2)) = ${pompaKarhutlaRequired} unit pompa pemadam portabel`;

      oxygenIspaRequired = Math.max(2, Math.ceil(injuredPeople / 10));
      oxygenIspaFormula = `max(2, ceil(${injuredPeople} kasus ISPA / 10)) = ${oxygenIspaRequired} unit oxygen concentrator`;

      relawanUmumRequired = Math.ceil(affectedPeople / 50);
      relawanUmumFormula = `ceil(${affectedPeople} terdampak / 50) = ${relawanUmumRequired} orang`;
      break;
    }
  }

  // === 10 Kompetensi Relawan (PDB2019 hlm. 36) ===
  const kajiCepat = kalurahanCount * 2;
  const dataInfo = poskorCount * 2 + posyanCount * 1;
  const kesehatan = dokterRequired + perawatRequired;
  const washBasePeople =
    hazardType === "kekeringan"
      ? affectedPeople
      : displacedPeople > 0
        ? displacedPeople
        : 0;
  const wash =
    washBasePeople > 0
      ? Math.ceil(washBasePeople / (hazardType === "kekeringan" ? 500 : 250))
      : 0;

  // Psikososial: clamp(ceil(anak/50), 8, 20) per Posyan (PDB2019 hlm. 34)
  const childrenPerPosyan =
    posyanCount > 0 ? Math.ceil(childrenCount / posyanCount) : 0;
  const psikososialPerPosyan =
    displacedPeople > 0 && posyanCount > 0
      ? clamp(Math.ceil(childrenPerPosyan / 50), 8, 20)
      : 0;
  const psikososialTotal = psikososialPerPosyan * posyanCount;

  const logistik =
    displacedPeople > 0
      ? Math.ceil(displacedPeople / 100)
      : hazardType === "kekeringan"
        ? Math.ceil(affectedPeople / 250)
        : 0;

  const dapurUmumRelawan = dapurUmumTeams * 8; // 1 tim = 8 orang / 500 pengungsi
  const pendidikanDarurat = childrenCount > 0 ? Math.ceil(childrenCount / 30) : 0;
  const manajemenPosko = poskorCount * 6 + posyanCount * 2;

  const totalKompetensiRelawan =
    kajiCepat +
    dataInfo +
    sarRequired +
    kesehatan +
    wash +
    psikososialTotal +
    logistik +
    dapurUmumRelawan +
    pendidikanDarurat +
    manajemenPosko;

  // === 4 SPM (PDB2019 hlm. 9) + tepat 3 standar BERSUMBER Sphere 2018 ===
  const makananPorsiPerHari = displacedPeople * 3;
  const waterTargetPeople =
    hazardType === "kekeringan" || hazardType === "karhutla"
      ? affectedPeople
      : displacedPeople;
  const waterLitersPerDay = waterTargetPeople * SPHERE_WATER_LITERS_PER_PERSON_PER_DAY; // BERSUMBER Sphere 2018
  const shelterSqm = round1(displacedPeople * SPHERE_SHELTER_SQM_PER_PERSON); // BERSUMBER Sphere 2018
  const shelterTents = displacedPeople > 0 ? Math.ceil(displacedPeople / 5) : 0;
  const latrinesNeeded = displacedPeople > 0 ? Math.ceil(displacedPeople / SPHERE_PERSONS_PER_LATRINE) : 0; // BERSUMBER Sphere 2018

  const cap = input.capacitySummary?.totals ?? null;

  const rows: NeedRow[] = [
    // --- TAB 1: 10 KOMPETENSI RELAWAN + RELAWAN UMUM + TENAGA MEDIS ---
    makeRow({
      key: "kompetensi_kaji_cepat",
      label: "1. Kaji Cepat (Rapid Assessment)",
      group: "kompetensi",
      tab: "kompetensi",
      unit: "orang",
      required: kajiCepat,
      available: cap ? cap.relawan : null,
      formula: `2 relawan/kalurahan × ${kalurahanCount} kalurahan = ${kajiCepat} orang`,
      params: { perKalurahan: 2, kalurahanCount },
      sourceRef: "PDB2019 hlm. 36",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "kompetensi_data_info",
      label: "2. Data & Informasi Posko",
      group: "kompetensi",
      tab: "kompetensi",
      unit: "orang",
      required: dataInfo,
      available: cap ? cap.posyanTim : null,
      formula: `(2 × ${poskorCount} Poskor) + (1 × ${posyanCount} Posyan) = ${dataInfo} orang`,
      params: { perPoskor: 2, poskorCount, perPosyan: 1, posyanCount },
      sourceRef: "PDB2019 hlm. 36",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "kompetensi_sar",
      label: "3. SAR (Search & Rescue)",
      group: "kompetensi",
      tab: "kompetensi",
      unit: "orang",
      required: sarRequired,
      available: cap ? cap.sar : null,
      formula: sarFormula,
      params: { hazardType, sarSites, perahuKaret, householdsAffected },
      sourceRef: "PDB2019 hlm. 36; Parameter Demo MDIS (perlu SK)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "kompetensi_kesehatan",
      label: "4. Kesehatan (Dokter + Perawat)",
      group: "kompetensi",
      tab: "kompetensi",
      unit: "orang",
      required: kesehatan,
      available: cap ? cap.dokter + cap.perawat : null,
      formula: `${dokterRequired} dokter + ${perawatRequired} perawat = ${kesehatan} tenaga kesehatan`,
      params: { dokter: dokterRequired, perawat: perawatRequired },
      sourceRef: "PDB2019 hlm. 36; Parameter Demo MDIS (perlu SK)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "kompetensi_wash",
      label: "5. Air & Sanitasi (WASH)",
      group: "kompetensi",
      tab: "kompetensi",
      unit: "orang",
      required: wash,
      available: cap ? cap.relawan : null,
      formula:
        hazardType === "kekeringan"
          ? `ceil(${washBasePeople} terdampak / 500) = ${wash} orang`
          : `ceil(${washBasePeople} pengungsi / 250) = ${wash} orang`,
      params: {
        basePeople: washBasePeople,
        divisor: hazardType === "kekeringan" ? 500 : 250,
      },
      sourceRef: "PDB2019 hlm. 36",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "kompetensi_psikososial",
      label: "6. Dukungan Psikososial",
      group: "kompetensi",
      tab: "kompetensi",
      unit: "orang",
      required: psikososialTotal,
      available: cap ? cap.posyanTim : null,
      formula:
        posyanCount > 0 && displacedPeople > 0
          ? `clamp(ceil(${childrenPerPosyan} anak/Posyan ÷ 50), 8, 20) × ${posyanCount} Posyan = ${psikososialPerPosyan} × ${posyanCount} = ${psikososialTotal} orang`
          : "0 orang (tidak ada pengungsi)",
      params: {
        childrenCount,
        childrenPerPosyan,
        perPosyan: psikososialPerPosyan,
        posyanCount,
        minPerPosyan: 8,
        maxPerPosyan: 20,
      },
      sourceRef: "PDB2019 hlm. 34 & 36 (rentang 8–20 relawan/Posyan)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "kompetensi_logistik",
      label: "7. Logistik & Distribusi",
      group: "kompetensi",
      tab: "kompetensi",
      unit: "orang",
      required: logistik,
      available: cap ? cap.relawan : null,
      formula:
        displacedPeople > 0
          ? `ceil(${displacedPeople} pengungsi / 100) = ${logistik} orang`
          : hazardType === "kekeringan"
            ? `ceil(${affectedPeople} terdampak / 250) = ${logistik} orang`
            : "0 orang",
      params: { displacedPeople, affectedPeople },
      sourceRef: "PDB2019 hlm. 36",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "kompetensi_dapur_umum",
      label: "8. Dapur Umum (Relawan)",
      group: "kompetensi",
      tab: "kompetensi",
      unit: "orang",
      required: dapurUmumRelawan,
      available: cap ? cap.dapurUmum * 8 : null,
      formula: `ceil(${displacedPeople} pengungsi / 500) tim × 8 orang/tim = ${dapurUmumTeams} × 8 = ${dapurUmumRelawan} orang`,
      params: { displacedPeople, teams: dapurUmumTeams, peoplePerTeam: 8 },
      sourceRef: "PDB2019 hlm. 36 (1 tim = 8 orang / 500 pengungsi)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "kompetensi_pendidikan_darurat",
      label: "9. Pendidikan Darurat",
      group: "kompetensi",
      tab: "kompetensi",
      unit: "orang",
      required: pendidikanDarurat,
      available: cap ? cap.relawan : null,
      formula: `ceil(${childrenCount} anak / 30) = ${pendidikanDarurat} orang`,
      params: { childrenCount, ratio: "1/30 anak" },
      sourceRef: "PDB2019 hlm. 36",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "kompetensi_manajemen_posko",
      label: "10. Manajemen Posko",
      group: "kompetensi",
      tab: "kompetensi",
      unit: "orang",
      required: manajemenPosko,
      available: cap ? cap.posyanTim : null,
      formula: `(6 × ${poskorCount} Poskor) + (2 × ${posyanCount} Posyan) = ${manajemenPosko} orang`,
      params: { perPoskor: 6, poskorCount, perPosyan: 2, posyanCount },
      sourceRef: "PDB2019 hlm. 36",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "relawan_umum",
      label: "Relawan Umum (Profil Bencana)",
      group: "kompetensi",
      tab: "kompetensi",
      unit: "orang",
      required: relawanUmumRequired,
      available: cap ? cap.relawan : null,
      formula: relawanUmumFormula,
      params: { hazardType, rule: meta.generalVolunteerRule },
      sourceRef: "Parameter Demo MDIS (perlu SK)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "tenaga_dokter",
      label: "Tenaga Medis — Dokter",
      group: "tenaga_medis",
      tab: "kompetensi",
      unit: "orang",
      required: dokterRequired,
      available: cap ? cap.dokter : null,
      formula: dokterFormula,
      params: { displacedPeople, injuredPeople, rule: meta.doctorRule },
      sourceRef: "Parameter Demo MDIS (perlu SK)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "tenaga_perawat",
      label: "Tenaga Medis — Perawat",
      group: "tenaga_medis",
      tab: "kompetensi",
      unit: "orang",
      required: perawatRequired,
      available: cap ? cap.perawat : null,
      formula: perawatFormula,
      params: { displacedPeople, injuredPeople, rule: meta.nurseRule },
      sourceRef: "Parameter Demo MDIS (perlu SK)",
      dataStatus: "SIMULASI",
    }),

    // --- TAB 2: 4 SPM (PDB2019 hlm. 9) + 3 STANDAR BERSUMBER SPHERE 2018 ---
    makeRow({
      key: "spm_makanan",
      label: "SPM 1 · Pangan / Makanan Siap Saji",
      group: "spm",
      tab: "spm",
      unit: "porsi/hari",
      required: makananPorsiPerHari,
      available: cap ? cap.dapurUmum * 500 * 3 : null,
      formula: `${displacedPeople} pengungsi × 3 porsi/hari = ${makananPorsiPerHari.toLocaleString("id-ID")} porsi/hari`,
      params: { displacedPeople, mealsPerDay: 3 },
      sourceRef: "PDB2019 hlm. 9 (SPM Pangan)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "spm_kesehatan",
      label: "SPM 2 · Layanan Kesehatan Dasar & Rujukan",
      group: "spm",
      tab: "spm",
      unit: "tenaga medis",
      required: kesehatan,
      available: cap ? cap.dokter + cap.perawat : null,
      formula: `${dokterRequired} dokter + ${perawatRequired} perawat pada ${posKesehatanCount} pos kesehatan = ${kesehatan} tenaga medis`,
      params: { dokter: dokterRequired, perawat: perawatRequired, posKesehatanCount },
      sourceRef: "PDB2019 hlm. 9 (SPM Kesehatan)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "spm_hunian_luas",
      label: "SPM 3a · Luas Ruang Hunian Minimum",
      group: "spm",
      tab: "spm",
      unit: "m²",
      required: shelterSqm,
      available: cap ? round1(cap.kapasitasPengungsi * 3.5) : null,
      formula: `${displacedPeople} pengungsi × 3,5 m²/orang = ${shelterSqm} m²`,
      params: { displacedPeople, sqmPerPerson: 3.5 },
      sourceRef: "Sphere 2018 (Shelter Std 3: 3,5 m²/orang); PDB2019 hlm. 9",
      dataStatus: "BERSUMBER",
      decimals: 1,
    }),
    makeRow({
      key: "spm_hunian_tenda",
      label: "SPM 3b · Tenda Hunian Keluarga (@5 jiwa)",
      group: "spm",
      tab: "spm",
      unit: "tenda",
      required: shelterTents,
      available: cap ? Math.floor(cap.kapasitasPengungsi / 5) : null,
      formula: `ceil(${displacedPeople} pengungsi / 5 jiwa per tenda) = ${shelterTents} tenda`,
      params: { displacedPeople, peoplePerTent: 5 },
      sourceRef: "PDB2019 hlm. 9 (SPM Hunian)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "spm_air_bersih",
      label: "SPM 4a · Kebutuhan Air Bersih Harian",
      group: "spm",
      tab: "spm",
      unit: "L/hari",
      required: waterLitersPerDay,
      available: null,
      formula: `${waterTargetPeople} jiwa × 15 L/orang/hari = ${waterLitersPerDay.toLocaleString("id-ID")} L/hari`,
      params: { targetPeople: waterTargetPeople, litersPerPersonPerDay: 15 },
      sourceRef: "Sphere 2018 (WASH Std 2.1: 15 L/orang/hari); PDB2019 hlm. 9",
      dataStatus: "BERSUMBER",
    }),
    makeRow({
      key: "spm_jamban",
      label: "SPM 4b · Jamban Darurat",
      group: "spm",
      tab: "spm",
      unit: "unit",
      required: latrinesNeeded,
      available: null,
      formula: `ceil(${displacedPeople} pengungsi / 20 orang per jamban) = ${latrinesNeeded} unit`,
      params: { displacedPeople, maxPeoplePerLatrine: 20 },
      sourceRef: "Sphere 2018 (Excreta Std 3.2: 1/20 orang)",
      dataStatus: "BERSUMBER",
    }),

    // --- TAB 3: FASILITAS & PERALATAN ---
    makeRow({
      key: "fasilitas_poskor",
      label:
        scale === "wilayah"
          ? "Poskorwil (Pos Koordinasi Wilayah)"
          : scale === "nasional"
            ? "Poskornas (Pos Koordinasi Nasional)"
            : "Poskorda (Pos Koordinasi Daerah)",
      group: "fasilitas",
      tab: "fasilitas",
      unit: "pos",
      required: poskorCount,
      available: cap ? cap.kapasitasPoskor : null,
      formula: `1 Poskor per skala komando aktif (${scale}) = ${poskorCount} pos`,
      params: { scale, poskorCount },
      sourceRef: "PDB2019 hlm. 16 & 24",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "fasilitas_posyan",
      label: "Posyan (Pos Pelayanan — maks 2 kalurahan/Posyan)",
      group: "fasilitas",
      tab: "fasilitas",
      unit: "pos",
      required: posyanCount,
      available: cap ? Math.floor(cap.posyanTim / 10) : null,
      formula: `max(ceil(${displacedPeople} pengungsi / 1.000), ceil(${kalurahanCount} kalurahan / 2)) = max(${posyanByDisplaced}, ${posyanByKalurahan}) = ${posyanCount} Posyan`,
      params: {
        displacedPeople,
        kalurahanCount,
        byDisplaced: posyanByDisplaced,
        byKalurahan: posyanByKalurahan,
        maxKalurahanPerPosyan: 2,
      },
      sourceRef: "PDB2019 hlm. 31 (maks 2 kalurahan per Posyan)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "fasilitas_dapur_umum",
      label: "Unit Dapur Umum",
      group: "fasilitas",
      tab: "fasilitas",
      unit: "unit",
      required: dapurUmumTeams,
      available: cap ? cap.dapurUmum : null,
      formula: `ceil(${displacedPeople} pengungsi / 500) = ${dapurUmumTeams} unit dapur umum`,
      params: { displacedPeople, capacityPerUnit: 500 },
      sourceRef: "PDB2019 hlm. 36",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "fasilitas_pos_kesehatan",
      label: "Pos Kesehatan Lapangan",
      group: "fasilitas",
      tab: "fasilitas",
      unit: "pos",
      required: posKesehatanCount,
      available: cap && cap.dokter > 0 ? Math.min(posKesehatanCount, Math.max(1, Math.floor(cap.dokter / 3))) : null,
      formula: `1 pos kesehatan per Posyan aktif (${posyanCount} Posyan) = ${posKesehatanCount} pos`,
      params: { posyanCount },
      sourceRef: "PDB2019 hlm. 9 & 32",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "peralatan_perahu_karet",
      label: "Perahu Karet",
      group: "peralatan",
      tab: "fasilitas",
      unit: "unit",
      required: perahuKaret,
      available: cap ? cap.perahuKaret : null,
      formula: perahuFormula,
      params: { hazardType, displacedPeople, rule: meta.rubberBoatRule },
      sourceRef: "Parameter Demo MDIS (perlu SK)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "peralatan_ambulans",
      label: "Ambulans Siaga / Evakuasi Medis",
      group: "peralatan",
      tab: "fasilitas",
      unit: "unit",
      required: ambulansRequired,
      available: cap ? cap.ambulans : null,
      formula: ambulansFormula,
      params: {
        hazardType,
        affectedPeople,
        injuredPeople,
        displacedPeople,
        kabupatenCount,
        rule: meta.ambulanceRule,
      },
      sourceRef: "Parameter Demo MDIS (perlu SK)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "peralatan_alat_berat",
      label: "Alat Berat (Excavator / Loader)",
      group: "peralatan",
      tab: "fasilitas",
      unit: "unit",
      required: alatBeratRequired,
      available: cap ? cap.alatBerat : null,
      formula: alatBeratFormula,
      params: {
        hazardType,
        riverLengthKm,
        sitesCount,
        householdsAffected,
        rule: meta.heavyEquipmentRule,
      },
      sourceRef: "Parameter Demo MDIS (perlu SK)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "peralatan_perahu_penyelamat",
      label: "Perahu Penyelamat Pantai (Rescue Boat)",
      group: "peralatan",
      tab: "fasilitas",
      unit: "unit",
      required: perahuPenyelamat,
      available: cap ? cap.perahuKaret : null,
      formula: perahuPenyelamatFormula,
      params: { hazardType, sarSites, rule: meta.specialEquipmentRule },
      sourceRef: "Parameter Demo MDIS — Matriks 12 Bencana (perlu SK)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "peralatan_truk_tangki_air",
      label: "Truk Tangki Air 5.000 L",
      group: "peralatan",
      tab: "fasilitas",
      unit: "trip/hari",
      required: trukTangkiAirTrips,
      available: null,
      formula: trukTangkiAirFormula,
      params: { hazardType, affectedPeople, displacedPeople, tankLiters: 5000 },
      sourceRef: "Parameter Demo MDIS — Matriks 12 Bencana; Sphere 2018 15 L/orang/hari",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "peralatan_masker_n95",
      label: "Masker N95 / Pelindung Pernapasan",
      group: "peralatan",
      tab: "fasilitas",
      unit: "buah",
      required: maskerN95Required,
      available: null,
      formula: maskerN95Formula,
      params: { hazardType, affectedPeople },
      sourceRef: "Parameter Demo MDIS — Matriks 12 Bencana (perlu SK)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "peralatan_pompa_karhutla",
      label: "Pompa Pemadam Portabel (Karhutla)",
      group: "peralatan",
      tab: "fasilitas",
      unit: "unit",
      required: pompaKarhutlaRequired,
      available: null,
      formula: pompaKarhutlaFormula,
      params: { hazardType, kalurahanCount },
      sourceRef: "Parameter Demo MDIS — Matriks 12 Bencana (perlu SK)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "peralatan_oxygen_ispa",
      label: "Oxygen Concentrator & Layanan ISPA",
      group: "peralatan",
      tab: "fasilitas",
      unit: "unit",
      required: oxygenIspaRequired,
      available: null,
      formula: oxygenIspaFormula,
      params: { hazardType, injuredPeople },
      sourceRef: "Parameter Demo MDIS — Matriks 12 Bencana (perlu SK)",
      dataStatus: "SIMULASI",
    }),
    makeRow({
      key: "peralatan_gergaji_mesin",
      label: "Gergaji Mesin (Chainsaw)",
      group: "peralatan",
      tab: "fasilitas",
      unit: "unit",
      required: gergajiMesinRequired,
      available: null,
      formula: gergajiMesinFormula,
      params: { hazardType, kalurahanCount },
      sourceRef: "Parameter Demo MDIS — Matriks 12 Bencana (perlu SK)",
      dataStatus: "SIMULASI",
    }),
  ];

  const tabs = {
    kompetensi: rows.filter((r) => r.tab === "kompetensi"),
    spm: rows.filter((r) => r.tab === "spm"),
    fasilitas: rows.filter((r) => r.tab === "fasilitas"),
  };

  // === Ringkasan Relawan Dibutuhkan vs Tersedia Daerah vs Mobilisasi dari Daerah Lain ===
  const requiredVolunteers = totalKompetensiRelawan;
  const availableLocalVolunteers = cap ? cap.relawan : 0;
  const generalShortfall = Math.max(
    0,
    requiredVolunteers - availableLocalVolunteers
  );

  // Kumpulkan kekurangan per kompetensi spesialis (SAR, Kesehatan, Psikososial, Data & Info, Manajemen Posko)
  const specialistKeys = new Set([
    "kompetensi_sar",
    "kompetensi_kesehatan",
    "kompetensi_psikososial",
    "kompetensi_data_info",
    "kompetensi_manajemen_posko",
  ]);
  const specialistShortfalls: SpecialistShortfallItem[] = rows
    .filter(
      (r) =>
        specialistKeys.has(r.key) &&
        r.available !== null &&
        r.gap !== null &&
        r.gap > 0
    )
    .map((r) => ({
      key: r.key,
      label: r.label.replace(/^\d+\.\s*/, ""),
      required: r.required,
      available: r.available ?? 0,
      gap: r.gap ?? 0,
    }));

  const specialistShortfallTotal = specialistShortfalls.reduce(
    (sum, item) => sum + item.gap,
    0
  );
  const needFromOtherRegions = Math.max(
    generalShortfall,
    specialistShortfallTotal
  );

  const rawBackupRegions = input.capacitySummary?.backupRegions ?? [];
  let remainingToAllocate = needFromOtherRegions;
  const backupRegions: BackupRegionCapacity[] = rawBackupRegions.map((region) => {
    const contrib =
      remainingToAllocate > 0
        ? Math.min(region.availableVolunteers, remainingToAllocate)
        : 0;
    remainingToAllocate = Math.max(0, remainingToAllocate - contrib);
    return {
      ...region,
      suggestedContribution: contrib,
    };
  });

  const backupAvailableTotal = backupRegions.reduce(
    (sum, r) => sum + r.availableVolunteers,
    0
  );
  const coveredByDiyBackup = Math.min(needFromOtherRegions, backupAvailableTotal);
  const needCrossProvinceEscalation = Math.max(
    0,
    needFromOtherRegions - backupAvailableTotal
  );

  const hasLocalKnownUnits = (input.capacitySummary?.knownUnitCount ?? 0) > 0;
  const shortfallReason: VolunteerMobilizationSummary["shortfallReason"] =
    needFromOtherRegions === 0
      ? "cukup"
      : !hasLocalKnownUnits && availableLocalVolunteers === 0
        ? "luar_basis_data_diy"
        : generalShortfall >= specialistShortfallTotal
          ? "defisit_total"
          : "defisit_kompetensi";

  let recommendationNote: string;
  if (shortfallReason === "cukup") {
    recommendationNote = `Kapasitas relawan di ${kabupatenList.join(", ")} mencukupi (${availableLocalVolunteers.toLocaleString("id-ID")} tersedia vs ${requiredVolunteers.toLocaleString("id-ID")} dibutuhkan). Tidak perlu mobilisasi luar daerah.`;
  } else if (shortfallReason === "luar_basis_data_diy") {
    recommendationNote = `Lokasi berada di luar basis data unit lokal DIY (${kabupatenList.join(", ")}); seluruh ${needFromOtherRegions.toLocaleString("id-ID")} relawan perlu dimobilisasi melalui PWM setempat / dukungan MDMC PP.`;
  } else if (shortfallReason === "defisit_kompetensi") {
    const specSummary = specialistShortfalls
      .slice(0, 3)
      .map((s) => `${s.label} (-${s.gap})`)
      .join(", ");
    recommendationNote = `Total relawan umum daerah mencukupi, namun terdapat kekurangan kompetensi khusus (${specSummary}); perlu menarik ${needFromOtherRegions.toLocaleString("id-ID")} personel dari daerah penyangga.`;
  } else if (needCrossProvinceEscalation > 0) {
    recommendationNote = `Defisit ${needFromOtherRegions.toLocaleString("id-ID")} relawan melampaui kapasitas cadangan seluruh DIY (${backupAvailableTotal.toLocaleString("id-ID")} tersedia); ajukan eskalasi lintas PWM / MDMC PP (+${needCrossProvinceEscalation.toLocaleString("id-ID")} orang).`;
  } else {
    const topSources = backupRegions
      .filter((r) => r.suggestedContribution > 0)
      .map(
        (r) =>
          `${r.kabupaten} (${r.suggestedContribution.toLocaleString("id-ID")} org)`
      )
      .join(" + ");
    recommendationNote = `Perlu mobilisasi ${needFromOtherRegions.toLocaleString("id-ID")} relawan dari daerah lain${topSources ? `: ${topSources}` : ""}.`;
  }

  const volunteerMobilization: VolunteerMobilizationSummary = {
    requiredVolunteers,
    availableLocalVolunteers,
    generalShortfall,
    specialistShortfallTotal,
    needFromOtherRegions,
    shortfallReason,
    affectedKabupaten: kabupatenList,
    unknownLocalUnitCount: input.capacitySummary?.unknownUnitCount ?? 0,
    specialistShortfalls,
    backupRegions,
    backupAvailableTotal,
    coveredByDiyBackup,
    needCrossProvinceEscalation,
    recommendationNote,
    dataStatus: "SIMULASI",
  };

  return {
    hazardType,
    hazardMeta: meta,
    inputSummary: {
      affectedPeople,
      displacedPeople,
      injuredPeople,
      householdsAffected,
      childrenCount,
      kalurahanCount,
      kabupatenList,
      scale,
      mmi,
      riverLengthKm,
      sarSites,
      sitesCount,
    },
    totals: {
      totalKompetensiRelawan,
      relawanUmum: relawanUmumRequired,
      tenagaMedisTotal: kesehatan,
      poskorCount,
      posyanCount,
      dapurUmumTeams,
      waterLitersPerDay,
      shelterSqm,
      latrinesNeeded,
    },
    rows,
    tabs,
    capacitySummary: input.capacitySummary ?? null,
    volunteerMobilization,
    unknownWarning: input.capacitySummary?.unknownWarning ?? null,
    parameterDisclaimer:
      "Parameter rasio 12 jenis bencana Indonesia (selaras InaRISK BNPB) bersifat demo (SIMULASI) dan menunggu penetapan SK Pimpinan MDMC, kecuali 3 standar Sphere 2018 (Air 15 L/orang/hari, Hunian 3,5 m²/orang, Jamban 1/20 orang) yang berstatus BERSUMBER.",
    dataStatus: "SIMULASI",
    officialStatus: null,
  };
}
