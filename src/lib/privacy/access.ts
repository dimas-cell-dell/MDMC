/**
 * N21-3 — kendali akses data pribadi (minimisasi): hanya peran berwenang yang melihat nama/kontak/catatan petugas.
 *
 * Berwenang = unit MDMC (orgType `mdmc`) dan Pimpinan Persyarikatan tingkat wilayah/daerah (PWM, PDM) — yang memang
 * menugaskan dan menghubungi petugas. PCM/PRM (jalur Pimpinan di bawahnya), relawan, Lazismu, AUM, pengunjung anonim,
 * dan peran DEMO (header `x-mdis-role`, tanpa sesi login) hanya melihat versi tersamar.
 */
import type { RoleDefinition } from "@/lib/auth/roles";
import {
  buildVerificationRadioScript,
  buildVerificationWhatsappMessage,
  type VerificationAssignmentDto,
} from "@/lib/live/verificationAssignments";

/** Pengganti nama petugas bagi penampil tidak berwenang (dipakai setelah label "Petugas:" pada antarmuka/teks turunan). */
export const PERSONAL_DATA_HIDDEN_LABEL = "(nama disembunyikan)";

export function canViewPersonalData(role: RoleDefinition | null | undefined): boolean {
  if (!role) return false;
  if (role.orgType === "mdmc") return true;
  return role.orgType === "pimpinan" && (role.tier === "wilayah" || role.tier === "daerah");
}

export type PrivacyAwareAssignment = VerificationAssignmentDto & {
  /** `true` bila nama/kontak/catatan disamarkan karena penampil tidak berwenang. */
  personalDataRedacted: boolean;
};

/**
 * Mengembalikan tiket utuh (`canView`) atau versi tersamar: nama diganti label, kontak & catatan dikosongkan, dan
 * teks turunan (WhatsApp/radio) dibangun ulang dari nilai tersamar sehingga tidak ada salinan nama yang tersisa.
 */
export function redactVerificationAssignment(
  dto: VerificationAssignmentDto,
  canView: boolean
): PrivacyAwareAssignment {
  if (canView) return { ...dto, personalDataRedacted: false };
  const base = {
    id: dto.id,
    incidentTitle: dto.incidentTitle,
    regionName: dto.regionName,
    hazardType: dto.hazardType,
    assignedUnit: dto.assignedUnit,
    assigneeName: PERSONAL_DATA_HIDDEN_LABEL,
    deadlineMinutes: dto.deadlineMinutes,
    notes: null,
  };
  return {
    ...dto,
    assigneeName: PERSONAL_DATA_HIDDEN_LABEL,
    assigneeContact: null,
    notes: null,
    whatsappMessage: buildVerificationWhatsappMessage(base, dto.checklist),
    radioScript: buildVerificationRadioScript(base, dto.checklist),
    personalDataRedacted: true,
  };
}
