/**
 * N20-6 — Perbaikan saringan berdasarkan tangkapan RSS NYATA (luar-sampel), bukan golden set.
 *
 * Latar belakang: setelah N20-5, tangkapan nyata 22 umpan aktif dijalankan lewat jalur produksi `fetchNewsIncidents`
 * (941 butir). Tinjauan manual satu orang atas pin hasilnya menemukan kebocoran yang TIDAK terlihat pada golden set
 * dalam-sampel: ±6–7 false positive dari 41 pin dan ±9–10 laporan kejadian nyata yang terlewat. Setiap tes di sini
 * adalah akar masalah yang ditemukan — judul ditulis ulang dengan kata sendiri (bukan salinan artikel; master I-19).
 *
 * Seluruh tes murni & deterministik: TANPA jaringan (`fetch` dipasang penjebak), waktu disuntikkan (master I-5/I-6).
 * Kontrol positif/negatif di tiap bagian memastikan perbaikan menyempit, bukan memperlebar atau menyempitkan berlebihan.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { EXTRA_PLACE_KEYWORDS_BY_PROVINCE } from "@/lib/live/gazetteerExtra";
import { geocodeCleanNewsText } from "@/lib/live/indonesiaGeocoder";
import { evaluateNewsRelevance } from "@/lib/live/newsFilterEngine";
import {
  compareNewsEvents,
  extractDedupeTokens,
  groupNewsDuplicates,
  type NewsDedupeCandidate,
} from "@/lib/live/newsDedupe";
import { normalizeLexiconText, stripPublisherFromNewsText } from "@/lib/live/newsFilterLexicon";
import { evaluateNewsGate } from "@/lib/live/newsGate";
import {
  detectHazardOccurrence,
  detectNewsRejectLayers,
  extractMainClause,
  neutralizeSusceptibilityPhrases,
  stripBeneficiaryHazards,
  stripRepairObjects,
} from "@/lib/live/newsRejectRules";
import { parseGoldenSet, runGoldenAudit } from "@/lib/live/newsAudit";

const NOW = Date.parse("2026-12-13T05:00:00.000Z");
const HOUR = 3_600_000;

let networkCalls = 0;
const realFetch = globalThis.fetch;

beforeAll(() => {
  vi.stubGlobal("fetch", (() => {
    networkCalls += 1;
    return Promise.reject(new Error("Jaringan dilarang pada tes N20-6 (master I-5)."));
  }) as typeof fetch);
});

afterAll(() => {
  vi.unstubAllGlobals();
  globalThis.fetch = realFetch;
});

function gate(title: string, snippet: string, publisher: string) {
  return evaluateNewsGate(
    { title, description: snippet, publisher, pubDate: new Date(NOW - 6 * HOUR).toISOString() },
    { nowMs: NOW }
  );
}

function relevance(title: string, description: string, publisher: string) {
  return evaluateNewsRelevance({ title, description, publisher, sourceType: "BERITA" });
}

/* =================================================================================================
 * A. Nama penerbit yang menempel di ujung cuplikan Google News ("<Judul> <Penerbit>") mencemari penalti
 * =============================================================================================== */

