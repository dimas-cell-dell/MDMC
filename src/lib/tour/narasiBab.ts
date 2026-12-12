/**
 * Narasi berfakta 20 bab Tur "Satu Hari di MDMC DIY" (N19-4, G8/G9/G14/G17).
 *
 * SATU sumber teks: `body` dibaca suara (TTS), tampil sebagai narasi kotak, dan dipecah
 * `splitNarrationSentences` menjadi subtitel; `happened[]` adalah kartu "Yang terjadi";
 * `caps[]` adalah caption panggung yang disinkronkan oleh op `caption` pada skrip DSL.
 *
 * Aturan gaya (GAMADA, ditulis ulang): adegan konkret, kalimat pendek, nada tenang,
 * `body` ≤ 60 kata, minimal dua kalimat TANPA placeholder (aman bagi poster dan suara saat
 * fakta belum tersedia). Seluruh angka hanya placeholder `{{kunci}}` dari `facts.ts`
 * (AGENTS.md §4.5): tak ada digit/angka dinamis yang diketik di sini. Pejabat hanya
 * jabatan; tokoh benang cerita hanya `{{storyName}}` (nama fiktif dari personel dunia).
 * Judul bab diturunkan dari `TOUR_INDEX`, bukan diketik.
 */
import { requireTourIndexEntry, TOUR_RINGKASAN, TOUR_TOTAL_BAB } from "./index";
import type { TourNarasi } from "./narration";

interface NarasiBody {
  body: string;
  happened: readonly string[];
  caps: readonly string[];
}

function narasi(bab: number, content: NarasiBody): TourNarasi {
  return { title: requireTourIndexEntry(bab).judul, ...content };
}

