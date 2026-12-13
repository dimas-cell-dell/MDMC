import { NextResponse } from "next/server";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { loadLiveInput } from "@/lib/briefing/load";
import { FOLLOW_UP_TITLE } from "@/lib/live/actions/aspectGenerators";
import { INTERNAL_BADGE } from "@/lib/live/actions/actionTypes";

export const dynamic = "force-dynamic";

/**
 * N25-9 - "Rekomendasi tindak lanjut" SITREP Live (baca saja, publik seperti modul lain, tanpa jaringan). Dirakit dari
 * Kartu Tindakan kejadian Live aktif; bukan data Simulasi dan bukan status resmi.
 */
export async function GET(): Promise<NextResponse> {
  const [{ db: sim }, { db: ops }] = await Promise.all([getReadyDb(), getReadyOpsDb()]);
  const input = await loadLiveInput({ sim, ops }, new Date());
  const lines = input.decisions?.followUpLines ?? [];
  return NextResponse.json(
    {
      ok: true,
      mode: "live",
      dataLabel: "LIVE",
      title: FOLLOW_UP_TITLE,
      badge: INTERNAL_BADGE,
      lines,
      emptyNote: lines.length === 0 ? "Belum ada rekomendasi tindak lanjut dari kartu tindakan Mode Live." : null,
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
