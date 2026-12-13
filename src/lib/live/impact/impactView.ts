/**
 * N25-9 - model tampilan Panel Penilaian Dampak Live (murni, aman dipakai di klien). Seluruh angka berasal dari
 * `ImpactAssessment`; tidak ada angka diketik di sini. Chip basis memakai gaya yang SENGAJA berbeda dari palet Tingkat
 * Siaga (AGENTS.md §4.9) dan selalu disertai teks (tidak hanya warna).
 */
import { valueText } from "./impactHeadline";
import {
  IMPACT_FIELDS,
  type ImpactAssessment,
  type ImpactBasis,
  type ImpactField,
  type ImpactPhase,
  type ImpactValue,
} from "./impactTypes";

export { IMPACT_UNIT_LABEL, liveImpactHeadline, mapImpactSuffix, NO_IMPACT_TEXT, valueText, type LiveHeadline } from "./impactHeadline";

export const IMPACT_FIELD_LABEL: Readonly<Record<ImpactField, string>> = {
  rtTerdampak: "RT terdampak",
  rwTerdampak: "RW terdampak",
  kkTerdampak: "KK terdampak",
  jiwaTerdampak: "Jiwa terdampak",
  rumahTerdampak: "Rumah terdampak",
  rumahTerendam: "Rumah terendam",
  rumahRusak: "Rumah rusak",
  rumahRusakRingan: "Rumah rusak ringan",
  rumahRusakSedang: "Rumah rusak sedang",
  rumahRusakBerat: "Rumah rusak berat",
  rumahHanyut: "Rumah hanyut",
  mengungsiKk: "KK mengungsi",
  mengungsiJiwa: "Jiwa mengungsi",
  meninggal: "Meninggal",
  lukaLuka: "Luka-luka",
  hilang: "Hilang",
  desaTerdampak: "Desa terdampak",
  dusunTerdampak: "Dusun terdampak",
  kecamatanTerdampak: "Kecamatan terdampak",
  tinggiAirCm: "Tinggi air",
  fasumRusak: "Fasilitas umum rusak",
  lahanHa: "Lahan terdampak",
};


export interface BasisMeta {
  label: ImpactBasis;
  icon: string;
  description: string;
  className: string;
}

export const BASIS_META: Readonly<Record<ImpactBasis, BasisMeta>> = {
  RESMI: { label: "RESMI", icon: "◆", description: "Angka dari sumber resmi (umpan otoritas atau impor manusia berwenang)", className: "border-2 border-emerald-900 bg-white text-emerald-950 font-bold" },
  DILAPORKAN: { label: "DILAPORKAN", icon: "●", description: "Angka dilaporkan sumber (media/relawan), belum tentu terverifikasi", className: "border border-sky-700 bg-sky-50 text-sky-900 font-semibold" },
  TURUNAN: { label: "TURUNAN", icon: "ƒ", description: "Angka dihitung dari angka lain dengan rumus dan asumsi berlabel", className: "border border-dashed border-violet-700 bg-violet-50 text-violet-900 font-semibold" },
  MODEL: { label: "MODEL", icon: "≈", description: "Keluaran model, bukan pengamatan atau laporan", className: "border border-dotted border-slate-500 bg-slate-100 text-slate-800 italic" },
  TIDAK_ADA: { label: "TIDAK_ADA", icon: "–", description: "Belum ada angka", className: "border border-slate-300 bg-white text-slate-600" },
};

