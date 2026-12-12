export type TourNarrationKey = number | "summary";

export interface TourNarrationEntry {
  key: TourNarrationKey;
  timeLabel: string;
  title: string;
  sentences: readonly string[];
}

export function splitNarrationSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const matches = normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g);
  if (!matches) return [normalized];
  return matches.map((s) => s.trim()).filter((s) => s.length > 0);
}

/**
 * Naskah Narasi Suara Otomatis (TTS id-ID) untuk seluruh 20 Bab + Ringkasan 22:00.
 * Disusun berbasis docs/NASKAH-PRESENTER.md (durasi baca ~12–20 detik per bab),
 * menjelaskan cara kerja sistem MDIS dengan bahasa yang jernih dan ramah didengar,
 * tanpa meng-hardcode angka operasional dinamis di luar facts.ts (AGENTS.md §4.5).
 */
export const TOUR_NARRATION_SCRIPTS: Readonly<
  Record<TourNarrationKey, TourNarrationEntry>
> = {
  1: {
    key: 1,
    timeLabel: "05:30 WIB",
    title: "Hujan lebat di lereng Merapi",
    sentences: [
      "Pukul lima tiga puluh pagi. Hujan lebat mulai terpantau di lereng selatan Merapi.",
      "MDIS memantau wilayah DIY hingga tingkat kalurahan beserta aliran sungai utama seperti Kali Gendol dan Kali Boyong secara otomatis.",
      "Wilayah dan sungainya nyata, sedangkan angka sensor diberi label simulasi secara jujur.",
    ],
  },
  2: {
    key: 2,
    timeLabel: "05:50 WIB",
    title: "Tingkat Siaga MDMC naik",
    sentences: [
      "Pukul lima lima puluh. Tingkat Siaga internal MDMC naik mengikuti standar warna Perban BMKG Nomor 9 Tahun 2022: Waspada kuning, Siaga oranye, dan Awas merah.",
      "Perhatikan pemisahan mutlak di layar: kolom kiri adalah status internal MDMC usulan, sedangkan kolom Status Resmi BMKG dan BPBD tetap kosong hingga pemerintah mengumumkan.",
    ],
  },
  3: {
    key: 3,
    timeLabel: "06:05 WIB",
    title: "Aturan disahkan, Pusat mengabari Wilayah",
    sentences: [
      "Pukul enam lewat lima. Di Pustaka Aturan, seluruh kaidah dari Pedoman 2019, Qaidah UPP, dan SK PP 264 lahir sebagai usulan dan wajib lolos verifikasi kutipan sebelum disahkan pimpinan.",
      "Setelah disahkan, Meja Tanggap Darurat MDMC Pimpinan Pusat mengirim koordinasi peringatan kepada MDMC PWM DIY.",
    ],
  },
  4: {
    key: 4,
    timeLabel: "06:20 WIB",
    title: "Instruksi siaga lewat jalur pimpinan",
    sentences: [
      "Pukul enam dua puluh. Sesuai Qaidah UPP Pasal 7 dan SK PP 264, lembaga MDMC bersifat koordinatif dan tidak menerbitkan instruksi.",
      "Jika ada upaya menerbitkan instruksi atas nama lembaga, backend otomatis menolaknya.",
      "Instruksi siaga resmi diterbitkan oleh Pimpinan Wilayah Muhammadiyah, lalu diteruskan berjenjang melalui PDM, PCM, hingga ranting PRM.",
    ],
  },
  5: {
    key: 5,
    timeLabel: "06:51 WIB",
    title: "Ranting bersiap, satu belum menjawab",
    sentences: [
      "Pukul enam lima puluh satu. Pimpinan ranting mulai menyiapkan sekolah dan masjid Muhammadiyah sebagai titik evakuasi aman.",
      "Begitu satu ranting melewati tenggat tiga puluh menit tanpa tanda terima, sistem otomatis menandainya merah dan menaikkan eskalasi ke PCM induknya agar tidak ada wilayah terlewat diam-diam.",
    ],
  },
  6: {
    key: 6,
    timeLabel: "08:10 WIB",
    title: "Lahar dingin menerjang",
    sentences: [
      "Pukul delapan lewat sepuluh, lahar dingin turun di Kali Gendol.",
      "Perhatikan simulasi HP relawan di sisi kiri: relawan PRM Glagaharjo mengirim laporan lapangan beserta titik GPS, yang tetap berjalan meski sinyal luring.",
      "Begitu dikirim, sistem utama di kanan langsung menerima notifikasi, memverifikasi koordinator, lalu menghitung dampak dan rute bantuan terdekat.",
    ],
  },
  7: {
    key: 7,
    timeLabel: "08:30 WIB",
    title: "Kaji cepat 3–12 jam",
    sentences: [
      "Pukul delapan tiga puluh. Dalam jendela tiga hingga dua belas jam pertama, operator MDMC PDM Sleman melengkapi Formulir Asesmen bagian satu sampai sepuluh.",
      "Bagian delapan secara khusus mencatat kondisi amal usaha dan warga Muhammadiyah, lalu mengirimkannya melalui jalur Lapor Naik berjenjang dari PDM ke PWM hingga MDMC Pimpinan Pusat.",
    ],
  },
  8: {
    key: 8,
    timeLabel: "09:00 WIB",
    title: "Berapa yang terdampak",
    sentences: [
      "Pukul sembilan pagi. Mesin spasial memotong poligon zona bahaya lahar dengan peta penduduk simulasi di lereng Merapi.",
      "Sistem menyajikan perkiraan luas dampak, jiwa terdampak, pengungsi, dan kelompok rentan dalam rentang ketidakpastian, bukan angka tunggal yang seolah pasti.",
    ],
  },
  9: {
    key: 9,
    timeLabel: "09:15 WIB",
    title: "Kebutuhan: dari angka ke orang",
    sentences: [
      "Pukul sembilan lima belas. Angka dampak langsung diterjemahkan ke matriks kebutuhan operasional sesuai jenis bencana.",
      "Kebutuhan dipetakan ke sepuluh kompetensi relawan, empat standar pelayanan minimal Sphere 2018, dan fasilitas posko.",
      "Unit yang kapasitasnya belum terdata ditandai unknown dan tidak pernah dihitung sebagai tersedia.",
    ],
  },
  10: {
    key: 10,
    timeLabel: "09:30 WIB",
    title: "Kelas Respons C, Poskorda dibentuk",
    sentences: [
      "Pukul sembilan tiga puluh. Sistem membandingkan beban dampak dengan kapasitas setempat dan mengusulkan Kelas Respons C skala daerah.",
      "Dengan dasar aturan terlampir, Pimpinan Daerah Muhammadiyah Sleman menyetujui pembentukan Poskorda dan sistem langsung menyusun draf SK berwatermark simulasi siap cetak.",
    ],
  },
  11: {
    key: 11,
    timeLabel: "10:00 WIB",
    title: "Unit terdekat bergerak",
    sentences: [
      "Pukul sepuluh pagi. Mesin Quick Response Dispatch menyeleksi unit MDMC, RS PKU, amal usaha, dan ortom terdekat dalam hitungan milidetik.",
      "Panel Mengapa menjelaskan jarak, estimasi waktu tempuh, serta kapasitas tiap unit, lalu menerbitkan draf Surat Tugas relawan secara langsung.",
    ],
  },
  12: {
    key: 12,
    timeLabel: "10:40 WIB",
    title: "Hoaks Merapi erupsi besar",
    sentences: [
      "Pukul sepuluh empat puluh. Beredar pesan berantai hoaks tentang erupsi besar Merapi di grup relawan.",
      "Bagian Data dan Informasi Poskor mencocokkannya dengan rujukan resmi PVMBG dan BMKG, lalu menyiapkan draf klarifikasi cepat agar warga dan relawan tetap tenang.",
    ],
  },
  13: {
    key: 13,
    timeLabel: "11:30 WIB",
    title: "Posyan dibuka di amal usaha",
    sentences: [
      "Pukul sebelas tiga puluh. Pos Pelayanan dibuka di amal usaha Muhammadiyah yang terverifikasi berada di luar poligon zona bahaya.",
      "Validasi sistem menegakkan batas Pedoman 2019: maksimal dua kalurahan untuk setiap Posyan dan tim psikososial beranggotakan delapan hingga dua puluh relawan.",
    ],
  },
  14: {
    key: 14,
    timeLabel: "13:00 WIB",
    title: "Banjir Opak meluas ke Bantul",
    sentences: [
      "Pukul satu siang. Hujan lebat di hulu memicu banjir luapan Kali Opak dan Kali Oyo di Kabupaten Bantul.",
      "Sistem menggabungkan dampak spasial Sleman dan Bantul dari satu sumber fakta yang sama, sehingga dua kabupaten terdampak langsung terdeteksi untuk evaluasi eskalasi.",
    ],
  },
  15: {
    key: 15,
    timeLabel: "13:20 WIB",
    title: "Kelas B disahkan PWM, Poskorwil",
    sentences: [
      "Pukul satu dua puluh siang. Karena dua kabupaten terdampak dan rasio kecukupan daerah turun di bawah ambang, PWM DIY mengesahkan kenaikan ke Kelas Respons B skala wilayah.",
      "Poskorwil diaktifkan di lokasi aman dan MDMC PWM DIY mengirim koordinasi tawaran asistensi ke MDMC Pimpinan Pusat tanpa pengambilalihan sepihak.",
    ],
  },
  16: {
    key: 16,
    timeLabel: "14:00 WIB",
    title: "Relawan lintas daerah dan ortom",
    sentences: [
      "Pukul dua siang. Poskorwil memobilisasi dukungan relawan lintas PDM serta delapan organisasi otonom Muhammadiyah.",
      "Sesuai Pedoman halaman tiga puluh tujuh, sistem menahan status bertugas hingga tiga syarat wajib terpenuhi: Surat Tugas terbit, pemeriksaan kesehatan, dan orientasi keselamatan.",
    ],
  },
  17: {
    key: 17,
    timeLabel: "15:00 WIB",
    title: "Lazismu dan logistik",
    sentences: [
      "Pukul tiga sore. Penghimpunan dana kemanusiaan dan logistik mengalir melalui rekening Lazismu bertanda simulasi dalam prinsip One Muhammadiyah One Response.",
      "Setiap donasi dan penyaluran ke Posyan otomatis masuk ke laporan publik harian lengkap dengan penanda status audit LPPK serta tembusan ke Pusat.",
    ],
  },
  18: {
    key: 18,
    timeLabel: "16:30 WIB",
    title: "Suara warga dan kelompok rentan",
    sentences: [
      "Pukul empat tiga puluh sore. Akuntabilitas kemanusiaan diwujudkan dengan mendengar langsung suara penyintas melalui modul MEAL.",
      "Keluhan warga masuk ke antrean tindak lanjut dan prioritas layanan bagi lansia, disabilitas, ibu hamil, dan anak merujuk langsung pada Fikih Kebencanaan Tarjih.",
    ],
  },
  19: {
    key: 19,
    timeLabel: "19:00 WIB",
    title: "Rapat harian dan SITREP #1",
    sentences: [
      "Pukul tujuh malam. Begitu rapat koordinasi harian ditutup, sistem menyusun laporan situasi SITREP format MDMC bagian A sampai L secara otomatis.",
      "Tersedia pula versi ringkas WhatsApp di bawah seribu lima ratus karakter dengan seluruh angka seratus persen identik dengan layar komando.",
    ],
  },
  20: {
    key: 20,
    timeLabel: "21:30 WIB",
    title: "Malam: gempa M5,9 dan sinyal putus",
    sentences: [
      "Pukul sembilan tiga puluh malam. Gempa bumi simulasi mengguncang Bantul saat jaringan seluler terputus.",
      "Perhatikan HP relawan beralih ke Mode Luring sementara mesin QRD tetap memilih unit terdekat di bawah lima detik dan menyiapkan naskah siaran radio amatir siap baca.",
    ],
  },
  summary: {
    key: "summary",
    timeLabel: "22:00 WIB",
    title: 'Ringkasan "Hari ini di MDMC DIY"',
    sentences: [
      "Pukul sepuluh malam. Seluruh dua puluh bab simulasi satu hari di MDMC DIY telah selesai dijalankan secara deterministik.",
      "Seluruh angka di layar, laporan SITREP, dan dokumen PDF dua halaman berasal dari satu sumber fakta terpusat dengan sidik jejak terverifikasi, siap menjadi pijakan pilot DIY menuju tiga puluh delapan PWM di seluruh Indonesia.",
    ],
  },
};

export function getTourNarration(key: TourNarrationKey): TourNarrationEntry {
  if (key === "summary") {
    return TOUR_NARRATION_SCRIPTS.summary;
  }
  const clamped = Math.max(1, Math.min(20, Math.trunc(key)));
  return TOUR_NARRATION_SCRIPTS[clamped] ?? TOUR_NARRATION_SCRIPTS[1]!;
}

export function getFullNarrationText(key: TourNarrationKey): string {
  return getTourNarration(key).sentences.join(" ");
}
