import { createHash } from "node:crypto";
import { asc, desc, eq, inArray } from "drizzle-orm";
import type { MdisDb } from "@/db";
import {
  liveImpactCorrection,
  actionCardState,
  liveImpactSnapshot,
  liveIncidents,
  liveIncidentTimeline,
  type LiveIncidentRow,
  type LiveIncidentTimelineRow,
} from "@/db/schema";
import { makeIncidentCirclePolygon } from "@/lib/live/indonesiaGeocoder";
import type {
  BmkgCapMeta,
  CorroboratingSource,
  CrossCheckMeta,
  GeoPrecision,
  HazardType,
  IncidentAuthorityCode,
  IncidentConfirmationState,
  IncidentRecord,
  IncidentRegionScope,
  IncidentSourceType,
  IncidentVerificationStatus,
  LifecycleStatus,
  LivePeriodFilter,
  TrustTier,
  VaacAdvisoryMeta,
  VolcanoStatusMeta,
} from "@/lib/types/incident";

export type LiveTimelineEventType =
  | "INGESTED"
  | "BMKG_ALERT"
  | "NEWS_FUSION"
  | "GROUND_CHECK_ASSIGNED"
  | "GROUND_CHECK_CONFIRMED"
  | "CITIZEN_REPORT"
  | "QRD_DISPATCHED"
  | "RESOLVED"
  | "IMPACT_SNAPSHOT"
  | "IMPACT_CORRECTION"
  | "OFFICIAL_IMPORT";

export interface AppendTimelineEventInput {
  incidentId: string;
  eventType: LiveTimelineEventType;
  sourceName: string;
  summary: string;
  sourceUrl?: string | null;
  occurredAt: string;
  dedupeKey?: string;
}

export interface LiveIncidentDetailResult {
  incident: IncidentRecord;
  row: LiveIncidentRow;
  timeline: LiveIncidentTimelineRow[];
}

const VALID_HAZARDS: ReadonlySet<string> = new Set([
  "banjir",
  "banjir_bandang",
  "lahar_dingin",
  "longsor",
  "gempa",
  "tsunami",
  "likuifaksi",
  "erupsi",
  "cuaca_ekstrem",
  "gelombang_ekstrem",
  "kekeringan",
  "karhutla",
]);

const PERIOD_HOURS: Record<Exclude<LivePeriodFilter, "LIVE">, number> = {
  "6H": 6,
  "24H": 24,
  "7D": 7 * 24,
  "30D": 30 * 24,
};

function makeTimelineId(
  incidentId: string,
  eventType: LiveTimelineEventType,
  dedupeKey: string
): string {
  const digest = createHash("sha256")
    .update(`${incidentId}|${eventType}|${dedupeKey}`)
    .digest("hex")
    .slice(0, 14);
  return `tl_${digest}`;
}

export async function appendIncidentTimelineEvent(
  db: MdisDb,
  input: AppendTimelineEventInput
): Promise<void> {
  const key = input.dedupeKey ?? `${input.sourceName}|${input.summary.slice(0, 60)}`;
  const id = makeTimelineId(input.incidentId, input.eventType, key);
  await db
    .insert(liveIncidentTimeline)
    .values({
      id,
      incidentId: input.incidentId,
      eventType: input.eventType,
      sourceName: input.sourceName,
      summary: input.summary,
      sourceUrl: input.sourceUrl ?? null,
      occurredAt: input.occurredAt,
    })
    .onConflictDoNothing({ target: liveIncidentTimeline.id });
}

interface StoredLiveMetadata {
  regionScope?: IncidentRegionScope;
  sourceType?: IncidentSourceType;
  authorityCode?: IncidentAuthorityCode;
  sourceName?: string;
  sourceUrl?: string;
  verificationStatus?: IncidentVerificationStatus;
  trustBadgeLabel?: string;
  kabupatenCodes?: string[];
  kabupatenNames?: string[];
  kalurahanNames?: string[];
  kalurahanCount?: number;
  areaKm2?: number;
  corridorKm?: number;
  affectedLow?: number;
  affectedHigh?: number;
  vulnerable?: IncidentRecord["vulnerable"];
  summary?: string;
  estimationLabel?: string;
  impactVerified?: boolean;
  mmi?: number;
  capMeta?: BmkgCapMeta;
  vaacMeta?: VaacAdvisoryMeta;
  volcanoMeta?: VolcanoStatusMeta;
  crossCheckMeta?: CrossCheckMeta;
}

