/**
 * N25-9 - pembantu E2E: menyemai kejadian Live FIKTIF beserta snapshot penilaian dampak langsung ke opsDb uji (berkas
 * yang sama dengan server uji; pustaka yang sama dengan server). Tanpa jaringan, tanpa nama orang nyata.
 */
import { createOpsDb, ensureOpsSchema, type DbConnection } from "../../../src/db";
import { buildImpactAssessment } from "../../../src/lib/live/impact/impactAssessment";
import { applyImpactAssessment } from "../../../src/lib/live/impact/impactIncident";
import { persistImpactSnapshots } from "../../../src/lib/live/impact/impactStore";
import { deleteLiveIncidentsByIds, upsertLiveIncidentsAndTimeline } from "../../../src/lib/live/livePersistence";
import type { IncidentRecord } from "../../../src/lib/types/incident";

export async function openOpsConnection(): Promise<DbConnection> {
  const conn = createOpsDb();
  await ensureOpsSchema(conn.client);
  return conn;
}

export function baseLiveIncident(id: string, title: string): IncidentRecord {
  return {
    id,
    mode: "live",
    regionScope: "NASIONAL",
    title,
    hazard: "banjir",
    severity: "waspada",
    officialStatus: null,
    sourceType: "BERITA",
    authorityCode: "MEDIA",
    sourceName: "Media nasional (fixture)",
    sourceUrl: "https://contoh.invalid/berita-uji",
    verificationStatus: "PERLU_VERIFIKASI",
    trustTier: "TIER_3_PERLU_VERIFIKASI",
    trustBadgeLabel: "Sinyal Awal · Perlu Verifikasi Relawan",
    impactVerified: false,
    geoPrecision: "kabupaten",
    provinceName: "DKI Jakarta",
    occurredAt: "2026-12-13T05:00:00.000Z",
    coordinates: [106.81, -6.26],
    polygonGeoJson: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[106.8, -6.27], [106.82, -6.27], [106.82, -6.25], [106.8, -6.27]]] } },
    kabupatenCodes: [],
    kabupatenNames: ["Jakarta Selatan"],
    kalurahanNames: [],
    kalurahanCount: 0,
    areaKm2: 1,
    corridorKm: 0,
    affected: 0,
    affectedLow: 0,
    affectedHigh: 0,
    displaced: 0,
    vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
    summary: "Insiden fiktif uji N25-9 (bukan data nyata).",
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
  } as IncidentRecord;
}

export function withImpactText(inc: IncidentRecord, text: string, at: string): IncidentRecord {
  const assessment = buildImpactAssessment(
    [{ sourceId: inc.id, sourceName: "Media nasional (fixture)", tier: "MEDIA", publishedAt: at, text }],
    { incidentId: inc.id, hazard: "banjir", nowMs: Date.parse(at) + 60_000, freshWindowHours: 72 }
  );
  return applyImpactAssessment(inc, assessment);
}

export async function seedLiveIncidents(conn: DbConnection, incidents: IncidentRecord[]): Promise<void> {
  await upsertLiveIncidentsAndTimeline(conn.db, incidents);
}

export async function seedImpactSnapshot(conn: DbConnection, incident: IncidentRecord, text: string, at: string): Promise<void> {
  await persistImpactSnapshots(conn.db, [withImpactText(incident, text, at)], { nowIso: at });
}

export async function removeLiveIncidents(conn: DbConnection, ids: string[]): Promise<void> {
  try {
    await deleteLiveIncidentsByIds(conn.db, ids);
  } catch {
    // basis data uji hermetik dibersihkan oleh pemanggil
  }
}
