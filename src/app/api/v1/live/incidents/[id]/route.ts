import { NextRequest, NextResponse } from "next/server";
import { getReadyLiveDbs } from "@/db";
import { resolveLiveActionRole } from "@/lib/auth/guard";
import { aggregateLiveIncidents } from "@/lib/live/aggregator";
import { withStoredCorrections } from "@/lib/live/impact/impactRead";
import {
  getLiveIncidentWithTimeline,
  upsertLiveIncidentsAndTimeline,
} from "@/lib/live/livePersistence";
import { listVerificationAssignments } from "@/lib/live/verificationAssignments";
import { canViewPersonalData, redactVerificationAssignment } from "@/lib/privacy/access";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await context.params;
  const cleanId = decodeURIComponent(id ?? "").trim();
  if (!cleanId || cleanId.length > 200) {
    return NextResponse.json(
      { ok: false, error: "ID kejadian tidak valid." },
      { status: 422 }
    );
  }

  const dbs = await getReadyLiveDbs();
  const db = dbs.ops; // insiden tersimpan, linimasa, dan tiket verifikasi hidup di opsDb (N21-1)
  let detail = await getLiveIncidentWithTimeline(db, cleanId);

  // Fallback jika kejadian Live ada di agregator aktif tetapi belum tersinkron ke live_incidents
  if (!detail && cleanId.startsWith("live_")) {
    try {
      const aggregated = await aggregateLiveIncidents(dbs, { periodFilter: "30D" });
      const matched = aggregated.incidents.find((inc) => inc.id === cleanId);
      if (matched) {
        await upsertLiveIncidentsAndTimeline(db, [matched]);
        detail = await getLiveIncidentWithTimeline(db, cleanId);
      }
    } catch {
      // Tetap aman saat luring
    }
  }

  if (!detail) {
    return NextResponse.json(
      { ok: false, error: "Kejadian tidak ditemukan di arsip live MDIS." },
      { status: 404, headers: { "cache-control": "no-store" } }
    );
  }

  // N21-3: nama/kontak/catatan petugas hanya untuk peran berwenang dengan sesi login nyata; selain itu tersamar.
  const canView = canViewPersonalData(await resolveLiveActionRole(request));
  const assignments = (
    await listVerificationAssignments(db, {
      incidentId: cleanId,
    })
  ).map((assignment) => redactVerificationAssignment(assignment, canView));

  return NextResponse.json(
    {
      ok: true,
      incident: await withStoredCorrections(db, detail.incident, Date.now()),
      timeline: detail.timeline,
      assignment: assignments[0] ?? null,
      assignments,
      firstSeenAt: detail.row.firstSeenAt,
      lastSeenAt: detail.row.lastSeenAt,
    },
    {
      status: 200,
      headers: { "cache-control": "no-store" },
    }
  );
}