function serializeMetadata(inc: IncidentRecord): string {
  const meta: StoredLiveMetadata = {
    regionScope: inc.regionScope,
    sourceType: inc.sourceType,
    authorityCode: inc.authorityCode,
    sourceName: inc.sourceName,
    sourceUrl: inc.sourceUrl,
    verificationStatus: inc.verificationStatus,
    trustBadgeLabel: inc.trustBadgeLabel,
    kabupatenCodes: inc.kabupatenCodes,
    kabupatenNames: inc.kabupatenNames,
    kalurahanNames: inc.kalurahanNames,
    kalurahanCount: inc.kalurahanCount,
    areaKm2: inc.areaKm2,
    corridorKm: inc.corridorKm,
    affectedLow: inc.affectedLow,
    affectedHigh: inc.affectedHigh,
    vulnerable: inc.vulnerable,
    summary: inc.summary,
    estimationLabel: inc.estimationLabel,
    impactVerified: inc.impactVerified,
    mmi: inc.mmi,
    capMeta: inc.capMeta,
    vaacMeta: inc.vaacMeta,
    volcanoMeta: inc.volcanoMeta,
    crossCheckMeta: inc.crossCheckMeta,
  };
  return JSON.stringify(meta);
}

/**
 * Merekonstruksi `IncidentRecord` lengkap dari baris tabel `live_incidents`.
 */
export function liveIncidentRowToRecord(row: LiveIncidentRow): IncidentRecord {
  let meta: StoredLiveMetadata = {};
  try {
    meta = JSON.parse(row.metadataJson || "{}") as StoredLiveMetadata;
  } catch {
    meta = {};
  }

  let sources: CorroboratingSource[] = [];
  try {
    const parsed = JSON.parse(row.sourcesJson || "[]");
    if (Array.isArray(parsed)) {
      sources = parsed as CorroboratingSource[];
    }
  } catch {
    sources = [];
  }

  const hazard: HazardType = VALID_HAZARDS.has(row.hazardType)
    ? (row.hazardType as HazardType)
    : "cuaca_ekstrem";
  const severity: "waspada" | "siaga" | "awas" =
    row.internalAlertLevel === "awas" ||
    row.internalAlertLevel === "siaga" ||
    row.internalAlertLevel === "waspada"
      ? row.internalAlertLevel
      : "waspada";

  const coords: [number, number] = [row.lng, row.lat];
  const affected = row.affectedEstimate ?? 0;
  const displaced = row.displacedEstimate ?? 0;
  const regionScope: IncidentRegionScope =
    meta.regionScope ??
    (row.province.toLowerCase().includes("yogyakarta") ? "DIY" : "NASIONAL");

  const polygonGeoJson =
    meta.vaacMeta?.polygons?.observed ??
    makeIncidentCirclePolygon(coords, regionScope === "DIY" ? 2.5 : 5.0);

  return {
    id: row.id,
    mode: "live",
    regionScope,
    title: row.title,
    hazard,
    severity,
    officialStatus: row.officialStatus ?? null,
    sourceType: meta.sourceType ?? "BMKG",
    authorityCode: meta.authorityCode,
    sourceName: meta.sourceName ?? "Arsip Live MDIS",
    sourceUrl: meta.sourceUrl,
    verificationStatus: meta.verificationStatus ?? "TERVERIFIKASI",
    confirmationState: (row.confirmationState as IncidentConfirmationState | null) ?? undefined,
    capMeta: meta.capMeta,
    vaacMeta: meta.vaacMeta,
    volcanoMeta: meta.volcanoMeta,
    localMention: row.localMention ?? undefined,
    occurredAt: row.eventTime,
    coordinates: coords,
    polygonGeoJson,
    kabupatenCodes: meta.kabupatenCodes ?? [regionScope === "DIY" ? "3404" : "ID"],
    kabupatenNames:
      meta.kabupatenNames && meta.kabupatenNames.length > 0
        ? meta.kabupatenNames
        : [row.regency],
    kalurahanNames:
      meta.kalurahanNames && meta.kalurahanNames.length > 0
        ? meta.kalurahanNames
        : [row.localMention ?? row.regency],
    kalurahanCount: meta.kalurahanCount ?? 1,
    areaKm2: meta.areaKm2 ?? 2.0,
    corridorKm: meta.corridorKm ?? 0,
    affected,
    affectedLow: meta.affectedLow ?? Math.round(affected * 0.85),
    affectedHigh: meta.affectedHigh ?? Math.round(affected * 1.15),
    displaced,
    vulnerable: meta.vulnerable ?? {
      lansia: 0,
      balita: 0,
      ibuHamil: 0,
      disabilitas: 0,
    },
    summary: meta.summary ?? row.title,
    estimationLabel: meta.estimationLabel,
    impactVerified: meta.impactVerified,
    mmi: meta.mmi,
    damagedHouses: row.damagedHouses ?? undefined,
    submergedHouses: row.submergedHouses,
    waterLevelCm: row.waterLevelCm,
    shakemapUrl: row.shakemapUrl,
    feltReport: row.feltReport,
    trustTier: (row.trustTier as TrustTier) ?? "TIER_3_PERLU_VERIFIKASI",
    trustBadgeLabel: meta.trustBadgeLabel,
    corroboratingSources: sources,
    geoPrecision: (row.geoPrecision as GeoPrecision) ?? "kabupaten",
    provinceName: row.province,
    lifecycleStatus: (row.lifecycleStatus as LifecycleStatus) ?? "AKTIF_TERKONFIRMASI",
    crossCheckMeta: meta.crossCheckMeta,
  };
}

