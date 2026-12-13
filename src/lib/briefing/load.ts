/**
 * N23-1 - pemuat masukan Briefing. Simulasi: seluruh angka dari `getWorldOperationalFacts` / mesin Siaga (satu sumber,
 * jam dunia). Live: dibaca dari opsDb tanpa jaringan (insiden tersimpan, hidrologi tersimpan, kesehatan sumber, registri
 * sumber daya), memakai jam nyata yang dioper pemanggil. Pemuat ini hanya MEMBACA: tidak menulis dunia/`world_events`.
 */
import type { MdisDb } from "@/db";
import { clientOfDb } from "@/lib/audit/opsAudit";
import { BMKG_SIAGA_COLORS, evaluateDiySiagaAt, evaluateSiaga } from "@/lib/engines/siaga";
import { HYDRO_BASINS } from "@/lib/hydro/basins";
import { recentObservations } from "@/lib/hydro/store";
import { readCoordinatorLifecycleOverride } from "@/lib/live/lifecycleOverride";
import { getAvailableSources } from "@/lib/live/sourceRegistry";
import { meetingActionsFor } from "@/lib/meeting/service";
import { listOverdueFollowUps } from "@/lib/postdisaster/service";
import { resolveStaleHours } from "@/lib/resources/config";
import { effectiveStatus, listResources } from "@/lib/resources/registry";
import { isoToHhmm } from "@/lib/time";
import { getWorldState } from "@/lib/world/clock";
import { getWorldOperationalFacts } from "@/lib/world/facts";
import { loadManualOfficialStatuses } from "@/lib/world/simSnapshots";
import { loadLiveActionDigest, type DigestFollowUp } from "@/lib/live/actions/liveDigest";
import { fmtNum } from "./compose";
import type { BriefingIncident, BriefingInput, BriefingMode, DeadSourceEntry, FollowUpEntry, HydroBasinEntry, OfficialEntry, SiagaEntry, UnitEntry } from "./types";

export interface BriefingDbs {
  sim: MdisDb;
  ops: MdisDb;
}

const HOUR_MS = 3_600_000;
export const LIVE_CHANGE_WINDOW_HOURS = 12;
/** Pembacaan hidrologi lebih tua dari ini tidak disajikan sebagai kondisi terkini. */
export const HYDRO_FRESH_HOURS = 6;

export function normalizeBriefingMode(raw: string | null | undefined): BriefingMode {
  return raw === "live" ? "live" : "simulation";
}

async function loadUnits(sim: MdisDb): Promise<UnitEntry[]> {
  const res = await clientOfDb(sim).execute(
    "SELECT kabupaten, COUNT(*) AS c, SUM(CASE WHEN capacity_status = 'unknown' THEN 1 ELSE 0 END) AS u FROM org_units WHERE has_mdmc_unit = 1 AND kabupaten IS NOT NULL GROUP BY kabupaten ORDER BY kabupaten"
  );
  return res.rows.map((row) => ({ kabupaten: String(row.kabupaten), count: Number(row.c), unknown: Number(row.u ?? 0) }));
}

function toFollowUps(list: Awaited<ReturnType<typeof listOverdueFollowUps>>): FollowUpEntry[] {
  return list.map((entry) => ({
    id: entry.actionId,
    incidentTitle: entry.incidentTitle,
    text: entry.text,
    ownerTitle: entry.ownerTitle,
    dueDate: entry.dueDate,
    href: `/arsip/${encodeURIComponent(entry.incidentId)}`,
  }));
}

