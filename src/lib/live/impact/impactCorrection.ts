/**
 * N25-7 - koreksi angka dampak oleh koordinator MDMC (prompt N25 §N25-7). Modul MURNI (tanpa fs/DB/jam).
 *
 * Tata kelola: koreksi menyetujui, mengganti nilai, atau menolak SATU bidang. Nilai sumber tidak pernah dihapus (disimpan
 * sebagai `original` dan tetap menjadi kandidat pembanding). Hasilnya tetap INTERNAL MDMC (usulan): koreksi manusia
 * berjenjang `TERVERIFIKASI`, tidak pernah `RESMI` (basis `RESMI` hanya dari umpan terstruktur/impor berwenang), dan tidak
 * menerbitkan Instruksi.
 */
import {
  IMPACT_FIELDS,
  IMPACT_FIELD_UNIT,
  type ImpactCandidate,
  type ImpactCorrection,
  type ImpactCorrectionAction,
  type ImpactCorrectionView,
  type ImpactField,
  type ImpactValue,
} from "@/lib/live/impact/impactTypes";

export const CORRECTION_REASON_MIN = 5;
export const CORRECTION_REASON_MAX = 400;
/** Keyakinan minimum nilai yang disetujui/dikoreksi koordinator (tetap di bawah angka resmi). */
export const VERIFIED_MIN_CONFIDENCE = 0.85;
export const VERIFIED_SOURCE_NAME = "Koordinator MDMC";

/** Deretan 9+ angka (telepon/rekening) tidak boleh masuk alasan (aturan #8; alasan tampil kepada petugas lain). */
const LONG_DIGIT_RUN = /\d(?:[\s.-]?\d){8,}/;
const MAX_VALUE = 100_000_000;

export interface CorrectionRequest {
  field: ImpactField;
  action: ImpactCorrectionAction;
  min?: number;
  max?: number;
  reason: string;
}

export type CorrectionVerdict = { ok: true } | { ok: false; message: string };

const INTEGER_FIELDS: ReadonlySet<ImpactField> = new Set(IMPACT_FIELDS.filter((field) => IMPACT_FIELD_UNIT[field] !== "ha"));

/**
 * Aturan tak-bergantung-HTTP. `current` = nilai penilaian terkini untuk bidang itu (dari snapshot tersimpan), bila ada.
 */
export function validateCorrectionRequest(request: CorrectionRequest, current: ImpactValue | undefined): CorrectionVerdict {
  const reason = request.reason.trim();
  if (reason.length < CORRECTION_REASON_MIN) return { ok: false, message: `Alasan wajib diisi (minimal ${CORRECTION_REASON_MIN} karakter).` };
  if (reason.length > CORRECTION_REASON_MAX) return { ok: false, message: `Alasan terlalu panjang (maksimal ${CORRECTION_REASON_MAX} karakter).` };
  if (LONG_DIGIT_RUN.test(reason)) {
    return { ok: false, message: "Alasan tidak boleh memuat deretan angka panjang (nomor telepon/rekening); tulis ringkasan tanpa data pribadi." };
  }
  if (current?.basis === "RESMI") {
    return { ok: false, message: "Angka RESMI (umpan otoritas atau impor berwenang) tidak dapat disetujui, dikoreksi, atau ditolak dari sini." };
  }
  if (request.action === "koreksi") {
    const { min, max } = request;
    if (typeof min !== "number" || typeof max !== "number" || !Number.isFinite(min) || !Number.isFinite(max)) {
      return { ok: false, message: "Koreksi memerlukan nilai min dan max (angka)." };
    }
    if (min < 0 || max < min || max > MAX_VALUE) return { ok: false, message: "Rentang koreksi tidak valid (0 <= min <= max)." };
    if (INTEGER_FIELDS.has(request.field) && (!Number.isInteger(min) || !Number.isInteger(max))) {
      return { ok: false, message: "Bidang ini harus bilangan bulat." };
    }
    return { ok: true };
  }
  if (!current) return { ok: false, message: "Belum ada angka pada bidang ini untuk disetujui/ditolak." };
  if (request.action === "setujui" && current.basis !== "DILAPORKAN") {
    return { ok: false, message: "Hanya angka DILAPORKAN yang dapat disetujui; angka TURUNAN/MODEL dikoreksi dengan nilai." };
  }
  return { ok: true };
}

