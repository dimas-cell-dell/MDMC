import { NextRequest, NextResponse } from "next/server";
import { getReadyOpsDb } from "@/db";
import { verifyOpsAuditChain } from "@/lib/audit/opsAudit";
import { requireLiveSession } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

const SHA256_HEX = /^[0-9a-f]{64}$/;

/**
 * N21-3 — verifikasi rantai hash log audit operasional. HANYA `admin_pusat` dengan sesi login nyata.
 *
 * Hanya MEMBACA dan hanya mengembalikan metadata (jumlah baris, `headHash`, id + alasan baris pertama yang rusak) —
 * tidak pernah isi baris audit. Tidak ada metode ubah/hapus pada rute ini maupun rute lain untuk audit.
 *
 * `?expectHead=<sha256>`: jangkar `headHash` yang dicatat sebelumnya di luar basis data; bila tidak ditemukan di
 * rantai ⇒ `intact=false` (alasan `JANGKAR_TIDAK_DITEMUKAN`) sehingga pemotongan ujung rantai terlihat.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const live = await requireLiveSession(request, { roles: ["admin_pusat"] });
  if (!live.ok) return live.response;

  const expectHeadRaw = request.nextUrl.searchParams.get("expectHead")?.trim().toLowerCase() ?? "";
  if (expectHeadRaw && !SHA256_HEX.test(expectHeadRaw)) {
    return NextResponse.json(
      { ok: false, code: "INVALID_EXPECT_HEAD", error: "expectHead harus berupa hash SHA-256 heksa (64 karakter)." },
      { status: 422, headers: { "cache-control": "no-store" } }
    );
  }

  const { db } = await getReadyOpsDb();
  const report = await verifyOpsAuditChain(db, expectHeadRaw ? { expectedHeadHash: expectHeadRaw } : {});

  return NextResponse.json(
    {
      ok: true,
      intact: report.intact,
      report,
      checkedAt: new Date().toISOString(),
      note:
        "Rantai ini bukti-tamper (tamper-evident), bukan pencegah. Catat headHash di luar basis data dan berikan sebagai expectHead pada pemeriksaan berikutnya agar pemotongan ujung rantai terdeteksi.",
    },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
