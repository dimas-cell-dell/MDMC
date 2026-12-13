import { NextRequest, NextResponse } from "next/server";
import { getReadyOpsDb } from "@/db";
import { correctionViews } from "@/lib/live/impact/impactCorrection";
import { loadImpactCorrections, loadImpactHistory } from "@/lib/live/impact/impactStore";

export const dynamic = "force-dynamic";

/**
 * N25-7 - riwayat dampak puncak-sekarang dan koreksi untuk satu kejadian Live. Publik (data kejadian Live bersifat
 * publik); teks alasan koreksi dan id pengguna TIDAK dikembalikan. Seluruh isi berstatus Internal MDMC (usulan).
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await context.params;
  const incidentId = decodeURIComponent(id ?? "").trim();
  if (!incidentId || incidentId.length > 180) {
    return NextResponse.json({ ok: false, error: "ID kejadian tidak valid." }, { status: 422 });
  }
  const { db } = await getReadyOpsDb();
  const [history, corrections] = await Promise.all([loadImpactHistory(db, incidentId), loadImpactCorrections(db, [incidentId])]);
  return NextResponse.json(
    {
      ok: true,
      incidentId,
      snapshots: history.snapshots,
      peaks: history.peaks,
      corrections: correctionViews(corrections.get(incidentId) ?? []),
      notice: "Penilaian dampak berstatus Internal MDMC (usulan); bukan Status Resmi BMKG/BNPB/BPBD.",
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}