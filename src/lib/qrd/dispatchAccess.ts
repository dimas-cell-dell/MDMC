import type { RoleDefinition } from "@/lib/auth/roles";

/**
 * Alasan tombol pengerahan QRD harus nonaktif untuk peran tertentu, atau `null` bila peran boleh mengerahkan.
 * Sumber kebenaran tetap izin `qrd:dispatch` pada tabel peran (server menolak 403 bila dilanggar); fungsi ini hanya
 * memberi tahu pengguna SEBELUM klik. Pimpinan Persyarikatan tidak mengerahkan lewat QRD (aturan dua jalur): jalurnya
 * "Jalur Pimpinan".
 */
export function qrdDispatchBlockedReason(role: Pick<RoleDefinition, "jabatan" | "orgType" | "permissions">): string | null {
  if (role.permissions.includes("qrd:dispatch")) return null;
  if (role.orgType === "pimpinan") {
    return `Peran aktif (${role.jabatan}) adalah Pimpinan Persyarikatan dan tidak memiliki izin pengerahan QRD. Pimpinan bertindak lewat Jalur Pimpinan; pengerahan QRD dilakukan unit MDMC atau Meja Tanggap Darurat.`;
  }
  return `Peran aktif (${role.jabatan}) tidak memiliki izin pengerahan QRD. Ganti ke peran MDMC yang berwenang.`;
}
