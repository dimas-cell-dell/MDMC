/**
 * N21-2 — seed akun UJI Mode Live (`npm.cmd run db:seed` / `npm.cmd run auth:seed`).
 *
 * Aturan (L3 + AGENTS.md §4.8):
 *  - hanya akun FIKTIF berdomain `@mdmc.test`, satu per peran; nama tampilan = jabatan (tanpa nama orang);
 *  - kata sandi ACAK, dikembalikan SEKALI kepada pemanggil untuk dicetak ke konsol; yang tersimpan hanya hash scrypt;
 *    tidak pernah ditulis ke berkas, repo, atau log;
 *  - idempoten: akun yang sudah ada dilewati (tanpa memutar kata sandi) kecuali `rotate` (kata sandi baru + semua sesi
 *    dicabut);
 *  - tidak berjalan di produksi kecuali `MDIS_ALLOW_TEST_ACCOUNTS=1` diatur secara eksplisit.
 */
import { eq } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { users } from "@/db/schema";
import { appendOpsAudit } from "@/lib/audit/opsAudit";
import { ROLE_DEFAULT_ORG_UNIT } from "./orgBinding";
import { generatePassword, hashPassword } from "./password";
import { ALL_ROLES, type RoleId } from "./roles";
import { revokeUserSessions } from "./session";
import { createUser, normalizeUsername, setPasswordHash } from "./userStore";

export const SEED_ACCOUNT_DOMAIN = "mdmc.test";
const SEED_ACTOR = "seed_lokal";

export type SeedAction = "dibuat" | "dilewati" | "diputar";

export interface SeededAccount {
  username: string;
  roleId: RoleId;
  jabatan: string;
  orgUnitId: string;
  action: SeedAction;
  /** Hanya ada saat `dibuat`/`diputar`. Tampilkan sekali lalu buang; jangan disimpan. */
  oneTimePassword?: string;
}

export function seedUsernameForRole(roleId: RoleId): string {
  return `${roleId.replace(/_/g, ".")}@${SEED_ACCOUNT_DOMAIN}`;
}

/** Akun uji tidak dibuat di produksi kecuali diizinkan eksplisit (`MDIS_ALLOW_TEST_ACCOUNTS=1`). */
export function shouldSeedTestAccounts(env: { NODE_ENV?: string; MDIS_ALLOW_TEST_ACCOUNTS?: string }): boolean {
  if (env.NODE_ENV !== "production") return true;
  return env.MDIS_ALLOW_TEST_ACCOUNTS === "1";
}

export async function seedTestAccounts(
  db: MdisDb,
  now: Date,
  options: { rotate?: boolean } = {}
): Promise<SeededAccount[]> {
  const result: SeededAccount[] = [];
  for (const role of ALL_ROLES) {
    const username = normalizeUsername(seedUsernameForRole(role.id));
    const orgUnitId = ROLE_DEFAULT_ORG_UNIT[role.id];
    const base = { username, roleId: role.id, jabatan: role.jabatan, orgUnitId };

    const existing = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
    if (existing[0]) {
      if (!options.rotate) {
        result.push({ ...base, action: "dilewati" });
        continue;
      }
      const oneTimePassword = generatePassword();
      await setPasswordHash(db, existing[0].id, await hashPassword(oneTimePassword), { mustChangePassword: false }, now);
      await revokeUserSessions(db, existing[0].id, now);
      await appendOpsAudit(db, {
        at: now.toISOString(),
        actorRole: SEED_ACTOR,
        action: "auth.password_reset",
        entityType: "user",
        entityId: existing[0].id,
        detail: { via: "auth:seed --rotate", targetRoleId: role.id },
      });
      result.push({ ...base, action: "diputar", oneTimePassword });
      continue;
    }

    const oneTimePassword = generatePassword();
    const created = await createUser(
      db,
      {
        username,
        displayName: `Akun Uji — ${role.jabatan}`.slice(0, 80),
        roleId: role.id,
        orgUnitId,
        password: oneTimePassword,
        // Akun uji lokal: kata sandi acak dicetak sekali ke konsol pembuatnya; tidak dipaksa ganti agar demo lancar.
        mustChangePassword: false,
        createdBy: SEED_ACTOR,
      },
      now
    );
    if (!created.ok) {
      throw new Error(`Seed akun ${username} gagal: ${created.error}`);
    }
    result.push({ ...base, action: "dibuat", oneTimePassword });
  }
  return result;
}
