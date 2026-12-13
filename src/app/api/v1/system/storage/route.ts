import { NextResponse } from "next/server";
import { describeOpsStorage } from "@/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/system/storage — keadaan penyimpanan operasional (opsDb) untuk spanduk antarmuka (N21-1).
 *
 * Hanya mengungkap jenis penyimpanan, status persisten, dan teks spanduk jujur. URL, path, nama host, dan token
 * basis data TIDAK PERNAH dikembalikan. Rute ini tidak membuka koneksi basis data sama sekali.
 */
export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    { ok: true, storage: describeOpsStorage() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
