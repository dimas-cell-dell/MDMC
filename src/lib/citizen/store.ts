import type { MdisDb } from "@/db";
import { clientOfDb } from "@/lib/audit/opsAudit";
import type { HazardType } from "@/lib/types/incident";
import type { CitizenInputMode, CitizenMode, CitizenReportRecord } from "./types";

function table(mode: CitizenMode): "sim_citizen_report" | "live_citizen_report" {
  return mode === "live" ? "live_citizen_report" : "sim_citizen_report";
}

function str(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

function num(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

function rowToRecord(row: Record<string, unknown>): CitizenReportRecord {
  return {
    id: String(row.id),
    clientRef: String(row.client_ref),
    hazard: String(row.hazard) as HazardType,
    lat: num(row.lat),
    lng: num(row.lng),
    placeLabel: String(row.place_label ?? ""),
    kabupaten: String(row.kabupaten ?? ""),
    detailText: String(row.detail_text),
    inputMode: String(row.input_mode) as CitizenInputMode,
    photoB64: str(row.photo_b64),
    illustration: Number(row.illustration) === 1,
    contactInfo: str(row.contact_info),
    deviceHash: String(row.device_hash),
    consentAt: String(row.consent_at),
    createdAt: String(row.created_at),
    assignmentId: str(row.assignment_id),
  };
}

export async function insertReport(db: MdisDb, mode: CitizenMode, r: CitizenReportRecord): Promise<void> {
  await clientOfDb(db).execute({
    sql: `INSERT INTO ${table(mode)} (id, client_ref, hazard, lat, lng, place_label, kabupaten, detail_text, input_mode, photo_b64, illustration, contact_info, device_hash, consent_at, created_at, assignment_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [r.id, r.clientRef, r.hazard, r.lat, r.lng, r.placeLabel, r.kabupaten, r.detailText, r.inputMode, r.photoB64, r.illustration ? 1 : 0, r.contactInfo, r.deviceHash, r.consentAt, r.createdAt, r.assignmentId],
  });
}

export async function getByClientRef(db: MdisDb, mode: CitizenMode, clientRef: string): Promise<CitizenReportRecord | null> {
  const res = await clientOfDb(db).execute({ sql: `SELECT * FROM ${table(mode)} WHERE client_ref = ?`, args: [clientRef] });
  return res.rows[0] ? rowToRecord(res.rows[0] as unknown as Record<string, unknown>) : null;
}

export async function getById(db: MdisDb, mode: CitizenMode, id: string): Promise<CitizenReportRecord | null> {
  const res = await clientOfDb(db).execute({ sql: `SELECT * FROM ${table(mode)} WHERE id = ?`, args: [id] });
  return res.rows[0] ? rowToRecord(res.rows[0] as unknown as Record<string, unknown>) : null;
}

export async function listReports(db: MdisDb, mode: CitizenMode, limit = 500): Promise<CitizenReportRecord[]> {
  const res = await clientOfDb(db).execute({ sql: `SELECT * FROM ${table(mode)} ORDER BY created_at ASC, id ASC LIMIT ?`, args: [limit] });
  return res.rows.map((row) => rowToRecord(row as unknown as Record<string, unknown>));
}

/** Laporan satu perangkat (terbaru terakhir), untuk pembatas laju dan deteksi duplikat; penyaringan waktu dilakukan di layanan. */
export async function listByDevice(db: MdisDb, mode: CitizenMode, deviceHash: string, limit = 100): Promise<CitizenReportRecord[]> {
  const res = await clientOfDb(db).execute({
    sql: `SELECT * FROM ${table(mode)} WHERE device_hash = ? ORDER BY created_at ASC, id ASC LIMIT ?`,
    args: [deviceHash, limit],
  });
  return res.rows.map((row) => rowToRecord(row as unknown as Record<string, unknown>));
}
export async function setAssignment(db: MdisDb, mode: CitizenMode, ids: readonly string[], assignmentId: string): Promise<void> {
  const client = clientOfDb(db);
  for (const id of ids) {
    await client.execute({ sql: `UPDATE ${table(mode)} SET assignment_id = ? WHERE id = ? AND assignment_id IS NULL`, args: [assignmentId, id] });
  }
}
