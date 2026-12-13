import { createHash } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import {
  verificationAssignments,
  type VerificationAssignmentRow,
} from "@/db/schema";
import { appendOpsAudit } from "@/lib/audit/opsAudit";
import type { RoleDefinition, RoleId } from "@/lib/auth/roles";
import { geocodeIndonesiaText } from "@/lib/live/indonesiaGeocoder";
import { appendIncidentTimelineEvent } from "@/lib/live/livePersistence";
import { PWM_38_LIST } from "@/lib/live/pwm-roadmap";
import type { HazardType } from "@/lib/types/incident";

export type VerificationAssignmentStatus =
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "CONFIRMED_DISASTER"
  | "CONFIRMED_SAFE"
  | "EXPIRED";

export type VerificationConfirmedSource = "RELAWAN" | "BERITA_RESMI" | "OTORITAS";

export const DEFAULT_VERIFICATION_CHECKLIST = [
  "genangan_banjir",
  "longsor_pohon_tumbang",
  "kerusakan_rumah_akses",
  "korban_pengungsi",
  "foto_dan_gps",
] as const;

export type VerificationChecklistKey =
  (typeof DEFAULT_VERIFICATION_CHECKLIST)[number];

export const VERIFICATION_CHECKLIST_LABELS: Record<string, string> = {
  genangan_banjir: "Cek genangan / luapan air / banjir bandang",
  longsor_pohon_tumbang: "Cek tebing longsor / pohon tumbang",
  kerusakan_rumah_akses: "Cek kerusakan rumah warga, jembatan, & akses jalan",
  korban_pengungsi: "Cek ada/tidaknya korban jiwa, luka, & warga mengungsi",
  foto_dan_gps: "Kirim foto kondisi lapangan & titik GPS via /field",
};

const ASSIGN_ALLOWED_ROLES: ReadonlySet<RoleId> = new Set([
  "admin_pusat",
  "operator_pusat",
  "pimpinan_pwm",
  "ketua_mdmc_diy",
  "operator_diy",
  "pimpinan_pdm_sleman",
  "pimpinan_pdm_bantul",
  "operator_sleman",
  "operator_bantul",
  "koordinator_sleman",
]);

export function canAssignGroundCheck(role: RoleDefinition | null): boolean {
  if (!role) return false;
  return ASSIGN_ALLOWED_ROLES.has(role.id);
}

export function canUpdateGroundCheck(role: RoleDefinition | null): boolean {
  if (!role) return false;
  return (
    ASSIGN_ALLOWED_ROLES.has(role.id) || role.permissions.includes("field:report")
  );
}

export interface VerificationAssignmentDto {
  id: string;
  incidentId: string;
  incidentTitle: string;
  regionName: string;
  hazardType: string;
  assignedUnit: string;
  assigneeName: string;
  assigneeContact: string | null;
  deadlineMinutes: number;
  checklist: string[];
  notes: string | null;
  status: VerificationAssignmentStatus;
  resultSummary: string | null;
  confirmedHazardType: string | null;
  confirmedAffected: number | null;
  confirmedDisplaced: number | null;
  confirmedSource: VerificationConfirmedSource | null;
  createdAt: string;
  updatedAt: string;
  fieldReportUrl: string;
  whatsappMessage: string;
  radioScript: string;
}

export interface CreateVerificationAssignmentInput {
  incidentId: string;
  incidentTitle: string;
  regionName: string;
  hazardType: HazardType | string;
  assignedUnit?: string;
  assigneeName: string;
  assigneeContact?: string | null;
  deadlineMinutes?: number;
  checklist?: string[];
  notes?: string | null;
}

export interface UpdateVerificationAssignmentInput {
  status: VerificationAssignmentStatus;
  resultSummary?: string | null;
  confirmedHazardType?: HazardType | string | null;
  confirmedAffected?: number | null;
  confirmedDisplaced?: number | null;
  confirmedSource?: VerificationConfirmedSource | null;
}

