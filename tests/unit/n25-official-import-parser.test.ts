/**
 * N25-10 - parser murni tabel "Laporan Penanganan" BNPB/BPBD (impor manusia). Semua fixture SINTETIS: bentuk tabel meniru
 * laporan resmi, angkanya dari enam kejadian prompt §1; tanpa nama orang, nomor telepon, atau rekening nyata (I-12).
 */
import { describe, expect, it } from "vitest";
import { parseOfficialReportTable } from "@/lib/live/officialImport/officialReportParser";

const T = "\t";
const tsv = (rows: string[][]): string => rows.map((r) => r.join(T)).join("\n");

// Dua baris kepala (sel digabung: "Terdampak" dan "Mengungsi" menaungi KK/Jiwa), baris provinsi, sel provinsi/kabupaten kosong
// (digabung), "-" = kosong, angka berpemisah titik, baris total.
const HEADER_1 = ["Provinsi", "Kabupaten/Kota", "Jenis Kejadian", "Kecamatan", "Desa", "Terdampak", "", "Rumah Rusak Berat", "Rumah Terendam", "Mengungsi", "", "Meninggal"];
const HEADER_2 = ["", "", "", "", "", "KK", "Jiwa", "", "", "KK", "Jiwa", ""];

function sixRowReport(): string {
  return [
    "LAPORAN PENANGANAN BENCANA - BNPB",
    "Tanggal laporan: 12 Desember 2026",
    "Periode: 10-12 Desember 2026",
    tsv([HEADER_1, HEADER_2]),
    tsv([["DKI Jakarta", "Jakarta Selatan", "Banjir", "-", "-", "-", "140", "-", "-", "-", "-", "-"]]),
    tsv([["Banten", "Kab. Tangerang", "Banjir", "1", "1", "-", "-", "-", "-", "100", "-", "-"]]),
    tsv([["Jawa Timur", "Kab. Trenggalek", "Tanah Longsor", "1", "1", "11", "17", "-", "-", "-", "-", "-"]]),
    tsv([["Sumatera Barat", "Kab. Padang Pariaman", "Banjir & Longsor", "8", "-", "118", "472", "-", "-", "2", "-", "-"]]),
    tsv([["Nusa Tenggara Barat", "Kab. Bima", "Banjir", "1", "4", "116", "422", "-", "49", "-", "-", "-"]]),
    tsv([["", "Kab. Dompu", "Banjir", "-", "3", "23", "-", "-", "-", "-", "-", "-"]]),
    tsv([["", "JUMLAH", "", "11", "9", "268", "1.051", "0", "49", "102", "0", "0"]]),
  ].join("\n");
}