describe("N20-6 · A. nama penerbit bukan isi berita", () => {
  it("stripPublisherFromNewsText memotong nama penerbit yang menempel di ujung teks tanpa pemisah", () => {
    expect(stripPublisherFromNewsText("Gempa M5,4 Guncang Bengkulu Opini Sulbar", "Opini Sulbar")).toBe(
      "Gempa M5,4 Guncang Bengkulu"
    );
    // Huruf besar/kecil diabaikan dan spasi berlebih dirapikan.
    expect(stripPublisherFromNewsText("Longsor Tutup Jalan  JURNAL RENCONG ", "Jurnal Rencong")).toBe("Longsor Tutup Jalan");
    // Pemisah eksplisit tetap bekerja seperti sebelumnya.
    expect(stripPublisherFromNewsText("Longsor Tutup Jalan - Jurnal Rencong", "Jurnal Rencong")).toBe("Longsor Tutup Jalan");
  });

  it("tidak memotong bila nama penerbit hanya ada di tengah teks, menjadi bagian kata lain, atau sama dengan seluruh teks", () => {
    expect(stripPublisherFromNewsText("Jurnal Rencong melaporkan longsor di Aceh Jaya", "Jurnal Rencong")).toBe(
      "Jurnal Rencong melaporkan longsor di Aceh Jaya"
    );
    expect(stripPublisherFromNewsText("Longsor Aceh Jaya dan Jurnal Rencongan", "Jurnal Rencong")).toBe(
      "Longsor Aceh Jaya dan Jurnal Rencongan"
    );
    expect(stripPublisherFromNewsText("Opini Sulbar", "Opini Sulbar")).toBe("Opini Sulbar");
    // Penerbit terlalu pendek (< 3 huruf) tidak dipotong tanpa pemisah: terlalu mudah salah kena.
    expect(stripPublisherFromNewsText("Banjir Rendam Rumah di Desa Ke", "Ke")).toBe("Banjir Rendam Rumah di Desa Ke");
  });

  it("penerbit bernama 'Opini ...' tidak lagi memberi penalti pada laporan gempa berbentuk buletin", () => {
    const title = "Gempa Magnitudo 5,4 Terjadi di Utara Mamuju, BMKG: Tidak Berpotensi Tsunami";
    const result = relevance(title, `${title} Opini Sulbar`, "Opini Sulbar");
    expect(result.matchedSoftPenalties).toEqual([]);
    expect(result.accepted).toBe(true);
    expect(gate(title, `${title} Opini Sulbar`, "Opini Sulbar").verdict).toBe("LOLOS");
  });

  it("penerbit bernama 'Jurnal ...' pada ekor judul ' - Penerbit' tidak lagi memberi penalti pada laporan longsor", () => {
    const title = "Longsor Tutup Jalan Nasional di Aceh Jaya, Arus Lalu Lintas Lumpuh";
    const decision = gate(`${title} - Jurnal Rencong`, `${title} Jurnal Rencong`, "Jurnal Rencong");
    expect(decision.signals.softPenalties).toEqual([]);
    expect(decision.verdict).toBe("LOLOS");
  });

  it("kontrol: kata penalti di ISI berita (audit/anggaran/rp/miliar) tetap menghukum; hanya nama penerbit yang dibuang", () => {
    const title = "Banjir Rendam Kota Padang, Audit Anggaran BTT Rp 3 Miliar Disorot";
    const result = relevance(title, `${title} Harian Singgalang`, "Harian Singgalang");
    expect(result.accepted).toBe(false);
    for (const penalty of ["audit", "anggaran", "btt", "miliar"]) {
      expect(result.matchedSoftPenalties, penalty).toContain(penalty);
    }
  });

  it("kontrol: rubrik 'Opini' pada kolom rubrik resmi masih dihitung penalti (rubrik bukan nama penerbit)", () => {
    const result = evaluateNewsRelevance({
      title: "Gempa Magnitudo 5,4 Terjadi di Utara Mamuju, BMKG: Tidak Berpotensi Tsunami",
      description: "Gempa tektonik dirasakan warga.",
      publisher: "Harian Contoh",
      rubric: "Opini",
      sourceType: "BERITA",
    });
    expect(result.matchedSoftPenalties).toContain("opini");
  });
});

/* =================================================================================================
 * B. Prakiraan cuaca memakai kata kerja "guyur": bukan bukti kejadian konkret
 * =============================================================================================== */

describe("N20-6 · B. prakiraan cuaca 'hujan guyur'", () => {
  it("prakiraan 'Hujan Guyur ..., Waspada Petir dan Angin Kencang' ditolak sebagai prakiraan (keluarga mitigasi)", () => {
    const title = "BMKG Prediksi Hujan Guyur Palu Hari Ini, Waspada Petir dan Angin Kencang";
    const decision = gate(title, `${title} Tribun Palu`, "Tribun Palu");
    expect(decision.verdict).toBe("TOLAK");
    expect(decision.rejectCode).toBe("DITOLAK_MITIGASI_PENCEGAHAN");
    expect(decision.signals.hardRejects.join(" ")).toMatch(/prakiraan/);
  });

  it("'Diguyur Hujan Ringan, Angin Kencang Berpotensi Terjadi ...' ditolak sebagai prakiraan", () => {
    const decision = gate(
      "Sebagian Wilayah Sulsel Diguyur Hujan Ringan, Angin Kencang Berpotensi Terjadi di Maros dan Pangkep",
      "BMKG memperkirakan cuaca berawan dengan hujan ringan di sebagian wilayah dan mengingatkan potensi angin kencang pada sore hari.",
      "Tribun Timur"
    );
    expect(decision.verdict).toBe("TOLAK");
    expect(decision.rejectCode).toBe("DITOLAK_MITIGASI_PENCEGAHAN");
  });

  it("kontrol: hujan guyur DENGAN dampak konkret di judul (rendam/tumbang/tergenang) tetap lolos", () => {
    expect(
      gate(
        "Hujan Deras Guyur Kendari Semalaman, Banjir Rendam Puluhan Rumah di Kambu",
        "Warga mengungsi ke balai kelurahan setelah air masuk ke rumah.",
        "ANTARA News Sultra"
      ).verdict
    ).toBe("LOLOS");
    expect(
      gate(
        "BMKG: Hujan Lebat Guyur Palu, Pohon Tumbang Timpa Dua Rumah",
        "Petugas BPBD membersihkan dahan yang menutup jalan.",
        "Tribun Palu"
      ).verdict
    ).toBe("LOLOS");
  });
});

/* =================================================================================================
 * C. Tersengat listrik: kecelakaan, bukan bencana alam
 * =============================================================================================== */

