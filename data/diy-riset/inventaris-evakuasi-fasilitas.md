# Inventaris Titik Kumpul, Jalur Evakuasi, Barak, dan Fasilitas Kritis DIY (modul W4)

- Tanggal akses semua sumber: **2026-12-14**.
- Cara kerja: penelusuran web; pembacaan PDF peraturan resmi (teks diekstrak sendiri); kueri langsung ke layanan ArcGIS REST publik (Geoportal DIY dan Geoportal BNPB) lewat peramban. Tidak ada login/CAPTCHA/paywall yang dilewati; halaman 403/404/DNS ditandai.
- Status: `DITEMUKAN`, `TURUNAN`, `TIDAK_DITEMUKAN`, `TIDAK_DAPAT_DIAKSES`. Keyakinan A/B/C sesuai prompt.
- Berkas turunan: `fasilitas-diy.csv` (201 baris: 80 rumah sakit + 121 puskesmas). Barak/TES/TEA **tidak** dimasukkan ke CSV karena sumber resminya tidak memuat koordinat (syarat prompt) dan tabelnya ambigu (lihat 2.2).

## 1. Ringkasan cakupan

| Objek | Ada data terbuka resmi? | Koordinat tertulis? | Kapasitas tertulis? | Masuk CSV? |
|---|---|---|---|---|
| Rumah sakit (80, tahun 2025) | Ya, Geoportal DIY (Dinkes DIY + Dispertaru DIY) | Ya, tetapi kolom `latitude`/`longitude` **tertukar di seluruh 80 baris** dan 3 baris bertentangan dengan geometri | Tidak (hanya kolom tipe `tiprst`) | Ya (76 berkoordinat, 4 kosong; lihat 2.1) |
| Puskesmas (121, tahun 2023) | Ya, Geoportal DIY (Dinkes DIY, Balitbang DIY, Dispertaru DIY) | Ya, konsisten dengan geometri (121/121) | Tidak | Ya |
| Barak pengungsian Merapi (Sleman) | Sebagian: tabel dalam Pergub DIY 62/2020 | **Tidak** | Ya, "Daya Tampung (orang)" per lokasi/kelompok lokasi | Tidak |
| TES/TEA tsunami, jalur evakuasi tsunami | **Tidak ditemukan** | - | - | Tidak |
| Jalur evakuasi Merapi | Hanya disebut dalam dokumen (peta KRB dan jalur evakuasi sebagai bahan Pusdalops); tidak ada dataset spasial yang saya temukan | - | - | Tidak |
| Titik kumpul | **Tidak ditemukan** | - | - | Tidak |
| Posko tetap BPBD | Titik kantor BPBD ada di layanan BNPB (10 titik beririsan DIY); atribut berisi kontak (tidak saya baca/salin) | Ya (geometri) | - | Tidak |
| Puskesmas pembantu (pustu) | Hanya di layanan BNPB (396 titik fasilitas "Puskesmas" di DIY, termasuk pustu, nama generik) | Ya (geometri) | - | Tidak (mutu rendah, lihat 2.3) |

## 2. Rincian

### 2.1 Fasilitas kesehatan di Geoportal DIY (dasar `fasilitas-diy.csv`)

**Rumah sakit**
- Dataset: `DIY_34_DINKES_RUMAHSAKIT_2025_PT` ("Peta Lokasi Fasilitas Kesehatan Rumah Sakit skala 1:250000 wilayah Daerah Istimewa Yogyakarta tahun 2025, pengolahan data tabular berkoordinat geografis"). Pelaksana tertulis: Dinas Kesehatan DIY dan Dinas Pertanahan dan Tata Ruang DIY. Item dibuat 2025-06-30.
- URL: https://geoportal.jogjaprov.go.id/server/rest/services/DISKES/DIY_34_DINKES_RUMAHSAKIT_2025_PT/FeatureServer
- Format: ArcGIS REST FeatureServer, titik, kapabilitas Query; kolom: `namobj`, `jplyrs`, `rsalamat`, `tiprst`, `kab_kota`, `longitude`, `latitude`. Lisensi: tidak tertulis.
- Jumlah: 80 (Bantul 16, Gunungkidul 9, Kulon Progo 9, Sleman 28, Kota Yogyakarta 18).
- **Cacat data 1 (terbukti):** pada seluruh 80 baris, kolom bernama `latitude` berisi nilai bujur (sekitar 110) dan kolom `longitude` berisi nilai lintang (sekitar -7,8). Di CSV saya menukar kembali (TURUNAN: `latitude := nilai kolom 'longitude'`, `longitude := nilai kolom 'latitude'`). 76 dari 80 baris cocok dengan geometri titik layanan (toleransi 0,001 derajat).
- **Cacat data 2 (konflik antarnilai):** empat rumah sakit memiliki koordinat atribut yang berbeda dari geometri titik. Sesuai aturan "laporkan kedua nilai", sel koordinat di CSV **dikosongkan**, keyakinan `C`:

