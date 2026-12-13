/**
 * N25-6 - validator data paparan (prompt N25 §3.8.1): kode wilayah, rentang wajar, KK <= penduduk.
 * Baris yang gagal ditolak DENGAN alasan (dilaporkan skrip), tidak diperbaiki diam-diam.
 */
import type { ExposureUnit } from "@/lib/live/exposure/exposureTypes";

const KODE_DESA_REGEX = /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/;
const MAX_PENDUDUK_DESA = 500_000;
const MIN_JIWA_PER_KK = 1;
const MAX_JIWA_PER_KK = 12;
const MAX_RT_PER_DESA = 5_000;
const MAX_LUAS_KM2 = 100_000;

export function validateExposureUnit(unit: ExposureUnit): string[] {
  const reasons: string[] = [];
  if (!KODE_DESA_REGEX.test(unit.kode)) reasons.push(`kode wilayah "${unit.kode}" tidak berformat NN.NN.NN.NNNN`);
  if (!unit.nama.trim()) reasons.push("nama kosong");
  if (!Number.isInteger(unit.penduduk) || unit.penduduk <= 0 || unit.penduduk > MAX_PENDUDUK_DESA) {
    reasons.push(`penduduk ${unit.penduduk} di luar rentang wajar 1-${MAX_PENDUDUK_DESA}`);
  }
  if (!Number.isInteger(unit.kk) || unit.kk <= 0) reasons.push(`KK ${unit.kk} harus bilangan bulat > 0`);
  if (unit.kk > unit.penduduk) reasons.push(`KK (${unit.kk}) melebihi penduduk (${unit.penduduk})`);
  if (unit.kk > 0 && unit.penduduk > 0) {
    const perKk = unit.penduduk / unit.kk;
    if (perKk < MIN_JIWA_PER_KK || perKk > MAX_JIWA_PER_KK) {
      reasons.push(`rasio jiwa per KK ${Math.round(perKk * 100) / 100} di luar rentang wajar ${MIN_JIWA_PER_KK}-${MAX_JIWA_PER_KK}`);
    }
  }
  if (unit.rt !== null && (!Number.isInteger(unit.rt) || unit.rt < 0 || unit.rt > MAX_RT_PER_DESA)) {
    reasons.push(`jumlah RT ${unit.rt} di luar rentang wajar 0-${MAX_RT_PER_DESA}`);
  }
  if (unit.rw !== null && (!Number.isInteger(unit.rw) || unit.rw < 0 || unit.rw > MAX_RT_PER_DESA)) {
    reasons.push(`jumlah RW ${unit.rw} di luar rentang wajar`);
  }
  if (unit.luasKm2 !== null && !(unit.luasKm2 > 0 && unit.luasKm2 <= MAX_LUAS_KM2)) {
    reasons.push(`luas ${unit.luasKm2} km2 di luar rentang wajar`);
  }
  if (unit.rumah !== null && (!Number.isInteger(unit.rumah) || unit.rumah < 0)) {
    reasons.push(`jumlah rumah ${unit.rumah} tidak valid`);
  }
  return reasons;
}

export interface RejectedExposureUnit {
  kode: string;
  nama: string;
  reasons: string[];
}

export function validateExposureUnits(units: readonly ExposureUnit[]): {
  valid: ExposureUnit[];
  rejected: RejectedExposureUnit[];
} {
  const valid: ExposureUnit[] = [];
  const rejected: RejectedExposureUnit[] = [];
  const seen = new Set<string>();
  for (const unit of units) {
    const reasons = validateExposureUnit(unit);
    if (seen.has(unit.kode)) reasons.push(`kode ${unit.kode} ganda (kemunculan pertama dipakai)`);
    if (reasons.length > 0) {
      rejected.push({ kode: unit.kode, nama: unit.nama, reasons });
      continue;
    }
    seen.add(unit.kode);
    valid.push(unit);
  }
  return { valid, rejected };
}
