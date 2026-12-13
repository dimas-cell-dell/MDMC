/**
 * N21-2 — toko akun pengguna Mode Live (`users` pada `opsDb`). Hash kata sandi TIDAK PERNAH keluar dari modul ini
 * lewat `UserRecord`; hanya {@link getUserCredentialByUsername} (dipakai layanan masuk) yang membawanya.
 *
 * Pembuatan akun hanya oleh pemanggil yang sudah memeriksa kewenangan `admin_pusat` (rute) atau skrip lokal
 * (`auth:create-user`, seed akun uji). Semua perubahan tercatat ke `audit_logs_ops` tanpa rahasia.
 */
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { MdisDb } from "@/db";
import { users, type UserRow } from "@/db/schema";
import { appendOpsAudit } from "@/lib/audit/opsAudit";
import { ROLE_DEFAULT_ORG_UNIT, isValidOrgUnitId } from "./orgBinding";
import { hashPassword, validatePasswordStrength } from "./password";
import { isValidRoleId, type RoleId } from "./roles";
import { revokeUserSessions } from "./session";

export type UserStatus = "aktif" | "nonaktif";

export interface UserRecord {
  id: string;
  username: string;
  displayName: string;
  roleId: RoleId;
  orgUnitId: string;
  status: UserStatus;
  mustChangePassword: boolean;
  failedAttempts: number;
  lockedUntil: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface UserCredential extends UserRecord {
  passwordHash: string | null;
}

export interface CreateUserInput {
  username: string;
  displayName: string;
  roleId: RoleId;
  /** Bawaan: unit bawaan peran (`ROLE_DEFAULT_ORG_UNIT`). */
  orgUnitId?: string;
  password: string;
  mustChangePassword?: boolean;
  /** Peran/aktor pembuat untuk audit (mis. `admin_pusat`, `skrip_lokal`). */
  createdBy: string;
}

export type CreateUserErrorCode =
  | "INVALID_USERNAME"
  | "USERNAME_TAKEN"
  | "INVALID_ROLE"
  | "INVALID_NAME"
  | "INVALID_ORG_UNIT"
  | "WEAK_PASSWORD";

export type CreateUserResult =
  | { ok: true; user: UserRecord }
  | { ok: false; code: CreateUserErrorCode; error: string };

const USERNAME_PATTERN =
  /^[a-z0-9][a-z0-9._+-]{1,62}[a-z0-9](?:@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24})?$/;
const USERNAME_MAX = 120;
const DISPLAY_NAME_MAX = 80;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidUsername(normalized: string): boolean {
  return normalized.length <= USERNAME_MAX && USERNAME_PATTERN.test(normalized);
}

function toRecord(row: UserRow): UserRecord {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    roleId: row.roleId as RoleId,
    orgUnitId: row.orgUnitId,
    status: row.status === "nonaktif" ? "nonaktif" : "aktif",
    mustChangePassword: row.mustChangePassword,
    failedAttempts: row.failedAttempts,
    lockedUntil: row.lockedUntil,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
    updatedAt: row.updatedAt,
    lastLoginAt: row.lastLoginAt,
  };
}

export async function createUser(db: MdisDb, input: CreateUserInput, now: Date): Promise<CreateUserResult> {
  const username = normalizeUsername(input.username);
  if (!isValidUsername(username)) {
    return {
      ok: false,
      code: "INVALID_USERNAME",
      error: "Nama pengguna 3–120 karakter: huruf kecil, angka, titik, garis bawah/tengah, opsional @domain.",
    };
  }
  if (!isValidRoleId(input.roleId)) {
    return { ok: false, code: "INVALID_ROLE", error: "Peran tidak dikenal." };
  }
  const displayName = input.displayName.trim();
  if (displayName.length < 1 || displayName.length > DISPLAY_NAME_MAX) {
    return { ok: false, code: "INVALID_NAME", error: `Nama tampilan 1–${DISPLAY_NAME_MAX} karakter.` };
  }
  const orgUnitId = input.orgUnitId ?? ROLE_DEFAULT_ORG_UNIT[input.roleId];
  if (!isValidOrgUnitId(orgUnitId)) {
    return { ok: false, code: "INVALID_ORG_UNIT", error: "Unit organisasi tidak valid." };
  }
  const weak = validatePasswordStrength(input.password, { username });
  if (weak) return { ok: false, code: "WEAK_PASSWORD", error: weak };

  const existing = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
  if (existing.length > 0) {
    return { ok: false, code: "USERNAME_TAKEN", error: "Nama pengguna sudah dipakai." };
  }

  const nowIso = now.toISOString();
  const passwordHash = await hashPassword(input.password);
  const id = `usr_${randomUUID()}`;
  try {
    await db.insert(users).values({
      id,
      username,
      displayName,
      roleId: input.roleId,
      orgUnitId,
      passwordHash,
      mustChangePassword: input.mustChangePassword ?? false,
      status: "aktif",
      failedAttempts: 0,
      lockedUntil: null,
      createdAt: nowIso,
      createdBy: input.createdBy,
      updatedAt: nowIso,
      lastLoginAt: null,
    });
  } catch (error) {
    // Balapan dua pembuatan nama pengguna yang sama: batasan UNIQUE basis data menang.
    const again = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
    if (again.length > 0) return { ok: false, code: "USERNAME_TAKEN", error: "Nama pengguna sudah dipakai." };
    throw error;
  }

  await appendOpsAudit(db, {
    at: nowIso,
    actorRole: input.createdBy,
    action: "auth.user_created",
    entityType: "user",
    entityId: id,
    detail: { roleId: input.roleId, orgUnitId, mustChangePassword: input.mustChangePassword ?? false },
  });

  const created = await getUserById(db, id);
  if (!created) throw new Error("Akun baru tidak terbaca setelah disimpan.");
  return { ok: true, user: created };
}

