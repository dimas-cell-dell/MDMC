/**
 * N25-10 - penyimpanan baris impor laporan resmi pada `opsDb` (MODUL SISI-SERVER). Baris lahir `USULAN`; hanya manusia
 * berwenang yang mengesahkan (`DISAHKAN`) atau menolak (`DITOLAK`); keputusan final (tidak dapat diputuskan ulang). Hanya
 * baris DISAHKAN yang diterapkan sebagai bidang RESMI (lihat `applyOfficialRowsToIncident`). Tidak menyentuh `world_events`/simDb.
 * Teks tempelan yang sampai ke sini sudah disamarkan oleh parser (nomor telepon/rekening, baris kontak).
 */
import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { liveIncidents, officialImportRow, type OfficialImportRowRecord } from "@/db/schema";
import { IMPACT_FIELDS, type ImpactField } from "@/lib/live/impact/impactTypes";
import { persistImpactSnapshots } from "@/lib/live/impact/impactStore";
import {
  appendIncidentTimelineEvent,
  deleteLiveIncidentsByIds,
  liveIncidentRowToRecord,
  upsertLiveIncidentsAndTimeline,
} from "@/lib/live/livePersistence";
import {
  OFFICIAL_MATCH_WINDOW_MS,
  applyOfficialRowsToIncident,
  buildIncidentFromOfficialRow,
  matchIncidentForOfficialRow,
  officialRowAsOf,
  officialSourceLabel,
  type MatchCandidate,
  type OfficialImportRow,
  type OfficialRowStatus,
} from "@/lib/live/officialImport/officialImportCore";
import type { ParsedOfficialReport } from "@/lib/live/officialImport/officialReportParser";
import type { HazardType } from "@/lib/types/incident";

const FIELD_SET: ReadonlySet<string> = new Set(IMPACT_FIELDS);
const HAZARD_SET: ReadonlySet<string> = new Set([
  "banjir", "banjir_bandang", "lahar_dingin", "longsor", "gempa", "tsunami", "likuifaksi", "erupsi", "cuaca_ekstrem",
  "gelombang_ekstrem", "kekeringan", "karhutla",
]);

function parseJson<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export function toOfficialRow(record: OfficialImportRowRecord): OfficialImportRow {
  return {
    id: record.id,
    batchId: record.batchId,
    rowIndex: record.rowIndex,
    status: record.status as OfficialRowStatus,
    hazard: (record.hazard as HazardType | "") ?? "",
    hazards: parseJson<HazardType[]>(record.hazardsJson, []),
    province: record.province,
    regency: record.regency,
    sourceLabel: record.sourceLabel,
    docTitle: record.docTitle,
    publisher: record.publisher,
    docDate: record.docDate,
    period: record.periodLabel,
    values: parseJson<Partial<Record<ImpactField, number>>>(record.valuesJson, {}),
    rawLine: record.rawLine,
    warnings: parseJson<string[]>(record.warningsJson, []),
    incidentId: record.incidentId,
    createdIncident: record.createdIncident === 1,
    decidedByRole: record.decidedByRole,
    decidedAt: record.decidedAt,
    createdAt: record.createdAt,
  };
}

function rowId(parts: readonly string[]): string {
  return `oir_${createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16)}`;
}

export interface ImportResult {
  batchId: string;
  rows: OfficialImportRow[];
  newCount: number;
  existingCount: number;
}

