import { NextRequest, NextResponse } from "next/server";
import { getReadyOpsDb } from "@/db";
import { requireLiveSession } from "@/lib/auth/guard";
import { clearLiveAggregatorCache } from "@/lib/live/aggregator";
import { clearConditionalSourceCache } from "@/lib/live/singleFlight";
import { resumeSource } from "@/lib/live/sourceMonitorStore";

export const dynamic = "force-dynamic";

/** Id sumber registri berbentuk `huruf_kecil_angka_garis_bawah`; selain itu ditolak sebelum menyentuh DB. */
const SOURCE_ID_PATTERN = /^[a-z0-9_]{2,60}$/;

/**
 * Mengaktifkan kembali sumber data Live yang dijeda otomatis oleh pemantau (N20-5). HANYA `admin_pusat`: pemulihan
 * adalah keputusan manusia berwenang (kewenangan pimpinan lain, termasuk `pimpinan_pwm`, tidak berlaku di sini).
 * Tindakan dicatat ke audit log (mode "live") dengan peran pelaku. Tidak mengubah Status Resmi BMKG/PVMBG/BNPB/BPBD.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  // N21-2: pemulihan sumber = keputusan `admin_pusat` DENGAN sesi login nyata (peran demo tidak cukup).
  const guard = await requireLiveSession(request, { roles: ["admin_pusat"] });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  let sourceId = "";
  try {
    sourceId = decodeURIComponent(id ?? "").trim();
  } catch {
    sourceId = "";
  }
  if (!SOURCE_ID_PATTERN.test(sourceId)) {
    return NextResponse.json({ ok: false, error: "ID sumber tidak valid." }, { status: 422 });
  }

  const { db } = await getReadyOpsDb();
  const result = await resumeSource(db, { sourceId, role: guard.role, nowMs: Date.now() });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, error: result.error },
      { status: result.status, headers: { "cache-control": "no-store" } }
    );
  }

  // Sumber diambil lagi pada siklus Live berikutnya: buang jadwal backoff/cache lama sumber ini dan cache agregator.
  clearConditionalSourceCache([sourceId]);
  clearLiveAggregatorCache();

  return NextResponse.json(
    {
      ok: true,
      sourceId: result.sourceId,
      sourceName: result.sourceName,
      resumedAt: result.resumedAt,
      resumedByRole: guard.role.id,
      previousReason: result.previousReason,
      officialStatusMutated: false,
      notice: "Sumber diaktifkan kembali dan akan diambil pada siklus Live berikutnya.",
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
