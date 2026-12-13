/**
 * N25-8 - perakitan sisi-server Kartu Tindakan: memuat kejadian Live + registri sumber daya + peringatan BMKG tersimpan +
 * dasar aturan (`rulesFor`) lalu memanggil mesin murni. Hanya membaca; tidak pernah mengubah data kejadian/status resmi.
 */
import type { MdisDb } from "@/db";
import { orgUnits } from "@/db/schema";
import { rulesFor } from "@/lib/engines/rules";
import { loadActionRules } from "./actionRules";
import { generateIncidentActionCards, type EarlyWarningInput, type RegistryEntryInput } from "./actionEngine";
import { NO_BASIS, type BasisResolver } from "./cardFactory";
import { mergeCardStates, getCardStates } from "./actionStore";
import { toActionIncidentInput } from "./incidentAdapter";
import type { ActionCard } from "./actionTypes";
import { loadArchivedLiveIncidentsByPeriod } from "@/lib/live/livePersistence";
import { listResources } from "@/lib/resources/registry";
import { resolveStaleHours } from "@/lib/resources/config";
import { withStoredCorrections } from "@/lib/live/impact/impactRead";
import type { IncidentRecord } from "@/lib/types/incident";

/** Penyelesai dasar aturan sinkron dari hasil `rulesFor` (aturan DISAHKAN) untuk seluruh jenis keputusan kartu. */
export async function buildBasisResolver(sim: MdisDb): Promise<BasisResolver> {
  const decisions = [...new Set(Object.values(loadActionRules().aturan).map((r) => r.keputusan))];
  const map = new Map<string, { status: "DISAHKAN"; ruleCodes: string[] }>();
  for (const decision of decisions) {
    try {
      const result = await rulesFor(sim, { decision });
      if (result.hasApprovedRules && result.rules.length > 0) {
        map.set(decision, { status: "DISAHKAN", ruleCodes: result.rules.map((r) => r.code).sort() });
      }
    } catch {
      // Tanpa dasar aturan = pesan demo; tidak pernah menggagalkan kartu.
    }
  }
  return (decision) => map.get(decision) ?? NO_BASIS;
}

export async function loadRegistryInput(ops: MdisDb, sim: MdisDb): Promise<RegistryEntryInput[]> {
  const entries = await listResources(ops, {});
  const labels = new Map<string, string>();
  try {
    for (const u of await sim.select({ id: orgUnits.id, name: orgUnits.name }).from(orgUnits)) labels.set(u.id, u.name);
  } catch {
    // label unit opsional
  }
  return entries.map((e) => ({
    unitLabel: labels.get(e.unitId) ?? e.unitId,
    kind: e.kind,
    qty: e.qty,
    status: e.status,
    updatedAt: e.updatedAt,
  }));
}

const WARNING_HAZARDS = new Set(["cuaca_ekstrem", "banjir", "gelombang_ekstrem", "banjir_bandang"]);

/** Peringatan BMKG yang sudah tersimpan 24 jam terakhir (luring-aman; tanpa jaringan). Bukan salinan status resmi. */
export async function loadStoredWarnings(ops: MdisDb, nowMs: number): Promise<EarlyWarningInput[]> {
  const archived = await loadArchivedLiveIncidentsByPeriod(ops, "24H", nowMs);
  return archived
    .filter((i) => i.sourceType === "BMKG" && WARNING_HAZARDS.has(i.hazard))
    .map((i) => ({
      id: i.id,
      kind: "BMKG" as const,
      areaNames: i.kabupatenNames,
      level: i.severity,
      leadTimeHours: null,
      isModel: false,
      issuedAt: i.occurredAt,
      sourceName: i.sourceName,
    }));
}

export async function computeCardsForIncident(
  dbs: { sim: MdisDb; ops: MdisDb },
  incident: IncidentRecord,
  nowMs: number
): Promise<ActionCard[]> {
  const input = toActionIncidentInput(await withStoredCorrections(dbs.ops, incident, nowMs));
  if (input.lifecycleStatus === "DITOLAK_NON_KEJADIAN") return [];
  const [resolveBasis, registry, warnings, states] = await Promise.all([
    buildBasisResolver(dbs.sim),
    loadRegistryInput(dbs.ops, dbs.sim),
    loadStoredWarnings(dbs.ops, nowMs).then((w) => w.filter((x) => x.id !== incident.id)),
    getCardStates(dbs.ops, incident.id),
  ]);
  const cards = generateIncidentActionCards({
    incident: input,
    nowMs,
    registry,
    staleHours: resolveStaleHours().staleHours,
    warnings,
    resolveBasis,
  });
  return mergeCardStates(cards, states);
}
