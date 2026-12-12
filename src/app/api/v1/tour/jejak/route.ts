import { NextResponse } from "next/server";
import { getReadyDb } from "@/db";
import { getJejakData } from "@/lib/world/jejak";

/**
 * Jejak Data Tur 20 Bab (N19-4, G17): simpul laporan lapangan dari `world_events` + `audit_logs`.
 * Hanya membaca; tidak menulis peristiwa baru sehingga sidik jejak dunia tidak berubah.
 */
export async function GET(): Promise<NextResponse> {
  const { db } = await getReadyDb();
  const data = await getJejakData(db);
  return NextResponse.json(
    { ok: true, ...data },
    { headers: { "cache-control": "no-store" } }
  );
}
