/**
 * N23-3 - layanan Laporan Warga: pengiriman (persetujuan wajib, pembatas laju per perangkat, deteksi duplikat,
 * foto dibersihkan), tiket, klaster deterministik, dan pemicu penugasan ground check N17 (Live) / usulan (Simulasi).
 * Laporan warga TIDAK PERNAH otomatis terkonfirmasi; tidak ada jalur kode di modul ini yang menyentuh status verifikasi insiden.
 */
import { createHash } from "node:crypto";
import type { MdisDb } from "@/db";
import { appendOpsAudit, clientOfDb } from "@/lib/audit/opsAudit";
import { appendIncidentTimelineEvent } from "@/lib/live/livePersistence";
import { createVerificationAssignment, recommendVerificationUnit } from "@/lib/live/verificationAssignments";
import { HAZARD_LABELS_ID } from "@/lib/radar/commandHelpers";
import { getWorldState } from "@/lib/world/clock";
import { clusterReports, haversineKm, normalizePlace } from "./cluster";
import { buildSimulationCitizenReports } from "./derived";
import { sanitizePhotoDataUrl, simulationIllustrationSvg } from "./photo";
import { getByClientRef, getById, insertReport, listByDevice, listReports, setAssignment } from "./store";
import {
  CITIZEN_VERIFICATION_LABEL,
  DUPLICATE_WINDOW_MINUTES,
  MAX_DETAIL_LENGTH,
  MAX_PLACE_LENGTH,
  RATE_LIMIT_PER_HOUR,
  isCitizenHazard,
  type CitizenCluster,
  type CitizenInputMode,
  type CitizenMode,
  type CitizenReportRecord,
  type CitizenTicket,
} from "./types";

export interface CitizenDbs {
  sim: MdisDb;
  ops: MdisDb;
}

export type ServiceFail = { ok: false; status: number; code: string; error: string };
const fail = (status: number, code: string, error: string): ServiceFail => ({ ok: false, status, code, error });

export function normalizeMode(raw: string | null | undefined): CitizenMode {
  return raw === "live" ? "live" : "simulation";
}

export function dbOf(mode: CitizenMode, dbs: CitizenDbs): MdisDb {
  return mode === "live" ? dbs.ops : dbs.sim;
}

export async function nowIsoFor(mode: CitizenMode, sim: MdisDb): Promise<string> {
  return mode === "simulation" ? (await getWorldState(sim)).currentTime : new Date().toISOString();
}

export function deviceHashOf(deviceId: string): string {
  return createHash("sha256").update(`mdis-warga|${deviceId}`, "utf8").digest("hex").slice(0, 16);
}

function ticketCode(id: string): string {
  return `TW-${createHash("sha256").update(id, "utf8").digest("hex").slice(0, 6).toUpperCase()}`;
}

function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export interface TriggerInfo {
  clusterId: string;
  mode: CitizenMode;
  /** Live: id tiket penugasan nyata. Simulasi: `null` (hanya usulan; tiket penugasan hidup di opsDb). */
  assignmentId: string | null;
  linkedIncidentId: string | null;
  proposal: { unit: string; deadlineMinutes: number; label: string } | null;
}

async function allReports(mode: CitizenMode, dbs: CitizenDbs, nowIso: string): Promise<CitizenReportRecord[]> {
  const stored = await listReports(dbOf(mode, dbs), mode);
  const derived = mode === "simulation" ? buildSimulationCitizenReports(nowIso) : [];
  return [...derived, ...stored];
}

function proposalFor(cluster: CitizenCluster): NonNullable<TriggerInfo["proposal"]> {
  return {
    unit: recommendVerificationUnit(`${cluster.placeLabel} ${cluster.kabupaten}`.trim(), null, cluster.kabupaten ? [cluster.kabupaten] : undefined),
    deadlineMinutes: 45,
    label: "Usulan ground check (SIMULASI, belum ditugaskan)",
  };
}