/** Menyimpan baris hasil parser sebagai USULAN. Idempoten: baris identik (dokumen+wilayah+isi) tidak digandakan. */
export async function importOfficialReport(
  db: MdisDb,
  parsed: ParsedOfficialReport,
  context: { nowIso: string }
): Promise<ImportResult> {
  const batchId = `batch_${createHash("sha256").update(`${context.nowIso}|${parsed.rows.length}|${parsed.meta.title ?? ""}`).digest("hex").slice(0, 12)}`;
  const label = officialSourceLabel(parsed.meta.publisher);
  const ids: string[] = [];
  let newCount = 0;
  for (const item of parsed.rows) {
    const id = rowId([parsed.meta.documentDate ?? "", item.province ?? "", item.regency, item.hazardText, JSON.stringify(item.values)]);
    ids.push(id);
    const before = await db.select({ id: officialImportRow.id }).from(officialImportRow).where(eq(officialImportRow.id, id)).limit(1);
    if (before.length > 0) continue;
    await db.insert(officialImportRow).values({
      id,
      batchId,
      rowIndex: item.index,
      status: "USULAN",
      hazard: item.hazards[0] ?? "",
      hazardsJson: JSON.stringify(item.hazards),
      province: item.province,
      regency: item.regency,
      sourceLabel: label,
      docTitle: parsed.meta.title,
      publisher: parsed.meta.publisher,
      docDate: parsed.meta.documentDate,
      periodLabel: parsed.meta.period,
      valuesJson: JSON.stringify(item.values),
      rawLine: item.rawLine,
      warningsJson: JSON.stringify(item.warnings),
      incidentId: null,
      createdIncident: 0,
      createdAt: context.nowIso,
    });
    newCount += 1;
  }
  const rows = ids.length > 0 ? await db.select().from(officialImportRow).where(inArray(officialImportRow.id, ids)).orderBy(asc(officialImportRow.rowIndex)) : [];
  return { batchId, rows: rows.map(toOfficialRow), newCount, existingCount: ids.length - newCount };
}

export async function listOfficialRows(db: MdisDb, status?: OfficialRowStatus, limit = 300): Promise<OfficialImportRow[]> {
  const query = db.select().from(officialImportRow);
  const rows = await (status ? query.where(eq(officialImportRow.status, status)) : query)
    .orderBy(desc(officialImportRow.createdAt), asc(officialImportRow.rowIndex))
    .limit(limit);
  return rows.map(toOfficialRow);
}

async function getRow(db: MdisDb, id: string): Promise<OfficialImportRow | null> {
  const [record] = await db.select().from(officialImportRow).where(eq(officialImportRow.id, id)).limit(1);
  return record ? toOfficialRow(record) : null;
}

export type StoreResult<T> = ({ ok: true } & T) | { ok: false; code: string; error: string; status: number };

export interface OfficialRowPatch {
  /** Nilai koreksi per bidang; `null` menghapus bidang. Bilangan bulat >= 0 (0 tidak dipakai sebagai angka dampak). */
  values?: Partial<Record<ImpactField, number | null>>;
  hazard?: HazardType;
  regency?: string;
  province?: string | null;
}

/** Koreksi manusia pada baris USULAN (sebelum pengesahan). Baris yang sudah diputuskan tidak dapat diubah. */
export async function updateOfficialRow(db: MdisDb, id: string, patch: OfficialRowPatch): Promise<StoreResult<{ row: OfficialImportRow }>> {
  const current = await getRow(db, id);
  if (!current) return { ok: false, code: "TIDAK_DITEMUKAN", error: "Baris impor tidak ditemukan.", status: 404 };
  if (current.status !== "USULAN") {
    return { ok: false, code: "SUDAH_DIPUTUSKAN", error: "Baris yang sudah disahkan/ditolak tidak dapat diubah; gunakan koreksi pada panel dampak insiden.", status: 409 };
  }
  const values = { ...current.values };
  for (const [field, raw] of Object.entries(patch.values ?? {})) {
    if (!FIELD_SET.has(field)) return { ok: false, code: "BIDANG_TIDAK_DIKENAL", error: `Bidang "${field}" tidak dikenal.`, status: 422 };
    if (raw === null) {
      delete values[field as ImpactField];
      continue;
    }
    if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw > 100_000_000) {
      return { ok: false, code: "NILAI_TIDAK_SAH", error: `Nilai ${field} harus bilangan bulat 0 atau lebih (kosongkan untuk menghapus).`, status: 422 };
    }
    values[field as ImpactField] = raw;
  }
  if (patch.hazard !== undefined && !HAZARD_SET.has(patch.hazard)) {
    return { ok: false, code: "BAHAYA_TIDAK_SAH", error: "Jenis bahaya tidak dikenal.", status: 422 };
  }
  const regency = patch.regency !== undefined ? patch.regency.trim() : current.regency;
  if (!regency || regency.length > 120) return { ok: false, code: "WILAYAH_TIDAK_SAH", error: "Nama kabupaten/kota tidak valid.", status: 422 };
  const hazard = patch.hazard ?? current.hazard;
  const province = patch.province !== undefined ? patch.province : current.province;
  await db
    .update(officialImportRow)
    .set({
      valuesJson: JSON.stringify(values),
      hazard,
      hazardsJson: JSON.stringify(hazard ? [hazard, ...current.hazards.filter((h) => h !== hazard)] : current.hazards),
      regency,
      province,
    })
    .where(and(eq(officialImportRow.id, id), eq(officialImportRow.status, "USULAN")));
  const row = await getRow(db, id);
  return { ok: true, row: row as OfficialImportRow };
}

