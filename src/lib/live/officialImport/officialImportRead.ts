/**
 * N25-10 - lapisan baca/agregasi untuk baris laporan resmi yang DISAHKAN (MODUL SISI-SERVER, fail-open).
 *
 * - `overlayOfficialImports`: dipakai agregator pada setiap siklus Live: menempelkan bidang RESMI pada insiden yang ditautkan
 *   dan menyertakan insiden yang DIBUAT oleh impor (tidak ada pada umpan sumber) agar tetap tampil.
 * - `officialCandidatesFor`: kandidat RESMI untuk pemulihan penilaian dari snapshot (`impactRead`).
 * Tidak menyentuh `world_events`/simDb; tidak pernah mengisi `officialStatus`.
 */
import { inArray } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { liveIncidents } from "@/db/schema";
import { buildImpactAssessment } from "@/lib/live/impact/impactAssessment";
import { impactOptions } from "@/lib/live/impact/impactIncident";
import type { ImpactCandidate } from "@/lib/live/impact/impactTypes";
import { liveIncidentRowToRecord } from "@/lib/live/livePersistence";
import { applyOfficialRowsToIncident, officialRowAsOf, structuredItemsOf } from "@/lib/live/officialImport/officialImportCore";
import { loadOfficialCreatedIncidentIds, loadRatifiedRowsByIncident } from "@/lib/live/officialImport/officialImportStore";
import type { IncidentRecord } from "@/lib/types/incident";

/** Batas usia insiden buatan impor yang ikut daftar siklus Live (selaras jendela arsip 7 hari). */
const CREATED_INCIDENT_MAX_AGE_MS = 7 * 24 * 3_600_000;

export async function overlayOfficialImports(
  db: MdisDb,
  incidents: readonly IncidentRecord[],
  nowMs: number
): Promise<IncidentRecord[]> {
  try {
    const createdIds = await loadOfficialCreatedIncidentIds(db);
    const present = new Set(incidents.map((incident) => incident.id));
    const missingIds = createdIds.filter((id) => !present.has(id));
    let extra: IncidentRecord[] = [];
    if (missingIds.length > 0) {
      const rows = await db.select().from(liveIncidents).where(inArray(liveIncidents.id, missingIds));
      extra = rows
        .map(liveIncidentRowToRecord)
        .filter((incident) => nowMs - (Date.parse(incident.occurredAt) || 0) <= CREATED_INCIDENT_MAX_AGE_MS);
    }
    const all = [...incidents, ...extra];
    const ratified = await loadRatifiedRowsByIncident(db, all.map((incident) => incident.id));
    if (ratified.size === 0 && extra.length === 0) return [...incidents];
    return all.map((incident) => {
      const rows = ratified.get(incident.id);
      return rows ? applyOfficialRowsToIncident(incident, rows, nowMs) : incident;
    });
  } catch {
    return [...incidents];
  }
}

/** Kandidat angka RESMI dari baris DISAHKAN untuk satu insiden (sumber: laporan resmi diinput manual). */
export async function officialCandidatesFor(
  db: MdisDb,
  incident: Pick<IncidentRecord, "id" | "hazard"> & Partial<Pick<IncidentRecord, "kabupatenNames" | "kalurahanNames">>,
  nowMs: number
): Promise<ImpactCandidate[]> {
  const rows = (await loadRatifiedRowsByIncident(db, [incident.id])).get(incident.id) ?? [];
  const sources = rows
    .map((row) => ({ row, structured: structuredItemsOf(row) }))
    .filter((item) => item.structured.length > 0)
    .map(({ row, structured }) => ({
      sourceId: `impor:${row.id}`,
      sourceName: row.sourceLabel,
      tier: "RESMI" as const,
      publishedAt: officialRowAsOf(row),
      structured,
    }));
  if (sources.length === 0) return [];
  return buildImpactAssessment(sources, impactOptions(incident, nowMs)).candidates ?? [];
}