async function triggerLive(ops: MdisDb, cluster: CitizenCluster, nowIso: string): Promise<TriggerInfo> {
  let incident: { id: string; title: string } | null = null;
  if (cluster.centroid) {
    const res = await clientOfDb(ops).execute({
      sql: "SELECT id, title, lat, lng FROM live_incidents WHERE hazard_type = ? AND lat IS NOT NULL AND lng IS NOT NULL",
      args: [cluster.hazard],
    });
    let best = Number.POSITIVE_INFINITY;
    for (const row of res.rows) {
      const d = haversineKm(cluster.centroid.lat, cluster.centroid.lng, Number(row.lat), Number(row.lng));
      if (d <= 25 && d < best) {
        best = d;
        incident = { id: String(row.id), title: String(row.title) };
      }
    }
  }
  const hazardLabel = HAZARD_LABELS_ID[cluster.hazard];
  const region = [cluster.placeLabel, cluster.kabupaten].filter(Boolean).join(", ") || "Lokasi laporan warga";
  const incidentId = incident?.id ?? `warga_${cluster.id}`;
  const incidentTitle = incident?.title ?? `Laporan warga: ${hazardLabel}`;
  const assignment = await createVerificationAssignment(
    ops,
    {
      incidentId,
      incidentTitle,
      regionName: region,
      hazardType: cluster.hazard,
      assigneeName: "Relawan TRC setempat (ditentukan koordinator)",
      deadlineMinutes: 45,
      notes: `Dipicu klaster laporan warga (${cluster.reportCount} laporan, ${cluster.deviceCount} perangkat). Laporan belum diverifikasi.`,
    },
    { id: "sistem_laporan_warga", jabatan: "Sistem Laporan Warga (otomatis)" }
  );
  if (incident) {
    await appendIncidentTimelineEvent(ops, {
      incidentId: incident.id,
      eventType: "CITIZEN_REPORT",
      sourceName: "Laporan Warga",
      summary: `Klaster ${cluster.reportCount} laporan warga dari ${cluster.deviceCount} perangkat (belum diverifikasi); ground check ditugaskan.`,
      occurredAt: nowIso,
      dedupeKey: `citizen:${cluster.id}`,
    });
  }
  await setAssignment(ops, "live", cluster.memberIds, assignment.id);
  await appendOpsAudit(ops, {
    at: nowIso,
    actorRole: "sistem_laporan_warga",
    action: "citizen_cluster.ground_check_triggered",
    entityType: "citizen_cluster",
    entityId: cluster.id,
    detail: { reports: cluster.reportCount, devices: cluster.deviceCount, hazard: cluster.hazard, linkedIncident: Boolean(incident), assignmentId: assignment.id },
  });
  return { clusterId: cluster.id, mode: "live", assignmentId: assignment.id, linkedIncidentId: incident?.id ?? null, proposal: null };
}

function publicTicket(report: CitizenReportRecord, cluster: CitizenCluster | null, authorized: boolean): CitizenTicket {
  const status = cluster ? (cluster.assignmentId ? "DITUGASKAN" : "TERKLASTER") : "BARU";
  const ticket: CitizenTicket = {
    id: report.id,
    code: ticketCode(report.id),
    hazard: report.hazard,
    hazardLabel: HAZARD_LABELS_ID[report.hazard],
    kabupaten: report.kabupaten,
    createdAt: report.createdAt,
    status,
    verification: CITIZEN_VERIFICATION_LABEL,
    clusterId: cluster?.id ?? null,
    inputMode: report.inputMode,
    hasPhoto: report.photoB64 !== null || report.illustration,
  };
  if (authorized) {
    ticket.detail = {
      placeLabel: report.placeLabel,
      detailText: report.detailText,
      lat: report.lat,
      lng: report.lng,
      hasContact: report.contactInfo !== null,
    };
  }
  return ticket;
}

export interface SubmitOk {
  ok: true;
  deduplicated: boolean;
  ticket: CitizenTicket;
  cluster: CitizenCluster | null;
  trigger: TriggerInfo | null;
}

