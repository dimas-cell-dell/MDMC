import { NextResponse } from "next/server";
import { getReadyOpsDb } from "@/db";
import { buildEarlyWarningView } from "@/lib/hydro/earlyWarning";
import { loadAllBasins, loadOfficialAlerts } from "@/lib/hydro/service";

export const dynamic = "force-dynamic";

/**
 * N22-1 — Pemantauan Dini hidrologi & cuaca (Mode Live). Publik dan baca-saja: mengambil curah hujan model per jam dan
 * debit sungai model untuk DAS prioritas DIY (sumber Open-Meteo tanpa API key), menyimpan riwayat ke `opsDb`
 * (`hydro_observations`), dan memuat peringatan dini resmi BMKG pada kolom terpisah "Status Resmi". Tanpa jaringan:
 * jatuh ke pembacaan tersimpan, atau `tidak_tersedia` — tidak pernah angka tebakan. Tidak menyentuh dunia simulasi.
 */
export async function GET(): Promise<NextResponse> {
  const now = new Date();
  let db;
  try {
    db = (await getReadyOpsDb()).db;
  } catch {
    db = undefined; // opsDb tak tersedia: tetap layani data langsung tanpa riwayat
  }
  const [results, official] = await Promise.all([loadAllBasins({ db }), loadOfficialAlerts()]);
  return NextResponse.json(
    { ok: true, ...buildEarlyWarningView(results, official, now) },
    { status: 200, headers: { "cache-control": "no-store" } }
  );
}