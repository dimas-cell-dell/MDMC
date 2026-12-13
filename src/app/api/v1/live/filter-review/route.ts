import { NextRequest, NextResponse } from "next/server";
import { getReadyOpsDb } from "@/db";
import { resolveRequestRole } from "@/lib/auth/guard";
import { buildFilterReview } from "@/lib/live/newsFeedbackStore";

export const dynamic = "force-dynamic";

/**
 * Antrean "Tinjauan Filter" (N20-3): umpan balik manusia dikelompokkan per alasan + kandidat frasa kamus berstatus
 * USULAN/DISAHKAN/DITOLAK. Terbuka untuk dibaca semua peran; `canRatify` menunjukkan apakah peran pemanggil
 * boleh mengesahkan (izin `rule:ratify`). Hanya membaca tabel Live — tidak menyentuh dunia simulasi.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const role = resolveRequestRole(request);
  const { db } = await getReadyOpsDb();
  const review = await buildFilterReview(db, role);
  return NextResponse.json({ ok: true, ...review }, { status: 200, headers: { "cache-control": "no-store" } });
}
