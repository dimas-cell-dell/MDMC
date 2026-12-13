/**
 * N21-4 — pemicu notifikasi. Hanya tiga pemicu yang beralasan: penugasan ground check (N17), eskalasi merah
 * (Awas ≥ 30 menit tanpa konfirmasi lapangan/pengerahan), dan perubahan Kelas Respons (usulan internal).
 * Setiap pemicu idempoten lewat kunci `…:<id>:<penerima>:<kanal>`; pelanggaran aturan ditangani di `enqueueNotification`.
 */
import type { MdisDb } from "@/db";
import { clientOfDb } from "@/lib/audit/opsAudit";
import { listResources } from "@/lib/resources/registry";
import type { NotifyConfig } from "./config";
import { dispatchOutbox, type DispatchReport } from "./dispatch";
import { listEndpointsByLevels, listEndpointsForUnit, type NotificationEndpoint } from "./endpoints";
import { enqueueNotification, type EnqueueInput } from "./outbox";
import { MDMC_DIRECT_UNIT_LEVELS, type AdapterSet } from "./types";

export const RED_ESCALATION_MINUTES = 30;

export interface TriggerReport {
  recipients: number;
  enqueued: number;
  duplicates: number;
  held: number;
  blockedPcmPrm: number;
  rateLimited: number;
  invalid: number;
}

function emptyReport(): TriggerReport {
  return { recipients: 0, enqueued: 0, duplicates: 0, held: 0, blockedPcmPrm: 0, rateLimited: 0, invalid: 0 };
}

async function fanOut(
  db: MdisDb,
  config: NotifyConfig,
  now: Date,
  endpoints: readonly NotificationEndpoint[],
  build: (endpoint: NotificationEndpoint) => EnqueueInput
): Promise<TriggerReport> {
  const report = emptyReport();
  report.recipients = endpoints.length;
  for (const endpoint of endpoints) {
    const result = await enqueueNotification(db, build(endpoint), now, config);
    if (result.ok) {
      if (result.duplicate) report.duplicates += 1;
      else {
        report.enqueued += 1;
        if (result.status === "DITAHAN_BELUM_SETUJU") report.held += 1;
      }
    } else if (result.code === "PCM_PRM_VIA_PIMPINAN") report.blockedPcmPrm += 1;
    else if (result.code === "RATE_LIMITED") report.rateLimited += 1;
    else report.invalid += 1;
  }
  return report;
}

function addReports(a: TriggerReport, b: TriggerReport): TriggerReport {
  return {
    recipients: a.recipients + b.recipients,
    enqueued: a.enqueued + b.enqueued,
    duplicates: a.duplicates + b.duplicates,
    held: a.held + b.held,
    blockedPcmPrm: a.blockedPcmPrm + b.blockedPcmPrm,
    rateLimited: a.rateLimited + b.rateLimited,
    invalid: a.invalid + b.invalid,
  };
}

function hazardLabel(hazardType: string): string {
  return hazardType.replace(/_/g, " ").trim();
}

export interface GroundCheckTriggerInput {
  assignmentId: string;
  assignedUnit: string;
  regionName: string;
  hazardType: string;
  deadlineMinutes: number;
}

export async function notifyGroundCheckAssigned(
  db: MdisDb,
  config: NotifyConfig,
  now: Date,
  input: GroundCheckTriggerInput
): Promise<TriggerReport> {
  const endpoints = await listEndpointsForUnit(db, input.assignedUnit);
  return fanOut(db, config, now, endpoints, (endpoint) => ({
    recipientId: endpoint.recipientId,
    channel: endpoint.channel,
    templateId: "ground_check_ditugaskan",
    params: { regionName: input.regionName, hazardLabel: hazardLabel(input.hazardType), deadlineMinutes: input.deadlineMinutes },
    idempotencyKey: `gc:${input.assignmentId}:${endpoint.recipientId}:${endpoint.channel}`,
  }));
}

export interface ResponseClassTriggerInput {
  incidentId: string;
  regionName: string;
  responseClass: string;
}

export async function notifyResponseClassChanged(
  db: MdisDb,
  config: NotifyConfig,
  now: Date,
  input: ResponseClassTriggerInput
): Promise<TriggerReport> {
  const endpoints = await listEndpointsByLevels(db, MDMC_DIRECT_UNIT_LEVELS);
  return fanOut(db, config, now, endpoints, (endpoint) => ({
    recipientId: endpoint.recipientId,
    channel: endpoint.channel,
    templateId: "kelas_respons_berubah",
    params: { regionName: input.regionName, responseClass: input.responseClass },
    idempotencyKey: `kelas:${input.incidentId}:${input.responseClass}:${endpoint.recipientId}:${endpoint.channel}`,
  }));
}

export interface EscalationReport extends TriggerReport {
  incidents: number;
}

