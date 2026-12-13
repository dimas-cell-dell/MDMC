/**
 * N21-2 — keterikatan akun pada unit organisasi. Setiap dari 16 peran punya unit bawaan (id `org_units` pada seed:
 * `src/db/seed.ts`). Pengguna disimpan dengan `org_unit_id` agar kartu berikutnya (registri sumber daya `N21-5`,
 * penugasan relawan) dapat memeriksa "unit pemilik" atau "pimpinan induk" tanpa menebak dari teks jabatan.
 */
import type { RoleId } from "./roles";

export const ROLE_DEFAULT_ORG_UNIT: Readonly<Record<RoleId, string>> = {
  admin_pusat: "mdmc_pp",
  operator_pusat: "mdmc_pp",
  pimpinan_pwm: "pwm_diy",
  ketua_mdmc_diy: "mdmc_pwm_diy",
  operator_diy: "mdmc_pwm_diy",
  pimpinan_pdm_sleman: "pdm_sleman",
  pimpinan_pdm_bantul: "pdm_bantul",
  operator_sleman: "mdmc_pdm_sleman",
  operator_bantul: "mdmc_pdm_bantul",
  koordinator_sleman: "mdmc_pdm_sleman",
  logistik_bantul: "mdmc_pdm_bantul",
  pcm_cangkringan: "pcm_cangkringan",
  prm_glagaharjo: "prm_glagaharjo",
  relawan_sleman: "mdmc_pdm_sleman",
  lazismu_diy: "lazismu_pwm_diy",
  medis_pku: "pwm_diy",
};

const ORG_UNIT_ID_PATTERN = /^[a-z0-9_]{2,64}$/;

export function isValidOrgUnitId(value: unknown): value is string {
  return typeof value === "string" && ORG_UNIT_ID_PATTERN.test(value);
}
