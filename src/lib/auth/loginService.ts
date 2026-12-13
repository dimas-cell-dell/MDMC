/**
 * N21-2 — layanan masuk/keluar Mode Live: verifikasi kata sandi, pembatasan laju, penguncian sementara, sesi,
 * penggantian/setel-ulang kata sandi. Semua keputusan keamanan terkumpul di sini agar mudah ditinjau.
 *
 * Prinsip:
 *  - pesan gagal GENERIK (nama pengguna tak dikenal ≡ kata sandi salah ≡ akun nonaktif) dan waktu dikerjakan setara
 *    (hash tiruan untuk akun tak dikenal) ⇒ tidak ada enumerasi pengguna;
 *  - pembatasan laju menghitung percobaan GAGAL per klien dan per pasangan klien+pengguna; masuk sukses mengosongkan
 *    ember pasangan itu;
 *  - audit tidak pernah memuat kata sandi, token, atau nama pengguna yang diketik (hanya sidik jari 12 heksa);
 *  - tidak ada jalur yang menyalin/mengubah Status Resmi: modul ini tidak menyentuh data domain.
 */
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { loginAttempts } from "@/db/schema";
import { appendOpsAudit } from "@/lib/audit/opsAudit";
import { AUTH_CONFIG } from "./config";
import { generatePassword, hashPassword, needsRehash, validatePasswordStrength, verifyPassword } from "./password";
import {
  createSession,
  getSessionSecret,
  hashSessionToken,
  loadSession,
  revokeSession,
  revokeUserSessions,
  verifySignedSessionValue,
  type SessionUser,
} from "./session";
import {
  getUserCredentialById,
  getUserCredentialByUsername,
  normalizeUsername,
  recordFailedAttempt,
  recordSuccessfulLogin,
  setPasswordHash,
  type UserRecord,
} from "./userStore";

export const INVALID_CREDENTIALS_MESSAGE = "Nama pengguna atau kata sandi salah.";

export interface LoginInput {
  username: string;
  password: string;
  /** Penanda klien untuk pembatasan laju (mis. IP dari `x-forwarded-for`; "lokal" bila tidak diketahui). */
  clientKey: string;
}

export type LoginResult =
  | {
      ok: true;
      user: SessionUser;
      signedSession: string;
      expiresAt: string;
      mustChangePassword: boolean;
    }
  | { ok: false; code: "INVALID_CREDENTIALS"; error: string }
  | { ok: false; code: "ACCOUNT_LOCKED" | "RATE_LIMITED"; error: string; retryAfterSeconds: number };

function fingerprint(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

let dummyHashPromise: Promise<string> | undefined;
/** Hash tiruan agar akun tak dikenal membutuhkan waktu yang sama dengan akun nyata. */
function getDummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword(randomBytes(18).toString("hex"));
  return dummyHashPromise;
}

interface Bucket {
  key: string;
  max: number;
}

async function readBucket(
  db: MdisDb,
  key: string,
  now: Date
): Promise<{ count: number; resetAt: Date } | null> {
  const rows = await db.select().from(loginAttempts).where(eq(loginAttempts.key, key)).limit(1);
  const row = rows[0];
  if (!row) return null;
  const resetAt = new Date(Date.parse(row.windowStart) + AUTH_CONFIG.rateLimit.windowSeconds * 1000);
  if (resetAt.getTime() <= now.getTime()) return null;
  return { count: row.count, resetAt };
}

/** Detik tunggu bila salah satu ember penuh; `null` bila masih boleh mencoba. */
async function rateLimitedFor(db: MdisDb, buckets: readonly Bucket[], now: Date): Promise<number | null> {
  let wait: number | null = null;
  for (const bucket of buckets) {
    const state = await readBucket(db, bucket.key, now);
    if (state && state.count >= bucket.max) {
      const seconds = Math.max(1, Math.ceil((state.resetAt.getTime() - now.getTime()) / 1000));
      wait = wait === null ? seconds : Math.max(wait, seconds);
    }
  }
  return wait;
}

async function incrementBucket(db: MdisDb, key: string, now: Date): Promise<number> {
  const state = await readBucket(db, key, now);
  const nowIso = now.toISOString();
  if (!state) {
    await db
      .insert(loginAttempts)
      .values({ key, windowStart: nowIso, count: 1 })
      .onConflictDoUpdate({ target: loginAttempts.key, set: { windowStart: nowIso, count: 1 } });
    return 1;
  }
  await db.update(loginAttempts).set({ count: state.count + 1 }).where(eq(loginAttempts.key, key));
  return state.count + 1;
}

async function clearBucket(db: MdisDb, key: string): Promise<void> {
  await db.delete(loginAttempts).where(eq(loginAttempts.key, key));
}

