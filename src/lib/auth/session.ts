/**
 * N21-2 — sesi aman Mode Live.
 *
 *  - Token acak 32 byte; cookie = `<token>.<HMAC-SHA256(token)>` yang ditandatangani `MDIS_SESSION_SECRET`
 *    (nilai yang dimanipulasi ditolak SEBELUM menyentuh basis data).
 *  - Basis data hanya menyimpan SHA-256 token (`sessions.id`) — bocornya DB tidak membocorkan cookie yang berlaku.
 *  - Kedaluwarsa mutlak (24 jam) + geser tak-aktif (8 jam); pembaruan ditulis paling sering sekali per 5 menit.
 *  - Cookie: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` bila koneksi HTTPS. Tanpa `Domain`.
 *  - Rahasia: produksi WAJIB `MDIS_SESSION_SECRET` (≥ 32 karakter) — tanpa itu galat jelas, bukan rahasia bawaan.
 *    Non-produksi tanpa env memakai rahasia acak sementara per proses (sesi hilang saat proses mulai ulang).
 *
 * Waktu NYATA diberikan pemanggil (`now`) agar modul tetap murni dan mudah diuji.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, isNotNull, isNull, lte, ne, or } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { sessions, users } from "@/db/schema";
import { AUTH_CONFIG } from "./config";
import type { RoleId } from "./roles";

export class SessionSecretMissingError extends Error {
  constructor() {
    super(
      `MDIS_SESSION_SECRET belum diatur atau kurang dari ${AUTH_CONFIG.secretMinLength} karakter. ` +
        "Login Mode Live dinonaktifkan sampai rahasia penanda tangan sesi diisi lewat variabel lingkungan " +
        "(buat dengan: npm.cmd run auth:gen-secret)."
    );
    this.name = "SessionSecretMissingError";
  }
}

export interface AuthEnv {
  MDIS_SESSION_SECRET?: string;
  NODE_ENV?: string;
}

let ephemeralSecret: string | undefined;

export function getSessionSecret(env: AuthEnv = process.env): string {
  const configured = env.MDIS_SESSION_SECRET?.trim();
  if (configured && configured.length >= AUTH_CONFIG.secretMinLength) return configured;
  if (env.NODE_ENV === "production") throw new SessionSecretMissingError();
  ephemeralSecret ??= randomBytes(32).toString("hex");
  return ephemeralSecret;
}

export function isSessionSecretConfigured(env: AuthEnv = process.env): boolean {
  try {
    getSessionSecret(env);
    return true;
  } catch {
    return false;
  }
}

export interface SessionUser {
  id: string;
  username: string;
  displayName: string;
  roleId: RoleId;
  orgUnitId: string;
  mustChangePassword: boolean;
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function sign(token: string, secret: string): string {
  return createHmac("sha256", secret).update(token).digest("base64url");
}

export function signSessionToken(token: string, secret: string = getSessionSecret()): string {
  return `${token}.${sign(token, secret)}`;
}

/** Mengembalikan token bila tanda tangannya sah, selain itu `null` (perbandingan waktu-konstan). */
export function verifySignedSessionValue(
  value: string | null | undefined,
  secret: string = getSessionSecret()
): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 200) return null;
  const parts = value.split(".");
  if (parts.length !== 2) return null;
  const [token, signature] = parts;
  if (token.length === 0 || signature.length === 0) return null;
  const expected = Buffer.from(sign(token, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length) return null;
  return timingSafeEqual(expected, actual) ? token : null;
}