/**
 * Upsert deterministik untuk insiden Mode Live ke `live_incidents` dan catat perubahan penting
 * ke `live_incident_timeline`. 100% terisolasi dari tabel simulasi `world_events`.
 */
export async function upsertLiveIncidentsAndTimeline(
  db: MdisDb,
  incidents: readonly IncidentRecord[],
  options: { nowIso?: string } = {}
): Promise<void> {
  if (incidents.length === 0) return;
  const nowIso = options.nowIso ?? new Date().toISOString();

  const ids = incidents.map((i) => i.id);
  const existingRows = await db
    .select()
    .from(liveIncidents)
    .where(inArray(liveIncidents.id, ids));
  const existingById = new Map<string, LiveIncidentRow>();
  for (const row of existingRows) {
    existingById.set(row.id, row);
  }

  for (const inc of incidents) {
    if (inc.mode !== "live") continue;
    const prev = existingById.get(inc.id);

    const province = inc.provinceName?.trim() || "Indonesia (Nasional)";
    const regency = inc.kabupatenNames[0]?.trim() || province;
    const sources = inc.corroboratingSources ?? [];
    const sourcesJson = JSON.stringify(sources);
    const metadataJson = serializeMetadata(inc);
    const eventTime = inc.occurredAt || nowIso;
    const firstSeenAt = prev?.firstSeenAt ?? nowIso;

    const rowValues: LiveIncidentRow = {
      id: inc.id,
      title: inc.title,
      hazardType: inc.hazard,
      province,
      regency,
      localMention: inc.localMention ?? null,
      lat: inc.coordinates[1],
      lng: inc.coordinates[0],
      geoPrecision: inc.geoPrecision ?? "kabupaten",
      trustTier: inc.trustTier ?? "TIER_3_PERLU_VERIFIKASI",
      lifecycleStatus: inc.lifecycleStatus ?? "AKTIF_TERKONFIRMASI",
      confirmationState: inc.confirmationState ?? null,
      officialStatus: inc.officialStatus ?? null,
      internalAlertLevel: inc.severity,
      damagedHouses:
        typeof inc.damagedHouses === "number" ? Math.round(inc.damagedHouses) : null,
      submergedHouses:
        typeof inc.submergedHouses === "number"
          ? Math.round(inc.submergedHouses)
          : null,
      waterLevelCm:
        typeof inc.waterLevelCm === "number" ? Math.round(inc.waterLevelCm) : null,
      affectedEstimate:
        typeof inc.affected === "number" ? Math.round(inc.affected) : null,
      displacedEstimate:
        typeof inc.displaced === "number" ? Math.round(inc.displaced) : null,
      shakemapUrl: inc.shakemapUrl ?? null,
      feltReport: inc.feltReport ?? null,
      sourcesJson,
      metadataJson,
      firstSeenAt,
      lastSeenAt: nowIso,
      eventTime,
    };

    await db
      .insert(liveIncidents)
      .values(rowValues)
      .onConflictDoUpdate({
        target: liveIncidents.id,
        set: {
          title: rowValues.title,
          hazardType: rowValues.hazardType,
          province: rowValues.province,
          regency: rowValues.regency,
          localMention: rowValues.localMention,
          lat: rowValues.lat,
          lng: rowValues.lng,
          geoPrecision: rowValues.geoPrecision,
          trustTier: rowValues.trustTier,
          lifecycleStatus: rowValues.lifecycleStatus,
          confirmationState: rowValues.confirmationState,
          officialStatus: rowValues.officialStatus,
          internalAlertLevel: rowValues.internalAlertLevel,
          damagedHouses: rowValues.damagedHouses,
          submergedHouses: rowValues.submergedHouses,
          waterLevelCm: rowValues.waterLevelCm,
          affectedEstimate: rowValues.affectedEstimate,
          displacedEstimate: rowValues.displacedEstimate,
          shakemapUrl: rowValues.shakemapUrl,
          feltReport: rowValues.feltReport,
          sourcesJson: rowValues.sourcesJson,
          metadataJson: rowValues.metadataJson,
          lastSeenAt: rowValues.lastSeenAt,
          eventTime: rowValues.eventTime,
        },
      });

    // 1. Catat entri awal ke live_incident_timeline saat pertama kali terdeteksi
    if (!prev) {
      const initialType: LiveTimelineEventType =
        inc.sourceType === "BMKG" ? "BMKG_ALERT" : "INGESTED";
      await appendIncidentTimelineEvent(db, {
        incidentId: inc.id,
        eventType: initialType,
        sourceName: inc.sourceName,
        summary: inc.officialStatus || inc.title,
        sourceUrl: inc.sourceUrl ?? null,
        occurredAt: eventTime,
        dedupeKey: `initial:${initialType}`,
      });
    }

    // 2. Fusi berita baru (BMKG x Media atau multi-media)
    const prevSourceCount = (() => {
      if (!prev) return 0;
      try {
        const arr = JSON.parse(prev.sourcesJson || "[]");
        return Array.isArray(arr) ? arr.length : 0;
      } catch {
        return 0;
      }
    })();

    if (
      inc.confirmationState === "CONFIRMED_BY_NEWS" &&
      (!prev ||
        prev.confirmationState !== "CONFIRMED_BY_NEWS" ||
        sources.length > prevSourceCount)
    ) {
      await appendIncidentTimelineEvent(db, {
        incidentId: inc.id,
        eventType: "NEWS_FUSION",
        sourceName: inc.sourceName,
        summary: `Terkonfirmasi / fusi berita (${sources.length} sumber): ${inc.title}`,
        sourceUrl: inc.sourceUrl ?? null,
        occurredAt: nowIso,
        dedupeKey: `fusion:${sources.length}`,
      });
    }

    // 3. Penugasan Ground Check relawan
    if (
      (inc.confirmationState === "ASSIGNED" ||
        inc.confirmationState === "IN_PROGRESS") &&
      prev?.confirmationState !== inc.confirmationState
    ) {
      await appendIncidentTimelineEvent(db, {
        incidentId: inc.id,
        eventType: "GROUND_CHECK_ASSIGNED",
        sourceName: "Pusdalops MDMC",
        summary: `Relawan TRC MDMC ditugaskan untuk konfirmasi lapangan (${inc.confirmationState}).`,
        occurredAt: nowIso,
        dedupeKey: `gc_assigned:${inc.confirmationState}`,
      });
    }

    // 4. Konfirmasi hasil Ground Check relawan
    if (
      (inc.confirmationState === "CONFIRMED_BY_VOLUNTEER" ||
        inc.confirmationState === "CONFIRMED_SAFE") &&
      prev?.confirmationState !== inc.confirmationState
    ) {
      await appendIncidentTimelineEvent(db, {
        incidentId: inc.id,
        eventType: "GROUND_CHECK_CONFIRMED",
        sourceName: "Relawan TRC MDMC",
        summary:
          inc.confirmationState === "CONFIRMED_BY_VOLUNTEER"
            ? `Bencana terkonfirmasi lapangan: ${inc.summary}`
            : `Kondisi dilaporkan aman / terkendali oleh relawan: ${inc.summary}`,
        occurredAt: nowIso,
        dedupeKey: `gc_confirmed:${inc.confirmationState}`,
      });
    }

    // 5. Status selesai / arsip
    if (
      inc.lifecycleStatus === "SELESAI_ARSIP" &&
      prev?.lifecycleStatus !== "SELESAI_ARSIP"
    ) {
      await appendIncidentTimelineEvent(db, {
        incidentId: inc.id,
        eventType: "RESOLVED",
        sourceName: inc.sourceName,
        summary:
          inc.crossCheckMeta?.summary ||
          `Kejadian diarsipkan / dinyatakan selesai (${inc.title}).`,
        sourceUrl: inc.sourceUrl ?? null,
        occurredAt: nowIso,
        dedupeKey: "resolved",
      });
    }
  }
}