export const TOUR_NARASI: Readonly<Record<number, TourNarasi>> = {
  1: narasi(1, {
    body:
      "Subuh di lereng selatan Merapi. Awan gelap menggantung dan hujan turun deras. " +
      "Peta DIY memantau tiap sungai yang mengalir ke selatan. " +
      "Sensor simulasi mencatat {{rainCurrentMm}} mm per jam, memuncak {{rainPeakMm}} mm per jam pukul {{rainPeakTime}}. " +
      "Peluang hujan ekstrem di Sleman {{probSlemanPct}} persen.",
    happened: [
      "Sensor hujan lereng Merapi melonjak.",
      "Peta menandai koridor sungai yang rawan.",
      "Operator DIY memantau lebih awal.",
    ],
    caps: [
      "Peta DIY memantau koridor sungai Merapi",
      "Hujan {{rainCurrentMm}} mm/jam, puncak {{rainPeakMm}} mm/jam (SIMULASI)",
      "Peluang hujan ekstrem Sleman {{probSlemanPct}}%",
    ],
  }),

  2: narasi(2, {
    body:
      "Hujan terus naik, jadi MDMC bersiap lebih dulu. " +
      "Mesin Siaga menaikkan Sleman ke {{slemanSiagaLevel}}, dengan indeks risiko {{slemanRiskIndex}}. " +
      "Tingkat ini hanya usulan internal, berlabel {{internalLabel}}. " +
      "Kolom Status Resmi dari BMKG dan BNPB tetap terpisah dan tidak pernah diisi mesin.",
    happened: [
      "Hujan melewati ambang kesiagaan.",
      "Tingkat Siaga internal MDMC naik sesuai standar warna BMKG.",
      "Kolom Status Resmi dibiarkan terpisah.",
    ],
    caps: [
      "Siaga Sleman: {{slemanSiagaLevel}}, indeks risiko {{slemanRiskIndex}}",
      "{{internalLabel}}",
      "Status Resmi pemerintah tetap terpisah",
    ],
  }),

  3: narasi(3, {
    body:
      "Sebelum bertindak, pimpinan membuka Pustaka Aturan. " +
      "Semua aturan lahir sebagai usulan dan wajib lolos verifikasi kutipan. " +
      "Pustaka kini memuat {{rulesTotalCount}} aturan. " +
      "Setelah disahkan manusia, {{coordFromUnit}} mengirim koordinasi {{coordKind}} kepada {{coordToUnit}}. " +
      "Itu koordinasi, bukan perintah.",
    happened: [
      "Aturan baru berstatus usulan.",
      "Pengesahan demo dilakukan manusia berwenang.",
      "Pusat mengirim koordinasi, bukan instruksi.",
    ],
    caps: [
      "Aturan baru lahir sebagai USULAN",
      "Pengesahan demo, bukan pengesahan resmi MDMC",
      "{{coordFromUnit}} → {{coordToUnit}}: koordinasi {{coordKind}}",
    ],
  }),

  4: narasi(4, {
    body:
      "Lembaga MDMC tidak menerbitkan instruksi. Itu aturan persyarikatan, bukan sekadar kebiasaan. " +
      "Instruksi siaga datang dari pimpinan, yaitu {{instFromUnit}}, berdasarkan {{instRuleRef}}. " +
      "Ia turun berjenjang ke {{instTargetCount}} simpul, lewat PDM, PCM, sampai PRM. " +
      "Tiap penerima punya tenggat {{instAckDeadlineMinutes}} menit untuk menjawab.",
    happened: [
      "Pimpinan Wilayah menerbitkan instruksi siaga.",
      "Instruksi turun lewat PDM, PCM, dan PRM.",
      "Upaya instruksi atas nama MDMC ditolak sistem.",
    ],
    caps: [
      "Jalur kanan: instruksi hanya dari pimpinan",
      "{{instTargetCount}} simpul penerima, tenggat {{instAckDeadlineMinutes}} menit",
      "Instruksi atas nama MDMC ditolak sistem",
    ],
  }),

  5: narasi(5, {
    body:
      "Satu per satu ranting menjawab. Satu masih diam. " +
      "Setelah {{ackElapsedMinutes}} menit, {{ackOverdueUnit}} belum menanggapi instruksi. " +
      "Sistem menandainya merah dan menaikkan masalah ke {{ackEscalatedParent}}. " +
      "Tak ada ranting yang terlewat diam-diam.",
    happened: [
      "Tanda terima ranting masuk satu per satu.",
      "Satu ranting melewati tenggat.",
      "Sistem menaikkan eskalasi ke pimpinan induk.",
    ],
    caps: [
      "Tanda terima ranting masuk berjenjang",
      "{{ackOverdueUnit}} terlambat {{ackElapsedMinutes}} menit, eskalasi ke {{ackEscalatedParent}}",
    ],
  }),

  6: narasi(6, {
    body:
      "Pagi itu air sungai berubah keruh dan deras. " +
      "{{storyName}}, relawan MDMC, melihat lahar dingin turun di {{laharRiversLabel}}. " +
      "Ia mengirim laporan dari ponsel, bahkan saat sinyal lemah. " +
      "Model konseptual {{laharModelName}}, belum tervalidasi, menandai zona bahaya {{laharAreaKm2}} kilometer persegi di {{laharKabupaten}}.",
    happened: [
      "Lahar dingin turun di sungai hulu.",
      "Relawan melapor lewat ponsel, juga saat luring.",
      "Zona bahaya konseptual ditandai di peta.",
    ],
    caps: [
      "Relawan {{storyName}} mengirim laporan lapangan",
      "Laporan tersimpan luring bila sinyal putus",
      "Zona bahaya konseptual {{laharAreaKm2}} km² (SIMULASI)",
    ],
  }),

  7: narasi(7, {
    body:
      "Laporan {{storyName}} sudah terverifikasi koordinator. Kini kaji cepat dimulai di tingkat daerah. " +
      "Operator MDMC PDM {{asesmenKabupaten}} mengisi formulir asesmen, {{asesmenSectionCount}} bagian. " +
      "Kondisi amal usaha dan warga Muhammadiyah ikut tercatat. " +
      "Kirimannya naik berjenjang lewat {{asesmenRouteCount}} tingkat sampai MDMC Pimpinan Pusat.",
    happened: [
      "Laporan lapangan terverifikasi koordinator.",
      "Formulir asesmen diisi lengkap.",
      "Kiriman naik berjenjang ke Pimpinan Pusat.",
    ],
    caps: [
      "Kaji cepat dari laporan {{storyName}}",
      "Bagian kondisi amal usaha dan warga tercatat",
      "Lapor naik {{asesmenRouteCount}} tingkat hingga MDMC Pusat",
    ],
  }),

  8: narasi(8, {
    body:
      "Berapa orang yang terkena? Mesin spasial memotong zona bahaya dengan peta penduduk simulasi. " +
      "Hasilnya bukan satu angka pasti, melainkan rentang. " +
      "Di Sleman, {{slemanAffected}} jiwa terdampak dan {{slemanDisplaced}} jiwa mengungsi, tersebar di {{slemanKalurahanCount}} kalurahan.",
    happened: [
      "Zona bahaya dipotong dengan peta penduduk.",
      "Rentang terdampak {{slemanAffectedLow}} sampai {{slemanAffectedHigh}} jiwa.",
      "Hasil tampil sebagai rentang, bukan satu titik.",
    ],
    caps: [
      "Terdampak {{slemanAffected}} jiwa (SIMULASI)",
      "Pengungsi {{slemanDisplaced}} jiwa (SIMULASI)",
      "Luas dampak {{slemanAreaKm2}} km²",
    ],
  }),

  9: narasi(9, {
    body:
      "Angka dampak kini menjadi daftar kebutuhan nyata. " +
      "Mesin menghitung {{needsRelawanTotal}} kebutuhan relawan, {{needsMedisTotal}} tenaga medis, dan {{needsPosyanCount}} Posyan. " +
      "Standar Sphere menetapkan air bersih {{needsWaterLiters}} liter per hari. " +
      "Relawan {{storyName}} termasuk yang akan dikerahkan. " +
      "Unit yang kapasitasnya tidak diketahui tidak pernah dihitung tersedia.",
    happened: [
      "Dampak diterjemahkan menjadi kebutuhan.",
      "Standar Sphere menjadi dasar hitungan.",
      "Unit berkapasitas tidak diketahui tidak dihitung tersedia.",
    ],
    caps: [
      "Kebutuhan relawan dan tenaga medis dihitung",
      "Air bersih {{needsWaterLiters}} L/hari (BERSUMBER: Sphere)",
      "{{needsUnknownUnits}} unit kapasitas tidak diketahui, tidak dihitung",
    ],
  }),

  10: narasi(10, {
    body:
      "Sistem membandingkan beban dampak dengan kapasitas setempat. " +
      "Rasio kecukupan daerah {{kelasCRasioDaerahPct}} persen, jadi sistem mengusulkan Kelas Respons {{kelasCName}}, skala {{kelasCSkala}}. " +
      "Usulan itu berlabel Internal MDMC (usulan). " +
      "Pimpinan PDM Sleman menyetujuinya, lalu draf SK {{kelasCPoskorType}} siap dicetak. " +
      "Laporan {{storyName}} kini berbuah keputusan.",
    happened: [
      "Rasio kecukupan daerah dihitung otomatis.",
      "Pimpinan PDM Sleman menyetujui usulan.",
      "Draf SK {{kelasCPoskorType}} tersusun, berwatermark simulasi.",
    ],
    caps: [
      "Kelas Respons {{kelasCName}} · Internal MDMC (usulan)",
      "Rasio kecukupan daerah {{kelasCRasioDaerahPct}}%",
      "Draf SK {{kelasCPoskorType}} siap dicetak",
    ],
  }),

  11: narasi(11, {
    body:
      "Poskorda aktif, dan bantuan harus segera berangkat. " +
      "Mesin QRD memilih {{qrdUnitCount}} unit persyarikatan terdekat dalam {{qrdElapsedMs}} milidetik. " +
      "Tiap unit disertai alasan jarak, waktu tempuh, dan kapasitas. " +
      "Draf Surat Tugas langsung siap dicetak untuk relawan seperti {{storyName}}.",
    happened: [
      "Unit MDMC, rumah sakit, dan amal usaha terdekat diseleksi.",
      "Alasan jarak dan kapasitas ditampilkan.",
      "Surat Tugas relawan disiapkan.",
    ],
    caps: [
      "QRD selesai dalam {{qrdElapsedMs}} ms",
      "Alasan tiap unit: jarak, waktu tempuh, kapasitas",
      "{{qrdUnitCount}} unit terpilih untuk dikerahkan",
    ],
  }),

  12: narasi(12, {
    body:
      "Di tengah kerja lapangan, kabar bohong beredar. " +
      "Isu {{hoaxTitle}} menyebar lewat {{hoaxChannel}}. " +
      "Unit {{hoaxUnit}} mencocokkannya dengan rujukan resmi PVMBG dan BMKG. " +
      "Draf klarifikasi pun disiapkan agar warga dan relawan tetap tenang.",
    happened: [
      "Isu hoaks terdeteksi dari kanal pesan.",
      "Fakta dicocokkan dengan rujukan resmi.",
      "Klarifikasi disiapkan untuk warga.",
    ],
    caps: [
      "Hoaks terdeteksi: {{hoaxTitle}}",
      "Beredar lewat {{hoaxChannel}}",
      "Klarifikasi oleh {{hoaxUnit}}",
    ],
  }),

  13: narasi(13, {
    body:
      "Pengungsi butuh tempat yang aman dan layak. " +
      "Pos Pelayanan dibuka di amal usaha Muhammadiyah di luar zona bahaya. " +
      "Sistem melayani {{needsPosyanCount}} titik Posyan. " +
      "Aturan Pedoman dijaga langsung oleh validasi: terlalu banyak kalurahan untuk sebuah Posyan akan ditolak.",
    happened: [
      "Pos Pelayanan dibuka di amal usaha yang aman.",
      "Dari laporan {{storyName}}, bantuan sampai ke pengungsi.",
      "Batas Pedoman ditegakkan oleh validasi.",
    ],
    caps: [
      "Posyan dibuka di amal usaha di luar zona bahaya",
      "{{needsPosyanCount}} titik Posyan dibutuhkan",
      "Batas Pedoman ditegakkan validasi sistem",
    ],
  }),

  14: narasi(14, {
    body:
      "Siang hari, hujan hulu meluapkan Kali Opak dan Kali Oyo. " +
      "Banjir menjalar ke Bantul dan menambah {{bantulKalurahanCount}} kalurahan terdampak. " +
      "Sistem menggabungkan dampak Sleman dan Bantul dari satu sumber fakta. " +
      "Totalnya {{combinedAffected}} jiwa terdampak dan {{combinedDisplaced}} jiwa mengungsi di {{combinedKabupatenCount}} kabupaten.",
    happened: [
      "Banjir Kali Opak menjalar ke Bantul.",
      "Dampak Sleman dan Bantul digabung dari satu sumber.",
      "Skala keadaan dievaluasi ulang.",
    ],
    caps: [
      "Bantul bertambah {{bantulKalurahanCount}} kalurahan terdampak",
      "Total {{combinedAffected}} jiwa terdampak · {{combinedDisplaced}} mengungsi",
      "{{combinedKabupatenCount}} kabupaten · {{combinedKalurahanCount}} kalurahan · {{combinedAreaKm2}} km²",
    ],
  }),

  15: narasi(15, {
    body:
      "Beban makin berat. " +
      "Rasio kecukupan daerah turun ke {{kelasBRasioDaerahPct}} persen di {{kelasBKabupatenCount}} kabupaten, di bawah ambang. " +
      "Pimpinan Wilayah mengesahkan kenaikan ke Kelas Respons {{kelasBName}}, skala {{kelasBSkala}}. " +
      "MDMC PWM lalu menawarkan asistensi kepada MDMC Pusat, tanpa mengambil alih.",
    happened: [
      "Rasio kecukupan daerah turun di bawah ambang.",
      "Pimpinan Wilayah mengesahkan kenaikan kelas.",
      "MDMC Wilayah menawarkan asistensi ke Pusat.",
    ],
    caps: [
      "Kelas Respons {{kelasBName}} · skala {{kelasBSkala}} · Internal MDMC (usulan)",
      "Rasio kecukupan daerah {{kelasBRasioDaerahPct}}%",
      "Tawaran asistensi ke MDMC Pusat — koordinasi, bukan instruksi",
    ],
  }),

  16: narasi(16, {
    body:
      "Bantuan datang dari mana-mana. " +
      "Poskorwil memanggil {{supportingUnitsCount}} unit lintas PDM dan organisasi otonom ke {{targetKabupatenCount}} kabupaten terdampak. " +
      "Relawan baru berstatus bertugas bila Surat Tugas terbit, kesehatannya diperiksa, dan orientasi keselamatannya selesai. " +
      "Selama syarat itu belum lengkap, statusnya ditahan.",
    happened: [
      "Dukungan lintas PDM dan ortom dipanggil.",
      "Surat Tugas, pemeriksaan kesehatan, dan orientasi dicek.",
      "Status bertugas ditahan sampai syarat lengkap.",
    ],
    caps: [
      "Dukungan lintas PDM dan ortom",
      "{{supportingUnitsCount}} unit pendukung menuju {{targetKabupatenCount}} kabupaten",
      "Status bertugas ditahan sampai syarat lengkap",
    ],
  }),

  17: narasi(17, {
    body:
      "Dermawan dari banyak penjuru mulai menyalurkan bantuan. " +
      "Lewat rekening fiktif {{lazismuRekening}}, Lazismu mencatat donasi uang {{lazismuCashIdr}} dan {{lazismuNaturaPackages}} paket natura, semuanya simulasi. " +
      "Setiap rupiah tercatat dan bisa ditelusuri. " +
      "Laporan publik harian ikut diperbarui, dengan status audit LPPK {{lazismuAuditLppk}} dan tembusan ke Pusat.",
    happened: [
      "Donasi uang dan natura tercatat.",
      "Laporan publik harian diperbarui.",
      "Tembusan otomatis ke Pusat.",
    ],
    caps: [
      "Rekening fiktif {{lazismuRekening}} · SIMULASI",
      "Donasi uang {{lazismuCashIdr}} · {{lazismuNaturaPackages}} paket natura",
      "Status audit LPPK: {{lazismuAuditLppk}}",
    ],
  }),

  18: narasi(18, {
    body:
      "Seorang warga di {{mealPosyan}} menyampaikan keluhan soal {{mealTopic}}. " +
      "Keluhan itu masuk antrean MEAL agar ditindaklanjuti. " +
      "Layanan lebih dulu untuk lansia, penyandang disabilitas, ibu hamil, dan anak. " +
      "Rujukannya Fikih Kebencanaan, {{mealFikihRef}}. " +
      "Respons bukan sekadar membagikan barang, tetapi menjaga martabat penyintas.",
    happened: [
      "Keluhan warga masuk antrean MEAL.",
      "Kelompok rentan dilayani lebih dulu.",
      "Rujukan Fikih Kebencanaan dikutip.",
    ],
    caps: [
      "Keluhan dari {{mealPosyan}}: {{mealTopic}}",
      "Prioritas lansia, disabilitas, ibu hamil, dan anak",
      "Rujukan: {{mealFikihRef}}",
    ],
  }),

  19: narasi(19, {
    body:
      "Rapat koordinasi harian ditutup menjelang malam. " +
      "Sistem langsung menyusun SITREP nomor {{sitrepNumber}}, lengkap {{sitrepSectionCount}} bagian, dengan versi WhatsApp paling banyak {{sitrepWaMaxChars}} karakter. " +
      "Isinya sama dengan layar: {{combinedAffected}} jiwa terdampak, {{combinedDisplaced}} mengungsi. " +
      "Tak ada angka yang diketik ulang oleh manusia. " +
      "Kini telusuri laporan {{storyName}}, dari ponsel sampai SITREP ini.",
    happened: [
      "Rapat harian ditutup dan SITREP disusun otomatis.",
      "Angka SITREP sama dengan layar.",
      "Satu laporan ditelusuri sampai ke laporan situasi.",
    ],
    caps: [
      "Terdampak {{combinedAffected}} jiwa — sama dengan layar",
      "Pengungsi {{combinedDisplaced}} jiwa — sama dengan layar",
      "{{combinedKalurahanCount}} kalurahan — sama dengan layar",
      "Jejak Data: laporan {{storyName}} menyeberangi banyak modul",
    ],
  }),

  20: narasi(20, {
    body:
      "Malam hari, tanah bergetar di selatan Yogyakarta. " +
      "Gempa simulasi M{{quakeMagnitude}} pada kedalaman {{quakeDepthKm}} kilometer mengguncang Bantul. " +
      "Jaringan seluler terputus, statusnya {{quakeCommsStatus}}. " +
      "Ponsel relawan beralih ke mode luring, dan QRD tetap memilih unit terdekat dalam {{qrdQuakeElapsedMs}} milidetik. " +
      "Naskah siaran radio disiapkan di kanal {{radioChannel}}. " +
      "Sistem tetap berguna saat internet padam.",
    happened: [
      "Gempa simulasi mengguncang Bantul.",
      "Jaringan seluler terputus, ponsel masuk mode luring.",
      "Naskah siaran radio disiapkan otomatis.",
    ],
    caps: [
      "Gempa simulasi M{{quakeMagnitude}} · kedalaman {{quakeDepthKm}} km",
      "QRD merespons dalam {{qrdQuakeElapsedMs}} ms",
      "Kanal radio {{radioChannel}} · komunikasi {{quakeCommsStatus}}",
    ],
  }),
};

