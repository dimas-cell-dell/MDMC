/**
 * N25-9 - ringkasan Kartu Tindakan Live untuk Briefing Pagi ("Tiga hal yang perlu diputuskan hari ini") dan SITREP Live
 * ("Rekomendasi tindak lanjut"). Hanya MEMBACA (opsDb/simDb, tanpa jaringan). Satu sumber angka: `ImpactAssessment` +
 * mesin kartu N25-8; tidak ada angka diketik di sini.
 */
import type { MdisDb } from "@/db";
import { citizenClusterCards, overdueAarCards, overdueMeetingCards, staleResourceCards, buildFollowUpSection, buildTopDecisionsSection, type FollowUpSection, type TopDecisionsSection } from "./aspectGenerators";
import { buildBasisResolver, computeCardsForIncident, loadRegistryInput } from "./actionServer";
import { getCardStates, mergeCardStates } from "./actionStore";
import type { ActionCard } from "./actionTypes";
import { loadCitizenView } from "@/lib/citizen/service";
import { resolveStaleHours } from "@/lib/resources/config";
import { getLiveIncidentWithTimeline } from "@/lib/live/livePersistence";
import { withStoredCorrections } from "@/lib/live/impact/impactRead";
import { impactCitations, type ImpactCitation } from "@/lib/live/impact/impactView";
import { liveImpactHeadline, NO_IMPACT_TEXT } from "@/lib/live/impact/impactHeadline";

const MAX_INCIDENTS = 20;

export interface DigestFollowUp {
  id: string;
  incidentTitle: string;
  ownerTitle: string;
  dueDate: string;
  href: string;
}

export interface LiveIncidentImpactSummary {
  incidentId: string;
  headlineText: string;
  hasNumber: boolean;
  citations: ImpactCitation[];
}

export interface LiveActionDigest {
  cards: ActionCard[];
  topDecisions: TopDecisionsSection;
  followUp: FollowUpSection;
  impacts: LiveIncidentImpactSummary[];
}

function incidentIdFromHref(href: string): string {
  const last = href.split("/").filter(Boolean).pop() ?? href;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/**
 * @param incidentIds kejadian Live aktif (urut tetap dari pemanggil)
 * @param aar tindak lanjut AAR yang lewat tenggat; @param meetings butir rapat yang disahkan dan belum selesai
 */
export async function loadLiveActionDigest(
  dbs: { sim: MdisDb; ops: MdisDb },
  now: Date,
  incidentIds: readonly string[],
  aar: readonly DigestFollowUp[] = [],
  meetings: readonly DigestFollowUp[] = []
): Promise<LiveActionDigest> {
  const nowMs = now.getTime();
  const cards: ActionCard[] = [];
  const impacts: LiveIncidentImpactSummary[] = [];

  for (const id of incidentIds.slice(0, MAX_INCIDENTS)) {
    try {
      const detail = await getLiveIncidentWithTimeline(dbs.ops, id);
      if (!detail) continue;
      const incident = await withStoredCorrections(dbs.ops, detail.incident, nowMs);
      // Briefing/Tanya Data mengutip bidang + sumber atau menolak: estimasi model lama (tanpa penilaian) tidak dikutip.
      const headline = incident.impactAssessment ? liveImpactHeadline(incident) : { text: NO_IMPACT_TEXT, hasNumber: false };
      impacts.push({ incidentId: id, headlineText: headline.text, hasNumber: headline.hasNumber, citations: impactCitations(incident.impactAssessment) });
      cards.push(...(await computeCardsForIncident(dbs, incident, nowMs)));
    } catch {
      // satu kejadian gagal dimuat tidak boleh menggagalkan seluruh ringkasan
    }
  }

  // Aspek di luar satu kejadian (R1, W1, M1, P1).
  try {
    const resolveBasis = await buildBasisResolver(dbs.sim);
    const aspect: ActionCard[] = [];
    aspect.push(...staleResourceCards({ nowMs, resolveBasis, registry: await loadRegistryInput(dbs.ops, dbs.sim), staleHours: resolveStaleHours().staleHours }));
    try {
      const view = await loadCitizenView("live", dbs, false);
      aspect.push(
        ...citizenClusterCards({
          nowMs,
          resolveBasis,
          clusters: view.clusters.map((c) => ({
            id: c.id,
            hazard: c.hazard,
            reportCount: c.reportCount,
            deviceCount: c.deviceCount,
            lastAt: c.lastAt,
            placeLabel: c.placeLabel,
            kabupaten: c.kabupaten,
            triggersGroundCheck: c.triggersGroundCheck,
          })),
        })
      );
    } catch {
      // tanpa laporan warga: lewati
    }
    aspect.push(
      ...overdueMeetingCards({
        nowMs,
        resolveBasis,
        items: meetings.map((m) => ({ id: m.id, meetingId: m.id, type: "tindak_lanjut" as const, ownerTitle: m.ownerTitle, dueDate: m.dueDate, done: false, status: "DISAHKAN" as const })),
      }),
      ...overdueAarCards({
        nowMs,
        resolveBasis,
        actions: aar.map((a) => ({ id: a.id, incidentId: incidentIdFromHref(a.href), incidentTitle: a.incidentTitle, ownerTitle: a.ownerTitle, dueDate: a.dueDate, done: false })),
      })
    );
    const scopes = [...new Set(aspect.map((c) => c.incidentId))];
    for (const scope of scopes) {
      const states = await getCardStates(dbs.ops, scope).catch(() => new Map());
      cards.push(...mergeCardStates(aspect.filter((c) => c.incidentId === scope), states));
    }
  } catch {
    // aspek gagal dimuat: kartu kejadian tetap disajikan
  }

  return { cards, topDecisions: buildTopDecisionsSection(cards), followUp: buildFollowUpSection(cards), impacts };
}