const DIY_KABUPATEN_DISPLAY: ReadonlyArray<{ match: RegExp; unit: string }> = [
  { match: /\bsleman\b/i, unit: "TRC MDMC PDM Sleman" },
  { match: /\bbantul\b/i, unit: "TRC MDMC PDM Bantul" },
  {
    match: /\b(?:kota\s+yogyakarta|kota\s+jogja|yogyakarta)\b/i,
    unit: "TRC MDMC PDM Kota Yogyakarta",
  },
  { match: /\bkulon\s*progo\b/i, unit: "TRC MDMC PDM Kulon Progo" },
  { match: /\bgunung\s*kidul\b/i, unit: "TRC MDMC PDM Gunungkidul" },
];

function normalizeProvinceForPwmMatch(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\bpwm\b/g, "")
    .replace(/\bsumatera\b/g, "sumatra")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolvePwmDisplayName(provinceOrRegion: string): string | null {
  const norm = normalizeProvinceForPwmMatch(provinceOrRegion);
  if (!norm) return null;

  for (const pwm of PWM_38_LIST) {
    const pwmNorm = normalizeProvinceForPwmMatch(pwm.name);
    if (norm === pwmNorm || norm.includes(pwmNorm)) {
      return pwm.name; // e.g. "PWM Kalimantan Timur", "PWM Aceh"
    }
  }

  const geo = geocodeIndonesiaText(provinceOrRegion, "NASIONAL");
  if (geo.matched && geo.region === "NASIONAL") {
    const provNorm = normalizeProvinceForPwmMatch(geo.provinceName);
    for (const pwm of PWM_38_LIST) {
      if (normalizeProvinceForPwmMatch(pwm.name) === provNorm) {
        return pwm.name;
      }
    }
    return `PWM ${geo.provinceName}`;
  }

  return null;
}

/**
 * Merekomendasikan unit TRC MDMC setempat berdasarkan nama wilayah kejadian:
 * - Wilayah DIY -> `TRC MDMC PDM <Kabupaten>` (atau `TRC MDMC PWM DIY`)
 * - Luar DIY -> `TRC MDMC PWM <Nama Provinsi>` (mis. `TRC MDMC PWM Kalimantan Timur`, `TRC MDMC PWM Aceh`)
 */
export function recommendVerificationUnit(
  regionName: string,
  provinceName?: string | null,
  kabupatenNames?: readonly string[]
): string {
  const combined = [
    regionName,
    provinceName ?? "",
    ...(kabupatenNames ?? []),
  ]
    .filter(Boolean)
    .join(" ");

  const geo = geocodeIndonesiaText(combined, "NASIONAL");
  const isDiy =
    geo.matched
      ? geo.region === "DIY"
      : /\b(diy|daerah istimewa yogyakarta|yogyakarta|sleman|bantul|kulon\s*progo|gunung\s*kidul)\b/i.test(
          combined
        );

  if (isDiy) {
    for (const kab of DIY_KABUPATEN_DISPLAY) {
      if (kab.match.test(combined)) {
        return kab.unit;
      }
    }
    return "TRC MDMC PWM DIY";
  }

  const pwmName =
    resolvePwmDisplayName(provinceName ?? "") ??
    resolvePwmDisplayName(regionName) ??
    resolvePwmDisplayName(combined);

  if (pwmName) {
    return `TRC MDMC ${pwmName}`;
  }

  return `TRC MDMC PWM ${regionName.trim() || "Wilayah Setempat"}`;
}

function parseChecklistJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const clean = parsed
        .map((item) => String(item ?? "").trim())
        .filter((item) => item.length > 0);
      if (clean.length > 0) return clean;
    }
  } catch {
    // fallback ke default checklist
  }
  return [...DEFAULT_VERIFICATION_CHECKLIST];
}

