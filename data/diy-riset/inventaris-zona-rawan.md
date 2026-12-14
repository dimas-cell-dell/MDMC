# Inventaris Zona Rawan Bencana DIY (modul W3)

- Tanggal akses semua sumber: **2026-12-14**.
- Cara kerja: penelusuran web; pembacaan dokumen peraturan (PDF resmi di peraturan.bpk.go.id, teks saya ekstrak sendiri dari PDF); pembacaan langsung layanan ArcGIS REST publik Geoportal DIY dan Geoportal BNPB lewat peramban. Tidak ada geometri yang diunduh; semua nilai adalah atribut/hitungan kueri.
- Status isian: `DITEMUKAN`, `TURUNAN`, `TIDAK_DITEMUKAN`, `TIDAK_DAPAT_DIAKSES`. Keyakinan A/B/C sesuai prompt.
- **Pemisahan wajib:** bagian 2 memuat fakta resmi/terbaca dari sumber; bagian 5 memuat interpretasi saya. Tidak ada zona yang saya simpulkan dari pengetahuan umum.

## 1. Ringkasan

| Bahaya | Ada data zonasi resmi terbuka? | Tingkat rinci terbaik yang saya temukan | Daftar kalurahan tertinggi dari dokumen resmi? |
|---|---|---|---|
| Erupsi Merapi (KRB I/II/III) | Ya (peraturan + layer) | Dusun dan desa untuk Sleman (Pergub DIY 62/2020 hlm. 33-34); kapanewon (layer RTRW 2023); poligon nasional (BNPB) | **Ya**, untuk Sleman, dari Pergub DIY 62/2020 (bagian 2.1) |
| Lahar dingin/banjir lahar | Hanya sebagai KRB I (aliran sungai) di Pergub | Nama sungai | Tidak |
| Banjir sungai/perkotaan | Hanya peta **kejadian** (bukan zonasi) di DIY; raster bahaya banjir di BNPB | Kejadian 2023-2024 | Tidak |
| Banjir bandang | Ya (layer RTRW 2023) | Kapanewon | Tidak (tingkat kapanewon) |
| Longsor/gerakan tanah | Ya (layer RTRW 2023); peta ZKGT PVMBG ada di direktori BNPB tetapi tidak berhasil saya baca | Kapanewon | Tidak |
| Gempa bumi | Ya (layer RTRW 2023); patahan aktif di direktori BNPB | Kapanewon | Tidak |
| Likuefaksi | Ya (layer RTRW 2023) | Kapanewon | Tidak |
| Tsunami | **Tidak ditemukan** layer zonasi/evakuasi tsunami DIY di Geoportal DIY; hanya raster nasional di BNPB | - | Tidak |
| Gelombang tinggi/abrasi | Ya (layer RTRW 2023) | Kapanewon (16 poligon) | Tidak |
| Kekeringan | Ya (layer RTRW 2023) tetapi atribut tidak memuat nama wilayah | Poligon kelas tanpa nama kapanewon | Tidak |
| Angin kencang, cuaca ekstrem, karhutla | Hanya peta **kejadian** 2023-2024 (BPBD DIY) | Kejadian | Tidak |

## 2. Fakta resmi/terbaca dari sumber

### 2.1 Erupsi Merapi: KRB I, II, III

**(a) Pergub DIY No. 62 Tahun 2020 tentang Rencana Kontijensi Tingkat Provinsi untuk Ancaman Erupsi Gunung Merapi**
- Penerbit: Gubernur DIY. Status: salinan peraturan; berlaku/dicabut **tidak saya verifikasi**.
- URL (dibuka; teks saya ekstrak sendiri dari PDF): https://peraturan.bpk.go.id/Download/148090/Pergub%20DIY%20No.62%20Tahun%202020%20ttg%20Rencana%20Kontijensi%20Tingkat%20Provinsi%20Untuk%20Ancaman%20Erupsi%20Gunung%20Merapi.pdf
- Lokasi di dokumen: Bab gambaran wilayah, butir "2.4 Kebijakan Tata Ruang Kawasan Merapi", sub-butir D.1-D.4, **halaman cetak 33-34** (nomor halaman di kaki halaman dokumen).
- Tahun data: 2020 (dokumen); dokumen merujuk peta Badan Geologi 31 Mei 2011 dan Peraturan Bupati Sleman nomor 20/Kep.KDH/2011 tahun 2011 tentang Kawasan Rawan Bencana Merapi.
- Lisensi: peraturan perundang-undangan (bukan objek hak cipta).
- Keyakinan: **B** (resmi, tetapi data zonasi dirujuk dari penetapan 2011; ekstraksi teks dari PDF oleh saya).

