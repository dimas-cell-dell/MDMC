import { asc, eq, inArray, and } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { auditLogs, worldEvents } from "@/db/schema";
import {
  JEJAK_SPEC,
  JEJAK_TOTAL,
  buildJejakNodes,
  type JejakEventRow,
  type JejakNode,
} from "@/lib/tour/jejak";
import { getWorldState } from "./clock";
import { getStoryReporter } from "./story";

export interface JejakData {
  /** Nama fiktif relawan pelapor (benang cerita), `null` bila personel belum tersedia. */
  storyName: string | null;
  nodes: JejakNode[];
  total: number;
  worldTime: string;
  dataStatus: "SIMULASI";
}

function parsePayload(json: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(json);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Jejak Data (G17): rantai simpul satu laporan lapangan, dibaca dari `world_events` dan
 * dicocokkan dengan `audit_logs`. Hanya membaca — tidak menulis peristiwa baru, sehingga
 * sidik jejak dunia tidak berubah.
 */
export async function getJejakData(db: MdisDb): Promise<JejakData> {
  const types = [...new Set(JEJAK_SPEC.map((s) => s.type))];
  const [state, eventRows, auditRows, reporter] = await Promise.all([
    getWorldState(db),
    db
      .select({
        seq: worldEvents.seq,
        type: worldEvents.type,
        worldTime: worldEvents.worldTime,
        actorRole: worldEvents.actorRole,
        payloadJson: worldEvents.payloadJson,
      })
      .from(worldEvents)
      .where(inArray(worldEvents.type, types))
      .orderBy(asc(worldEvents.seq)),
    db
      .select({ id: auditLogs.id, action: auditLogs.action, entityId: auditLogs.entityId })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityType, "world_event"),
          eq(auditLogs.mode, "simulasi"),
          inArray(auditLogs.action, types)
        )
      )
      .orderBy(asc(auditLogs.id)),
    getStoryReporter(db),
  ]);

  const events: JejakEventRow[] = eventRows.map((row) => ({
    seq: row.seq,
    type: row.type,
    worldTime: row.worldTime,
    actorRole: row.actorRole,
    payload: parsePayload(row.payloadJson),
  }));

  return {
    storyName: reporter?.name ?? null,
    nodes: buildJejakNodes(events, auditRows),
    total: JEJAK_TOTAL,
    worldTime: state.currentTime,
    dataStatus: "SIMULASI",
  };
}
