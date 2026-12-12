/**
 * Jejak Data (N19-4, G17): satu laporan lapangan menyeberangi banyak modul.
 *
 * Setiap simpul adalah SATU baris peristiwa dunia sungguhan (`world_events`) yang tercermin
 * di `audit_logs` (aksi = tipe peristiwa, `entityId = "seq:<n>"`). Simpul hanya muncul bila
 * keduanya ada, sehingga jejak tidak pernah mendahului dunia dan tidak mengarang bukti.
 *
 * Berkas ini murni (tanpa DB/React): spesifikasi simpul + penyusun simpul dari baris mentah.
 * Pembaca DB ada di `src/lib/world/jejak.ts`.
 */
import { isoToHhmm } from "@/lib/time";
import type { TourModulId } from "./index";

export interface JejakSpecEntry {
  /** Tipe peristiwa dunia yang menjadi simpul. */
  readonly type: string;
  readonly modul: TourModulId;
  readonly modulLabel: string;
  /** Kalimat pendek tanpa angka (angka hidup di layar modul, bukan di jejak). */
  readonly label: string;
  /** Pembeda bila tipe yang sama muncul lebih dari sekali (mis. `qrd.run`). */
  readonly payloadEquals?: Readonly<Record<string, string>>;
}

/** Urutan simpul adalah urutan cerita: laporan relawan → … → SITREP. */
export const JEJAK_SPEC: readonly JejakSpecEntry[] = [
  {
    type: "lahar.detected",
    modul: "peta",
    modulLabel: "Peta & Bahaya",
    label: "Lahar dingin terdeteksi di sungai hulu",
  },
  {
    type: "field.report.verified",
    modul: "field",
    modulLabel: "Laporan Lapangan",
    label: "Laporan relawan diverifikasi koordinator",
  },
  {
    type: "asesmen.submitted",
    modul: "asesmen",
    modulLabel: "Asesmen",
    label: "Kaji cepat dikirim dan naik berjenjang",
  },
  {
    type: "impact.computed",
    modul: "dampak",
    modulLabel: "Dampak",
    label: "Dampak dihitung dari zona bahaya",
  },
  {
    type: "needs.computed",
    modul: "kebutuhan",
    modulLabel: "Kebutuhan",
    label: "Kebutuhan relawan dan logistik dihitung",
  },
  {
    type: "kelas.approved",
    modul: "kelas",
    modulLabel: "Kelas Respons",
    label: "Kelas Respons disetujui pimpinan",
  },
  {
    type: "qrd.run",
    modul: "qrd",
    modulLabel: "QRD",
    label: "Unit terdekat dipilih dan dikerahkan",
    payloadEquals: { trigger: "kelas.approved" },
  },
  {
    type: "sitrep.drafted",
    modul: "sitrep",
    modulLabel: "SITREP",
    label: "Laporan situasi SITREP disusun",
  },
];

export const JEJAK_TOTAL = JEJAK_SPEC.length;

/** Baris peristiwa dunia yang dibaca penyusun (payload sudah di-parse). */
export interface JejakEventRow {
  readonly seq: number;
  readonly type: string;
  readonly worldTime: string;
  readonly actorRole: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

/** Baris audit yang dibaca penyusun. */
export interface JejakAuditRow {
  readonly id: number;
  readonly action: string;
  readonly entityId: string;
}

export interface JejakNode {
  /** Nomor simpul 1..`JEJAK_TOTAL` (posisi pada cerita, bukan urutan baris). */
  readonly index: number;
  readonly seq: number;
  readonly auditId: number;
  readonly type: string;
  readonly hhmm: string;
  readonly actorRole: string;
  readonly modul: TourModulId;
  readonly modulLabel: string;
  readonly label: string;
}

function payloadMatches(
  payload: Readonly<Record<string, unknown>>,
  expected: Readonly<Record<string, string>> | undefined
): boolean {
  if (!expected) return true;
  return Object.entries(expected).every(([k, v]) => payload[k] === v);
}

/**
 * Menyusun simpul dari baris mentah. Simpul dibuat hanya bila peristiwa ADA dan baris audit
 * dengan `entityId = seq:<n>` serta aksi yang sama juga ada.
 */
export function buildJejakNodes(
  events: readonly JejakEventRow[],
  audits: readonly JejakAuditRow[]
): JejakNode[] {
  const auditByEntity = new Map<string, JejakAuditRow>();
  for (const audit of audits) {
    if (!auditByEntity.has(audit.entityId)) auditByEntity.set(audit.entityId, audit);
  }
  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  const nodes: JejakNode[] = [];
  JEJAK_SPEC.forEach((spec, i) => {
    const event = ordered.find(
      (e) => e.type === spec.type && payloadMatches(e.payload, spec.payloadEquals)
    );
    if (!event) return;
    const audit = auditByEntity.get(`seq:${event.seq}`);
    if (!audit || audit.action !== event.type) return;
    nodes.push({
      index: i + 1,
      seq: event.seq,
      auditId: audit.id,
      type: event.type,
      hhmm: isoToHhmm(event.worldTime),
      actorRole: event.actorRole,
      modul: spec.modul,
      modulLabel: spec.modulLabel,
      label: spec.label,
    });
  });
  return nodes;
}
