import { asc } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { aumAssets, orgUnits } from "@/db/schema";
import { hhmmToMinutes, isoToHhmm } from "@/lib/time";
import {
  aggregateAvailableCapacity,
  computeNeedsProfile,
  type AvailableCapacitySummary,
  type CapacityUnitRecord,
  type NeedsProfileResult,
} from "./needsProfile";
import {
  computeScenarioBantulImpact,
  computeScenarioImpactsAt,
  computeScenarioLahar,
  computeScenarioSlemanImpact,
} from "@/lib/world/scenario";

export type ResponseClassCode = "PANTAU" | "C" | "B" | "A";

export const RESPONSE_CLASS_RANK: Record<ResponseClassCode, number> = {
  PANTAU: 0,
  C: 1,
  B: 2,
  A: 3,
};

export interface ResponseClassMetadata {
  code: ResponseClassCode;
  skala: "Pemantauan" | "Daerah" | "Wilayah" | "Nasional";
  title: string;
  poskorType: "Pusdalops (Pemantauan)" | "Poskorda" | "Poskorwil" | "Poskornas";
  proposerUnit: string;
  approverUnit: string;
  approverRoleIds: readonly string[];
  deputyTitle: string;
  ruleRef: string;
  badgeLabel: string;
}

export const RESPONSE_CLASS_META: Record<ResponseClassCode, ResponseClassMetadata> = {
  PANTAU: {
    code: "PANTAU",
    skala: "Pemantauan",
    title: "Status Pemantauan (Belum Perlu Penanganan Darurat)",
    poskorType: "Pusdalops (Pemantauan)",
    proposerUnit: "Operator Pusdalops MDMC PDM",
    approverUnit: "Ketua MDMC PDM",
    approverRoleIds: ["ketua_mdmc_diy", "operator_sleman", "operator_bantul"],
    deputyTitle: "Wakil Ketua MDMC PDM (Tercatat)",
    ruleRef: "PDB2019 hlm. 4",
    badgeLabel: "PANTAU · PEMANTAUAN",
  },
  C: {
    code: "C",
    skala: "Daerah",
    title: "Kelas Respons C — Skala Daerah (Kabupaten/Kota)",
    poskorType: "Poskorda",
    proposerUnit: "MDMC PDM",
    approverUnit: "PDM (Pimpinan Daerah Muhammadiyah)",
    approverRoleIds: ["pimpinan_pdm_sleman", "pimpinan_pdm_bantul"],
    deputyTitle: "Wakil Ketua PDM (Tercatat)",
    ruleRef: "PDB2019 hlm. 24; Qaidah UPP Ps. 11",
    badgeLabel: "KELAS C · DAERAH",
  },
  B: {
    code: "B",
    skala: "Wilayah",
    title: "Kelas Respons B — Skala Wilayah (Provinsi DIY)",
    poskorType: "Poskorwil",
    proposerUnit: "MDMC PWM DIY",
    approverUnit: "PWM (Pimpinan Wilayah Muhammadiyah)",
    approverRoleIds: ["pimpinan_pwm"],
    deputyTitle: "Wakil Ketua PWM DIY (Tercatat)",
    ruleRef: "PDB2019 hlm. 16; Qaidah UPP Ps. 11",
    badgeLabel: "KELAS B · WILAYAH",
  },
  A: {
    code: "A",
    skala: "Nasional",
    title: "Kelas Respons A — Skala Nasional (Lintas Provinsi / Kapasitas Wilayah < 50%)",
    poskorType: "Poskornas",
    proposerUnit: "MDMC Pimpinan Pusat",
    approverUnit: "PP Muhammadiyah (Pimpinan Pusat)",
    approverRoleIds: ["admin_pusat"],
    deputyTitle: "Wakil Ketua / Sekretaris PP Muhammadiyah (Tercatat)",
    ruleRef: "PDB2019 hlm. 16; Qaidah UPP Ps. 11",
    badgeLabel: "KELAS A · NASIONAL",
  },
};

export interface CoreNeedsRequired {
  relawanTotal: number;
  medisTotal: number;
  ambulans: number;
  dapurUmum: number;
  tenagaPosyan: number;
}