Isi yang tertulis (disalin sebagai daftar nama, bukan kutipan panjang). Penulisan nama persis seperti di dokumen, termasuk ejaan:
- **Area Terdampak Langsung (9 dusun, tidak untuk hunian):** Pelemsari, Pangukrejo (Umbulharjo, Cangkringan); Kaliadem, Jambu, Petung, Kopeng (Kepuharjo, Cangkringan); Kalitengah Lor, Kalitengah Kidul, Srunen (Glagaharjo, Cangkringan).
- **KRB III** (kecamatan: Cangkringan, Pakem, Ngemplak, Turi):
  - Cangkringan: Desa Glagaharjo (dusun Singlar, Gading, Ngancar, Besalen, Glagahmalang, Jetis sumur); Desa Kepuharjo (Batur, Kepuh, Manggong); Desa Umbulharjo (Gondang); Desa Argomulyo (Dusun Gadingan).
  - Pakem: Desa Purwobinangun (Turgo, Ngepring, Kemiri); Desa Hargobinangun (Kaliurang Barat, Kaliurang Timur, Boyong, Ngipiksari).
  - Turi: Desa Girikerto (Tritis/Ngandong); Desa Wonokerto (Tunggularum).
  - Ngemplak: Desa Sindumartani (Jlapan, Kalimanggis).
- **KRB II** (dokumen menyebut "7 wilayah desa di 4 kecamatan"; daftar yang tertulis memuat lebih dari 7 desa, jadi ada ketidakkonsistenan internal dokumen; saya tidak memilih salah satu):
  - Cangkringan: Glagaharjo (Banjarsari); Kepuharjo (Pagerjurang); Umbulharjo (Gambretan, Balong, Plosorejo, Karanggeneng, Plosokerep, Pentingsari); Argomulyo (Banaran, Jiwan, Suruh, Jetis, Karanglo, Jaranan, Bakalan, Brongkol, Kauman, Mudal, Gayam); Wukirsari (Ngepringan, Gungan, Gondang, Cakran, Surodadi, Cancangan, Duwet).
  - Pakem: Hargobinangun (Kaliurang Barat dan Timur, Ngipiksari, Boyong); Purwobinangun (Ngepring, Kemiri, Ngelosari, Tawangrejo, Jamblangan, Glondong).
  - Turi: Girikerto (Nganggring, Keloposawit, Kemirikebo, Sokorejo); Wonokerto (Gondoarum, Sempu, Ledoklempong, Manggungsari).
  - Ngemplak: Sindumartani (Pencar, Ketingan, Tambakan, Kejambon Lor).
- **KRB I:** "sepanjang aliran Sungai Gendol dan Opak, Sungai Boyong, Sungai Krasak dan Sungai Kuning" (tidak ada daftar kalurahan).
- Dokumen yang sama (hlm. 81, Tabel 5.6) menyebut tujuh desa yang diskenariokan terdampak langsung: Girikerto, Wonokerto, Purwobinangun, Hargobinangun, Umbulharjo, Kepuharjo, Glagaharjo.
- Cakupan: **hanya Kabupaten Sleman**; dokumen ini tidak memuat kalurahan Merapi di kabupaten/provinsi lain.

