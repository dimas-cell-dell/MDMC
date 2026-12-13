import { eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { liveCache } from "@/db/schema";
import type { RoleDefinition } from "@/lib/auth/roles";
import type { CoordinatorLifecycleOverride } from "@/lib/live/lifecycleEngine";
import type { CrossCheckMeta, LifecycleStatus } from "@/lib/types/incident";

const LIVE_LIFECYCLE_SOURCE = "coordinator_lifecycle";
const LIVE_LIFECYCLE_KEY_PREFIX = "live_lifecycle:";

export type CoordinatorAssignableLifecycleStatus = LifecycleStatus;

export interface PersistedLifecycleOverrideRecord {
  incidentId: string;
  lifecycleStatus: CoordinatorAssignableLifecycleStatus;
  updatedByRole: string;
  updatedByJabatan: string;
  updatedAt: string;
  note: string;
}

export function canManageLiveLifecycleStatus(role: RoleDefinition): boolean {
  return (
    role.permissions.includes("koordinasi:send") ||
    role.permissions.includes("posko:manage") ||
    role.permissions.includes("meal:manage")
  );
}

export function buildOverrideCrossCheckMeta(
  record: PersistedLifecycleOverrideRecord
): CrossCheckMeta {
  const result =
    record.lifecycleStatus === "SELESAI_ARSIP"
      ? "RESOLVED"
      : record.lifecycleStatus === "AKTIF_TERKONFIRMASI"
        ? "CONFIRMED_ACTIVE"
        : "UNCONFIRMED_STALE";

  return {
    checkedAt: record.updatedAt,
    checkedSources: ["Override Koordinator MDMC"],
    result,
    summary: record.note,
    confirmedBy:
      record.lifecycleStatus === "AKTIF_TERKONFIRMASI"
        ? [record.updatedByJabatan]
        : [],
    resolvedBy:
      record.lifecycleStatus === "SELESAI_ARSIP"
        ? [record.updatedByJabatan]
        : [],
  };
}

export async function persistCoordinatorLifecycleOverride(
  db: MdisDb,
  input: {
    incidentId: string;
    lifecycleStatus: CoordinatorAssignableLifecycleStatus;
    role: RoleDefinition;
    note?: string;
    nowIso?: string;
  }
): Promise<PersistedLifecycleOverrideRecord> {
  const updatedAt = input.nowIso ?? new Date().toISOString();
  const defaultNote =
    input.lifecycleStatus === "SELESAI_ARSIP"
      ? `Ditandai selesai / surut oleh ${input.role.jabatan} (${input.role.unit}).`
      : input.lifecycleStatus === "DITOLAK_NON_KEJADIAN"
        ? `Ditandai bukan bencana (ditolak) oleh ${input.role.jabatan} (${input.role.unit}).`
        : input.lifecycleStatus === "AKTIF_TERKONFIRMASI"
          ? `Dikonfirmasi masih aktif oleh ${input.role.jabatan} (${input.role.unit}).`
          : input.lifecycleStatus === "PERLU_VERIFIKASI"
            ? `Dikembalikan ke antrean verifikasi oleh ${input.role.jabatan} (${input.role.unit}).`
            : `Dipindahkan ke pemantauan lanjutan oleh ${input.role.jabatan} (${input.role.unit}).`;

  const record: PersistedLifecycleOverrideRecord = {
    incidentId: input.incidentId,
    lifecycleStatus: input.lifecycleStatus,
    updatedByRole: input.role.id,
    updatedByJabatan: input.role.jabatan,
    updatedAt,
    note: input.note?.trim() || defaultNote,
  };

  // Simpan di live_cache agar 100% terisolasi dari world_events & fingerprint simulasi
  const cacheKey = `${LIVE_LIFECYCLE_KEY_PREFIX}${input.incidentId}`;
  const fetchedAt = Date.parse(updatedAt) || Date.now();

  await db
    .insert(liveCache)
    .values({
      key: cacheKey,
      payloadJson: JSON.stringify(record),
      fetchedAt,
      source: LIVE_LIFECYCLE_SOURCE,
    })
    .onConflictDoUpdate({
      target: liveCache.key,
      set: {
        payloadJson: JSON.stringify(record),
        fetchedAt,
        source: LIVE_LIFECYCLE_SOURCE,
      },
    });

  return record;
}

/** Membaca satu override koordinator (atau `null` bila tidak ada / korup). */
export async function readCoordinatorLifecycleOverride(
  db: MdisDb,
  incidentId: string
): Promise<PersistedLifecycleOverrideRecord | null> {
  const rows = await db
    .select()
    .from(liveCache)
    .where(eq(liveCache.key, `${LIVE_LIFECYCLE_KEY_PREFIX}${incidentId}`));
  const row = rows[0];
  if (!row || row.source !== LIVE_LIFECYCLE_SOURCE) return null;
  try {
    const parsed = JSON.parse(row.payloadJson) as PersistedLifecycleOverrideRecord;
    return parsed && typeof parsed.incidentId === "string" ? parsed : null;
  } catch {
    return null;
  }
}

/** Menghapus override koordinator satu insiden (N20-3: pencabutan umpan balik). `true` bila ada yang dihapus. */
export async function removeCoordinatorLifecycleOverride(
  db: MdisDb,
  incidentId: string
): Promise<boolean> {
  const existing = await readCoordinatorLifecycleOverride(db, incidentId);
  if (!existing) return false;
  await db.delete(liveCache).where(eq(liveCache.key, `${LIVE_LIFECYCLE_KEY_PREFIX}${incidentId}`));
  return true;
}

export async function loadCoordinatorLifecycleOverrides(
  db: MdisDb
): Promise<Map<string, CoordinatorLifecycleOverride>> {
  const rows = await db
    .select()
    .from(liveCache)
    .where(eq(liveCache.source, LIVE_LIFECYCLE_SOURCE));

  const map = new Map<string, CoordinatorLifecycleOverride>();
  for (const row of rows) {
    try {
      const parsed = JSON.parse(
        row.payloadJson
      ) as PersistedLifecycleOverrideRecord;
      if (
        parsed &&
        typeof parsed.incidentId === "string" &&
        (parsed.lifecycleStatus === "AKTIF_TERKONFIRMASI" ||
          parsed.lifecycleStatus === "PERLU_VERIFIKASI" ||
          parsed.lifecycleStatus === "PEMANTAUAN_LANJUTAN" ||
          parsed.lifecycleStatus === "SELESAI_ARSIP" ||
          parsed.lifecycleStatus === "DITOLAK_NON_KEJADIAN")
      ) {
        map.set(parsed.incidentId, {
          status: parsed.lifecycleStatus,
          updatedBy: parsed.updatedByJabatan,
          updatedAt: parsed.updatedAt,
          note: parsed.note,
        });
      }
    } catch {
      // Abaikan entri korup
    }
  }
  return map;
}
