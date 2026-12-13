/**
 * N21-4 — templat pesan notifikasi (murni). Bahasa Indonesia, pendek, jenis Koordinasi, tanpa data pribadi.
 * Angka hanya berasal dari parameter pemanggil (Aturan §4.5); parameter hilang/tidak sah ⇒ pesan DITAHAN (`ok:false`),
 * tidak pernah menampilkan `0`/`NaN`/`undefined`. Status/kelas internal selalu berlabel `Internal MDMC (usulan)` dan
 * tidak pernah disalin ke status resmi BMKG/PVMBG/BNPB/BPBD (Aturan §4.1).
 */
import type { CoordinationKind, TemplateId } from "./types";

export const INTERNAL_LABEL = "Internal MDMC (usulan)";

export interface TemplateParams {
  /** N23-2: judul rapat harian (templat `pengingat_tindak_lanjut_rapat`). */
  meetingTitle?: string;
  incidentTitle?: string;
  actionText?: string;
  dueDate?: string;
  regionName?: string;
  hazardLabel?: string;
  deadlineMinutes?: number;
  minutes?: number;
  responseClass?: string;
  unitName?: string;
  hoursSinceUpdate?: number;
  staleHours?: number;
}

export type RenderResult =
  | { ok: true; title: string; body: string; kind: CoordinationKind }
  | { ok: false; error: string };

const TEXT_PATTERN = /^[\p{L}\p{N} .,'()/-]{2,80}$/u;

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!TEXT_PATTERN.test(trimmed)) return null;
  if (/\d{7,}/.test(trimmed)) return null; // bukan nomor telepon/identitas
  return trimmed;
}

function positiveInt(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 100000 ? value : null;
}

export function renderTemplate(templateId: TemplateId, params: TemplateParams): RenderResult {
  const region = text(params.regionName);
  switch (templateId) {
    case "ground_check_ditugaskan": {
      const hazard = text(params.hazardLabel);
      const deadline = positiveInt(params.deadlineMinutes);
      if (!region || !hazard || deadline === null) return { ok: false, error: "Parameter templat ground check tidak lengkap." };
      return {
        ok: true,
        kind: "permintaan_data",
        title: "[Koordinasi MDMC] Permintaan ground check",
        body: `Koordinasi MDMC: mohon bantuan verifikasi lapangan ${hazard} di ${region}, target laporan ${deadline} menit. Isi laporan lewat halaman Lapor Lapangan.`,
      };
    }
    case "eskalasi_merah_30": {
      const hazard = text(params.hazardLabel);
      const minutes = positiveInt(params.minutes);
      if (!region || !hazard || minutes === null) return { ok: false, error: "Parameter templat eskalasi tidak lengkap." };
      return {
        ok: true,
        kind: "peringatan",
        title: "[Koordinasi MDMC] Peringatan kejadian Awas",
        body: `Koordinasi MDMC: kejadian ${hazard} di ${region} berstatus Awas (${INTERNAL_LABEL}) selama ${minutes} menit dan belum ada konfirmasi lapangan atau pengerahan. Mohon informasikan perkembangannya.`,
      };
    }
    case "kelas_respons_berubah": {
      const cls = params.responseClass;
      if (!region || (cls !== "A" && cls !== "B" && cls !== "C")) {
        return { ok: false, error: "Parameter templat kelas respons tidak lengkap." };
      }
      return {
        ok: true,
        kind: "peringatan",
        title: "[Koordinasi MDMC] Usulan Kelas Respons berubah",
        body: `Koordinasi MDMC: Kelas Respons ${cls} (${INTERNAL_LABEL}) diusulkan untuk ${region}. Ini usulan internal, bukan status resmi BMKG/BNPB/BPBD.`,
      };
    }
    case "pengingat_sumber_daya": {
      const unit = text(params.unitName);
      const since = positiveInt(params.hoursSinceUpdate);
      const stale = positiveInt(params.staleHours);
      if (!unit || since === null || stale === null) return { ok: false, error: "Parameter templat pengingat tidak lengkap." };
      return {
        ok: true,
        kind: "permintaan_data",
        title: "[Koordinasi MDMC] Mohon perbarui data sumber daya",
        body: `Koordinasi MDMC: data sumber daya ${unit} terakhir diperbarui ${since} jam lalu. Mohon konfirmasi atau perbarui di halaman Sumber Daya; data lebih dari ${stale} jam dianggap tidak diketahui (unknown) dan tidak dihitung tersedia.`,
      };
    }
    case "pengingat_tindak_lanjut_aar": {
      const incident = text(params.incidentTitle);
      const action = text(params.actionText);
      const due = text(params.dueDate);
      if (!incident || !action || !due) return { ok: false, error: "Parameter templat pengingat tindak lanjut tidak lengkap." };
      return {
        ok: true,
        kind: "informasi",
        title: "[Koordinasi MDMC] Pengingat tindak lanjut AAR",
        body: `Koordinasi MDMC: tindak lanjut "${action.slice(0, 120)}" dari AAR ${incident.slice(0, 80)} melewati tenggat ${due}. Mohon perbarui statusnya di halaman Arsip & Pemulihan.`,
      };
    }
    case "pengingat_tindak_lanjut_rapat": {
      const meeting = text(params.meetingTitle);
      const action = text(params.actionText);
      const due = text(params.dueDate);
      if (!meeting || !action || !due) return { ok: false, error: "Parameter templat pengingat tindak lanjut rapat tidak lengkap." };
      return {
        ok: true,
        kind: "informasi",
        title: "[Koordinasi MDMC] Pengingat tindak lanjut rapat harian",
        body: `Koordinasi MDMC: tindak lanjut "${action.slice(0, 120)}" dari ${meeting.slice(0, 80)} melewati tenggat ${due}. Mohon perbarui statusnya di halaman Rapat Harian.`,
      };
    }
    default:
      return { ok: false, error: "Templat tidak dikenal." };
  }
}
