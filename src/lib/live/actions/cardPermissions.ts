/**
 * N25-8/9 - izin mengubah Kartu Tindakan dan koreksi dampak pada klien. Sama dengan `canManageLiveLifecycleStatus`
 * (sisi server memeriksa ulang); modul ini bebas impor basis data agar aman dibundel ke klien.
 */
import type { RoleDefinition } from "@/lib/auth/roles";

export const CARD_ACTION_REQUIRED_NOTICE =
  "Mengubah kartu tindakan atau mengoreksi angka memerlukan masuk (login) sebagai Koordinator, Operator Pusdalops, atau Pimpinan MDMC.";

export function canManageLiveCards(role: Pick<RoleDefinition, "permissions"> | null | undefined): boolean {
  if (!role) return false;
  return (
    role.permissions.includes("koordinasi:send") ||
    role.permissions.includes("posko:manage") ||
    role.permissions.includes("meal:manage")
  );
}
