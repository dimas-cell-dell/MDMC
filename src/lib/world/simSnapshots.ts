import { eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { simSnapshots } from "@/db/schema";

export const MANUAL_OFFICIAL_STATUS_SNAPSHOT_KEY = "siaga:official_manual";

export interface ManualOfficialStatusRecord {
  kabupaten: string;
  agency: "BMKG" | "PVMBG" | "BNPB" | "BPBD";
  statusText: string;
  enteredByRole: string;
  enteredAtWorldTime: string;
  sourceNote: "INPUT_MANUAL_MANUSIA";
}

export async function loadManualOfficialStatuses(
  db: MdisDb
): Promise<Record<string, ManualOfficialStatusRecord>> {
  const rows = await db
    .select({ valueJson: simSnapshots.valueJson })
    .from(simSnapshots)
    .where(eq(simSnapshots.key, MANUAL_OFFICIAL_STATUS_SNAPSHOT_KEY))
    .limit(1);
  if (!rows[0]) return {};
  try {
    return JSON.parse(rows[0].valueJson) as Record<
      string,
      ManualOfficialStatusRecord
    >;
  } catch {
    return {};
  }
}

export const CLASS_APPROVAL_SNAPSHOT_PREFIX = "kelas_respons:approved:";

export interface PersistedClassApproval {
  eventId: string;
  approvedClass: "PANTAU" | "C" | "B" | "A";
  approvedByRole: string;
  approvedByJabatan: string;
  approvedAtWorldTime: string;
  demoNotice: "Pengesahan demo, bukan pengesahan resmi MDMC";
}

export async function loadPersistedClassApproval(
  db: MdisDb,
  eventId: string
): Promise<PersistedClassApproval | null> {
  const rows = await db
    .select({ valueJson: simSnapshots.valueJson })
    .from(simSnapshots)
    .where(eq(simSnapshots.key, `${CLASS_APPROVAL_SNAPSHOT_PREFIX}${eventId}`))
    .limit(1);
  if (!rows[0]) return null;
  try {
    return JSON.parse(rows[0].valueJson) as PersistedClassApproval;
  } catch {
    return null;
  }
}
