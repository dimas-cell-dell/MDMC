/**
 * N21-5 — jenis sumber daya, status, tingkat keyakinan, dan pemetaan ke kunci kapasitas yang dipahami mesin
 * (`capacity_json` unit organisasi). Jenis tanpa pemetaan (`kendaraan`, `logistik`, `tenaga_medis`) hanya informatif:
 * tampil di registri tetapi tidak masuk hitungan kapasitas mesin.
 */
export const RESOURCE_KINDS = [
  "relawan",
  "tim_sar",
  "dokter",
  "perawat",
  "ambulans",
  "perahu",
  "dapur_umum",
  "tenda",
  "alat_berat",
  "kendaraan",
  "logistik",
  "tenaga_medis",
] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export const RESOURCE_STATUSES = ["tersedia", "bertugas", "tidak_tersedia"] as const;
export type ResourceStatus = (typeof RESOURCE_STATUSES)[number];

export const RESOURCE_CONFIDENCE = ["tinggi", "sedang", "rendah"] as const;
export type ResourceConfidence = (typeof RESOURCE_CONFIDENCE)[number];

export const RESOURCE_KIND_LABEL: Record<ResourceKind, string> = {
  relawan: "Relawan",
  tim_sar: "Tim SAR",
  dokter: "Dokter",
  perawat: "Perawat",
  ambulans: "Ambulans",
  perahu: "Perahu karet",
  dapur_umum: "Dapur umum",
  tenda: "Tenda (kapasitas pengungsi)",
  alat_berat: "Alat berat",
  kendaraan: "Kendaraan operasional",
  logistik: "Paket logistik",
  tenaga_medis: "Tenaga medis lain",
};

export const RESOURCE_STATUS_LABEL: Record<ResourceStatus | "unknown", string> = {
  tersedia: "Tersedia",
  bertugas: "Bertugas",
  tidak_tersedia: "Tidak tersedia",
  unknown: "Tidak diketahui (data basi)",
};

/** Kunci `capacity_json` yang dipakai mesin kebutuhan/QRD untuk tiap jenis; `null` = informatif saja. */
export const RESOURCE_CAPACITY_KEY: Record<ResourceKind, string | null> = {
  relawan: "relawan",
  tim_sar: "sar",
  dokter: "dokter",
  perawat: "perawat",
  ambulans: "ambulans",
  perahu: "perahuKaret",
  dapur_umum: "dapurUmum",
  tenda: "kapasitasPengungsi",
  alat_berat: "alatBerat",
  kendaraan: null,
  logistik: null,
  tenaga_medis: null,
};

export const MAX_RESOURCE_QTY = 1_000_000;

export function isResourceKind(value: unknown): value is ResourceKind {
  return typeof value === "string" && (RESOURCE_KINDS as readonly string[]).includes(value);
}
export function isResourceStatus(value: unknown): value is ResourceStatus {
  return typeof value === "string" && (RESOURCE_STATUSES as readonly string[]).includes(value);
}
export function isResourceConfidence(value: unknown): value is ResourceConfidence {
  return typeof value === "string" && (RESOURCE_CONFIDENCE as readonly string[]).includes(value);
}
