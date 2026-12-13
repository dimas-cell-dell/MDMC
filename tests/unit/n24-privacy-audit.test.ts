/**
 * N24-2 - audit privasi: pemindai murni (nomor HP, rekening, NIK, email, nama berhonorifik) + hasil nyata pada repositori.
 * Aturan AGENTS.md §4.8 & master L3: tidak ada nama orang/nomor HP/rekening nyata di repositori.
 */
import { describe, expect, it } from "vitest";
import {
  PRIVACY_ALLOW_MARKER,
  parseFictionalNames,
  scanRepositoryForPrivacy,
  scanTextForPrivacy,
} from "@/lib/security/privacyScan";

const CSV = "id,nama,jenis_kelamin,kategori,data_status\nFKT-001,Adi Pratama,L,relawan,SIMULASI\nFKT-002,Siti Wibowo,P,warga,SIMULASI\n";
const names = parseFictionalNames(CSV);

function kinds(text: string): string[] {
  return scanTextForPrivacy(text, { fictionalNames: names }).map((f) => f.kind);
}

describe("N24-2 audit privasi - pemindai murni", () => {
  it("mem-parse daftar nama fiktif (nama lengkap dan kata per kata, tanpa huruf besar/kecil)", () => {
    expect(names.has("adi pratama")).toBe(true);
    expect(names.has("siti")).toBe(true);
    expect(names.has("nama")).toBe(false);
  });

  it("nomor HP berpola nyata ditandai; nomor fiktif berawalan 0812-0000 atau berlabel SIMULASI diterima", () => {
    expect(kinds('const hp = "081234567890";')).toEqual(["telepon"]);
    expect(kinds('kontak +62 812 3456 7890')).toEqual(["telepon"]);
    expect(kinds('const hp = "0812-0000-0101";')).toEqual([]);
    expect(kinds("hubungi 0857-1111-2222 (SIMULASI)")).toEqual([]);
  });

  it("nomor identitas 16 digit (NIK) selalu ditandai kecuali ada penanda pengecualian", () => {
    expect(kinds("nik: 3404010101010001")).toEqual(["nik"]);
    expect(kinds(`nik: 3404010101010001 // ${PRIVACY_ALLOW_MARKER}`)).toEqual([]);
    expect(kinds("hash 3404010101010001abc")).toEqual([]); // bukan angka mandiri
  });

  it("rekening bank: ditandai bila tidak berlabel fiktif/SIMULASI", () => {
    expect(kinds("Transfer ke rekening BCA 1234567890 atas nama lembaga")).toEqual(["rekening"]);
    expect(kinds('rekeningFiktif: "BSI 7000-0000-2026 (SIMULASI Lazismu DIY)"')).toEqual([]);
  });

  it("email: hanya domain uji/fiktif (.test, .invalid, example, contoh, localhost) yang diterima", () => {
    expect(kinds("hubungi ahmad@gmail.com")).toEqual(["email"]);
    expect(kinds("akun admin@mdmc.test")).toEqual([]);
    expect(kinds("akun x@contoh.org dan y@example.com")).toEqual([]);
    expect(kinds('import "@types/node"')).toEqual([]);
  });

  it("nama berhonorifik yang bukan daftar fiktif ditandai; nama fiktif dan kata umum diterima", () => {
    expect(kinds("Bapak Suharto membuka acara")).toEqual(["nama"]);
    expect(kinds("Dr. Rahmat Hidayat hadir")).toEqual(["nama"]);
    expect(kinds("Pak Adi akan menyiapkan perahu")).toEqual([]);
    expect(kinds("Ibu Hamil dan Lansia")).toEqual([]);
  });

  it("temuan tidak memuat nilai utuh (pratinjau tersamar) dan menyebut nomor baris", () => {
    const [finding] = scanTextForPrivacy("baris1\nhp 081234567890", { fictionalNames: names });
    expect(finding.line).toBe(2);
    expect(finding.preview).not.toContain("081234567890");
  });
});

describe("N24-2 audit privasi - repositori", () => {
  it("memindai berkas terlacak dan menemukan 0 temuan (nama/HP/rekening/NIK/email nyata)", () => {
    const report = scanRepositoryForPrivacy(process.cwd());
    expect(report.scannedFiles).toBeGreaterThan(300);
    expect(report.findings.map((f) => `${f.file}:${f.line} ${f.kind}`)).toEqual([]);
  });
});
