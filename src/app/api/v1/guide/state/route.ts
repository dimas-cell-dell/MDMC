import { NextRequest, NextResponse } from "next/server";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { loadGuideSignals, normalizeGuideMode } from "@/lib/guide/state";

export const dynamic = "force-dynamic";

/**
 * N23-4 - sinyal keadaan nyata untuk deteksi otomatis Misi Terpandu (baca saja, agregat ya/tidak; tanpa isi data).
 * `null` pada satu sinyal berarti tidak dapat dideteksi pada mode itu.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const mode = normalizeGuideMode(request.nextUrl.searchParams.get("mode"));
  const [{ db: sim }, { db: ops }] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
  const signals = await loadGuideSignals(mode, { sim, ops });
  return NextResponse.json({ ok: true, mode, dataLabel: mode === "live" ? "LIVE" : "SIMULASI", signals }, { headers: { "cache-control": "no-store" } });
}
