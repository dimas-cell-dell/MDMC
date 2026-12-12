# Spesifikasi Tur 20 Bab "Satu Hari di MDMC DIY" (Kartu `N19-1`)

> **Fungsi dokumen:** kontrak per bab untuk kartu `N19-2` s.d. `N19-6`. Format 6 bagian mengikuti pola `tahap5-plan.md` §2 pada repo referensi GAMADA (pola saja, bukan salinan): **link · auto · visitor · narasi · done · hook**.
> **Sumber kebenaran judul/jam/modul:** `src/lib/tour/index.ts` (`TOUR_INDEX`). Tes `tests/unit/n19-tour-index.test.ts` membandingkan heading `### Bab n · HH.MM — judul` di berkas ini dengan indeks (setelah normalisasi `.` ↔ `:`); jangan mengubah judul/jam di sini tanpa mengubah indeks.
> **Skenario:** 7 Desember 2026, `05:30` → `22:00`, seed `2026`. Sidik jejak akhir `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` (39 peristiwa) tidak boleh berubah.

## 1. Aturan Bersama Semua Bab

1. **Urutan awal bab (G11):** transisi → jam dunia diatur → `prepareThrough(bab)` (dunia disiapkan sampai peristiwa bab itu, idempoten) → panggung memuat rute modul dengan peran bab → tunggu `stage:ready` → timer bab berjalan → langkah → tahan sampai durasi → bab berikut. Bab berikutnya dipramuat.
2. **Angka:** seluruh angka narasi, poster, dan Ringkasan berasal dari `src/lib/world/facts.ts` (`getChapterFacts`, `getTourSummary`). Placeholder tanpa nilai menahan barisnya; tampil `Ringkasan bab tampil setelah data simulasi tersedia.` bila seluruh baris tertahan. Tak pernah `0`, `NaN`, `undefined`, `…`.
3. **Label jujur:** angka dampak, kapasitas, sensor, uang berlabel `SIMULASI`; tiga standar Sphere 2018 berlabel `BERSUMBER`. Tingkat Siaga dan Kelas Respons selalu bersama lencana `Internal MDMC (usulan)`; kolom `Status Resmi` terpisah.
4. **Tanpa nama orang nyata:** pejabat hanya jabatan; tokoh benang cerita dari `data/fiktif/nama.csv`.
5. **Done (predikat sukses):** `done = (semua jenis peristiwa wajib bab ada di world_events) ∧ (jam dunia ≥ jam bab)` — persis `getChapterFacts().done` pada `facts.ts`; poster terdegradasi tetap menghitung `done` karena langkah dunia tetap berjalan.
6. **Visitor (Ambil alih):** membuka rute dan peran yang sama dengan keadaan dunia saat itu; pengunjung menjelajah/membaca. Tindakan yang mengubah dunia (mengesahkan, menerbitkan, mengirim) tidak dilakukan pengunjung selama tur; What-If bersifat non-mutatif. Dinonaktifkan dengan alasan terlihat pada bab yang diputar sebagai poster.
7. **Hook:** kait berupa `data-testid` yang sudah ada atau atribut `data-tour="…"` aditif (tanpa mengubah perilaku, teks, atau gaya modul). `npm.cmd run audit:tour` memeriksa tiap selector DSL ada di kode halaman modul.
8. **Durasi rencana (1×):** 18–30 dtk per bab; total bab ≈ 8 menit 4 detik, ditambah pembuka ±12 dtk dan Ringkasan ±20 dtk ≈ 8,6 menit — di dalam anggaran G12 (7–10 menit). Angka per bab di bawah adalah rencana awal; sumber kebenaran adalah data DSL (`N19-4`) dan tes unit `N19-3` yang mencetak totalnya.
9. **Benang cerita (G17):** satu relawan fiktif (baris `kategori=relawan` pertama pada `data/fiktif/nama.csv`, id `FKT-001`, nama dibaca saat dijalankan, bukan diketik di komponen) menembus Bab 6, 7, 9, 10, 11, 13, dan menutup di Bab 19 sebagai **Jejak Data**. Penanda `●` di bawah menunjukkan bab yang memuat benang itu.

