/**
 * N21-2 — cadangan opsDb TIDAK boleh membawa rahasia akun: hash kata sandi dikosongkan (`null`), sesi aktif dan
 * penghitung percobaan masuk tidak ikut, dan pemulihan tidak pernah menghidupkan sesi. Hermetik (`:memory:`).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import {
  DEFAULT_OPS_BACKUP_POLICY,
  exportOpsBackup,
  parseOpsBackup,
  restoreOpsBackup,
  serializeOpsBackup,
} from "@/db/opsBackup";
import { attemptLogin, resetUserPassword } from "@/lib/auth/loginService";
import { createSession, loadSession } from "@/lib/auth/session";
import { createUser } from "@/lib/auth/userStore";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const T0 = new Date("2026-12-13T08:00:00.000Z");
const NOW_ISO = T0.toISOString();
const USERNAME = "operator.diy@mdmc.test";
const PASSWORD = "kuda-biru-menari-12";

let source: DbConnection;
let target: DbConnection;

beforeEach(async () => {
  source = createOpsDb(":memory:");
  target = createOpsDb(":memory:");
  await ensureOpsSchema(source.client);
  await ensureOpsSchema(target.client);
});
afterEach(() => {
  source.client.close();
  target.client.close();
});

async function seedAccountWithSession() {
  const created = await createUser(
    source.db,
    { username: USERNAME, displayName: "Operator Uji Fiktif", roleId: "operator_diy", password: PASSWORD, createdBy: "sistem_uji" },
    T0
  );
  if (!created.ok) throw new Error(created.error);
  const session = await createSession(source.db, created.user.id, T0, SECRET);
  // satu percobaan gagal ⇒ baris login_attempts
  await attemptLogin(source.db, { username: USERNAME, password: "salah-salah-salah", clientKey: "10.0.0.7" }, T0, SECRET);
  return { user: created.user, session };
}

describe("N21-2 · kebijakan cadangan akun", () => {
  it("kebijakan bawaan mengecualikan sesi & percobaan masuk dan mengosongkan hash kata sandi", () => {
    expect(DEFAULT_OPS_BACKUP_POLICY.excludeTables).toEqual(expect.arrayContaining(["sessions", "login_attempts"]));
    expect(DEFAULT_OPS_BACKUP_POLICY.redactColumns?.users).toContain("password_hash");
  });

  it("cadangan memuat akun tetapi tanpa hash, tanpa sesi, tanpa percobaan masuk, dan tanpa potongan 'scrypt$'", async () => {
    await seedAccountWithSession();
    const backup = await exportOpsBackup(source.client, NOW_ISO);
    expect(Object.keys(backup.tables)).not.toContain("sessions");
    expect(Object.keys(backup.tables)).not.toContain("login_attempts");
    expect(backup.tables.users.rows).toHaveLength(1);
    expect(backup.tables.users.rows[0].username).toBe(USERNAME);
    expect(backup.tables.users.rows[0].password_hash).toBeNull();

    const text = serializeOpsBackup(backup);
    expect(text).not.toContain("scrypt$");
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain("mdis_session");
  });

  it("akun hasil pemulihan tidak dapat masuk sampai kata sandinya disetel ulang oleh admin", async () => {
    await seedAccountWithSession();
    const backup = parseOpsBackup(serializeOpsBackup(await exportOpsBackup(source.client, NOW_ISO)));
    await restoreOpsBackup(target.client, backup);

    const blocked = await attemptLogin(target.db, { username: USERNAME, password: PASSWORD, clientKey: "10.0.0.8" }, T0, SECRET);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe("INVALID_CREDENTIALS");

    const restored = await target.client.execute("SELECT id FROM users");
    const reset = await resetUserPassword(target.db, { userId: String(restored.rows[0].id), actorRole: "admin_pusat" }, T0);
    expect(reset.ok).toBe(true);
    if (!reset.ok) return;
    const ok = await attemptLogin(target.db, { username: USERNAME, password: reset.oneTimePassword, clientKey: "10.0.0.8" }, T0, SECRET);
    expect(ok.ok).toBe(true);
  });

  it("pemulihan dengan replace mencabut semua sesi yang ada di basis data tujuan", async () => {
    const { user: sourceUser } = await seedAccountWithSession();
    const backup = await exportOpsBackup(source.client, NOW_ISO);

    // Tujuan sudah berisi akun yang sama (id sama) beserta sesi aktif.
    await restoreOpsBackup(target.client, backup);
    const live = await createSession(target.db, sourceUser.id, T0, SECRET);
    expect(await loadSession(target.db, live.signedValue, T0, SECRET)).not.toBeNull();

    await restoreOpsBackup(target.client, backup, { replace: true });
    expect(await loadSession(target.db, live.signedValue, T0, SECRET)).toBeNull();
    const rows = await target.client.execute("SELECT COUNT(*) AS n FROM sessions");
    expect(Number(rows.rows[0].n)).toBe(0);
  });

  it("cadangan buatan tangan yang memuat sesi tidak pernah memulihkan sesi", async () => {
    const { user, session } = await seedAccountWithSession();
    const full = await exportOpsBackup(source.client, NOW_ISO, { policy: { excludeTables: [], redactColumns: {} } });
    expect(full.tables.sessions.rows.length).toBeGreaterThan(0); // kebijakan kosong ⇒ sesi ikut diekspor

    const summary = await restoreOpsBackup(target.client, parseOpsBackup(serializeOpsBackup(full)));
    expect(summary.tables.sessions).toBeUndefined();
    const rows = await target.client.execute("SELECT COUNT(*) AS n FROM sessions");
    expect(Number(rows.rows[0].n)).toBe(0);
    expect(await loadSession(target.db, session.signedValue, T0, SECRET)).toBeNull();
    expect(user.id).toBeTruthy();
  });
});