/** Insiden Awas aktif ≥ 30 menit tanpa `GROUND_CHECK_CONFIRMED`/`QRD_DISPATCHED` ⇒ peringatan ke penerima MDMC. */
export async function scanRedEscalations(db: MdisDb, config: NotifyConfig, now: Date): Promise<EscalationReport> {
  const cutoff = new Date(now.getTime() - RED_ESCALATION_MINUTES * 60_000).toISOString();
  const result = await clientOfDb(db).execute({
    sql: `SELECT i.id AS id, i.hazard_type AS hazard_type, i.regency AS regency, i.province AS province, i.first_seen_at AS first_seen_at
          FROM live_incidents i
          WHERE i.internal_alert_level = 'awas'
            AND i.lifecycle_status = 'AKTIF_TERKONFIRMASI'
            AND i.first_seen_at <= ?
            AND NOT EXISTS (
              SELECT 1 FROM live_incident_timeline t
              WHERE t.incident_id = i.id AND t.event_type IN ('QRD_DISPATCHED', 'GROUND_CHECK_CONFIRMED')
            )
          ORDER BY i.first_seen_at ASC
          LIMIT 50`,
    args: [cutoff],
  });

  let total = emptyReport();
  let incidents = 0;
  const endpoints = await listEndpointsByLevels(db, MDMC_DIRECT_UNIT_LEVELS);
  for (const row of result.rows) {
    incidents += 1;
    const firstSeen = Date.parse(String(row.first_seen_at));
    const minutes = Number.isFinite(firstSeen) ? Math.floor((now.getTime() - firstSeen) / 60_000) : 0;
    const regionName = String(row.regency || row.province || "");
    const part = await fanOut(db, config, now, endpoints, (endpoint) => ({
      recipientId: endpoint.recipientId,
      channel: endpoint.channel,
      templateId: "eskalasi_merah_30",
      params: { regionName, hazardLabel: hazardLabel(String(row.hazard_type)), minutes },
      idempotencyKey: `red30:${String(row.id)}:${endpoint.recipientId}:${endpoint.channel}`,
    }));
    total = addReports(total, part);
  }
  return { ...total, recipients: endpoints.length, incidents };
}

export interface ReminderOptions {
  /** Ambang kedaluwarsa registri (jam); pengingat dikirim saat entri terbaru unit berumur ≥ `reminderAfterHours`. */
  staleHours: number;
  /** Bawaan: dua pertiga ambang (membulat ke bawah), yaitu sebelum data menjadi `unknown`. */
  reminderAfterHours?: number;
  /** id unit ⇒ nama unit (dari `org_units`); unit tanpa nama dilewati. */
  unitNames: ReadonlyMap<string, string>;
}

export interface ReminderReport extends TriggerReport {
  units: number;
}

const DAY_MS = 86_400_000;

/**
 * N21-5 — pengingat pembaruan berkala registri sumber daya lewat kotak keluar (hanya dengan persetujuan). Paling banyak
 * satu pengingat per penerima per kanal per hari kalender UTC (kunci idempotensi memuat nomor hari).
 */
export async function scanResourceReminders(db: MdisDb, config: NotifyConfig, now: Date, options: ReminderOptions): Promise<ReminderReport> {
  const reminderAfter = options.reminderAfterHours ?? Math.max(1, Math.floor((options.staleHours * 2) / 3));
  const entries = await listResources(db, {});
  const newest = new Map<string, number>();
  for (const entry of entries) {
    const at = Date.parse(entry.updatedAt);
    if (Number.isFinite(at)) newest.set(entry.unitId, Math.max(newest.get(entry.unitId) ?? 0, at));
  }
  let total = emptyReport();
  let units = 0;
  const day = Math.floor(now.getTime() / DAY_MS);
  for (const [unitId, updatedAt] of newest) {
    const hoursSince = Math.floor((now.getTime() - updatedAt) / 3_600_000);
    const unitName = options.unitNames.get(unitId);
    if (!unitName || hoursSince < reminderAfter) continue;
    units += 1;
    const endpoints = await listEndpointsForUnit(db, unitName);
    const part = await fanOut(db, config, now, endpoints, (endpoint) => ({
      recipientId: endpoint.recipientId,
      channel: endpoint.channel,
      templateId: "pengingat_sumber_daya",
      params: { unitName, hoursSinceUpdate: hoursSince, staleHours: options.staleHours },
      idempotencyKey: `resrem:${unitId}:${day}:${endpoint.recipientId}:${endpoint.channel}`,
    }));
    total = addReports(total, part);
  }
  return { ...total, units };
}

export interface AarReminderReport extends TriggerReport {
  actions: number;
}

/**
 * N22-2 - pengingat tindak lanjut AAR yang melewati tenggat (Mode Live saja, lewat kotak keluar dan hanya dengan
 * persetujuan). Penerima = unit pada `ownerUnit` tindakan; PCM/PRM tetap diblokir oleh `enqueueNotification`.
 * Satu pengingat per tindakan per penerima per kanal per hari kalender UTC.
 */