## 2. Spesifikasi Per Bab

### Bab 1 · 05.30 — Hujan lebat di lereng Merapi
- **Link:** `/?mode=simulasi` · peran `operator_diy` · modul `peta`.
- **Auto:** menyiapkan dunia ke 05:30; peta DIY luring menyorot koridor Merapi dan sungai utama; narasi dibaca.
- **Visitor:** geser/zoom peta, nyalakan lapisan sungai dan hujan; tidak mengubah dunia.
- **Narasi:** hujan lereng selatan tercatat dan diproyeksikan memuncak; peluang hujan ekstrem 6 jam; wilayah nyata, angka sensor `SIMULASI`.
- **Done:** peristiwa `rain.updated` ada ∧ jam ≥ 05:30. Durasi rencana 22 dtk.
- **Hook:** `[data-testid="map-diy-card"]`. Angka poster: `rainCurrentMm`, `rainPeakMm`, `probSlemanPct`.

### Bab 2 · 05.50 — Tingkat Siaga MDMC naik
- **Link:** `/siaga` · peran `ketua_mdmc_diy` · modul `siaga`.
- **Auto:** menyorot lencana Siaga Sleman berwarna BMKG (oranye) bersama `Internal MDMC (usulan)`; kolom `Status Resmi` tampil terpisah dan kosong.
- **Visitor:** membuka rincian indeks risiko Sleman dan Bantul; tidak ada tombol yang menyalin status internal ke resmi.
- **Narasi:** Siaga internal naik mengikuti standar warna Perban BMKG; pemisahan mutlak internal vs resmi.
- **Done:** `siaga.raised` ∧ jam ≥ 05:50. Durasi rencana 22 dtk.
- **Hook:** `[data-testid="siaga-badge-sleman"]`. Angka poster: `slemanSiagaLevel`, `slemanRiskIndex`, `bantulSiagaLevel`.

### Bab 3 · 06.05 — Aturan disahkan, Pusat mengabari Wilayah
- **Link:** `/aturan` (peran `admin_pusat`) lalu `/jalur` (peran `operator_pusat`) · modul `aturan`, `jalur`.
- **Auto:** menyorot spanduk `Pengesahan demo, bukan pengesahan resmi MDMC`, lalu kolom Koordinasi di Dua Jalur.
- **Visitor:** menelusuri Pustaka Aturan (status `USULAN`/`DISAHKAN`, hasil `verifyCitation`, kutipan); membaca kiriman koordinasi MDMC PP → MDMC PWM DIY.
- **Narasi:** seluruh aturan lahir `USULAN`, disahkan klik manusia; kiriman MDMC adalah koordinasi, bukan perintah.
- **Done:** `koordinasi.sent` ∧ jam ≥ 06:05. Durasi rencana 26 dtk.
- **Hook:** `[data-testid="demo-ratification-banner"]`, `[data-testid="lane-koordinasi-column"]`. Angka poster: `rulesTotalCount`, `coordKind`, `coordToUnit`.

### Bab 4 · 06.20 — Instruksi siaga lewat jalur pimpinan
- **Link:** `/jalur` · peran `pimpinan_pwm` · modul `jalur`.
- **Auto:** menyorot kolom Instruksi (PWM → PDM → PCM → PRM) beserta tenggat tanda terima.
- **Visitor:** membaca pohon penerima dan tenggat; penerbitan instruksi atas nama unit MDMC ditolak backend **HTTP 422** dengan pesan `Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)`.
- **Narasi:** instruksi hanya dari Pimpinan kepada anak langsungnya; MDMC tidak menerbitkan instruksi dan tidak menghubungi PCM/PRM langsung.
- **Done:** `instruksi.approved` ∧ jam ≥ 06:20. Durasi rencana 24 dtk.
- **Hook:** `[data-testid="lane-instruksi-column"]`. Angka poster: `instFromUnit`, `instTargetCount`, `instAckDeadlineMinutes`.

