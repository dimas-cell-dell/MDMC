export type RoleId =
  | "admin_pusat"
  | "operator_pusat"
  | "pimpinan_pwm"
  | "ketua_mdmc_diy"
  | "operator_diy"
  | "pimpinan_pdm_sleman"
  | "pimpinan_pdm_bantul"
  | "operator_sleman"
  | "operator_bantul"
  | "koordinator_sleman"
  | "logistik_bantul"
  | "pcm_cangkringan"
  | "prm_glagaharjo"
  | "relawan_sleman"
  | "lazismu_diy"
  | "medis_pku";

export type OrgType = "pimpinan" | "mdmc" | "lazismu" | "aum" | "relawan";

export type OrgTier = "pusat" | "wilayah" | "daerah" | "cabang" | "ranting";

export type Permission =
  | "rule:ratify"
  | "instruksi:issue"
  | "koordinasi:send"
  | "kelas:approve_b"
  | "kelas:approve_c"
  | "qrd:dispatch"
  | "posko:manage"
  | "sitrep:approve"
  | "asesmen:submit"
  | "field:report"
  | "lazismu:manage"
  | "meal:manage"
  | "world:control";

export interface RoleDefinition {
  id: RoleId;
  jabatan: string;
  unit: string;
  orgType: OrgType;
  tier: OrgTier;
  permissions: readonly Permission[];
}

export const INSTRUCTION_FORBIDDEN_MESSAGE =
  "Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)";

export const DEFAULT_ROLE_ID: RoleId = "operator_diy";

export const ALL_ROLES: readonly RoleDefinition[] = [
  {
    id: "admin_pusat",
    jabatan: "Administrator / Pengesah Demo MDMC PP",
    unit: "MDMC PP",
    orgType: "mdmc",
    tier: "pusat",
    permissions: [
      "rule:ratify",
      "koordinasi:send",
      "qrd:dispatch",
      "posko:manage",
      "sitrep:approve",
      "lazismu:manage",
      "meal:manage",
      "world:control",
    ],
  },
  {
    id: "operator_pusat",
    jabatan: "Meja Tanggap Darurat MDMC PP",
    unit: "MDMC PP",
    orgType: "mdmc",
    tier: "pusat",
    permissions: ["koordinasi:send", "qrd:dispatch", "posko:manage", "world:control"],
  },
  {
    id: "pimpinan_pwm",
    jabatan: "Ketua PWM DIY (Demo)",
    unit: "PWM DIY",
    orgType: "pimpinan",
    tier: "wilayah",
    permissions: [
      "rule:ratify",
      "instruksi:issue",
      "kelas:approve_b",
      "posko:manage",
      "sitrep:approve",
      "world:control",
    ],
  },
  {
    id: "ketua_mdmc_diy",
    jabatan: "Ketua MDMC PWM DIY",
    unit: "MDMC PWM DIY",
    orgType: "mdmc",
    tier: "wilayah",
    permissions: [
      "koordinasi:send",
      "qrd:dispatch",
      "posko:manage",
      "sitrep:approve",
      "meal:manage",
      "world:control",
    ],
  },
  {
    id: "operator_diy",
    jabatan: "Operator Pusdalops MDMC DIY",
    unit: "MDMC PWM DIY",
    orgType: "mdmc",
    tier: "wilayah",
    permissions: [
      "koordinasi:send",
      "qrd:dispatch",
      "posko:manage",
      "asesmen:submit",
      "meal:manage",
      "world:control",
    ],
  },
  {
    id: "pimpinan_pdm_sleman",
    jabatan: "Ketua PDM Sleman (Demo)",
    unit: "PDM Sleman",
    orgType: "pimpinan",
    tier: "daerah",
    permissions: ["instruksi:issue", "kelas:approve_c", "posko:manage", "world:control"],
  },
  {
    id: "pimpinan_pdm_bantul",
    jabatan: "Ketua PDM Bantul (Demo)",
    unit: "PDM Bantul",
    orgType: "pimpinan",
    tier: "daerah",
    permissions: ["instruksi:issue", "kelas:approve_c", "posko:manage", "world:control"],
  },
  {
    id: "operator_sleman",
    jabatan: "Operator MDMC PDM Sleman",
    unit: "MDMC PDM Sleman",
    orgType: "mdmc",
    tier: "daerah",
    permissions: [
      "koordinasi:send",
      "qrd:dispatch",
      "posko:manage",
      "asesmen:submit",
      "field:report",
      "meal:manage",
      "world:control",
    ],
  },
  {
    id: "operator_bantul",
    jabatan: "Operator MDMC PDM Bantul",
    unit: "MDMC PDM Bantul",
    orgType: "mdmc",
    tier: "daerah",
    permissions: [
      "koordinasi:send",
      "qrd:dispatch",
      "posko:manage",
      "asesmen:submit",
      "field:report",
      "meal:manage",
      "world:control",
    ],
  },
  {
    id: "koordinator_sleman",
    jabatan: "Koordinator Lapangan MDMC Sleman",
    unit: "MDMC PDM Sleman",
    orgType: "mdmc",
    tier: "daerah",
    permissions: [
      "koordinasi:send",
      "qrd:dispatch",
      "posko:manage",
      "asesmen:submit",
      "field:report",
      "meal:manage",
      "world:control",
    ],
  },
  {
    id: "logistik_bantul",
    jabatan: "Petugas Logistik MDMC Bantul",
    unit: "MDMC PDM Bantul",
    orgType: "mdmc",
    tier: "daerah",
    permissions: ["koordinasi:send", "meal:manage", "world:control"],
  },
  {
    id: "pcm_cangkringan",
    jabatan: "Pengurus PCM Cangkringan",
    unit: "PCM Cangkringan",
    orgType: "pimpinan",
    tier: "cabang",
    permissions: ["instruksi:issue", "field:report", "world:control"],
  },
  {
    id: "prm_glagaharjo",
    jabatan: "Pengurus PRM Glagaharjo",
    unit: "PRM Glagaharjo",
    orgType: "pimpinan",
    tier: "ranting",
    permissions: ["field:report", "world:control"],
  },
  {
    id: "relawan_sleman",
    jabatan: "Relawan MDMC PDM Sleman",
    unit: "MDMC PDM Sleman",
    orgType: "relawan",
    tier: "daerah",
    permissions: ["asesmen:submit", "field:report", "world:control"],
  },
  {
    id: "lazismu_diy",
    jabatan: "Pengurus Lazismu PWM DIY",
    unit: "Lazismu PWM DIY",
    orgType: "lazismu",
    tier: "wilayah",
    permissions: ["lazismu:manage", "world:control"],
  },
  {
    id: "medis_pku",
    jabatan: "Tim DMC RS PKU Muhammadiyah Yogyakarta",
    unit: "AUM Kesehatan",
    orgType: "aum",
    tier: "wilayah",
    permissions: ["asesmen:submit", "field:report", "world:control"],
  },
] as const;

export const ROLE_MAP: Record<RoleId, RoleDefinition> = ALL_ROLES.reduce(
  (acc, role) => {
    acc[role.id] = role;
    return acc;
  },
  {} as Record<RoleId, RoleDefinition>
);

export function isValidRoleId(value: unknown): value is RoleId {
  return typeof value === "string" && value in ROLE_MAP;
}

export function getRoleById(roleId: RoleId): RoleDefinition {
  return ROLE_MAP[roleId];
}