export interface CoreNeedComparisonRow {
  key: keyof CoreNeedsRequired;
  label: string;
  unit: string;
  required: number;
  availableDaerah: number;
  availableWilayah: number;
  ratioDaerah: number;
  rawRatioDaerah: number;
  ratioWilayah: number;
  rawRatioWilayah: number;
}

export interface CriterionEvaluationRow {
  id: string;
  targetClass: ResponseClassCode;
  criterion: string;
  threshold: string;
  actualValue: string;
  met: boolean;
}

export interface EscalationCheckInput {
  proposedClass: ResponseClassCode;
  proposedAtIso: string;
  approvedAtIso: string | null;
  nowIso: string;
}

export interface EscalationCheckResult {
  proposedClass: ResponseClassCode;
  elapsedMinutes: number;
  thresholdMinutes: 60;
  isOverdue: boolean;
  reminderSent: boolean;
  escalatedToDeputy: boolean;
  approverUnit: string;
  deputyTitle: string;
  message: string;
}

export interface ResponseClassInput {
  kabupatenList: readonly string[];
  provinsiCount: number;
  displacedPeople: number;
  injuredPeople: number;
  affectedPeople?: number;
  kalurahanCount?: number;
  coreRequired: CoreNeedsRequired;
  daerahCapacity: AvailableCapacitySummary;
  wilayahCapacity: AvailableCapacitySummary;
  currentApprovedClass?: ResponseClassCode | null;
  downgradeApprovedByPreviousLevel?: boolean;
  proposedAtIso?: string;
  approvedAtIso?: string | null;
  nowIso?: string;
}

export interface ResponseClassEvaluation {
  computedClass: ResponseClassCode;
  proposedClass: ResponseClassCode;
  skala: ResponseClassMetadata["skala"];
  title: string;
  poskorType: ResponseClassMetadata["poskorType"];
  proposerUnit: string;
  approverUnit: string;
  approverRoleIds: readonly string[];
  deputyTitle: string;
  badgeLabel: string;
  /** Gaya visual wajib terpisah dari palet warna Siaga (AGENTS.md §4.9) */
  badgeStyle: "kelas-respons-badge";
  kabupatenList: string[];
  kabupatenCount: number;
  provinsiCount: number;
  affectedPeople: number;
  displacedPeople: number;
  injuredPeople: number;
  kalurahanCount: number;
  rasioCukupDaerah: number;
  rasioCukupWilayah: number;
  bottleneckDaerahKey: string;
  bottleneckWilayahKey: string;
  coreNeeds: CoreNeedComparisonRow[];
  criteriaTable: CriterionEvaluationRow[];
  daerahCapacity: AvailableCapacitySummary;
  wilayahCapacity: AvailableCapacitySummary;
  downgradeBlocked: boolean;
  downgradeBlockedReason: string | null;
  downgradeRequiresApprover: string | null;
  escalation: EscalationCheckResult | null;
  rationale: string[];
  ruleRef: string;
  /** ATURAN MUTLAK (AGENTS.md §4.1) */
  internalLabel: "Internal MDMC (usulan)";
  officialStatus: null;
  dataStatus: "SIMULASI";
}

export interface WhatIfInput {
  faktor_dampak: number;
  tambah_provinsi: boolean;
  baseHhmm?: string;
  seed?: number;
}

