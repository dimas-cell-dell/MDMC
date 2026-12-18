/**
 * Perencana penerima notifikasi pengerahan QRD (murni, tanpa DB/jam).
 *
 * Aturan domain (AGENTS.md §4.4):
 *  - MDMC hanya mengirim KOORDINASI; bahasa notifikasi tidak memakai kata Instruksi/perintah.
 *  - PCM dan PRM TIDAK PERNAH dihubungi langsung oleh MDMC. Unit target yang terkait cabang/ranting dialihkan ke tembusan
 *    Pimpinan induk di tingkat daerah, yang dapat meneruskannya lewat Jalur Pimpinan (PDM -> PCM -> PRM).
 *  - Setiap unit MDMC yang dikerahkan juga memberi tembusan kepada Pimpinan setingkat (sepengetahuan pimpinan setingkat;
 *    Qaidah UPP Ps. 7(2)).
 */
export type NoticeChannel = "koordinasi" | "tembusan_pimpinan" | "jalur_pimpinan";

export interface NoticeOrg {
  id: string;
  name: string;
  level: string;
  orgType: string;
  parentId: string | null;
}

export interface NoticeTarget {
  unitId: string;
  linkedOrgUnitId: string;
  name: string;
}

export interface NoticeDraft {
  toUnitId: string;
  channel: NoticeChannel;
  title: string;
  body: string;
}

export const NOTICE_LABEL = "Internal MDMC (usulan)";

const DIRECT_LEVELS: ReadonlySet<string> = new Set(["pusat", "wilayah", "daerah"]);

function isBranchLevel(org: NoticeOrg): boolean {
  return org.level === "cabang" || org.level === "ranting";
}

/** Pimpinan tingkat daerah terdekat di atas unit (untuk mengalihkan cabang/ranting ke Jalur Pimpinan). */
function nearestDirectPimpinan(orgMap: ReadonlyMap<string, NoticeOrg>, start: NoticeOrg): NoticeOrg | null {
  let current: NoticeOrg | undefined = start;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    if (current.orgType === "pimpinan" && DIRECT_LEVELS.has(current.level)) return current;
    current = current.parentId ? orgMap.get(current.parentId) : undefined;
  }
  return null;
}

export function planUnitNotices(input: {
  orgs: readonly NoticeOrg[];
  targets: readonly NoticeTarget[];
  fromUnitId: string;
  targetLabel: string;
}): NoticeDraft[] {
  const orgMap = new Map(input.orgs.map((o) => [o.id, o]));
  const from = orgMap.get(input.fromUnitId);
  const fromName = from?.name ?? input.fromUnitId;
  const label = input.targetLabel.trim() || "lokasi kejadian";

  const resolved = new Map<string, NoticeOrg>();
  const unitNamesByOrg = new Map<string, string[]>();
  for (const target of input.targets) {
    for (const id of new Set([target.unitId, target.linkedOrgUnitId])) {
      const org = orgMap.get(id);
      if (!org) continue;
      resolved.set(org.id, org);
      const names = unitNamesByOrg.get(org.id) ?? [];
      if (!names.includes(target.name)) names.push(target.name);
      unitNamesByOrg.set(org.id, names);
    }
  }

  const drafts = new Map<string, NoticeDraft>();
  const add = (draft: NoticeDraft): void => {
    if (draft.toUnitId === input.fromUnitId) return;
    const key = `${draft.channel}:${draft.toUnitId}`;
    if (!drafts.has(key)) drafts.set(key, draft);
  };

  for (const org of [...resolved.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    if (isBranchLevel(org)) {
      const parent = nearestDirectPimpinan(orgMap, org);
      if (parent) {
        add({
          toUnitId: parent.id,
          channel: "tembusan_pimpinan",
          title: `Tembusan pengerahan QRD: ${label}`,
          body: `${fromName} mengerahkan unit ke ${label}. Wilayah ${org.name} (${org.level}) terkait pengerahan ini. MDMC tidak menghubungi PCM/PRM secara langsung; bila perlu menjangkau ${org.name}, Pimpinan dapat meneruskan pemberitahuan lewat Jalur Pimpinan (PDM → PCM → PRM).`,
        });
      }
      continue;
    }
    if (org.orgType === "pimpinan") {
      add({
        toUnitId: org.id,
        channel: "tembusan_pimpinan",
        title: `Tembusan pengerahan QRD: ${label}`,
        body: `${fromName} mengerahkan unit ke ${label}. Pemberitahuan ini untuk sepengetahuan Pimpinan; penerusan ke PCM/PRM lewat Jalur Pimpinan.`,
      });
      continue;
    }
    // Unit lembaga/ortom pada tingkat pusat, wilayah, atau daerah: Koordinasi langsung.
    add({
      toUnitId: org.id,
      channel: "koordinasi",
      title: `Koordinasi pengerahan QRD: ${label}`,
      body: `${fromName} mengerahkan unit ke ${label}; ${org.name} termasuk unit yang diminta bersiap (${(unitNamesByOrg.get(org.id) ?? [org.name]).join(", ")}). Mohon konfirmasi kesiapan dan kabari bila ada kendala. Ini Koordinasi lembaga, bukan Instruksi Pimpinan.`,
    });
    // Tembusan kepada Pimpinan induk setingkat.
    const parent = org.parentId ? orgMap.get(org.parentId) : undefined;
    if (parent && parent.orgType === "pimpinan") {
      add({
        toUnitId: parent.id,
        channel: "tembusan_pimpinan",
        title: `Tembusan pengerahan QRD: ${label}`,
        body: `${fromName} mengerahkan ${org.name} ke ${label}. Pemberitahuan ini untuk sepengetahuan Pimpinan setingkat. Bila wilayah PCM/PRM perlu dijangkau, Pimpinan dapat meneruskannya lewat Jalur Pimpinan (PDM → PCM → PRM).`,
      });
    }
  }

  return [...drafts.values()];
}

/** Anak langsung bertipe pimpinan: tujuan penerusan lewat Jalur Pimpinan. */
export function forwardableChildren(orgs: readonly NoticeOrg[], unitId: string): NoticeOrg[] {
  return orgs.filter((o) => o.parentId === unitId && o.orgType === "pimpinan").sort((a, b) => a.id.localeCompare(b.id));
}

export function buildForwardDraft(input: { fromOrg: NoticeOrg; toOrg: NoticeOrg; targetLabel: string }): NoticeDraft {
  return {
    toUnitId: input.toOrg.id,
    channel: "jalur_pimpinan",
    title: `Pemberitahuan Pimpinan: pengerahan QRD ${input.targetLabel}`,
    body: `${input.fromOrg.name} meneruskan pemberitahuan lewat Jalur Pimpinan: unit MDMC dikerahkan ke ${input.targetLabel}. Mohon dicermati dan dikoordinasikan dengan MDMC setempat. Ini pemberitahuan, bukan Instruksi Persyarikatan.`,
  };
}
