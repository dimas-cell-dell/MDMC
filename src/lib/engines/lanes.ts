import { createHash } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import {
  auditLogs,
  laneCoordinations,
  laneInstructions,
  laneReportUps,
  orgUnits,
  worldState,
  type LaneCoordinationRow,
  type LaneInstructionRow,
  type LaneReportUpRow,
  type OrgUnitRow,
} from "@/db/schema";
import {
  INSTRUCTION_FORBIDDEN_MESSAGE,
  ROLE_MAP,
  isValidRoleId,
  type RoleId,
} from "@/lib/auth/roles";
import {
  WORLD_START_ISO,
  hhmmToIso,
  hhmmToMinutes,
  isValidHhmm,
  isoToHhmm,
} from "@/lib/time";

export type CoordinationKind =
  | "informasi"
  | "peringatan"
  | "permintaan_data"
  | "tawaran_asistensi";

export const COORDINATION_KINDS: ReadonlyArray<{
  id: CoordinationKind;
  label: string;
}> = [
  { id: "informasi", label: "Informasi" },
  { id: "peringatan", label: "Peringatan Dini" },
  { id: "permintaan_data", label: "Permintaan Data" },
  { id: "tawaran_asistensi", label: "Tawaran Asistensi" },
];

export type InstructionStatus =
  | "menunggu"
  | "diterima"
  | "terlambat_dieskalasi";

export type ReportUpType =
  | "asesmen_kaji_cepat"
  | "sitrep_harian"
  | "laporan_lapangan";

export interface CoordinationDto {
  id: string;
  fromUnitId: string;
  fromUnitName: string;
  fromLevel: string;
  toUnitId: string;
  toUnitName: string;
  toLevel: string;
  kind: CoordinationKind;
  subject: string;
  body: string;
  dasarPersetujuan: string;
  ruleRef: string;
  actorRole: string;
  sentAtWorldTime: string;
  status: string;
  source: "user" | "world";
  dataStatus: "SIMULASI";
}

export interface InstructionDto {
  id: string;
  batchId: string;
  fromUnitId: string;
  fromUnitName: string;
  fromLevel: string;
  toUnitId: string;
  toUnitName: string;
  toLevel: string;
  subject: string;
  body: string;
  ruleRef: string;
  actorRole: string;
  sentAtWorldTime: string;
  ackDeadlineMinutes: number;
  elapsedMinutes: number;
  status: InstructionStatus;
  ackedAtWorldTime: string | null;
  ackedByRole: string | null;
  escalatedToParentId: string | null;
  escalatedToParentName: string | null;
  escalatedAtWorldTime: string | null;
  source: "user" | "world";
  dataStatus: "SIMULASI";
}

export interface ReportUpStep {
  step: number;
  unitId: string;
  unitName: string;
  level: string;
  orgType: string;
  roleInFlow: string;
  status: "selesai" | "tercatat";
}

export interface ReportUpDto {
  id: string;
  reportType: ReportUpType;
  originUnitId: string;
  originUnitName: string;
  executorUnitId: string;
  executorUnitName: string;
  subject: string;
  summary: string;
  route: ReportUpStep[];
  reachedPusat: boolean;
  fallbackTriggered: boolean;
  fallbackRuleCode: string | null;
  fallbackReason: string | null;
  actorRole: string;
  submittedAtWorldTime: string;
  source: "user" | "world";
  dataStatus: "SIMULASI";
}

export interface SendCoordinationInput {
  fromUnitId: string;
  toUnitId: string;
  kind: CoordinationKind;
  subject: string;
  body: string;
  dasarPersetujuan: string;
  actorRole: string;
  sentAtOverrideIso?: string;
}

export type SendCoordinationResult =
  | { ok: true; httpStatus: 201; coordination: CoordinationDto }
  | { ok: false; httpStatus: 403 | 404 | 422; code: string; error: string };

export interface IssueInstructionInput {
  fromUnitId: string;
  toUnitId: string;
  subject: string;
  body: string;
  actorRole: string;
  cascadeDown?: boolean;
  ackDeadlineMinutes?: number;
  sentAtOverrideIso?: string;
}

export type IssueInstructionResult =
  | {
      ok: true;
      httpStatus: 201;
      batchId: string;
      instructions: InstructionDto[];
    }
  | { ok: false; httpStatus: 403 | 404 | 422; code: string; error: string };

export interface AcknowledgeInstructionInput {
  instructionId: string;
  actorRole: string;
  ackedAtOverrideIso?: string;
}

export type AcknowledgeInstructionResult =
  | { ok: true; httpStatus: 200; instruction: InstructionDto }
  | { ok: false; httpStatus: 403 | 404 | 422; code: string; error: string };

export interface SubmitReportUpInput {
  reportType: ReportUpType;
  originUnitId: string;
  subject: string;
  summary: string;
  actorRole: string;
  submittedAtOverrideIso?: string;
}

export type SubmitReportUpResult =
  | { ok: true; httpStatus: 201; reportUp: ReportUpDto }
  | { ok: false; httpStatus: 403 | 404 | 422; code: string; error: string };

export interface DualLanesSnapshot {
  worldTime: string;
  hhmm: string;
  coordinations: CoordinationDto[];
  instructions: InstructionDto[];
  reportUps: ReportUpDto[];
  summary: {
    coordinationsCount: number;
    instructionsTotal: number;
    instructionsAcked: number;
    instructionsPending: number;
    instructionsEscalated: number;
    reportUpsCount: number;
    fallbackReportsCount: number;
  };
  orgUnits: Array<{
    id: string;
    code: string;
    name: string;
    level: string;
    orgType: string;
    parentId: string | null;
    kabupaten: string | null;
    hasMdmcUnit: boolean;
  }>;
  dataStatus: "SIMULASI";
}

async function getCurrentWorldTimeIso(db: MdisDb): Promise<string> {
  const rows = await db
    .select({ currentTime: worldState.currentTime })
    .from(worldState)
    .where(eq(worldState.id, 1))
    .limit(1);
  return rows[0]?.currentTime ?? WORLD_START_ISO;
}