export function normalizeLivePeriodFilter(raw?: string | null): LivePeriodFilter {
  const upper = (raw ?? "").trim().toUpperCase();
  if (upper === "6H" || upper === "6J") return "6H";
  if (upper === "24H" || upper === "24J") return "24H";
  if (upper === "7D" || upper === "7H") return "7D";
  if (upper === "30D" || upper === "30H") return "30D";
  return "LIVE";
}

export function isWithinLivePeriodWindow(
  eventIso: string,
  period: LivePeriodFilter,
  nowMs: number
): boolean {
  if (period === "LIVE") return true;
  const hours = PERIOD_HOURS[period];
  const ts = Date.parse(eventIso);
  if (!Number.isFinite(ts)) return true;
  const ageMs = nowMs - ts;
  return ageMs <= hours * 3_600_000;
}

export async function loadArchivedLiveIncidentsByPeriod(
  db: MdisDb,
  period: Exclude<LivePeriodFilter, "LIVE">,
  nowMs: number
): Promise<IncidentRecord[]> {
  const cutoffIso = new Date(nowMs - PERIOD_HOURS[period] * 3_600_000).toISOString();
  const rows = await db
    .select()
    .from(liveIncidents)
    .orderBy(desc(liveIncidents.eventTime))
    .limit(400);

  return rows
    .filter((row) => {
      const refIso = row.eventTime || row.lastSeenAt;
      return refIso >= cutoffIso;
    })
    .map(liveIncidentRowToRecord);
}