**(b) Layer "Kawasan Rawan Bencana Merapi RTRW 2023" (Geoportal DIY)**
- Item dibuat 2024-01-27, diubah 2024-05-03; layanan `Hosted/_34_250K_AR_KRB_MERAPI_RTRW_2023` (skala 1:250.000 menurut nama); atribut `sumber` pada tiap baris: "IRBI DIY Tahun 2021, BPBD DIY".
- URL: https://geoportal.jogjaprov.go.id/server/rest/services/Hosted/_34_250K_AR_KRB_MERAPI_RTRW_2023/FeatureServer
- Format/akses: ArcGIS REST, poligon, kapabilitas Query, tanpa login. Lisensi tidak tertulis.
- Isi: 21 baris (kapanewon x kelas), atribut `kabupaten`, `kecamatan`, `krb`, `l_krb_ha`. Hasil kueri atribut:
  - KRB III: Cangkringan (2125.69 ha), Pakem (2081.11 ha), Turi (568.06 ha), Ngemplak (81.31 ha).
  - KRB II: Cangkringan (1411.77), Turi (893.15), Pakem (789.34), Ngemplak (156.39), Tempel (29.30).
  - KRB I: Ngemplak, Pakem, Cangkringan, Ngaglik, Kalasan, Tempel, Berbah, Prambanan, Depok, Mlati (semua Sleman), serta Tegalrejo (Kota Yogyakarta; 0.01 ha) dan Piyungan (Bantul; 0.45 ha).
- Catatan: hanya tingkat kapanewon, bukan kalurahan. Konsisten dengan Pergub di atas: keempat kapanewon KRB III sama.
- Keyakinan: **B**.

**(c) Poligon KRB gunung api nasional (Geoportal BNPB)**
- Layanan `thematic/KRB_Gunungapi` lapisan 1 "Peta_Kawasan_Rawan_Bencana_Gunung" (586 poligon nasional; 4 poligon `NAMOBJ`=MERAPI dengan `LCODE` 0701/0702/0703/0602) dan `thematic/KRB_Gunungapi_new` lapisan 0 (2011 poligon nasional; atribut `KRB` bernilai "KRB I/II/III" dan teks `remark` per kelas untuk `namobj`=MERAPI).
- URL: https://gis.bnpb.go.id/server/rest/services/thematic/KRB_Gunungapi/MapServer ; https://gis.bnpb.go.id/server/rest/services/thematic/KRB_Gunungapi_new/MapServer
- Lisensi/hak cipta: kosong. Tahun dan penerbit asal poligon: **tidak dinyatakan** (kolom `METADATA` hanya berisi nama berkas "KawasanRawanBencanaGunungApi.xls"). Merapi mencakup DIY dan Jawa Tengah.
- Keyakinan: **C** (tanpa provenans; saya tidak memotong menurut kalurahan).

**(d) Sumber resmi pusat yang belum berhasil saya baca**
- PVMBG/Badan Geologi (MAGMA Indonesia): https://magma.esdm.go.id/ terbuka tetapi dirender dinamis, hanya judul yang terbaca. TIDAK_DAPAT_DIAKSES isinya.
- BPPTKG: https://bpptkg.esdm.go.id/ gagal (nama host tidak ditemukan dari alat saya); sebuah halaman situs BPBD DIY (`https://bpbd.jogjaprov.go.id/berita/kawasan-rawan-bencana-gunung-api`) mengembalikan HTTP 404 saat saya buka.
- Media melaporkan perluasan KRB Merapi 2016 dan peta kolaboratif KRB Sleman 2017; **tidak saya buka** dan tidak saya catat sebagai fakta.

### 2.2 Lahar dingin/banjir lahar
- Satu-satunya pernyataan zonasi tertulis yang saya baca: KRB I Merapi mencakup aliran Sungai Gendol, Opak, Boyong, Krasak, dan Kuning (Pergub DIY 62/2020 hlm. 34, butir D.4). Tidak ada dataset khusus zona lahar yang saya temukan di DIY.
- Pergub yang sama (tabel berakhir di hlm. 32) memuat tabel kejadian banjir lahar dingin di Sleman 2010-2011 (bahan untuk modul W7, tidak diolah di sini).