export interface WhatIfResult {
  sandboxOnly: true;
  mutatedWorld: false;
  input: {
    faktor_dampak: number;
    tambah_provinsi: boolean;
    baseHhmm: string;
    seed: number;
  };
  baseline: ResponseClassEvaluation;
  whatIf: ResponseClassEvaluation;
  internalLabel: "Internal MDMC (usulan)";
  officialStatus: null;
  dataStatus: "SIMULASI";
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseCapacityJson(raw: string | null): Record<string, number> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const num = Number(v);
      if (Number.isFinite(num)) {
        out[k] = num;
      }
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Memuat kapasitas tersedia dari DB (khusus unit `known`, mengecualikan `level === "pusat"`
 * agar kapasitas Pimpinan Pusat tidak pernah tercampur ke kapasitas Daerah atau Wilayah DIY).
 * Unit berstatus `unknown` tidak pernah dihitung sebagai tersedia (AGENTS.md §4.8).
 */
export async function loadOperationalCapacityFromDb(
  db: MdisDb,
  kabupatenFilter?: readonly string[]
): Promise<AvailableCapacitySummary> {
  const [orgs, assets] = await Promise.all([
    db
      .select({
        id: orgUnits.id,
        name: orgUnits.name,
        level: orgUnits.level,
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

  const diyOrgs = orgs.filter((o) => o.level !== "pusat");

  const records: CapacityUnitRecord[] = [
    ...diyOrgs.map((o) => ({
      id: o.id,
      name: o.name,
      kind: "org_unit" as const,
      kabupaten: o.kabupaten,
      capacityStatus: o.capacityStatus,
      capacity:
        o.capacityStatus === "known" ? parseCapacityJson(o.capacityJson) : null,
    })),
    ...assets.map((a) => ({
      id: a.id,
      name: a.name,
      kind: "aum_asset" as const,
      kabupaten: a.kabupaten,
      capacityStatus: a.capacityStatus,
      capacity:
        a.capacityStatus === "known" ? parseCapacityJson(a.capacityJson) : null,
    })),
  ];

  return aggregateAvailableCapacity(records, kabupatenFilter);
}

function getRowRequired(profile: NeedsProfileResult, key: string): number {
  return profile.rows.find((r) => r.key === key)?.required ?? 0;
}

/**
 * Mengekstrak 5 kebutuhan inti (MASTER-PROMPT §4.2) dari hasil `computeNeedsProfile`:
 * 1. relawanTotal (total 10 kompetensi relawan)
 * 2. medisTotal (dokter + perawat)
 * 3. ambulans
 * 4. dapurUmum (unit dapur umum)
 * 5. tenagaPosyan (manajemen posko + data-info + psikososial + dapur umum relawan + logistik + pendidikan darurat)
 */
export function extractCoreNeedsFromProfile(
  profile: NeedsProfileResult
): CoreNeedsRequired {
  const manajemenPosko = getRowRequired(profile, "kompetensi_manajemen_posko");
  const dataInfo = getRowRequired(profile, "kompetensi_data_info");
  const psikososial = getRowRequired(profile, "kompetensi_psikososial");
  const dapurUmumRelawan = getRowRequired(profile, "kompetensi_dapur_umum");
  const logistik = getRowRequired(profile, "kompetensi_logistik");
  const pendidikanDarurat = getRowRequired(
    profile,
    "kompetensi_pendidikan_darurat"
  );

  return {
    relawanTotal: profile.totals.totalKompetensiRelawan,
    medisTotal: profile.totals.tenagaMedisTotal,
    ambulans: getRowRequired(profile, "peralatan_ambulans"),
    dapurUmum: profile.totals.dapurUmumTeams,
    tenagaPosyan:
      manajemenPosko +
      dataInfo +
      psikososial +
      dapurUmumRelawan +
      logistik +
      pendidikanDarurat,
  };
}

export function sumCoreNeeds(
  list: readonly CoreNeedsRequired[]
): CoreNeedsRequired {
  return list.reduce<CoreNeedsRequired>(
    (acc, item) => ({
      relawanTotal: acc.relawanTotal + item.relawanTotal,
      medisTotal: acc.medisTotal + item.medisTotal,
      ambulans: acc.ambulans + item.ambulans,
      dapurUmum: acc.dapurUmum + item.dapurUmum,
      tenagaPosyan: acc.tenagaPosyan + item.tenagaPosyan,
    }),
    {
      relawanTotal: 0,
      medisTotal: 0,
      ambulans: 0,
      dapurUmum: 0,
      tenagaPosyan: 0,
    }
  );
}

/**
 * Pemeriksaan eskalasi usulan kelas yang tidak dijawab > 60 menit dunia
 * (MASTER-PROMPT §4.2). 100% deterministik tanpa jam dinding.
 */
export function checkProposalEscalation(
  input: EscalationCheckInput
): EscalationCheckResult {
  const meta = RESPONSE_CLASS_META[input.proposedClass];
  const startMin = hhmmToMinutes(isoToHhmm(input.proposedAtIso));
  const nowMin = hhmmToMinutes(isoToHhmm(input.nowIso));
  const elapsedMinutes = Math.max(0, nowMin - startMin);

  if (input.approvedAtIso !== null) {
    return {
      proposedClass: input.proposedClass,
      elapsedMinutes,
      thresholdMinutes: 60,
      isOverdue: false,
      reminderSent: false,
      escalatedToDeputy: false,
      approverUnit: meta.approverUnit,
      deputyTitle: meta.deputyTitle,
      message: `Usulan Kelas ${input.proposedClass} telah mendapat keputusan pada ${isoToHhmm(input.approvedAtIso)} WIB.`,
    };
  }

  const isOverdue = elapsedMinutes > 60;
  return {
    proposedClass: input.proposedClass,
    elapsedMinutes,
    thresholdMinutes: 60,
    isOverdue,
    reminderSent: isOverdue,
    escalatedToDeputy: isOverdue,
    approverUnit: meta.approverUnit,
    deputyTitle: meta.deputyTitle,
    message: isOverdue
      ? `Usulan Kelas ${input.proposedClass} belum dijawab selama ${elapsedMinutes} menit dunia (> 60 menit) — pengingat dikirim dan dieskalasikan ke ${meta.deputyTitle}.`
      : `Usulan Kelas ${input.proposedClass} menunggu persetujuan ${meta.approverUnit} (${elapsedMinutes}/60 menit dunia).`,
  };
}

/**
 * Mesin murni evaluasi Kelas Respons C / B / A / PANTAU berdasarkan MASTER-PROMPT §4.2:
 * - Kelas A (Nasional / Poskornas): provinsi_terdampak >= 2 ATAU rasio_cukup_wilayah < 0.5
 * - Kelas B (Wilayah / Poskorwil): kabupaten_terdampak >= 2 ATAU rasio_cukup_daerah < 0.8
 * - Kelas C (Daerah / Poskorda): ada pengungsi/korban dan syarat A/B tidak terpenuhi
 * - PANTAU: tidak ada pengungsi/korban
 * - Tidak pernah turun otomatis; turun kelas butuh persetujuan eksplisit level sebelumnya.
 */
export function evaluateResponseClass(
  input: ResponseClassInput
): ResponseClassEvaluation {
  const kabupatenList = Array.from(new Set(input.kabupatenList.filter(Boolean)));
  const kabupatenCount = kabupatenList.length;
  const provinsiCount = Math.max(1, Math.round(input.provinsiCount));
  const displacedPeople = Math.max(0, Math.round(input.displacedPeople));
  const injuredPeople = Math.max(0, Math.round(input.injuredPeople));
  const affectedPeople = Math.max(
    displacedPeople,
    Math.round(input.affectedPeople ?? displacedPeople)
  );
  const kalurahanCount = Math.max(0, Math.round(input.kalurahanCount ?? 0));

  const dTotals = input.daerahCapacity.totals;
  const wTotals = input.wilayahCapacity.totals;

  const metricSpecs: ReadonlyArray<{
    key: keyof CoreNeedsRequired;
    label: string;
    unit: string;
    required: number;
    availableDaerah: number;
    availableWilayah: number;
  }> = [
    {
      key: "relawanTotal",
      label: "Relawan Total (10 Kompetensi)",
      unit: "orang",
      required: input.coreRequired.relawanTotal,
      availableDaerah: dTotals.relawan,
      availableWilayah: wTotals.relawan,
    },
    {
      key: "medisTotal",
      label: "Tenaga Medis (Dokter + Perawat)",
      unit: "orang",
      required: input.coreRequired.medisTotal,
      availableDaerah: dTotals.dokter + dTotals.perawat,
      availableWilayah: wTotals.dokter + wTotals.perawat,
    },
    {
      key: "ambulans",
      label: "Ambulans Siaga",
      unit: "unit",
      required: input.coreRequired.ambulans,
      availableDaerah: dTotals.ambulans,
      availableWilayah: wTotals.ambulans,
    },
    {
      key: "dapurUmum",
      label: "Unit Dapur Umum",
      unit: "unit",
      required: input.coreRequired.dapurUmum,
      availableDaerah: dTotals.dapurUmum,
      availableWilayah: wTotals.dapurUmum,
    },
    {
      key: "tenagaPosyan",
      label: "Tenaga Posyan (Posko, Data, Psikososial, Dapur, Logistik, Pendidikan)",
      unit: "orang",
      required: input.coreRequired.tenagaPosyan,
      availableDaerah: dTotals.posyanTim,
      availableWilayah: wTotals.posyanTim,
    },
  ];

  const coreNeeds: CoreNeedComparisonRow[] = metricSpecs.map((m) => {
    const rawDaerah = m.required <= 0 ? 1 : m.availableDaerah / m.required;
    const rawWilayah = m.required <= 0 ? 1 : m.availableWilayah / m.required;
    return {
      key: m.key,
      label: m.label,
      unit: m.unit,
      required: m.required,
      availableDaerah: m.availableDaerah,
      availableWilayah: m.availableWilayah,
      ratioDaerah: round2(Math.min(1, rawDaerah)),
      rawRatioDaerah: round2(rawDaerah),
      ratioWilayah: round2(Math.min(1, rawWilayah)),
      rawRatioWilayah: round2(rawWilayah),
    };
  });

  // Rasio kecukupan = bottleneck minimum pada kebutuhan inti yang required > 0
  const activeMetrics = coreNeeds.filter((row) => row.required > 0);
  let rasioCukupDaerah = 1;
  let rasioCukupWilayah = 1;
  let bottleneckDaerahKey = "tidak_ada";
  let bottleneckWilayahKey = "tidak_ada";

  if (activeMetrics.length > 0) {
    let minD = activeMetrics[0]!;
    let minW = activeMetrics[0]!;
    for (const row of activeMetrics) {
      if (row.rawRatioDaerah < minD.rawRatioDaerah) {
        minD = row;
      }
      if (row.rawRatioWilayah < minW.rawRatioWilayah) {
        minW = row;
      }
    }
    rasioCukupDaerah = minD.ratioDaerah;
    rasioCukupWilayah = minW.ratioWilayah;
    bottleneckDaerahKey = minD.key;
    bottleneckWilayahKey = minW.key;
  }

  const hasEmergencyImpact = displacedPeople > 0 || injuredPeople > 0;
  const a1Met = provinsiCount >= 2;
  const a2Met = hasEmergencyImpact && rasioCukupWilayah < 0.5;
  const b1Met = hasEmergencyImpact && kabupatenCount >= 2;
  const b2Met = hasEmergencyImpact && rasioCukupDaerah < 0.8;
  const c1Met = hasEmergencyImpact;

  let computedClass: ResponseClassCode = "PANTAU";
  if (a1Met || a2Met) {
    computedClass = "A";
  } else if (b1Met || b2Met) {
    computedClass = "B";
  } else if (c1Met) {
    computedClass = "C";
  }

  // Aturan anti-turun otomatis (MASTER-PROMPT §4.2)
  let proposedClass: ResponseClassCode = computedClass;
  let downgradeBlocked = false;
  let downgradeBlockedReason: string | null = null;
  let downgradeRequiresApprover: string | null = null;

  if (
    input.currentApprovedClass &&
    RESPONSE_CLASS_RANK[computedClass] <
      RESPONSE_CLASS_RANK[input.currentApprovedClass]
  ) {
    const prevMeta = RESPONSE_CLASS_META[input.currentApprovedClass];
    if (!input.downgradeApprovedByPreviousLevel) {
      proposedClass = input.currentApprovedClass;
      downgradeBlocked = true;
      downgradeRequiresApprover = prevMeta.approverUnit;
      downgradeBlockedReason = `Kelas Respons tidak pernah turun otomatis; penurunan dari Kelas ${input.currentApprovedClass} ke ${computedClass} memerlukan persetujuan eksplisit ${prevMeta.approverUnit}.`;
    }
  }

  const meta = RESPONSE_CLASS_META[proposedClass];

  const criteriaTable: CriterionEvaluationRow[] = [
    {
      id: "A1",
      targetClass: "A",
      criterion: "Provinsi terdampak >= 2 (lintas provinsi)",
      threshold: ">= 2 provinsi",
      actualValue: `${provinsiCount} provinsi`,
      met: a1Met,
    },
    {
      id: "A2",
      targetClass: "A",
      criterion: "Rasio kecukupan kapasitas Wilayah (DIY) < 0,50 (50%)",
      threshold: "< 0,50",
      actualValue: `${rasioCukupWilayah.toFixed(2)} (${Math.round(rasioCukupWilayah * 100)}%)`,
      met: a2Met,
    },
    {
      id: "B1",
      targetClass: "B",
      criterion: "Kabupaten/kota terdampak >= 2",
      threshold: ">= 2 kabupaten",
      actualValue: `${kabupatenCount} kabupaten (${kabupatenList.join(", ") || "-"})`,
      met: b1Met,
    },
    {
      id: "B2",
      targetClass: "B",
      criterion: "Rasio kecukupan kapasitas Daerah < 0,80 (80%)",
      threshold: "< 0,80",
      actualValue: `${rasioCukupDaerah.toFixed(2)} (${Math.round(rasioCukupDaerah * 100)}%)`,
      met: b2Met,
    },
    {
      id: "C1",
      targetClass: "C",
      criterion: "Ada pengungsi atau korban luka & syarat Kelas A/B belum terpenuhi",
      threshold: "pengungsi > 0 atau luka > 0",
      actualValue: `${displacedPeople.toLocaleString("id-ID")} pengungsi · ${injuredPeople} luka`,
      met: c1Met && !a1Met && !a2Met && !b1Met && !b2Met,
    },
  ];

  const rationale: string[] = [];
  if (a1Met) {
    rationale.push(
      `Dampak lintas provinsi (${provinsiCount} provinsi >= 2) memenuhi kriteria Kelas A (Skala Nasional / Poskornas).`
    );
  }
  if (a2Met) {
    rationale.push(
      `Rasio kecukupan kapasitas Wilayah DIY (${(rasioCukupWilayah * 100).toFixed(0)}%) turun di bawah ambang 50% (bottleneck: ${bottleneckWilayahKey}) -> Kelas A.`
    );
  }
  if (!a1Met && !a2Met && b1Met) {
    rationale.push(
      `${kabupatenCount} kabupaten terdampak (${kabupatenList.join(" & ")}) memenuhi kriteria Kelas B (Skala Wilayah / Poskorwil).`
    );
  }
  if (!a1Met && !a2Met && b2Met) {
    rationale.push(
      `Rasio kecukupan kapasitas Daerah (${(rasioCukupDaerah * 100).toFixed(0)}%) di bawah 80% (bottleneck: ${bottleneckDaerahKey}) -> Kelas B.`
    );
  }
  if (computedClass === "C") {
    rationale.push(
      `1 kabupaten terdampak (${kabupatenList[0] ?? "Sleman"}) dengan rasio kecukupan Daerah ${(rasioCukupDaerah * 100).toFixed(0)}% (>= 80%) -> Kelas C (Skala Daerah / Poskorda).`
    );
  }
  if (computedClass === "PANTAU") {
    rationale.push(
      "Belum terdapat pengungsi atau korban luka terkonfirmasi -> status pemantauan (PANTAU)."
    );
  }
  if (downgradeBlocked && downgradeBlockedReason) {
    rationale.push(downgradeBlockedReason);
  }
  if (input.daerahCapacity.unknownWarning) {
    rationale.push(
      `Kejujuran kapasitas Daerah: ${input.daerahCapacity.unknownWarning} — unit unknown tidak dihitung tersedia dan tidak menurunkan Kelas Respons.`
    );
  }

  const escalation =
    input.proposedAtIso && input.nowIso
      ? checkProposalEscalation({
          proposedClass,
          proposedAtIso: input.proposedAtIso,
          approvedAtIso: input.approvedAtIso ?? null,
          nowIso: input.nowIso,
        })
      : null;

  return {
    computedClass,
    proposedClass,
    skala: meta.skala,
    title: meta.title,
    poskorType: meta.poskorType,
    proposerUnit: meta.proposerUnit,
    approverUnit: meta.approverUnit,
    approverRoleIds: meta.approverRoleIds,
    deputyTitle: meta.deputyTitle,
    badgeLabel: meta.badgeLabel,
    badgeStyle: "kelas-respons-badge",
    kabupatenList,
    kabupatenCount,
    provinsiCount,
    affectedPeople,
    displacedPeople,
    injuredPeople,
    kalurahanCount,
    rasioCukupDaerah,
    rasioCukupWilayah,
    bottleneckDaerahKey,
    bottleneckWilayahKey,
    coreNeeds,
    criteriaTable,
    daerahCapacity: input.daerahCapacity,
    wilayahCapacity: input.wilayahCapacity,
    downgradeBlocked,
    downgradeBlockedReason,
    downgradeRequiresApprover,
    escalation,
    rationale,
    ruleRef: meta.ruleRef,
    internalLabel: "Internal MDMC (usulan)",
    officialStatus: null,
    dataStatus: "SIMULASI",
  };
}

function buildScenarioCoreNeeds(
  hhmm: string,
  seed: number,
  factor = 1
): {
  kabupatenList: string[];
  affectedPeople: number;
  displacedPeople: number;
  injuredPeople: number;
  kalurahanCount: number;
  coreRequired: CoreNeedsRequired;
} {
  const scaledFactor = Math.max(1, factor);
  const snap = computeScenarioImpactsAt(hhmm, seed);
  const lahar = snap.sleman ? computeScenarioLahar(seed) : null;

  const coreParts: CoreNeedsRequired[] = [];
  const kabList: string[] = [];
  let affected = 0;
  let displaced = 0;
  let injured = 0;
  let kalurahan = 0;

  if (snap.sleman) {
    const sAffected = Math.round(snap.sleman.affectedPeople * scaledFactor);
    const sDisplaced = Math.round(snap.sleman.displacedPeople * scaledFactor);
    const sInjured = Math.round(snap.sleman.injuredPeople * scaledFactor);
    const sHouseholds = Math.round(snap.sleman.householdsAffected * scaledFactor);
    const sChildren = Math.round(snap.sleman.vulnerable.totalAnak * scaledFactor);
    const sKal = Math.max(1, Math.round(snap.sleman.kalurahanCount * scaledFactor));

    const slemanProfile = computeNeedsProfile({
      hazardType: "lahar_dingin",
      affectedPeople: sAffected,
      displacedPeople: sDisplaced,
      injuredPeople: sInjured,
      householdsAffected: sHouseholds,
      childrenCount: sChildren,
      kalurahanCount: sKal,
      kabupatenList: ["Sleman"],
      riverLengthKm: (lahar?.activeReachKm ?? 10) * scaledFactor,
    });
    coreParts.push(extractCoreNeedsFromProfile(slemanProfile));
    kabList.push("Sleman");
    affected += sAffected;
    displaced += sDisplaced;
    injured += sInjured;
    kalurahan += sKal;
  }

  if (snap.bantul) {
    const bAffected = Math.round(snap.bantul.affectedPeople * scaledFactor);
    const bDisplaced = Math.round(snap.bantul.displacedPeople * scaledFactor);
    const bInjured = Math.round(snap.bantul.injuredPeople * scaledFactor);
    const bHouseholds = Math.round(snap.bantul.householdsAffected * scaledFactor);
    const bChildren = Math.round(snap.bantul.vulnerable.totalAnak * scaledFactor);
    const bKal = Math.max(1, Math.round(snap.bantul.kalurahanCount * scaledFactor));

    const bantulProfile = computeNeedsProfile({
      hazardType: "banjir",
      affectedPeople: bAffected,
      displacedPeople: bDisplaced,
      injuredPeople: bInjured,
      householdsAffected: bHouseholds,
      childrenCount: bChildren,
      kalurahanCount: bKal,
      kabupatenList: ["Bantul"],
    });
    coreParts.push(extractCoreNeedsFromProfile(bantulProfile));
    kabList.push("Bantul");
    affected += bAffected;
    displaced += bDisplaced;
    injured += bInjured;
    kalurahan += bKal;
  }

  return {
    kabupatenList: kabList,
    affectedPeople: affected,
    displacedPeople: displaced,
    injuredPeople: injured,
    kalurahanCount: kalurahan,
    coreRequired: sumCoreNeeds(coreParts),
  };
}

/**
 * Evaluasi Kelas Respons berbasis skenario nyata 7 Desember 2026 & kapasitas DB
 * (tanpa mutasi DB).
 */
export async function evaluateScenarioResponseClassAt(
  db: MdisDb,
  hhmm: string,
  seed = 2026,
  options?: {
    currentApprovedClass?: ResponseClassCode | null;
    downgradeApprovedByPreviousLevel?: boolean;
    proposedAtIso?: string;
    approvedAtIso?: string | null;
    nowIso?: string;
  }
): Promise<ResponseClassEvaluation> {
  const scenarioNeeds = buildScenarioCoreNeeds(hhmm, seed, 1);
  const daerahFilter =
    scenarioNeeds.kabupatenList.length > 0
      ? scenarioNeeds.kabupatenList
      : ["Sleman"];

  const [daerahCapacity, wilayahCapacity] = await Promise.all([
    loadOperationalCapacityFromDb(db, daerahFilter),
    loadOperationalCapacityFromDb(db),
  ]);

  return evaluateResponseClass({
    kabupatenList: scenarioNeeds.kabupatenList,
    provinsiCount: 1,
    affectedPeople: scenarioNeeds.affectedPeople,
    displacedPeople: scenarioNeeds.displacedPeople,
    injuredPeople: scenarioNeeds.injuredPeople,
    kalurahanCount: scenarioNeeds.kalurahanCount,
    coreRequired: scenarioNeeds.coreRequired,
    daerahCapacity,
    wilayahCapacity,
    currentApprovedClass: options?.currentApprovedClass ?? null,
    downgradeApprovedByPreviousLevel:
      options?.downgradeApprovedByPreviousLevel ?? false,
    proposedAtIso: options?.proposedAtIso,
    approvedAtIso: options?.approvedAtIso,
    nowIso: options?.nowIso,
  });
}

/**
 * Simulasi "Bagaimana Jika" (What-If) 100% di memori & non-mutatif (tidak menulis
 * ke world_events, audit_logs, sim_snapshots, atau world_state -> fingerprint tetap identik).
 */
export async function runWhatIfResponseClass(
  db: MdisDb,
  input: WhatIfInput
): Promise<WhatIfResult> {
  const seed = input.seed ?? 2026;
  const factor = Math.max(1, Math.min(5, Number(input.faktor_dampak)));
  const requestedHhmm = input.baseHhmm ?? "13:20";
  // Jika jam dunia masih pagi sebelum ada kejadian (mis. 05:30), pakai baseline 13:20 agar What-If bermakna
  const baseHhmm =
    hhmmToMinutes(requestedHhmm) < hhmmToMinutes("08:10")
      ? "13:20"
      : requestedHhmm;

  const baseline = await evaluateScenarioResponseClassAt(db, baseHhmm, seed);
  const scaledNeeds = buildScenarioCoreNeeds(baseHhmm, seed, factor);
  const daerahFilter =
    scaledNeeds.kabupatenList.length > 0
      ? scaledNeeds.kabupatenList
      : ["Sleman"];

  const [daerahCapacity, wilayahCapacity] = await Promise.all([
    loadOperationalCapacityFromDb(db, daerahFilter),
    loadOperationalCapacityFromDb(db),
  ]);

  const provinsiCount = input.tambah_provinsi ? 2 : 1;
  const whatIf = evaluateResponseClass({
    kabupatenList: input.tambah_provinsi
      ? [...scaledNeeds.kabupatenList, "Klaten (Jawa Tengah — Simulasi)"]
      : scaledNeeds.kabupatenList,
    provinsiCount,
    affectedPeople: scaledNeeds.affectedPeople,
    displacedPeople: scaledNeeds.displacedPeople,
    injuredPeople: scaledNeeds.injuredPeople,
    kalurahanCount: scaledNeeds.kalurahanCount,
    coreRequired: scaledNeeds.coreRequired,
    daerahCapacity,
    wilayahCapacity,
  });

  return {
    sandboxOnly: true,
    mutatedWorld: false,
    input: {
      faktor_dampak: factor,
      tambah_provinsi: Boolean(input.tambah_provinsi),
      baseHhmm,
      seed,
    },
    baseline,
    whatIf,
    internalLabel: "Internal MDMC (usulan)",
    officialStatus: null,
    dataStatus: "SIMULASI",
  };
}

/**
 * Helper cepat untuk menghitung rasio & kelas Sleman 09:30 secara deterministik dari kapasitas DB.
 */
export async function computeSlemanAndBantulClassSummary(
  db: MdisDb,
  seed = 2026
): Promise<{
  sleman0930: ResponseClassEvaluation;
  diy1320: ResponseClassEvaluation;
  slemanImpact: ReturnType<typeof computeScenarioSlemanImpact>;
  bantulImpact: ReturnType<typeof computeScenarioBantulImpact>;
}> {
  const [sleman0930, diy1320] = await Promise.all([
    evaluateScenarioResponseClassAt(db, "09:30", seed),
    evaluateScenarioResponseClassAt(db, "13:20", seed),
  ]);
  return {
    sleman0930,
    diy1320,
    slemanImpact: computeScenarioSlemanImpact(seed),
    bantulImpact: computeScenarioBantulImpact(seed),
  };
}