export const PHASE_META: Readonly<Record<ImpactPhase, { icon: string; label: string }>> = {
  MENINGKAT: { icon: "↗", label: "Meningkat" },
  PUNCAK: { icon: "▲", label: "Puncak" },
  SURUT: { icon: "↘", label: "Surut" },
  PULIH: { icon: "✓", label: "Pulih" },
  TAK_DIKETAHUI: { icon: "?", label: "Fase belum diketahui" },
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** "per 13 Des 13.20 WIB" (UTC+7), dari waktu-berlaku sumber. */
export function formatAsOfShort(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "waktu tidak diketahui";
  const d = new Date(ms + 7 * 3_600_000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `per ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${hh}.${mm} WIB`;
}


export interface ImpactRow {
  field: ImpactField;
  label: string;
  valueText: string;
  basis: ImpactBasis;
  basisLabel: string;
  basisIcon: string;
  basisClassName: string;
  basisDescription: string;
  confidencePct: number;
  sources: Array<{ name: string; url: string | null }>;
  asOfText: string;
  phase: ImpactPhase;
  phaseText: string;
  /** "32 RT → 28 RT" bila puncak berbeda dari sekarang. */
  peakText: string | null;
  derivation: string | null;
  conflictNote: string | null;
  verificationText: string | null;
  uncertaintyDrivers: string[];
}

export function buildImpactRows(assessment: ImpactAssessment): ImpactRow[] {
  const rows: ImpactRow[] = [];
  for (const field of IMPACT_FIELDS) {
    const v = assessment.fields[field];
    if (!v || v.basis === "TIDAK_ADA") continue;
    const peak = assessment.peaks?.[field];
    const conflict = assessment.conflicts.find((c) => c.field === field);
    const meta = BASIS_META[v.basis];
    const derived = v.basis === "TURUNAN" || v.basis === "MODEL";
    const derivedFrom = (v.derivedFrom ?? []).map((f) => IMPACT_FIELD_LABEL[f as ImpactField] ?? f);
    rows.push({
      field,
      label: IMPACT_FIELD_LABEL[field],
      valueText: valueText(v),
      basis: v.basis,
      basisLabel: meta.label,
      basisIcon: meta.icon,
      basisClassName: meta.className,
      basisDescription: meta.description,
      confidencePct: Math.round(v.confidence * 100),
      sources: v.evidence.slice(0, 3).map((e) => ({ name: e.sourceName, url: e.url ?? null })),
      asOfText: formatAsOfShort(v.asOf),
      phase: v.phase,
      phaseText: `${PHASE_META[v.phase].icon} ${PHASE_META[v.phase].label}`,
      peakText: peak && (peak.min !== v.min || peak.max !== v.max) ? `${valueText(peak)} → ${valueText(v)}` : null,
      derivation: derived ? [v.assumption ?? "turunan berlabel", derivedFrom.length ? `(dari: ${derivedFrom.join(", ")})` : ""].filter(Boolean).join(" ") : null,
      conflictNote: conflict ? conflict.note : null,
      verificationText: v.verification ? `${v.verification.status === "DIKOREKSI" ? "Dikoreksi" : "Disetujui"} koordinator MDMC (Internal MDMC (usulan))` : null,
      uncertaintyDrivers: v.uncertaintyDrivers ?? [],
    });
  }
  return rows;
}

/** Kolom Status Resmi dipisah mutlak: tidak pernah diisi dari penilaian internal. */
export function officialColumnNote(): string {
  return "Tidak ada Status Resmi dari BMKG/PVMBG/BNPB/BPBD yang tercatat untuk angka dampak ini. Penilaian di samping adalah usulan internal MDMC.";
}

export interface ImpactCitation {
  field: ImpactField;
  label: string;
  valueText: string;
  basis: ImpactBasis;
  basisLabel: string;
  confidencePct: number;
  sourceName: string;
  asOfText: string;
  /** Satu kalimat yang selalu menyebut bidang, angka, dasar, keyakinan, sumber, dan waktu. */
  line: string;
}

/** Bidang kunci yang dikutip Briefing/Tanya Data/SITREP. */
export const KEY_CITATION_FIELDS: readonly ImpactField[] = ["jiwaTerdampak", "mengungsiJiwa", "meninggal", "tinggiAirCm"];

/**
 * N25-9: kutipan bidang dampak untuk teks (Briefing, Tanya Data, SITREP). Tiap kutipan menyebut bidang + sumber; bidang
 * `TIDAK_ADA` tidak pernah dikutip (tidak ada angka nol palsu).
 */
export function impactCitations(assessment: ImpactAssessment | undefined, fields: readonly ImpactField[] = KEY_CITATION_FIELDS): ImpactCitation[] {
  if (!assessment) return [];
  const out: ImpactCitation[] = [];
  for (const field of fields) {
    const v = assessment.fields[field];
    if (!v || v.basis === "TIDAK_ADA") continue;
    const sourceName = v.evidence[0]?.sourceName ?? "sumber tidak tercatat";
    const label = IMPACT_FIELD_LABEL[field];
    const text = valueText(v);
    const basisLabel = BASIS_META[v.basis].label;
    const confidencePct = Math.round(v.confidence * 100);
    const asOfText = formatAsOfShort(v.asOf);
    out.push({
      field,
      label,
      valueText: text,
      basis: v.basis,
      basisLabel,
      confidencePct,
      sourceName,
      asOfText,
      line: `${label} ${text} (${basisLabel}, keyakinan ${confidencePct}%; sumber ${sourceName}; ${asOfText})`,
    });
  }
  return out;
}