export function buildVerificationWhatsappMessage(
  row: Pick<
    VerificationAssignmentRow,
    | "id"
    | "incidentTitle"
    | "regionName"
    | "hazardType"
    | "assignedUnit"
    | "assigneeName"
    | "deadlineMinutes"
    | "notes"
  >,
  checklist: readonly string[]
): string {
  const checklistLines = checklist.map(
    (key, idx) =>
      `${idx + 1}. [ ] ${VERIFICATION_CHECKLIST_LABELS[key] ?? key}`
  );
  const fieldReportUrl = `/field?assignmentId=${row.id}`;

  return [
    "*[PENUGASAN KONFIRMASI LAPANGAN / GROUND CHECK · MDMC]*",
    `Tiket: ${row.id} · Status: INTERNAL MDMC (SIMULASI)`,
    `Unit TRC: ${row.assignedUnit}`,
    `Petugas: ${row.assigneeName}`,
    `Lokasi: ${row.regionName}`,
    `Peringatan/Kejadian: ${row.incidentTitle}`,
    `Jenis Bahaya Awal: ${row.hazardType}`,
    `Batas Waktu Lapor: ${row.deadlineMinutes} menit`,
    "",
    "Daftar Cek Lapangan:",
    ...checklistLines,
    ...(row.notes ? ["", `Catatan Koordinator: ${row.notes}`] : []),
    "",
    `Laporkan hasil konfirmasi (Bencana Nyata / Aman) via: ${fieldReportUrl}`,
    "_Catatan: Penugasan koordinasi internal MDMC — bukan penetapan status resmi BMKG/BNPB/BPBD._",
  ].join("\n");
}

export function buildVerificationRadioScript(
  row: Pick<
    VerificationAssignmentRow,
    | "id"
    | "incidentTitle"
    | "regionName"
    | "hazardType"
    | "assignedUnit"
    | "assigneeName"
    | "deadlineMinutes"
  >,
  checklist: readonly string[]
): string {
  const checklistShort = checklist
    .map((key) => VERIFICATION_CHECKLIST_LABELS[key] ?? key)
    .join("; ");

  return [
    `CQ CQ CQ PUSDALOPS MDMC MEMANGGIL ${row.assignedUnit.toUpperCase()} (${row.assigneeName.toUpperCase()}) DI KANAL ORARI/RAPI VHF 145.000 MHz (SIMULASI).`,
    `TIKET KONFIRMASI: ${row.id} · BATAS LAPOR ${row.deadlineMinutes} MENIT.`,
    `TARGET GROUND CHECK: ${row.incidentTitle} DI WILAYAH ${row.regionName.toUpperCase()} (BAHAYA AWAL: ${row.hazardType.toUpperCase()}).`,
    `POIN CEK: ${checklistShort}.`,
    `LAPORKAN SEGERA APAKAH TERKONFIRMASI BENCANA NYATA ATAU KONDISI AMAN. GANTI.`,
  ].join("\n");
}

export function rowToVerificationAssignmentDto(
  row: VerificationAssignmentRow
): VerificationAssignmentDto {
  const checklist = parseChecklistJson(row.checklistJson);
  const fieldReportUrl = `/field?assignmentId=${row.id}`;
  return {
    id: row.id,
    incidentId: row.incidentId,
    incidentTitle: row.incidentTitle,
    regionName: row.regionName,
    hazardType: row.hazardType,
    assignedUnit: row.assignedUnit,
    assigneeName: row.assigneeName,
    assigneeContact: row.assigneeContact,
    deadlineMinutes: row.deadlineMinutes,
    checklist,
    notes: row.notes,
    status: row.status as VerificationAssignmentStatus,
    resultSummary: row.resultSummary,
    confirmedHazardType: row.confirmedHazardType,
    confirmedAffected: row.confirmedAffected,
    confirmedDisplaced: row.confirmedDisplaced,
    confirmedSource:
      (row.confirmedSource as VerificationConfirmedSource | null) ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    fieldReportUrl,
    whatsappMessage: buildVerificationWhatsappMessage(row, checklist),
    radioScript: buildVerificationRadioScript(row, checklist),
  };
}

export async function listVerificationAssignments(
  db: MdisDb,
  options: { incidentId?: string | null; id?: string | null } = {}
): Promise<VerificationAssignmentDto[]> {
  let rows: VerificationAssignmentRow[];
  if (options.id && options.id.trim()) {
    rows = await db
      .select()
      .from(verificationAssignments)
      .where(eq(verificationAssignments.id, options.id.trim()))
      .orderBy(desc(verificationAssignments.createdAt));
  } else if (options.incidentId && options.incidentId.trim()) {
    rows = await db
      .select()
      .from(verificationAssignments)
      .where(eq(verificationAssignments.incidentId, options.incidentId.trim()))
      .orderBy(desc(verificationAssignments.createdAt));
  } else {
    rows = await db
      .select()
      .from(verificationAssignments)
      .orderBy(desc(verificationAssignments.createdAt));
  }

  return rows.map(rowToVerificationAssignmentDto);
}

