import { createHash } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import {
  auditLogs,
  lazismuDistributions,
  lazismuDonations,
  lazismuReports,
  worldState,
  type LazismuDistributionRow,
  type LazismuDonationRow,
  type LazismuReportRow,
} from "@/db/schema";
import { ROLE_MAP, isValidRoleId } from "@/lib/auth/roles";
import { getWorldOperationalFacts } from "@/lib/world/facts";
import { WORLD_START_ISO, hhmmToIso, hhmmToMinutes, isoToHhmm } from "@/lib/time";
import {
  LAZISMU_FICTIVE_ACCOUNTS,
  type FictiveBankAccount,
} from "@/lib/constants/ops";

export { LAZISMU_FICTIVE_ACCOUNTS, type FictiveBankAccount };

export const LAZISMU_AUDIT_LPPK_STATUS = "Belum" as const;
export const LAZISMU_AUDIT_LPPK_LABEL = "Diaudit LPPK: Belum" as const;
export const LAZISMU_REQUIRED_CC_UNITS = ["mdmc_pp", "lazismu_pp"] as const;

export type DonationType = "uang" | "natura";
export type SpmSector = "pangan" | "kesehatan" | "hunian" | "air_sanitasi";

export interface LazismuDonationDto {
  id: string;
  donationType: DonationType;
  donorLabel: string;
  accountNumber: string;
  amountIdr: number;
  itemName: string | null;
  quantity: number;
  unit: string | null;
  notes: string | null;
  actorRole: string;
  receivedAtWorldTime: string;
  source: "user" | "world";
  dataStatus: "SIMULASI";
}

export interface LazismuDistributionDto {
  id: string;
  posyanName: string;
  kabupaten: string;
  spmSector: SpmSector;
  amountIdr: number;
  itemName: string;
  quantity: number;
  unit: string;
  beneficiariesCount: number;
  vulnerablePrioritized: boolean;
  actorRole: string;
  distributedAtWorldTime: string;
  source: "user" | "world";
  dataStatus: "SIMULASI";
}

export interface LazismuAccountabilityReportDto {
  id: string;
  reportDate: string;
  submittedToUnit: string;
  submittedToLabel: string;
  ccUnits: string[];
  ccLabels: string[];
  totalCashInIdr: number;
  totalCashOutIdr: number;
  totalNaturaIn: number;
  totalNaturaOut: number;
  auditLppkStatus: string;
  auditLppkBadge: string;
  notes: string | null;
  actorRole: string;
  submittedAtWorldTime: string;
  dataStatus: "SIMULASI";
}

export interface DailyPublicReportSummary {
  reportDate: string;
  hhmm: string;
  fingerprintShort: string;
  totalCashInIdr: number;
  totalCashOutIdr: number;
  remainingCashIdr: number;
  totalNaturaIn: number;
  totalNaturaOut: number;
  remainingNaturaPackages: number;
  totalBeneficiariesServed: number;
  posyanServedCount: number;
  accountabilityTo: string;
  ccUnits: readonly string[];
  ccLabels: string[];
  auditLppkStatus: typeof LAZISMU_AUDIT_LPPK_STATUS;
  auditLppkBadge: typeof LAZISMU_AUDIT_LPPK_LABEL;
  ruleRef: string;
  dataStatus: "SIMULASI";
}

export interface LazismuSnapshot {
  worldTime: string;
  hhmm: string;
  accounts: readonly FictiveBankAccount[];
  donations: LazismuDonationDto[];
  distributions: LazismuDistributionDto[];
  accountabilityReports: LazismuAccountabilityReportDto[];
  dailyPublicReport: DailyPublicReportSummary;
  dataStatus: "SIMULASI";
}

async function getCurrentWorldMeta(db: MdisDb): Promise<{
  worldTime: string;
  hhmm: string;
}> {
  const rows = await db
    .select({ currentTime: worldState.currentTime })
    .from(worldState)
    .where(eq(worldState.id, 1))
    .limit(1);
  const worldTime = rows[0]?.currentTime ?? WORLD_START_ISO;
  return { worldTime, hhmm: isoToHhmm(worldTime) };
}