### Bab 5 · 06.51 — Ranting bersiap, satu belum menjawab
- **Link:** `/jalur` · peran `prm_glagaharjo` · modul `jalur`.
- **Auto:** menyorot hitungan eskalasi; satu ranting melewati tenggat ditandai merah dan dinaikkan ke PCM induknya.
- **Visitor:** membaca status tanda terima per ranting; tidak ada pengiriman langsung dari MDMC ke PCM/PRM.
- **Narasi:** tidak ada ranting yang terlewat diam-diam.
- **Done:** `ack.escalated` ∧ jam ≥ 06:51. Durasi rencana 22 dtk.
- **Hook:** `[data-testid="lanes-escalated-count"]`. Angka poster: `ackElapsedMinutes`, `ackOverdueUnit`, `ackEscalatedParent`.

### Bab 6 · 08.10 — Lahar dingin menerjang
- **Link:** `/field` · peran `relawan_sleman` (sekunder `koordinator_sleman`) · modul `field` · HP Relawan (`lahar_gendol`).
- **Auto:** HP relawan di sisi kiri mengirim laporan lapangan berikut titik GPS (tetap tersimpan luring), sistem utama menerima dan koordinator memverifikasi. ●
- **Visitor:** membuka formulir laporan lapangan dan saklar luring; tidak mengirim laporan nyata.
- **Narasi:** model bahaya konseptual (`probability_validated = false`) menandai aliran lahar; verifikasi berjenjang mencegah pengerahan salah sasaran.
- **Done:** `lahar.detected` ∧ jam ≥ 08:10. Durasi rencana 28 dtk.
- **Hook:** `[data-testid="toggle-field-offline"]`. Angka poster: `laharModelName`, `laharAreaKm2`, `laharReachKm`.

### Bab 7 · 08.30 — Kaji cepat 3–12 jam
- **Link:** `/asesmen?tab=VIII` · peran `operator_sleman` · modul `asesmen` · HP Relawan (`lahar_gendol`).
- **Auto:** membuka tab VIII (kondisi AUM dan warga Muhammadiyah) dan menyorot bagian itu; jalur Lapor Naik berjenjang PDM → PWM → MDMC PP. ●
- **Visitor:** membaca bagian I–X dan rute Lapor Naik.
- **Narasi:** formulir asesmen I–X dikirim berjenjang; Pusat mendapat kaji cepat seragam.
- **Done:** `asesmen.submitted` ∧ jam ≥ 08:30. Durasi rencana 24 dtk.
- **Hook:** `[data-testid="asesmen-tab-VIII"]`, `[data-testid="asesmen-section-viii"]`. Angka poster: `asesmenSectionCount`, `asesmenRouteCount`, `asesmenKabupaten`.

### Bab 8 · 09.00 — Berapa yang terdampak
- **Link:** `/dampak` · peran `operator_sleman` · modul `dampak`.
- **Auto:** menyorot estimasi terdampak dan pengungsi Sleman beserta rentang ketidakpastian ±20%.
- **Visitor:** membaca rincian per kalurahan dan rentang; tidak mengubah poligon.
- **Narasi:** perpotongan poligon bahaya dengan penduduk simulasi menghasilkan rentang, bukan angka tunggal.
- **Done:** `impact.computed` ∧ jam ≥ 09:00. Durasi rencana 24 dtk.
- **Hook:** `[data-testid="impact-affected"]`. Angka poster: `slemanKalurahanCount`, `slemanAffected`, `slemanDisplaced`, `slemanAreaKm2`.