export async function getVerificationAssignmentById(
  db: MdisDb,
  id: string
): Promise<VerificationAssignmentDto | null> {
  const rows = await db
    .select()
    .from(verificationAssignments)
    .where(eq(verificationAssignments.id, id))
    .limit(1);
  return rows[0] ? rowToVerificationAssignmentDto(rows[0]) : null;
}

export async function createVerificationAssignment(
  db: MdisDb,
  input: CreateVerificationAssignmentInput,
  role: { id: string; jabatan: string }
): Promise<VerificationAssignmentDto> {
  const nowIso = new Date().toISOString();
  const checklist =
    input.checklist && input.checklist.length > 0
      ? input.checklist
      : [...DEFAULT_VERIFICATION_CHECKLIST];

  const assignedUnit =
    input.assignedUnit?.trim() || recommendVerificationUnit(input.regionName);

  const deadlineMinutes = Math.max(
    15,
    Math.min(240, Math.round(input.deadlineMinutes ?? 45))
  );

  const existing = await db
    .select({ id: verificationAssignments.id })
    .from(verificationAssignments);

  const digest = createHash("sha256")
    .update(
      `${input.incidentId}|${assignedUnit}|${input.assigneeName}|${nowIso}|${existing.length}`
    )
    .digest("hex")
    .slice(0, 10);
  const id = `va_gc_${digest}`;

  const row: VerificationAssignmentRow = {
    id,
    incidentId: input.incidentId.trim(),
    incidentTitle: input.incidentTitle.trim(),
    regionName: input.regionName.trim(),
    hazardType: String(input.hazardType).trim() || "cuaca_ekstrem",
    assignedUnit,
    assigneeName: input.assigneeName.trim(),
    assigneeContact: input.assigneeContact?.trim() || null,
    deadlineMinutes,
    checklistJson: JSON.stringify(checklist),
    notes: input.notes?.trim() || null,
    status: "ASSIGNED",
    resultSummary: null,
    confirmedHazardType: null,
    confirmedAffected: null,
    confirmedDisplaced: null,
    confirmedSource: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await db.insert(verificationAssignments).values(row);

  await appendOpsAudit(db, {
    at: nowIso,
    actorRole: role.id,
    action: "verification_assignment.created",
    entityType: "verification_assignment",
    entityId: id,
    detail: {
      incidentId: row.incidentId,
      regionName: row.regionName,
      assignedUnit: row.assignedUnit,
      deadlineMinutes: row.deadlineMinutes,
    },
  });

  try {
    await appendIncidentTimelineEvent(db, {
      incidentId: row.incidentId,
      eventType: "GROUND_CHECK_ASSIGNED",
      sourceName: `${role.jabatan} → ${row.assignedUnit}`,
      // N21-3 (minimisasi): linimasa kejadian bersifat publik — hanya nama UNIT, tidak pernah nama petugas.
      summary: `Penugasan Ground Check kepada ${row.assignedUnit}, target ${row.deadlineMinutes} menit.`,
      occurredAt: nowIso,
      dedupeKey: `assignment:${id}:created`,
    });
  } catch {
    // Non-blocking jika tabel timeline belum tersedia
  }

  return rowToVerificationAssignmentDto(row);
}

export async function updateVerificationAssignment(
  db: MdisDb,
  id: string,
  input: UpdateVerificationAssignmentInput,
  role: RoleDefinition
): Promise<VerificationAssignmentDto | null> {
  const existingRows = await db
    .select()
    .from(verificationAssignments)
    .where(eq(verificationAssignments.id, id))
    .limit(1);

  const existing = existingRows[0];
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const nextRow: VerificationAssignmentRow = {
    ...existing,
    status: input.status,
    resultSummary:
      input.resultSummary !== undefined
        ? input.resultSummary?.trim() || null
        : existing.resultSummary,
    confirmedHazardType:
      input.confirmedHazardType !== undefined
        ? input.confirmedHazardType?.trim() || null
        : existing.confirmedHazardType,
    confirmedAffected:
      input.confirmedAffected !== undefined
        ? input.confirmedAffected !== null && Number.isFinite(input.confirmedAffected)
          ? Math.max(0, Math.round(input.confirmedAffected))
          : null
        : existing.confirmedAffected,
    confirmedDisplaced:
      input.confirmedDisplaced !== undefined
        ? input.confirmedDisplaced !== null && Number.isFinite(input.confirmedDisplaced)
          ? Math.max(0, Math.round(input.confirmedDisplaced))
          : null
        : existing.confirmedDisplaced,
    confirmedSource:
      input.confirmedSource !== undefined
        ? input.confirmedSource
        : existing.confirmedSource ??
          (input.status === "CONFIRMED_DISASTER" ||
          input.status === "CONFIRMED_SAFE"
            ? "RELAWAN"
            : null),
    updatedAt: nowIso,
  };

  await db
    .update(verificationAssignments)
    .set({
      status: nextRow.status,
      resultSummary: nextRow.resultSummary,
      confirmedHazardType: nextRow.confirmedHazardType,
      confirmedAffected: nextRow.confirmedAffected,
      confirmedDisplaced: nextRow.confirmedDisplaced,
      confirmedSource: nextRow.confirmedSource,
      updatedAt: nextRow.updatedAt,
    })
    .where(eq(verificationAssignments.id, id));

  await appendOpsAudit(db, {
    at: nowIso,
    actorRole: role.id,
    action: "verification_assignment.updated",
    entityType: "verification_assignment",
    entityId: id,
    detail: {
      incidentId: existing.incidentId,
      previousStatus: existing.status,
      nextStatus: nextRow.status,
      confirmedHazardType: nextRow.confirmedHazardType,
      confirmedAffected: nextRow.confirmedAffected,
      confirmedDisplaced: nextRow.confirmedDisplaced,
    },
  });

  if (
    nextRow.status === "CONFIRMED_DISASTER" ||
    nextRow.status === "CONFIRMED_SAFE"
  ) {
    try {
      await appendIncidentTimelineEvent(db, {
        incidentId: existing.incidentId,
        eventType: "GROUND_CHECK_CONFIRMED",
        // N21-3 (minimisasi): hanya nama unit; nama petugas tidak disalin ke linimasa publik.
        sourceName: nextRow.assignedUnit,
        summary:
          nextRow.resultSummary ||
          (nextRow.status === "CONFIRMED_DISASTER"
            ? `Konfirmasi bencana di lapangan (${nextRow.confirmedHazardType ?? nextRow.hazardType}).`
            : "Hasil pengecekan lapangan menyatakan kondisi aman / terkendali."),
        occurredAt: nowIso,
        dedupeKey: `assignment:${id}:${nextRow.status}`,
      });
    } catch {
      // Non-blocking
    }
  }

  return rowToVerificationAssignmentDto(nextRow);
}

export async function deleteVerificationAssignment(
  db: MdisDb,
  id: string
): Promise<boolean> {
  const existing = await db
    .select({ id: verificationAssignments.id })
    .from(verificationAssignments)
    .where(eq(verificationAssignments.id, id))
    .limit(1);
  if (existing.length === 0) return false;
  await db
    .delete(verificationAssignments)
    .where(eq(verificationAssignments.id, id));
  return true;
}

export async function loadLatestAssignmentsByIncident(
  db: MdisDb
): Promise<Map<string, VerificationAssignmentDto>> {
  const rows = await db
    .select()
    .from(verificationAssignments)
    .orderBy(desc(verificationAssignments.updatedAt));

  const map = new Map<string, VerificationAssignmentDto>();
  for (const row of rows) {
    if (!map.has(row.incidentId)) {
      map.set(row.incidentId, rowToVerificationAssignmentDto(row));
    }
  }
  return map;
}