function deterministicId(prefix: string, seedText: string): string {
  const digest = createHash("sha256").update(seedText).digest("hex").slice(0, 12);
  return `${prefix}_${digest}`;
}

function isFictiveAccountValid(accountNumber: string): boolean {
  const upper = accountNumber.toUpperCase();
  if (!upper.includes("SIMULASI")) {
    return false;
  }
  const hasLazismuOrRegistered =
    upper.includes("LAZISMU") ||
    LAZISMU_FICTIVE_ACCOUNTS.some((a) => a.accountNumber === accountNumber);
  return hasLazismuOrRegistered;
}

function mapDonationRow(row: LazismuDonationRow): LazismuDonationDto {
  return {
    id: row.id,
    donationType: row.donationType === "natura" ? "natura" : "uang",
    donorLabel: row.donorLabel,
    accountNumber: row.accountNumber,
    amountIdr: row.amountIdr,
    itemName: row.itemName ?? null,
    quantity: row.quantity,
    unit: row.unit ?? null,
    notes: row.notes ?? null,
    actorRole: row.actorRole,
    receivedAtWorldTime: row.receivedAtWorldTime,
    source: row.source === "world" ? "world" : "user",
    dataStatus: "SIMULASI",
  };
}

function mapDistributionRow(row: LazismuDistributionRow): LazismuDistributionDto {
  const spm: SpmSector =
    row.spmSector === "kesehatan" ||
    row.spmSector === "hunian" ||
    row.spmSector === "air_sanitasi"
      ? row.spmSector
      : "pangan";

  return {
    id: row.id,
    posyanName: row.posyanName,
    kabupaten: row.kabupaten,
    spmSector: spm,
    amountIdr: row.amountIdr,
    itemName: row.itemName,
    quantity: row.quantity,
    unit: row.unit,
    beneficiariesCount: row.beneficiariesCount,
    vulnerablePrioritized: Boolean(row.vulnerablePrioritized),
    actorRole: row.actorRole,
    distributedAtWorldTime: row.distributedAtWorldTime,
    source: row.source === "world" ? "world" : "user",
    dataStatus: "SIMULASI",
  };
}

function mapReportRow(row: LazismuReportRow): LazismuAccountabilityReportDto {
  let ccUnits: string[] = [...LAZISMU_REQUIRED_CC_UNITS];
  try {
    const parsed = JSON.parse(row.ccUnitsJson);
    if (Array.isArray(parsed)) ccUnits = parsed.map(String);
  } catch {
    ccUnits = [...LAZISMU_REQUIRED_CC_UNITS];
  }

  return {
    id: row.id,
    reportDate: row.reportDate,
    submittedToUnit: row.submittedToUnit,
    submittedToLabel:
      row.submittedToUnit === "pp_muhammadiyah"
        ? "Pimpinan Pusat Muhammadiyah"
        : "Pimpinan Wilayah Muhammadiyah DIY",
    ccUnits,
    ccLabels: [
      "LPB / MDMC Pimpinan Pusat (mdmc_pp)",
      "Lazismu Pimpinan Pusat (lazismu_pp)",
    ],
    totalCashInIdr: row.totalCashInIdr,
    totalCashOutIdr: row.totalCashOutIdr,
    totalNaturaIn: row.totalNaturaIn,
    totalNaturaOut: row.totalNaturaOut,
    auditLppkStatus: row.auditLppkStatus,
    auditLppkBadge: `Diaudit LPPK: ${row.auditLppkStatus}`,
    notes: row.notes ?? null,
    actorRole: row.actorRole,
    submittedAtWorldTime: row.submittedAtWorldTime,
    dataStatus: "SIMULASI",
  };
}

