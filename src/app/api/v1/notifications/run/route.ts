import { NextRequest, NextResponse } from "next/server";
import { getReadyDb, getReadyOpsDb } from "@/db";
import { resolveStaleHours } from "@/lib/resources/config";
import { loadOrgTree } from "@/app/api/v1/resources/_shared";
import { requireLiveSession } from "@/lib/auth/guard";
import { resolveNotifyConfig } from "@/lib/notify/config";
import { runNotificationCycle } from "@/lib/notify/triggers";

export const dynamic = "force-dynamic";

/**
 * N21-4 — menjalankan satu siklus notifikasi: pindai eskalasi merah, lalu kirim kotak keluar (mode `DRY_RUN` bawaan
 * TIDAK mengirim apa pun) dan pengingat pembaruan registri sumber daya (N21-5). Hanya operator/admin MDMC pusat–wilayah dengan sesi login nyata. Idempoten: memanggil
 * berulang tidak menggandakan pesan.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const live = await requireLiveSession(request, { roles: ["admin_pusat", "operator_pusat", "operator_diy", "ketua_mdmc_diy"] });
  if (!live.ok) return live.response;

  const [{ db }, { db: sim }] = await Promise.all([getReadyOpsDb(), getReadyDb()]);
  const config = resolveNotifyConfig();
  const tree = await loadOrgTree(sim);
  const unitNames = new Map([...tree.values()].map((node) => [node.id, node.name] as const));
  const result = await runNotificationCycle(db, {
    now: new Date(),
    config,
    resourceReminders: { staleHours: resolveStaleHours().staleHours, unitNames },
    aarReminders: true,
  });
  return NextResponse.json(
    { ok: true, mode: config.mode, escalation: result.escalation, reminders: result.reminders, aarReminders: result.aarReminders, dispatch: result.dispatch },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