### Bab 9 · 09.15 — Kebutuhan: dari angka ke orang
- **Link:** `/kebutuhan` (tab SPM) · peran `operator_sleman` · modul `kebutuhan`.
- **Auto:** menyorot peringatan kapasitas `unknown` yang tidak dihitung tersedia. ●
- **Visitor:** membuka tiga tab (kompetensi, SPM Sphere 2018, fasilitas); membaca rumus.
- **Narasi:** dampak diterjemahkan ke sepuluh kompetensi relawan, empat standar Sphere 2018 (`BERSUMBER`), dan Posyan; unit `unknown` tidak pernah dihitung tersedia.
- **Done:** `needs.computed` ∧ jam ≥ 09:15. Durasi rencana 26 dtk.
- **Hook:** `[data-testid="needs-tab-spm"]`, `[data-testid="unknown-capacity-warning"]`. Angka poster: `needsPosyanCount`, `needsRelawanTotal`, `needsWaterLiters`, `needsUnknownUnits`.

### Bab 10 · 09.30 — Kelas Respons C, Poskorda dibentuk
- **Link:** `/kelas-respons` · peran `pimpinan_pdm_sleman` · modul `kelas`, `posko`.
- **Auto:** menyorot lencana Kelas Respons C (bingkai tebal, huruf kapital besar, bukan palet Siaga) bersama `Internal MDMC (usulan)` dan `<DasarAturan />`. ●
- **Visitor:** membaca rasio kecukupan dan dasar aturan; draf SK Poskorda berwatermark `DRAF · SIMULASI`.
- **Narasi:** sistem mengusulkan Kelas C skala Daerah; persetujuan pimpinan menyusun draf SK.
- **Done:** `kelas.approved` ∧ `poskor.drafted` ∧ jam ≥ 09:30. Durasi rencana 24 dtk.
- **Hook:** `[data-testid="kelas-respons-badge"]`. Angka poster: `kelasCName`, `kelasCRasioDaerahPct`, `kelasCPoskorType`.

### Bab 11 · 10.00 — Unit terdekat bergerak
- **Link:** `/qrd` · peran `operator_sleman` · modul `qrd`.
- **Auto:** menyorot panel "Mengapa unit ini?" (jarak, estimasi tempuh, kapasitas) dan draf Surat Tugas. ●
- **Visitor:** membuka alasan pemilihan tiap unit; unit berkapasitas `unknown` tidak muncul sebagai tersedia.
- **Narasi:** mesin QRD memilih unit MDMC, RS PKU, AUM, dan ortom terdekat dalam hitungan milidetik.
- **Done:** `qrd.run` ∧ jam ≥ 10:00. Durasi rencana 24 dtk.
- **Hook:** `[data-testid="qrd-why-panel"]`. Angka poster: `qrdUnitCount`, `qrdElapsedMs`.

### Bab 12 · 10.40 — Hoaks "Merapi erupsi besar"
- **Link:** `/meal?tab=hoax` · peran `operator_sleman` · modul `meal`.
- **Auto:** membuka tab Hoaks dan menyorotnya; draf klarifikasi merujuk status resmi PVMBG/BMKG.
- **Visitor:** membaca isu, kanal, dan draf klarifikasi; klarifikasi tetap draf.
- **Narasi:** pesan berantai dicocokkan dengan rujukan resmi oleh bagian Data-Informasi.
- **Done:** `hoax.detected` ∧ `klarifikasi.drafted` ∧ jam ≥ 10:40. Durasi rencana 22 dtk.
- **Hook:** `[data-testid="meal-tab-hoax"]`. Angka poster: `hoaxFactStatus`, `hoaxUnit`.

### Bab 13 · 11.30 — Posyan dibuka di amal usaha
- **Link:** `/posko?tab=posyan` · peran `operator_sleman` · modul `posko`.
- **Auto:** membuka tab Posyan dan menyorotnya; validasi maksimal 2 kalurahan per Posyan dan psikososial 8–20 relawan. ●
- **Visitor:** membaca daftar Posyan dan batas validasi.
- **Narasi:** Posyan dibuka di aset AUM aman di luar poligon bahaya; pelanggaran batas ditolak HTTP 422.
- **Done:** `poskor.drafted` ∧ jam ≥ 11:30. Durasi rencana 22 dtk.
- **Hook:** `[data-testid="posko-tab-posyan"]`. Angka poster: `needsPosyanCount`, `kelasCPoskorType`.

