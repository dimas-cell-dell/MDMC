/**
 * Pembantu tes (N21-2): membuat akun uji + sesi nyata pada `opsDb` global dan mengembalikan header `cookie` yang
 * dipakai handler rute. Dipakai tes lama yang memanggil rute tulis Mode Live — hanya PENYIAPAN yang berubah
 * (login nyata menggantikan header peran demo); ekspektasi tes tidak diubah.
 *
 * Syarat: `getReadyOpsDb()` sudah mengarah ke basis data tes (mis. `MDIS_DB_URL=":memory:"` + `resetGlobalDbForTests()`).
 * Tidak ada kata sandi/rahasia nyata: akun berdomain `.test` dengan kata sandi acak yang dibuang setelah sesi dibuat.
 */
import { eq } from "drizzle-orm";
import { getReadyOpsDb } from "@/db";
import { users } from "@/db/schema";
import { AUTH_CONFIG } from "@/lib/auth/config";
import { generatePassword } from "@/lib/auth/password";
import type { RoleId } from "@/lib/auth/roles";
import { createSession } from "@/lib/auth/session";
import { createUser } from "@/lib/auth/userStore";

export function testUsername(roleId: RoleId): string {
  return `uji.${roleId.replace(/_/g, ".")}@mdmc.test`;
}

/** Memastikan akun uji untuk peran ada (dibuat sekali) dan mengembalikan id-nya. */
export async function ensureTestUser(roleId: RoleId): Promise<string> {
  const { db } = await getReadyOpsDb();
  const username = testUsername(roleId);
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
  if (existing[0]) return existing[0].id;
  const created = await createUser(
    db,
    {
      username,
      displayName: `Akun Uji ${roleId}`,
      roleId,
      password: generatePassword(),
      createdBy: "sistem_uji",
    },
    new Date()
  );
  if (!created.ok) throw new Error(`Gagal membuat akun uji: ${created.error}`);
  return created.user.id;
}

/** Sesi baru untuk peran tertentu ⇒ `{ cookie: "mdis_session=…" }` (digabung dengan `extra`). */
export async function liveSessionHeaders(
  roleId: RoleId,
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  const userId = await ensureTestUser(roleId);
  const { db } = await getReadyOpsDb();
  const session = await createSession(db, userId, new Date());
  return { ...extra, cookie: `${AUTH_CONFIG.sessionCookieName}=${session.signedValue}` };
}
