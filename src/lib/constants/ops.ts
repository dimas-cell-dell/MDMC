export const ASSESSMENT_SECTIONS_ORDER = [
  "I",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
  "VIII",
  "IX",
  "X",
] as const;

export type AssessmentSectionKey = (typeof ASSESSMENT_SECTIONS_ORDER)[number];

export const SITREP_WA_MAX_CHARS = 1500 as const;

export interface FictiveBankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  purpose: string;
  dataStatus: "SIMULASI";
}

export const LAZISMU_FICTIVE_ACCOUNTS: readonly FictiveBankAccount[] = [
  {
    id: "acc_bsi_diy",
    bankName: "Bank Syariah Indonesia (SIMULASI)",
    accountNumber: "BSI 7000-0000-2026 (SIMULASI Lazismu DIY)",
    accountHolder: "Lazismu PWM DIY — Rekening Kemanusiaan Bencana (SIMULASI)",
    purpose: "Penghimpunan dana kemanusiaan satu pintu (SE PP No. 02/EDR/I.0/C/2013)",
    dataStatus: "SIMULASI",
  },
  {
    id: "acc_muamalat_diy",
    bankName: "Bank Muamalat Indonesia (SIMULASI)",
    accountNumber: "Muamalat 5000-0000-2026 (SIMULASI Lazismu DIY)",
    accountHolder: "Lazismu PWM DIY — Posko Logistik & Natura OMOR (SIMULASI)",
    purpose: "Dukungan operasional dapur umum, air bersih, dan paket sembako",
    dataStatus: "SIMULASI",
  },
];

export interface ConditionalAlertSectionsInput {
  III: {
    lansia: number;
    disabilitas: number;
    ibuHamilMenyusui: number;
  };
  IV: {
    sinyalSeluler: "normal" | "terganggu" | "putus";
  };
  IX: {
    pdmHasMdmc: boolean;
  };
}

export function evaluateConditionalAlerts(
  sections: ConditionalAlertSectionsInput
): string[] {
  const alerts: string[] = [];
  if (sections.IV.sinyalSeluler === "putus") {
    alerts.push(
      "Sinyal seluler PUTUS — aktifkan Mode Sinyal Putus & kanal radio amatir ORARI/RAPI VHF 145.000 MHz (SIMULASI)."
    );
  }
  if (!sections.IX.pdmHasMdmc) {
    alerts.push(
      "PDM setempat belum memiliki unit MDMC aktif — berlaku fallback R-PDB-KAJICEPAT-ALT (PDB2019 hlm. 12): MDMC PWM DIY mengambil alih kaji cepat dan melapor berjenjang ke PP."
    );
  }
  if (
    sections.III.lansia +
      sections.III.disabilitas +
      sections.III.ibuHamilMenyusui >
    0
  ) {
    alerts.push(
      `Teridentifikasi ${sections.III.lansia + sections.III.disabilitas + sections.III.ibuHamilMenyusui} warga kelompok rentan prioritas (lansia/disabilitas/ibu hamil) — wajib rujuk Fikih Kebencanaan (FIKIH-RENTAN).`
    );
  }
  return alerts;
}
