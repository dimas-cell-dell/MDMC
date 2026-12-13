/**
 * N23-2 - layanan Rapat Harian: pembuatan rapat dari teks (idempoten), pengesahan butir oleh peran berwenang,
 * pengiriman Koordinasi (bukan instruksi), dan penyaji tindak lanjut untuk Briefing/SITREP/pengingat.
 * Simulasi dan Live disimpan di tabel terpisah (`sim_*` di simDb, `live_*` di opsDb).
 */
import { createHash } from "node:crypto";
import type { MdisDb } from "@/db";
import { clientOfDb } from "@/lib/audit/opsAudit";
import { ROLE_MAP, INSTRUCTION_FORBIDDEN_MESSAGE, type RoleId } from "@/lib/auth/roles";
import { ROLE_DEFAULT_ORG_UNIT } from "@/lib/auth/orgBinding";
import type { FollowUpEntry } from "@/lib/briefing/types";
import { sendCoordination } from "@/lib/engines/lanes";
import { getWorldState } from "@/lib/world/clock";
import { extractMeeting, splitSentences, type CoordinationKind } from "./extract";
import { getItem, getMeeting, listOpenFollowUps, markDispatched, ratifyItemRow, saveMeeting, setItemDone } from "./store";
import {
  MAIN_BADGE,
  MAX_MEETING_TEXT,
  MEETING_ITEM_TYPE_LABEL,
  type MeetingDto,
  type MeetingItemDto,
  type MeetingItemRecord,
  type MeetingMode,
  type MeetingRecord,
  type MeetingSource,
  type SkippedSentence,
} from "./types";

export interface MeetingDbs {
  sim: MdisDb;
  ops: MdisDb;
}

export type ServiceFail = { ok: false; status: number; code: string; error: string };
export type ServiceResult<T> = ({ ok: true } & T) | ServiceFail;

const COORDINATION_KINDS: readonly CoordinationKind[] = ["informasi", "peringatan", "permintaan_data", "tawaran_asistensi"];
export const EMPTY_TEXT_MESSAGE = "Teks rapat kosong; tempel atau ketik hasil rapat terlebih dahulu.";
export const NOT_FOUND_MESSAGE = "Rapat atau butir tidak ditemukan pada mode ini.";
export const RATIFY_FORBIDDEN_MESSAGE = "Hanya Pimpinan PWM atau Admin Pusat yang dapat mengesahkan butir rapat (demo, bukan pengesahan resmi MDMC).";

function fail(status: number, code: string, error: string): ServiceFail {
  return { ok: false, status, code, error };
}

export function normalizeMode(raw: string | null | undefined): MeetingMode {
  return raw === "live" ? "live" : "simulation";
}

export function dbOf(mode: MeetingMode, dbs: MeetingDbs): MdisDb {
  return mode === "live" ? dbs.ops : dbs.sim;
}

/** Jam acuan: jam dunia pada Simulasi, jam server pada Live. */
export async function nowIsoFor(mode: MeetingMode, sim: MdisDb): Promise<string> {
  if (mode === "simulation") return (await getWorldState(sim)).currentTime;
  return new Date().toISOString();
}

/** Tanggal acuan `YYYY-MM-DD` (Live memakai WIB = UTC+7 agar "hari ini" sesuai hari kerja pengguna). */
export function baseDateOf(mode: MeetingMode, nowIso: string): string {
  if (mode === "simulation") return nowIso.slice(0, 10);
  return new Date(Date.parse(nowIso) + 7 * 3_600_000).toISOString().slice(0, 10);
}

export function normalizeMeetingText(text: string): string {
  return text.replace(/\r\n?/g, "\n").split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
}