describe("parseOfficialReportTable - enam baris prompt §1 (sintetis)", () => {
  const parsed = parseOfficialReportTable(sixRowReport());

  it("menghasilkan enam baris dan mengecualikan baris total", () => {
    expect(parsed.rows).toHaveLength(6);
    expect(parsed.skipped.some((s) => s.reason === "total")).toBe(true);
    expect(parsed.rows.map((r) => r.regency)).toEqual([
      "Jakarta Selatan",
      "Kab. Tangerang",
      "Kab. Trenggalek",
      "Kab. Padang Pariaman",
      "Kab. Bima",
      "Kab. Dompu",
    ]);
  });

  it("memetakan kolom bertingkat (Terdampak/Mengungsi x KK/Jiwa) ke bidang dampak yang tepat", () => {
    const [jaksel, tangerang, trenggalek, padang, bima, dompu] = parsed.rows;
    expect(jaksel.values).toEqual({ jiwaTerdampak: 140 });
    expect(tangerang.values).toEqual({ kecamatanTerdampak: 1, desaTerdampak: 1, mengungsiKk: 100 });
    expect(trenggalek.values).toEqual({ kecamatanTerdampak: 1, desaTerdampak: 1, kkTerdampak: 11, jiwaTerdampak: 17 });
    expect(padang.values).toEqual({ kecamatanTerdampak: 8, kkTerdampak: 118, jiwaTerdampak: 472, mengungsiKk: 2 });
    expect(bima.values).toEqual({ kecamatanTerdampak: 1, desaTerdampak: 4, kkTerdampak: 116, jiwaTerdampak: 422, rumahTerendam: 49 });
    expect(dompu.values).toEqual({ desaTerdampak: 3, kkTerdampak: 23 });
  });

  it('"-" berarti kosong (bidang tidak ada), bukan 0', () => {
    for (const row of parsed.rows) {
      for (const value of Object.values(row.values)) expect(value).toBeGreaterThan(0);
    }
    expect(parsed.rows[0].values.kkTerdampak).toBeUndefined();
    expect(parsed.rows[5].values.jiwaTerdampak).toBeUndefined();
  });

  it("sel provinsi yang digabung (kosong) mewarisi baris di atasnya; jenis bencana dipetakan", () => {
    expect(parsed.rows[5].province).toBe("Nusa Tenggara Barat");
    expect(parsed.rows[3].hazards).toEqual(["banjir", "longsor"]);
    expect(parsed.rows[2].hazards).toEqual(["longsor"]);
  });

  it("menarik metadata dokumen: judul, penerbit, tanggal, periode", () => {
    expect(parsed.meta.title).toMatch(/LAPORAN PENANGANAN/);
    expect(parsed.meta.publisher).toBe("BNPB");
    expect(parsed.meta.documentDate).toBe("2026-12-12");
    expect(parsed.meta.period).toMatch(/10-12 Desember 2026/);
  });

  it("menyimpan baris asli setiap baris untuk pratinjau berdampingan", () => {
    expect(parsed.rows[3].rawLine).toContain("Padang Pariaman");
    expect(parsed.rows[3].rawLine).toContain("472");
  });
});

describe("parseOfficialReportTable - kasus sulit", () => {
  it("angka berpemisah titik dan koma ribuan terbaca utuh; desimal ditolak dengan peringatan", () => {
    const text = tsv([
      ["Provinsi", "Kabupaten/Kota", "Kejadian", "KK", "Jiwa"],
      ["Aceh", "Kab. Aceh Utara", "Banjir", "1.234", "4,567"],
      ["Aceh", "Kab. Pidie", "Banjir", "12,5", "300"],
    ]);
    const parsed = parseOfficialReportTable(text);
    expect(parsed.rows[0].values).toEqual({ kkTerdampak: 1234, jiwaTerdampak: 4567 });
    expect(parsed.rows[1].values).toEqual({ jiwaTerdampak: 300 });
    expect(parsed.rows[1].warnings.join(" ")).toMatch(/desimal/i);
  });

  it("satuan campur: sel bersatuan berbeda dari kolomnya tidak ditebak; pasangan yang cocok dipakai", () => {
    const text = tsv([
      ["Provinsi", "Kabupaten/Kota", "Kejadian", "KK", "Jiwa"],
      ["Aceh", "Kab. Pidie", "Banjir", "118 KK", "118 KK"],
      ["Aceh", "Kab. Bireuen", "Banjir", "-", "118 KK / 472 Jiwa"],
    ]);
    const parsed = parseOfficialReportTable(text);
    expect(parsed.rows[0].values).toEqual({ kkTerdampak: 118 });
    expect(parsed.rows[0].warnings.join(" ")).toMatch(/satuan/i);
    expect(parsed.rows[1].values).toEqual({ jiwaTerdampak: 472 });
  });

  it("kolom 'Kecamatan/Desa' gabungan dibaca per satuan tertulis", () => {
    const text = tsv([
      ["Kabupaten/Kota", "Kejadian", "Kecamatan/Desa", "Jiwa"],
      ["Kab. Bima", "Banjir", "1 Kecamatan / 4 Desa", "422"],
    ]);
    const parsed = parseOfficialReportTable(text);
    expect(parsed.rows[0].values).toEqual({ kecamatanTerdampak: 1, desaTerdampak: 4, jiwaTerdampak: 422 });
  });

  it("CSV titik-koma dengan tanda kutip", () => {
    const text = ['Provinsi;Kabupaten/Kota;Kejadian;KK;Jiwa', 'NTB;"Kab. Bima";Banjir;116;422'].join("\n");
    const parsed = parseOfficialReportTable(text);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].values).toEqual({ kkTerdampak: 116, jiwaTerdampak: 422 });
  });

  it("baris tanpa kabupaten tidak diurai, dilaporkan sebagai baris tak terurai (bukan dibuang diam-diam)", () => {
    const text = tsv([
      ["Provinsi", "Kabupaten/Kota", "Kejadian", "KK", "Jiwa"],
      ["", "", "Banjir", "10", "40"],
      ["Aceh", "Kab. Pidie", "Banjir", "10", "40"],
    ]);
    const parsed = parseOfficialReportTable(text);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.skipped.some((s) => s.reason === "tak_terurai")).toBe(true);
    expect(parsed.warnings.join(" ")).toMatch(/tidak dapat diurai/i);
  });

  it("tabel tanpa kepala yang dikenali menghasilkan nol baris dan peringatan", () => {
    const parsed = parseOfficialReportTable("halo\ndunia");
    expect(parsed.rows).toHaveLength(0);
    expect(parsed.warnings.join(" ")).toMatch(/kepala tabel/i);
  });
});

