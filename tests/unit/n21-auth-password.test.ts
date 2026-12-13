/**
 * N21-2 — hash kata sandi `scrypt` (node:crypto, tanpa pustaka native), pembangkit kata sandi acak, dan kekuatan minimal.
 * Tidak ada rahasia/kata sandi nyata di berkas ini: seluruh nilai dibuat untuk uji.
 */
import { describe, expect, it } from "vitest";
import { AUTH_CONFIG } from "@/lib/auth/config";
import {
  generatePassword,
  hashPassword,
  needsRehash,
  validatePasswordStrength,
  verifyPassword,
} from "@/lib/auth/password";

const PLAIN = "kata-sandi-uji-panjang-123";

describe("N21-2 · hash kata sandi scrypt", () => {
  it("hash berformat scrypt$N$r$p$garam$hash dan tidak memuat kata sandi", async () => {
    const stored = await hashPassword(PLAIN);
    const parts = stored.split("$");
    expect(parts[0]).toBe("scrypt");
    expect(parts).toHaveLength(6);
    expect(Number(parts[1])).toBe(AUTH_CONFIG.scrypt.N);
    expect(Number(parts[2])).toBe(AUTH_CONFIG.scrypt.r);
    expect(Number(parts[3])).toBe(AUTH_CONFIG.scrypt.p);
    expect(stored).not.toContain(PLAIN);
    expect(Buffer.from(parts[4], "base64url")).toHaveLength(AUTH_CONFIG.scrypt.saltBytes);
    expect(Buffer.from(parts[5], "base64url")).toHaveLength(AUTH_CONFIG.scrypt.keyLength);
  });

  it("garam unik: dua hash kata sandi yang sama berbeda, keduanya terverifikasi", async () => {
    const [a, b] = await Promise.all([hashPassword(PLAIN), hashPassword(PLAIN)]);
    expect(a).not.toBe(b);
    expect(await verifyPassword(PLAIN, a)).toBe(true);
    expect(await verifyPassword(PLAIN, b)).toBe(true);
  });

  it("kata sandi salah, kosong, atau berbeda satu karakter ditolak", async () => {
    const stored = await hashPassword(PLAIN);
    expect(await verifyPassword(`${PLAIN}x`, stored)).toBe(false);
    expect(await verifyPassword(PLAIN.slice(0, -1), stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
    expect(await verifyPassword(PLAIN.toUpperCase(), stored)).toBe(false);
  });

  it("hash rusak/tidak dikenal/null tidak pernah lolos dan tidak melempar galat", async () => {
    for (const bad of [null, undefined, "", "plain", "scrypt$x$y", "bcrypt$1$2$3$4$5", "scrypt$16384$8$1$!!$!!", "scrypt$0$0$0$AA$AA"]) {
      expect(await verifyPassword(PLAIN, bad as string | null)).toBe(false);
    }
  });

  it("parameter dibaca dari hash tersimpan (hash berparameter lain tetap terverifikasi) dan needsRehash menandainya", async () => {
    const current = await hashPassword(PLAIN);
    expect(needsRehash(current)).toBe(false);

    // Hash lama dengan N lebih kecil, dibuat langsung dengan node:crypto.
    const { scryptSync, randomBytes } = await import("node:crypto");
    const salt = randomBytes(16);
    const key = scryptSync(PLAIN, salt, 32, { N: 1024, r: 8, p: 1 });
    const legacy = ["scrypt", 1024, 8, 1, salt.toString("base64url"), key.toString("base64url")].join("$");
    expect(await verifyPassword(PLAIN, legacy)).toBe(true);
    expect(await verifyPassword("salah", legacy)).toBe(false);
    expect(needsRehash(legacy)).toBe(true);
    expect(needsRehash("sampah")).toBe(true);
  });

  it("menolak kata sandi tak masuk akal sebelum memakai sumber daya (panjang berlebihan)", async () => {
    await expect(hashPassword("a".repeat(AUTH_CONFIG.maxPasswordLength + 1))).rejects.toThrow();
    expect(await verifyPassword("a".repeat(AUTH_CONFIG.maxPasswordLength + 1), await hashPassword(PLAIN))).toBe(false);
  });
});

describe("N21-2 · pembangkit dan kekuatan kata sandi", () => {
  it("kata sandi acak: panjang sesuai, alfabet tanpa karakter ambigu, hampir pasti unik, memenuhi syarat kekuatan", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const value = generatePassword();
      expect(value).toHaveLength(AUTH_CONFIG.generatedPasswordLength);
      expect(value).toMatch(/^[A-HJ-NP-Za-km-z2-9]+$/);
      expect(validatePasswordStrength(value)).toBeNull();
      seen.add(value);
    }
    expect(seen.size).toBe(50);
  });

  it("aturan kekuatan: panjang minimum, bukan sama dengan nama pengguna, bukan kata sandi umum", () => {
    expect(validatePasswordStrength("pendek1")).toMatch(/minimal/i);
    expect(validatePasswordStrength("a".repeat(AUTH_CONFIG.maxPasswordLength + 1))).toMatch(/maksimal/i);
    expect(validatePasswordStrength("operator.diy@mdmc.test", { username: "operator.diy@mdmc.test" })).toMatch(
      /nama pengguna/i
    );
    expect(validatePasswordStrength("passwordpassword")).toMatch(/umum/i);
    expect(validatePasswordStrength("aaaaaaaaaaaaaaaa")).toMatch(/beragam|berulang/i);
    expect(validatePasswordStrength("kuda-biru-menari-12")).toBeNull();
  });
});