### Bab 14 · 13.00 — Banjir Opak meluas ke Bantul
- **Link:** `/dampak` · peran `operator_bantul` · modul `peta`, `dampak`.
- **Auto:** menyorot dampak gabungan Sleman + Bantul dari satu sumber fakta.
- **Visitor:** membaca rincian per kabupaten dan total gabungan.
- **Narasi:** dua kabupaten terdampak dihitung dari fakta yang sama sehingga terdeteksi untuk evaluasi eskalasi.
- **Done:** `impact.area_added` ∧ jam ≥ 13:00. Durasi rencana 24 dtk.
- **Hook:** `[data-testid="impact-affected"]`. Angka poster: `combinedKabupatenCount`, `combinedKalurahanCount`, `combinedAffected`, `combinedDisplaced`.

### Bab 15 · 13.20 — Kelas B disahkan PWM, Poskorwil
- **Link:** `/kelas-respons` (lalu `/jalur`) · peran `pimpinan_pwm` · modul `kelas`, `posko`, `jalur`.
- **Auto:** menyorot eskalasi ke Kelas B skala Wilayah, `Internal MDMC (usulan)`, dan koordinasi tawaran asistensi ke MDMC PP.
- **Visitor:** What-If Kelas A (non-mutatif; dunia dan sidik jejak tidak berubah).
- **Narasi:** rasio kecukupan daerah turun di bawah ambang; PWM mengesahkan; tidak ada pengambilalihan sepihak.
- **Done:** `kelas_b.approved` ∧ `poskorwil.activated` ∧ jam ≥ 13:20. Durasi rencana 26 dtk.
- **Hook:** `[data-testid="kelas-respons-badge"]`. Angka poster: `kelasBName`, `kelasBKabupatenCount`, `kelasBRasioDaerahPct`, `kelasBRasioWilayahPct`.

### Bab 16 · 14.00 — Relawan lintas daerah dan ortom
- **Link:** `/posko?tab=relawan` · peran `ketua_mdmc_diy` · modul `posko`.
- **Auto:** membuka tab Relawan; tiga syarat bertugas (Surat Tugas, pemeriksaan kesehatan, orientasi keselamatan) menahan status "bertugas".
- **Visitor:** membaca status syarat per relawan; relawan dan warga bernama fiktif.
- **Narasi:** dukungan lintas PDM dan ortom dimobilisasi tanpa melompati syarat keselamatan.
- **Done:** `relawan.cross_district_requested` ∧ jam ≥ 14:00. Durasi rencana 22 dtk.
- **Hook:** `[data-testid="posko-tab-relawan"]`. Angka poster: `supportingUnitsCount`, `targetKabupatenCount`.

### Bab 17 · 15.00 — Lazismu dan logistik
- **Link:** `/lazismu` · peran `lazismu_diy` (sekunder `logistik_bantul`) · modul `lazismu`.
- **Auto:** menyorot laporan publik harian dengan rekening fiktif berlabel `SIMULASI` dan status audit LPPK.
- **Visitor:** membaca penghimpunan dan penyaluran; tidak ada nomor rekening atau HP nyata.
- **Narasi:** dana dan logistik masuk laporan publik harian, tembusan ke Pusat.
- **Done:** `donasi.received` ∧ `lazismu.ledger_recorded` ∧ jam ≥ 15:00. Durasi rencana 22 dtk.
- **Hook:** `[data-testid="lazismu-daily-public-report"]`. Angka poster: `lazismuCashIdr`, `lazismuNaturaPackages`, `lazismuAuditLppk`.

### Bab 18 · 16.30 — Suara warga dan kelompok rentan
- **Link:** `/meal` · peran `koordinator_sleman` · modul `meal`.
- **Auto:** menyorot kutipan Fikih Kebencanaan pada antrean umpan balik MEAL.
- **Visitor:** membaca antrean dan penanda prioritas kelompok rentan (lansia, disabilitas, ibu hamil, anak).
- **Narasi:** keluhan warga masuk antrean tindak lanjut; prioritas merujuk Fikih Kebencanaan Tarjih.
- **Done:** `umpanbalik.received` ∧ `meal.feedback_queued` ∧ jam ≥ 16:30. Durasi rencana 22 dtk.
- **Hook:** `[data-testid="meal-fikih-citation"]`. Angka poster: `mealPosyan`, `mealFikihRef`.

