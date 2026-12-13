/**
 * N21-5 — memuat lapisan kapasitas Live dari `opsDb` global dengan ambang dari env. Dipanggil HANYA oleh rute yang
 * menerima penanda Mode Live (`live: true`); Mode Simulasi tidak pernah memanggilnya.
 */
import { getReadyOpsDb } from "@/db";
import { resolveStaleHours } from "./config";
import { buildLiveCapacityOverlay, type LiveCapacityOverlay } from "./overlay";

export async function loadLiveCapacityOverlay(now: Date = new Date()): Promise<LiveCapacityOverlay> {
  const { db } = await getReadyOpsDb();
  return buildLiveCapacityOverlay(db, now, resolveStaleHours().staleHours);
}
