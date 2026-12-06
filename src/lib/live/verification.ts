import { and, eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { fieldReports, liveCache, osintSignals } from "@/db/schema";
import type { RoleDefinition } from "@/lib/auth/roles";
import type {
  CorroboratingSource,
  IncidentSourceType,
} from "@/lib/types/incident";

const LIVE_VERIFY_SOURCE = "coordinator_verify";
const LIVE_VERIFY_KEY_PREFIX = "live_verify:";

export interface CoordinatorVerificationRecord {
  incidentId: string;
  sourceType: IncidentSourceType;
  verifiedByRole: string;
  verifiedByJabatan: string;
  verifiedAt: string;
  note: string;
}

export function canVerifyTier3LiveSignal(role: RoleDefinition): boolean {
  return (
    role.permissions.includes("koordinasi:send") ||
    role.permissions.includes("posko:manage") ||
    role.permissions.includes("meal:manage")
  );
}

export function buildCoordinatorCorroboratingEntry(
  record: CoordinatorVerificationRecord
): CorroboratingSource {
  return {
    sourceName: `Verifikasi Koordinator (${record.verifiedByJabatan})`,
    sourceType: "RELAWAN",
    title:
      record.note.trim().length > 0
        ? record.note.trim()
        : `Dikonfirmasi koordinator lapangan (${record.verifiedByJabatan})`,
    publishedAt: record.verifiedAt,
    authority: "RELAWAN",
  };
}

export async function persistCoordinatorVerification(
  db: MdisDb,
  input: {
    incidentId: string;
    sourceType: IncidentSourceType;
    role: RoleDefinition;
    note?: string;
    nowIso?: string;
  }
): Promise<CoordinatorVerificationRecord> {
  const verifiedAt = input.nowIso ?? new Date().toISOString();
  const note =
    input.note?.trim() ||
    `Sinyal awal dikonfirmasi oleh ${input.role.jabatan} (${input.role.unit}).`;

  const record: CoordinatorVerificationRecord = {
    incidentId: input.incidentId,
    sourceType: input.sourceType,
    verifiedByRole: input.role.id,
    verifiedByJabatan: input.role.jabatan,
    verifiedAt,
    note,
  };

  // 1. Perbarui sumber DB langsung jika berasal dari OSINT atau Relawan Live
  if (input.sourceType === "OSINT") {
    await db
      .update(osintSignals)
      .set({ osintStatus: "TERVERIFIKASI" })
      .where(eq(osintSignals.id, input.incidentId));
  } else if (input.sourceType === "RELAWAN") {
    const rawReportId = input.incidentId.startsWith("live_vol_")
      ? input.incidentId.slice("live_vol_".length)
      : input.incidentId;
    await db
      .update(fieldReports)
      .set({
        status: "terverifikasi",
        verifiedByRole: input.role.id,
        verifiedAtWorldTime: verifiedAt,
      })
      .where(
        and(
          eq(fieldReports.id, rawReportId),
          eq(fieldReports.dataStatus, "LIVE")
        )
      );
  }

  // 2. Simpan catatan verifikasi koordinator di live_cache (terisolasi dari world_events simulasi)
  const cacheKey = `${LIVE_VERIFY_KEY_PREFIX}${input.incidentId}`;
  const fetchedAt = Date.parse(verifiedAt) || Date.now();
  await db
    .insert(liveCache)
    .values({
      key: cacheKey,
      payloadJson: JSON.stringify(record),
      fetchedAt,
      source: LIVE_VERIFY_SOURCE,
    })
    .onConflictDoUpdate({
      target: liveCache.key,
      set: {
        payloadJson: JSON.stringify(record),
        fetchedAt,
        source: LIVE_VERIFY_SOURCE,
      },
    });

  return record;
}

export async function loadCoordinatorVerifications(
  db: MdisDb
): Promise<Map<string, CoordinatorVerificationRecord>> {
  const rows = await db
    .select()
    .from(liveCache)
    .where(eq(liveCache.source, LIVE_VERIFY_SOURCE));

  const map = new Map<string, CoordinatorVerificationRecord>();
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.payloadJson) as CoordinatorVerificationRecord;
      if (parsed && typeof parsed.incidentId === "string") {
        map.set(parsed.incidentId, parsed);
      }
    } catch {
      // Abaikan entri korup
    }
  }
  return map;
}
