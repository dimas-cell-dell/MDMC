/**
 * N25-6 - tipe data paparan wilayah (prompt N25 §3.8.1). Modul daun: tanpa fs.
 *
 * Data paparan berasal dari berkas publik yang diletakkan pemilik (BPS/Kemendagri/pemda); agen tidak mengarang angka.
 * Nilai ini TIDAK dilabeli SIMULASI: ia data nyata untuk Mode Live (terpisah dari dunia simulasi, aturan #7).
 */
import type { Interval } from "@/lib/live/exposure/intervalMath";

/** Satu kelurahan/desa. */
export interface ExposureUnit {
  /** Kode wilayah `NN.NN.NN.NNNN` (provinsi.kab/kota.kecamatan.desa). */
  kode: string;
  nama: string;
  penduduk: number;
  /** Kepala keluarga / rumah tangga. */
  kk: number;
  rt: number | null;
  rw: number | null;
  luasKm2: number | null;
  rumah: number | null;
}

export interface ExposureCoverageRow {
  kodeProvinsi: string;
  provinsi: string;
  unitDenganData: number;
  totalDesa: number | null;
  /** Persen 0..100 (1 desimal); null bila total tidak diketahui. */
  persen: number | null;
}

export interface ExposureFile {
  versi: 1;
  sumber: string[];
  units: ExposureUnit[];
  coverage: ExposureCoverageRow[];
}

export interface ExposureIndex {
  byRegency: Map<string, ExposureUnit[]>;
  size: number;
}

/** "13.05.01.2001" -> "13.05". */
export function regencyKodeOf(kode: string): string {
  return kode.split(".").slice(0, 2).join(".");
}

/** Konteks wilayah satu insiden. `kelurahanNames` boleh kosong (kelurahan tidak disebut). */
export interface ExposureContext {
  regencyKode: string;
  regencyName: string;
  kelurahanNames: readonly string[];
}

export type ExposureResult =
  | {
      status: "OK";
      min: number;
      max: number;
      /** Batas keyakinan hasil (0..1) menurut tingkat data: kelurahan > kabupaten; rentang lebar rendah. */
      confidenceCap: number;
      /** Aturan hitung yang dapat dibaca manusia. */
      rule: string;
      /** Label sumber paparan, mis. "Data paparan Padang Pariaman (n=5 kelurahan/desa)". */
      sourceLabel: string;
      level: "kelurahan" | "kabupaten";
      uncertaintyDrivers: string[];
    }
  | { status: "TIDAK_ADA"; message: string };

/** Antarmuka yang dibaca turunan §3.5 (disuntikkan oleh pemanggil sisi-server). */
export interface ExposureLookup {
  regencyName: string;
  kkFromRt(rt: Interval): ExposureResult;
  jiwaFromKk(kk: Interval): ExposureResult;
  /** `fraction` = fraksi terdampak terkalibrasi (P25-P75) atau null bila belum terkalibrasi. */
  jiwaFromVillages(fraction: readonly [number, number] | null): ExposureResult;
  hasVillageNames: boolean;
}