| Nama (persis di sumber) | Atribut (lintang, bujur setelah ditukar) | Geometri titik (lintang, bujur) | Selisih |
|---|---|---|---|
| RS Umum Rizki Amalia | -7.88348541, 110.0853383 | -7.88759537, 110.08490587 | 0,46 km |
| RS Umum Rizki Amalia Medika | -7.89899386, 110.2023386 | -7.92959374, 110.20227939 | 3,4 km |
| RSU Santo Yusup Boro | -7.56673076, 110.2232143 | -7.69579592, 110.22326037 | 14,3 km |
| RS Siloam Yogyakarta | -7.78163768, 110.391058 | -7.78346274, 110.39062522 | 0,21 km |

- Kapasitas: tidak ada kolom tempat tidur; kolom `tiprst` (angka tipe) tidak saya tafsirkan. `kapasitas` di CSV dikosongkan.
- Keyakinan CSV: `B` (resmi, 2025, tetapi cacat kolom); `C` untuk 4 baris konflik.

**Puskesmas**
- Dataset: `34_DINKES_PUSKESMAS_PT` ("Peta Lokasi Fasilitas Kesehatan Puskesmas skala 1:250000 ... tahun 2023, pengolahan data tabular berkoordinat geografis"). Pelaksana: Dinas Kesehatan DIY; Balai Penelitian, Pengembangan, dan Statistik Daerah DIY; Dinas Pertanahan dan Tata Ruang DIY. Item dibuat 2024-07-04.
- URL: https://geoportal.jogjaprov.go.id/server/rest/services/DISKES/34_DINKES_PUSKESMAS_PT/FeatureServer
- Jumlah 121 (Bantul 27, Gunungkidul 30, Kulon Progo 21, Sleman 25, Kota Yogyakarta 18). Kolom terbaca di antaranya: `namobj`, `nama_fasya`, `pkmkode`, `pkmkat`, `kemampuan` (RAWAT INAP / NON RAWAT INAP), `kab`, `lat`, `long`, `alamat`. Nilai `lat` dan `long` benar (dalam rentang DIY) dan sama dengan geometri pada 121/121 baris. Lisensi: tidak tertulis.
- Kapasitas: tidak ada. Kecamatan/kalurahan: tidak ada kolom terstruktur (hanya teks `alamat`), sehingga di CSV dikosongkan agar tidak ada penafsiran.
- Dengan cara yang sama saya tidak menyalin kolom telepon/e-mail yang ada pada layer.
- Keyakinan: `B` (resmi, tahun 2023).
- Verifikasi: jumlah baris CSV 80+121 sesuai jumlah fitur; jumlah semua nilai lintang dan bujur di CSV sama dengan jumlah pada hasil kueri (-1544.43899 dan 21746.87184).

### 2.2 Barak pengungsian Merapi (Kabupaten Sleman)

- Sumber: **Pergub DIY No. 62 Tahun 2020** (Rencana Kontijensi Tingkat Provinsi untuk Ancaman Erupsi Gunung Merapi), **Tabel 5.6 "Lokasi Pengungsian dan Proyeksi jumlah Pengungsi", halaman cetak 81**. URL (dibuka): https://peraturan.bpk.go.id/Download/148090/Pergub%20DIY%20No.62%20Tahun%202020%20ttg%20Rencana%20Kontijensi%20Tingkat%20Provinsi%20Untuk%20Ancaman%20Erupsi%20Gunung%20Merapi.pdf . Tahun data: 2020. Lisensi: peraturan perundang-undangan. Teks diekstrak sendiri dari PDF.
- Isi tabel (kecamatan, desa, lokasi, daya tampung dalam orang; ejaan persis di dokumen):

