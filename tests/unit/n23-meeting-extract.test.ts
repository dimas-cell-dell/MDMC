import { describe, expect, it } from "vitest";
import { extractMeeting, parseDeadline, suggestKoordinasiKind } from "@/lib/meeting/extract";
import { SAMPLE_MEETING_SCRIPT } from "@/lib/meeting/sample";

/** 2026-06-10 = Rabu. */
const BASE = "2026-06-10";

describe("N23-2 parseDeadline (relatif ke tanggal acuan)", () => {
  const cases: Array<[string, string | null]> = [
    ["selesai hari ini", "2026-06-10"],
    ["paling lambat besok", "2026-06-11"],
    ["sampai lusa", "2026-06-12"],
    ["laporan minggu depan", "2026-06-17"],
    ["dalam 3 hari", "2026-06-13"],
    ["sebelum hari Jumat", "2026-06-12"],
    ["pada hari Senin", "2026-06-15"],
    ["sebelum tanggal 15 Juni", "2026-06-15"],
    ["tenggat 20/6/2026", "2026-06-20"],
    ["tenggat 2026-07-01", "2026-07-01"],
    ["tanpa batas waktu yang jelas", null],
    ["tanggal 31 Februari", null],
  ];
  for (const [sentence, expected] of cases) {
    it(`"${sentence}" -> ${expected ?? "null"}`, () => {
      expect(parseDeadline(sentence, BASE)).toBe(expected);
    });
  }
});

describe("N23-2 extractMeeting (aturan + kamus, deterministik)", () => {
  it("keputusan: penanda diputuskan/disepakati", () => {
    const r = extractMeeting("Diputuskan siaga internal tetap dipantau sampai besok.", BASE);
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ type: "keputusan", dueDate: "2026-06-11", flag: null });
  });

  it("keputusan kedua dengan tenggat hari ini", () => {
    const r = extractMeeting("Disepakati dapur umum dibuka hari ini.", BASE);
    expect(r.items[0]).toMatchObject({ type: "keputusan", dueDate: "2026-06-10" });
  });

  it("tindak lanjut: penanggung jawab = jabatan, tenggat terparse", () => {
    const r = extractMeeting("Ketua MDMC PDM Sleman akan memverifikasi data pengungsi paling lambat besok.", BASE);
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ type: "tindak_lanjut", ownerTitle: "Ketua MDMC PDM Sleman", dueDate: "2026-06-11" });
  });

  it("tindak lanjut dengan hari dalam pekan", () => {
    const r = extractMeeting("Sekretaris MDMC PWM DIY menyusun draf SITREP sebelum hari Jumat.", BASE);
    expect(r.items[0]).toMatchObject({ type: "tindak_lanjut", ownerTitle: "Sekretaris MDMC PWM DIY", dueDate: "2026-06-12" });
  });

  it("tindak lanjut dengan durasi relatif", () => {
    const r = extractMeeting("Koordinator Logistik MDMC PWM DIY menyiapkan paket logistik dalam 3 hari.", BASE);
    expect(r.items[0]).toMatchObject({ type: "tindak_lanjut", ownerTitle: "Koordinator Logistik MDMC PWM DIY", dueDate: "2026-06-13" });
  });

  it("disposisi: unit tujuan diambil dari kalimat", () => {
    const r = extractMeeting("Informasi cuaca diteruskan kepada PDM Bantul.", BASE);
    expect(r.items[0]).toMatchObject({ type: "disposisi", ownerUnit: "PDM Bantul", flag: null });
  });

  it("disposisi dengan tenggat tanggal", () => {
    const r = extractMeeting("Permintaan data dikoordinasikan dengan PDM Gunungkidul sebelum tanggal 15 Juni.", BASE);
    expect(r.items[0]).toMatchObject({ type: "disposisi", ownerUnit: "PDM Gunungkidul", dueDate: "2026-06-15" });
  });

  it("salah: kalimat bernama orang dibuang (sapaan)", () => {
    const r = extractMeeting("Pak Budi akan menyiapkan perahu karet.", BASE); // privacy-scan:allow (contoh negatif)
    expect(r.items).toHaveLength(0);
    expect(r.skipped[0]?.reason).toBe("nama_orang");
  });

  it("salah: jabatan diikuti nama pribadi dibuang", () => {
    const r = extractMeeting("Ketua MDMC Siti Rahayu memastikan dapur umum berjalan.", BASE);
    expect(r.items).toHaveLength(0);
    expect(r.skipped[0]?.reason).toBe("nama_orang");
  });

  it("ambigu: modal ragu-ragu tidak menjadi butir", () => {
    const r = extractMeeting("Mungkin posko tambahan perlu dibuka. Sebaiknya Ketua MDMC PDM Bantul menyiapkan relawan.", BASE);
    expect(r.items).toHaveLength(0);
    expect(r.skipped.map((s) => s.reason)).toEqual(["ambigu", "ambigu"]);
  });

  it("bukan butir: kalimat pembuka dilewati", () => {
    const r = extractMeeting("Rapat dibuka dengan doa bersama.", BASE);
    expect(r.items).toHaveLength(0);
    expect(r.skipped[0]?.reason).toBe("bukan_butir");
  });

  it("instruksi atas nama MDMC ditandai (tidak dapat disahkan/dikirim)", () => {
    const r = extractMeeting("MDMC memerintahkan PDM Sleman menutup jalur evakuasi.", BASE);
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ flag: "instruksi_mdmc", ownerUnit: "PDM Sleman" });
  });

  it("idempoten: teks sama menghasilkan butir yang sama", () => {
    const a = extractMeeting(SAMPLE_MEETING_SCRIPT, BASE);
    const b = extractMeeting(SAMPLE_MEETING_SCRIPT, BASE);
    expect(b).toEqual(a);
  });

  it("skrip contoh: minimal 6 butir keputusan/tindak lanjut, penanggung jawab jabatan, tanpa nama orang", () => {
    const r = extractMeeting(SAMPLE_MEETING_SCRIPT, BASE);
    const decisionsAndActions = r.items.filter((i) => i.type !== "disposisi");
    expect(decisionsAndActions.length).toBeGreaterThanOrEqual(6);
    expect(r.items.every((i) => i.flag === null)).toBe(true);
    for (const item of r.items) {
      if (item.ownerTitle) expect(item.ownerTitle).toMatch(/^(Ketua|Sekretaris|Bendahara|Koordinator|Kepala|Tim|Operator|Relawan|Divisi|Seksi|Unit|Posko|Lazismu|MDMC)\b/);
      expect(item.text).not.toMatch(/\b(?:Pak|Bu|Bapak|Ibu|Dr|Prof)\.?\s+[A-Z]/);
    }
    expect(r.skipped.some((s) => s.reason === "ambigu")).toBe(true);
  });

  it("saran jenis koordinasi bergantung isi kalimat dan tidak pernah instruksi", () => {
    expect(suggestKoordinasiKind("Permintaan data pengungsi dikoordinasikan dengan PDM Bantul.")).toBe("permintaan_data");
    expect(suggestKoordinasiKind("Tawaran bantuan relawan diteruskan kepada PDM Sleman.")).toBe("tawaran_asistensi");
    expect(suggestKoordinasiKind("Peringatan cuaca ekstrem diteruskan kepada PDM Sleman.")).toBe("peringatan");
    expect(suggestKoordinasiKind("Informasi situasi diteruskan kepada PDM Sleman.")).toBe("informasi");
  });
});