/** Koreksi terbaru per bidang yang berlaku (waktu, lalu id sebagai pemutus seri). */
export function latestCorrectionPerField(corrections: readonly ImpactCorrection[]): Map<ImpactField, ImpactCorrection> {
  const ordered = [...corrections].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const latest = new Map<ImpactField, ImpactCorrection>();
  for (const correction of ordered) latest.set(correction.field, correction);
  return latest;
}

/**
 * Menerapkan koreksi pada kandidat sumber SEBELUM fusi: `tolak` menyingkirkan angka yang sama dari semua sumber (angka
 * BARU yang berbeda tetap masuk); `setujui`/`koreksi` menambah satu kandidat tingkat TERVERIFIKASI (di atas media, di
 * bawah RESMI) sehingga fusi memenangkannya sambil tetap menyimpan nilai media sebagai pembanding.
 */
export function applyCorrectionsToCandidates(
  candidates: readonly ImpactCandidate[],
  corrections: readonly ImpactCorrection[]
): ImpactCandidate[] {
  const latest = latestCorrectionPerField(corrections);
  if (latest.size === 0) return [...candidates];
  const kept = candidates.filter((candidate) => {
    const correction = latest.get(candidate.field);
    if (!correction || correction.action !== "tolak" || !correction.original) return true;
    return !(candidate.min === correction.original.min && candidate.max === correction.original.max);
  });
  for (const [field, correction] of latest) {
    if (correction.action === "tolak") continue;
    const min = correction.action === "koreksi" ? correction.min : correction.original?.min;
    const max = correction.action === "koreksi" ? correction.max : correction.original?.max;
    if (min === null || max === null || min === undefined || max === undefined) continue;
    kept.push({
      field,
      min,
      max,
      unit: IMPACT_FIELD_UNIT[field],
      sourceTier: "TERVERIFIKASI",
      sourceId: `mdmc-koreksi:${field}`,
      sourceName: VERIFIED_SOURCE_NAME,
      asOf: correction.at,
      phase: correction.original?.phase ?? "TAK_DIKETAHUI",
      scope: null,
      qualifier: min === max ? "pasti" : "rentang",
      explicitness: 1,
      reliability: 1,
      span: `${correction.action === "koreksi" ? "dikoreksi" : "disetujui"} koordinator MDMC`,
    });
  }
  return kept;
}

/** Menandai nilai akhir yang disetujui/dikoreksi (kecuali bila data RESMI kemudian menang) dan menaikkan keyakinan. */
export function annotateVerification(
  fields: Partial<Record<ImpactField, ImpactValue>>,
  corrections: readonly ImpactCorrection[]
): void {
  for (const [field, correction] of latestCorrectionPerField(corrections)) {
    if (correction.action === "tolak") continue;
    const value = fields[field];
    if (!value || value.basis === "RESMI") continue;
    value.verification = {
      status: correction.action === "koreksi" ? "DIKOREKSI" : "DISETUJUI",
      byRole: correction.actorRole,
      at: correction.at,
      original: correction.original,
    };
    value.confidence = Math.max(value.confidence, VERIFIED_MIN_CONFIDENCE);
  }
}

/** Menyingkirkan nilai TURUNAN/MODEL yang ditolak koordinator (tidak ada kandidat mentah yang dapat disaring). */
export function dropRejectedDerived(
  derived: Partial<Record<ImpactField, ImpactValue>>,
  corrections: readonly ImpactCorrection[]
): void {
  for (const [field, correction] of latestCorrectionPerField(corrections)) {
    const value = derived[field];
    if (correction.action !== "tolak" || !value || !correction.original) continue;
    if (value.min === correction.original.min && value.max === correction.original.max) delete derived[field];
  }
}

export function correctionViews(corrections: readonly ImpactCorrection[]): ImpactCorrectionView[] {
  return [...corrections]
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1))
    .slice(-30)
    .map((correction) => ({
      field: correction.field,
      action: correction.action,
      min: correction.min,
      max: correction.max,
      actorRole: correction.actorRole,
      at: correction.at,
      original: correction.original,
    }));
}

export const CORRECTION_LABEL = "Internal MDMC (usulan)";