function toSessionUser(user: UserRecord): SessionUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    roleId: user.roleId,
    orgUnitId: user.orgUnitId,
    mustChangePassword: user.mustChangePassword,
  };
}

export async function attemptLogin(
  db: MdisDb,
  input: LoginInput,
  now: Date,
  secret: string = getSessionSecret()
): Promise<LoginResult> {
  const username = normalizeUsername(input.username);
  const usernameFingerprint = fingerprint(username).slice(0, 12);
  const clientBucket: Bucket = {
    key: `c:${fingerprint(input.clientKey).slice(0, 32)}`,
    max: AUTH_CONFIG.rateLimit.maxAttemptsPerClient,
  };
  const pairBucket: Bucket = {
    key: `cu:${fingerprint(`${input.clientKey}|${username}`).slice(0, 32)}`,
    max: AUTH_CONFIG.rateLimit.maxAttemptsPerClientUser,
  };
  const nowIso = now.toISOString();

  const waitSeconds = await rateLimitedFor(db, [clientBucket, pairBucket], now);
  if (waitSeconds !== null) {
    return {
      ok: false,
      code: "RATE_LIMITED",
      error: "Terlalu banyak percobaan masuk. Coba lagi beberapa saat.",
      retryAfterSeconds: waitSeconds,
    };
  }

  const credential = await getUserCredentialByUsername(db, username);

  async function registerFailure(reason: string, user: UserRecord | null): Promise<void> {
    const clientCount = await incrementBucket(db, clientBucket.key, now);
    const pairCount = await incrementBucket(db, pairBucket.key, now);
    if (clientCount === clientBucket.max || pairCount === pairBucket.max) {
      await appendOpsAudit(db, {
        at: nowIso,
        actorRole: "anonim",
        action: "auth.rate_limit_triggered",
        entityType: "auth",
        entityId: clientBucket.key,
        detail: { usernameFingerprint },
      });
    }
    await appendOpsAudit(db, {
      at: nowIso,
      actorRole: user?.roleId ?? "anonim",
      action: "auth.login_failed",
      entityType: "user",
      entityId: user?.id ?? "tidak_dikenal",
      detail: { reason, usernameFingerprint },
    });
  }

  // Akun terkunci: tolak tanpa memeriksa kata sandi (kata sandi benar pun tidak membuka kunci lebih awal).
  if (credential && credential.lockedUntil && credential.lockedUntil > nowIso) {
    await incrementBucket(db, clientBucket.key, now);
    return {
      ok: false,
      code: "ACCOUNT_LOCKED",
      error: "Akun dikunci sementara karena terlalu banyak percobaan gagal. Coba lagi nanti.",
      retryAfterSeconds: Math.max(1, Math.ceil((Date.parse(credential.lockedUntil) - now.getTime()) / 1000)),
    };
  }

  const usable = credential !== null && credential.status === "aktif" && credential.passwordHash !== null;
  let verified = false;
  if (usable && credential) {
    verified = await verifyPassword(input.password, credential.passwordHash);
  } else {
    await verifyPassword(input.password, await getDummyHash());
  }

  if (!verified || !credential) {
    const reason = !credential
      ? "tidak_dikenal"
      : credential.status !== "aktif"
        ? "nonaktif"
        : credential.passwordHash === null
          ? "tanpa_kata_sandi"
          : "kata_sandi_salah";
    await registerFailure(reason, credential);
    if (credential && credential.status === "aktif" && credential.passwordHash !== null) {
      const state = await recordFailedAttempt(db, credential.id, now, {
        maxFailed: AUTH_CONFIG.maxFailedAttempts,
        lockoutSeconds: AUTH_CONFIG.lockoutSeconds,
      });
      if (state.justLocked) {
        await appendOpsAudit(db, {
          at: nowIso,
          actorRole: credential.roleId,
          action: "auth.account_locked",
          entityType: "user",
          entityId: credential.id,
          detail: { lockedUntil: state.lockedUntil, usernameFingerprint },
        });
      }
    }
    return { ok: false, code: "INVALID_CREDENTIALS", error: INVALID_CREDENTIALS_MESSAGE };
  }

  // Sukses.
  await clearBucket(db, pairBucket.key);
  await recordSuccessfulLogin(db, credential.id, now);
  if (needsRehash(credential.passwordHash)) {
    await setPasswordHash(db, credential.id, await hashPassword(input.password), {
      mustChangePassword: credential.mustChangePassword,
    }, now);
  }
  const session = await createSession(db, credential.id, now, secret);
  await appendOpsAudit(db, {
    at: nowIso,
    actorRole: credential.roleId,
    action: "auth.login_success",
    entityType: "user",
    entityId: credential.id,
    detail: { mustChangePassword: credential.mustChangePassword },
  });
  return {
    ok: true,
    user: toSessionUser(credential),
    signedSession: session.signedValue,
    expiresAt: session.expiresAt,
    mustChangePassword: credential.mustChangePassword,
  };
}

