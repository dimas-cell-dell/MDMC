/**
 * N21-2 — toko pengguna + layanan masuk: kredensial benar/salah, pesan generik (tanpa enumerasi pengguna),
 * penguncian sementara, pembatasan laju, kata sandi sekali pakai, audit tanpa rahasia. Hermetik (`:memory:`).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import { AUTH_CONFIG } from "@/lib/auth/config";
import {
  attemptLogin,
  changeOwnPassword,
  logoutSession,
  resetUserPassword,
} from "@/lib/auth/loginService";
import { loadSession } from "@/lib/auth/session";
import { createUser, getUserById, listUsers, setUserStatus } from "@/lib/auth/userStore";
import { ROLE_DEFAULT_ORG_UNIT } from "@/lib/auth/orgBinding";
import { ALL_ROLES } from "@/lib/auth/roles";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const T0 = new Date("2026-12-13T08:00:00.000Z");
const plus = (base: Date, seconds: number): Date => new Date(base.getTime() + seconds * 1000);
const USERNAME = "koordinator.sleman@mdmc.test";
const PASSWORD = "kuda-biru-menari-12";

let conn: DbConnection;

beforeEach(async () => {
  conn = createOpsDb(":memory:");
  await ensureOpsSchema(conn.client);
});
afterEach(() => {
  conn.client.close();
});

async function seedUser(overrides: Partial<Parameters<typeof createUser>[1]> = {}) {
  const result = await createUser(
    conn.db,
    {
      username: USERNAME,
      displayName: "Koordinator Uji Fiktif",
      roleId: "koordinator_sleman",
      password: PASSWORD,
      createdBy: "sistem_uji",
      ...overrides,
    },
    T0
  );
  if (!result.ok) throw new Error(result.error);
  return result.user;
}

async function auditActions(): Promise<Array<{ action: string; detail: string; actor: string }>> {
  const res = await conn.client.execute("SELECT action, detail_json, actor_role FROM audit_logs_ops ORDER BY id");
  return res.rows.map((row) => ({ action: String(row.action), detail: String(row.detail_json), actor: String(row.actor_role) }));
}

describe("N21-2 · toko pengguna", () => {
  it("membuat pengguna: hash scrypt tersimpan (bukan kata sandi), peran valid, unit organisasi terikat", async () => {
    const user = await seedUser();
    expect(user).toMatchObject({
      username: USERNAME,
      roleId: "koordinator_sleman",
      orgUnitId: ROLE_DEFAULT_ORG_UNIT.koordinator_sleman,
      status: "aktif",
      mustChangePassword: false,
    });
    const raw = await conn.client.execute("SELECT password_hash FROM users");
    const stored = String(raw.rows[0].password_hash);
    expect(stored.startsWith("scrypt$")).toBe(true);
    expect(stored).not.toContain(PASSWORD);
    expect(JSON.stringify(user)).not.toContain("scrypt");
  });

  it("setiap dari 16 peran punya unit organisasi bawaan", () => {
    for (const role of ALL_ROLES) {
      expect(ROLE_DEFAULT_ORG_UNIT[role.id], role.id).toMatch(/^[a-z0-9_]+$/);
    }
    expect(Object.keys(ROLE_DEFAULT_ORG_UNIT)).toHaveLength(16);
  });

  it("menolak nama pengguna ganda (tak peka huruf besar), format salah, peran tak dikenal, dan kata sandi lemah", async () => {
    await seedUser();
    const dup = await createUser(
      conn.db,
      { username: USERNAME.toUpperCase(), displayName: "X", roleId: "operator_diy", password: PASSWORD, createdBy: "t" },
      T0
    );
    expect(dup).toMatchObject({ ok: false, code: "USERNAME_TAKEN" });

    const badName = await createUser(
      conn.db,
      { username: "ab", displayName: "X", roleId: "operator_diy", password: PASSWORD, createdBy: "t" },
      T0
    );
    expect(badName).toMatchObject({ ok: false, code: "INVALID_USERNAME" });

    const badRole = await createUser(
      conn.db,
      { username: "lain@mdmc.test", displayName: "X", roleId: "bukan_peran" as never, password: PASSWORD, createdBy: "t" },
      T0
    );
    expect(badRole).toMatchObject({ ok: false, code: "INVALID_ROLE" });

    const weak = await createUser(
      conn.db,
      { username: "lemah@mdmc.test", displayName: "X", roleId: "operator_diy", password: "pendek", createdBy: "t" },
      T0
    );
    expect(weak).toMatchObject({ ok: false, code: "WEAK_PASSWORD" });
    expect((await listUsers(conn.db)).map((u) => u.username)).toEqual([USERNAME]);
  });

  it("daftar pengguna tidak pernah memuat hash kata sandi", async () => {
    await seedUser();
    const all = await listUsers(conn.db);
    expect(JSON.stringify(all)).not.toMatch(/scrypt|password_hash|passwordHash/i);
  });
});

describe("N21-2 · masuk (login)", () => {
  it("kredensial benar ⇒ sesi bertanda tangan yang dapat dimuat; waktu masuk terakhir tercatat; audit tanpa rahasia", async () => {
    const user = await seedUser();
    const result = await attemptLogin(conn.db, { username: USERNAME, password: PASSWORD, clientKey: "ip-uji" }, T0, SECRET);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.user).toMatchObject({ id: user.id, roleId: "koordinator_sleman" });
    expect(result.mustChangePassword).toBe(false);
    expect(await loadSession(conn.db, result.signedSession, plus(T0, 5), SECRET)).not.toBeNull();
    expect((await getUserById(conn.db, user.id))?.lastLoginAt).toBe(T0.toISOString());

    const audit = await auditActions();
    const login = audit.find((a) => a.action === "auth.login_success");
    expect(login).toBeDefined();
    expect(login?.actor).toBe("koordinator_sleman");
    expect(login?.detail).not.toContain(PASSWORD);
    expect(login?.detail).not.toContain(result.signedSession);
  });

  it("nama pengguna tak dikenal dan kata sandi salah ⇒ pesan SAMA (tidak membocorkan keberadaan akun)", async () => {
    await seedUser();
    const wrongPass = await attemptLogin(conn.db, { username: USERNAME, password: "salah-salah-salah", clientKey: "ip-1" }, T0, SECRET);
    const unknown = await attemptLogin(conn.db, { username: "tidak.ada@mdmc.test", password: PASSWORD, clientKey: "ip-2" }, T0, SECRET);
    expect(wrongPass).toMatchObject({ ok: false, code: "INVALID_CREDENTIALS" });
    expect(unknown).toMatchObject({ ok: false, code: "INVALID_CREDENTIALS" });
    expect(wrongPass.ok === false && unknown.ok === false && wrongPass.error === unknown.error).toBe(true);
  });

  it("audit kegagalan tidak menyimpan nama pengguna mentah maupun kata sandi (hanya sidik jari pendek)", async () => {
    await seedUser();
    await attemptLogin(conn.db, { username: "kata-sandi-diketik-di-kolom-nama", password: "x", clientKey: "ip" }, T0, SECRET);
    await attemptLogin(conn.db, { username: USERNAME, password: "salah-salah-salah", clientKey: "ip" }, T0, SECRET);
    const failed = (await auditActions()).filter((a) => a.action === "auth.login_failed");
    expect(failed).toHaveLength(2);
    for (const entry of failed) {
      expect(entry.detail).not.toContain("kata-sandi-diketik-di-kolom-nama");
      expect(entry.detail).not.toContain("salah-salah-salah");
      expect(entry.detail).not.toContain(USERNAME);
      expect(entry.detail).toMatch(/usernameFingerprint/);
    }
  });

  it("penguncian sementara setelah gagal berturut-turut; sukses setelah masa kunci; kunci tidak terbuka oleh kata sandi benar di masa kunci", async () => {
    const user = await seedUser();
    let now = T0;
    for (let i = 0; i < AUTH_CONFIG.maxFailedAttempts; i += 1) {
      const res = await attemptLogin(conn.db, { username: USERNAME, password: `salah-${i}-salah-salah`, clientKey: `ip-${i}` }, now, SECRET);
      expect(res.ok).toBe(false);
      now = plus(now, 1);
    }
    const locked = await attemptLogin(conn.db, { username: USERNAME, password: PASSWORD, clientKey: "ip-baru" }, now, SECRET);
    expect(locked).toMatchObject({ ok: false, code: "ACCOUNT_LOCKED" });
    if (!locked.ok && locked.code === "ACCOUNT_LOCKED") {
      expect(locked.retryAfterSeconds).toBeGreaterThan(0);
      expect(locked.retryAfterSeconds).toBeLessThanOrEqual(AUTH_CONFIG.lockoutSeconds);
    }
    expect((await getUserById(conn.db, user.id))?.lockedUntil).not.toBeNull();
    expect((await auditActions()).some((a) => a.action === "auth.account_locked")).toBe(true);

    const afterLock = plus(now, AUTH_CONFIG.lockoutSeconds + 2);
    const ok = await attemptLogin(conn.db, { username: USERNAME, password: PASSWORD, clientKey: "ip-baru" }, afterLock, SECRET);
    expect(ok.ok).toBe(true);
    expect((await getUserById(conn.db, user.id))?.failedAttempts).toBe(0);
  });

  it("pembatasan laju per klien: percobaan berlebih ⇒ RATE_LIMITED walau nama pengguna tak dikenal; jendela baru memulihkan", async () => {
    let now = T0;
    for (let i = 0; i < AUTH_CONFIG.rateLimit.maxAttemptsPerClient; i += 1) {
      const res = await attemptLogin(conn.db, { username: `tamu${i}@mdmc.test`, password: "salah-salah-salah", clientKey: "ip-penyerang" }, now, SECRET);
      expect(res).toMatchObject({ ok: false, code: "INVALID_CREDENTIALS" });
      now = plus(now, 1);
    }
    const limited = await attemptLogin(conn.db, { username: "tamu-lain@mdmc.test", password: "salah-salah-salah", clientKey: "ip-penyerang" }, now, SECRET);
    expect(limited).toMatchObject({ ok: false, code: "RATE_LIMITED" });
    if (!limited.ok && limited.code === "RATE_LIMITED") expect(limited.retryAfterSeconds).toBeGreaterThan(0);

    // Klien lain tidak terdampak.
    const other = await attemptLogin(conn.db, { username: "tamu-lain@mdmc.test", password: "salah-salah-salah", clientKey: "ip-lain" }, now, SECRET);
    expect(other).toMatchObject({ ok: false, code: "INVALID_CREDENTIALS" });

    // Jendela berikutnya.
    const next = plus(T0, AUTH_CONFIG.rateLimit.windowSeconds + 5);
    const recovered = await attemptLogin(conn.db, { username: "tamu-lain@mdmc.test", password: "salah-salah-salah", clientKey: "ip-penyerang" }, next, SECRET);
    expect(recovered).toMatchObject({ ok: false, code: "INVALID_CREDENTIALS" });
  });

  it("akun nonaktif tidak bisa masuk (pesan generik) walau kata sandi benar", async () => {
    const user = await seedUser();
    await setUserStatus(conn.db, user.id, "nonaktif", T0);
    const res = await attemptLogin(conn.db, { username: USERNAME, password: PASSWORD, clientKey: "ip" }, plus(T0, 1), SECRET);
    expect(res).toMatchObject({ ok: false, code: "INVALID_CREDENTIALS" });
  });

  it("pengguna tanpa hash kata sandi (mis. dipulihkan dari cadangan) tidak bisa masuk", async () => {
    const user = await seedUser();
    await conn.client.execute({ sql: "UPDATE users SET password_hash = NULL WHERE id = ?", args: [user.id] });
    const res = await attemptLogin(conn.db, { username: USERNAME, password: PASSWORD, clientKey: "ip" }, plus(T0, 1), SECRET);
    expect(res).toMatchObject({ ok: false, code: "INVALID_CREDENTIALS" });
  });

  it("logout mencabut sesi dan tercatat di audit", async () => {
    await seedUser();
    const login = await attemptLogin(conn.db, { username: USERNAME, password: PASSWORD, clientKey: "ip" }, T0, SECRET);
    if (!login.ok) throw new Error("login gagal");
    await logoutSession(conn.db, login.signedSession, plus(T0, 30), SECRET);
    expect(await loadSession(conn.db, login.signedSession, plus(T0, 31), SECRET)).toBeNull();
    expect((await auditActions()).some((a) => a.action === "auth.logout")).toBe(true);
  });
});

describe("N21-2 · kata sandi sekali pakai dan penggantian", () => {
  it("setel ulang oleh admin: kata sandi acak sekali tampil, wajib diganti, sesi lama dicabut, kunci dibuka, tercatat", async () => {
    const user = await seedUser();
    const login = await attemptLogin(conn.db, { username: USERNAME, password: PASSWORD, clientKey: "ip" }, T0, SECRET);
    if (!login.ok) throw new Error("login gagal");

    const reset = await resetUserPassword(conn.db, { userId: user.id, actorRole: "admin_pusat" }, plus(T0, 60));
    expect(reset.ok).toBe(true);
    if (!reset.ok) return;
    expect(reset.oneTimePassword).toHaveLength(AUTH_CONFIG.generatedPasswordLength);
    expect(await loadSession(conn.db, login.signedSession, plus(T0, 61), SECRET)).toBeNull();

    const old = await attemptLogin(conn.db, { username: USERNAME, password: PASSWORD, clientKey: "ip" }, plus(T0, 62), SECRET);
    expect(old.ok).toBe(false);
    const fresh = await attemptLogin(conn.db, { username: USERNAME, password: reset.oneTimePassword, clientKey: "ip" }, plus(T0, 63), SECRET);
    expect(fresh.ok).toBe(true);
    if (!fresh.ok) return;
    expect(fresh.mustChangePassword).toBe(true);

    const audit = await auditActions();
    const resetAudit = audit.find((a) => a.action === "auth.password_reset");
    expect(resetAudit).toBeDefined();
    expect(resetAudit?.actor).toBe("admin_pusat");
    expect(resetAudit?.detail).not.toContain(reset.oneTimePassword);
  });

  it("ganti kata sandi sendiri: butuh kata sandi saat ini, menolak yang lemah/sama, mencabut sesi lain, menghapus tanda wajib-ganti", async () => {
    const user = await seedUser({ mustChangePassword: true });
    const login = await attemptLogin(conn.db, { username: USERNAME, password: PASSWORD, clientKey: "ip" }, T0, SECRET);
    const other = await attemptLogin(conn.db, { username: USERNAME, password: PASSWORD, clientKey: "ip2" }, plus(T0, 1), SECRET);
    if (!login.ok || !other.ok) throw new Error("login gagal");
    expect(login.mustChangePassword).toBe(true);

    const wrong = await changeOwnPassword(conn.db, { userId: user.id, currentPassword: "salah-salah-salah", newPassword: "sandi-baru-yang-kuat-77", keepSessionValue: login.signedSession }, plus(T0, 5), SECRET);
    expect(wrong).toMatchObject({ ok: false, code: "INVALID_CREDENTIALS" });
    const weak = await changeOwnPassword(conn.db, { userId: user.id, currentPassword: PASSWORD, newPassword: "pendek", keepSessionValue: login.signedSession }, plus(T0, 6), SECRET);
    expect(weak).toMatchObject({ ok: false, code: "WEAK_PASSWORD" });
    const same = await changeOwnPassword(conn.db, { userId: user.id, currentPassword: PASSWORD, newPassword: PASSWORD, keepSessionValue: login.signedSession }, plus(T0, 7), SECRET);
    expect(same).toMatchObject({ ok: false, code: "SAME_PASSWORD" });

    const changed = await changeOwnPassword(conn.db, { userId: user.id, currentPassword: PASSWORD, newPassword: "sandi-baru-yang-kuat-77", keepSessionValue: login.signedSession }, plus(T0, 8), SECRET);
    expect(changed.ok).toBe(true);
    expect((await getUserById(conn.db, user.id))?.mustChangePassword).toBe(false);
    expect(await loadSession(conn.db, login.signedSession, plus(T0, 9), SECRET)).not.toBeNull();
    expect(await loadSession(conn.db, other.signedSession, plus(T0, 9), SECRET)).toBeNull();

    const relogin = await attemptLogin(conn.db, { username: USERNAME, password: "sandi-baru-yang-kuat-77", clientKey: "ip" }, plus(T0, 10), SECRET);
    expect(relogin.ok).toBe(true);
    expect((await auditActions()).some((a) => a.action === "auth.password_changed")).toBe(true);
  });
});
