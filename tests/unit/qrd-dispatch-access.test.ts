import { describe, expect, it } from "vitest";
import { ALL_ROLES, ROLE_MAP } from "@/lib/auth/roles";
import { qrdDispatchBlockedReason } from "@/lib/qrd/dispatchAccess";

/**
 * Tombol pengerahan QRD harus nonaktif BESERTA alasannya untuk peran yang tidak punya izin `qrd:dispatch`
 * (Pimpinan Persyarikatan tidak mengerahkan lewat QRD; jalurnya "Jalur Pimpinan"), bukan baru ditolak 403 setelah klik.
 */
describe("qrdDispatchBlockedReason", () => {
  it("Pimpinan PDM (tanpa izin) diblokir dengan alasan yang menyebut Jalur Pimpinan", () => {
    const reason = qrdDispatchBlockedReason(ROLE_MAP.pimpinan_pdm_bantul);
    expect(reason).toContain("Ketua PDM Bantul (Demo)");
    expect(reason).toContain("Jalur Pimpinan");
  });

  it("peran MDMC dengan izin tidak diblokir", () => {
    expect(qrdDispatchBlockedReason(ROLE_MAP.operator_pusat)).toBeNull();
    expect(qrdDispatchBlockedReason(ROLE_MAP.operator_bantul)).toBeNull();
    expect(qrdDispatchBlockedReason(ROLE_MAP.admin_pusat)).toBeNull();
  });

  it("konsisten dengan tabel peran: diblokir persis bila izin qrd:dispatch tidak ada", () => {
    for (const role of ALL_ROLES) {
      const has = role.permissions.includes("qrd:dispatch");
      expect(qrdDispatchBlockedReason(role) === null, role.id).toBe(has);
    }
  });

  it("peran non-pimpinan tanpa izin (relawan) tidak disuruh ke Jalur Pimpinan", () => {
    const reason = qrdDispatchBlockedReason(ROLE_MAP.relawan_sleman);
    expect(reason).not.toBeNull();
    expect(reason).not.toContain("Jalur Pimpinan");
  });
});