export async function submitCitizenReport(mode: CitizenMode, dbs: CitizenDbs, body: Record<string, unknown>): Promise<SubmitOk | ServiceFail> {
  if (body.consent !== true) {
    return fail(422, "CONSENT_REQUIRED", "Persetujuan wajib: centang bahwa Anda setuju laporan dipakai MDMC untuk verifikasi, sebelum mengirim.");
  }
  if (!isCitizenHazard(body.hazard)) return fail(422, "INVALID_HAZARD", "Jenis kejadian tidak dikenal.");
  const detailText = clean(body.detailText, MAX_DETAIL_LENGTH);
  if (detailText.length < 5) return fail(422, "INVALID_DETAIL", "Uraian kejadian minimal 5 karakter.");
  const clientRef = typeof body.clientRef === "string" ? body.clientRef.trim() : "";
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(clientRef)) return fail(422, "INVALID_CLIENT_REF", "Penanda laporan tidak valid.");
  const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(deviceId)) return fail(422, "INVALID_DEVICE", "Penanda perangkat tidak valid.");
  const lat = finiteOrNull(body.lat);
  const lng = finiteOrNull(body.lng);
  if ((lat === null) !== (lng === null)) return fail(422, "INVALID_LOCATION", "Lintang dan bujur harus diisi bersamaan.");
  if (lat !== null && lng !== null && (lat < -90 || lat > 90 || lng < -180 || lng > 180)) return fail(422, "INVALID_LOCATION", "Koordinat di luar rentang.");
  const placeLabel = clean(body.placeLabel, MAX_PLACE_LENGTH);
  const kabupaten = clean(body.kabupaten, 60);
  if (lat === null && placeLabel === "") return fail(422, "LOCATION_REQUIRED", "Isi nama tempat atau gunakan lokasi GPS.");
  const inputMode: CitizenInputMode = body.inputMode === "suara" ? "suara" : "ketik";

  let photoB64: string | null = null;
  if (body.photo !== undefined && body.photo !== null && body.photo !== "") {
    const photo = sanitizePhotoDataUrl(body.photo);
    if (!photo) return fail(422, "INVALID_PHOTO", "Foto harus JPEG sah berukuran kecil (diperkecil otomatis oleh aplikasi).");
    photoB64 = photo.b64;
  }
  let contactInfo = clean(body.contactInfo, 80) || null;
  if (contactInfo && mode === "simulation" && !/SIMULASI/i.test(contactInfo)) contactInfo = `${contactInfo} (SIMULASI)`;

  const target = dbOf(mode, dbs);
  const existing = await getByClientRef(target, mode, clientRef);
  const nowIso = await nowIsoFor(mode, dbs.sim);

  const buildResult = async (report: CitizenReportRecord, deduplicated: boolean): Promise<SubmitOk> => {
    const current = await allReports(mode, dbs, nowIso);
    const clusters = clusterReports(current);
    const cluster = clusters.find((c) => c.memberIds.includes(report.id)) ?? null;
    let trigger: TriggerInfo | null = null;
    if (!deduplicated && cluster?.triggersGroundCheck && !cluster.assignmentId) {
      trigger = mode === "live" ? await triggerLive(dbs.ops, cluster, nowIso) : { clusterId: cluster.id, mode, assignmentId: null, linkedIncidentId: null, proposal: proposalFor(cluster) };
    }
    const refreshed = mode === "live" && trigger?.assignmentId ? (await getById(target, mode, report.id)) ?? report : report;
    const finalCluster = mode === "live" && trigger?.assignmentId ? clusterReports(await allReports(mode, dbs, nowIso)).find((c) => c.memberIds.includes(report.id)) ?? cluster : cluster;
    return { ok: true, deduplicated, ticket: publicTicket(refreshed, finalCluster, false), cluster: finalCluster, trigger };
  };

  if (existing) return buildResult(existing, true);

  const deviceHash = deviceHashOf(deviceId);
  const nowMs = Date.parse(nowIso);
  const deviceReports = (await listByDevice(target, mode, deviceHash)).filter((r) => nowMs - Date.parse(r.createdAt) <= 3_600_000);
  if (deviceReports.length >= RATE_LIMIT_PER_HOUR) {
    return fail(429, "RATE_LIMITED", "Terlalu banyak laporan dari perangkat ini dalam satu jam. Coba lagi nanti.");
  }
  const place = normalizePlace(placeLabel);
  const duplicate = deviceReports.find((r) => {
    if (r.hazard !== body.hazard || nowMs - Date.parse(r.createdAt) > DUPLICATE_WINDOW_MINUTES * 60_000) return false;
    if (lat !== null && lng !== null && r.lat !== null && r.lng !== null) return haversineKm(lat, lng, r.lat, r.lng) <= 0.1;
    return place !== "" && place === normalizePlace(r.placeLabel);
  });
  if (duplicate) return buildResult(duplicate, true);

  const id = `cr_${createHash("sha256").update(`${mode}|${clientRef}`, "utf8").digest("hex").slice(0, 12)}`;
  const record: CitizenReportRecord = {
    id,
    clientRef,
    hazard: body.hazard,
    lat,
    lng,
    placeLabel,
    kabupaten,
    detailText,
    inputMode,
    photoB64,
    illustration: false,
    contactInfo,
    deviceHash,
    consentAt: nowIso,
    createdAt: nowIso,
    assignmentId: null,
  };
  await insertReport(target, mode, record);
  return buildResult(record, false);
}