describe("parseOfficialReportTable - pagar privasi (I-12)", () => {
  // Disusun saat runtime agar berkas uji tidak memuat deretan angka mirip nomor telepon/rekening secara literal.
  const fakePhone = ["0812", "3456", "7890"].join("-");
  const fakeAccount = ["1234", "5678", "9012", "3456"].join("");

  it("menyamarkan nomor telepon/rekening dalam sel dan menghitungnya", () => {
    const text = tsv([
      ["Provinsi", "Kabupaten/Kota", "Kejadian", "KK", "Jiwa", "Keterangan"],
      ["Aceh", "Kab. Pidie", "Banjir", "10", "40", `hubungi ${fakePhone} atau rek ${fakeAccount}`],
    ]);
    const parsed = parseOfficialReportTable(text);
    expect(parsed.privacy.masked).toBeGreaterThanOrEqual(2);
    expect(parsed.warnings.join(" ")).toMatch(/disamarkan/i);
    const serialized = JSON.stringify(parsed);
    expect(serialized).not.toContain(fakeAccount);
    expect(serialized).not.toContain(fakePhone);
    expect(serialized.replace(/[^0-9]/g, "")).not.toContain(["0812", "3456", "7890"].join(""));
    expect(parsed.rows[0].values).toEqual({ kkTerdampak: 10, jiwaTerdampak: 40 });
  });

  it("membuang baris kontak/narahubung seluruhnya (nama kontak tidak disimpan)", () => {
    const text = [
      "Narahubung: Fulan bin Fulan",
      "CP: Fulanah",
      tsv([["Provinsi", "Kabupaten/Kota", "Kejadian", "KK", "Jiwa"]]),
      tsv([["Aceh", "Kab. Pidie", "Banjir", "10", "40"]]),
    ].join("\n");
    const parsed = parseOfficialReportTable(text);
    expect(parsed.privacy.contactLinesDropped).toBe(2);
    expect(JSON.stringify(parsed)).not.toMatch(/Fulan/);
  });

  it("angka dampak besar berpemisah titik tidak salah dianggap rekening", () => {
    const text = tsv([
      ["Provinsi", "Kabupaten/Kota", "Kejadian", "KK", "Jiwa"],
      ["Aceh", "Kab. Pidie", "Banjir", "1.234.567", "9.876.543"],
    ]);
    const parsed = parseOfficialReportTable(text);
    expect(parsed.privacy.masked).toBe(0);
    expect(parsed.rows[0].values).toEqual({ kkTerdampak: 1234567, jiwaTerdampak: 9876543 });
  });
});