export async function getUserById(db: MdisDb, id: string): Promise<UserRecord | null> {
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0] ? toRecord(rows[0]) : null;
}

/** Hanya untuk layanan masuk: membawa `passwordHash`. `normalizedUsername` harus sudah dinormalisasi. */
export async function getUserCredentialByUsername(
  db: MdisDb,
  normalizedUsername: string
): Promise<UserCredential | null> {
  const rows = await db.select().from(users).where(eq(users.username, normalizedUsername)).limit(1);
  return rows[0] ? { ...toRecord(rows[0]), passwordHash: rows[0].passwordHash } : null;
}

export async function getUserCredentialById(db: MdisDb, id: string): Promise<UserCredential | null> {
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0] ? { ...toRecord(rows[0]), passwordHash: rows[0].passwordHash } : null;
}

export async function listUsers(db: MdisDb): Promise<UserRecord[]> {
  const rows = await db.select().from(users).orderBy(users.username);
  return rows.map(toRecord);
}

/** Menonaktifkan akun mencabut seluruh sesinya; mengaktifkan kembali tidak menghidupkan sesi lama. */
export async function setUserStatus(db: MdisDb, id: string, status: UserStatus, now: Date): Promise<boolean> {
  const updated = await db
    .update(users)
    .set({ status, updatedAt: now.toISOString() })
    .where(eq(users.id, id))
    .returning({ id: users.id });
  if (updated.length === 0) return false;
  if (status === "nonaktif") await revokeUserSessions(db, id, now);
  return true;
}

/** Menambah hitungan gagal; mengunci akun bila mencapai `maxFailed`. Mengembalikan keadaan baru. */
export async function recordFailedAttempt(
  db: MdisDb,
  userId: string,
  now: Date,
  options: { maxFailed: number; lockoutSeconds: number }
): Promise<{ failedAttempts: number; lockedUntil: string | null; justLocked: boolean }> {
  const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const row = rows[0];
  if (!row) return { failedAttempts: 0, lockedUntil: null, justLocked: false };
  const failed = row.failedAttempts + 1;
  const nowIso = now.toISOString();
  if (failed >= options.maxFailed) {
    const lockedUntil = new Date(now.getTime() + options.lockoutSeconds * 1000).toISOString();
    await db.update(users).set({ failedAttempts: 0, lockedUntil, updatedAt: nowIso }).where(eq(users.id, userId));
    return { failedAttempts: 0, lockedUntil, justLocked: true };
  }
  await db.update(users).set({ failedAttempts: failed, updatedAt: nowIso }).where(eq(users.id, userId));
  return { failedAttempts: failed, lockedUntil: row.lockedUntil, justLocked: false };
}

export async function recordSuccessfulLogin(db: MdisDb, userId: string, now: Date): Promise<void> {
  const nowIso = now.toISOString();
  await db
    .update(users)
    .set({ failedAttempts: 0, lockedUntil: null, lastLoginAt: nowIso, updatedAt: nowIso })
    .where(eq(users.id, userId));
}

/** Mengganti hash kata sandi (sudah dihash). Membuka kunci dan mengatur ulang hitungan gagal. */
export async function setPasswordHash(
  db: MdisDb,
  userId: string,
  passwordHash: string,
  options: { mustChangePassword: boolean },
  now: Date
): Promise<boolean> {
  const updated = await db
    .update(users)
    .set({
      passwordHash,
      mustChangePassword: options.mustChangePassword,
      failedAttempts: 0,
      lockedUntil: null,
      updatedAt: now.toISOString(),
    })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return updated.length > 0;
}

export async function countActiveUsers(db: MdisDb): Promise<number> {
  const rows = await db
    .select({ n: sql<number>`count(*)` })
    .from(users)
    .where(and(eq(users.status, "aktif")));
  return Number(rows[0]?.n ?? 0);
}