export interface CitizenView {
  mode: CitizenMode;
  dataLabel: "SIMULASI" | "LIVE";
  tickets: CitizenTicket[];
  clusters: Array<Omit<CitizenCluster, "memberIds"> & { memberCount: number; proposal: TriggerInfo["proposal"] }>;
  summary: { total: number; clustered: number; assigned: number; triggered: number };
}

export async function loadCitizenView(mode: CitizenMode, dbs: CitizenDbs, authorized: boolean): Promise<CitizenView> {
  const nowIso = await nowIsoFor(mode, dbs.sim);
  const reports = await allReports(mode, dbs, nowIso);
  const clusters = clusterReports(reports);
  const byReport = new Map<string, CitizenCluster>();
  for (const cluster of clusters) for (const memberId of cluster.memberIds) byReport.set(memberId, cluster);
  const tickets = [...reports]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id))
    .map((report) => publicTicket(report, byReport.get(report.id) ?? null, authorized));
  return {
    mode,
    dataLabel: mode === "live" ? "LIVE" : "SIMULASI",
    tickets,
    clusters: clusters.map(({ memberIds, ...rest }) => ({
      ...rest,
      memberCount: memberIds.length,
      proposal: mode === "simulation" && rest.triggersGroundCheck ? proposalFor({ memberIds, ...rest }) : null,
    })),
    summary: {
      total: tickets.length,
      clustered: tickets.filter((t) => t.clusterId !== null).length,
      assigned: tickets.filter((t) => t.status === "DITUGASKAN").length,
      triggered: clusters.filter((c) => c.triggersGroundCheck).length,
    },
  };
}

export async function loadPhoto(mode: CitizenMode, dbs: CitizenDbs, id: string): Promise<{ kind: "jpeg"; bytes: Uint8Array } | { kind: "svg"; svg: string } | null> {
  const nowIso = await nowIsoFor(mode, dbs.sim);
  const report = (await allReports(mode, dbs, nowIso)).find((r) => r.id === id);
  if (!report) return null;
  if (report.photoB64) return { kind: "jpeg", bytes: Uint8Array.from(Buffer.from(report.photoB64, "base64")) };
  if (report.illustration) {
    return { kind: "svg", svg: simulationIllustrationSvg(`${HAZARD_LABELS_ID[report.hazard]} - ${report.kabupaten}`) };
  }
  return null;
}
