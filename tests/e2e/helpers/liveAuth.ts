/**
 * N21-2 — pembantu E2E Mode Live: akun uji + sesi NYATA pada opsDb yang sama dengan server uji.
 *
 * Mengapa langsung ke basis data: rute tulis Mode Live kini menuntut sesi valid (401 `SESSION_REQUIRED`), sedangkan
 * `POST /api/v1/auth/users` baru bisa dipakai setelah ada admin. Pembantu ini membuat akun uji melalui pustaka yang
 * SAMA dengan server (`createUser`, `createSession`) lalu menyerahkan cookie `mdis_session` yang ditandatangani.
 *
 * Syarat lingkungan (diatur `playwright.config.ts`):
 *  - `MDIS_SESSION_SECRET` identik untuk server uji dan proses uji ini (warisan env dari proses Playwright);
 *  - `MDIS_DB_URL` / `MDIS_OPS_DB_URL` identik ⇒ `createOpsDb()` membuka berkas opsDb yang sama dengan server
 *    (mis. `MDIS_DB_URL=file:./data/verify.db` ⇒ `data/verify-ops.db`).
 * Hanya dipakai terhadap basis data UJI hermetik. Kata sandi dibuat acak per pemanggilan dan tidak pernah ditulis ke
 * disk; akun berdomain `.test` (fiktif).
 */
import type { BrowserContext, Page } from "@playwright/test";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "../../../src/db";
import { AUTH_CONFIG } from "../../../src/lib/auth/config";
import { generatePassword, hashPassword } from "../../../src/lib/auth/password";
import type { RoleId } from "../../../src/lib/auth/roles";
import { createSession } from "../../../src/lib/auth/session";
import { createUser, getUserCredentialByUsername, setPasswordHash, setUserStatus } from "../../../src/lib/auth/userStore";

export interface LiveTestAccount {
  userId: string;
  username: string;
  /** Kata sandi acak akun ini (hanya di memori proses uji). */
  password: string;
  roleId: RoleId;
}

let connection: Promise<DbConnection> | undefined;

async function opsConnection(): Promise<DbConnection> {
  connection ??= (async () => {
    const conn = createOpsDb();
    await ensureOpsSchema(conn.client);
    return conn;
  })();
  return connection;
}

export function e2eUsername(roleId: RoleId, tag?: string): string {
  const suffix = tag ? `.${tag}` : "";
  return `e2e.${roleId.replace(/_/g, ".")}${suffix}@mdmc.test`;
}

/**
 * Menyiapkan akun uji untuk `roleId` (+ `tag` agar tiap skenario punya akun sendiri) dengan kata sandi acak BARU —
 * dibuat bila belum ada, bila sudah ada kata sandinya diputar, dibuka kuncinya, dan diaktifkan kembali.
 */
export async function provisionLiveAccount(
  roleId: RoleId,
  options: { tag?: string; mustChangePassword?: boolean } = {}
): Promise<LiveTestAccount> {
  const { db } = await opsConnection();
  const username = e2eUsername(roleId, options.tag);
  const password = generatePassword();
  const mustChangePassword = options.mustChangePassword ?? false;
  const now = new Date();

  const existing = await getUserCredentialByUsername(db, username);
  if (existing) {
    await setPasswordHash(db, existing.id, await hashPassword(password), { mustChangePassword }, now);
    await setUserStatus(db, existing.id, "aktif", now);
    return { userId: existing.id, username, password, roleId };
  }

  const created = await createUser(
    db,
    { username, displayName: `Akun Uji E2E ${roleId}`, roleId, password, mustChangePassword, createdBy: "sistem_uji_e2e" },
    now
  );
  if (!created.ok) throw new Error(`Gagal membuat akun uji E2E (${created.code}): ${created.error}`);
  return { userId: created.user.id, username, password, roleId };
}

const sessionValues = new Map<string, Promise<string>>();

/** Nilai cookie sesi (ditandatangani) untuk peran ini; satu sesi dipakai ulang selama proses uji berjalan. */
export function liveSessionValue(roleId: RoleId): Promise<string> {
  let value = sessionValues.get(roleId);
  if (!value) {
    value = (async () => {
      const account = await provisionLiveAccount(roleId, { tag: "sesi" });
      const { db } = await opsConnection();
      const session = await createSession(db, account.userId, new Date());
      return session.signedValue;
    })();
    sessionValues.set(roleId, value);
  }
  return value;
}

/** Sesi BARU (tidak dipakai ulang) untuk akun tertentu — mis. skenario keluar yang mencabut sesinya. */
export async function createFreshSession(account: LiveTestAccount): Promise<string> {
  const { db } = await opsConnection();
  const session = await createSession(db, account.userId, new Date());
  return session.signedValue;
}

/** Header `cookie` untuk `request.get/post/...` (APIRequestContext tanpa cookie jar peramban). */
export async function liveHeaders(
  roleId: RoleId,
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  return { ...extra, cookie: `${AUTH_CONFIG.sessionCookieName}=${await liveSessionValue(roleId)}` };
}

/** Memasang cookie sesi pada konteks peramban (dipakai `page.goto`, `page.request`, dan seluruh tab konteks). */
export async function signInContext(
  context: BrowserContext,
  signedValue: string
): Promise<void> {
  await context.addCookies([
    {
      name: AUTH_CONFIG.sessionCookieName,
      value: signedValue,
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
      secure: false,
      sameSite: "Lax",
    },
  ]);
}

/** Masuk sebagai peran tertentu pada halaman uji (sesi bersama, tanpa mengisi formulir). */
export async function signInPageAs(page: Page, roleId: RoleId): Promise<void> {
  await signInContext(page.context(), await liveSessionValue(roleId));
}
