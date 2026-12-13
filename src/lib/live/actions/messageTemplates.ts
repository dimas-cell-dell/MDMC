/**
 * N25-8 - templat teks Kartu Tindakan. Angka tidak pernah diketik di sini: seluruh nilai datang sebagai argumen dari
 * `ImpactAssessment`/registri (AGENTS.md §4.5). Bahasa Koordinasi (bukan Instruksi).
 */
import type { CoordinationKind } from "./actionTypes";
import { DRAFT_MAX } from "./languageLint";
import { formatNumber, formatRange } from "./numberFormat";

/** Format angka dengan pemisah ribuan titik (tanpa bergantung ICU); implementasi di modul daun `numberFormat`. */
export { formatNumber, formatRange };

const OPENING: Record<CoordinationKind, string> = {
  informasi: "Kami sampaikan informasi berikut untuk menjadi perhatian bersama.",
  peringatan: "Kami sampaikan peringatan dini berikut agar dapat menjadi bahan kewaspadaan.",
  permintaan_data: "Mohon bantuan informasi untuk melengkapi data penanganan.",
  tawaran_asistensi: "Sehubungan dengan kejadian ini, kami menawarkan asistensi sesuai kebutuhan dan kapasitas yang tersedia.",
};

export interface DraftInput {
  kind: CoordinationKind;
  counterpart: string;
  incidentLabel: string;
  lines: string[];
}

export function buildDraftMessage(input: DraftInput): string {
  const body = input.lines.map((l) => `- ${l}`).join("\n");
  const text = [
    `Yth. ${input.counterpart},`,
    "",
    `Perihal: ${input.incidentLabel}.`,
    OPENING[input.kind],
    body,
    "",
    "Salam, Pusdalops MDMC. Draf Koordinasi (Internal MDMC (usulan)), bukan Instruksi dan bukan Status Resmi.",
  ]
    .filter((l, i, all) => !(l === "" && all[i - 1] === ""))
    .join("\n");
  return text.length <= DRAFT_MAX ? text : `${text.slice(0, DRAFT_MAX - 1).trimEnd()}…`;
}

/** Penanda angka belum terverifikasi yang disisipkan pada alasan kartu. */
export function unverifiedNote(): string {
  return "Catatan: angka belum terverifikasi; konfirmasikan sebelum dipakai sebagai dasar keputusan.";
}
