/**
 * N21-2 — kata sandi: hash `scrypt` dari `node:crypto` (tanpa pustaka native), pembangkit kata sandi acak, dan aturan
 * kekuatan minimal. Format tersimpan: `scrypt$N$r$p$<garam base64url>$<hash base64url>`; parameter dibaca dari hash
 * itu sendiri sehingga parameter bawaan dapat dinaikkan tanpa membatalkan kata sandi lama (`needsRehash`).
 */
import { randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { AUTH_CONFIG } from "./config";

function scryptAsync(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, derived) => {
      if (error) reject(error);
      else resolve(derived);
    });
  });
}

interface ParsedHash {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  hash: Buffer;
}

/** Batas parameter yang masih wajar (mencegah hash berparameter ekstrem memakan memori/CPU saat verifikasi). */
const LIMITS = { minN: 1024, maxN: 1 << 20, maxR: 32, maxP: 16 } as const;

function isPowerOfTwo(value: number): boolean {
  return Number.isInteger(value) && value > 1 && (value & (value - 1)) === 0;
}

function parseStoredHash(stored: string | null | undefined): ParsedHash | null {
  if (typeof stored !== "string") return null;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!isPowerOfTwo(N) || N < LIMITS.minN || N > LIMITS.maxN) return null;
  if (!Number.isInteger(r) || r < 1 || r > LIMITS.maxR) return null;
  if (!Number.isInteger(p) || p < 1 || p > LIMITS.maxP) return null;
  const salt = Buffer.from(parts[4], "base64url");
  const hash = Buffer.from(parts[5], "base64url");
  if (salt.length < 8 || hash.length < 16) return null;
  return { N, r, p, salt, hash };
}

/** Memori yang dibutuhkan scrypt ≈ 128·N·r; naikkan batas bawaan Node (32 MiB) bila parameter lebih besar. */
function maxmemFor(N: number, r: number): number {
  return Math.max(32 * 1024 * 1024, 128 * N * r * 2);
}

export async function hashPassword(plain: string): Promise<string> {
  if (plain.length > AUTH_CONFIG.maxPasswordLength) {
    throw new Error(`Kata sandi melebihi ${AUTH_CONFIG.maxPasswordLength} karakter.`);
  }
  const { N, r, p, keyLength, saltBytes } = AUTH_CONFIG.scrypt;
  const salt = randomBytes(saltBytes);
  const derived = await scryptAsync(plain, salt, keyLength, { N, r, p, maxmem: maxmemFor(N, r) });
  return ["scrypt", N, r, p, salt.toString("base64url"), derived.toString("base64url")].join("$");
}

/** Perbandingan waktu-konstan; hash rusak/null/kata sandi berlebih ⇒ `false` tanpa melempar galat. */
export async function verifyPassword(plain: string, stored: string | null | undefined): Promise<boolean> {
  if (plain.length === 0 || plain.length > AUTH_CONFIG.maxPasswordLength) return false;
  const parsed = parseStoredHash(stored);
  if (!parsed) return false;
  try {
    const derived = await scryptAsync(plain, parsed.salt, parsed.hash.length, {
      N: parsed.N,
      r: parsed.r,
      p: parsed.p,
      maxmem: maxmemFor(parsed.N, parsed.r),
    });
    return derived.length === parsed.hash.length && timingSafeEqual(derived, parsed.hash);
  } catch {
    return false;
  }
}

/** `true` bila hash tidak terbaca atau parameternya berbeda dari konfigurasi saat ini. */
export function needsRehash(stored: string | null | undefined): boolean {
  const parsed = parseStoredHash(stored);
  if (!parsed) return true;
  const { N, r, p, keyLength, saltBytes } = AUTH_CONFIG.scrypt;
  return (
    parsed.N !== N ||
    parsed.r !== r ||
    parsed.p !== p ||
    parsed.hash.length !== keyLength ||
    parsed.salt.length !== saltBytes
  );
}

/** Alfabet tanpa karakter ambigu (0/O, 1/l/I) agar kata sandi sekali pakai mudah disalin dari layar. */
const GENERATED_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

export function generatePassword(length: number = AUTH_CONFIG.generatedPasswordLength): string {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += GENERATED_ALPHABET[randomInt(GENERATED_ALPHABET.length)];
  }
  return out;
}

const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  "passwordpassword",
  "password1234",
  "123456789012",
  "1234567890123",
  "qwertyuiopas",
  "qwertyqwerty",
  "katasandi1234",
  "kata-sandi-123",
  "admin1234567",
  "adminadminadmin",
  "muhammadiyah123",
  "mdmc12345678",
  "iloveyou1234",
]);

/** `null` bila memenuhi syarat; selain itu pesan galat (Bahasa Indonesia) yang aman ditampilkan ke pengguna. */
export function validatePasswordStrength(plain: string, context: { username?: string } = {}): string | null {
  if (plain.length < AUTH_CONFIG.minPasswordLength) {
    return `Kata sandi minimal ${AUTH_CONFIG.minPasswordLength} karakter.`;
  }
  if (plain.length > AUTH_CONFIG.maxPasswordLength) {
    return `Kata sandi maksimal ${AUTH_CONFIG.maxPasswordLength} karakter.`;
  }
  const lowered = plain.toLowerCase();
  if (context.username && lowered === context.username.toLowerCase()) {
    return "Kata sandi tidak boleh sama dengan nama pengguna.";
  }
  if (COMMON_PASSWORDS.has(lowered)) {
    return "Kata sandi terlalu umum; pilih kombinasi yang lebih sulit ditebak.";
  }
  if (new Set(plain).size < 5) {
    return "Kata sandi kurang beragam (terlalu banyak karakter berulang).";
  }
  return null;
}