| Kecamatan | Desa | Lokasi pengungsian | Daya tampung (orang) |
|---|---|---|---|
| Turi | Girikerto | Barak I di Soprayan | 900 |
| Turi | Girikerto | Barak II di Tanggung ("kondisi butuh perbaikan") | 300 |
| Turi | Girikerto | Barak III Aula Balai Desa Girikerto ("diprioritaskan untuk kelompok rentan") | 261 |
| Turi | Wonokerto | Balai Desa Wonokerto | 2994 |
| Pakem | Purwobinangun | "Barak Pengungsian, Watuadeg, Desa Purwobinangun" | 1889 |
| Pakem | Hargobinangun | Barak Pandanpuro; Balai Desa Hargobinangun; Barak Disaster Oasis; Shelter ACT | 4768 |
| Cangkringan | Umbulharjo | Huntap Plosokerep | 300 |
| Cangkringan | Umbulharjo | Barak Kedung Brayut | 300 |
| Cangkringan | Umbulharjo | Barak Umbulmartani | 300 |
| Cangkringan | Kepuharjo | Barak Kiyaran Wukirsari | 2604 |
| Cangkringan | Glagaharjo | Barak Gayam | 300 |
| Cangkringan | Glagaharjo | Balai Desa Glagaharjo | 600 |
| Cangkringan | Glagaharjo | Barak Gedung Baru | 450 |
| Cangkringan | Glagaharjo | Barak Koripan, Sindumartani | 300 |

- Catatan kualitas (penting):
  1. Penjajaran baris pada PDF tidak terlalu jelas untuk Purwobinangun dan Hargobinangun (satu angka untuk beberapa nama lokasi); angka 1889, 2994, 4768, dan 2604 kemungkinan mewakili satu desa atau satu kelompok lokasi, bukan satu barak. Jangan dipakai sebagai kapasitas per barak. Periksa langsung pada tabel PDF.
  2. Jumlah angka tabel menurut penafsiran saya = **16.266** (TURUNAN: 900+300+261+2994+1889+4768+300+300+300+2604+300+600+450+300). Teks bagian 5.5 (hlm. 80) pada dokumen yang sama menyebut barak mampu melayani **16.462 orang**. Selisih 196 tidak terjelaskan; kedua angka dilaporkan.
  3. Dokumen berstatus Pergub tahun 2020; apakah lokasi-lokasi ini masih berlaku sekarang tidak terverifikasi. Media pada waktu berbeda menyebut jumlah barak berbeda-beda (laporan 2020 dan 2023); saya **tidak** memakai angka media karena tidak membuka artikelnya.
- Koordinat: tidak ada. Maka tidak dibuat baris CSV. Keyakinan: `B`.

### 2.3 Layanan BNPB yang saya periksa

| Layanan (Geoportal BNPB) | Hasil di kotak pembatas DIY | Catatan |
|---|---|---|
| `Basemap/Puskesmas` lapisan 0 | 396 titik berprovinsi "DI YOGYAKARTA" (Bantul 78, Gunungkidul 136, Kulon Progo 75, Sleman 83, Yogyakarta 24); jenis: Puskesmas pembantu, tanpa rawat inap, rawat inap | Nama sering generik (mis. "puskesmas 20003", "Puskesmas Pembantu (20005)"); tahun/penerbit tidak dinyatakan; lisensi kosong. Mutu lebih rendah dari layer Dinkes DIY. Keyakinan C. |
| `Basemap/Rumah_sakit` lapisan 0 | Kueri mengembalikan HTTP 500 | Tidak terbaca |
| `inarisk_darurat/Titik_Pengungsi` | 0 titik di DIY | - |
| `inarisk/Arah_jalur_evakuasi` (8 lapisan pertama saya periksa) | 0 fitur di DIY | - |
| `inarisk/Jalur_evakuasi`, `inarisk/RENEVAK_tsunami` | Kueri kehabisan waktu | Isi tidak terverifikasi; nama lapisan RENEVAK menyebut "ITDC" yang tampak bukan DIY, tidak saya verifikasi |
| `thematic/SIRINE_TSUNAMI` | 0 fitur di DIY | - |
| `ATLAS/Sebaran_BPBD` | 10 titik | Atribut berisi nama BPBD, alamat, dan kolom kontak; saya tidak membaca/menyalin kontak. Bahan untuk modul W5 |
| `thematic/Destana` | Kueri kehabisan waktu | Tidak terbaca |

URL dasar: https://gis.bnpb.go.id/server/rest/services/ (folder `Basemap`, `inarisk`, `inarisk_darurat`, `thematic`, `ATLAS`).

