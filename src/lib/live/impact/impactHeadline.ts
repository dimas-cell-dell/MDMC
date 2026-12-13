/**
 * N25-9 - teks ringkas dampak untuk daftar/penanda peta/beranda. Modul daun KECIL (tanpa mesin kartu, tanpa label bidang)
 * agar beranda tidak menarik kode panel dampak (anggaran JS beranda, I-18). impactView.ts mengekspor ulang isinya.
 */
import { formatNumber, formatRange } from "@/lib/live/actions/numberFormat";
import type { ImpactAssessment, ImpactBasis, ImpactValue } from "./impactTypes";

export const IMPACT_UNIT_LABEL: Readonly<Record<string, string>> = {
  rt: "RT", rw: "RW", kk: "KK", jiwa: "jiwa", rumah: "rumah", desa: "desa", dusun: "dusun", kecamatan: "kecamatan", cm: "cm", unit: "unit", ha: "ha",
};

/** "70–120 cm": rentang + satuan tetap bidang (satu satuan per bidang). */
export function valueText(v: Pick<ImpactValue, "min" | "max" | "unit">): string {
  return `${formatRange(v.min, v.max)} ${IMPACT_UNIT_LABEL[v.unit] ?? v.unit}`;
}

export const NO_IMPACT_TEXT = "Belum ada angka dampak";

export interface LiveHeadline {
  text: string;
  hasNumber: boolean;
  basis: ImpactBasis | null;
  confidencePct: number | null;
}

/**
 * Teks ringkas dampak untuk kartu/penanda/laci. Live: dari `ImpactAssessment.headline` (tanpa angka nol palsu);
 * Simulasi: angka mesin simulasi apa adanya.
 */
export function liveImpactHeadline(incident: {
  mode: "live" | "simulation";
  impactAssessment?: ImpactAssessment;
  affected: number;
  displaced: number;
  estimationLabel?: string;
}): LiveHeadline {
  if (incident.mode !== "live") {
    return { text: `${formatNumber(incident.affected)} jiwa terdampak (SIMULASI)`, hasNumber: true, basis: null, confidencePct: null };
  }
  const a = incident.impactAssessment;
  if (!a) {
    // Tanpa penilaian: hanya estimasi MODEL lama (mis. gempa/ShakeMap) yang boleh tampil, selalu berlabel model.
    if (incident.affected > 0) {
      const label = incident.estimationLabel ? `${incident.estimationLabel}: ` : "Estimasi model (bukan laporan): ";
      return { text: `${label}${formatNumber(incident.affected)} jiwa`, hasNumber: true, basis: "MODEL", confidencePct: null };
    }
    return { text: NO_IMPACT_TEXT, hasNumber: false, basis: null, confidencePct: null };
  }
  const jiwa = a.fields.jiwaTerdampak;
  return {
    text: a.headline.label,
    hasNumber: a.headline.basis !== "TIDAK_ADA",
    basis: a.headline.basis,
    confidencePct: jiwa ? Math.round(jiwa.confidence * 100) : null,
  };
}

/** Akhiran label penanda peta: Live memakai headline penilaian (bukan `affected` generik), Simulasi apa adanya. */
export function mapImpactSuffix(incident: Parameters<typeof liveImpactHeadline>[0]): string {
  if (incident.mode === "live") return liveImpactHeadline(incident).text;
  return `${formatNumber(incident.affected)} jiwa`;
}