describe("N20-6 · C. tersengat listrik", () => {
  it("pekerja yang tersengat listrik saat memangkas pohon ditolak sebagai bukan bencana alam", () => {
    const decision = gate(
      "Pekerja Meninggal Dunia Tersengat Listrik Saat Memangkas Pohon di Sleman",
      "Korban dilarikan ke puskesmas namun nyawanya tidak tertolong; pemangkasan dilakukan menjelang musim angin kencang.",
      "Radar Jogja"
    );
    expect(decision.verdict).toBe("TOLAK");
    expect(decision.rejectCode).toBe("DITOLAK_NON_KEJADIAN");
    expect(decision.signals.hardRejects.join(" ")).toMatch(/listrik/);
  });

  it("kontrol: tersengat listrik AKIBAT bahaya yang disebut di judul (pohon tumbang/angin kencang) tetap lolos", () => {
    expect(
      gate(
        "Pohon Tumbang Timpa Kabel, Dua Warga Tersengat Listrik di Sleman",
        "Angin kencang menumbangkan pohon di tepi jalan dan memutus jaringan listrik.",
        "Harian Jogja"
      ).verdict
    ).toBe("LOLOS");
  });
});

/* =================================================================================================
 * D. "Rawan ..." (pemetaan/kerentanan) bukan bukti kejadian
 * =============================================================================================== */

describe("N20-6 · D. kerentanan 'rawan <bahaya>' tidak dihitung sebagai kejadian", () => {
  it("pemetaan ruas jalan 'rawan pohon tumbang' ditolak karena tidak ada bukti kejadian", () => {
    const decision = gate(
      "Pemkot Surabaya Petakan Ruas Jalan Rawan Pohon Tumbang Akibat Angin Kencang",
      "Pemetaan dilakukan untuk menentukan prioritas pemangkasan pohon sebelum puncak musim hujan.",
      "detikJatim"
    );
    expect(decision.verdict).toBe("TOLAK");
    expect(decision.signals.eventVerbs).toEqual([]);
    expect(decision.signals.impactCues).not.toContain("pohon tumbang");
  });

  it("kontrol: wilayah rawan yang BENAR-BENAR terkena kejadian (kata kerja kejadian tersendiri) tetap lolos", () => {
    expect(
      gate(
        "Desa Rawan Banjir di Kulon Progo Kembali Terendam, 120 Rumah Terdampak",
        "Air Sungai Progo meluap setelah hujan deras dan warga mengungsi ke balai desa.",
        "Harian Jogja"
      ).verdict
    ).toBe("LOLOS");
    expect(
      gate(
        "Jalur Rawan Longsor di Gunungkidul Tertimbun Material, Lalu Lintas Terputus",
        "Material longsor menutup badan jalan dan petugas mengalihkan arus kendaraan.",
        "Tribun Jogja"
      ).verdict
    ).toBe("LOLOS");
  });
});

/* =================================================================================================
 * E. Perbaikan + bantuan: objek "rusak" pada pekerjaan perbaikan bukan kejadian utama
 * =============================================================================================== */

