import type { MdisDb } from "@/db";
import { orgUnits } from "@/db/schema";
import { createNotices, type NoticeScope } from "@/lib/notices/noticeStore";
import { planUnitNotices, type NoticeChannel, type NoticeTarget } from "@/lib/notices/noticePlan";

export interface DispatchNoticeSummary {
  created: number;
  recipients: Array<{ toUnitId: string; toUnitName: string; channel: NoticeChannel }>;
}

/**
 * Menerbitkan notifikasi per unit untuk satu pengerahan QRD yang sudah disetujui. `simDb` menyimpan pohon organisasi;
 * `targetDb` adalah penyimpanan notifikasi menurut mode (simDb untuk Simulasi, opsDb untuk Live).
 * Tidak pernah melempar ke pemanggil: kegagalan notifikasi tidak boleh membatalkan pengerahan yang sudah disetujui.
 */
export async function publishDispatchNotices(input: {
  scope: NoticeScope;
  simDb: MdisDb;
  targetDb: MdisDb;
  fromUnitId: string;
  dispatchId: string;
  incidentId: string | null;
  createdAt: string;
  createdByRole: string;
  targetLabel: string;
  targets: readonly NoticeTarget[];
}): Promise<DispatchNoticeSummary> {
  try {
    const orgs = await input.simDb.select().from(orgUnits);
    const drafts = planUnitNotices({
      orgs,
      targets: input.targets,
      fromUnitId: input.fromUnitId,
      targetLabel: input.targetLabel,
    });
    const created = await createNotices(input.targetDb, input.scope, {
      dispatchId: input.dispatchId,
      incidentId: input.incidentId,
      fromUnitId: input.fromUnitId,
      createdAt: input.createdAt,
      createdByRole: input.createdByRole,
      targetLabel: input.targetLabel,
      drafts,
    });
    const names = new Map(orgs.map((o) => [o.id, o.name]));
    return {
      created,
      recipients: drafts.map((d) => ({ toUnitId: d.toUnitId, toUnitName: names.get(d.toUnitId) ?? d.toUnitId, channel: d.channel })),
    };
  } catch {
    return { created: 0, recipients: [] };
  }
}