### 2.3 Banjir, banjir bandang
- Banjir: layer BPBD DIY `34_BPBD_BANJIR_AR` adalah **peta kejadian** banjir 2023 dan 2024, skala 1:50.000 (bukan zonasi). URL: https://geoportal.jogjaprov.go.id/server/rest/services/BPBD/34_BPBD_BANJIR_AR/FeatureServer. Penerbit: BPBD DIY bersama Dispertaru DIY. Keyakinan B.
- Banjir bandang: layer RTRW 2023 `Hosted/_34_250K_AR_RAWANBENCANA_BANJIRBANDANG_RTRW_2023`, 135 baris (kelas Tinggi 19, Sedang 18, Rendah 16; 82 baris bernilai kosong/spasi), sumber atribut "IRBI DIY Tahun 2021, BPBD DIY", item dibuat 2024-01-27. URL: https://geoportal.jogjaprov.go.id/server/rest/services/Hosted/_34_250K_AR_RAWANBENCANA_BANJIRBANDANG_RTRW_2023/FeatureServer. Kapanewon yang memiliki minimal satu poligon kelas "Tinggi" (hasil kueri):
  - Kulon Progo: Kokap, Nanggulan, Pengasih, Temon.
  - Bantul: Banguntapan, Imogiri, Kretek, Piyungan, Sanden, Pundong, Dlingo, Jetis, Pleret.
  - Gunungkidul: Nglipar, Panggang, Playen, Gedangsari, Girisubo, Patuk.
  - Keyakinan B. Perhatian: ini daftar kapanewon yang **memuat** poligon kelas Tinggi, bukan berarti seluruh kapanewon berkelas Tinggi.
- Raster nasional bahaya banjir dan banjir bandang: layanan `inarisk/layer_bahaya_banjir` dan `layer_bahaya_banjir_bandang` (ImageServer) terdaftar pada berkas konfigurasi InaRISK `https://inarisk.bnpb.go.id/v4/config/arcgis-layers.json` (bertanggal 2026-05-03). Format raster; tidak saya unduh; lisensi tidak tertulis. Keyakinan B.

### 2.4 Longsor/gerakan tanah
- Layer RTRW 2023 `Hosted/_34_250K_AR_RAWANBENCANA_TANAHLONGSOR_RTRW_2023`: 96 baris (Tinggi 34, Sedang 37, Rendah 25), sumber "IRBI DIY Tahun 2021, BPBD DIY". URL: https://geoportal.jogjaprov.go.id/server/rest/services/Hosted/_34_250K_AR_RAWANBENCANA_TANAHLONGSOR_RTRW_2023/FeatureServer. Kapanewon dengan minimal satu poligon "Tinggi" (32):
  - Sleman: Cangkringan, Minggir, Pakem, Turi, Prambanan.
  - Kulon Progo: Girimulyo, Kokap, Kalibawang, Pengasih, Samigaluh, Temon.
  - Bantul: Imogiri, Kretek, Piyungan, Pundong, Pleret, Dlingo.
  - Gunungkidul: Nglipar, Panggang, Wonosari, Playen, Purwosari, Ponjong, Tanjungsari, Semin, Tepus, Gedangsari, Karangmojo, Saptosari, Ngawen, Paliyan, Patuk.
  - Keyakinan B.