describe("N20-6 · E. pekerjaan perbaikan yang menyebut objek rusak", () => {
  it("'PLN perbaiki jaringan rusak dan salurkan bantuan' ditolak (pemulihan + bantuan, bukan kejadian)", () => {
    const decision = gate(
      "PLN Perbaiki Jaringan Rusak dan Salurkan Bantuan untuk Korban Banjir Bandang di Agam",
      "Petugas PLN memulihkan jaringan listrik dan membagikan paket sembako kepada warga terdampak.",
      "ANTARA News Sumbar"
    );
    expect(decision.verdict).toBe("TOLAK");
    // Lapisan respons (core hard reject) lebih diutamakan daripada keluarga mitigasi; keduanya tercatat pada alasan tolak.
    expect(decision.rejectCode).toBe("DITOLAK_NON_KEJADIAN");
    const reasons = decision.signals.hardRejects.join(" | ");
    expect(reasons).toMatch(/respons\/bantuan\/kunjungan/);
    expect(reasons).toMatch(/pemulihan\/perbaikan pascakejadian/);
  });

  it("stripRepairObjects menyisihkan objek perbaikan; kerusakan nyata di anak kalimat lain tetap dihitung", () => {
    expect(stripRepairObjects("pln perbaiki jaringan rusak dan salurkan bantuan")).toBe("pln dan salurkan bantuan");
    expect(stripRepairObjects(extractMainClause("pln perbaiki jaringan listrik rusak akibat banjir bandang"))).toBe("pln");
    // Jarak > 2 kata (kerusakan di anak kalimat lain) dan kata kerja non-perbaikan tidak ikut terbuang.
    expect(stripRepairObjects("tim gabungan tangani banjir puluhan rumah rusak")).toBe("tim gabungan tangani banjir puluhan rumah rusak");
    expect(stripRepairObjects("banjir bandang rusak jaringan listrik pln perbaiki gardu")).toBe(
      "banjir bandang rusak jaringan listrik pln perbaiki gardu"
    );
    const layers = detectNewsRejectLayers({
      normTitle: "pln perbaiki jaringan rusak dan salurkan bantuan",
      normBody: "pln perbaiki jaringan rusak dan salurkan bantuan",
      hasActualEventInTitle: true,
      hasStrongEventInTitle: true,
      hasConcreteEventInTitle: true,
      hasStrongEventInMainClause: false,
    }).map((hit) => hit.layer);
    expect(layers).toEqual(expect.arrayContaining(["pemulihan", "respons"]));
  });

  it("neutralizeSusceptibilityPhrases membuang 'rawan/rentan <bahaya>' tetapi menyisakan kata kerja kejadian yang berdiri sendiri", () => {
    expect(neutralizeSusceptibilityPhrases("ruas jalan rawan pohon tumbang akibat angin kencang")).toBe(
      "ruas jalan akibat angin kencang"
    );
    expect(neutralizeSusceptibilityPhrases("desa rawan banjir kembali terendam")).toBe("desa kembali terendam");
    expect(neutralizeSusceptibilityPhrases("kawasan rentan bencana banjir bandang terjang dusun")).toBe(
      "kawasan terjang dusun"
    );
    expect(neutralizeSusceptibilityPhrases("pohon tumbang timpa rumah")).toBe("pohon tumbang timpa rumah");
    expect(neutralizeSusceptibilityPhrases("")).toBe("");
  });

  it("kontrol: kerusakan yang dilaporkan lalu perbaikan pada kalimat yang sama tetap lolos", () => {
    expect(
      gate(
        "Banjir Bandang Rusak Jaringan Listrik di Agam, PLN Perbaiki Gardu",
        "Air bah menerjang permukiman dan memutus jaringan listrik di tiga nagari.",
        "ANTARA News Sumbar"
      ).verdict
    ).toBe("LOLOS");
  });
});

/* =================================================================================================
 * F. Kunjungan pejabat "tinjau wilayah terdampak"
 * =============================================================================================== */

describe("N20-6 · F. kunjungan pejabat ke wilayah terdampak", () => {
  it("'Tinjau Wilayah Terdampak Banjir Bandang' tanpa kejadian kuat di klausa utama ditolak sebagai respons/kunjungan", () => {
    const decision = gate(
      "Wakil Gubernur dan Kapolda Tinjau Wilayah Terdampak Banjir Bandang di Mamasa",
      "Rombongan meninjau lokasi pengungsian dan menyerahkan bantuan logistik kepada warga.",
      "Tribun Sulbar"
    );
    expect(decision.verdict).toBe("TOLAK");
    expect(decision.signals.hardRejects.join(" ")).toMatch(/respons|kunjungan/);
  });

  it("variasi kata kerja kunjungan (meninjau/sambangi/kunjungi) dengan objek wilayah/dampak ditolak serupa", () => {
    for (const title of [
      "Bupati Meninjau Wilayah Terdampak Banjir di Kampar",
      "Gubernur Sambangi Wilayah Terdampak Longsor di Tapanuli Tengah",
      "Menteri Kunjungi Wilayah Terdampak Erupsi di Lumajang",
      "Kapolda Tinjau Dampak Banjir Bandang di Aceh Tamiang",
    ]) {
      const decision = gate(title, "Rombongan disambut warga dan aparat setempat.", "ANTARA News");
      expect(decision.verdict, title).toBe("TOLAK");
    }
  });

  it("kontrol: kejadian kuat di klausa utama + kunjungan tetap lolos", () => {
    expect(
      gate(
        "Banjir Bandang Terjang Mamasa, Wakil Gubernur Tinjau Lokasi",
        "Belasan rumah hanyut dan warga mengungsi ke gedung sekolah.",
        "Tribun Sulbar"
      ).verdict
    ).toBe("LOLOS");
    expect(
      gate(
        "Banjir Bandang Mamasa: Dua Warga Meninggal, Wagub Tinjau Wilayah Terdampak",
        "Tim SAR gabungan masih mencari satu korban yang hilang.",
        "Tribun Sulbar"
      ).verdict
    ).toBe("LOLOS");
  });
});

/* =================================================================================================
 * G. "Getarkan": kata kerja gempa
 * =============================================================================================== */

describe("N20-6 · G. kata kerja 'getarkan'", () => {
  it("'Gempa Dangkal ... Getarkan Wilayah ...' lolos tanpa bukti lain (hanya kata kerja)", () => {
    const title = "Gempa Dangkal Berturut-turut Getarkan Wilayah Aceh Tenggara dan Subulussalam";
    const decision = gate(title, `${title} Tribun Medan`, "Tribun Medan");
    expect(decision.signals.eventVerbs).toContain("getarkan");
    expect(decision.verdict).toBe("LOLOS");
  });

  it("bentuk pasif 'digetarkan' juga dikenali; kontrol: 'getaran' (kata benda) saja bukan kata kerja kejadian", () => {
    expect(
      gate("Pesisir Selatan Digetarkan Gempa Dangkal, Warga Berhamburan Keluar Rumah", "BMKG mencatat gempa tektonik.", "Padang Ekspres")
        .signals.eventVerbs
    ).toContain("digetarkan");
    expect(relevance("Seminar Getaran Mesin Industri di Kota Bandung", "Pembahasan teknik getaran.", "Pikiran Rakyat").accepted).toBe(
      false
    );
  });
});