export async function getLiveIncidentWithTimeline(
  db: MdisDb,
  incidentId: string
): Promise<LiveIncidentDetailResult | null> {
  const rows = await db
    .select()
    .from(liveIncidents)
    .where(eq(liveIncidents.id, incidentId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  const timeline = await db
    .select()
    .from(liveIncidentTimeline)
    .where(eq(liveIncidentTimeline.incidentId, incidentId))
    .orderBy(asc(liveIncidentTimeline.occurredAt));

  return {
    incident: liveIncidentRowToRecord(row),
    row,
    timeline,
  };
}

export async function deleteLiveIncidentsByIds(
  db: MdisDb,
  ids: readonly string[]
): Promise<void> {
  if (ids.length === 0) return;
  await db
    .delete(liveIncidentTimeline)
    .where(inArray(liveIncidentTimeline.incidentId, [...ids]));
  // N25-7: riwayat dampak dan koreksi ikut retensi insiden.
  await db.delete(liveImpactSnapshot).where(inArray(liveImpactSnapshot.incidentId, [...ids]));
  await db.delete(liveImpactCorrection).where(inArray(liveImpactCorrection.incidentId, [...ids]));
  // N25-8: status kartu tindakan ikut retensi insiden.
  await db.delete(actionCardState).where(inArray(actionCardState.incidentId, [...ids]));
  await db
    .delete(liveIncidents)
    .where(inArray(liveIncidents.id, [...ids]));
}
