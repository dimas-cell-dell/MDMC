/**
 * N21-4 — pemicu notifikasi. Hanya tiga pemicu yang beralasan: penugasan ground check (N17), eskalasi merah
 * (Awas ≥ 30 menit tanpa konfirmasi lapangan/pengerahan), dan perubahan Kelas Respons (usulan internal).
 * Setiap pemicu idempoten lewat kunci `…:<id>:<penerima>:<kanal>`; pelanggaran aturan ditangani di `enqueueNotification`.
 */
import type { MdisDb } from "@/db";
import { clientOfDb } from "@/lib/audit/opsAudit";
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

export interface NotificationCycleResult {
  escalation: EscalationReport;
  dispatch: DispatchReport;
}

export async function runNotificationCycle(
  db: MdisDb,
  options: { now: Date; config: NotifyConfig; adapters?: AdapterSet }
): Promise<NotificationCycleResult> {
  const escalation = await scanRedEscalations(db, options.config, options.now);
  const dispatch = await dispatchOutbox(db, { now: options.now, config: options.config, adapters: options.adapters });
  return { escalation, dispatch };
}
