import { NextRequest, NextResponse } from "next/server";
import { listArchive, listCandidates, listOverdueFollowUps, listSitrepArchive, nowIsoFor, todayOf } from "@/lib/postdisaster/service";
import { loadDbs, modeOf, NO_STORE } from "./_shared";

export const dynamic = "force-dynamic";

/** N22-2 - arsip pascabencana per mode: ruang kerja terbuka (dengan filter), kandidat insiden, dan tindak lanjut lewat tenggat. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const mode = modeOf(request);
  const params = request.nextUrl.searchParams;
  const dbs = await loadDbs();
  const nowIso = await nowIsoFor(mode, dbs.sim);
  const filter = {
    q: params.get("q") ?? undefined,
    hazard: params.get("hazard") ?? undefined,
    from: params.get("from") ?? undefined,
    to: params.get("to") ?? undefined,
  };
  const [archive, candidates, overdue, sitreps] = await Promise.all([
    listArchive(mode, dbs, nowIso, filter),
    listCandidates(mode, dbs),
    listOverdueFollowUps(mode, dbs, nowIso),
    listSitrepArchive(mode, dbs.sim, filter),
  ]);
  return NextResponse.json(
    {
      ok: true,
      mode,
      dataLabel: mode === "live" ? "LIVE" : "SIMULASI",
      today: todayOf(nowIso),
      archive,
      candidates,
      overdue,
      sitreps,
    },
    { status: 200, headers: NO_STORE }
  );
}