async function buildProjectedWorldDonations(
  db: MdisDb,
  hhmm: string
): Promise<LazismuDonationDto[]> {
  if (hhmmToMinutes(hhmm) < hhmmToMinutes("15:00")) {
    return [];
  }
  const facts = await getWorldOperationalFacts(db);
  if (!facts.lazismu) return [];

  return [
    {
      id: "world_don_1500_cash",
      donationType: "uang",
      donorLabel: "Himpunan Donatur Warga Persyarikatan DIY (Fiktif)",
      accountNumber: facts.lazismu.rekeningFiktif,
      amountIdr: facts.lazismu.donasiCashIdr,
      itemName: null,
      quantity: 0,
      unit: null,
      notes: "Penghimpunan dana bencana satu pintu gelombang pertama (SIMULASI).",
      actorRole: "lazismu_diy",
      receivedAtWorldTime: hhmmToIso("15:00"),
      source: "world",
      dataStatus: "SIMULASI",
    },
    {
      id: "world_don_1500_natura",
      donationType: "natura",
      donorLabel: "AUM, Ortom & Kantor Layanan Lazismu DIY (Fiktif)",
      accountNumber: LAZISMU_FICTIVE_ACCOUNTS[1]!.accountNumber,
      amountIdr: 0,
      itemName: "Paket Sembako, Air Bersih & Hygiene Kit (SIMULASI)",
      quantity: facts.lazismu.donasiNaturaPackages,
      unit: "paket",
      notes: "Bantuan natura terverifikasi untuk dapur umum dan Posyan Sleman–Bantul.",
      actorRole: "lazismu_diy",
      receivedAtWorldTime: hhmmToIso("15:00"),
      source: "world",
      dataStatus: "SIMULASI",
    },
  ];
}

function buildProjectedWorldDistributions(hhmm: string): LazismuDistributionDto[] {
  if (hhmmToMinutes(hhmm) < hhmmToMinutes("15:00")) {
    return [];
  }
  return [
    {
      id: "world_dist_1515_cangkringan",
      posyanName: "Posyan SD Muhammadiyah Cangkringan",
      kabupaten: "Sleman",
      spmSector: "pangan",
      amountIdr: 18_000_000,
      itemName: "Paket Sembako & Makanan Siap Saji (SIMULASI)",
      quantity: 85,
      unit: "paket",
      beneficiariesCount: 340,
      vulnerablePrioritized: true,
      actorRole: "lazismu_diy",
      distributedAtWorldTime: hhmmToIso("15:15"),
      source: "world",
      dataStatus: "SIMULASI",
    },
    {
      id: "world_dist_1530_pundong",
      posyanName: "Posyan SD Muhammadiyah Pundong",
      kabupaten: "Bantul",
      spmSector: "air_sanitasi",
      amountIdr: 14_500_000,
      itemName: "Paket Air Bersih & Hygiene Kit Keluarga (SIMULASI)",
      quantity: 75,
      unit: "paket",
      beneficiariesCount: 300,
      vulnerablePrioritized: true,
      actorRole: "logistik_bantul",
      distributedAtWorldTime: hhmmToIso("15:30"),
      source: "world",
      dataStatus: "SIMULASI",
    },
  ];
}

