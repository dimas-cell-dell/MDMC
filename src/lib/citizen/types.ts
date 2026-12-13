/**
 * N23-3 - tipe Laporan Warga (suara & foto -> tiket -> klaster -> penugasan ground check).
 * Laporan warga TIDAK PERNAH otomatis terkonfirmasi: status tetap `BELUM_DIVERIFIKASI`; konfirmasi hanya lewat relawan
 * atau otoritas pada alur ground check N17 (`/field`).
 */
import type { HazardType } from "@/lib/types/incident";

export type CitizenMode = "simulation" | "live";
export type CitizenInputMode = "ketik" | "suara";
export type TicketStatus = "BARU" | "TERKLASTER" | "DITUGASKAN";

export const CITIZEN_VERIFICATION_LABEL = "Belum diverifikasi" as const;
export const CITIZEN_STATUS = "BELUM_DIVERIFIKASI" as const;

/** Ambang klaster (deterministik): jenis bahaya sama, radius, jendela waktu, dan jumlah perangkat berbeda. */
export const CLUSTER_RADIUS_KM = 1.5;
export const CLUSTER_WINDOW_MINUTES = 180;
export const MIN_CLUSTER_DEVICES = 3;
/** Pembatas laju per perangkat dan deteksi duplikat. */
export const RATE_LIMIT_PER_HOUR = 5;
export const DUPLICATE_WINDOW_MINUTES = 30;

export const MAX_DETAIL_LENGTH = 500;
export const MAX_PLACE_LENGTH = 120;
export const MAX_PHOTO_BYTES = 150_000;

export const CITIZEN_HAZARDS: readonly HazardType[] = [
  "banjir",
  "banjir_bandang",
  "lahar_dingin",
  "longsor",
  "gempa",
  "tsunami",
  "likuifaksi",
  "erupsi",
  "cuaca_ekstrem",
  "gelombang_ekstrem",
  "kekeringan",
  "karhutla",
];

export function isCitizenHazard(value: unknown): value is HazardType {
  return typeof value === "string" && (CITIZEN_HAZARDS as readonly string[]).includes(value);
}

export interface CitizenReportRecord {
  id: string;
  clientRef: string;
  hazard: HazardType;
  lat: number | null;
  lng: number | null;
  placeLabel: string;
  kabupaten: string;
  detailText: string;
  inputMode: CitizenInputMode;
  photoB64: string | null;
  /** Foto Simulasi berupa ilustrasi SVG berlabel SIMULASI (tanpa wajah/orang nyata). */
  illustration: boolean;
  contactInfo: string | null;
  deviceHash: string;
  consentAt: string;
  createdAt: string;
  assignmentId: string | null;
}

export interface CitizenCluster {
  id: string;
  hazard: HazardType;
  memberIds: string[];
  reportCount: number;
  deviceCount: number;
  firstAt: string;
  lastAt: string;
  centroid: { lat: number; lng: number } | null;
  placeLabel: string;
  kabupaten: string;
  /** Memenuhi ambang perangkat sehingga memicu penugasan ground check. */
  triggersGroundCheck: boolean;
  assignmentId: string | null;
}

export interface CitizenTicket {
  id: string;
  code: string;
  hazard: HazardType;
  hazardLabel: string;
  kabupaten: string;
  createdAt: string;
  status: TicketStatus;
  verification: typeof CITIZEN_VERIFICATION_LABEL;
  clusterId: string | null;
  inputMode: CitizenInputMode;
  hasPhoto: boolean;
  /** Hanya untuk peran berwenang. */
  detail?: { placeLabel: string; detailText: string; lat: number | null; lng: number | null; hasContact: boolean };
}