export async function scanAarReminders(db: MdisDb, config: NotifyConfig, now: Date): Promise<AarReminderReport> {
  const today = now.toISOString().slice(0, 10);
  const day = Math.floor(now.getTime() / DAY_MS);
  const rows = await clientOfDb(db).execute("SELECT incident_id, incident_title, actions_json FROM live_aar ORDER BY incident_id LIMIT 500");
  let total = emptyReport();
  let actionsCount = 0;
  for (const row of rows.rows) {
    let actions: Array<{ id?: unknown; text?: unknown; ownerUnit?: unknown; dueDate?: unknown; done?: unknown }> = [];
    try {
      const parsed = JSON.parse(String(row.actions_json ?? "[]")) as unknown;
      if (Array.isArray(parsed)) actions = parsed;
    } catch {
      continue;
    }
    for (const action of actions) {
      if (action.done === true || typeof action.dueDate !== "string" || action.dueDate >= today) continue;
      if (typeof action.ownerUnit !== "string" || !action.ownerUnit.trim() || typeof action.id !== "string" || typeof action.text !== "string") continue;
      actionsCount += 1;
      const endpoints = await listEndpointsForUnit(db, action.ownerUnit);
      const part = await fanOut(db, config, now, endpoints, (endpoint) => ({
        recipientId: endpoint.recipientId,
        channel: endpoint.channel,
        templateId: "pengingat_tindak_lanjut_aar",
        params: { incidentTitle: String(row.incident_title), actionText: action.text as string, dueDate: action.dueDate as string },
        idempotencyKey: `aarrem:${String(row.incident_id)}:${action.id as string}:${day}:${endpoint.recipientId}:${endpoint.channel}`,
      }));
      total = addReports(total, part);
    }
  }
  return { ...total, actions: actionsCount };
}

/** Menyesuaikan teks bebas ke pola parameter templat (huruf/angka/spasi dan tanda baca dasar, maks. 80 karakter). */
function reminderText(value: string): string {
  return value.replace(/[^\p{L}\p{N} .,'()/-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80).trim();
}

export interface MeetingReminderReport extends TriggerReport {
  actions: number;
}

/**
 * N23-2 - pengingat tindak lanjut rapat harian yang lewat tenggat (Live saja, lewat kotak keluar dan hanya dengan
 * persetujuan). Hanya butir DISAHKAN, belum selesai, berpenanggung jawab unit; PCM/PRM tetap diblokir oleh
 * `enqueueNotification`. Satu pengingat per butir per penerima per kanal per hari kalender UTC.
 */
export async function scanMeetingReminders(db: MdisDb, config: NotifyConfig, now: Date): Promise<MeetingReminderReport> {
  const today = now.toISOString().slice(0, 10);
  const day = Math.floor(now.getTime() / DAY_MS);
  const rows = await clientOfDb(db).execute({
    sql: `SELECT i.id, i.text, i.owner_unit, i.due_date, m.title FROM live_meeting_item i JOIN live_meeting m ON m.id = i.meeting_id
     WHERE i.status = 'DISAHKAN' AND i.done = 0 AND i.type = 'tindak_lanjut' AND i.flag IS NULL AND i.due_date IS NOT NULL AND i.due_date < ?
       AND i.owner_unit IS NOT NULL AND i.owner_unit <> '' ORDER BY i.id LIMIT 500`,
    args: [today],
  });
  let total = emptyReport();
  let actionsCount = 0;
  for (const row of rows.rows) {
    actionsCount += 1;
    const endpoints = await listEndpointsForUnit(db, String(row.owner_unit));
    const part = await fanOut(db, config, now, endpoints, (endpoint) => ({
      recipientId: endpoint.recipientId,
      channel: endpoint.channel,
      templateId: "pengingat_tindak_lanjut_rapat",
      params: { meetingTitle: reminderText(String(row.title)), actionText: reminderText(String(row.text)), dueDate: String(row.due_date) },
      idempotencyKey: `mtgrem:${String(row.id)}:${day}:${endpoint.recipientId}:${endpoint.channel}`,
    }));
    total = addReports(total, part);
  }
  return { ...total, actions: actionsCount };
}

export interface NotificationCycleResult {
  escalation: EscalationReport;
  /** Hanya bila `resourceReminders` diberikan. */
  reminders: ReminderReport | null;
  /** Hanya bila `aarReminders: true` (N22-2). */
  aarReminders: AarReminderReport | null;
  /** Hanya bila `meetingReminders: true` (N23-2). */
  meetingReminders: MeetingReminderReport | null;
  dispatch: DispatchReport;
}

export async function runNotificationCycle(
  db: MdisDb,
  options: { now: Date; config: NotifyConfig; adapters?: AdapterSet; resourceReminders?: ReminderOptions; aarReminders?: boolean; meetingReminders?: boolean }
): Promise<NotificationCycleResult> {
  const escalation = await scanRedEscalations(db, options.config, options.now);
  const reminders = options.resourceReminders
    ? await scanResourceReminders(db, options.config, options.now, options.resourceReminders)
    : null;
  const aarReminders = options.aarReminders ? await scanAarReminders(db, options.config, options.now) : null;
  const meetingReminders = options.meetingReminders ? await scanMeetingReminders(db, options.config, options.now) : null;
  const dispatch = await dispatchOutbox(db, { now: options.now, config: options.config, adapters: options.adapters });
  return { escalation, reminders, aarReminders, meetingReminders, dispatch };
}