export async function getLazismuSnapshot(db: MdisDb): Promise<LazismuSnapshot> {
  const [meta, facts, userDonRows, userDistRows, reportRows] = await Promise.all([
    getCurrentWorldMeta(db),
    getWorldOperationalFacts(db),
    db
      .select()
      .from(lazismuDonations)
      .orderBy(desc(lazismuDonations.receivedAtWorldTime)),
    db
      .select()
      .from(lazismuDistributions)
      .orderBy(desc(lazismuDistributions.distributedAtWorldTime)),
    db
      .select()
      .from(lazismuReports)
      .orderBy(desc(lazismuReports.submittedAtWorldTime)),
  ]);

  const projectedDonations = await buildProjectedWorldDonations(db, meta.hhmm);
  const userDonations = userDonRows.map(mapDonationRow);
  const userDonIds = new Set(userDonations.map((d) => d.id));
  const donations = [
    ...userDonations,
    ...projectedDonations.filter((d) => !userDonIds.has(d.id)),
  ];

  const projectedDists = buildProjectedWorldDistributions(meta.hhmm);
  const userDists = userDistRows.map(mapDistributionRow);
  const userDistIds = new Set(userDists.map((d) => d.id));
  const distributions = [
    ...userDists,
    ...projectedDists.filter((d) => !userDistIds.has(d.id)),
  ];

  const totalCashInIdr = donations
    .filter((d) => d.donationType === "uang")
    .reduce((sum, d) => sum + d.amountIdr, 0);
  const totalNaturaIn = donations
    .filter((d) => d.donationType === "natura")
    .reduce((sum, d) => sum + d.quantity, 0);

  const totalCashOutIdr = distributions.reduce((sum, d) => sum + d.amountIdr, 0);
  const totalNaturaOut = distributions.reduce((sum, d) => sum + d.quantity, 0);
  const totalBeneficiariesServed = distributions.reduce(
    (sum, d) => sum + d.beneficiariesCount,
    0
  );
  const posyanSet = new Set(distributions.map((d) => d.posyanName));

  const dailyPublicReport: DailyPublicReportSummary = {
    reportDate: "2026-12-07",
    hhmm: meta.hhmm,
    fingerprintShort: facts.fingerprint.slice(0, 14),
    totalCashInIdr,
    totalCashOutIdr,
    remainingCashIdr: totalCashInIdr - totalCashOutIdr,
    totalNaturaIn,
    totalNaturaOut,
    remainingNaturaPackages: totalNaturaIn - totalNaturaOut,
    totalBeneficiariesServed,
    posyanServedCount: posyanSet.size,
    accountabilityTo: "Pimpinan Wilayah Muhammadiyah DIY (PWM DIY)",
    ccUnits: LAZISMU_REQUIRED_CC_UNITS,
    ccLabels: [
      "LPB / MDMC Pimpinan Pusat (mdmc_pp)",
      "Lazismu Pimpinan Pusat (lazismu_pp)",
    ],
    auditLppkStatus: LAZISMU_AUDIT_LPPK_STATUS,
    auditLppkBadge: LAZISMU_AUDIT_LPPK_LABEL,
    ruleRef: "SE PP Muhammadiyah No. 02/EDR/I.0/C/2013 (R-SE2013-LAZISMU)",
    dataStatus: "SIMULASI",
  };

  return {
    worldTime: meta.worldTime,
    hhmm: meta.hhmm,
    accounts: LAZISMU_FICTIVE_ACCOUNTS,
    donations,
    distributions,
    accountabilityReports: reportRows.map(mapReportRow),
    dailyPublicReport,
    dataStatus: "SIMULASI",
  };
}

export async function recordLazismuDonation(
  db: MdisDb,
  input: {
    donationType: DonationType;
    donorLabel: string;
    accountNumber: string;
    amountIdr?: number;
    itemName?: string;
    quantity?: number;
    unit?: string;
    notes?: string;
    actorRole: string;
  }
): Promise<
  | { ok: true; httpStatus: 201; donation: LazismuDonationDto }
  | { ok: false; httpStatus: 403 | 422; code: string; error: string }
> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk mencatat donasi Lazismu.",
    };
  }
  const roleDef = ROLE_MAP[input.actorRole];
  if (!roleDef.permissions.includes("lazismu:manage")) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${roleDef.jabatan}' tidak memiliki izin 'lazismu:manage'. Pencatatan donasi satu pintu hanya oleh Lazismu DIY atau Admin Pusat.`,
    };
  }

  if (!isFictiveAccountValid(input.accountNumber)) {
    return {
      ok: false,
      httpStatus: 422,
      code: "NON_FICTIVE_ACCOUNT_FORBIDDEN",
      error:
        "Nomor rekening wajib memakai rekening fiktif Lazismu yang memuat tanda 'SIMULASI' (AGENTS.md §4.8; SE PP 02/2013).",
    };
  }

  if (!input.donorLabel.trim()) {
    return {
      ok: false,
      httpStatus: 422,
      code: "VALIDATION_ERROR",
      error: "Label donatur fiktif wajib diisi.",
    };
  }

  const amountIdr = input.donationType === "uang" ? Math.trunc(input.amountIdr ?? 0) : 0;
  const quantity = input.donationType === "natura" ? Math.trunc(input.quantity ?? 0) : 0;

  if (input.donationType === "uang" && amountIdr <= 0) {
    return {
      ok: false,
      httpStatus: 422,
      code: "VALIDATION_ERROR",
      error: "Nominal donasi uang harus lebih besar dari Rp 0.",
    };
  }
  if (input.donationType === "natura" && (quantity <= 0 || !input.itemName?.trim())) {
    return {
      ok: false,
      httpStatus: 422,
      code: "VALIDATION_ERROR",
      error: "Nama barang dan jumlah paket donasi natura wajib diisi (> 0).",
    };
  }

  const meta = await getCurrentWorldMeta(db);
  const count = (await db.select({ id: lazismuDonations.id }).from(lazismuDonations))
    .length;
  const id = deterministicId(
    "laz_don",
    `${meta.worldTime}|${input.donationType}|${input.donorLabel}|${amountIdr}|${quantity}|${count + 1}`
  );

  const inserted = await db
    .insert(lazismuDonations)
    .values({
      id,
      donationType: input.donationType,
      donorLabel: input.donorLabel.trim(),
      accountNumber: input.accountNumber.trim(),
      amountIdr,
      itemName:
        input.donationType === "natura" ? input.itemName?.trim() || "Paket Natura" : null,
      quantity,
      unit: input.donationType === "natura" ? input.unit?.trim() || "paket" : null,
      notes: input.notes?.trim() || null,
      actorRole: input.actorRole,
      receivedAtWorldTime: meta.worldTime,
      source: "user",
      dataStatus: "SIMULASI",
    })
    .returning();

  await db.insert(auditLogs).values({
    worldTime: meta.worldTime,
    actorRole: input.actorRole,
    action: "lazismu.donation_recorded",
    entityType: "lazismu_donation",
    entityId: id,
    detailJson: JSON.stringify({
      donationType: input.donationType,
      amountIdr,
      quantity,
      accountNumber: input.accountNumber.trim(),
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    donation: mapDonationRow(inserted[0]!),
  };
}

export async function recordLazismuDistribution(
  db: MdisDb,
  input: {
    posyanName: string;
    kabupaten: string;
    spmSector: SpmSector;
    amountIdr?: number;
    itemName: string;
    quantity: number;
    unit?: string;
    beneficiariesCount: number;
    vulnerablePrioritized?: boolean;
    actorRole: string;
  }
): Promise<
  | { ok: true; httpStatus: 201; distribution: LazismuDistributionDto }
  | { ok: false; httpStatus: 403 | 422; code: string; error: string }
> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk mencatat distribusi ke Posyan.",
    };
  }
  const roleDef = ROLE_MAP[input.actorRole];
  const allowed =
    roleDef.permissions.includes("lazismu:manage") ||
    roleDef.permissions.includes("meal:manage");
  if (!allowed) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${roleDef.jabatan}' tidak berwenang mencatat distribusi logistik Lazismu.`,
    };
  }

  const quantity = Math.trunc(input.quantity ?? 0);
  const amountIdr = Math.trunc(input.amountIdr ?? 0);
  const beneficiaries = Math.trunc(input.beneficiariesCount ?? 0);

  if (!input.posyanName.trim() || !input.itemName.trim() || (quantity <= 0 && amountIdr <= 0)) {
    return {
      ok: false,
      httpStatus: 422,
      code: "VALIDATION_ERROR",
      error: "Nama Posyan, uraian logistik, dan jumlah paket/dana (> 0) wajib diisi.",
    };
  }

  const snap = await getLazismuSnapshot(db);
  if (quantity > snap.dailyPublicReport.remainingNaturaPackages) {
    return {
      ok: false,
      httpStatus: 422,
      code: "INSUFFICIENT_NATURA_STOCK",
      error: `Stok natura tidak mencukupi: diminta ${quantity} paket, sisa stok tersedia ${snap.dailyPublicReport.remainingNaturaPackages} paket.`,
    };
  }
  if (amountIdr > snap.dailyPublicReport.remainingCashIdr) {
    return {
      ok: false,
      httpStatus: 422,
      code: "INSUFFICIENT_CASH_BALANCE",
      error: `Saldo dana tidak mencukupi: diminta Rp ${amountIdr.toLocaleString("id-ID")}, saldo tersedia Rp ${snap.dailyPublicReport.remainingCashIdr.toLocaleString("id-ID")}.`,
    };
  }

  const meta = await getCurrentWorldMeta(db);
  const count = (
    await db.select({ id: lazismuDistributions.id }).from(lazismuDistributions)
  ).length;
  const id = deterministicId(
    "laz_dist",
    `${meta.worldTime}|${input.posyanName}|${input.itemName}|${quantity}|${count + 1}`
  );

  const inserted = await db
    .insert(lazismuDistributions)
    .values({
      id,
      posyanName: input.posyanName.trim(),
      kabupaten: input.kabupaten.trim() || "Bantul",
      spmSector: input.spmSector,
      amountIdr,
      itemName: input.itemName.trim(),
      quantity,
      unit: input.unit?.trim() || "paket",
      beneficiariesCount: Math.max(0, beneficiaries),
      vulnerablePrioritized: input.vulnerablePrioritized ?? true,
      actorRole: input.actorRole,
      distributedAtWorldTime: meta.worldTime,
      source: "user",
      dataStatus: "SIMULASI",
    })
    .returning();

  await db.insert(auditLogs).values({
    worldTime: meta.worldTime,
    actorRole: input.actorRole,
    action: "lazismu.distribution_recorded",
    entityType: "lazismu_distribution",
    entityId: id,
    detailJson: JSON.stringify({
      posyanName: input.posyanName.trim(),
      spmSector: input.spmSector,
      quantity,
      amountIdr,
      beneficiariesCount: beneficiaries,
      mealMonitoringSynced: true,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    distribution: mapDistributionRow(inserted[0]!),
  };
}

export async function submitLazismuAccountabilityReport(
  db: MdisDb,
  input: {
    submittedToUnit?: string;
    notes?: string;
    actorRole: string;
  }
): Promise<
  | { ok: true; httpStatus: 201; report: LazismuAccountabilityReportDto }
  | { ok: false; httpStatus: 403; code: string; error: string }
> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk mengirim pertanggungjawaban Lazismu.",
    };
  }
  const roleDef = ROLE_MAP[input.actorRole];
  if (!roleDef.permissions.includes("lazismu:manage")) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${roleDef.jabatan}' tidak memiliki izin 'lazismu:manage' untuk mengirim pertanggungjawaban keuangan Lazismu.`,
    };
  }

  const snap = await getLazismuSnapshot(db);
  const count = (await db.select({ id: lazismuReports.id }).from(lazismuReports))
    .length;
  const submittedToUnit = input.submittedToUnit?.trim() || "pwm_diy";
  const id = deterministicId(
    "laz_rep",
    `${snap.worldTime}|${submittedToUnit}|${snap.dailyPublicReport.totalCashInIdr}|${count + 1}`
  );

  const inserted = await db
    .insert(lazismuReports)
    .values({
      id,
      reportDate: snap.dailyPublicReport.reportDate,
      submittedToUnit,
      ccUnitsJson: JSON.stringify([...LAZISMU_REQUIRED_CC_UNITS]),
      totalCashInIdr: snap.dailyPublicReport.totalCashInIdr,
      totalCashOutIdr: snap.dailyPublicReport.totalCashOutIdr,
      totalNaturaIn: snap.dailyPublicReport.totalNaturaIn,
      totalNaturaOut: snap.dailyPublicReport.totalNaturaOut,
      auditLppkStatus: LAZISMU_AUDIT_LPPK_STATUS,
      notes:
        input.notes?.trim() ||
        "Laporan pertanggungjawaban harian penghimpunan & penyaluran dana bencana (SIMULASI).",
      actorRole: input.actorRole,
      submittedAtWorldTime: snap.worldTime,
      dataStatus: "SIMULASI",
    })
    .returning();

  await db.insert(auditLogs).values({
    worldTime: snap.worldTime,
    actorRole: input.actorRole,
    action: "lazismu.accountability_submitted",
    entityType: "lazismu_report",
    entityId: id,
    detailJson: JSON.stringify({
      submittedToUnit,
      ccUnits: [...LAZISMU_REQUIRED_CC_UNITS],
      auditLppkStatus: LAZISMU_AUDIT_LPPK_STATUS,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    report: mapReportRow(inserted[0]!),
  };
}