async function matchCandidatesFor(db: MdisDb, row: OfficialImportRow): Promise<MatchCandidate[]> {
  const cutoff = new Date((Date.parse(officialRowAsOf(row)) || 0) - OFFICIAL_MATCH_WINDOW_MS).toISOString();
  const found = await db
    .select({ id: liveIncidents.id, hazard: liveIncidents.hazardType, regency: liveIncidents.regency, province: liveIncidents.province, eventTime: liveIncidents.eventTime })
    .from(liveIncidents)
    .where(gte(liveIncidents.eventTime, cutoff));
  return found;
}

export interface DecisionContext {
  role: string;
  userId: string | null;
  nowIso: string;
}

export async function decideOfficialRow(
  db: MdisDb,
  id: string,
  decision: "DISAHKAN" | "DITOLAK",
  context: DecisionContext
): Promise<StoreResult<{ row: OfficialImportRow; incidentId: string | null; created: boolean; withdrawn?: boolean }>> {
  const current = await getRow(db, id);
  if (!current) return { ok: false, code: "TIDAK_DITEMUKAN", error: "Baris impor tidak ditemukan.", status: 404 };

  // Pencabutan: satu-satunya perubahan yang diizinkan pada baris DISAHKAN (koreksi kesalahan manusia). Angka RESMI dari
  // baris ini berhenti dipakai; insiden yang DIBUAT oleh baris ini dihapus bila tidak ada baris DISAHKAN lain yang menautinya.
  if (current.status === "DISAHKAN" && decision === "DITOLAK") {
    await db
      .update(officialImportRow)
      .set({ status: "DITOLAK", decidedByRole: context.role, decidedByUser: context.userId, decidedAt: context.nowIso })
      .where(and(eq(officialImportRow.id, id), eq(officialImportRow.status, "DISAHKAN")));
    if (current.incidentId) {
      try {
        const stillLinked = (await loadRatifiedRowsByIncident(db, [current.incidentId])).get(current.incidentId) ?? [];
        if (current.createdIncident && stillLinked.length === 0) await deleteLiveIncidentsByIds(db, [current.incidentId]);
        else {
          await appendIncidentTimelineEvent(db, {
            incidentId: current.incidentId,
            eventType: "OFFICIAL_IMPORT",
            sourceName: current.sourceLabel,
            summary: "Pengesahan baris laporan resmi (diinput manual) dicabut manusia berwenang; angkanya tidak lagi dipakai",
            occurredAt: context.nowIso,
            dedupeKey: `official-import-withdrawn|${id}`,
          });
        }
      } catch {
        // Pencabutan sudah tersimpan; pembersihan insiden/linimasa bersifat tambahan.
      }
    }
    return { ok: true, row: (await getRow(db, id)) as OfficialImportRow, incidentId: current.incidentId, created: false, withdrawn: true };
  }

  if (current.status !== "USULAN") {
    return { ok: false, code: "SUDAH_DIPUTUSKAN", error: `Baris sudah berstatus ${current.status}; keputusan bersifat final.`, status: 409 };
  }

  if (decision === "DITOLAK") {
    await db
      .update(officialImportRow)
      .set({ status: "DITOLAK", decidedByRole: context.role, decidedByUser: context.userId, decidedAt: context.nowIso })
      .where(and(eq(officialImportRow.id, id), eq(officialImportRow.status, "USULAN")));
    return { ok: true, row: (await getRow(db, id)) as OfficialImportRow, incidentId: null, created: false };
  }

  if (Object.keys(current.values).filter((key) => (current.values[key as ImpactField] ?? 0) > 0).length === 0) {
    return { ok: false, code: "TANPA_ANGKA", error: "Baris tidak memuat angka dampak bernilai positif; tidak ada yang dapat disahkan.", status: 422 };
  }
  if (!current.hazard) {
    return { ok: false, code: "BAHAYA_TIDAK_DIKENALI", error: "Jenis kejadian belum dikenali; pilih jenis bahaya sebelum mengesahkan.", status: 422 };
  }

  let incidentId = matchIncidentForOfficialRow(current, await matchCandidatesFor(db, current));
  let created = false;
  const asRatified: OfficialImportRow = { ...current, status: "DISAHKAN", decidedByRole: context.role, decidedAt: context.nowIso };
  if (!incidentId) {
    const built = buildIncidentFromOfficialRow(current);
    if (!built.ok) return { ok: false, code: built.code, error: built.error, status: 422 };
    const withImpact = applyOfficialRowsToIncident(built.incident, [{ ...asRatified, incidentId: built.incident.id }], Date.parse(context.nowIso));
    await upsertLiveIncidentsAndTimeline(db, [withImpact], { nowIso: context.nowIso });
    incidentId = built.incident.id;
    created = true;
  }

  await db
    .update(officialImportRow)
    .set({
      status: "DISAHKAN",
      incidentId,
      createdIncident: created ? 1 : 0,
      decidedByRole: context.role,
      decidedByUser: context.userId,
      decidedAt: context.nowIso,
    })
    .where(and(eq(officialImportRow.id, id), eq(officialImportRow.status, "USULAN")));

  try {
    await appendIncidentTimelineEvent(db, {
      incidentId,
      eventType: "OFFICIAL_IMPORT",
      sourceName: current.sourceLabel,
      summary: `Laporan resmi diinput manual, disahkan manusia berwenang (${created ? "insiden dibuat dari laporan" : "ditautkan ke insiden"}); bukan umpan otomatis`,
      occurredAt: context.nowIso,
      dedupeKey: `official-import|${id}`,
    });
    const [incidentRow] = await db.select().from(liveIncidents).where(eq(liveIncidents.id, incidentId)).limit(1);
    if (incidentRow) {
      const incident = applyOfficialRowsToIncident(liveIncidentRowToRecord(incidentRow), [{ ...asRatified, incidentId }], Date.parse(context.nowIso));
      await persistImpactSnapshots(db, [incident], { nowIso: context.nowIso });
    }
  } catch {
    // Riwayat/linimasa adalah tambahan; kegagalan tulis tidak membatalkan pengesahan yang sudah tersimpan.
  }

  return { ok: true, row: (await getRow(db, id)) as OfficialImportRow, incidentId, created };
}

