import { NextRequest, NextResponse } from "next/server";
import { getReadyLiveDbs } from "@/db";
import { computeCardsForIncident } from "@/lib/live/actions/actionServer";
import { DEMO_THRESHOLD_NOTICE, INTERNAL_BADGE } from "@/lib/live/actions/actionTypes";
import { loadActionRules } from "@/lib/live/actions/actionRules";
import { getLiveIncidentWithTimeline } from "@/lib/live/livePersistence";

export const dynamic = "force-dynamic";

const NOTICE =
  "Kartu tindakan berstatus Internal MDMC (usulan): bukan Status Resmi BMKG/BNPB/BPBD dan bukan Instruksi. Tindak lanjut hanya berupa Koordinasi atau tugas internal.";

/**
 * N25-8 - Kartu Tindakan MDMC untuk satu kejadian Live (aturan deterministik A0-A12; bukan LLM). Hanya membaca:
 * tidak mengubah kejadian maupun status resmi. Angka hanya dari Penilaian Dampak dan registri sumber daya.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await context.params;
  const incidentId = decodeURIComponent(id ?? "").trim();
  if (!incidentId || incidentId.length > 200) {
    return NextResponse.json({ ok: false, error: "ID kejadian tidak valid." }, { status: 422 });
  }

  const dbs = await getReadyLiveDbs();
  const detail = await getLiveIncidentWithTimeline(dbs.ops, incidentId);
  if (!detail) {
    return NextResponse.json({ ok: false, error: "Kejadian tidak ditemukan di arsip live MDIS." }, { status: 404, headers: { "cache-control": "no-store" } });
  }

  const nowMs = Date.now();
  const closed = detail.incident.lifecycleStatus === "DITOLAK_NON_KEJADIAN";
  const cards = await computeCardsForIncident(dbs, detail.incident, nowMs);
  const rules = loadActionRules();

  return NextResponse.json(
    {
      ok: true,
      incidentId,
      closed,
      closedNote: closed ? "Kejadian ditandai bukan bencana alam oleh manusia; seluruh kartu tindakan ditutup." : null,
      generatedAt: new Date(nowMs).toISOString(),
      cards,
      badge: INTERNAL_BADGE,
      thresholdNotice: DEMO_THRESHOLD_NOTICE,
      rulesVersion: rules.versi,
      officialStatusMutated: false,
      notice: NOTICE,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
