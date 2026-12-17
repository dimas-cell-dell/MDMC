import { describe, expect, it } from "vitest";
import { scanTextForPrivacy } from "@/lib/security/privacyScan";

/**
 * Nama jalan dan nama resmi fasilitas publik yang memuat gelar bukan nama orang pribadi (AGENTS.md §4.8). Pengecualian
 * dibuat sempit: awalan jalan ("Jl."/"Jalan") dan daftar nama fasilitas tertentu; nama berhonorifik lain tetap terdeteksi.
 */
const context = { fictionalNames: new Set<string>() };

describe("privacyScan: nama jalan dan nama resmi fasilitas", () => {
  it("nama jalan berawalan Jl./Jalan tidak dianggap nama orang", () => {
    expect(scanTextForPrivacy("alamat Jl. KH Ahmad Dahlan No. 20, Yogyakarta", context)).toEqual([]);
    expect(scanTextForPrivacy("Jalan KH Ahmad Dahlan, Kota Yogyakarta", context)).toEqual([]);
  });

  it("nama resmi fasilitas yang terdaftar tidak dianggap nama orang", () => {
    expect(scanTextForPrivacy("rumah_sakit,RS Gigi Dan Mulut UGM Prof. Soedomo,Sleman", context)).toEqual([]);
  });

  it("nama berhonorifik lain tetap terdeteksi (kontrol negatif)", () => {
    expect(scanTextForPrivacy("Hubungi Bapak Sutrisno Widodo", context)).toHaveLength(1); // privacy-scan:allow
    expect(scanTextForPrivacy("Ketua: Prof. Hartono Wijaya", context)).toHaveLength(1); // privacy-scan:allow
    expect(scanTextForPrivacy("kontak KH Ahmad Fauzi", context)).toHaveLength(1); // privacy-scan:allow
  });
});
