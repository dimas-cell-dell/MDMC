/**
 * N25-8 - tipe inti Kartu Tindakan MDMC (prompt N25 §3.9). Modul daun: tipe + konstanta saja.
 *
 * Tata kelola (AGENTS.md §4): kartu adalah USULAN INTERNAL MDMC. MDMC hanya mengirim Koordinasi (informasi,
 * peringatan, permintaan_data, tawaran_asistensi); Instruksi hanya dari Pimpinan Persyarikatan. PCM/PRM tidak pernah
 * menjadi rekanan langsung (hanya melalui Pimpinan PDM). Angka hanya dari `ImpactAssessment`/registri sumber daya.
 */
import type { ImpactBasis } from "@/lib/live/impact/impactTypes";

export const ACTION_ASPECTS = [
  "VERIFIKASI",
  "DAMPAK",
  "KEBUTUHAN",
  "SUMBER_DAYA",
  "PERINGATAN",
  "KOORDINASI",
  "PEMULIHAN",
  "DATA_KURANG",
  "LAPORAN_WARGA",
  "RAPAT",
] as const;
export type ActionAspect = (typeof ACTION_ASPECTS)[number];

export type ActionPriority = "SEGERA" | "HARI_INI" | "PANTAU";
export const PRIORITY_ORDER: Readonly<Record<ActionPriority, number>> = { SEGERA: 0, HARI_INI: 1, PANTAU: 2 };

/** Empat jenis Koordinasi yang boleh dikirim MDMC + tugas internal (bukan pesan keluar). */
export type CoordinationKind = "informasi" | "peringatan" | "permintaan_data" | "tawaran_asistensi";
export type ActionHowKind = CoordinationKind | "tugas_internal";

export type ActionCardState = "BARU" | "DIKERJAKAN" | "SELESAI" | "DITUNDA";
export const ACTION_CARD_STATES: readonly ActionCardState[] = ["BARU", "DIKERJAKAN", "SELESAI", "DITUNDA"];

export type ActionRuleStatus = "DISAHKAN" | "USULAN" | "TANPA_ATURAN";

export const INTERNAL_BADGE = "Internal MDMC (usulan)" as const;
export const DEMO_RULE_NOTICE = "Belum ada aturan yang disahkan — keputusan ini bersifat demo" as const;
export const DEMO_THRESHOLD_NOTICE = "Ambang demo: belum ditinjau praktisi MDMC (lihat docs/PANDUAN-TINJAUAN-AMBANG.md)" as const;
export const UNVERIFIED_NUMBER_NOTICE = "angka belum terverifikasi" as const;

/** Pesan penolakan baku (AGENTS.md §4.4). */
export const INSTRUCTION_REFUSAL_MESSAGE = "Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)" as const;

export interface ActionFigure {
  field: string;
  valueText: string;
  basis: ImpactBasis | "REGISTRI" | "BERSUMBER" | "ASUMSI";
  asOf: string;
  sourceName: string;
}

export interface ActionWho {
  ownerUnit: string;
  /** Rekanan Koordinasi; TIDAK PERNAH PCM/PRM (jalur Pimpinan PDM). */
  counterpart?: string;
  channel: "KOORDINASI" | "INTERNAL";
}

export interface ActionHow {
  kind: ActionHowKind;
  checklist: string[];
  /** Draf pesan (<= 1500 karakter). Hanya untuk Koordinasi. */
  draftMessage?: string;
}

export interface ActionBasis {
  ruleId: string;
  status: ActionRuleStatus;
  /** Jenis keputusan untuk `<DasarAturan decision=... />`. */
  decision: string;
  /** Ambang yang dipakai (teks), selalu berlabel demo sampai ditinjau praktisi. */
  thresholdNote: string;
  demoThreshold: boolean;
  /** Kode aturan DISAHKAN yang menjadi dasar (diisi penyelesai dari mesin aturan; kosong = demo). */
  approvedRuleCodes?: string[];
}

/** Aksi yang tersedia pada kartu (tombol yang harus berfungsi dan tercatat audit). */
export type ActionAffordance = "salin_draf" | "ground_check" | "kotak_keluar";

export interface ActionCard {
  id: string;
  incidentId: string;
  aspect: ActionAspect;
  priority: ActionPriority;
  /** ISO batas waktu konkret (= waktu data + jam tenggat aturan). */
  dueBy: string;
  headline: string;
  why: { text: string; figures: ActionFigure[] };
  who: ActionWho;
  how: ActionHow;
  /** Data yang belum ada. */
  missing: string[];
  basis: ActionBasis;
  reviewAt: string;
  /** 0..1 dari ImpactAssessment (atau null bila kartu tidak bergantung pada angka). */
  confidence: number | null;
  state: ActionCardState;
  affordances: ActionAffordance[];
  /** true bila kartu bergantung pada angka berbasis TURUNAN/MODEL atau belum terverifikasi. */
  numbersUnconfirmed: boolean;
  /** Selalu "Internal MDMC (usulan)". */
  badge: typeof INTERNAL_BADGE;
  /** Hanya pada kartu A10: usulan Kelas Respons internal (bukan status resmi). */
  proposedResponseClass?: "A" | "B" | "C";
  /** Alasan tunda & penanggung jawab keputusan terakhir (diisi dari penyimpanan, bukan mesin). */
  stateNote?: { by: string; at: string; reasonCode?: string };
}

export interface ActionCardStateRecord {
  cardId: string;
  incidentId: string;
  state: ActionCardState;
  /** Alasan tunda (teks bebas, TIDAK disalin ke audit). */
  reason: string | null;
  byRole: string;
  at: string;
}

/** Aksi manusia pada kartu (rute POST). */
export type ActionCardCommand = "dikerjakan" | "selesai" | "tunda" | "buka_kembali" | "ground_check" | "kotak_keluar";
