/**
 * N21-3 — kebijakan retensi data pribadi, dibaca dari lingkungan (nilai masuk akal sebagai bawaan).
 *
 * Variabel lingkungan hanya mengatur LAMA SIMPAN (hari). Nilai tidak sah (bukan bilangan bulat 1–3650) tidak pernah
 * menghentikan aplikasi: bawaan dipakai dan sebuah peringatan dikembalikan agar dapat dicatat/ditampilkan.
 * Modul ini murni (tanpa I/O) dan boleh dipakai komponen server maupun skrip.
 */

export const RETENTION_ENV_VARS = [
  "MDIS_RETENTION_ASSIGNMENT_DAYS",
  "MDIS_RETENTION_FIELD_REPORT_DAYS",
  "MDIS_RETENTION_INACTIVE_USER_DAYS",
  "MDIS_RETENTION_CONSENT_WITHDRAWN_DAYS",
] as const;

export type RetentionEnvVar = (typeof RETENTION_ENV_VARS)[number];

export interface RetentionPolicy {
  /** Penugasan konfirmasi lapangan: nama/kontak/catatan dianonimkan setelah `updated_at` melewati batas ini. */
  assignmentDays: number;
  /**
   * Laporan lapangan Live. INFORMATIF: laporan Live belum memiliki cap waktu nyata (hanya jam dunia simulasi), sehingga
   * penghapusan otomatis berdasarkan usia belum dapat dilakukan; gunakan ekspor/hapus atas permintaan.
   */
  fieldReportDays: number;
  /** Akun yang tidak masuk selama batas ini dianonimkan (nama pengguna/nama tampilan/hash dikosongkan). */
  inactiveUserDays: number;
  /** Rekam persetujuan yang sudah ditarik dihapus setelah batas ini. */
  consentWithdrawnDays: number;
  /** Sesi kedaluwarsa/dicabut dihapus setelah batas ini (tetap, tidak dapat diatur). */
  sessionDays: number;
  /** Ember pembatasan laju lama dihapus setelah batas ini (tetap, tidak dapat diatur). */
  loginAttemptDays: number;
}

export const DEFAULT_RETENTION_POLICY: RetentionPolicy = Object.freeze({
  assignmentDays: 180,
  fieldReportDays: 365,
  inactiveUserDays: 730,
  consentWithdrawnDays: 365,
  sessionDays: 30,
  loginAttemptDays: 1,
});

export const RETENTION_MIN_DAYS = 1;
export const RETENTION_MAX_DAYS = 3650;

export interface ResolvedRetentionPolicy {
  policy: RetentionPolicy;
  /** Peringatan bahasa Indonesia untuk setiap nilai lingkungan yang tidak sah (tanpa mengutip nilainya). */
  warnings: string[];
}

function readDays(
  env: Readonly<Record<string, string | undefined>>,
  name: RetentionEnvVar,
  fallback: number,
  warnings: string[]
): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const trimmed = raw.trim();
  const parsed = /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < RETENTION_MIN_DAYS || parsed > RETENTION_MAX_DAYS) {
    warnings.push(
      `${name} harus bilangan bulat ${RETENTION_MIN_DAYS}–${RETENTION_MAX_DAYS} hari; nilai bawaan ${fallback} hari dipakai.`
    );
    return fallback;
  }
  return parsed;
}

export function resolveRetentionPolicy(
  env: Readonly<Record<string, string | undefined>> = process.env
): ResolvedRetentionPolicy {
  const warnings: string[] = [];
  const policy: RetentionPolicy = {
    assignmentDays: readDays(env, "MDIS_RETENTION_ASSIGNMENT_DAYS", DEFAULT_RETENTION_POLICY.assignmentDays, warnings),
    fieldReportDays: readDays(env, "MDIS_RETENTION_FIELD_REPORT_DAYS", DEFAULT_RETENTION_POLICY.fieldReportDays, warnings),
    inactiveUserDays: readDays(
      env,
      "MDIS_RETENTION_INACTIVE_USER_DAYS",
      DEFAULT_RETENTION_POLICY.inactiveUserDays,
      warnings
    ),
    consentWithdrawnDays: readDays(
      env,
      "MDIS_RETENTION_CONSENT_WITHDRAWN_DAYS",
      DEFAULT_RETENTION_POLICY.consentWithdrawnDays,
      warnings
    ),
    sessionDays: DEFAULT_RETENTION_POLICY.sessionDays,
    loginAttemptDays: DEFAULT_RETENTION_POLICY.loginAttemptDays,
  };
  return { policy, warnings };
}
