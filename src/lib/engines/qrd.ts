import { createHash } from "node:crypto";
import * as turf from "@turf/turf";
import { asc, desc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import {
  auditLogs,
  aumAssets,
  fictionalPersonnel,
  orgUnits,
  qrdDispatches,
  volunteerAssignments,
  worldState,
  type AumAssetRow,
  type OrgUnitRow,
  type QrdDispatchRow,
} from "@/db/schema";
import { ROLE_MAP, isValidRoleId } from "@/lib/auth/roles";
import type { HazardType } from "@/lib/engines/impact";
import {
  geocodeIndonesiaText,
  isCoordinatesInDiyBox,
} from "@/lib/live/indonesiaGeocoder";
import { PWM_38_LIST, type PwmProvince } from "@/lib/live/pwm-roadmap";
import type { LiveCapacityOverlay } from "@/lib/resources/overlay";
import { WORLD_START_ISO, hhmmToMinutes, isoToHhmm } from "@/lib/time";

export type QrdUnitCategory = "mdmc" | "rs_pku" | "aum" | "ortom";

export type QrdScenarioKey =
  | "lahar_sleman"
  | "banjir_bantul"
  | "gempa_bantul"
  | "custom";

export type QrdCommsStatus = "normal" | "sinyal_putus";

export interface QrdScenarioPreset {
  key: Exclude<QrdScenarioKey, "custom">;
  bab: number;
  label: string;
  hazardType: HazardType;
  targetLabel: string;
  kabupaten: string;
  targetLat: number;
  targetLng: number;
  defaultCommsStatus: QrdCommsStatus;
  magnitude?: number;
  summary: string;
}

export const QRD_SCENARIO_PRESETS: ReadonlyArray<QrdScenarioPreset> = [
  {
    key: "lahar_sleman",
    bab: 11,
    label: "Bab 11 (10:00) · Lahar Dingin Kali Gendol–Boyong, Sleman",
    hazardType: "lahar_dingin",
    targetLabel: "Koridor Lahar Kali Gendol, Glagaharjo–Cangkringan (Sleman)",
    kabupaten: "Sleman",
    targetLat: -7.612,
    targetLng: 110.448,
    defaultCommsStatus: "normal",
    summary:
      "Pengerahan cepat unit MDMC, RS PKU, AUM, dan ortom terdekat ke koridor Merapi setelah pengesahan Kelas Respons C.",
  },
  {
    key: "banjir_bantul",
    bab: 14,
    label: "Bab 14 (13:00) · Banjir DAS Kali Opak–Oyo, Bantul",
    hazardType: "banjir",
    targetLabel: "Koridor Banjir Kali Opak–Oyo, Pundong–Imogiri (Bantul)",
    kabupaten: "Bantul",
    targetLat: -7.946,
    targetLng: 110.362,
    defaultCommsStatus: "normal",
    summary:
      "Dukungan perahu karet, tim medis, dapur umum, dan pos pelayanan di koridor DAS Opak–Oyo.",
  },
  {
    key: "gempa_bantul",
    bab: 20,
    label: "Bab 20 (21:30) · Gempa M5,9 Bantul + Mode Sinyal Putus",
    hazardType: "gempa",
    targetLabel: "Episenter Gempa M5,9 Barat Daya Bantul (SIMULASI)",
    kabupaten: "Bantul",
    targetLat: -8.02,
    targetLng: 110.31,
    defaultCommsStatus: "sinyal_putus",
    magnitude: 5.9,
    summary:
      "Pengerahan darurat malam hari dalam <= 5 detik dengan aktivasi Mode Sinyal Putus dan naskah komunikasi radio amatir ORARI/RAPI.",
  },
];

export interface QrdWhyUnit {
  summary: string;
  distanceKm: number;
  estimatedMinutes: number;
  competencyMatchPct: number;
  capacityNote: string;
  reasons: string[];
}

export interface QrdCandidateUnit {
  unitId: string;
  sourceTable: "org_units" | "aum_assets";
  linkedOrgUnitId: string;
  code: string;
  name: string;
  category: QrdUnitCategory;
  categoryLabel: string;
  kabupaten: string;
  lat: number;
  lng: number;
  distanceKm: number;
  estimatedMinutes: number;
  capacityStatus: "known" | "unknown";
  availableSummary: string;
  availableResources: Record<string, number>;
  matchedCompetencies: string[];
  competencyMatchPct: number;
  priorityScore: number;
  whyThisUnit: QrdWhyUnit;
  dataStatus: "SIMULASI";
}

export interface QrdRadioScript {
  channel: string;
  callsignFrom: string;
  callsignTo: string;
  worldTime: string;
  commsStatus: "sinyal_putus";
  lines: string[];
  fullText: string;
  dataStatus: "SIMULASI";
}

export interface QrdNationalRoutingInfo {
  isOutsideDiy: true;
  routingMode: "pwm_regional_coordination";
  provinceName: string;
  pwmCode: string;
  pwmName: string;
  mdmcRegionalUnit: string;
  coordinationLabel: string;
  summary: string;
  diyNationalSupportEligible: boolean;
  diySupportNote: string;
}

export interface QrdPlanInput {
  scenarioKey?: QrdScenarioKey;
  hazardType?: HazardType;
  targetLabel?: string;
  targetLat?: number;
  targetLng?: number;
  commsStatus?: QrdCommsStatus;
  magnitude?: number;
  maxUnits?: number;
  provinceName?: string;
  regionScope?: "DIY" | "NASIONAL";
  responseClass?: "C" | "B" | "A";
}

export interface QrdPlanResult {
  scenarioKey: QrdScenarioKey;
  hazardType: HazardType;
  targetLabel: string;
  targetLat: number;
  targetLng: number;
  worldTime: string;
  commsStatus: QrdCommsStatus;
  routingScope: "diy_local" | "national_pwm";
  nationalRouting: QrdNationalRoutingInfo | null;
  diySupportUnits?: QrdCandidateUnit[];
  selectedUnits: QrdCandidateUnit[];
  allCandidates: QrdCandidateUnit[];
  unknownUnitCount: number;
  unknownWarning: string | null;
  radioScript: QrdRadioScript | null;
  internalLabel: "Internal MDMC (usulan)";
  officialStatus: null;
  dataStatus: "SIMULASI";
}

export interface QrdDispatchDto {
  id: string;
  scenarioKey: QrdScenarioKey;
  hazardType: HazardType;
  targetLabel: string;
  targetLat: number;
  targetLng: number;
  selectedUnits: Array<{
    unitId: string;
    name: string;
    category: QrdUnitCategory;
    distanceKm: number;
    estimatedMinutes: number;
  }>;
  commsStatus: QrdCommsStatus;
  radioScript: string | null;
  status: string;
  actorRole: string;
  dispatchedAtWorldTime: string;
  source: "user" | "world";
  dataStatus: "SIMULASI";
}

export interface IssuedSuratTugasSummary {
  personnelId: string;
  name: string;
  orgUnitId: string;
  suratTugasNumber: string;
  suratTugasIssued: true;
  status: string;
}

export type ApproveQrdDispatchResult =
  | {
      ok: true;
      httpStatus: 201;
      dispatch: QrdDispatchDto;
      issuedSuratTugas: IssuedSuratTugasSummary[];
      radioScript: QrdRadioScript | null;
      /** Unit yang dikerahkan (id unit + unit organisasi terkait) untuk perencanaan notifikasi per unit. */
      notifyTargets: Array<{ unitId: string; linkedOrgUnitId: string; name: string }>;
    }
  | {
      ok: false;
      httpStatus: 403 | 422;
      code: "FORBIDDEN" | "INVALID_INPUT";
      error: string;
    };

const HAZARD_COMPETENCIES: Record<HazardType, readonly string[]> = {
  lahar_dingin: [
    "sar",
    "kesehatan",
    "kaji_cepat",
    "logistik",
    "dapur_umum",
    "psikososial",
    "manajemen_posko",
  ],
  banjir: [
    "sar",
    "kesehatan",
    "wash",
    "logistik",
    "dapur_umum",
    "psikososial",
    "manajemen_posko",
  ],
  banjir_bandang: [
    "sar",
    "kesehatan",
    "kaji_cepat",
    "wash",
    "logistik",
    "dapur_umum",
    "manajemen_posko",
  ],
  gempa: [
    "sar",
    "kesehatan",
    "kaji_cepat",
    "manajemen_posko",
    "logistik",
    "psikososial",
    "wash",
  ],
  tsunami: [
    "sar",
    "kesehatan",
    "kaji_cepat",
    "wash",
    "logistik",
    "dapur_umum",
    "psikososial",
    "manajemen_posko",
  ],
  likuifaksi: [
    "sar",
    "kesehatan",
    "kaji_cepat",
    "logistik",
    "psikososial",
    "manajemen_posko",
  ],
  longsor: ["sar", "kesehatan", "kaji_cepat", "logistik", "psikososial"],
  erupsi: [
    "kesehatan",
    "logistik",
    "dapur_umum",
    "psikososial",
    "wash",
    "manajemen_posko",
  ],
  cuaca_ekstrem: ["kaji_cepat", "logistik", "kesehatan", "manajemen_posko"],
  gelombang_ekstrem: ["sar", "kaji_cepat", "kesehatan", "logistik", "manajemen_posko"],
  kekeringan: ["wash", "logistik", "data_info", "kaji_cepat"],
  karhutla: ["kesehatan", "sar", "logistik", "data_info", "kaji_cepat", "manajemen_posko"],
};

const COMPETENCY_LABELS: Record<string, string> = {
  kaji_cepat: "Kaji Cepat",
  data_info: "Data & Informasi",
  sar: "SAR / Evakuasi",
  kesehatan: "Kesehatan & Ambulans",
  wash: "Air & Sanitasi (WASH)",
  psikososial: "Psikososial",
  logistik: "Logistik",
  dapur_umum: "Dapur Umum",
  pendidikan_darurat: "Pendidikan Darurat",
  manajemen_posko: "Manajemen Posko",
};

const CATEGORY_LABELS: Record<QrdUnitCategory, string> = {
  mdmc: "Unit MDMC",
  rs_pku: "RS PKU Muhammadiyah",
  aum: "Amal Usaha (AUM)",
  ortom: "Ortom Muhammadiyah",
};

const CATEGORY_SPEED_KMH: Record<QrdUnitCategory, number> = {
  rs_pku: 42,
  mdmc: 38,
  aum: 35,
  ortom: 34,
};

const CATEGORY_MOBILIZATION_MIN: Record<QrdUnitCategory, number> = {
  rs_pku: 4,
  mdmc: 5,
  aum: 6,
  ortom: 8,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseCapacityJson(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function inferCompetenciesFromCapacity(
  category: QrdUnitCategory,
  subType: string,
  cap: Record<string, number>,
  isKnown: boolean
): string[] {
  const set = new Set<string>();
  if (category === "mdmc") {
    set.add("kaji_cepat");
    set.add("manajemen_posko");
    set.add("data_info");
    if (!isKnown || (cap.sar ?? 0) > 0) set.add("sar");
    if ((cap.dokter ?? 0) > 0 || (cap.perawat ?? 0) > 0 || (cap.ambulans ?? 0) > 0) {
      set.add("kesehatan");
    }
    if ((cap.dapurUmum ?? 0) > 0) set.add("dapur_umum");
    if ((cap.posyanTim ?? 0) > 0 || (cap.relawan ?? 0) > 0) {
      set.add("logistik");
      set.add("wash");
    }
  } else if (category === "rs_pku") {
    set.add("kesehatan");
    set.add("kaji_cepat");
  } else if (category === "aum") {
    if (subType === "klinik") {
      set.add("kesehatan");
      set.add("kaji_cepat");
    } else if (subType === "universitas") {
      set.add("logistik");
      set.add("dapur_umum");
      set.add("manajemen_posko");
      set.add("psikososial");
    } else if (subType === "sekolah") {
      set.add("dapur_umum");
      set.add("pendidikan_darurat");
      set.add("manajemen_posko");
    } else if (subType === "gedung_dakwah") {
      set.add("manajemen_posko");
      set.add("data_info");
      set.add("logistik");
    } else {
      set.add("manajemen_posko");
      set.add("psikososial");
    }
  } else {
    // ortom
    if ((cap.sar ?? 0) > 0) set.add("sar");
    if ((cap.psikososial ?? 0) > 0) set.add("psikososial");
    if ((cap.dapurUmum ?? 0) > 0) set.add("dapur_umum");
    if ((cap.logistikTim ?? 0) > 0) set.add("logistik");
    if ((cap.pendidikanDarurat ?? 0) > 0) set.add("pendidikan_darurat");
    if ((cap.kajiCepat ?? 0) > 0) set.add("kaji_cepat");
    if (set.size === 0) {
      set.add("logistik");
    }
  }
  return Array.from(set);
}

function formatCapacitySummary(
  status: "known" | "unknown",
  cap: Record<string, number>
): string {
  if (status !== "known") {
    return "Kapasitas tidak diketahui (tidak dihitung tersedia)";
  }
  const labels: Array<[string, string]> = [
    ["relawan", "relawan"],
    ["sar", "SAR"],
    ["dokter", "dokter"],
    ["perawat", "perawat"],
    ["ambulans", "ambulans"],
    ["perahuKaret", "perahu karet"],
    ["dapurUmum", "dapur umum"],
    ["posyanTim", "tim Posyan"],
    ["psikososial", "psikososial"],
    ["logistikTim", "tim logistik"],
    ["tempatTidurDarurat", "TT darurat"],
    ["kapasitasPengungsi", "daya tampung pengungsi"],
    ["relawanMahasiswa", "relawan mahasiswa"],
    ["ruangKoordinasi", "ruang koordinasi"],
  ];
  const parts: string[] = [];
  for (const [key, unitLabel] of labels) {
    const val = cap[key];
    if (val && val > 0) {
      parts.push(`${val} ${unitLabel}`);
    }
  }
  return parts.length > 0
    ? parts.slice(0, 4).join(", ")
    : "Kapasitas dasar tercatat (SIMULASI)";
}

function estimateTravelMinutes(
  distanceKm: number,
  category: QrdUnitCategory,
  hazardType: HazardType,
  commsStatus: QrdCommsStatus
): number {
  const roadDistanceKm = distanceKm * 1.32;
  const speed = CATEGORY_SPEED_KMH[category];
  const baseMob = CATEGORY_MOBILIZATION_MIN[category];
  const cautionFactor =
    hazardType === "gempa" || commsStatus === "sinyal_putus" ? 1.2 : 1.0;
  const rawMinutes = baseMob + (roadDistanceKm / speed) * 60 * cautionFactor;
  return Math.max(5, Math.round(rawMinutes));
}

function scoreCandidate(
  distanceKm: number,
  estimatedMinutes: number,
  competencyMatchPct: number,
  capacityStatus: "known" | "unknown",
  category: QrdUnitCategory,
  level?: string
): number {
  const timeScore = Math.max(0, 65 - estimatedMinutes * 0.9);
  const distScore = Math.max(0, 20 - distanceKm * 0.5);
  const compScore = competencyMatchPct * 0.25;
  const knownBonus = capacityStatus === "known" ? 18 : -25;
  const tierAdj = level === "pusat" ? -12 : category === "mdmc" || category === "rs_pku" ? 6 : 2;
  return round2(timeScore + distScore + compScore + knownBonus + tierAdj);
}

function buildWhyThisUnit(params: {
  name: string;
  category: QrdUnitCategory;
  distanceKm: number;
  estimatedMinutes: number;
  matchedCompetencies: string[];
  competencyMatchPct: number;
  capacityStatus: "known" | "unknown";
  availableSummary: string;
  targetLabel: string;
}): QrdWhyUnit {
  const compNames = params.matchedCompetencies.map(
    (c) => COMPETENCY_LABELS[c] ?? c
  );
  const capacityNote =
    params.capacityStatus === "known"
      ? `Kapasitas terdata: ${params.availableSummary} (SIMULASI).`
      : "Kapasitas berstatus unknown — tidak dihitung sebagai tersedia dan perlu konfirmasi lapangan.";

  const summary = `${params.name} berjarak ${params.distanceKm} km (±${params.estimatedMinutes} menit) dari ${params.targetLabel} dengan kecocokan kompetensi ${params.competencyMatchPct}%.`;

  const reasons = [
    `Jarak spasial Turf.js: ${params.distanceKm} km (estimasi tempuh darat ±${params.estimatedMinutes} menit termasuk mobilisasi ${CATEGORY_LABELS[params.category]}).`,
    `Kecocokan kompetensi (${params.competencyMatchPct}%): ${compNames.length > 0 ? compNames.join(", ") : "dukungan umum"}.`,
    capacityNote,
  ];

  return {
    summary,
    distanceKm: params.distanceKm,
    estimatedMinutes: params.estimatedMinutes,
    competencyMatchPct: params.competencyMatchPct,
    capacityNote,
    reasons,
  };
}

export function buildRadioDispatchScript(params: {
  targetLabel: string;
  hazardType: HazardType;
  worldTime: string;
  selectedUnits: ReadonlyArray<
    Pick<QrdCandidateUnit, "name" | "categoryLabel" | "distanceKm" | "estimatedMinutes">
  >;
  magnitude?: number;
}): QrdRadioScript {
  const hhmm = isoToHhmm(params.worldTime);
  const isBantul = params.targetLabel.toLowerCase().includes("bantul");
  const isSleman = params.targetLabel.toLowerCase().includes("sleman");
  const callsignTo = isBantul
    ? "POSKORDA BANTUL, RS PKU BANTUL, & UNIT MDMC SELATAN"
    : isSleman
      ? "POSKORDA SLEMAN, KLINIK CANGKRINGAN, & UNIT MERAPI"
      : "SELURUH POSKORDA & POSYAN MDMC DIY";

  const magText =
    params.hazardType === "gempa"
      ? `GEMPA M${String(params.magnitude ?? 5.9).replace(".", ",")}`
      : params.hazardType.toUpperCase().replace("_", " ");

  const topUnits = params.selectedUnits.slice(0, 4);
  const unitLines = topUnits.map(
    (u, idx) =>
      `UNIT ${idx + 1}: ${u.name} (${u.categoryLabel}) — jarak ${u.distanceKm} km, estimasi tiba ${u.estimatedMinutes} menit.`
  );

  const lines = [
    `CQ CQ CQ POSKORWIL MDMC DIY MEMANGGIL ${callsignTo} DI KANAL ORARI/RAPI VHF 145.000 MHz (SIMULASI).`,
    `WAKTU SIMULASI ${hhmm} WIB · MODE SINYAL PUTUS AKTIF (JARINGAN SELULER TERGANGGU).`,
    `LAPORAN PRIORITAS: ${magText} terdeteksi di ${params.targetLabel} (DATA SIMULASI, BUKAN STATUS RESMI BMKG/BNPB).`,
    ...unitLines,
    `INSTRUKSI KOORDINASI: Cek kondisi RS PKU Muhammadiyah, aset AUM, dan Posyan terdekat. Laporkan korban & kebutuhan medis segera.`,
    `DEMIKIAN POSKORWIL MDMC DIY. MOHON KONFIRMASI TERIMA. GANTI.`,
  ];

  return {
    channel: "ORARI/RAPI VHF 145.000 MHz (SIMULASI)",
    callsignFrom: "POSKORWIL-MDMC-DIY",
    callsignTo,
    worldTime: params.worldTime,
    commsStatus: "sinyal_putus",
    lines,
    fullText: lines.join("\n"),
    dataStatus: "SIMULASI",
  };
}

async function getCurrentWorldTimeIso(db: MdisDb): Promise<string> {
  const rows = await db
    .select({ currentTime: worldState.currentTime })
    .from(worldState)
    .where(eq(worldState.id, 1))
    .limit(1);
  return rows[0]?.currentTime ?? WORLD_START_ISO;
}

function resolveScenarioInput(
  input: QrdPlanInput | undefined,
  worldTimeIso: string
): {
  scenarioKey: QrdScenarioKey;
  hazardType: HazardType;
  targetLabel: string;
  targetLat: number;
  targetLng: number;
  commsStatus: QrdCommsStatus;
  magnitude?: number;
  maxUnits: number;
} {
  const hhmm = isoToHhmm(worldTimeIso);
  const mins = hhmmToMinutes(hhmm);

  let defaultKey: QrdScenarioKey = "lahar_sleman";
  if (mins >= hhmmToMinutes("21:30")) {
    defaultKey = "gempa_bantul";
  } else if (mins >= hhmmToMinutes("13:00")) {
    defaultKey = "banjir_bantul";
  }

  const scenarioKey: QrdScenarioKey =
    input?.scenarioKey ??
    (input?.targetLat !== undefined && input?.targetLng !== undefined
      ? "custom"
      : defaultKey);

  const preset =
    scenarioKey !== "custom"
      ? QRD_SCENARIO_PRESETS.find((p) => p.key === scenarioKey) ?? QRD_SCENARIO_PRESETS[0]!
      : null;

  const hazardType: HazardType =
    input?.hazardType ?? preset?.hazardType ?? "lahar_dingin";
  const targetLabel =
    input?.targetLabel?.trim() ||
    preset?.targetLabel ||
    "Titik Kejadian Simulasi DIY";
  const targetLat = input?.targetLat ?? preset?.targetLat ?? -7.612;
  const targetLng = input?.targetLng ?? preset?.targetLng ?? 110.448;
  const commsStatus: QrdCommsStatus =
    input?.commsStatus ?? preset?.defaultCommsStatus ?? "normal";
  const magnitude = input?.magnitude ?? preset?.magnitude;
  const maxUnits = Math.max(4, Math.min(12, input?.maxUnits ?? 6));

  return {
    scenarioKey,
    hazardType,
    targetLabel,
    targetLat,
    targetLng,
    commsStatus,
    magnitude,
    maxUnits,
  };
}

function buildCandidatesFromDbRows(
  orgs: readonly OrgUnitRow[],
  assets: readonly AumAssetRow[],
  targetLat: number,
  targetLng: number,
  targetLabel: string,
  hazardType: HazardType,
  commsStatus: QrdCommsStatus
): QrdCandidateUnit[] {
  const targetPoint = turf.point([targetLng, targetLat]);
  const requiredComps = HAZARD_COMPETENCIES[hazardType];
  const candidates: QrdCandidateUnit[] = [];

  for (const org of orgs) {
    if (org.orgType !== "mdmc" && org.orgType !== "ortom") continue;
    if (org.lat === null || org.lng === null) continue;

    const category: QrdUnitCategory = org.orgType === "mdmc" ? "mdmc" : "ortom";
    const isKnown = org.capacityStatus === "known";
    const cap = isKnown ? parseCapacityJson(org.capacityJson) : {};
    const distKm = round2(
      turf.distance(turf.point([org.lng, org.lat]), targetPoint, {
        units: "kilometers",
      })
    );
    const estMin = estimateTravelMinutes(distKm, category, hazardType, commsStatus);
    const unitComps = inferCompetenciesFromCapacity(category, org.orgType, cap, isKnown);
    const matched = requiredComps.filter((c) => unitComps.includes(c));
    const matchPct = Math.round((matched.length / requiredComps.length) * 100);
    const availableSummary = formatCapacitySummary(isKnown ? "known" : "unknown", cap);

    candidates.push({
      unitId: org.id,
      sourceTable: "org_units",
      linkedOrgUnitId: org.id,
      code: org.code,
      name: org.name,
      category,
      categoryLabel: CATEGORY_LABELS[category],
      kabupaten: org.kabupaten ?? "DIY",
      lat: org.lat,
      lng: org.lng,
      distanceKm: distKm,
      estimatedMinutes: estMin,
      capacityStatus: isKnown ? "known" : "unknown",
      availableSummary,
      availableResources: isKnown ? cap : {},
      matchedCompetencies: matched,
      competencyMatchPct: matchPct,
      priorityScore: scoreCandidate(
        distKm,
        estMin,
        matchPct,
        isKnown ? "known" : "unknown",
        category,
        org.level
      ),
      whyThisUnit: buildWhyThisUnit({
        name: org.name,
        category,
        distanceKm: distKm,
        estimatedMinutes: estMin,
        matchedCompetencies: matched,
        competencyMatchPct: matchPct,
        capacityStatus: isKnown ? "known" : "unknown",
        availableSummary,
        targetLabel,
      }),
      dataStatus: "SIMULASI",
    });
  }

  for (const asset of assets) {
    const category: QrdUnitCategory = asset.category === "rs_pku" ? "rs_pku" : "aum";
    const isKnown = asset.capacityStatus === "known";
    const cap = isKnown ? parseCapacityJson(asset.capacityJson) : {};
    const distKm = round2(
      turf.distance(turf.point([asset.lng, asset.lat]), targetPoint, {
        units: "kilometers",
      })
    );
    const estMin = estimateTravelMinutes(distKm, category, hazardType, commsStatus);
    const unitComps = inferCompetenciesFromCapacity(category, asset.category, cap, isKnown);
    const matched = requiredComps.filter((c) => unitComps.includes(c));
    const matchPct = Math.round((matched.length / requiredComps.length) * 100);
    const availableSummary = formatCapacitySummary(isKnown ? "known" : "unknown", cap);

    candidates.push({
      unitId: asset.id,
      sourceTable: "aum_assets",
      linkedOrgUnitId: asset.orgUnitId,
      code: asset.code,
      name: asset.name,
      category,
      categoryLabel: CATEGORY_LABELS[category],
      kabupaten: asset.kabupaten,
      lat: asset.lat,
      lng: asset.lng,
      distanceKm: distKm,
      estimatedMinutes: estMin,
      capacityStatus: isKnown ? "known" : "unknown",
      availableSummary,
      availableResources: isKnown ? cap : {},
      matchedCompetencies: matched,
      competencyMatchPct: matchPct,
      priorityScore: scoreCandidate(
        distKm,
        estMin,
        matchPct,
        isKnown ? "known" : "unknown",
        category
      ),
      whyThisUnit: buildWhyThisUnit({
        name: asset.name,
        category,
        distanceKm: distKm,
        estimatedMinutes: estMin,
        matchedCompetencies: matched,
        competencyMatchPct: matchPct,
        capacityStatus: isKnown ? "known" : "unknown",
        availableSummary,
        targetLabel,
      }),
      dataStatus: "SIMULASI",
    });
  }

  return candidates.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    if (a.estimatedMinutes !== b.estimatedMinutes) {
      return a.estimatedMinutes - b.estimatedMinutes;
    }
    if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
    return a.unitId.localeCompare(b.unitId);
  });
}

function selectBalancedFastestSquad(
  allCandidates: readonly QrdCandidateUnit[],
  maxUnits: number
): QrdCandidateUnit[] {
  const knownCandidates = allCandidates.filter((c) => c.capacityStatus === "known");
  const chosen: QrdCandidateUnit[] = [];
  const chosenIds = new Set<string>();

  const pickBestOfCategory = (cat: QrdUnitCategory) => {
    const best = knownCandidates.find(
      (c) => c.category === cat && !chosenIds.has(c.unitId)
    );
    if (best) {
      chosen.push(best);
      chosenIds.add(best.unitId);
    }
  };

  // Pastikan 4 pilar OMOR terwakili: MDMC, RS PKU, AUM, dan Ortom
  pickBestOfCategory("mdmc");
  pickBestOfCategory("rs_pku");
  pickBestOfCategory("aum");
  pickBestOfCategory("ortom");

  // Lengkapi hingga maxUnits berdasarkan skor terbaik & jarak terdekat
  for (const cand of knownCandidates) {
    if (chosen.length >= maxUnits) break;
    if (chosenIds.has(cand.unitId)) continue;
    chosen.push(cand);
    chosenIds.add(cand.unitId);
  }

  // Urutkan tampilan hasil QRD dari waktu tempuh tercepat
  return chosen.sort((a, b) => {
    if (a.estimatedMinutes !== b.estimatedMinutes) {
      return a.estimatedMinutes - b.estimatedMinutes;
    }
    if (a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    return a.unitId.localeCompare(b.unitId);
  });
}

function normalizeProvinceLookup(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .toLowerCase()
    .replace(/\bpwm\b/g, "")
    .replace(/\bsumatera\b/g, "sumatra")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isDiyProvinceText(raw?: string | null): boolean {
  const norm = normalizeProvinceLookup(raw);
  return (
    norm === "diy" ||
    norm === "di yogyakarta" ||
    norm === "d i yogyakarta" ||
    norm === "yogyakarta" ||
    norm.includes("daerah istimewa yogyakarta")
  );
}

function findPwmProvinceForTarget(
  targetLat: number,
  targetLng: number,
  targetLabel: string,
  explicitProvince?: string
): PwmProvince {
  const tryMatchByName = (name?: string | null): PwmProvince | null => {
    const norm = normalizeProvinceLookup(name);
    if (!norm) return null;
    for (const pwm of PWM_38_LIST) {
      const pwmNorm = normalizeProvinceLookup(pwm.name);
      if (norm === pwmNorm || norm.includes(pwmNorm) || pwmNorm.includes(norm)) {
        return pwm;
      }
    }
    return null;
  };

  // 1. Cek provinceName eksplisit
  const byExplicit = tryMatchByName(explicitProvince);
  if (byExplicit && byExplicit.code !== "ID-YO") {
    return byExplicit;
  }

  // 2. Cek geocoding judul/label target
  const geo = geocodeIndonesiaText(targetLabel, "NASIONAL");
  if (geo.matched && geo.region === "NASIONAL") {
    const byGeo = tryMatchByName(geo.provinceName);
    if (byGeo && byGeo.code !== "ID-YO") {
      return byGeo;
    }
  }

  // 3. Fallback spasial terdekat dari 37 PWM luar DIY memakai Turf.js
  const targetPoint = turf.point([targetLng, targetLat]);
  let best: PwmProvince = PWM_38_LIST[0]!;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const pwm of PWM_38_LIST) {
    if (pwm.code === "ID-YO") continue;
    const dist = turf.distance(turf.point([pwm.lng, pwm.lat]), targetPoint, {
      units: "kilometers",
    });
    if (dist < bestDist) {
      bestDist = dist;
      best = pwm;
    }
  }
  return best;
}

function isTargetOutsideDiy(
  resolved: {
    scenarioKey: QrdScenarioKey;
    targetLat: number;
    targetLng: number;
    targetLabel: string;
  },
  input?: QrdPlanInput
): boolean {
  if (resolved.scenarioKey !== "custom") {
    return false;
  }
  if (input?.regionScope === "NASIONAL") {
    return true;
  }
  if (input?.regionScope === "DIY") {
    return false;
  }
  if (input?.provinceName && input.provinceName.trim().length > 0) {
    return !isDiyProvinceText(input.provinceName);
  }
  if (
    typeof input?.targetLat === "number" &&
    typeof input?.targetLng === "number" &&
    Number.isFinite(input.targetLat) &&
    Number.isFinite(input.targetLng)
  ) {
    return !isCoordinatesInDiyBox([resolved.targetLng, resolved.targetLat], true);
  }
  return false;
}

function buildNationalPwmQrdCandidates(params: {
  pwm: PwmProvince;
  targetLat: number;
  targetLng: number;
  targetLabel: string;
  hazardType: HazardType;
  commsStatus: QrdCommsStatus;
}): QrdCandidateUnit[] {
  const provinceName = params.pwm.name.replace(/^PWM\s+/i, "").trim();
  const slug = params.pwm.code.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const targetPoint = turf.point([params.targetLng, params.targetLat]);
  const distToPwmHubKm = round2(
    turf.distance(turf.point([params.pwm.lng, params.pwm.lat]), targetPoint, {
      units: "kilometers",
    })
  );
  // Estimasi aktivasi/mobilisasi regional PWM setempat (bukan perjalanan darat lintas pulau dari Yogyakarta!)
  const regionalEtaMin = Math.max(
    15,
    Math.min(120, Math.round(15 + Math.min(distToPwmHubKm, 140) * 0.6))
  );
  const trcEtaMin = Math.max(10, Math.min(60, Math.round(regionalEtaMin * 0.65)));
  const requiredComps = HAZARD_COMPETENCIES[params.hazardType];
  const matchedRegional = requiredComps.slice(0, Math.min(5, requiredComps.length));
  const matchPct = Math.round((matchedRegional.length / requiredComps.length) * 100);

  const mdmcRegionalName = `MDMC Wilayah (${params.pwm.name})`;
  const trcRegionalName = `TRC MDMC ${params.pwm.name} (Konfirmasi & Kaji Cepat)`;
  const mdmcPusatDeskName = "Meja Tanggap Darurat MDMC PP (Koordinasi Nasional)";

  return [
    {
      unitId: `mdmc_pwm_${slug}`,
      sourceTable: "org_units",
      linkedOrgUnitId: "mdmc_pp",
      code: `MDMC-${params.pwm.code}`,
      name: mdmcRegionalName,
      category: "mdmc",
      categoryLabel: "Koordinasi MDMC Wilayah",
      kabupaten: provinceName,
      lat: params.pwm.lat,
      lng: params.pwm.lng,
      distanceKm: distToPwmHubKm,
      estimatedMinutes: regionalEtaMin,
      capacityStatus: "unknown",
      availableSummary: `Koordinasi regional ${params.pwm.name} (${params.pwm.pilotNote}) — kapasitas rinci menunggu integrasi wilayah`,
      availableResources: {},
      matchedCompetencies: matchedRegional,
      competencyMatchPct: matchPct,
      priorityScore: 95,
      whyThisUnit: {
        summary: `${mdmcRegionalName} adalah unit wilayah setempat (${provinceName}) untuk respons & koordinasi langsung kejadian di luar DIY.`,
        distanceKm: distToPwmHubKm,
        estimatedMinutes: regionalEtaMin,
        competencyMatchPct: matchPct,
        capacityNote:
          "Kejadian berada di luar 5 Kab/Kota DIY — koordinasi dialihkan ke MDMC Wilayah setempat (bukan mobilisasi darat armada DIY).",
        reasons: [
          `Cakupan wilayah kejadian: Provinsi ${provinceName} (${params.pwm.code}) — di luar koridor operasional darat DIY.`,
          `Estimasi aktivasi posko & relawan regional ${params.pwm.name}: ±${regionalEtaMin} menit.`,
          `Dukungan nasional lintas provinsi (termasuk DIY) baru disiagakan apabila skala meningkat ke Kelas A atas koordinasi MDMC PP.`,
        ],
      },
      dataStatus: "SIMULASI",
    },
    {
      unitId: `trc_pwm_${slug}`,
      sourceTable: "org_units",
      linkedOrgUnitId: "mdmc_pp",
      code: `TRC-${params.pwm.code}`,
      name: trcRegionalName,
      category: "mdmc",
      categoryLabel: "TRC Konfirmasi Lapangan",
      kabupaten: provinceName,
      lat: params.pwm.lat,
      lng: params.pwm.lng,
      distanceKm: round2(Math.min(distToPwmHubKm, 35)),
      estimatedMinutes: trcEtaMin,
      capacityStatus: "unknown",
      availableSummary: `Tim Reaksi Cepat & Kaji Cepat lokal ${params.pwm.name}`,
      availableResources: {},
      matchedCompetencies: matchedRegional.slice(0, 3),
      competencyMatchPct: Math.min(100, Math.max(60, matchPct)),
      priorityScore: 90,
      whyThisUnit: {
        summary: `${trcRegionalName} ditugaskan melakukan konfirmasi lapangan (ground check) dan asesmen cepat di ${provinceName}.`,
        distanceKm: round2(Math.min(distToPwmHubKm, 35)),
        estimatedMinutes: trcEtaMin,
        competencyMatchPct: Math.min(100, Math.max(60, matchPct)),
        capacityNote:
          "Penugasan konfirmasi lapangan relawan dilakukan oleh unit lokal di provinsi terdampak.",
        reasons: [
          `Konfirmasi keadaan nyata & foto GPS lapangan dalam ±${trcEtaMin} menit oleh TRC lokal ${params.pwm.name}.`,
          `Menghindari salah hitung rute darat lintas pulau dari Yogyakarta.`,
        ],
      },
      dataStatus: "SIMULASI",
    },
    {
      unitId: "mdmc_pp",
      sourceTable: "org_units",
      linkedOrgUnitId: "mdmc_pp",
      code: "MDMC-PP",
      name: mdmcPusatDeskName,
      category: "mdmc",
      categoryLabel: "Pusdalops Nasional MDMC PP",
      kabupaten: "Nasional",
      lat: -7.8014,
      lng: 110.3695,
      distanceKm: 0,
      estimatedMinutes: 10,
      capacityStatus: "known",
      availableSummary: "Meja Tanggap Darurat Nasional & koordinasi lintas 38 PWM",
      availableResources: { ruangKoordinasi: 1 },
      matchedCompetencies: ["kaji_cepat", "manajemen_posko", "data_info"],
      competencyMatchPct: Math.round((3 / requiredComps.length) * 100),
      priorityScore: 84,
      whyThisUnit: {
        summary: `${mdmcPusatDeskName} mengaktifkan koordinasi daring lintas PWM dengan ${params.pwm.name} dalam ±10 menit.`,
        distanceKm: 0,
        estimatedMinutes: 10,
        competencyMatchPct: Math.round((3 / requiredComps.length) * 100),
        capacityNote:
          "Koordinasi komando daring nasional MDMC PP; tidak mengerahkan armada darat lintas pulau.",
        reasons: [
          `Aktivasi meja koordinasi nasional MDMC PP ke ${params.pwm.name} (±10 menit).`,
          `Menyiapkan dukungan nasional lintas PWM (termasuk MDMC DIY) bila eskalasi mencapai Kelas A.`,
        ],
      },
      dataStatus: "SIMULASI",
    },
  ];
}

export async function computeQrdPlan(
  db: MdisDb,
  input?: QrdPlanInput,
  /** N21-5: hanya Mode Live. Kapasitas unit dari registri sumber daya; basi/tanpa entri = unknown. */
  options: { overlay?: LiveCapacityOverlay } = {}
): Promise<QrdPlanResult> {
  const [worldTime, rawOrgs, rawAssets] = await Promise.all([
    getCurrentWorldTimeIso(db),
    db.select().from(orgUnits).orderBy(asc(orgUnits.id)),
    db.select().from(aumAssets).orderBy(asc(aumAssets.id)),
  ]);
  const overlay = options.overlay;
  const orgs = overlay ? rawOrgs.map((org) => overlay.apply(org)) : rawOrgs;
  const assets = overlay ? rawAssets.map((asset) => overlay.applyAsset(asset)) : rawAssets;

  const resolved = resolveScenarioInput(input, worldTime);
  const outsideDiy = isTargetOutsideDiy(resolved, input);

  if (outsideDiy) {
    const pwm = findPwmProvinceForTarget(
      resolved.targetLat,
      resolved.targetLng,
      resolved.targetLabel,
      input?.provinceName
    );
    const provinceName = pwm.name.replace(/^PWM\s+/i, "").trim();
    const mdmcRegionalUnit = `MDMC Wilayah (${pwm.name})`;
    const coordinationLabel = `Koordinasi Nasional: ${mdmcRegionalUnit}`;
    const diyNationalSupportEligible = input?.responseClass === "A";

    const regionalCandidates = buildNationalPwmQrdCandidates({
      pwm,
      targetLat: resolved.targetLat,
      targetLng: resolved.targetLng,
      targetLabel: resolved.targetLabel,
      hazardType: resolved.hazardType,
      commsStatus: resolved.commsStatus,
    });

    const diySupportUnits: QrdCandidateUnit[] = diyNationalSupportEligible
      ? [
          {
            unitId: "mdmc_pwm_diy",
            sourceTable: "org_units",
            linkedOrgUnitId: "mdmc_pwm_diy",
            code: "MDMC-DIY-SUPPORT",
            name: "MDMC PWM DIY (Opsi Dukungan Nasional Kelas A)",
            category: "mdmc",
            categoryLabel: "Dukungan Nasional Lintas PWM",
            kabupaten: "DIY",
            lat: -7.8014,
            lng: 110.3695,
            distanceKm: regionalCandidates[0]?.distanceKm ?? 0,
            estimatedMinutes: 180,
            capacityStatus: "known",
            availableSummary:
              "Tim bantuan nasional lintas provinsi (mobilisasi udara/koordinasi MDMC PP)",
            availableResources: { relawan: 24, sar: 8, dokter: 2 },
            matchedCompetencies: ["kaji_cepat", "sar", "kesehatan", "manajemen_posko"],
            competencyMatchPct: 75,
            priorityScore: 70,
            whyThisUnit: {
              summary: `Opsi dukungan nasional MDMC PWM DIY untuk ${provinceName} karena skala respons mencapai Kelas A (mobilisasi melalui MDMC PP, bukan rute darat).`,
              distanceKm: regionalCandidates[0]?.distanceKm ?? 0,
              estimatedMinutes: 180,
              competencyMatchPct: 75,
              capacityNote:
                "Hanya dikerahkan sebagai dukungan nasional Kelas A atas koordinasi MDMC PP.",
              reasons: [
                "Skala respons Kelas A memungkinkan mobilisasi tim bantuan nasional dari PWM lain via MDMC PP.",
                "Bukan rute darat lintas pulau dari Yogyakarta.",
              ],
            },
            dataStatus: "SIMULASI",
          },
        ]
      : [];

    const nationalRouting: QrdNationalRoutingInfo = {
      isOutsideDiy: true,
      routingMode: "pwm_regional_coordination",
      provinceName,
      pwmCode: pwm.code,
      pwmName: pwm.name,
      mdmcRegionalUnit,
      coordinationLabel,
      summary: `Kejadian berada di Provinsi ${provinceName} (di luar 5 Kab/Kota DIY). Koordinasi dan penugasan relawan diarahkan langsung ke ${mdmcRegionalUnit} melalui jalur koordinasi MDMC PP.`,
      diyNationalSupportEligible,
      diySupportNote: diyNationalSupportEligible
        ? "Skala Kelas A: Tim MDMC PWM DIY tersedia sebagai opsi Dukungan Nasional melalui koordinasi MDMC PP."
        : "Unit armada darat DIY tidak dimobilisasi untuk kejadian luar DIY (dukungan lintas PWM hanya disiagakan bila skala mencapai Kelas A).",
    };

    const radioScript =
      resolved.commsStatus === "sinyal_putus"
        ? buildRadioDispatchScript({
            targetLabel: resolved.targetLabel,
            hazardType: resolved.hazardType,
            worldTime,
            selectedUnits: regionalCandidates,
            magnitude: resolved.magnitude,
          })
        : null;

    return {
      scenarioKey: resolved.scenarioKey,
      hazardType: resolved.hazardType,
      targetLabel: resolved.targetLabel,
      targetLat: resolved.targetLat,
      targetLng: resolved.targetLng,
      worldTime,
      commsStatus: resolved.commsStatus,
      routingScope: "national_pwm",
      nationalRouting,
      diySupportUnits,
      selectedUnits: regionalCandidates,
      allCandidates: [...regionalCandidates, ...diySupportUnits],
      unknownUnitCount: regionalCandidates.filter((u) => u.capacityStatus === "unknown")
        .length,
      unknownWarning: `Kapasitas rinci ${pwm.name} berstatus tahap pemetaan nasional (sebagian kapasitas tidak diketahui)`,
      radioScript,
      internalLabel: "Internal MDMC (usulan)",
      officialStatus: null,
      dataStatus: "SIMULASI",
    };
  }

  const allCandidates = buildCandidatesFromDbRows(
    orgs,
    assets,
    resolved.targetLat,
    resolved.targetLng,
    resolved.targetLabel,
    resolved.hazardType,
    resolved.commsStatus
  );

  const selectedUnits = selectBalancedFastestSquad(allCandidates, resolved.maxUnits);
  const unknownUnitCount = allCandidates.filter(
    (c) => c.capacityStatus === "unknown"
  ).length;
  const unknownWarning =
    unknownUnitCount > 0
      ? `sebagian kapasitas tidak diketahui (${unknownUnitCount} unit)`
      : null;

  const radioScript =
    resolved.commsStatus === "sinyal_putus"
      ? buildRadioDispatchScript({
          targetLabel: resolved.targetLabel,
          hazardType: resolved.hazardType,
          worldTime,
          selectedUnits,
          magnitude: resolved.magnitude,
        })
      : null;

  return {
    scenarioKey: resolved.scenarioKey,
    hazardType: resolved.hazardType,
    targetLabel: resolved.targetLabel,
    targetLat: resolved.targetLat,
    targetLng: resolved.targetLng,
    worldTime,
    commsStatus: resolved.commsStatus,
    routingScope: "diy_local",
    nationalRouting: null,
    selectedUnits,
    allCandidates,
    unknownUnitCount,
    unknownWarning,
    radioScript,
    internalLabel: "Internal MDMC (usulan)",
    officialStatus: null,
    dataStatus: "SIMULASI",
  };
}

export async function approveQrdDispatch(
  db: MdisDb,
  input: {
    scenarioKey?: QrdScenarioKey;
    hazardType?: HazardType;
    targetLabel?: string;
    targetLat?: number;
    targetLng?: number;
    unitIds?: string[];
    commsStatus?: QrdCommsStatus;
    magnitude?: number;
    provinceName?: string;
    regionScope?: "DIY" | "NASIONAL";
    responseClass?: "C" | "B" | "A";
    actorRole: string;
  }
): Promise<ApproveQrdDispatchResult> {
  if (
    !isValidRoleId(input.actorRole) ||
    !ROLE_MAP[input.actorRole].permissions.includes("qrd:dispatch")
  ) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${input.actorRole}' tidak memiliki izin 'qrd:dispatch' untuk menyetujui pengerahan cepat QRD.`,
    };
  }

  const plan = await computeQrdPlan(db, {
    scenarioKey: input.scenarioKey,
    hazardType: input.hazardType,
    targetLabel: input.targetLabel,
    targetLat: input.targetLat,
    targetLng: input.targetLng,
    commsStatus: input.commsStatus,
    magnitude: input.magnitude,
    provinceName: input.provinceName,
    regionScope: input.regionScope,
    responseClass: input.responseClass,
  });

  const requestedIds = new Set(input.unitIds ?? []);
  const chosenUnits =
    requestedIds.size > 0
      ? plan.allCandidates.filter((c) => requestedIds.has(c.unitId))
      : plan.selectedUnits;

  if (chosenUnits.length === 0) {
    return {
      ok: false,
      httpStatus: 422,
      code: "INVALID_INPUT",
      error: "Minimal satu unit persyarikatan yang valid harus dipilih untuk pengerahan QRD.",
    };
  }

  const existingDispatches = await db
    .select({ id: qrdDispatches.id })
    .from(qrdDispatches);

  const hashSuffix = createHash("sha256")
    .update(
      `${plan.worldTime}|${plan.scenarioKey}|${chosenUnits.map((u) => u.unitId).join(",")}|${existingDispatches.length}`
    )
    .digest("hex")
    .slice(0, 8);
  const dispatchId = `qrd_${hashSuffix}`;

  const compactUnits = chosenUnits.map((u) => ({
    unitId: u.unitId,
    name: u.name,
    category: u.category,
    distanceKm: u.distanceKm,
    estimatedMinutes: u.estimatedMinutes,
  }));

  const radioScript =
    plan.commsStatus === "sinyal_putus"
      ? buildRadioDispatchScript({
          targetLabel: plan.targetLabel,
          hazardType: plan.hazardType,
          worldTime: plan.worldTime,
          selectedUnits: chosenUnits,
          magnitude: input.magnitude,
        })
      : null;

  await db
    .insert(qrdDispatches)
    .values({
      id: dispatchId,
      scenarioKey: plan.scenarioKey,
      hazardType: plan.hazardType,
      targetLabel: plan.targetLabel,
      targetLat: plan.targetLat,
      targetLng: plan.targetLng,
      selectedUnitsJson: JSON.stringify(compactUnits),
      commsStatus: plan.commsStatus,
      radioScript: radioScript?.fullText ?? null,
      status: "disetujui",
      actorRole: input.actorRole,
      dispatchedAtWorldTime: plan.worldTime,
      dataStatus: "SIMULASI",
    })
    .onConflictDoNothing();

  // Terbitkan draf Surat Tugas relawan untuk unit yang dikerahkan (W10)
  const targetOrgIds = new Set<string>();
  for (const unit of chosenUnits) {
    targetOrgIds.add(unit.unitId);
    targetOrgIds.add(unit.linkedOrgUnitId);
    if (unit.category === "rs_pku") {
      targetOrgIds.add("mdmc_pwm_diy");
      targetOrgIds.add("mdmc_pdm_kota_yogyakarta");
    }
  }

  const [allPersonnel, existingAssignments] = await Promise.all([
    db.select().from(fictionalPersonnel).orderBy(asc(fictionalPersonnel.id)),
    db.select().from(volunteerAssignments),
  ]);

  const assignmentByPerson = new Map(
    existingAssignments.map((a) => [a.personnelId, a])
  );
  let nextSeq = existingAssignments.length + 1;

  const matchingPersonnel = allPersonnel
    .filter((p) => targetOrgIds.has(p.orgUnitId) && p.roleType !== "warga")
    .slice(0, 6);

  const issuedSuratTugas: IssuedSuratTugasSummary[] = [];

  for (const person of matchingPersonnel) {
    const existing = assignmentByPerson.get(person.id);
    const suratTugasNumber =
      existing?.suratTugasNumber ??
      `${String(nextSeq).padStart(3, "0")}/TGS/III.0/H/2026`;
    if (!existing?.suratTugasNumber) {
      nextSeq += 1;
    }

    const healthChecked = existing?.healthChecked ?? Boolean(person.healthChecked);
    const oriented = existing?.oriented ?? Boolean(person.oriented);
    const nextStatus = existing?.status === "bertugas" ? "bertugas" : "draf_tugas";

    if (existing) {
      await db
        .update(volunteerAssignments)
        .set({
          dispatchId,
          suratTugasNumber,
          suratTugasIssued: true,
          status: nextStatus,
          updatedByRole: input.actorRole,
          updatedAtWorldTime: plan.worldTime,
        })
        .where(eq(volunteerAssignments.id, existing.id));
    } else {
      await db.insert(volunteerAssignments).values({
        id: `va_${person.id}`,
        personnelId: person.id,
        poskoId: null,
        poskoName: plan.targetLabel,
        dispatchId,
        suratTugasNumber,
        suratTugasIssued: true,
        healthChecked,
        oriented,
        status: nextStatus,
        updatedByRole: input.actorRole,
        updatedAtWorldTime: plan.worldTime,
        dataStatus: "SIMULASI",
      });
    }

    issuedSuratTugas.push({
      personnelId: person.id,
      name: person.name,
      orgUnitId: person.orgUnitId,
      suratTugasNumber,
      suratTugasIssued: true,
      status: nextStatus,
    });
  }

  await db.insert(auditLogs).values({
    worldTime: plan.worldTime,
    actorRole: input.actorRole,
    action: "qrd.dispatch.approved",
    entityType: "qrd_dispatch",
    entityId: dispatchId,
    detailJson: JSON.stringify({
      scenarioKey: plan.scenarioKey,
      targetLabel: plan.targetLabel,
      commsStatus: plan.commsStatus,
      dispatchedUnitIds: compactUnits.map((u) => u.unitId),
      issuedSuratTugasCount: issuedSuratTugas.length,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    dispatch: {
      id: dispatchId,
      scenarioKey: plan.scenarioKey,
      hazardType: plan.hazardType,
      targetLabel: plan.targetLabel,
      targetLat: plan.targetLat,
      targetLng: plan.targetLng,
      selectedUnits: compactUnits,
      commsStatus: plan.commsStatus,
      radioScript: radioScript?.fullText ?? null,
      status: "disetujui",
      actorRole: input.actorRole,
      dispatchedAtWorldTime: plan.worldTime,
      source: "user",
      dataStatus: "SIMULASI",
    },
    issuedSuratTugas,
    radioScript,
    notifyTargets: chosenUnits.map((u) => ({ unitId: u.unitId, linkedOrgUnitId: u.linkedOrgUnitId, name: u.name })),
  };
}

function rowToDispatchDto(row: QrdDispatchRow): QrdDispatchDto {
  let selectedUnits: QrdDispatchDto["selectedUnits"] = [];
  try {
    selectedUnits = JSON.parse(row.selectedUnitsJson) as QrdDispatchDto["selectedUnits"];
  } catch {
    selectedUnits = [];
  }
  return {
    id: row.id,
    scenarioKey: row.scenarioKey as QrdScenarioKey,
    hazardType: row.hazardType as HazardType,
    targetLabel: row.targetLabel,
    targetLat: row.targetLat,
    targetLng: row.targetLng,
    selectedUnits,
    commsStatus: row.commsStatus as QrdCommsStatus,
    radioScript: row.radioScript,
    status: row.status,
    actorRole: row.actorRole,
    dispatchedAtWorldTime: row.dispatchedAtWorldTime,
    source: "user",
    dataStatus: "SIMULASI",
  };
}

export async function listQrdDispatches(db: MdisDb): Promise<QrdDispatchDto[]> {
  const [worldTime, savedRows] = await Promise.all([
    getCurrentWorldTimeIso(db),
    db
      .select()
      .from(qrdDispatches)
      .orderBy(desc(qrdDispatches.dispatchedAtWorldTime)),
  ]);

  const mins = hhmmToMinutes(isoToHhmm(worldTime));
  const projected: QrdDispatchDto[] = [];

  if (mins >= hhmmToMinutes("09:30")) {
    projected.push({
      id: "world_qrd_bab11_sleman",
      scenarioKey: "lahar_sleman",
      hazardType: "lahar_dingin",
      targetLabel: "Koridor Lahar Kali Gendol, Glagaharjo–Cangkringan (Sleman)",
      targetLat: -7.612,
      targetLng: 110.448,
      selectedUnits: [
        {
          unitId: "aum_klinik_cangkringan",
          name: "Klinik Pratama Muhammadiyah Cangkringan",
          category: "aum",
          distanceKm: 5.14,
          estimatedMinutes: 18,
        },
        {
          unitId: "mdmc_pdm_sleman",
          name: "MDMC PDM Sleman",
          category: "mdmc",
          distanceKm: 15.38,
          estimatedMinutes: 37,
        },
        {
          unitId: "aum_rs_pku_gamping",
          name: "RS PKU Muhammadiyah Gamping",
          category: "rs_pku",
          distanceKm: 25.38,
          estimatedMinutes: 52,
        },
      ],
      commsStatus: "normal",
      radioScript: null,
      status: "disetujui",
      actorRole: "operator_sleman",
      dispatchedAtWorldTime: "2026-12-07T10:00:00+07:00",
      source: "world",
      dataStatus: "SIMULASI",
    });
  }

  if (mins >= hhmmToMinutes("21:30")) {
    const quakeScript = buildRadioDispatchScript({
      targetLabel: "Episenter Gempa M5,9 Barat Daya Bantul (SIMULASI)",
      hazardType: "gempa",
      worldTime: "2026-12-07T21:30:00+07:00",
      magnitude: 5.9,
      selectedUnits: [
        {
          name: "SD Muhammadiyah Pundong",
          categoryLabel: "Amal Usaha (AUM)",
          distanceKm: 10.22,
          estimatedMinutes: 34,
        },
        {
          name: "MDMC PDM Bantul",
          categoryLabel: "Unit MDMC",
          distanceKm: 14.8,
          estimatedMinutes: 42,
        },
        {
          name: "RS PKU Muhammadiyah Bantul",
          categoryLabel: "RS PKU Muhammadiyah",
          distanceKm: 14.87,
          estimatedMinutes: 38,
        },
      ],
    });
    projected.push({
      id: "world_qrd_bab20_gempa",
      scenarioKey: "gempa_bantul",
      hazardType: "gempa",
      targetLabel: "Episenter Gempa M5,9 Barat Daya Bantul (SIMULASI)",
      targetLat: -8.02,
      targetLng: 110.31,
      selectedUnits: [
        {
          unitId: "aum_sd_pundong",
          name: "SD Muhammadiyah Pundong",
          category: "aum",
          distanceKm: 10.22,
          estimatedMinutes: 34,
        },
        {
          unitId: "aum_rs_pku_bantul",
          name: "RS PKU Muhammadiyah Bantul",
          category: "rs_pku",
          distanceKm: 14.87,
          estimatedMinutes: 38,
        },
        {
          unitId: "mdmc_pdm_bantul",
          name: "MDMC PDM Bantul",
          category: "mdmc",
          distanceKm: 14.8,
          estimatedMinutes: 42,
        },
      ],
      commsStatus: "sinyal_putus",
      radioScript: quakeScript.fullText,
      status: "disetujui",
      actorRole: "operator_diy",
      dispatchedAtWorldTime: "2026-12-07T21:30:00+07:00",
      source: "world",
      dataStatus: "SIMULASI",
    });
  }

  return [...savedRows.map(rowToDispatchDto), ...projected];
}
