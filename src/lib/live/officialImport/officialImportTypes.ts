/**
 * N25-10 - tipe + konstanta ringan (daun) impor laporan resmi; aman diimpor komponen klien (tanpa node:crypto/gazetteer).
 */
import type { ImpactField } from "@/lib/live/impact/impactTypes";
import type { HazardType } from "@/lib/types/incident";

export type OfficialRowStatus = "USULAN" | "DISAHKAN" | "DITOLAK";

export const OFFICIAL_RATIFY_BANNER = "Pengesahan demo, bukan pengesahan resmi MDMC";
export const OFFICIAL_MANUAL_NOTICE =
  "Input manual oleh manusia berwenang dari laporan resmi BNPB/BPBD yang ditempel; bukan umpan otomatis. Angka dampak berbasis RESMI ini bukan Status Resmi (Tingkat Siaga) dan tidak mengubah status resmi apa pun.";

export interface OfficialImportRow {
  id: string;
  batchId: string;
  rowIndex: number;
  status: OfficialRowStatus;
  /** Bahaya utama (kosong bila tak dikenali; wajib diisi/dikoreksi sebelum disahkan). */
  hazard: HazardType | "";
  hazards: HazardType[];
  province: string | null;
  regency: string;
  sourceLabel: string;
  docTitle: string | null;
  publisher: string | null;
  /** YYYY-MM-DD. */
  docDate: string | null;
  period: string | null;
  values: Partial<Record<ImpactField, number>>;
  rawLine: string;
  warnings: string[];
  incidentId: string | null;
  createdIncident: boolean;
  decidedByRole: string | null;
  decidedAt: string | null;
  createdAt: string;
}

