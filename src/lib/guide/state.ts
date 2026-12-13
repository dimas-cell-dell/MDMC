/**
 * N23-4 - sinyal keadaan nyata untuk deteksi selesai Misi Terpandu. Hanya agregat (ya/tidak), tanpa isi data.
 * Live dan Simulasi dibaca dari basis datanya masing-masing (isolasi I-7). Sinyal yang tidak ada padanan pada mode
 * tersebut bernilai `null` (misi tetap dapat ditandai manual).
 */
import type { MdisDb } from "@/db";
import { clientOfDb } from "@/lib/audit/opsAudit";
import type { GuideSignals } from "./missions";

export type GuideMode = "simulation" | "live";

export function normalizeGuideMode(value: string | null | undefined): GuideMode {
  return value === "live" ? "live" : "simulation";
}

async function count(db: MdisDb, sql: string): Promise<number> {
  try {
    const result = await clientOfDb(db).execute({ sql, args: [] });
    return Number(result.rows[0]?.n ?? 0);
  } catch {
    return 0;
  }
}

export async function loadGuideSignals(mode: GuideMode, dbs: { sim: MdisDb; ops: MdisDb }): Promise<GuideSignals> {
  const db = mode === "live" ? dbs.ops : dbs.sim;
  const prefix = mode === "live" ? "live" : "sim";
  const [meetings, ratified, citizen, coordination] = await Promise.all([
    count(db, `SELECT COUNT(*) AS n FROM ${prefix}_meeting`),
    count(db, `SELECT COUNT(*) AS n FROM ${prefix}_meeting_item WHERE status = 'DISAHKAN'`),
    count(db, `SELECT COUNT(*) AS n FROM ${prefix}_citizen_report`),
    mode === "simulation" ? count(db, "SELECT COUNT(*) AS n FROM lane_coordinations") : Promise.resolve(-1),
  ]);
  return {
    meetingExtracted: meetings > 0,
    meetingRatified: ratified > 0,
    citizenReportSent: citizen > 0,
    coordinationSent: coordination < 0 ? null : coordination > 0,
  };
}