/**
 * Narasi penutup (Ringkasan 22:00, N19-5). Aturan sama dengan bab: `body` ≤ 60 kata, ≥ 2 kalimat
 * tanpa placeholder (aman bagi suara dan poster), angka hanya `{{kunci}}` dari enam angka
 * Ringkasan (`ringkasan.ts` → `getTourSummary().ringkasan`). Tak ada digit yang diketik.
 */
export const TOUR_RINGKASAN_NARASI: TourNarasi = {
  title: TOUR_RINGKASAN.judul,
  body:
    "Malam tiba dan hari simulasi di MDMC DIY berakhir. " +
    "Semua angka berasal dari satu dunia yang sama. " +
    "Tercatat {{sumLapangan}} laporan lapangan diverifikasi, {{sumWarga}} warga terdampak, dan {{sumPengungsi}} warga mengungsi. " +
    "MDMC mengirim {{sumKoordinasi}} koordinasi dan mengklarifikasi {{sumHoaks}} hoaks, sementara Lazismu mencatat {{sumCashIdr}}. " +
    "Semuanya berlabel simulasi, silakan coba sendiri.",
  happened: [
    "Enam angka hari ini dihitung dari satu dunia simulasi.",
    "Layar, lembar cetak, dan PDF memakai angka yang sama.",
    "Setiap modul bisa dicoba sendiri tanpa tur.",
  ],
  caps: [
    "{{sumLapangan}} laporan lapangan diverifikasi",
    "{{sumWarga}} warga terdampak · {{sumPengungsi}} mengungsi (perkiraan)",
    "{{sumKoordinasi}} koordinasi · {{sumHoaks}} hoaks diklarifikasi · {{sumCashIdr}} (fiktif)",
  ],
};

export function getNarasi(bab: number): TourNarasi {
  requireTourIndexEntry(bab);
  const found = TOUR_NARASI[bab];
  if (!found) {
    throw new Error(`Narasi bab ${bab} belum ada (harus 1..${TOUR_TOTAL_BAB}).`);
  }
  return found;
}
