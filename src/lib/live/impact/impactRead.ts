/**
 * N25-9 - pembacaan kejadian Live dengan penilaian dampak dan koreksi manusia terbaru.
 *
 * Baris `live_incidents` TIDAK menyimpan `ImpactAssessment` (hanya snapshot bidang pada `live_impact_snapshot` yang ditulis
 * agregator). Karena itu pembacaan tersimpan (detail, kartu tindakan, briefing) memulihkan penilaian dari snapshot terbaru:
 * bidang berbasis RESMI/DILAPORKAN menjadi kandidat angka, lalu fusi + turunan + koreksi koordinator diterapkan ulang oleh
 * mesin yang sama (satu fungsi penilaian). Fail-open: bila gagal, kejadian dikembalikan apa adanya.
 */
import type { MdisDb } from "@/db";
import type { IncidentRecord } from "@/lib/types/incident";
import { assessFromCandidates } from "./impactAssessment";
import { applyImpactAssessment, applyStoredCorrections, impactOptions } from "./impactIncident";
import { loadImpactCorrections, loadImpactHistory, loadLatestSnapshot } from "./impactStore";
import type { ImpactCandidate, ImpactField, ImpactValue } from "./impactTypes";

function candidatesFromSnapshot(fields: Partial<Record<ImpactField, ImpactValue>>, incident: IncidentRecord): ImpactCandidate[] {
  const out: ImpactCandidate[] = [];
  for (const [field, value] of Object.entries(fields) as Array<[ImpactField, ImpactValue | undefined]>) {
    if (!value || (value.basis !== "RESMI" && value.basis !== "DILAPORKAN")) continue;
    const evidence = value.evidence[0];
    out.push({
      field,
      min: value.min,
      max: value.max,
      unit: value.unit,
      sourceTier: value.basis === "RESMI" ? "RESMI" : "MEDIA",
      sourceId: evidence?.sourceId ?? incident.id,
      sourceName: evidence?.sourceName ?? incident.sourceName,
      ...(evidence?.url ? { url: evidence.url } : {}),
      asOf: value.asOf,
      phase: value.phase,
      scope: value.scope ?? null,
      qualifier: value.qualifier ?? (value.min === value.max ? "pasti" : "rentang"),
      explicitness: 1,
      reliability: 1,
      span: evidence?.span ?? `${incident.sourceName}: ${field}`,
    });
  }
  return out;
}

export async function withStoredCorrections(db: MdisDb, incident: IncidentRecord, nowMs: number): Promise<IncidentRecord> {
  try {
    let current = incident;
    if (!current.impactAssessment && current.mode === "live") {
      const snapshot = await loadLatestSnapshot(db, current.id);
      const candidates = snapshot ? candidatesFromSnapshot(snapshot.fields, current) : [];
      if (candidates.length > 0) {
        const corrections = (await loadImpactCorrections(db, [current.id])).get(current.id) ?? [];
        const built = assessFromCandidates(candidates, { ...impactOptions(current, nowMs), corrections });
        const history = await loadImpactHistory(db, current.id);
        current = applyImpactAssessment(current, { ...built, peaks: { ...(built.peaks ?? {}), ...history.peaks } });
        return current;
      }
      return current;
    }
    if (!current.impactAssessment) return current;
    const byIncident = await loadImpactCorrections(db, [current.id]);
    return applyStoredCorrections(current, byIncident.get(current.id), nowMs);
  } catch {
    return incident;
  }
}
