/**
 * N21-2 — bentuk pengguna yang boleh keluar ke klien (tanpa hash kata sandi, tanpa token). Satu tempat agar rute
 * `login`, `me`, dan manajemen pengguna konsisten.
 */
import { ROLE_MAP, type RoleId } from "./roles";
import type { UserRecord } from "./userStore";

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  roleId: RoleId;
  jabatan: string;
  unit: string;
  orgUnitId: string;
}

export function toPublicUser(user: {
  id: string;
  username: string;
  displayName: string;
  roleId: RoleId;
  orgUnitId: string;
}): PublicUser {
  const role = ROLE_MAP[user.roleId];
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    roleId: user.roleId,
    jabatan: role?.jabatan ?? user.roleId,
    unit: role?.unit ?? "",
    orgUnitId: user.orgUnitId,
  };
}

export interface AdminUserView extends PublicUser {
  status: "aktif" | "nonaktif";
  mustChangePassword: boolean;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  createdBy: string;
}

/** Tampilan untuk `admin_pusat` (daftar/kelola akun). Tetap tanpa hash dan tanpa kata sandi sekali pakai. */
export function toAdminUserView(user: UserRecord): AdminUserView {
  return {
    ...toPublicUser(user),
    status: user.status,
    mustChangePassword: user.mustChangePassword,
    lockedUntil: user.lockedUntil,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    createdBy: user.createdBy,
  };
}