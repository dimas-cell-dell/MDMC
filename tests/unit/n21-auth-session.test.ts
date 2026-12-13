/**
 * N21-2 — sesi aman: rahasia penanda tangan, cookie bertanda tangan HMAC, atribut keamanan cookie, penyimpanan sesi
 * (hanya hash token), kedaluwarsa mutlak + geser, pencabutan. Hermetik: `:memory:`, tanpa jaringan.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import { AUTH_CONFIG } from "@/lib/auth/config";
import {
  SessionSecretMissingError,
  buildClearedSessionCookie,
  buildSessionCookie,
  createSession,
  generateSessionToken,
  getSessionSecret,
  hashSessionToken,
  isSecureRequest,
  isSessionSecretConfigured,
  loadSession,
  revokeSession,
  revokeUserSessions,
  signSessionToken,
  verifySignedSessionValue,
} from "@/lib/auth/session";
import { createUser, setUserStatus } from "@/lib/auth/userStore";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const T0 = new Date("2026-12-13T08:00:00.000Z");
const plus = (base: Date, seconds: number): Date => new Date(base.getTime() + seconds * 1000);

async function makeUser(conn: DbConnection, username = "operator.diy@mdmc.test") {
  const created = await createUser(
    conn.db,
    {
      username,
      displayName: "Operator Uji Fiktif",
      roleId: "operator_diy",
      password: "kuda-biru-menari-12",
      createdBy: "sistem_uji",
    },
    T0
  );
  if (!created.ok) throw new Error(created.error);
  return created.user;
}

describe("N21-2 · rahasia penanda tangan sesi", () => {
  it("memakai MDIS_SESSION_SECRET bila cukup panjang", () => {
    expect(getSessionSecret({ MDIS_SESSION_SECRET: SECRET, NODE_ENV: "production" })).toBe(SECRET);
    expect(isSessionSecretConfigured({ MDIS_SESSION_SECRET: SECRET, NODE_ENV: "production" })).toBe(true);
  });

  it("produksi tanpa rahasia atau dengan rahasia pendek ⇒ galat jelas (bukan rahasia bawaan)", () => {
    expect(() => getSessionSecret({ NODE_ENV: "production" })).toThrow(SessionSecretMissingError);
    expect(() => getSessionSecret({ NODE_ENV: "production", MDIS_SESSION_SECRET: "pendek" })).toThrow(
      SessionSecretMissingError
    );
    expect(isSessionSecretConfigured({ NODE_ENV: "production" })).toBe(false);
    expect(isSessionSecretConfigured({ NODE_ENV: "production", MDIS_SESSION_SECRET: "pendek" })).toBe(false);
  });

  it("non-produksi tanpa rahasia ⇒ rahasia acak sementara yang stabil selama proses berjalan", () => {
    const a = getSessionSecret({ NODE_ENV: "test" });
    const b = getSessionSecret({ NODE_ENV: "development" });
    expect(a).toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(AUTH_CONFIG.secretMinLength);
    expect(a).not.toBe(SECRET);
    expect(isSessionSecretConfigured({ NODE_ENV: "test" })).toBe(true);
  });
});

describe("N21-2 · token sesi bertanda tangan HMAC", () => {
  it("token acak 32 byte dan unik", () => {
    const tokens = new Set(Array.from({ length: 40 }, () => generateSessionToken()));
    expect(tokens.size).toBe(40);
    for (const token of tokens) expect(Buffer.from(token, "base64url")).toHaveLength(32);
  });

  it("ditandatangani dan diverifikasi bolak-balik; rusak/dimanipulasi/rahasia lain ⇒ null", () => {
    const token = generateSessionToken();
    const signed = signSessionToken(token, SECRET);
    expect(signed.startsWith(`${token}.`)).toBe(true);
    expect(verifySignedSessionValue(signed, SECRET)).toBe(token);

    expect(verifySignedSessionValue(signed, `${SECRET}x`)).toBeNull();
    expect(verifySignedSessionValue(`${generateSessionToken()}.${signed.split(".")[1]}`, SECRET)).toBeNull();
    expect(verifySignedSessionValue(`${token}.${"A".repeat(43)}`, SECRET)).toBeNull();
    expect(verifySignedSessionValue(token, SECRET)).toBeNull();
    expect(verifySignedSessionValue("", SECRET)).toBeNull();
    expect(verifySignedSessionValue(null, SECRET)).toBeNull();
    expect(verifySignedSessionValue(undefined, SECRET)).toBeNull();
    expect(verifySignedSessionValue(`${signed}.tambahan`, SECRET)).toBeNull();
  });

  it("hash token = SHA-256 heksadesimal 64 karakter dan tidak memuat tokennya", () => {
    const token = generateSessionToken();
    const hashed = hashSessionToken(token);
    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
    expect(hashed).not.toContain(token);
    expect(hashSessionToken(token)).toBe(hashed);
  });
});

describe("N21-2 · atribut keamanan cookie", () => {
  it("cookie sesi: HttpOnly, SameSite=Lax, Path=/, Max-Age; tanpa Domain", () => {
    const cookie = buildSessionCookie("nilai", { secure: false, maxAgeSeconds: 3600 });
    expect(cookie.startsWith(`${AUTH_CONFIG.sessionCookieName}=nilai;`)).toBe(true);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Max-Age=3600");
    expect(cookie).not.toContain("Secure");
    expect(cookie).not.toContain("Domain");
  });

  it("Secure bila koneksi HTTPS", () => {
    expect(buildSessionCookie("nilai", { secure: true, maxAgeSeconds: 60 })).toContain("; Secure");
  });

  it("cookie hapus: nilai kosong, Max-Age=0, kedaluwarsa masa lalu, atribut keamanan tetap", () => {
    const cookie = buildClearedSessionCookie({ secure: true });
    expect(cookie.startsWith(`${AUTH_CONFIG.sessionCookieName}=;`)).toBe(true);
    expect(cookie).toContain("Max-Age=0");
    expect(cookie).toContain("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("; Secure");
  });

  it("deteksi HTTPS dari URL atau x-forwarded-proto (proksi); http lokal ⇒ bukan Secure", () => {
    expect(isSecureRequest({ url: "https://mdis.contoh.test/x", headers: new Headers() })).toBe(true);
    expect(isSecureRequest({ url: "http://127.0.0.1:3000/x", headers: new Headers({ "x-forwarded-proto": "https" }) })).toBe(
      true
    );
    expect(isSecureRequest({ url: "http://127.0.0.1:3000/x", headers: new Headers({ "x-forwarded-proto": "http" }) })).toBe(
      false
    );
    expect(isSecureRequest({ url: "http://127.0.0.1:3000/x", headers: new Headers() })).toBe(false);
  });
});

describe("N21-2 · penyimpanan, kedaluwarsa, dan pencabutan sesi", () => {
  let conn: DbConnection;

  beforeEach(async () => {
    conn = createOpsDb(":memory:");
    await ensureOpsSchema(conn.client);
  });
  afterEach(() => {
    conn.client.close();
  });

  it("DB hanya menyimpan hash token (token mentah tidak pernah ada di tabel sessions)", async () => {
    const user = await makeUser(conn);
    const session = await createSession(conn.db, user.id, T0, SECRET);
    const token = verifySignedSessionValue(session.signedValue, SECRET);
    expect(token).not.toBeNull();

    const rows = await conn.client.execute("SELECT * FROM sessions");
    expect(rows.rows).toHaveLength(1);
    const dump = JSON.stringify(rows.rows[0]);
    expect(dump).not.toContain(token as string);
    expect(dump).not.toContain(session.signedValue);
    expect(String(rows.rows[0].id)).toBe(hashSessionToken(token as string));
    expect(String(rows.rows[0].user_id)).toBe(user.id);
  });

  it("sesi valid ⇒ pengguna dengan peran dan unit organisasi; tidak membawa hash kata sandi", async () => {
    const user = await makeUser(conn);
    const session = await createSession(conn.db, user.id, T0, SECRET);
    const loaded = await loadSession(conn.db, session.signedValue, plus(T0, 60), SECRET);
    expect(loaded).not.toBeNull();
    expect(loaded?.user).toMatchObject({
      id: user.id,
      username: "operator.diy@mdmc.test",
      roleId: "operator_diy",
      orgUnitId: "mdmc_pwm_diy",
      mustChangePassword: false,
    });
    expect(JSON.stringify(loaded)).not.toMatch(/scrypt|passwordHash|password_hash/i);
  });

  it("masa berlaku mutlak: setelah batas absolut sesi tidak lagi valid", async () => {
    const user = await makeUser(conn);
    const session = await createSession(conn.db, user.id, T0, SECRET);
    expect(session.expiresAt).toBe(plus(T0, AUTH_CONFIG.sessionAbsoluteSeconds).toISOString());
    const after = plus(T0, AUTH_CONFIG.sessionAbsoluteSeconds + 1);
    expect(await loadSession(conn.db, session.signedValue, after, SECRET)).toBeNull();
  });

  it("kedaluwarsa tak aktif: tanpa aktivitas lebih dari batas idle sesi mati", async () => {
    const user = await makeUser(conn);
    const session = await createSession(conn.db, user.id, T0, SECRET);
    const idleOver = plus(T0, AUTH_CONFIG.sessionIdleSeconds + 1);
    expect(await loadSession(conn.db, session.signedValue, idleOver, SECRET)).toBeNull();
  });

  it("pembaruan geser: aktivitas setelah jeda pembaruan memperpanjang jendela idle, tetapi tidak melewati batas mutlak", async () => {
    const user = await makeUser(conn);
    const session = await createSession(conn.db, user.id, T0, SECRET);

    // Aktivitas sebelum jeda pembaruan: tanpa penulisan.
    const early = plus(T0, AUTH_CONFIG.sessionRenewAfterSeconds - 1);
    expect(await loadSession(conn.db, session.signedValue, early, SECRET)).not.toBeNull();
    const before = await conn.client.execute("SELECT last_seen_at, idle_expires_at FROM sessions");
    expect(String(before.rows[0].last_seen_at)).toBe(T0.toISOString());

    // Setelah jeda pembaruan: last_seen dan idle_expires bergeser.
    const later = plus(T0, AUTH_CONFIG.sessionRenewAfterSeconds + 5);
    expect(await loadSession(conn.db, session.signedValue, later, SECRET)).not.toBeNull();
    const renewed = await conn.client.execute("SELECT last_seen_at, idle_expires_at, expires_at FROM sessions");
    expect(String(renewed.rows[0].last_seen_at)).toBe(later.toISOString());
    expect(String(renewed.rows[0].idle_expires_at)).toBe(plus(later, AUTH_CONFIG.sessionIdleSeconds).toISOString());

    // Mendekati batas mutlak: jendela idle dipotong oleh batas mutlak.
    const nearEnd = plus(T0, AUTH_CONFIG.sessionAbsoluteSeconds - 60);
    // Jaga aktivitas berkelanjutan agar tidak mati idle.
    let cursor = later;
    while (cursor < nearEnd) {
      cursor = plus(cursor, AUTH_CONFIG.sessionIdleSeconds - 60);
      if (cursor > nearEnd) cursor = nearEnd;
      expect(await loadSession(conn.db, session.signedValue, cursor, SECRET)).not.toBeNull();
    }
    const final = await conn.client.execute("SELECT idle_expires_at, expires_at FROM sessions");
    expect(String(final.rows[0].idle_expires_at) <= String(final.rows[0].expires_at)).toBe(true);
  });

  it("logout mencabut sesi; cookie yang sama tidak bisa dipakai lagi", async () => {
    const user = await makeUser(conn);
    const session = await createSession(conn.db, user.id, T0, SECRET);
    expect(await revokeSession(conn.db, session.signedValue, plus(T0, 5), SECRET)).toBe(true);
    expect(await loadSession(conn.db, session.signedValue, plus(T0, 10), SECRET)).toBeNull();
    expect(await revokeSession(conn.db, session.signedValue, plus(T0, 11), SECRET)).toBe(false);
  });

  it("nilai cookie dimanipulasi atau ditandatangani rahasia lain ⇒ tidak pernah menyentuh DB sebagai sesi sah", async () => {
    const user = await makeUser(conn);
    const session = await createSession(conn.db, user.id, T0, SECRET);
    const tampered = `${session.signedValue}x`;
    expect(await loadSession(conn.db, tampered, plus(T0, 1), SECRET)).toBeNull();
    expect(await loadSession(conn.db, session.signedValue, plus(T0, 1), `${SECRET}-lain`)).toBeNull();
  });

  it("pengguna dinonaktifkan ⇒ sesi yang ada langsung tidak valid; revokeUserSessions mencabut semuanya", async () => {
    const user = await makeUser(conn);
    const first = await createSession(conn.db, user.id, T0, SECRET);
    const second = await createSession(conn.db, user.id, plus(T0, 1), SECRET);
    expect(await loadSession(conn.db, first.signedValue, plus(T0, 2), SECRET)).not.toBeNull();

    await setUserStatus(conn.db, user.id, "nonaktif", plus(T0, 3));
    expect(await loadSession(conn.db, first.signedValue, plus(T0, 4), SECRET)).toBeNull();
    expect(await loadSession(conn.db, second.signedValue, plus(T0, 4), SECRET)).toBeNull();

    await setUserStatus(conn.db, user.id, "aktif", plus(T0, 5));
    const third = await createSession(conn.db, user.id, plus(T0, 6), SECRET);
    const fourth = await createSession(conn.db, user.id, plus(T0, 7), SECRET);
    expect(await revokeUserSessions(conn.db, user.id, plus(T0, 8))).toBeGreaterThanOrEqual(2);
    expect(await loadSession(conn.db, third.signedValue, plus(T0, 9), SECRET)).toBeNull();
    expect(await loadSession(conn.db, fourth.signedValue, plus(T0, 9), SECRET)).toBeNull();
  });
});