- Peta Zona Kerentanan Gerakan Tanah (PVMBG): layanan `thematic/Peta_ZKGT_ESDM` dan `thematic/ZKGT_50K` ada di direktori BNPB (https://gis.bnpb.go.id/server/rest/services/thematic/Peta_ZKGT_ESDM/MapServer), tetapi kueri jumlah fitur untuk DIY **kehabisan waktu**; isi tidak terverifikasi. Hasil penelusuran menyebut peta ZKGT PVMBG per kabupaten (mis. Bantul 2009) hanya dari skripsi (sekunder, tidak dibuka); tidak saya catat sebagai fakta.
- Peta kejadian longsor BPBD DIY 2023-2024: `34_BPBD_TANAHLONGSOR_AR` (kejadian, bukan zonasi).

### 2.5 Gempa bumi, sesar, likuefaksi
- Layer RTRW 2023 gempa bumi `Hosted/_34_250K_AR_RAWANBENCANA_GEMPABUMI_RTRW_2023`: 214 baris (Tinggi 49, Sedang 77, Rendah 57, 31 baris kosong); sumber "IRBI DIY TAHUN 2021, BPBD DIY". Kelas Tinggi muncul di kapanewon/kemantren pada kelima kab/kota. URL: https://geoportal.jogjaprov.go.id/server/rest/services/Hosted/_34_250K_AR_RAWANBENCANA_GEMPABUMI_RTRW_2023/FeatureServer. Daftar lengkap diperoleh dengan kueri atribut `kls_gempa='Tinggi'` (field `kabupaten`, `kecamatan`). Keyakinan B.
- Likuefaksi `Hosted/_34_250K_AR_RAWANBENCANA_LIKUFAKSI_RTRW_2023`: 64 baris (Tinggi 10, Sedang 54). Kapanewon dengan poligon "Tinggi": Bantul: Bambanglipuro, Imogiri, Kretek, Pundong, Sanden, Srandakan; Kulon Progo: Galur, Panjatan, Temon, Wates. URL: https://geoportal.jogjaprov.go.id/server/rest/services/Hosted/_34_250K_AR_RAWANBENCANA_LIKUFAKSI_RTRW_2023/FeatureServer. Keyakinan B.
- Patahan aktif: layanan BNPB `inarisk/Faults_new` lapisan `patahan_aktif_skalabesar_pvmbg` (11 fitur beririsan dengan kotak pembatas DIY) dan `Pusgen_2024_Shallow_Crustal_v6` (4 fitur). Nama patahan **tidak saya baca**, jadi saya tidak menyebut "sesar Opak" sebagai temuan. URL: https://gis.bnpb.go.id/server/rest/services/inarisk/Faults_new/MapServer. Keyakinan C.
- Peta kejadian gempa 2024: `34_BPBD_GEMPABUMI_AR` (kejadian, bukan zonasi).

### 2.6 Tsunami dan gelombang tinggi/abrasi
- Tsunami: **TIDAK_DITEMUKAN** layer zonasi atau jalur/lokasi evakuasi tsunami DIY pada Geoportal DIY (pencarian kata kunci tsunami, evakuasi, titik kumpul, barak, shelter tidak menghasilkan layer data). Di Geoportal BNPB terdapat raster nasional bahaya tsunami (`inarisk/layer_bahaya_tsunami`, ImageServer, terdaftar pada konfigurasi InaRISK bertanggal 2026-05-03); tidak saya unduh. Layanan sirene tsunami BNPB `thematic/SIRINE_TSUNAMI` mengembalikan 0 fitur di kotak pembatas DIY. Halaman BMKG tentang kajian tsunami DIY mengembalikan HTTP 403 (tidak saya lewati).
- Gelombang tinggi dan abrasi `Hosted/_34_250K_AR_RAWANBENCANA_GELOMBANGTINGGIABRASI_RTRW_2023`: 16 baris (Tinggi 3: Galur (Kulon Progo), Sanden dan Srandakan (Bantul); Sedang 13). URL: https://geoportal.jogjaprov.go.id/server/rest/services/Hosted/_34_250K_AR_RAWANBENCANA_GELOMBANGTINGGIABRASI_RTRW_2023/FeatureServer. Keyakinan B. Ini bukan zonasi tsunami.

### 2.7 Kekeringan
- Layer RTRW 2023 `Hosted/_34_250K_AR_RAWANBENCANA_KEKERINGAN_RTRW_2023`: 130 poligon (Tinggi 11, Sedang 77, Rendah 42); atribut hanya `kelas`, `provinsi`, `sumber` ("IRBI DIY Tahun 2021"). **Tidak ada atribut kabupaten/kapanewon**, sehingga saya tidak menyebut wilayah mana yang berkelas Tinggi tanpa operasi spasial. URL: https://geoportal.jogjaprov.go.id/server/rest/services/Hosted/_34_250K_AR_RAWANBENCANA_KEKERINGAN_RTRW_2023/FeatureServer. Keyakinan B.

### 2.8 Angin kencang, cuaca ekstrem, karhutla
- Hanya **peta kejadian** BPBD DIY (bukan zonasi): `34_BPBD_ANGINKENCANG_2023_AR` (2023), `34_BPBD_CUACAEKSTREM_AR` (8-18 Nov 2024), `34_BPBD_KEBAKARANHUTLA_AR` (2023-2024), `34_BPBD_KEBAKARANHUTLA_2023_AR`. Semuanya di https://geoportal.jogjaprov.go.id/server/rest/services/BPBD/ (nama layanan sama dengan nama layer, akhiran `/FeatureServer`); atribusi "Badan Penanggulangan Bencana Daerah DIY, Dinas Pertanahan dan Tata Ruang DIY"; lisensi tidak tertulis. Keyakinan B.
- Raster nasional InaRISK untuk cuaca ekstrem, karhutla, dan kekeringan juga terdaftar pada konfigurasi InaRISK (tidak dibuka datanya).

### 2.9 Peringatan penggunaan: "Risiko Kelurahan" bukan risiko multi-bahaya
- Layer `Risiko_Kelurahan_DIY_2023` dan `34_BPBD_RISIKOKELURAHAN_AR_25K` / `34_BPBD_RISIKO_KEBAKARAN_KAL_AR` memuat **438 kalurahan** dengan kolom `kategori`, `total_nila`, `potensi_ba`, `kerentanan`, `proteksi_k`. Pada layanan `34_BPBD_RISIKO_KEBAKARAN_KAL_AR`, alias kolom `proteksi_k` adalah "Proteksi Kebakaran", dan nilai untuk Tirtohargo dan Parangtritis identik dengan layer "Risiko_Kelurahan". Jadi layer ini kemungkinan besar **risiko kebakaran permukiman**, bukan risiko multi-bahaya. Sebaran kategori: SANGAT BERAT 14, BERAT 15, SEDANG 120, RINGAN 255, SANGAT RINGAN 34. Saya **tidak** memakainya sebagai daftar kalurahan zona tertinggi bencana alam.
- URL: https://geoportal.jogjaprov.go.id/server/rest/services/BPBD/34_BPBD_RISIKO_KEBAKARAN_KAL_AR/FeatureServer. Keyakinan C untuk makna (jenis bahayanya tidak dinyatakan eksplisit di deskripsi).

### 2.10 Katalog tambahan yang relevan
- InaRISK (BNPB), halaman peta: https://inarisk.bnpb.go.id/ , dibuka dan terbaca. Menyediakan kajian Risiko/Bahaya/Kerentanan/Kapasitas untuk 12 jenis bencana (termasuk letusan gunung api, tanah longsor, banjir, gempa bumi, tsunami, kekeringan, cuaca ekstrem, likuefaksi, dan COVID 19) ditambah "Multi Bahaya". Layanan datanya ada di `https://gis.bnpb.go.id/server/rest/services/inarisk/` (ImageServer/MapServer). Lisensi tidak tertulis; sebuah panggilan `apiv4/cms/auth/session` pada halaman itu menghasilkan 401 (fitur akun), sedangkan peta dan konfigurasi terbuka. Keyakinan B.
- "Kaltana" (Kalurahan Tangguh Bencana) 2024: layer `34_BPBD_KALTANA_AR`, 438 poligon dengan kode `kode_wil`; tidak terlihat kolom status tangguh/tidak, sehingga tidak bisa dipakai sebagai daftar kalurahan tangguh tanpa data tabular BPBD. URL: https://geoportal.jogjaprov.go.id/server/rest/services/BPBD/34_BPBD_KALTANA_AR/FeatureServer. Keyakinan C.

## 3. Catatan kualitas dan peringatan
- Seluruh layer "RTRW 2023" bersumber atribut "IRBI DIY Tahun 2021" (tahun data 2021) dan berskala 1:250.000: kasar, dan **berpolygon per kapanewon x kelas**, bukan per kalurahan.
- Tiga layanan Geoportal DIY yang saya sentuh mencantumkan kapabilitas Editing pada layanan publik (`DIY_34_PPIDS_ADMINISTRASIDESA_AR`, `DIY_34_ADMINISTRASIKEC_AR`, `34_BPBD_RISIKOKELURAHAN_AR_25K`); saya tidak menguji. Ambil snapshot dan hash.
- Pergub DIY 62/2020 menyebut "7 wilayah desa" untuk KRB II tetapi memuat daftar lebih panjang; Tabel 5.6 menyebut total 16.462 pengungsi tetapi jumlah daya tampung baris-per-barisnya (lihat `inventaris-evakuasi-fasilitas.md`) bila dijumlahkan menurut penafsiran saya = 16.266.
- Layanan BNPB sebagian lambat/timeout (ZKGT, banyak layer bahaya), sehingga hitungan di sana tidak lengkap.

## 4. Yang saya yakin
- Daftar desa/dusun KRB III/II/I Sleman dan 9 dusun Area Terdampak Langsung seperti tertulis di Pergub DIY 62/2020 hlm. 33-34 (teks diekstrak langsung dari PDF resmi).
- Empat kapanewon KRB III (Cangkringan, Pakem, Turi, Ngemplak) pada layer RTRW 2023 dan pada Pergub sama.
- Layer-layer RTRW 2023 per bahaya ada, terbuka, dan jumlah barisnya seperti tertulis.
- Layer "kejadian" BPBD DIY bukanlah layer zonasi.

## 5. Interpretasi saya (bukan fakta resmi)
1. Untuk Merapi, kombinasi Pergub 2020 (kalurahan/dusun) dan layer RTRW 2023 (kapanewon) cukup untuk membuat tabel "kalurahan di KRB III/II" untuk Sleman. Pergub bertahun 2020 dan merujuk penetapan 2011; pemutakhiran KRB oleh PVMBG setelah 2011 tidak terverifikasi oleh saya.
2. Kalurahan di sisi selatan/timur (mis. Argomulyo, Wukirsari) muncul di KRB III/II karena dokumen menyebutnya, bukan karena saya menghitung jarak.
3. Untuk bahaya selain Merapi, informasi tingkat kapanewon dapat dipakai sebagai penanda kasar; jangan menurunkannya ke kalurahan tanpa operasi spasial terhadap batas kalurahan (langkah yang dapat dilakukan proyek, hasilnya adalah TURUNAN dan harus berlabel).
4. Karena zonasi tsunami DIY tidak ditemukan terbuka, perhitungan tsunami sistem sebaiknya tetap berlabel SIMULASI sampai data BPBD/BMKG diperoleh.

## 6. Yang tidak saya yakin
- Keberlakuan terkini Pergub 62/2020 dan relevansi peta KRB 2011 terhadap kondisi saat ini.
- Makna "IRBI" dan metodologi kelas di layer RTRW (tidak dijelaskan di metadata).
- Apakah poligon KRB di BNPB sama dengan peta resmi PVMBG terbaru.
- Jenis bahaya layer "Risiko Kelurahan" (diduga kebakaran).

## 7. Yang tidak ditemukan
- Zonasi tsunami DIY (peta/dataset) dan daftar TES/TEA/jalur evakuasi tsunami (lihat `inventaris-evakuasi-fasilitas.md`).
- Daftar kalurahan zona tertinggi untuk bahaya selain Merapi dari dokumen resmi.
- Peta resmi KRB Merapi dari PVMBG/BPPTKG (tidak terbaca) dan peta ZKGT PVMBG (timeout).
- Lisensi eksplisit pada semua layanan.

## 8. Langkah selanjutnya untuk Anda (pemilik)
1. Minta ke BPBD DIY: (a) dokumen Kajian Risiko Bencana DIY dan peta risiko (disebut dalam penelusuran, tautan unduhan tidak saya temukan); (b) peta/daftar kawasan rawan tsunami dan lokasi evakuasi; (c) daftar KRB Merapi terbaru per kalurahan.
2. Minta ke Badan Geologi/PVMBG: peta KRB Merapi resmi terbaru dan ZKGT DIY (format spasial).
3. Minta klarifikasi lisensi layanan `Hosted/*_RTRW_2023` kepada Dispertaru DIY.
4. Bila ingin tabel kalurahan-per-zona, jalankan irisan spasial layer KRB terhadap batas kalurahan (lihat `inventaris-batas-wilayah.md`) dan beri label TURUNAN.

## 9. Cara verifikasi
- Pergub: PDF dibuka dari peraturan.bpk.go.id, teks diekstrak dengan skrip lokal (dekompresi aliran FlateDecode), lalu halaman dan nama dicocokkan dengan nomor halaman di kaki dokumen.
- Layer Geoportal DIY dan BNPB: kueri langsung ke endpoint REST (jumlah fitur, atribut tanpa geometri, nilai kelas), dilakukan 2026-12-14.
- Tautan yang gagal (403/404/DNS/timeout) ditandai di tempatnya.