### 2.4 Situs resmi DIY yang saya buka
- BPBD DIY: https://bpbd.jogjaprov.go.id/ terbuka; bagian yang terlihat: Layanan, Berita Terbaru, Multimedia; tidak tampak menu daftar barak/TES/TEA/jalur. Halaman `https://bpbd.jogjaprov.go.id/peta_bencana` (hasil pencarian) mengembalikan **HTTP 404** pada saya; halaman `https://bpbd.jogjaprov.go.id/berita/uji-coba-ews-tsunami` juga 404; dokumen kontinjensi 2019 `https://bpbd.jogjaprov.go.id/assets/uploads/RENCANA_KONTINJENSI_MERAPI_TINGKAT_PROVINSI_BPBD_DIY_2019.pdf` 404.
- Geoportal DIY (https://geoportal.jogjaprov.go.id/portal/home/): kelompok data termasuk BPBD, Dinas Kesehatan, DPMKKPS; pencarian katalog untuk tsunami, evakuasi, titik kumpul, barak, shelter, posko hanya menghasilkan layer posko/rest area Dishub (bukan kebencanaan). Layer lain yang relevan: `34_BPBD_SPAB_PT` (Satuan Pendidikan Aman Bencana, 2023, titik), `34_BPBD_KALTANA_AR`.
- Satu Data DIY (`satudata.jogjaprov.go.id`) dan Open Data DIY (`opendata.jogjaprov.go.id`): nama host tidak ditemukan dari alat saya. TIDAK_DAPAT_DIAKSES.
- Data statistik Sleman (CKAN): https://data.slemankab.go.id/ckan/dataset/652d661f-9269-4908-a2a3-f43a8369a474/resource/df61341d-55a2-4efc-aba7-6700bbe57869 "Sarana Kesehatan Kabupaten Sleman Tahun 2019-2023", CSV 2,5 KiB, dibuat dan diubah 2 Juli 2024, "No License Provided"; hanya angka agregat tahunan, tanpa koordinat dan tanpa nama fasilitas. Tidak dipakai. Keyakinan B.
- Kemenkes: https://layanandata.kemkes.go.id/ adalah layanan permintaan data berbasis katalog dan formulir; rincian data fasilitas dan lisensinya tidak tertulis di halaman yang terbaca. BIG/Tanah Air `34_dinkes_puskesmas_pt`: HTTP 403 (tidak saya lewati).

## 3. Yang saya yakin
- 80 rumah sakit dan 121 puskesmas berkoordinat tersedia terbuka di Geoportal DIY, dan CSV saya sama dengan sumber (diverifikasi lewat jumlah baris dan jumlah koordinat), kecuali penukaran kolom RS yang saya dokumentasikan.
- Tabel 5.6 Pergub DIY 62/2020 memuat daftar lokasi pengungsian Merapi Sleman dengan daya tampung.
- Tidak ada dataset TES/TEA/jalur evakuasi tsunami/titik kumpul DIY yang terbuka dan terbaca dari penelusuran saya.

## 4. Yang tidak saya yakin
- Bobot kapasitas per lokasi pada Tabel 5.6 (penjajaran PDF) dan selisih 16.266 vs 16.462.
- Apakah daftar barak 2020 masih mutakhir.
- Makna kode `tiprst` pada layer RS.
- Koordinat 4 rumah sakit yang konflik.
- Kelengkapan puskesmas (121) terhadap data Kemenkes; saya tidak membandingkan.

## 5. Yang tidak ditemukan
- Dataset TES/TEA, jalur evakuasi, dan titik kumpul (tsunami dan Merapi) berformat spasial/tabel terbuka.
- Daftar resmi barak Merapi terbaru dengan koordinat; daftar posko tetap BPBD dengan koordinat yang dapat dipakai.
- Kapasitas tempat tidur RS dan kapasitas puskesmas.

## 6. Langkah selanjutnya untuk Anda (pemilik)
1. Minta ke BPBD DIY dan BPBD Sleman/Bantul/Kulon Progo/Gunungkidul: daftar TES/TEA/barak dengan koordinat dan kapasitas, jalur evakuasi (Merapi dan tsunami), titik kumpul, posko tetap (gunakan templat modul W9-surat).
2. Minta ke Dinas Kesehatan DIY: versi RS 2025 dengan kolom lintang/bujur diperbaiki, kapasitas tempat tidur, dan daftar pustu.
3. Pasang `fasilitas-diy.csv` apa adanya hanya sebagai bahan arsip (belum ada kebutuhan kapasitas). Perhatikan: kolom `kecamatan`, `kalurahan`, `kapasitas` kosong secara sengaja.
4. Bila ingin kecamatan/kalurahan untuk titik fasilitas, lakukan titik-di-poligon terhadap batas kalurahan (hasil TURUNAN, beri label).

## 7. Cara verifikasi
- Hitungan dan nilai diambil dari kueri REST langsung pada 2026-12-14; tidak ada angka dari ingatan.
- CSV dicek: 202 baris termasuk judul; 11 kolom pada tiap baris; jumlah nilai lintang/bujur sama dengan sumber.
- Pergub dibuka dari peraturan.bpk.go.id dan teks diekstrak lokal; hanya nama/angka tabel yang dicatat, tanpa kutipan panjang.