export function buildSessionCookie(
  signedValue: string,
  options: { secure: boolean; maxAgeSeconds: number }
): string {
  const attributes = [
    `${AUTH_CONFIG.sessionCookieName}=${signedValue}`,
    "Path=/",
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (options.secure) attributes.push("Secure");
  return attributes.join("; ");
}

export function buildClearedSessionCookie(options: { secure: boolean }): string {
  const attributes = [
    `${AUTH_CONFIG.sessionCookieName}=`,
    "Path=/",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (options.secure) attributes.push("Secure");
  return attributes.join("; ");
}

/** HTTPS langsung atau di belakang proksi (`x-forwarded-proto`). Lokal `http://127.0.0.1` ⇒ bukan Secure. */
export function isSecureRequest(request: { url?: string; headers: Pick<Headers, "get"> }): boolean {
  if (typeof request.url === "string" && request.url.toLowerCase().startsWith("https:")) return true;
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return forwarded === "https";
}

export interface CreatedSession {
  /** Nilai cookie (`token.tandaTangan`). */
  signedValue: string;
  sessionId: string;
  expiresAt: string;
  idleExpiresAt: string;
}

export async function createSession(
  db: MdisDb,
  userId: string,
  now: Date,
  secret: string = getSessionSecret()
): Promise<CreatedSession> {
  const token = generateSessionToken();
  const sessionId = hashSessionToken(token);
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + AUTH_CONFIG.sessionAbsoluteSeconds * 1000).toISOString();
  const idleExpiresAt = new Date(
    Math.min(now.getTime() + AUTH_CONFIG.sessionIdleSeconds * 1000, Date.parse(expiresAt))
  ).toISOString();
  await db.insert(sessions).values({
    id: sessionId,
    userId,
    createdAt: nowIso,
    lastSeenAt: nowIso,
    expiresAt,
    idleExpiresAt,
    revokedAt: null,
  });
  return { signedValue: signSessionToken(token, secret), sessionId, expiresAt, idleExpiresAt };
}

export interface LoadedSession {
  sessionId: string;
  user: SessionUser;
}

/**
 * Memuat sesi dari nilai cookie. `null` bila: tanda tangan tak sah, sesi tak ada/dicabut/kedaluwarsa (mutlak atau
 * idle), atau akun tak ada/nonaktif. Menggeser jendela idle bila aktivitas terakhir sudah lebih tua dari jeda pembaruan.
 */
export async function loadSession(
  db: MdisDb,
  signedValue: string | null | undefined,
  now: Date,
  secret: string = getSessionSecret()
): Promise<LoadedSession | null> {
  const token = verifySignedSessionValue(signedValue, secret);
  if (token === null) return null;
  const sessionId = hashSessionToken(token);

  const sessionRows = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  const session = sessionRows[0];
  if (!session || session.revokedAt !== null) return null;

  const nowIso = now.toISOString();
  if (session.expiresAt <= nowIso || session.idleExpiresAt <= nowIso) return null;

  const userRows = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
  const user = userRows[0];
  if (!user || user.status !== "aktif") return null;

  if (now.getTime() - Date.parse(session.lastSeenAt) >= AUTH_CONFIG.sessionRenewAfterSeconds * 1000) {
    const idleExpiresAt = new Date(
      Math.min(now.getTime() + AUTH_CONFIG.sessionIdleSeconds * 1000, Date.parse(session.expiresAt))
    ).toISOString();
    await db.update(sessions).set({ lastSeenAt: nowIso, idleExpiresAt }).where(eq(sessions.id, sessionId));
  }

  return {
    sessionId,
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      roleId: user.roleId as RoleId,
      orgUnitId: user.orgUnitId,
      mustChangePassword: user.mustChangePassword,
    },
  };
}

/** Mencabut satu sesi; `true` bila ada sesi aktif yang dicabut. */
export async function revokeSession(
  db: MdisDb,
  signedValue: string | null | undefined,
  now: Date,
  secret: string = getSessionSecret()
): Promise<boolean> {
  const token = verifySignedSessionValue(signedValue, secret);
  if (token === null) return false;
  const revoked = await db
    .update(sessions)
    .set({ revokedAt: now.toISOString() })
    .where(and(eq(sessions.id, hashSessionToken(token)), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  return revoked.length > 0;
}

/** Mencabut seluruh sesi aktif satu pengguna (kecuali `exceptSessionId`). Mengembalikan jumlah yang dicabut. */
export async function revokeUserSessions(
  db: MdisDb,
  userId: string,
  now: Date,
  options: { exceptSessionId?: string } = {}
): Promise<number> {
  const where = options.exceptSessionId
    ? and(eq(sessions.userId, userId), isNull(sessions.revokedAt), ne(sessions.id, options.exceptSessionId))
    : and(eq(sessions.userId, userId), isNull(sessions.revokedAt));
  const revoked = await db
    .update(sessions)
    .set({ revokedAt: now.toISOString() })
    .where(where)
    .returning({ id: sessions.id });
  return revoked.length;
}

/** Menghapus sesi yang sudah lewat batas mutlak atau dicabut (kebersihan berkala). Mengembalikan jumlah baris. */
export async function purgeExpiredSessions(db: MdisDb, now: Date): Promise<number> {
  const removed = await db
    .delete(sessions)
    .where(or(isNotNull(sessions.revokedAt), lte(sessions.expiresAt, now.toISOString())))
    .returning({ id: sessions.id });
  return removed.length;
}