### Bab 19 · 19.00 — Rapat harian dan SITREP #1
- **Link:** `/sitrep` · peran `ketua_mdmc_diy` (sekunder `pimpinan_pwm`) · modul `sitrep`.
- **Auto:** menyorot metrik terdampak SITREP A–L dan versi WhatsApp (≤ 1.500 karakter); menutup dengan **Jejak Data**: linimasa simpul yang diputar otomatis, tiap simpul satu baris `audit_logs`/peristiwa dunia nyata, memperlihatkan satu laporan melintasi modul. ●
- **Visitor:** membaca SITREP dan menelusuri simpul Jejak Data; angka identik dengan layar modul dan PDF.
- **Narasi:** begitu rapat ditutup, SITREP tersusun otomatis dari fakta yang sama dengan layar.
- **Done:** `rapat.closed` ∧ `sitrep.drafted` ∧ jam ≥ 19:00. Durasi rencana 30 dtk.
- **Hook:** `[data-testid="sitrep-metric-affected"]`. Angka poster: `sitrepNumber`, `combinedAffected`, `combinedDisplaced`, `sitrepWaMaxChars`.

### Bab 20 · 21.30 — Malam: gempa M5,9 dan sinyal putus
- **Link:** `/qrd?scenario=gempa_bantul&comms=sinyal_putus` · peran `operator_diy` · modul `qrd` · HP Relawan (`gempa_bantul`, sinyal luring).
- **Auto:** HP relawan beralih ke Mode Luring; QRD tetap memilih unit terdekat dalam batas 5 detik dan menyiapkan naskah radio amatir. ●
- **Visitor:** membaca panel radio dan antrean luring.
- **Narasi:** sistem tetap berguna saat internet padam; Mode Live tidak dipakai.
- **Done:** `quake.detected` ∧ `radio.script_generated` ∧ jam ≥ 21:30. Durasi rencana 28 dtk.
- **Hook:** `[data-testid="qrd-radio-panel"]`. Angka poster: `quakeMagnitude`, `qrdQuakeElapsedMs`, `radioChannel`.

## 3. Layar Penutup (di Luar 20 Bab)

### Ringkasan · 22.00 — "Hari ini di MDMC DIY"
- **Link:** `/tur/ringkasan` · modul seluruh 14 menyala.
- **Auto:** enam angka hitung-naik dari `getTourSummary` ≙ selector `facts.ts`, konstelasi 14 modul menyala, sidik jejak dunia.
- **Visitor:** **Bawa pulang ringkasan** (PDF dua halaman tema terang, watermark `DRAF · SIMULASI`), **Coba sendiri** (tautan tiap modul dengan keadaan hari tur), **Ulangi tur**, tautan **Kesiapan Pilot** (`/kesiapan-pilot`). Tanpa nomor telepon atau WhatsApp nyata.
- **Done:** jam dunia 22:00 ∧ `chaptersCompleted === 20`.
- **Hook:** `tour-summary-panel`, `summary-fingerprint`, `summary-chapters-completed`, `summary-pdf-download-btn`.

## 4. Peta Modul ke Bab (Dikunci oleh Tes)

| Modul | Bab |
|---|---|
| peta | 1, 14 |
| siaga | 2 |
| aturan | 3 |
| jalur | 3, 4, 5, 15 |
| field | 6 |
| asesmen | 7 |
| dampak | 8, 14 |
| kebutuhan | 9 |
| kelas | 10, 15 |
| qrd | 11, 20 |
| posko | 10, 13, 15, 16 |
| lazismu | 17 |
| meal | 12, 18 |
| sitrep | 19 |