function hashOf(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function meetingIdOf(mode: MeetingMode, normalizedText: string, baseDate: string): string {
  return `mtg_${hashOf(`${mode}|${baseDate}|${normalizedText}`).slice(0, 12)}`;
}

function formatDateId(iso: string): string {
  const months = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${months[m - 1]} ${y}`;
}

export function toItemDto(item: MeetingItemRecord): MeetingItemDto {
  return {
    id: item.id,
    seq: item.seq,
    type: item.type,
    typeLabel: MEETING_ITEM_TYPE_LABEL[item.type],
    text: item.text,
    ownerTitle: item.ownerTitle,
    ownerUnit: item.ownerUnit,
    dueDate: item.dueDate,
    flag: item.flag,
    status: item.status,
    ratifiedByRole: item.ratifiedByRole,
    ratifiedAt: item.ratifiedAt,
    done: item.done,
    dispatchedKind: item.dispatchedKind,
    dispatchedAt: item.dispatchedAt,
  };
}

export function watermarkFor(mode: MeetingMode): string {
  return mode === "live" ? "DRAF · LIVE" : "DRAF · SIMULASI";
}

export function toMeetingDto(mode: MeetingMode, meeting: MeetingRecord, items: MeetingItemRecord[]): MeetingDto {
  return {
    id: meeting.id,
    mode,
    title: meeting.title,
    source: meeting.source,
    meetingDate: meeting.meetingDate,
    charCount: meeting.charCount,
    skippedCount: meeting.skippedCount,
    createdByRole: meeting.createdByRole,
    createdAt: meeting.createdAt,
    dataLabel: mode === "live" ? "LIVE" : "SIMULASI",
    mainBadge: MAIN_BADGE,
    watermark: watermarkFor(mode),
    items: items.map(toItemDto),
  };
}

export interface CreateMeetingInput {
  text: unknown;
  source?: unknown;
  actorRole: string;
}

export async function createMeeting(
  mode: MeetingMode,
  dbs: MeetingDbs,
  input: CreateMeetingInput
): Promise<ServiceResult<{ meeting: MeetingDto; created: boolean; skipped: SkippedSentence[] }>> {
  if (typeof input.text !== "string") return fail(422, "INVALID_BODY", "Teks rapat wajib berupa string.");
  const text = normalizeMeetingText(input.text);
  if (text.length === 0) return fail(422, "EMPTY_TEXT", EMPTY_TEXT_MESSAGE);
  if (text.length > MAX_MEETING_TEXT) return fail(422, "TEXT_TOO_LONG", `Teks rapat maksimal ${MAX_MEETING_TEXT} karakter.`);
  const source: MeetingSource = input.source === "dikte" || input.source === "skrip" ? input.source : "tempel";

  const nowIso = await nowIsoFor(mode, dbs.sim);
  const baseDate = baseDateOf(mode, nowIso);
  const extraction = extractMeeting(text, baseDate);
  if (extraction.items.length === 0 && splitSentences(text).length === 0) return fail(422, "EMPTY_TEXT", EMPTY_TEXT_MESSAGE);
  const id = meetingIdOf(mode, text, baseDate);
  const record: MeetingRecord = {
    id,
    title: `Rapat Harian MDMC, ${formatDateId(baseDate)}`,
    source,
    textHash: hashOf(text),
    charCount: text.length,
    meetingDate: baseDate,
    skippedCount: extraction.skipped.length,
    createdByRole: input.actorRole,
    createdAt: nowIso,
  };
  const target = dbOf(mode, dbs);
  const { created } = await saveMeeting(target, mode, { meeting: record, items: extraction.items.map((item) => ({ ...item, id: `${id}_${item.seq}` })) });
  const stored = await getMeeting(target, mode, id);
  if (!stored) return fail(500, "STORE_FAILED", "Rapat gagal disimpan.");
  return { ok: true, meeting: toMeetingDto(mode, stored.meeting, stored.items), created, skipped: extraction.skipped };
}

export async function loadMeeting(mode: MeetingMode, dbs: MeetingDbs, id: string): Promise<MeetingDto | null> {
  const stored = await getMeeting(dbOf(mode, dbs), mode, id);
  return stored ? toMeetingDto(mode, stored.meeting, stored.items) : null;
}

export function canRatify(roleId: string): boolean {
  const role = ROLE_MAP[roleId as RoleId];
  return Boolean(role && role.permissions.includes("rule:ratify"));
}

export async function ratifyItem(
  mode: MeetingMode,
  dbs: MeetingDbs,
  meetingId: string,
  itemId: string,
  actorRole: string
): Promise<ServiceResult<{ item: MeetingItemDto; already: boolean }>> {
  const target = dbOf(mode, dbs);
  const item = await getItem(target, mode, meetingId, itemId);
  if (!item) return fail(404, "NOT_FOUND", NOT_FOUND_MESSAGE);
  if (item.flag === "instruksi_mdmc") return fail(422, "INSTITUTION_CANNOT_INSTRUCT", INSTRUCTION_FORBIDDEN_MESSAGE);
  if (!canRatify(actorRole)) return fail(403, "FORBIDDEN", RATIFY_FORBIDDEN_MESSAGE);
  if (item.status === "DISAHKAN") return { ok: true, item: toItemDto(item), already: true };
  await ratifyItemRow(target, mode, itemId, actorRole, await nowIsoFor(mode, dbs.sim));
  const updated = (await getItem(target, mode, meetingId, itemId)) as MeetingItemRecord;
  return { ok: true, item: toItemDto(updated), already: false };
}

export async function setDone(mode: MeetingMode, dbs: MeetingDbs, meetingId: string, itemId: string, done: boolean): Promise<ServiceResult<{ item: MeetingItemDto }>> {
  const target = dbOf(mode, dbs);
  const item = await getItem(target, mode, meetingId, itemId);
  if (!item) return fail(404, "NOT_FOUND", NOT_FOUND_MESSAGE);
  await setItemDone(target, mode, itemId, done);
  return { ok: true, item: toItemDto((await getItem(target, mode, meetingId, itemId)) as MeetingItemRecord) };
}

export interface DispatchInput {
  kind: unknown;
  dasar: unknown;
  toUnit?: unknown;
  actorRole: string;
}

const PCM_PRM_LABEL = /\b(PCM|PRM|cabang|ranting)\b/i;
const PCM_PRM_MESSAGE = "MDMC tidak diperbolehkan menghubungi PCM/PRM secara langsung. PCM dan PRM hanya dijangkau melalui jalur Pimpinan (PDM → PCM → PRM; ART Muhammadiyah Ps. 21).";

/** Label unit ("PDM Bantul", "MDMC PDM Sleman", "PWM DIY") -> id `org_units`; `null` bila tidak dikenal. */
export async function resolveUnitId(db: MdisDb, label: string): Promise<string | null> {
  const tokens = label.trim().replace(/\s+/g, " ").split(" ");
  if (tokens.length === 0) return null;
  const isMdmc = /^mdmc$/i.test(tokens[0]);
  const rest = isMdmc ? tokens.slice(1) : tokens;
  if (rest.length === 0) return null;
  const level = rest[0].toLowerCase();
  const slug = rest.slice(1).map((t) => t.toLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean).join("_");
  let id: string | null = null;
  if (level === "pwm") id = isMdmc ? "mdmc_pwm_diy" : "pwm_diy";
  else if (level === "pp") id = isMdmc ? "mdmc_pp" : "pp_muhammadiyah";
  else if (level === "pdm" && slug) id = isMdmc ? `mdmc_pdm_${slug}` : `pdm_${slug}`;
  else if (level === "mdmc" && !isMdmc && slug) id = `mdmc_pdm_${slug}`;
  if (!id) return null;
  const found = await clientOfDb(db).execute({ sql: "SELECT id FROM org_units WHERE id = ?", args: [id] });
  return found.rows[0] ? id : null;
}

export async function dispatchItem(
  mode: MeetingMode,
  dbs: MeetingDbs,
  meetingId: string,
  itemId: string,
  input: DispatchInput
): Promise<ServiceResult<{ item: MeetingItemDto; kind: CoordinationKind; toUnit: string }>> {
  const target = dbOf(mode, dbs);
  const item = await getItem(target, mode, meetingId, itemId);
  if (!item) return fail(404, "NOT_FOUND", NOT_FOUND_MESSAGE);
  const kindRaw = typeof input.kind === "string" ? input.kind.trim().toLowerCase() : "";
  if (kindRaw === "instruksi" || kindRaw === "perintah" || item.flag === "instruksi_mdmc") {
    return fail(422, "INSTITUTION_CANNOT_INSTRUCT", INSTRUCTION_FORBIDDEN_MESSAGE);
  }
  if (!COORDINATION_KINDS.includes(kindRaw as CoordinationKind)) {
    return fail(422, "INVALID_COORDINATION_KIND", "Jenis koordinasi harus salah satu dari: informasi, peringatan, permintaan_data, atau tawaran_asistensi.");
  }
  const kind = kindRaw as CoordinationKind;
  if (item.type === "keputusan") return fail(422, "NOT_DISPATCHABLE", "Keputusan tidak dikirim sebagai koordinasi; kirim tindak lanjut atau disposisinya.");
  if (item.status !== "DISAHKAN") return fail(409, "NOT_RATIFIED", "Butir masih USULAN; sahkan terlebih dahulu sebelum dikirim sebagai Koordinasi.");
  const dasar = typeof input.dasar === "string" ? input.dasar.trim() : "";
  if (dasar.length < 5) {
    return fail(422, "MISSING_APPROVAL_BASIS", "Koordinasi MDMC wajib mencatat dasarPersetujuan / sepengetahuan pimpinan setingkat (Qaidah UPP No. 01/QDH/I.0/B/2013 Ps. 7(2)).");
  }
  const role = ROLE_MAP[input.actorRole as RoleId];
  if (!role || !role.permissions.includes("koordinasi:send")) {
    return fail(403, "FORBIDDEN", "Peran aktif tidak memiliki izin mengirim koordinasi MDMC.");
  }
  const toLabel = (typeof input.toUnit === "string" && input.toUnit.trim() ? input.toUnit.trim() : item.ownerUnit ?? "").slice(0, 80);
  if (!toLabel) return fail(422, "UNIT_REQUIRED", "Butir ini belum menyebut unit tujuan; isi unit tujuan Koordinasi.");
  if (PCM_PRM_LABEL.test(toLabel)) return fail(422, "PCM_PRM_DIRECT_FORBIDDEN", PCM_PRM_MESSAGE);

  const nowIso = await nowIsoFor(mode, dbs.sim);
  if (mode === "simulation") {
    const toUnitId = await resolveUnitId(dbs.sim, toLabel);
    if (!toUnitId) return fail(422, "UNIT_NOT_FOUND", "Unit tujuan tidak ditemukan di pohon organisasi.");
    const fromUnitId = ROLE_DEFAULT_ORG_UNIT[input.actorRole as RoleId];
    const result = await sendCoordination(dbs.sim, {
      actorRole: input.actorRole,
      fromUnitId,
      toUnitId,
      kind,
      subject: `Rapat Harian MDMC: ${item.type === "tindak_lanjut" ? "tindak lanjut" : "disposisi"}`,
      body: `${item.text}${item.dueDate ? ` (tenggat ${item.dueDate})` : ""}`,
      dasarPersetujuan: dasar,
    });
    if (!result.ok) return fail(result.httpStatus, result.code, result.error);
  }
  await markDispatched(target, mode, itemId, kind, nowIso);
  return { ok: true, item: toItemDto((await getItem(target, mode, meetingId, itemId)) as MeetingItemRecord), kind, toUnit: toLabel };
}

/** Tindak lanjut rapat (DISAHKAN, belum selesai) untuk Briefing; butir USULAN tidak ikut. */
export async function meetingActionsFor(mode: MeetingMode, dbs: MeetingDbs): Promise<FollowUpEntry[]> {
  const list = await listOpenFollowUps(dbOf(mode, dbs), mode);
  return list.map((entry) => ({
    id: entry.itemId,
    incidentTitle: entry.meetingTitle,
    text: entry.text,
    ownerTitle: entry.ownerTitle ?? "Belum ditentukan",
    dueDate: entry.dueDate ?? "belum ditentukan",
    href: "/rapat",
  }));
}
