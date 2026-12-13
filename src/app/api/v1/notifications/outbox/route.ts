import { NextRequest, NextResponse } from "next/server";
import { getReadyOpsDb } from "@/db";
import { requireLiveSession } from "@/lib/auth/guard";
import { resolveNotifyConfig } from "@/lib/notify/config";
import { countOutboxByStatus, listOutbox } from "@/lib/notify/outbox";
import { OUTBOX_STATUSES, type OutboxStatus } from "@/lib/notify/types";
import { canViewPersonalData } from "@/lib/privacy/access";

export const dynamic = "force-dynamic";

/**
 * N21-4 — kotak keluar notifikasi. Wajib sesi login. Unit MDMC dan Pimpinan PWM/PDM melihat seluruh kotak keluar
 * (id penerima hanya pseudonim; isi pesan tanpa data pribadi); peran lain hanya melihat pesan miliknya sendiri.
 * Alamat kanal (langganan/chat id/nomor) TIDAK PERNAH dikembalikan.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const live = await requireLiveSession(request);
  if (!live.ok) return live.response;

  const statusParam = request.nextUrl.searchParams.get("status");
  const status = (OUTBOX_STATUSES as readonly string[]).includes(statusParam ?? "") ? (statusParam as OutboxStatus) : undefined;
  const seesAll = canViewPersonalData(live.role);

  const { db } = await getReadyOpsDb();
  const rows = await listOutbox(db, { status, recipientId: seesAll ? undefined : live.user.id, limit: 200 });
  const counts = seesAll ? await countOutboxByStatus(db) : null;
  const config = resolveNotifyConfig();
  return NextResponse.json(
    { ok: true, scope: seesAll ? "semua" : "milik_sendiri", mode: config.mode, counts, rows },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
