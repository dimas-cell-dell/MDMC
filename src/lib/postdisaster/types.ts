/**
 * N22-2 — fase pascabencana: Kaji Ulang Pascakejadian (AAR), rehabilitasi-rekonstruksi, dan arsip. Dua himpunan tabel
 * terpisah (Aturan §4.7): `sim_*` di simDb untuk Mode Simulasi dan `live_*` di opsDb untuk Mode Live.
 */
export type PostDisasterMode = "live" | "simulation";

export const RECOVERY_CATEGORIES = ["hunian", "sanitasi", "sekolah", "fasilitas_ibadah", "mata_pencaharian"] as const;
export type RecoveryCategory = (typeof RECOVERY_CATEGORIES)[number];

export const RECOVERY_CATEGORY_LABEL: Record<RecoveryCategory, string> = {
  hunian: "Hunian",
  sanitasi: "Sanitasi & air bersih",
  sekolah: "Sekolah",
  fasilitas_ibadah: "Fasilitas ibadah",
  mata_pencaharian: "Mata pencaharian",
};

export const RECOVERY_STATUSES = ["rencana", "berjalan", "selesai"] as const;
export type RecoveryStatus = (typeof RECOVERY_STATUSES)[number];

export const RECOVERY_STATUS_LABEL: Record<RecoveryStatus, string> = {
  rencana: "Direncanakan",
  berjalan: "Berjalan",
  selesai: "Selesai",
};

export const MAX_RECOVERY_COST_IDR = 1_000_000_000_000;
export const MAX_AAR_ACTIONS = 30;
export const MAX_TEXT_LENGTH = 2000;

export interface AarAction {
  id: string;
  text: string;
  /** Jabatan penanggung jawab (BUKAN nama orang). */
  ownerTitle: string;
  /** Label unit penerima pengingat (opsional; dicocokkan dengan unit penerima notifikasi). */
  ownerUnit: string | null;
  /** Tenggat `YYYY-MM-DD`. */
  dueDate: string;
  done: boolean;
}

export interface AarRecord {
  incidentId: string;
  incidentTitle: string;
  hazard: string;
  /** ISO waktu penutupan (jam dunia pada Simulasi, waktu nyata pada Live). */
  closedAt: string;
  planned: string;
  happened: string;
  gap: string;
  cause: string;
  actions: AarAction[];
  updatedByRole: string;
  updatedAt: string;
}

export interface RecoveryItem {
  id: string;
  incidentId: string;
  category: RecoveryCategory;
  description: string;
  status: RecoveryStatus;
  /** Perkiraan biaya (rupiah); `null` = belum diperkirakan (bukan 0). */
  estimatedCostIdr: number | null;
  /** Rujukan ke Lazismu (mis. program pemulihan), teks bebas tanpa nomor rekening. */
  lazismuReference: string | null;
  updatedByRole: string;
  updatedAt: string;
}

export function isRecoveryCategory(value: unknown): value is RecoveryCategory {
  return typeof value === "string" && (RECOVERY_CATEGORIES as readonly string[]).includes(value);
}

export function isRecoveryStatus(value: unknown): value is RecoveryStatus {
  return typeof value === "string" && (RECOVERY_STATUSES as readonly string[]).includes(value);
}