async function loadOrgMap(db: MdisDb): Promise<Map<string, OrgUnitRow>> {
  const rows = await db.select().from(orgUnits).orderBy(asc(orgUnits.code));
  return new Map(rows.map((r) => [r.id, r]));
}

function deterministicId(prefix: string, seedText: string): string {
  const hash = createHash("sha256")
    .update(seedText, "utf8")
    .digest("hex")
    .slice(0, 12);
  return `${prefix}_${hash}`;
}

function computeElapsedMinutes(sentIso: string, nowIso: string): number {
  try {
    const sentMin = hhmmToMinutes(isoToHhmm(sentIso));
    const nowMin = hhmmToMinutes(isoToHhmm(nowIso));
    return Math.max(0, nowMin - sentMin);
  } catch {
    return 0;
  }
}

function mapCoordinationRow(
  row: LaneCoordinationRow,
  orgMap: Map<string, OrgUnitRow>
): CoordinationDto {
  const fromUnit = orgMap.get(row.fromUnitId);
  const toUnit = orgMap.get(row.toUnitId);
  return {
    id: row.id,
    fromUnitId: row.fromUnitId,
    fromUnitName: fromUnit?.name ?? row.fromUnitId,
    fromLevel: fromUnit?.level ?? "unknown",
    toUnitId: row.toUnitId,
    toUnitName: toUnit?.name ?? row.toUnitId,
    toLevel: toUnit?.level ?? "unknown",
    kind: row.kind as CoordinationKind,
    subject: row.subject,
    body: row.body,
    dasarPersetujuan: row.dasarPersetujuan,
    ruleRef: row.ruleRef,
    actorRole: row.actorRole,
    sentAtWorldTime: row.sentAtWorldTime,
    status: row.status,
    source: row.source === "world" ? "world" : "user",
    dataStatus: "SIMULASI",
  };
}

function mapInstructionRow(
  row: LaneInstructionRow,
  orgMap: Map<string, OrgUnitRow>,
  nowIso: string
): InstructionDto {
  const fromUnit = orgMap.get(row.fromUnitId);
  const toUnit = orgMap.get(row.toUnitId);
  const parentUnit = row.escalatedToParentId
    ? orgMap.get(row.escalatedToParentId)
    : undefined;

  const elapsedMinutes = computeElapsedMinutes(
    row.sentAtWorldTime,
    row.ackedAtWorldTime ?? nowIso
  );

  return {
    id: row.id,
    batchId: row.batchId,
    fromUnitId: row.fromUnitId,
    fromUnitName: fromUnit?.name ?? row.fromUnitId,
    fromLevel: fromUnit?.level ?? "unknown",
    toUnitId: row.toUnitId,
    toUnitName: toUnit?.name ?? row.toUnitId,
    toLevel: toUnit?.level ?? "unknown",
    subject: row.subject,
    body: row.body,
    ruleRef: row.ruleRef,
    actorRole: row.actorRole,
    sentAtWorldTime: row.sentAtWorldTime,
    ackDeadlineMinutes: row.ackDeadlineMinutes,
    elapsedMinutes,
    status: row.status as InstructionStatus,
    ackedAtWorldTime: row.ackedAtWorldTime,
    ackedByRole: row.ackedByRole,
    escalatedToParentId: row.escalatedToParentId,
    escalatedToParentName: parentUnit?.name ?? row.escalatedToParentId,
    escalatedAtWorldTime: row.escalatedAtWorldTime,
    source: row.source === "world" ? "world" : "user",
    dataStatus: "SIMULASI",
  };
}

function mapReportUpRow(
  row: LaneReportUpRow,
  orgMap: Map<string, OrgUnitRow>
): ReportUpDto {
  let route: ReportUpStep[] = [];
  try {
    route = JSON.parse(row.routeJson) as ReportUpStep[];
  } catch {
    route = [];
  }
  return {
    id: row.id,
    reportType: row.reportType as ReportUpType,
    originUnitId: row.originUnitId,
    originUnitName: orgMap.get(row.originUnitId)?.name ?? row.originUnitId,
    executorUnitId: row.executorUnitId,
    executorUnitName:
      orgMap.get(row.executorUnitId)?.name ?? row.executorUnitId,
    subject: row.subject,
    summary: row.summary,
    route,
    reachedPusat: Boolean(row.reachedPusat),
    fallbackTriggered: Boolean(row.fallbackTriggered),
    fallbackRuleCode: row.fallbackRuleCode,
    fallbackReason: row.fallbackReason,
    actorRole: row.actorRole,
    submittedAtWorldTime: row.submittedAtWorldTime,
    source: row.source === "world" ? "world" : "user",
    dataStatus: "SIMULASI",
  };
}

/**
 * Jalur Kiri: Koordinasi MDMC (informasi, peringatan, permintaan_data, tawaran_asistensi).
 * - Wajib mencatat dasarPersetujuan (Qaidah UPP Ps. 7(2)).
 * - PCM dan PRM TIDAK PERNAH dihubungi langsung oleh MDMC (hanya lewat jalur Pimpinan).
 */