/* =================================================================================================
 * H. Erupsi: hitungan kejadian, kolom debu, dan penjaga prakiraan
 * =============================================================================================== */

describe("N20-6 · H. laporan erupsi gunung api tanpa kata kerja kejadian", () => {
  it("hitungan kejadian vulkanik ('erupsi beruntun 5 kali', '13 kali guguran') menjadi bukti kejadian", () => {
    expect(detectHazardOccurrence(normalizeLexiconText("Gunung Semeru Erupsi Beruntun 5 Kali Sepanjang Pagi"))).toContain(
      "erupsi/guguran dilaporkan berulang (hitungan kejadian)"
    );
    expect(
      detectHazardOccurrence(normalizeLexiconText("Gunung Merapi Masih Siaga Level III, 13 Kali Guguran Lava Teramati Pagi Ini"))
    ).toContain("erupsi/guguran dilaporkan berulang (hitungan kejadian)");
    expect(gate("Gunung Semeru Erupsi Beruntun 5 Kali Sepanjang Pagi", "Gunung Semeru Erupsi Beruntun 5 Kali Sepanjang Pagi detikJatim", "detikJatim").verdict).toBe("LOLOS");
    expect(
      gate(
        "Gunung Merapi Masih Siaga Level III, 13 Kali Guguran Lava Teramati Pagi Ini",
        "BPPTKG mencatat guguran lava mengarah ke Kali Bebeng dan Kali Krasak di wilayah Sleman dan Magelang.",
        "Kedaulatan Rakyat"
      ).verdict
    ).toBe("LOLOS");
  });

  it("'kolom debu' (istilah vulkanologi) bersama erupsi menjadi bukti kejadian dan tidak dihitung sebagai rubrik 'kolom'", () => {
    const title = "Gunung Karangetang Kembali Erupsi, Tinggi Kolom Debu Capai 900 Meter";
    const result = relevance(title, `${title} Tribun Manado`, "Tribun Manado");
    expect(result.matchedSoftPenalties).toEqual([]);
    expect(result.matchedHazardCues.join(" ")).toMatch(/erupsi disertai fenomena vulkanik/);
    expect(gate(title, `${title} Tribun Manado`, "Tribun Manado").verdict).toBe("LOLOS");
  });

  it("penjaga prakiraan: hitungan/kolom pada kalimat prakiraan atau imbauan TIDAK menjadi bukti kejadian", () => {
    for (const title of [
      "Gunung Marapi Diprediksi Erupsi 5 Kali Pekan Ini, Warga Diminta Waspada",
      "Warga Diimbau Waspada, Merapi Berpotensi Erupsi 3 Kali Pekan Depan",
      "Status Siaga Merapi Berpotensi Guguran 13 Kali per Hari",
    ]) {
      const labels = detectHazardOccurrence(normalizeLexiconText(title));
      expect(labels, title).not.toContain("erupsi/guguran dilaporkan berulang (hitungan kejadian)");
      expect(gate(title, "Pos pengamatan meminta warga menjauhi radius kawah.", "Tribun Padang").verdict, title).toBe("TOLAK");
    }
  });

  it("kontrol: judul tentang tahun/jumlah korban yang tidak menyebut hitungan kejadian vulkanik tidak ikut terpicu", () => {
    for (const text of [
      "Erupsi tahun 2010 menewaskan 353 orang",
      "Gunung Agung dan 3 kali kunjungan menteri",
      "Pendaki 5 kali mendaki Semeru sebelum erupsi",
    ]) {
      expect(detectHazardOccurrence(normalizeLexiconText(text)), text).not.toContain(
        "erupsi/guguran dilaporkan berulang (hitungan kejadian)"
      );
    }
  });
});

/* =================================================================================================
 * J. Singkatan kabupaten NTB (Lobar/Loteng/Lotim) pada gazetteer tambahan
 * =============================================================================================== */

