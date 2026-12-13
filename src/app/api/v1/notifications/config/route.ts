import { NextResponse } from "next/server";
import { resolveNotifyConfig } from "@/lib/notify/config";

export const dynamic = "force-dynamic";

/**
 * N21-4 — ringkasan publik konfigurasi notifikasi: mode (DRY_RUN/LIVE), kanal mana yang terkonfigurasi, kunci publik
 * VAPID (memang publik), jam tenang, dan batas laju. TIDAK pernah memuat token/kunci privat.
 */
export async function GET(): Promise<NextResponse> {
  const config = resolveNotifyConfig();
  return NextResponse.json(
    { ok: true, config: config.publicSummary, warnings: config.warnings },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}