export async function sendCoordination(
  db: MdisDb,
  input: SendCoordinationInput
): Promise<SendCoordinationResult> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif tidak valid untuk pengiriman koordinasi.",
    };
  }

  const roleDef = ROLE_MAP[input.actorRole as RoleId];
  if (!roleDef.permissions.includes("koordinasi:send")) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${roleDef.jabatan}' (${roleDef.unit}) tidak memiliki izin mengirim koordinasi MDMC.`,
    };
  }

  const validKinds = new Set<string>(COORDINATION_KINDS.map((k) => k.id));
  if (!validKinds.has(input.kind)) {
    return {
      ok: false,
      httpStatus: 422,
      code: "INVALID_COORDINATION_KIND",
      error:
        "Jenis koordinasi harus salah satu dari: informasi, peringatan, permintaan_data, atau tawaran_asistensi.",
    };
  }

  const dasarPersetujuan = (input.dasarPersetujuan ?? "").trim();
  if (dasarPersetujuan.length < 5) {
    return {
      ok: false,
      httpStatus: 422,
      code: "MISSING_APPROVAL_BASIS",
      error:
        "Koordinasi MDMC wajib mencatat dasarPersetujuan / sepengetahuan pimpinan setingkat (Qaidah UPP No. 01/QDH/I.0/B/2013 Ps. 7(2)).",
    };
  }

  const orgMap = await loadOrgMap(db);
  const fromUnit = orgMap.get(input.fromUnitId);
  const toUnit = orgMap.get(input.toUnitId);

  if (!fromUnit || !toUnit) {
    return {
      ok: false,
      httpStatus: 404,
      code: "UNIT_NOT_FOUND",
      error: "Unit pengirim atau penerima tidak ditemukan di pohon organisasi.",
    };
  }

  if (fromUnit.id === toUnit.id) {
    return {
      ok: false,
      httpStatus: 422,
      code: "SELF_COORDINATION",
      error: "Unit pengirim dan penerima koordinasi tidak boleh sama.",
    };
  }

  if (fromUnit.orgType !== "mdmc" && fromUnit.orgType !== "lazismu") {
    return {
      ok: false,
      httpStatus: 422,
      code: "INVALID_COORDINATION_SENDER",
      error: `Jalur Koordinasi MDMC hanya digunakan oleh unit lembaga (MDMC/Lazismu), bukan '${fromUnit.name}'.`,
    };
  }

  // AGENTS.md §4.4: PCM dan PRM tidak pernah dihubungi langsung oleh MDMC
  if (toUnit.level === "cabang" || toUnit.level === "ranting") {
    return {
      ok: false,
      httpStatus: 422,
      code: "PCM_PRM_DIRECT_FORBIDDEN",
      error: `MDMC tidak diperbolehkan menghubungi ${toUnit.name} (${toUnit.level.toUpperCase()}) secara langsung. PCM dan PRM hanya dijangkau melalui jalur Pimpinan (PDM → PCM → PRM; ART Muhammadiyah Ps. 21).`,
    };
  }

  const worldTime = input.sentAtOverrideIso ?? (await getCurrentWorldTimeIso(db));
  const existingCount = (await db.select({ id: laneCoordinations.id }).from(laneCoordinations)).length;
  const id = deterministicId(
    "coord",
    `${fromUnit.id}:${toUnit.id}:${input.kind}:${input.subject}:${worldTime}:${existingCount}`
  );

  const inserted = await db
    .insert(laneCoordinations)
    .values({
      id,
      fromUnitId: fromUnit.id,
      toUnitId: toUnit.id,
      kind: input.kind,
      subject: input.subject.trim(),
      body: input.body.trim(),
      dasarPersetujuan,
      ruleRef: "QUPP2013-PS7-2",
      actorRole: roleDef.id,
      sentAtWorldTime: worldTime,
      status: "terkirim",
      source: "user",
      dataStatus: "SIMULASI",
    })
    .returning();

  const row = inserted[0];
  if (!row) {
    throw new Error("Gagal menyimpan catatan koordinasi MDMC.");
  }

  await db.insert(auditLogs).values({
    worldTime,
    actorRole: roleDef.id,
    action: "lane.koordinasi_sent",
    entityType: "lane_coordination",
    entityId: row.id,
    detailJson: JSON.stringify({
      fromUnitId: row.fromUnitId,
      toUnitId: row.toUnitId,
      kind: row.kind,
      dasarPersetujuan: row.dasarPersetujuan,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    coordination: mapCoordinationRow(row, orgMap),
  };
}

/**
 * Jalur Kanan: Instruksi Pimpinan Persyarikatan (PP → PWM → PDM → PCM → PRM).
 * - MDMC menerbitkan instruksi -> HTTP 422 dengan pesan persis SK PP 264/2012 & Qaidah UPP Ps. 7.
 * - Instruksi hanya kepada anak langsung di pohon organisasi (PRM hanya dari PCM induknya).
 * - Mode cascadeDown=true meneruskan secara berjenjang per-induk langsung dengan tenggat tanda terima 30 menit.
 */
export async function issueInstruction(
  db: MdisDb,
  input: IssueInstructionInput
): Promise<IssueInstructionResult> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif tidak valid untuk menerbitkan instruksi.",
    };
  }

  const roleDef = ROLE_MAP[input.actorRole as RoleId];

  // AGENTS.md §4.4: Lembaga tidak menerbitkan instruksi (HTTP 422 pesan persis)
  if (roleDef.orgType === "mdmc") {
    return {
      ok: false,
      httpStatus: 422,
      code: "INSTITUTION_CANNOT_INSTRUCT",
      error: INSTRUCTION_FORBIDDEN_MESSAGE,
    };
  }

  const orgMap = await loadOrgMap(db);
  const fromUnit = orgMap.get(input.fromUnitId);
  const toUnit = orgMap.get(input.toUnitId);

  if (!fromUnit || !toUnit) {
    return {
      ok: false,
      httpStatus: 404,
      code: "UNIT_NOT_FOUND",
      error: "Unit pengirim atau penerima instruksi tidak ditemukan.",
    };
  }

  if (fromUnit.orgType === "mdmc" || fromUnit.orgType !== "pimpinan") {
    return {
      ok: false,
      httpStatus: 422,
      code: "INSTITUTION_CANNOT_INSTRUCT",
      error: INSTRUCTION_FORBIDDEN_MESSAGE,
    };
  }

  if (!roleDef.permissions.includes("instruksi:issue")) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      error: `Peran '${roleDef.jabatan}' (${roleDef.unit}) tidak memiliki kewenangan menerbitkan instruksi persyarikatan.`,
    };
  }

  if (toUnit.orgType !== "pimpinan") {
    return {
      ok: false,
      httpStatus: 422,
      code: "NON_PIMPINAN_TARGET",
      error: `Instruksi persyarikatan diterbitkan antar-pimpinan kepada anak langsungnya, bukan ke unit bertipe '${toUnit.orgType}'.`,
    };
  }

  // Wajib anak langsung di pohon organisasi (PRM hanya menerima dari PCM induknya!)
  if (toUnit.parentId !== fromUnit.id) {
    const specificMsg =
      toUnit.level === "ranting"
        ? `PRM '${toUnit.name}' hanya boleh menerima instruksi dari PCM induknya secara langsung (ART Muhammadiyah Ps. 21). Pengiriman langsung dari '${fromUnit.name}' ditolak.`
        : `Instruksi hanya boleh diterbitkan kepada anak langsung di pohon organisasi (AD Ps. 9 & ART Ps. 10–14). '${toUnit.name}' bukan anak langsung dari '${fromUnit.name}'.`;
    return {
      ok: false,
      httpStatus: 422,
      code: "DIRECT_CHILD_ONLY",
      error: specificMsg,
    };
  }

  const worldTime = input.sentAtOverrideIso ?? (await getCurrentWorldTimeIso(db));
  const ackDeadlineMinutes = Math.max(
    1,
    Math.trunc(input.ackDeadlineMinutes ?? 30)
  );

  // Susun daftar pasangan (induk langsung -> anak langsung)
  const edges: Array<{ parent: OrgUnitRow; child: OrgUnitRow }> = [
    { parent: fromUnit, child: toUnit },
  ];

  if (input.cascadeDown) {
    const allOrgs = Array.from(orgMap.values());
    const queue: OrgUnitRow[] = [toUnit];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const directChildren = allOrgs
        .filter((u) => u.orgType === "pimpinan" && u.parentId === curr.id)
        .sort((a, b) => a.code.localeCompare(b.code));
      for (const child of directChildren) {
        edges.push({ parent: curr, child });
        queue.push(child);
      }
    }
  }

  const existingCount = (await db.select({ id: laneInstructions.id }).from(laneInstructions)).length;
  const batchId = deterministicId(
    "batch",
    `${fromUnit.id}:${toUnit.id}:${input.subject}:${worldTime}:${existingCount}`
  );

  const createdDtos: InstructionDto[] = [];
  for (let idx = 0; idx < edges.length; idx += 1) {
    const edge = edges[idx]!;
    const instId = deterministicId(
      "inst",
      `${batchId}:${edge.parent.id}:${edge.child.id}:${idx}`
    );

    const inserted = await db
      .insert(laneInstructions)
      .values({
        id: instId,
        batchId,
        fromUnitId: edge.parent.id,
        toUnitId: edge.child.id,
        subject: input.subject.trim(),
        body: input.body.trim(),
        ruleRef: "SK264-INSTRUKSI; ADART-PS9; ADART-PS21",
        actorRole: roleDef.id,
        sentAtWorldTime: worldTime,
        ackDeadlineMinutes,
        status: "menunggu",
        ackedAtWorldTime: null,
        ackedByRole: null,
        escalatedToParentId: null,
        escalatedAtWorldTime: null,
        source: "user",
        dataStatus: "SIMULASI",
      })
      .returning();

    const row = inserted[0];
    if (row) {
      createdDtos.push(mapInstructionRow(row, orgMap, worldTime));
    }
  }

  await db.insert(auditLogs).values({
    worldTime,
    actorRole: roleDef.id,
    action: "lane.instruksi_issued",
    entityType: "lane_instruction_batch",
    entityId: batchId,
    detailJson: JSON.stringify({
      fromUnitId: fromUnit.id,
      initialTargetId: toUnit.id,
      cascadeDown: Boolean(input.cascadeDown),
      totalDispatched: createdDtos.length,
      ackDeadlineMinutes,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    batchId,
    instructions: createdDtos,
  };
}

/**
 * Memberikan tanda terima (acknowledgement) pada satu kiriman instruksi.
 */
export async function acknowledgeInstruction(
  db: MdisDb,
  input: AcknowledgeInstructionInput
): Promise<AcknowledgeInstructionResult> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk mencatat tanda terima instruksi.",
    };
  }

  const rows = await db
    .select()
    .from(laneInstructions)
    .where(eq(laneInstructions.id, input.instructionId))
    .limit(1);

  const existing = rows[0];
  if (!existing) {
    return {
      ok: false,
      httpStatus: 404,
      code: "NOT_FOUND",
      error: `Instruksi '${input.instructionId}' tidak ditemukan.`,
    };
  }

  const ackTime = input.ackedAtOverrideIso ?? (await getCurrentWorldTimeIso(db));
  const updatedRows = await db
    .update(laneInstructions)
    .set({
      status: "diterima",
      ackedAtWorldTime: ackTime,
      ackedByRole: input.actorRole,
    })
    .where(eq(laneInstructions.id, existing.id))
    .returning();

  const updated = updatedRows[0] ?? existing;
  const orgMap = await loadOrgMap(db);

  await db.insert(auditLogs).values({
    worldTime: ackTime,
    actorRole: input.actorRole,
    action: "lane.instruksi_acked",
    entityType: "lane_instruction",
    entityId: updated.id,
    detailJson: JSON.stringify({
      toUnitId: updated.toUnitId,
      ackedByRole: input.actorRole,
      ackedAtWorldTime: ackTime,
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 200,
    instruction: mapInstructionRow(updated, orgMap, ackTime),
  };
}

/**
 * Memeriksa seluruh instruksi belum dijawab yang telah melewati tenggat >= 30 menit
 * dan menandainya terlambat_dieskalasi ke pimpinan induk langsung penerima.
 */
export async function checkInstructionEscalations(
  db: MdisDb,
  nowIsoOverride?: string
): Promise<{
  checkedCount: number;
  nowIso: string;
  escalated: InstructionDto[];
}> {
  const nowIso = nowIsoOverride ?? (await getCurrentWorldTimeIso(db));
  const orgMap = await loadOrgMap(db);

  const pendingRows = await db
    .select()
    .from(laneInstructions)
    .where(eq(laneInstructions.status, "menunggu"));

  const escalated: InstructionDto[] = [];

  for (const row of pendingRows) {
    if (row.ackedAtWorldTime) {
      continue;
    }
    const elapsed = computeElapsedMinutes(row.sentAtWorldTime, nowIso);
    if (elapsed >= row.ackDeadlineMinutes) {
      const targetUnit = orgMap.get(row.toUnitId);
      const parentId = targetUnit?.parentId ?? row.fromUnitId;

      const updatedRows = await db
        .update(laneInstructions)
        .set({
          status: "terlambat_dieskalasi",
          escalatedToParentId: parentId,
          escalatedAtWorldTime: nowIso,
        })
        .where(eq(laneInstructions.id, row.id))
        .returning();

      const updated = updatedRows[0] ?? row;
      escalated.push(mapInstructionRow(updated, orgMap, nowIso));

      await db.insert(auditLogs).values({
        worldTime: nowIso,
        actorRole: "operator_diy",
        action: "lane.ack_escalated",
        entityType: "lane_instruction",
        entityId: updated.id,
        detailJson: JSON.stringify({
          overdueUnitId: updated.toUnitId,
          escalatedToParentId: parentId,
          elapsedMinutes: elapsed,
          deadlineMinutes: updated.ackDeadlineMinutes,
        }),
        mode: "simulasi",
      });
    }
  }

  return {
    checkedCount: pendingRows.length,
    nowIso,
    escalated,
  };
}

/**
 * Lapor Naik (ReportUp): Kaji cepat & SITREP mengalir otomatis PDM → PWM → PP.
 * Jika PDM belum memiliki unit MDMC aktif (hasMdmcUnit = false), berlaku fallback
 * R-PDB-KAJICEPAT-ALT (PDB2019 hlm. 12): MDMC PWM DIY mengambil alih pelaksanaan.
 */
export async function submitReportUp(
  db: MdisDb,
  input: SubmitReportUpInput
): Promise<SubmitReportUpResult> {
  if (!isValidRoleId(input.actorRole)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "ROLE_REQUIRED",
      error: "Peran aktif wajib valid untuk mengirim Lapor Naik.",
    };
  }

  const orgMap = await loadOrgMap(db);
  const originUnit = orgMap.get(input.originUnitId);
  if (!originUnit) {
    return {
      ok: false,
      httpStatus: 404,
      code: "UNIT_NOT_FOUND",
      error: `Unit asal laporan '${input.originUnitId}' tidak ditemukan.`,
    };
  }

  const allOrgs = Array.from(orgMap.values());
  const pwmDiy = orgMap.get("pwm_diy");
  const mdmcPwmDiy = orgMap.get("mdmc_pwm_diy");
  const mdmcPp = orgMap.get("mdmc_pp");
  const ppMuh = orgMap.get("pp_muhammadiyah");

  const route: ReportUpStep[] = [];
  let executorUnitId = originUnit.id;
  let fallbackTriggered = false;
  let fallbackRuleCode: string | null = null;
  let fallbackReason: string | null = null;

  const pushStep = (unit: OrgUnitRow | undefined, roleInFlow: string) => {
    if (!unit) return;
    if (route.some((s) => s.unitId === unit.id)) return;
    route.push({
      step: route.length + 1,
      unitId: unit.id,
      unitName: unit.name,
      level: unit.level,
      orgType: unit.orgType,
      roleInFlow,
      status: "selesai",
    });
  };

  if (originUnit.level === "daerah") {
    const pdmUnit =
      originUnit.orgType === "pimpinan"
        ? originUnit
        : originUnit.parentId
          ? orgMap.get(originUnit.parentId)
          : undefined;

    const mdmcChild = pdmUnit
      ? allOrgs.find(
          (u) => u.orgType === "mdmc" && u.parentId === pdmUnit.id
        )
      : undefined;

    const hasActiveMdmc = Boolean(pdmUnit?.hasMdmcUnit && mdmcChild);

    if (hasActiveMdmc && mdmcChild && pdmUnit) {
      executorUnitId = mdmcChild.id;
      pushStep(mdmcChild, "Pelaksana Kaji Cepat / Penyusun Laporan Daerah");
      pushStep(pdmUnit, "Pimpinan Daerah Setingkat (Laporan & Persetujuan Daerah)");
      pushStep(mdmcPwmDiy, "MDMC Wilayah DIY (Kompilasi & Verifikasi Wilayah)");
      pushStep(pwmDiy, "Pimpinan Wilayah Muhammadiyah DIY (Lapor Naik Wilayah)");
      pushStep(mdmcPp, "MDMC / LRB Pimpinan Pusat (Meja Tanggap Darurat Nasional)");
      pushStep(ppMuh, "Pimpinan Pusat Muhammadiyah (Puncak Pelaporan Persyarikatan)");
    } else if (pdmUnit) {
      // Fallback R-PDB-KAJICEPAT-ALT (PDB2019 hlm. 12)
      fallbackTriggered = true;
      fallbackRuleCode = "R-PDB-KAJICEPAT-ALT";
      executorUnitId = mdmcPwmDiy?.id ?? "mdmc_pwm_diy";
      fallbackReason = `${pdmUnit.name} belum memiliki unit MDMC aktif — sesuai R-PDB-KAJICEPAT-ALT (PDB2019 hlm. 12), MDMC PWM DIY mengambil alih pelaksanaan kaji cepat berkoordinasi dengan PDM setempat dan melapor berjenjang hingga PP.`;

      pushStep(
        mdmcPwmDiy,
        "Pengambil Alih Kaji Cepat (Fallback R-PDB-KAJICEPAT-ALT — PDB2019 hlm. 12)"
      );
      pushStep(pdmUnit, "PDM Setempat (Koordinasi Lapangan Tanpa Unit MDMC)");
      pushStep(pwmDiy, "Pimpinan Wilayah Muhammadiyah DIY (Lapor Naik Wilayah)");
      pushStep(mdmcPp, "MDMC / LRB Pimpinan Pusat (Meja Tanggap Darurat Nasional)");
      pushStep(ppMuh, "Pimpinan Pusat Muhammadiyah (Puncak Pelaporan Persyarikatan)");
    }
  } else if (originUnit.level === "wilayah") {
    executorUnitId = mdmcPwmDiy?.id ?? originUnit.id;
    pushStep(mdmcPwmDiy, "MDMC Wilayah DIY (Penyusun SITREP / Laporan Wilayah)");
    pushStep(pwmDiy, "Pimpinan Wilayah Muhammadiyah DIY (Pengesah Wilayah)");
    pushStep(mdmcPp, "MDMC / LRB Pimpinan Pusat (Meja Tanggap Darurat Nasional)");
    pushStep(ppMuh, "Pimpinan Pusat Muhammadiyah (Puncak Pelaporan Persyarikatan)");
  } else {
    // Cabang / Ranting -> naik ke induk sampai PP
    pushStep(originUnit, "Pelapor Awal Lapangan");
    let curr = originUnit.parentId ? orgMap.get(originUnit.parentId) : undefined;
    while (curr) {
      pushStep(curr, `Penerus Berjenjang (${curr.level.toUpperCase()})`);
      curr = curr.parentId ? orgMap.get(curr.parentId) : undefined;
    }
    pushStep(mdmcPp, "MDMC / LRB Pimpinan Pusat");
    pushStep(ppMuh, "Pimpinan Pusat Muhammadiyah");
  }

  const reachedPusat = route.some(
    (s) => s.unitId === "mdmc_pp" || s.unitId === "pp_muhammadiyah"
  );

  const worldTime =
    input.submittedAtOverrideIso ?? (await getCurrentWorldTimeIso(db));
  const existingCount = (await db.select({ id: laneReportUps.id }).from(laneReportUps)).length;
  const id = deterministicId(
    "rep",
    `${input.reportType}:${originUnit.id}:${input.subject}:${worldTime}:${existingCount}`
  );

  const inserted = await db
    .insert(laneReportUps)
    .values({
      id,
      reportType: input.reportType,
      originUnitId: originUnit.id,
      executorUnitId,
      subject: input.subject.trim(),
      summary: input.summary.trim(),
      routeJson: JSON.stringify(route),
      reachedPusat,
      fallbackTriggered,
      fallbackRuleCode,
      fallbackReason,
      actorRole: input.actorRole,
      submittedAtWorldTime: worldTime,
      source: "user",
      dataStatus: "SIMULASI",
    })
    .returning();

  const row = inserted[0];
  if (!row) {
    throw new Error("Gagal menyimpan catatan Lapor Naik.");
  }

  await db.insert(auditLogs).values({
    worldTime,
    actorRole: input.actorRole,
    action: "lane.report_up_submitted",
    entityType: "lane_report_up",
    entityId: row.id,
    detailJson: JSON.stringify({
      reportType: row.reportType,
      originUnitId: row.originUnitId,
      executorUnitId: row.executorUnitId,
      fallbackTriggered: Boolean(row.fallbackTriggered),
      fallbackRuleCode: row.fallbackRuleCode,
      reachedPusat: Boolean(row.reachedPusat),
    }),
    mode: "simulasi",
  });

  return {
    ok: true,
    httpStatus: 201,
    reportUp: mapReportUpRow(row, orgMap),
  };
}

/**
 * Proyeksi deterministik catatan Dua Jalur & Lapor Naik dari timeline dunia simulasi
 * (tanpa menulis ke world_events sehingga fingerprint dunia tetap 100% utuh).
 */
function buildWorldProjectedLanes(
  hhmm: string,
  orgMap: Map<string, OrgUnitRow>
): {
  coordinations: CoordinationDto[];
  instructions: InstructionDto[];
  reportUps: ReportUpDto[];
} {
  const mins = hhmmToMinutes(hhmm);
  const nowIso = hhmmToIso(hhmm);
  const coordinations: CoordinationDto[] = [];
  const instructions: InstructionDto[] = [];
  const reportUps: ReportUpDto[] = [];

  const getName = (id: string) => orgMap.get(id)?.name ?? id;
  const getLevel = (id: string) => orgMap.get(id)?.level ?? "unknown";

  // 06:05 — Koordinasi Peringatan MDMC PP -> MDMC PWM DIY
  if (mins >= hhmmToMinutes("06:05")) {
    coordinations.push({
      id: "world_coord_0605",
      fromUnitId: "mdmc_pp",
      fromUnitName: getName("mdmc_pp"),
      fromLevel: getLevel("mdmc_pp"),
      toUnitId: "mdmc_pwm_diy",
      toUnitName: getName("mdmc_pwm_diy"),
      toLevel: getLevel("mdmc_pwm_diy"),
      kind: "peringatan",
      subject: "Koordinasi Peringatan Dini Hujan Lereng Merapi 44 mm/jam",
      body: "Meja Tanggap Darurat MDMC PP menyampaikan peringatan cuaca ekstrem lereng Merapi dan menyarankan MDMC PWM DIY mengusulkan instruksi siaga kepada Ketua PWM DIY.",
      dasarPersetujuan: "Qaidah UPP No. 01/QDH/I.0/B/2013 Ps. 7(2)",
      ruleRef: "QUPP2013-PS7-2",
      actorRole: "operator_pusat",
      sentAtWorldTime: "2026-12-07T06:05:00+07:00",
      status: mins >= hhmmToMinutes("06:20") ? "ditindaklanjuti" : "terkirim",
      source: "world",
      dataStatus: "SIMULASI",
    });
  }

  // 13:20 — Koordinasi Tawaran Asistensi MDMC PWM DIY -> MDMC PP (Kelas B)
  if (mins >= hhmmToMinutes("13:20")) {
    coordinations.push({
      id: "world_coord_1320",
      fromUnitId: "mdmc_pwm_diy",
      fromUnitName: getName("mdmc_pwm_diy"),
      fromLevel: getLevel("mdmc_pwm_diy"),
      toUnitId: "mdmc_pp",
      toUnitName: getName("mdmc_pp"),
      toLevel: getLevel("mdmc_pp"),
      kind: "tawaran_asistensi",
      subject: "Koordinasi Aktivasi Poskorwil Kelas B & Tawaran Asistensi Nasional",
      body: "Dua kabupaten terdampak (Sleman & Bantul). Poskorwil DIY aktif atas persetujuan PWM DIY; koordinasi dukungan relawan spesialis dan asistensi teknis dengan MDMC PP.",
      dasarPersetujuan: "Pengesahan Kelas B oleh Ketua PWM DIY (Demo)",
      ruleRef: "QUPP2013-PS7-2; PDB2019-P16",
      actorRole: "ketua_mdmc_diy",
      sentAtWorldTime: "2026-12-07T13:20:00+07:00",
      status: "terkirim",
      source: "world",
      dataStatus: "SIMULASI",
    });
  }

  // 06:20 — Instruksi Siaga Berjenjang PWM -> PDM -> PCM -> PRM (tenggat 30 menit)
  if (mins >= hhmmToMinutes("06:20")) {
    const sentIso = "2026-12-07T06:20:00+07:00";
    const worldChain: ReadonlyArray<{
      id: string;
      from: string;
      to: string;
      ackedAt: string | null;
      ackedBy: string | null;
    }> = [
      {
        id: "world_inst_0620_pdm_sleman",
        from: "pwm_diy",
        to: "pdm_sleman",
        ackedAt: mins >= hhmmToMinutes("06:26") ? "2026-12-07T06:26:00+07:00" : null,
        ackedBy: "pimpinan_pdm_sleman",
      },
      {
        id: "world_inst_0620_pcm_cangkringan",
        from: "pdm_sleman",
        to: "pcm_cangkringan",
        ackedAt: mins >= hhmmToMinutes("06:31") ? "2026-12-07T06:31:00+07:00" : null,
        ackedBy: "pcm_cangkringan",
      },
      {
        id: "world_inst_0620_prm_glagaharjo",
        from: "pcm_cangkringan",
        to: "prm_glagaharjo",
        ackedAt: mins >= hhmmToMinutes("06:38") ? "2026-12-07T06:38:00+07:00" : null,
        ackedBy: "prm_glagaharjo",
      },
      {
        id: "world_inst_0620_prm_kepuharjo",
        from: "pcm_cangkringan",
        to: "prm_kepuharjo",
        ackedAt: mins >= hhmmToMinutes("06:42") ? "2026-12-07T06:42:00+07:00" : null,
        ackedBy: "pcm_cangkringan",
      },
      {
        id: "world_inst_0620_prm_umbulharjo",
        from: "pcm_cangkringan",
        to: "prm_umbulharjo",
        ackedAt: null,
        ackedBy: null,
      },
    ];

    for (const item of worldChain) {
      const elapsed = computeElapsedMinutes(sentIso, item.ackedAt ?? nowIso);
      const isOverdue = item.ackedAt === null && elapsed >= 30;
      const status: InstructionStatus = item.ackedAt
        ? "diterima"
        : isOverdue
          ? "terlambat_dieskalasi"
          : "menunggu";

      const parentId = orgMap.get(item.to)?.parentId ?? item.from;

      instructions.push({
        id: item.id,
        batchId: "world_batch_0620",
        fromUnitId: item.from,
        fromUnitName: getName(item.from),
        fromLevel: getLevel(item.from),
        toUnitId: item.to,
        toUnitName: getName(item.to),
        toLevel: getLevel(item.to),
        subject: "Instruksi Siaga Lereng Merapi — Aktivasi Titik Evakuasi Ranting",
        body: "Siagakan masjid dan sekolah Muhammadiyah di koridor Kali Gendol & Boyong; kirim tanda terima dalam 30 menit.",
        ruleRef: "SK264-INSTRUKSI; ADART-PS9; ADART-PS21",
        actorRole: "pimpinan_pwm",
        sentAtWorldTime: sentIso,
        ackDeadlineMinutes: 30,
        elapsedMinutes: elapsed,
        status,
        ackedAtWorldTime: item.ackedAt,
        ackedByRole: item.ackedAt ? item.ackedBy : null,
        escalatedToParentId: isOverdue ? parentId : null,
        escalatedToParentName: isOverdue ? getName(parentId) : null,
        escalatedAtWorldTime: isOverdue ? "2026-12-07T06:51:00+07:00" : null,
        source: "world",
        dataStatus: "SIMULASI",
      });
    }
  }

  // 08:30 — Lapor Naik Kaji Cepat 3-12 jam Sleman -> PDM -> PWM -> PP
  if (mins >= hhmmToMinutes("08:30")) {
    const chainIds = [
      { id: "mdmc_pdm_sleman", role: "Pelaksana Kaji Cepat 3–12 Jam Daerah" },
      { id: "pdm_sleman", role: "Pimpinan Daerah Setingkat" },
      { id: "mdmc_pwm_diy", role: "Kompilasi & Verifikasi MDMC Wilayah DIY" },
      { id: "pwm_diy", role: "Pimpinan Wilayah Muhammadiyah DIY" },
      { id: "mdmc_pp", role: "Meja Tanggap Darurat MDMC PP" },
      { id: "pp_muhammadiyah", role: "Pimpinan Pusat Muhammadiyah" },
    ];
    reportUps.push({
      id: "world_rep_0830_sleman",
      reportType: "asesmen_kaji_cepat",
      originUnitId: "pdm_sleman",
      originUnitName: getName("pdm_sleman"),
      executorUnitId: "mdmc_pdm_sleman",
      executorUnitName: getName("mdmc_pdm_sleman"),
      subject: "Kaji Cepat 3–12 Jam Lahar Dingin Koridor Merapi (Sleman)",
      summary:
        "Formulir Asesmen I–X lengkap termasuk bagian VIII kondisi AUM di koridor Kali Gendol & Boyong mengalir otomatis PDM → PWM → PP.",
      route: chainIds.map((c, idx) => ({
        step: idx + 1,
        unitId: c.id,
        unitName: getName(c.id),
        level: getLevel(c.id),
        orgType: orgMap.get(c.id)?.orgType ?? "pimpinan",
        roleInFlow: c.role,
        status: "selesai",
      })),
      reachedPusat: true,
      fallbackTriggered: false,
      fallbackRuleCode: null,
      fallbackReason: null,
      actorRole: "operator_sleman",
      submittedAtWorldTime: "2026-12-07T08:30:00+07:00",
      source: "world",
      dataStatus: "SIMULASI",
    });
  }

  // 19:00 — Lapor Naik SITREP #1 Harian DIY -> PWM -> PP
  if (mins >= hhmmToMinutes("19:00")) {
    const chainIds = [
      { id: "mdmc_pwm_diy", role: "Poskorwil MDMC DIY (Penyusun SITREP #1 A–L)" },
      { id: "pwm_diy", role: "Pimpinan Wilayah Muhammadiyah DIY (Pengesah)" },
      { id: "mdmc_pp", role: "MDMC Pimpinan Pusat (Penerima SITREP & Versi WA)" },
      { id: "pp_muhammadiyah", role: "Pimpinan Pusat Muhammadiyah" },
    ];
    reportUps.push({
      id: "world_rep_1900_sitrep",
      reportType: "sitrep_harian",
      originUnitId: "mdmc_pwm_diy",
      originUnitName: getName("mdmc_pwm_diy"),
      executorUnitId: "mdmc_pwm_diy",
      executorUnitName: getName("mdmc_pwm_diy"),
      subject: "SITREP Harian #1 (Bagian A–L & Versi WA) — Poskorwil DIY",
      summary:
        "Rekapitulasi harian operasi gabungan Sleman & Bantul pasca rapat koordinasi harian Poskorwil DIY.",
      route: chainIds.map((c, idx) => ({
        step: idx + 1,
        unitId: c.id,
        unitName: getName(c.id),
        level: getLevel(c.id),
        orgType: orgMap.get(c.id)?.orgType ?? "pimpinan",
        roleInFlow: c.role,
        status: "selesai",
      })),
      reachedPusat: true,
      fallbackTriggered: false,
      fallbackRuleCode: null,
      fallbackReason: null,
      actorRole: "ketua_mdmc_diy",
      submittedAtWorldTime: "2026-12-07T19:00:00+07:00",
      source: "world",
      dataStatus: "SIMULASI",
    });
  }

  return { coordinations, instructions, reportUps };
}

export async function getDualLanesSnapshot(
  db: MdisDb,
  atParam?: string | null
): Promise<DualLanesSnapshot> {
  const currentIso = await getCurrentWorldTimeIso(db);
  const hhmm =
    atParam && isValidHhmm(atParam) ? atParam : isoToHhmm(currentIso);
  const nowIso = hhmmToIso(hhmm);

  const orgMap = await loadOrgMap(db);
  const projected = buildWorldProjectedLanes(hhmm, orgMap);

  const [userCoords, userInsts, userReps] = await Promise.all([
    db.select().from(laneCoordinations).orderBy(asc(laneCoordinations.sentAtWorldTime)),
    db.select().from(laneInstructions).orderBy(asc(laneInstructions.sentAtWorldTime)),
    db.select().from(laneReportUps).orderBy(asc(laneReportUps.submittedAtWorldTime)),
  ]);

  const coordinations = [
    ...projected.coordinations,
    ...userCoords.map((r) => mapCoordinationRow(r, orgMap)),
  ];

  const instructions = [
    ...projected.instructions,
    ...userInsts.map((r) => {
      const dto = mapInstructionRow(r, orgMap, nowIso);
      if (
        dto.status === "menunggu" &&
        !dto.ackedAtWorldTime &&
        dto.elapsedMinutes >= dto.ackDeadlineMinutes
      ) {
        const parentId = orgMap.get(dto.toUnitId)?.parentId ?? dto.fromUnitId;
        return {
          ...dto,
          status: "terlambat_dieskalasi" as const,
          escalatedToParentId: parentId,
          escalatedToParentName: orgMap.get(parentId)?.name ?? parentId,
          escalatedAtWorldTime: nowIso,
        };
      }
      return dto;
    }),
  ];

  const reportUps = [
    ...projected.reportUps,
    ...userReps.map((r) => mapReportUpRow(r, orgMap)),
  ];

  const allOrgs = Array.from(orgMap.values()).map((u) => ({
    id: u.id,
    code: u.code,
    name: u.name,
    level: u.level,
    orgType: u.orgType,
    parentId: u.parentId,
    kabupaten: u.kabupaten,
    hasMdmcUnit: Boolean(u.hasMdmcUnit),
  }));

  return {
    worldTime: nowIso,
    hhmm,
    coordinations,
    instructions,
    reportUps,
    summary: {
      coordinationsCount: coordinations.length,
      instructionsTotal: instructions.length,
      instructionsAcked: instructions.filter((i) => i.status === "diterima").length,
      instructionsPending: instructions.filter((i) => i.status === "menunggu").length,
      instructionsEscalated: instructions.filter(
        (i) => i.status === "terlambat_dieskalasi"
      ).length,
      reportUpsCount: reportUps.length,
      fallbackReportsCount: reportUps.filter((r) => r.fallbackTriggered).length,
    },
    orgUnits: allOrgs,
    dataStatus: "SIMULASI",
  };
}