describe("N20-6 · J. singkatan kabupaten Lombok", () => {
  it("Lobar/Lotim dikenali sebagai Nusa Tenggara Barat dan terdaftar pada gazetteer tambahan NTB", () => {
    const ntb = EXTRA_PLACE_KEYWORDS_BY_PROVINCE["Nusa Tenggara Barat"] ?? [];
    for (const abbreviation of ["lobar", "lotim"]) {
      expect(ntb, abbreviation).toContain(abbreviation);
    }
    for (const [text, expected] of [
      ["Banjir Rendam Ratusan Rumah di Lobar", "Nusa Tenggara Barat"],
      ["Puting Beliung Hantam Dua Desa di Lotim", "Nusa Tenggara Barat"],
      ["Angin Kencang Rusak Atap Rumah Warga di Lotim", "Nusa Tenggara Barat"],
    ] as const) {
      const geo = geocodeCleanNewsText(text, "", "Warta Selaparang");
      expect(geo?.provinceName, text).toBe(expected);
    }
  });

  it("'loteng' (Lombok Tengah) SENGAJA tidak ditambahkan: itu juga kata sehari-hari 'ruang atap' yang lazim pada berita banjir", () => {
    expect(EXTRA_PLACE_KEYWORDS_BY_PROVINCE["Nusa Tenggara Barat"]).not.toContain("loteng");
    // Gazetteer memilih urutan daftar, bukan urutan teks: bila "loteng" ditambahkan, warga yang naik ke atap rumah
    // pada banjir di Bandung bisa terpetakan ke NTB. Tes ini menjaga keputusan tersebut.
    expect(geocodeCleanNewsText("Warga Bertahan di Loteng Rumah saat Banjir Rendam Bandung", "", "detikJabar")?.provinceName).toBe(
      "Jawa Barat"
    );
  });
});

/* =================================================================================================
 * L. Deduplikasi gempa: arah mata angin, deskriptor magnitudo, dan singkatan provinsi bukan nama tempat
 * =============================================================================================== */

