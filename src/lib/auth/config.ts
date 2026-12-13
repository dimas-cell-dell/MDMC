/**
 * N21-2 — parameter autentikasi Mode Live. Satu tempat agar mudah ditinjau dan diubah; tidak ada rahasia di sini
 * (rahasia penanda tangan sesi hanya dari `MDIS_SESSION_SECRET`).
 */
export const AUTH_CONFIG = {
  /** Cookie sesi: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` bila HTTPS. */
  sessionCookieName: "mdis_session",
  /** Tanpa aktivitas selama ini ⇒ sesi mati (geser: diperbarui oleh aktivitas). */
  sessionIdleSeconds: 8 * 60 * 60,
  /** Batas mutlak umur sesi sejak masuk, seaktif apa pun. */
  sessionAbsoluteSeconds: 24 * 60 * 60,
  /** Jendela idle baru digeser (ditulis ke DB) paling sering sekali per interval ini. */
  sessionRenewAfterSeconds: 5 * 60,
  /** Parameter scrypt untuk hash BARU (hash lama membawa parameternya sendiri dan tetap terverifikasi). */
  scrypt: { N: 16384, r: 8, p: 1, keyLength: 64, saltBytes: 16 },
  /** Kata sandi lebih panjang dari ini ditolak sebelum dihash (mencegah pemborosan sumber daya). */
  maxPasswordLength: 200,
  minPasswordLength: 12,
  /** Panjang kata sandi acak sekali pakai / akun uji. */
  generatedPasswordLength: 16,
  /** Gagal berturut-turut pada satu akun sebelum dikunci sementara. */
  maxFailedAttempts: 5,
  lockoutSeconds: 15 * 60,
  rateLimit: {
    windowSeconds: 15 * 60,
    /** Percobaan masuk per klien (IP) per jendela, tanpa memandang nama pengguna. */
    maxAttemptsPerClient: 30,
    /** Percobaan masuk per pasangan klien + nama pengguna per jendela. */
    maxAttemptsPerClientUser: 10,
  },
  /** Panjang minimum rahasia penanda tangan sesi. */
  secretMinLength: 32,
} as const;
