import { createHash } from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { hydroObservations } from "@/db/schema";
import { HYDRO_METRICS, type HydroMetric, type HydroObservation, type HydroOrigin, type HydroUnit } from "./types";

function rowId(o: HydroObservation): string {
  return `hyd_${createHash("sha256").update(`${o.stationId}|${o.metric}|${o.observedAt}`).digest("hex").slice(0, 20)}`;
}

/** Menyimpan pembacaan; pembacaan yang sama (stasiun+metrik+waktu) diabaikan (idempoten). Mengembalikan jumlah baru. */
export async function saveHydroObservations(db: MdisDb, observations: readonly HydroObservation[], fetchedAt: Date): Promise<number> {
  let inserted = 0;
  for (const o of observations) {
    const result = await db
      .insert(hydroObservations)
      .values({
        id: rowId(o),
        stationId: o.stationId,
        river: o.river,
        metric: o.metric,
        level: o.level,
        unit: o.unit,
        thresholdSiaga: o.thresholdSiaga,
        thresholdAwas: o.thresholdAwas,
        observedAt: o.observedAt,
        sourceName: o.sourceName,
        dataOrigin: o.dataOrigin,
        fetchedAt: fetchedAt.toISOString(),
      })
      .onConflictDoNothing();
    inserted += Number(result.rowsAffected ?? 0);
  }
  return inserted;
}

function toObservation(row: typeof hydroObservations.$inferSelect): HydroObservation | null {
  if (!(HYDRO_METRICS as readonly string[]).includes(row.metric)) return null;
  return {
    stationId: row.stationId,
    river: row.river,
    metric: row.metric as HydroMetric,
    level: row.level,
    unit: row.unit as HydroUnit,
    thresholdSiaga: row.thresholdSiaga,
    thresholdAwas: row.thresholdAwas,
    observedAt: row.observedAt,
    sourceName: row.sourceName,
    dataOrigin: row.dataOrigin as HydroOrigin,
  };
}

/** Pembacaan tersimpan terbaru untuk (stasiun, metrik), urut waktu naik (maks. `limit`). */
export async function recentObservations(db: MdisDb, stationId: string, metric: HydroMetric, limit = 6): Promise<HydroObservation[]> {
  const rows = await db
    .select()
    .from(hydroObservations)
    .where(and(eq(hydroObservations.stationId, stationId), eq(hydroObservations.metric, metric)))
    .orderBy(desc(hydroObservations.observedAt))
    .limit(limit);
  return rows
    .reverse()
    .map(toObservation)
    .filter((o): o is HydroObservation => o !== null);
}

export async function countHydroObservations(db: MdisDb): Promise<number> {
  const rows = await db.select({ id: hydroObservations.id }).from(hydroObservations).orderBy(asc(hydroObservations.id));
  return rows.length;
}