describe("N20-6 · L. deduplikasi gempa lintas media", () => {
  const q = (
    id: string,
    title: string,
    provinceName: string,
    occurredAt: string,
    hazard: "gempa" | "tsunami" = "gempa"
  ): NewsDedupeCandidate => ({ id, title, provinceName, occurredAt, hazard });

  it("token pembeda tidak memuat arah mata angin, deskriptor magnitudo/kedalaman, maupun singkatan provinsi", () => {
    expect(extractDedupeTokens("Gempa Bumi M5,4 – 116 km Tenggara KEP-TALAUD-SULUT", "Sulawesi Utara")).toEqual(["talaud"]);
    expect(extractDedupeTokens("Gempa Bumi Bermagnitudo 3.0 Guncang Nias Selatan, Sumut", "Sumatra Utara")).toEqual(["nias"]);
    expect(extractDedupeTokens("Gempa Bumi Dangkal Berturut-turut Getarkan Wilayah Gayo Lues di Aceh", "Aceh")).toEqual([
      "gayo",
      "lues",
    ]);
    expect(extractDedupeTokens("Gempa Bumi Terkini 5.3 M Guncang 92 km TimurLaut TAHUNA-KEP.SANGIHE-SULUT", "Sulawesi Utara")).toEqual([
      "sangihe",
      "tahuna",
    ]);
  });

  it("gempa di tempat berbeda yang kebetulan berbagi kata arah/deskriptor TIDAK dianggap kejadian sama", () => {
    const talaud = q("a", "Gempa Bumi M5,4 – 116 km Tenggara KEP-TALAUD-SULUT", "Sulawesi Utara", "2026-12-12T12:24:47.000Z");
    const pesisir = q(
      "b",
      "Gempa Bumi Magnitudo 4,1 Guncang Tenggara Pesisir Selatan Usai Maghrib, Warga Diimbau Tetap Tenang",
      "Sumatra Barat",
      "2026-12-12T09:00:00.000Z"
    );
    const nias = q("c", "Gempa Bumi Bermagnitudo 3.0 Guncang Nias Selatan, Sumut", "Sumatra Utara", "2026-12-12T07:38:00.000Z");
    const malang = q("d", "Gempa Bumi Bermagnitudo 3.3 Guncang Kabupaten Malang, Jatim", "Jawa Timur", "2026-12-12T07:36:00.000Z");
    const maluku = q("e", "Gempa Bumi Bermagnitudo 3.4 Guncang Maluku Barat Daya", "Maluku", "2026-12-12T07:35:00.000Z");
    const pacitan = q("f", "Gempa Bumi M5,3 – 87 km Tenggara PACITAN-JATIM", "Jawa Timur", "2026-12-12T01:00:00.000Z");
    const all = [talaud, pesisir, nias, malang, maluku, pacitan];
    for (let i = 0; i < all.length; i += 1) {
      for (let j = i + 1; j < all.length; j += 1) {
        const verdict = compareNewsEvents(all[i], all[j]);
        expect(verdict.same, `${all[i].title} ~ ${all[j].title} :: ${verdict.reason}`).toBe(false);
      }
    }
    expect(groupNewsDuplicates(all)).toHaveLength(all.length);
  });

  it("laporan satu gempa dari tiga media (nama pusat gempa berbeda: Talaud/Melonguane) menjadi satu kelompok; gempa lain tetap terpisah", () => {
    const bmkg = q("bmkg", "Gempa Bumi M5,4 – 116 km Tenggara KEP-TALAUD-SULUT", "Sulawesi Utara", "2026-12-12T12:24:47.000Z");
    const media = q("media", "Gempa Bumi Terkini 5.4 M Guncang 111 km Tenggara MELONGUANE-SULUT", "Sulawesi Utara", "2026-12-12T11:25:02.000Z");
    const portal = q("portal", "Gempa Magnitudo 5,4 Guncang Melonguane Sulawesi Utara", "Sulawesi Utara", "2026-12-12T12:00:20.000Z");
    const sangihe = q(
      "sangihe",
      "Gempa Bumi Terkini 5.3 M Guncang 92 km TimurLaut TAHUNA-KEP.SANGIHE-SULUT",
      "Sulawesi Utara",
      "2026-12-11T16:30:03.000Z"
    );
    const groups = groupNewsDuplicates([bmkg, media, portal, sangihe]).map((group) => group.map((m) => m.id).sort());
    expect(groups).toEqual([["sangihe"], ["bmkg", "media", "portal"]]);
  });

  it("magnitudo yang berbeda jauh (> 0,3) pada tempat yang sama = kejadian berbeda (gempa susulan); selisih kecil tetap sama", () => {
    const utama = q("utama", "Gempa M5,4 Guncang Melonguane, Warga Berhamburan", "Sulawesi Utara", "2026-12-12T10:00:00.000Z");
    const susulan = q("susulan", "Gempa Susulan M3,0 Guncang Melonguane Dini Hari", "Sulawesi Utara", "2026-12-12T14:00:00.000Z");
    const revisi = q("revisi", "Gempa Magnitudo 5,3 Guncang Melonguane Sulut", "Sulawesi Utara", "2026-12-12T10:30:00.000Z");
    expect(compareNewsEvents(utama, susulan).same).toBe(false);
    expect(compareNewsEvents(utama, susulan).reason).toMatch(/magnitudo/);
    expect(compareNewsEvents(utama, revisi).same).toBe(true);
  });

  it("gempa yang dirasakan di provinsi lain tetap digabung lewat nama pusat gempa yang sama (Pacitan/DIY)", () => {
    const pusat = q("pusat", "Gempa Bumi M5,3 – 87 km Tenggara PACITAN-JATIM", "Jawa Timur", "2026-12-12T01:00:00.000Z");
    const dirasakan = q("diy", "Gempa M5,3 di Pacitan Terasa Kuat hingga Gunungkidul", "Daerah Istimewa Yogyakarta", "2026-12-12T02:00:00.000Z");
    const verdict = compareNewsEvents(pusat, dirasakan);
    expect(verdict.same).toBe(true);
    expect(verdict.sharedTokens).toContain("pacitan");
  });

  it("kontrol: banjir/longsor tetap wajib satu provinsi dan arah mata angin tidak lagi menyatukan 'Lombok Barat' dengan 'Sumbawa Barat'", () => {
    const a: NewsDedupeCandidate = {
      id: "a",
      title: "Banjir Bandang Terjang Lombok Barat",
      hazard: "banjir_bandang",
      occurredAt: "2026-12-12T01:00:00.000Z",
      provinceName: "Nusa Tenggara Barat",
    };
    const b: NewsDedupeCandidate = {
      id: "b",
      title: "Banjir Rendam Sumbawa Barat",
      hazard: "banjir",
      occurredAt: "2026-12-12T03:00:00.000Z",
      provinceName: "Nusa Tenggara Barat",
    };
    expect(compareNewsEvents(a, b).same).toBe(false);
    expect(compareNewsEvents(a, { ...b, title: "Banjir Rendam Lombok Barat, 200 Rumah Terdampak" }).same).toBe(true);
  });
});

/* =================================================================================================
 * M. Judul bantuan yang menyebut bahaya hanya pada PENERIMA bantuan ("... untuk korban puting beliung dan pohon tumbang")
 * =============================================================================================== */