/** Mencabut sesi dari nilai cookie. `true` bila ada sesi aktif yang dicabut (dan tercatat di audit). */
export async function logoutSession(
  db: MdisDb,
  signedValue: string | null | undefined,
  now: Date,
  secret: string = getSessionSecret()
): Promise<boolean> {
  const loaded = await loadSession(db, signedValue, now, secret);
  const revoked = await revokeSession(db, signedValue, now, secret);
  if (revoked) {
    await appendOpsAudit(db, {
      at: now.toISOString(),
      actorRole: loaded?.user.roleId ?? "anonim",
      action: "auth.logout",
      entityType: "user",
      entityId: loaded?.user.id ?? "tidak_dikenal",
      detail: {},
    });
  }
  return revoked;
}

export type ResetPasswordResult =
  | { ok: true; oneTimePassword: string; user: UserRecord }
  | { ok: false; code: "USER_NOT_FOUND"; error: string };

/**
 * Setel ulang oleh `admin_pusat`: kata sandi acak SEKALI TAMPIL (tidak disimpan di mana pun selain hash-nya),
 * pengguna wajib menggantinya saat masuk berikutnya, sesi lama dicabut, kunci dibuka.
 */
export async function resetUserPassword(
  db: MdisDb,
  input: { userId: string; actorRole: string },
  now: Date
): Promise<ResetPasswordResult> {
  const credential = await getUserCredentialById(db, input.userId);
  if (!credential) return { ok: false, code: "USER_NOT_FOUND", error: "Pengguna tidak ditemukan." };
  const oneTimePassword = generatePassword();
  await setPasswordHash(db, credential.id, await hashPassword(oneTimePassword), { mustChangePassword: true }, now);
  await revokeUserSessions(db, credential.id, now);
  await appendOpsAudit(db, {
    at: now.toISOString(),
    actorRole: input.actorRole,
    action: "auth.password_reset",
    entityType: "user",
    entityId: credential.id,
    detail: { targetRoleId: credential.roleId },
  });
  const { passwordHash: _omit, ...user } = credential;
  void _omit;
  return { ok: true, oneTimePassword, user };
}

export type ChangePasswordResult =
  | { ok: true }
  | {
      ok: false;
      code: "USER_NOT_FOUND" | "INVALID_CREDENTIALS" | "SAME_PASSWORD" | "WEAK_PASSWORD";
      error: string;
    };

/** Ganti kata sandi sendiri. Sesi lain milik pengguna dicabut; sesi yang sedang dipakai (`keepSessionValue`) dipertahankan. */
export async function changeOwnPassword(
  db: MdisDb,
  input: { userId: string; currentPassword: string; newPassword: string; keepSessionValue?: string | null },
  now: Date,
  secret: string = getSessionSecret()
): Promise<ChangePasswordResult> {
  const credential = await getUserCredentialById(db, input.userId);
  if (!credential || credential.status !== "aktif") {
    return { ok: false, code: "USER_NOT_FOUND", error: "Pengguna tidak ditemukan." };
  }
  const currentOk = await verifyPassword(input.currentPassword, credential.passwordHash);
  if (!currentOk) {
    await recordFailedAttempt(db, credential.id, now, {
      maxFailed: AUTH_CONFIG.maxFailedAttempts,
      lockoutSeconds: AUTH_CONFIG.lockoutSeconds,
    });
    return { ok: false, code: "INVALID_CREDENTIALS", error: "Kata sandi saat ini salah." };
  }
  if (input.newPassword === input.currentPassword) {
    return { ok: false, code: "SAME_PASSWORD", error: "Kata sandi baru harus berbeda dari yang lama." };
  }
  const weak = validatePasswordStrength(input.newPassword, { username: credential.username });
  if (weak) return { ok: false, code: "WEAK_PASSWORD", error: weak };

  await setPasswordHash(db, credential.id, await hashPassword(input.newPassword), { mustChangePassword: false }, now);
  const keepToken = verifySignedSessionValue(input.keepSessionValue, secret);
  await revokeUserSessions(db, credential.id, now, keepToken ? { exceptSessionId: hashSessionToken(keepToken) } : {});
  await appendOpsAudit(db, {
    at: now.toISOString(),
    actorRole: credential.roleId,
    action: "auth.password_changed",
    entityType: "user",
    entityId: credential.id,
    detail: {},
  });
  return { ok: true };
}