export async function loadSimulationInput(dbs: BriefingDbs): Promise<BriefingInput> {
  const { sim } = dbs;
  const state = await getWorldState(sim);
  const hhmm = isoToHhmm(state.currentTime);
  const [facts, manual, units, overdue] = await Promise.all([
    getWorldOperationalFacts(sim),
    loadManualOfficialStatuses(sim),
    loadUnits(sim),
    listOverdueFollowUps("simulation", dbs, state.currentTime),
  ]);
  const snapshot = evaluateDiySiagaAt(hhmm, state.seed);

  const incidents: BriefingIncident[] = [];
  const impactBlocks = [
    { id: "dampak-sleman", block: facts.slemanImpact },
    { id: "dampak-bantul", block: facts.bantulImpact },
  ];
  for (const { id, block } of impactBlocks) {
    if (!block) continue;
    incidents.push({
      id,
      title: `Dampak di ${block.kabupatenList.join(", ")}`,
      hazardLabel: null,
      lifecycle: null,
      affected: block.affectedPeople,
      displaced: block.displacedPeople,
      href: "/dampak",
    });
  }
  if (facts.quake) {
    incidents.push({
      id: "gempa",
      title: `Gempa M${fmtNum(facts.quake.magnitude, 1)} di ${facts.quake.epicenterLabel}`,
      hazardLabel: "Gempa bumi",
      lifecycle: null,
      affected: null,
      displaced: null,
      href: "/dampak",
    });
  }

  const siaga: SiagaEntry[] = snapshot.items.map((item) => ({
    kabupaten: item.kabupaten,
    level: item.level,
    levelLabel: BMKG_SIAGA_COLORS[item.level].label,
    riskIndex: item.riskIndex,
    riskCategory: item.riskCategory,
    basis: item.riskFormula,
  }));

  const officialEntries: OfficialEntry[] = Object.values(manual)
    .map((record) => ({ scope: record.kabupaten, agency: record.agency, text: record.statusText }))
    .sort((a, b) => a.scope.localeCompare(b.scope, "id"));

  const pct = (ratio: number | null): number | null => (ratio === null ? null : Math.round(ratio * 100));
  return {
    mode: "simulation",
    nowIso: state.currentTime,
    worldHhmm: hhmm,
    incidents,
    unverifiedCount: null,
    overnight: { kind: "sim", lastBeat: state.lastBeat ?? null, totalEvents: facts.totalEvents },
    siaga,
    official: { entries: officialEntries, note: "Belum ada Status Resmi yang dicatat manusia pada Mode Simulasi." },
    responseClass: { value: facts.activeResponseClass, rasioDaerahPct: pct(facts.rasioCukupDaerah), rasioWilayahPct: pct(facts.rasioCukupWilayah) },
    capacity: { unknownCount: facts.unknownCapacityCount, totalCount: facts.orgUnitsCount + facts.aumAssetsCount },
    followUps: toFollowUps(overdue),
    meetingActions: await meetingActionsFor("simulation", dbs),
    hoaxes: facts.hoax ? [{ title: facts.hoax.rumorTitle, channel: facts.hoax.channel }] : [],
    hydro: null,
    deadSources: null,
    impact: facts.combinedImpact
      ? { affected: facts.combinedImpact.affectedPeople, displaced: facts.combinedImpact.displacedPeople, kabupatenList: facts.combinedImpact.kabupatenList }
      : null,
    needs: facts.needs
      ? {
          posyanNeeded: facts.needs.posyanNeeded,
          waterLitersPerDay: facts.needs.waterLitersPerDay,
          shelterSqm: facts.needs.shelterSqm,
          latrinesNeeded: facts.needs.latrinesNeeded,
          tenagaMedisTotal: facts.needs.tenagaMedisTotal,
        }
      : null,
    donation: facts.lazismu ? { cashIdr: facts.lazismu.donasiCashIdr } : null,
    units,
  };
}

function parseOfficial(raw: string, scope: string): OfficialEntry {
  const idx = raw.indexOf(":");
  if (idx > 0 && idx < 24) return { scope, agency: raw.slice(0, idx).trim(), text: raw.slice(idx + 1).trim() };
  return { scope, agency: "Sumber resmi", text: raw.trim() };
}

async function loadHydro(ops: MdisDb, now: Date): Promise<{ basins: HydroBasinEntry[]; siaga: SiagaEntry[] } | null> {
  const basins: HydroBasinEntry[] = [];
  const siaga: SiagaEntry[] = [];
  for (const basin of HYDRO_BASINS) {
    const latest = (await recentObservations(ops, `${basin.id}-hujan`, "hujan_1j", 1))[0];
    if (!latest) continue;
    const observedMs = Date.parse(latest.observedAt);
    const fresh = Number.isFinite(observedMs) && now.getTime() - observedMs <= HYDRO_FRESH_HOURS * HOUR_MS && now.getTime() - observedMs >= -HOUR_MS;
    let levelLabel: string | null = null;
    if (fresh && latest.level !== null) {
      const assessment = evaluateSiaga({ kabupaten: basin.kabupaten, rainfallMmPerHour: latest.level, probability6h: 0 });
      levelLabel = BMKG_SIAGA_COLORS[assessment.level].label;
      siaga.push({
        kabupaten: `${basin.river} (${basin.kabupaten})`,
        level: assessment.level,
        levelLabel,
        riskIndex: null,
        riskCategory: null,
        basis: `Usulan dari hujan 1 jam ${fmtNum(latest.level, 1)} mm (analisis model, bukan pos hujan) dengan ambang internal MDMC.`,
      });
    }
    basins.push({ river: basin.river, kabupaten: basin.kabupaten, rainMm1h: latest.level, internalLevelLabel: levelLabel, observedAt: latest.observedAt, fresh });
  }
  return basins.length > 0 ? { basins, siaga } : null;
}

async function loadDeadSources(ops: MdisDb): Promise<DeadSourceEntry[] | null> {
  const res = await clientOfDb(ops).execute("SELECT source_id, last_status FROM source_health_state ORDER BY source_id");
  if (res.rows.length === 0) return null;
  const names = new Map(getAvailableSources().map((def) => [def.id, def.name] as const));
  const out: DeadSourceEntry[] = [];
  for (const row of res.rows) {
    const status = String(row.last_status);
    const name = names.get(String(row.source_id));
    if (name && (status === "offline" || status === "backoff")) out.push({ id: String(row.source_id), name, status });
  }
  return out;
}

