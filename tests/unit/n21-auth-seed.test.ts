/**
 * N21-2 — seed akun uji: hanya akun FIKTIF berdomain `.test`, satu per peran, kata sandi acak yang dikembalikan SEKALI
 * (tidak disimpan selain sebagai hash), idempoten, dan tidak berjalan di produksi tanpa izin eksplisit.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import { attemptLogin } from "@/lib/auth/loginService";
import { ALL_ROLES } from "@/lib/auth/roles";
import { ROLE_DEFAULT_ORG_UNIT } from "@/lib/auth/orgBinding";
import { createSession, loadSession } from "@/lib/auth/session";
import { SEED_ACCOUNT_DOMAIN, seedTestAccounts, shouldSeedTestAccounts } from "@/lib/auth/seedAccounts";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const T0 = new Date("2026-12-13T08:00:00.000Z");

let conn: DbConnection;

beforeEach(async () => {
  conn = createOpsDb(":memory:");
  await ensureOpsSchema(conn.client);
});
afterEach(() => {
  conn.client.close();
});

describe("N21-2 · seed akun uji", () => {
  it("membuat tepat satu akun fiktif `.test` per peran, terikat unit bawaan, kata sandi acak unik", async () => {
    const result = await seedTestAccounts(conn.db, T0);
    expect(result).toHaveLength(ALL_ROLES.length);
    expect(new Set(result.map((r) => r.roleId)).size).toBe(ALL_ROLES.length);
    for (const account of result) {
      expect(account.action).toBe("dibuat");
      expect(account.username.endsWith(`@${SEED_ACCOUNT_DOMAIN}`)).toBe(true);
      expect(SEED_ACCOUNT_DOMAIN).toBe("mdmc.test");
      expect(account.orgUnitId).toBe(ROLE_DEFAULT_ORG_UNIT[account.roleId]);
      expect(account.oneTimePassword).toBeDefined();
      expect(account.oneTimePassword!.length).toBeGreaterThanOrEqual(12);
    }
    expect(new Set(result.map((r) => r.oneTimePassword)).size).toBe(result.length);
  });

  it("nama tampilan hanya jabatan (tanpa nama orang) dan kata sandi tersimpan sebagai hash scrypt", async () => {
    const result = await seedTestAccounts(conn.db, T0);
    const rows = await conn.client.execute("SELECT display_name, password_hash FROM users");
    expect(rows.rows).toHaveLength(ALL_ROLES.length);
    for (const row of rows.rows) {
      expect(String(row.display_name).startsWith("Akun Uji")).toBe(true);
      expect(String(row.password_hash).startsWith("scrypt$")).toBe(true);
    }
    const stored = JSON.stringify(rows.rows);
    for (const account of result) expect(stored).not.toContain(account.oneTimePassword!);
  });

  it("kata sandi yang dicetak dapat dipakai masuk (akun uji tidak dipaksa ganti kata sandi)", async () => {
    const [first] = await seedTestAccounts(conn.db, T0);
    const login = await attemptLogin(
      conn.db,
      { username: first.username, password: first.oneTimePassword!, clientKey: "lokal" },
      T0,
      SECRET
    );
    expect(login.ok).toBe(true);
    if (login.ok) expect(login.mustChangePassword).toBe(false);
  });

  it("idempoten: menjalankan ulang tidak membuat akun baru, tidak memutar kata sandi, dan tidak mengembalikan kata sandi", async () => {
    const first = await seedTestAccounts(conn.db, T0);
    const again = await seedTestAccounts(conn.db, T0);
    expect(again).toHaveLength(ALL_ROLES.length);
    for (const account of again) {
      expect(account.action).toBe("dilewati");
      expect(account.oneTimePassword).toBeUndefined();
    }
    const count = await conn.client.execute("SELECT COUNT(*) AS n FROM users");
    expect(Number(count.rows[0].n)).toBe(ALL_ROLES.length);
    // kata sandi lama masih berlaku
    const login = await attemptLogin(
      conn.db,
      { username: first[0].username, password: first[0].oneTimePassword!, clientKey: "lokal" },
      T0,
      SECRET
    );
    expect(login.ok).toBe(true);
  });

  it("rotate: kata sandi baru, kata sandi lama tidak berlaku, sesi lama dicabut", async () => {
    const first = await seedTestAccounts(conn.db, T0);
    const target = first[0];
    const userRow = await conn.client.execute({ sql: "SELECT id FROM users WHERE username = ?", args: [target.username] });
    const session = await createSession(conn.db, String(userRow.rows[0].id), T0, SECRET);
    expect(await loadSession(conn.db, session.signedValue, T0, SECRET)).not.toBeNull();

    const rotated = await seedTestAccounts(conn.db, T0, { rotate: true });
    const after = rotated.find((r) => r.username === target.username)!;
    expect(after.action).toBe("diputar");
    expect(after.oneTimePassword).toBeDefined();
    expect(after.oneTimePassword).not.toBe(target.oneTimePassword);

    expect(await loadSession(conn.db, session.signedValue, T0, SECRET)).toBeNull();
    const oldLogin = await attemptLogin(
      conn.db,
      { username: target.username, password: target.oneTimePassword!, clientKey: "lokal" },
      T0,
      SECRET
    );
    expect(oldLogin.ok).toBe(false);
    const newLogin = await attemptLogin(
      conn.db,
      { username: target.username, password: after.oneTimePassword!, clientKey: "lokal-2" },
      T0,
      SECRET
    );
    expect(newLogin.ok).toBe(true);
  });

  it("tidak berjalan di produksi kecuali MDIS_ALLOW_TEST_ACCOUNTS=1 diatur secara eksplisit", () => {
    expect(shouldSeedTestAccounts({ NODE_ENV: "development" })).toBe(true);
    expect(shouldSeedTestAccounts({ NODE_ENV: "test" })).toBe(true);
    expect(shouldSeedTestAccounts({})).toBe(true);
    expect(shouldSeedTestAccounts({ NODE_ENV: "production" })).toBe(false);
    expect(shouldSeedTestAccounts({ NODE_ENV: "production", MDIS_ALLOW_TEST_ACCOUNTS: "1" })).toBe(true);
    expect(shouldSeedTestAccounts({ NODE_ENV: "production", MDIS_ALLOW_TEST_ACCOUNTS: "true" })).toBe(false);
  });
});
