/**
 * N23-2 - tipe Rapat Harian -> Notulen, Tindak Lanjut, & Koordinasi.
 * Semua butir hasil ekstraksi lahir `USULAN`; hanya klik peran berwenang yang mengubahnya menjadi `DISAHKAN`.
 */
export type MeetingMode = "simulation" | "live";
export type MeetingSource = "skrip" | "tempel" | "dikte";
export type MeetingItemType = "keputusan" | "tindak_lanjut" | "disposisi";
export type MeetingItemStatus = "USULAN" | "DISAHKAN";
/** `instruksi_mdmc`: kalimat memerintahkan unit lain atas nama MDMC; tidak boleh disahkan atau dikirim (AGENTS.md §4.4). */
export type MeetingItemFlag = "instruksi_mdmc";
export type SkipReason = "ambigu" | "nama_orang" | "bukan_butir";

export const MEETING_SOURCES: readonly MeetingSource[] = ["skrip", "tempel", "dikte"];
export const MAX_MEETING_TEXT = 20000;

export const MEETING_ITEM_TYPE_LABEL: Record<MeetingItemType, string> = {
  keputusan: "Keputusan",
  tindak_lanjut: "Tindak lanjut",
  disposisi: "Disposisi",
};

export const SKIP_REASON_LABEL: Record<SkipReason, string> = {
  ambigu: "Ambigu (kata ragu-ragu), tidak dijadikan butir",
  nama_orang: "Memuat dugaan nama orang, dibuang",
  bukan_butir: "Bukan keputusan, tindak lanjut, atau disposisi",
};

export interface ExtractedItem {
  seq: number;
  type: MeetingItemType;
  text: string;
  /** Jabatan penanggung jawab (tindak lanjut); `null` bila bukan tindak lanjut. */
  ownerTitle: string | null;
  /** Label unit (penerima pengingat / tujuan disposisi); `null` bila tidak disebut. */
  ownerUnit: string | null;
  /** `YYYY-MM-DD`; `null` bila tenggat tidak disebut/tidak terbaca. */
  dueDate: string | null;
  flag: MeetingItemFlag | null;
}

export interface SkippedSentence {
  reason: SkipReason;
  excerpt: string;
}

export interface ExtractionResult {
  items: ExtractedItem[];
  skipped: SkippedSentence[];
}

export interface MeetingRecord {
  id: string;
  title: string;
  source: MeetingSource;
  /** Teks mentah rapat TIDAK disimpan (privasi); hanya sidik dan jumlah karakter. */
  textHash: string;
  charCount: number;
  meetingDate: string;
  skippedCount: number;
  createdByRole: string;
  createdAt: string;
}

export interface MeetingItemRecord extends ExtractedItem {
  id: string;
  meetingId: string;
  status: MeetingItemStatus;
  ratifiedByRole: string | null;
  ratifiedAt: string | null;
  done: boolean;
  dispatchedKind: string | null;
  dispatchedAt: string | null;
}

export interface MeetingDto {
  id: string;
  mode: MeetingMode;
  title: string;
  source: MeetingSource;
  meetingDate: string;
  charCount: number;
  skippedCount: number;
  createdByRole: string;
  createdAt: string;
  dataLabel: "SIMULASI" | "LIVE";
  /** Lencana wajib (AGENTS.md §4.1): semua butir adalah usulan internal MDMC, bukan status resmi. */
  mainBadge: "Internal MDMC (usulan)";
  watermark: string;
  items: MeetingItemDto[];
}

export interface MeetingItemDto {
  id: string;
  seq: number;
  type: MeetingItemType;
  typeLabel: string;
  text: string;
  ownerTitle: string | null;
  ownerUnit: string | null;
  dueDate: string | null;
  flag: MeetingItemFlag | null;
  status: MeetingItemStatus;
  ratifiedByRole: string | null;
  ratifiedAt: string | null;
  done: boolean;
  dispatchedKind: string | null;
  dispatchedAt: string | null;
}

export const RATIFY_BANNER = "Pengesahan demo, bukan pengesahan resmi MDMC";
export const MAIN_BADGE = "Internal MDMC (usulan)" as const;