/** Baris DISAHKAN per insiden (untuk lapisan penilaian saat baca/agregasi). */
export async function loadRatifiedRowsByIncident(db: MdisDb, incidentIds: readonly string[]): Promise<Map<string, OfficialImportRow[]>> {
  const byIncident = new Map<string, OfficialImportRow[]>();
  if (incidentIds.length === 0) return byIncident;
  const records = await db
    .select()
    .from(officialImportRow)
    .where(and(eq(officialImportRow.status, "DISAHKAN"), inArray(officialImportRow.incidentId, [...incidentIds])))
    .orderBy(asc(officialImportRow.decidedAt), asc(officialImportRow.id));
  for (const record of records) {
    const row = toOfficialRow(record);
    if (!row.incidentId) continue;
    const list = byIncident.get(row.incidentId);
    if (list) list.push(row);
    else byIncident.set(row.incidentId, [row]);
  }
  return byIncident;
}

/** Id insiden yang DIBUAT oleh impor (agar aggregator menyertakannya walau tidak ada pada umpan siklus ini). */
export async function loadOfficialCreatedIncidentIds(db: MdisDb): Promise<string[]> {
  const records = await db
    .select({ incidentId: officialImportRow.incidentId })
    .from(officialImportRow)
    .where(and(eq(officialImportRow.status, "DISAHKAN"), eq(officialImportRow.createdIncident, 1)));
  return [...new Set(records.map((r) => r.incidentId).filter((v): v is string => typeof v === "string"))];
}