describe("N20-6 · M. penerima bantuan bukan bukti kejadian", () => {
  it("stripBeneficiaryHazards membuang nama bahaya pada frasa penerima ('untuk/kepada/bagi ... korban <bahaya>') saja", () => {
    expect(
      stripBeneficiaryHazards("pemkot kendari salurkan bantuan untuk enam kk korban puting beliung dan pohon tumbang")
    ).toBe("pemkot kendari salurkan bantuan");
    expect(stripBeneficiaryHazards("pemkab muna beri bantuan kepada warga korban angin kencang")).toBe("pemkab muna beri bantuan");
    expect(stripBeneficiaryHazards("pemkot salurkan bantuan bagi korban banjir bandang serta tanah longsor")).toBe(
      "pemkot salurkan bantuan"
    );
    // Kata kerja kejadian yang berdiri sendiri SESUDAH frasa penerima tetap utuh (laporan kejadian + bantuan).
    expect(
      stripBeneficiaryHazards("lazismu salurkan bantuan untuk korban banjir rendam rumah di demak warga mengungsi")
    ).toBe("lazismu salurkan bantuan rendam rumah di demak warga mengungsi");
    // Tanpa frasa penerima ("untuk/kepada/bagi" + korban/penyintas/pengungsi/terdampak + bahaya) teks tidak disentuh.
    for (const untouched of [
      "banjir rendam kendal",
      "pohon tumbang timpa rumah warga kendari",
      "bantuan untuk warga kendari saat pohon tumbang",
      "bpbd siapkan posko untuk antisipasi banjir",
    ]) {
      expect(stripBeneficiaryHazards(untouched), untouched).toBe(untouched);
    }
    expect(stripBeneficiaryHazards("")).toBe("");
  });

  it.each([
    ["Pemkab Kolaka Salurkan Bantuan untuk Tujuh Keluarga Korban Angin Kencang dan Pohon Tumbang"],
    ["Pemkot Kendari Salurkan Bantuan bagi Lima Keluarga Korban Puting Beliung dan Pohon Tumbang"],
    ["Pemkab Muna Menyalurkan Bantuan kepada Warga Korban Angin Kencang dan Pohon Tumbang"],
  ])("'%s' ditolak sebagai respons/bantuan (bahaya hanya menyebut penerima)", (title) => {
    const decision = gate(title, "Bantuan berupa sembako dan terpal diserahkan kepada keluarga terdampak.", "Kendari Pos");
    expect(decision.verdict).toBe("TOLAK");
    expect(decision.signals.hardRejects.join(" ")).toMatch(/respons|bantuan/);
  });

  it("kontrol: laporan kejadian yang juga menyebut bantuan 'untuk korban' tetap lolos", () => {
    expect(
      gate(
        "Angin Kencang Rusak 9 Rumah di Kolaka, Pemkab Salurkan Bantuan untuk Korban",
        "Atap rumah warga beterbangan dan sejumlah pohon tumbang menimpa kabel listrik.",
        "Kendari Pos"
      ).verdict
    ).toBe("LOLOS");
    expect(
      gate(
        "Banjir Rendam 120 Rumah di Pidie, Warga Butuh Bantuan untuk Kebutuhan Pokok",
        "Ketinggian air mencapai satu meter dan ratusan warga mengungsi.",
        "ANTARA News"
      ).verdict
    ).toBe("LOLOS");
    // Penyaluran bantuan yang SENDIRI melaporkan kejadian (kata kerja kejadian + pengungsian di luar frasa penerima).
    expect(
      gate(
        "Lazismu Salurkan Bantuan untuk Korban Banjir Rendam Rumah di Demak, Warga Mengungsi",
        "Air merendam permukiman dan ratusan warga mengungsi ke balai desa.",
        "Lazismu"
      ).verdict
    ).toBe("LOLOS");
  });
});

/* =================================================================================================
 * K. Golden set memuat butir luar-sampel N20-6 dan tetap memenuhi ambang L2
 * =============================================================================================== */

describe("N20-6 · K. golden set diperluas dengan temuan luar-sampel", () => {
  const set = parseGoldenSet(
    JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "fixtures", "news-golden.json"), "utf8"))
  );

  it("memuat butir P104–P111 (positif) dan N170–N177 (negatif) yang ditulis ulang, dengan id unik", () => {
    const byId = new Map(set.items.map((item) => [item.id, item]));
    for (const id of ["P104", "P105", "P106", "P107", "P108", "P109", "P110", "P111"]) {
      expect(byId.get(id)?.expected, id).toBe("LOLOS");
    }
    for (const id of ["N170", "N171", "N172", "N173", "N174", "N175", "N176", "N177"]) {
      expect(byId.get(id)?.expected, id).toBe("TOLAK");
    }
    expect(new Set(set.items.map((item) => item.id)).size).toBe(set.items.length);
  });

  it("seluruh butir baru diputuskan sesuai label dan audit penuh tetap presisi/recall ≥ ambang L2 tanpa kebocoran kritis", () => {
    const result = runGoldenAudit(set);
    const newIds = new Set([
      "P104", "P105", "P106", "P107", "P108", "P109", "P110", "P111",
      "N170", "N171", "N172", "N173", "N174", "N175", "N176", "N177",
    ]);
    const wrong = [...result.falsePositives, ...result.falseNegatives].filter((entry) => newIds.has(entry.id));
    expect(wrong.map((entry) => `${entry.id}:${entry.actual}`)).toEqual([]);
    expect(result.metrics.precision).toBeGreaterThanOrEqual(0.95);
    expect(result.metrics.recall).toBeGreaterThanOrEqual(0.85);
    expect(result.metrics.criticalFalsePositives).toBe(0);
  });

  it("tidak ada panggilan jaringan sepanjang berkas ini", () => {
    expect(networkCalls).toBe(0);
  });
});