export async function loadLiveInput(dbs: BriefingDbs, now: Date): Promise<BriefingInput> {
  const { sim, ops } = dbs;
  const rows = (
    await clientOfDb(ops).execute(
      "SELECT id, title, hazard_type, lifecycle_status, official_status, affected_estimate, displaced_estimate, first_seen_at, last_seen_at FROM live_incidents ORDER BY event_time DESC, id ASC LIMIT 200"
    )
  ).rows;

  const incidents: BriefingIncident[] = [];
  const official: OfficialEntry[] = [];
  let unverified = 0;
  let newCount = 0;
  let updatedCount = 0;
  const windowStart = now.getTime() - LIVE_CHANGE_WINDOW_HOURS * HOUR_MS;
  for (const row of rows) {
    const id = String(row.id);
    const override = await readCoordinatorLifecycleOverride(ops, id);
    const lifecycle = override ? override.lifecycleStatus : String(row.lifecycle_status);
    const counted = lifecycle === "AKTIF_TERKONFIRMASI" || lifecycle === "PEMANTAUAN_LANJUTAN" || lifecycle === "PERLU_VERIFIKASI";
    if (lifecycle === "PERLU_VERIFIKASI") unverified += 1;
    if (lifecycle === "AKTIF_TERKONFIRMASI" || lifecycle === "PEMANTAUAN_LANJUTAN") {
      incidents.push({
        id,
        title: String(row.title),
        hazardLabel: String(row.hazard_type),
        lifecycle,
        affected: row.affected_estimate === null ? null : Number(row.affected_estimate),
        displaced: row.displaced_estimate === null ? null : Number(row.displaced_estimate),
        href: "/kejadian",
      });
      if (typeof row.official_status === "string" && row.official_status.trim().length > 0) official.push(parseOfficial(row.official_status, String(row.title)));
    }
    if (counted) {
      const first = Date.parse(String(row.first_seen_at));
      const last = Date.parse(String(row.last_seen_at));
      if (Number.isFinite(first) && first >= windowStart) newCount += 1;
      else if (Number.isFinite(last) && last >= windowStart) updatedCount += 1;
    }
  }

  // N25-9: angka dampak Live + "Tiga hal yang perlu diputuskan hari ini" dari penilaian dampak tunggal dan Kartu Tindakan.
  const followUpsList = toFollowUps(await listOverdueFollowUps("live", dbs, now.toISOString()));
  const meetingList = await meetingActionsFor("live", dbs);
  const toDigest = (list: FollowUpEntry[]): DigestFollowUp[] => list.map((e) => ({ id: e.id, incidentTitle: e.incidentTitle, ownerTitle: e.ownerTitle, dueDate: e.dueDate, href: e.href }));
  const digest = await loadLiveActionDigest(dbs, now, incidents.map((i) => i.id), toDigest(followUpsList), toDigest(meetingList));
  const impactById = new Map(digest.impacts.map((i) => [i.incidentId, i] as const));
  for (const incident of incidents) {
    const summary = impactById.get(incident.id);
    incident.affected = null;
    incident.displaced = null;
    if (summary) incident.impact = { headlineText: summary.headlineText, hasNumber: summary.hasNumber, citations: summary.citations };
  }

  const hydro = await loadHydro(ops, now);
  const deadSources = await loadDeadSources(ops);
  const staleHours = resolveStaleHours().staleHours;
  const resources = await listResources(ops, {});
  const unknownResources = resources.filter((entry) => effectiveStatus(entry, now, staleHours) === "unknown").length;
  const overdue = await listOverdueFollowUps("live", dbs, now.toISOString());

  return {
    mode: "live",
    nowIso: now.toISOString(),
    worldHhmm: null,
    incidents,
    unverifiedCount: unverified,
    overnight: { kind: "live", newCount, updatedCount, windowHours: LIVE_CHANGE_WINDOW_HOURS },
    siaga: hydro?.siaga ?? [],
    official: {
      entries: official,
      note: "Tidak ada Status Resmi yang tercatat pada insiden Live saat ini; peringatan dini BMKG terbaru ada di Pemantauan Dini (Peta Radar).",
    },
    responseClass: { value: null, rasioDaerahPct: null, rasioWilayahPct: null },
    capacity: resources.length > 0 ? { unknownCount: unknownResources, totalCount: resources.length } : { unknownCount: null, totalCount: null },
    followUps: toFollowUps(overdue),
    meetingActions: await meetingActionsFor("live", dbs),
    hoaxes: null,
    hydro: hydro ? { basins: hydro.basins } : null,
    deadSources,
    impact: null,
    needs: null,
    donation: null,
    units: await loadUnits(sim),
    decisions: {
      items: digest.topDecisions.items.map((item) => ({ rank: item.rank, priority: item.priority, headline: item.headline, why: item.why, dueBy: item.dueBy, numbersUnconfirmed: item.numbersUnconfirmed, incidentId: item.incidentId })),
      emptyNote: digest.topDecisions.emptyNote,
      followUpLines: digest.followUp.lines,
    },
  };
}

export async function loadBriefingInput(mode: BriefingMode, dbs: BriefingDbs, now: Date = new Date()): Promise<BriefingInput> {
  return mode === "live" ? loadLiveInput(dbs, now) : loadSimulationInput(dbs);
}
