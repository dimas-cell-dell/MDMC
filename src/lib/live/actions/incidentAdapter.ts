/**
 * N25-8 - adaptor `IncidentRecord` (Live) -> masukan mesin kartu. Murni; tidak menyalin status resmi apa pun.
 */
import type { IncidentRecord } from "@/lib/types/incident";
import type { ActionIncidentInput } from "./actionEngine";
import type { ImpactField } from "@/lib/live/impact/impactTypes";

/** Berita/OSINT tanpa satu pun angka berbasis RESMI dan bukan Tier 1 = "hanya media". */
export function isMediaOnly(incident: IncidentRecord): boolean {
  if (incident.sourceType !== "BERITA" && incident.sourceType !== "OSINT") return false;
  if (incident.trustTier === "TIER_1_OTORITAS") return false;
  const fields = incident.impactAssessment?.fields ?? {};
  return !(Object.keys(fields) as ImpactField[]).some((f) => fields[f]?.basis === "RESMI");
}

export function toActionIncidentInput(incident: IncidentRecord): ActionIncidentInput {
  return {
    id: incident.id,
    hazard: incident.hazard,
    title: incident.title,
    summary: incident.summary,
    provinceName: incident.provinceName,
    kabupatenNames: incident.kabupatenNames ?? [],
    lifecycleStatus: incident.lifecycleStatus,
    trustTier: incident.trustTier,
    mediaOnly: isMediaOnly(incident),
    impact: incident.impactAssessment,
  };
}
