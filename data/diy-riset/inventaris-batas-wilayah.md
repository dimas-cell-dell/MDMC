# Inventaris Sumber Batas Wilayah Administrasi DIY (modul W2)

- Tanggal akses semua sumber di bawah: **2026-12-14**.
- Peneliti: Claude (penelusuran web + pembacaan langsung layanan ArcGIS REST publik lewat peramban). Tidak ada berkas poligon yang diunduh ke chat atau ke disk; semua angka di bawah adalah hasil kueri `returnCountOnly`/atribut tanpa geometri.
- Status isian: `DITEMUKAN` (terbaca langsung dari layanan), `TURUNAN` (saya hitung; rumus ditulis), `TIDAK_DITEMUKAN`, `TIDAK_DAPAT_DIAKSES`.
- Keyakinan: A/B/C sesuai aturan prompt.

## 1. Ringkasan

1. Ada **dua layanan poligon batas kalurahan DIY yang terbuka tanpa login** dan keduanya memuat **438 poligon** dengan himpunan kode yang **identik** (438 kode unik di masing-masing; selisih himpunan 0, diperiksa saya lewat kueri atribut):
   - Geoportal DIY (Pemda DIY): `DIY_34_PPIDS_ADMINISTRASIDESA_AR`.
   - Geoportal BNPB: `Basemap/batas_administrasi` lapisan 4 "Batas Desa".
2. Sebaran per kabupaten/kota di kedua layanan = Kulon Progo 88, Bantul 75, Gunungkidul 144, Sleman 86, Kota Yogyakarta 45 (total 438). Ini cocok dengan perkiraan awal di prompt, dan dengan tabel cakupan DIY di repositori cahyadsn/wilayah_boundaries (46 kelurahan + 392 desa = 438; 78 kecamatan; 5 kab/kota).
3. **Tidak ada satu pun sumber yang menyatakan lisensi terbuka** di metadata yang saya baca. Layanan Geoportal DIY bahkan memuat catatan pada atribut `remark`: "Bukan referensi resmi mengenai garis-garis batas administrasi". Jadi batas ini cocok untuk analisis keterpaparan/peta operasional, **bukan** untuk penetapan batas hukum. Batas hukum kalurahan ditetapkan lewat peraturan (Perbup/Permendagri per wilayah), bukan lewat layanan ini.
4. Catatan integritas: beberapa layanan publik Geoportal DIY mencantumkan kapabilitas `Create, Update, Delete, Editing` pada daftar kapabilitasnya (lihat tabel). Saya **tidak menguji** pengeditan. Konsekuensinya bagi proyek: ambil salinan (snapshot) dan simpan hash + tanggal; jangan mengandalkan layanan langsung sebagai sumber tetap.

## 2. Tabel inventaris

| # | Penyedia | Nama dataset (persis) | Tingkat | Jumlah fitur teramati | Tahun/tanggal (dari metadata) | Format & akses | Lisensi/atribusi | Perlu permohonan resmi? | URL | Status | Keyakinan |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Pemda DIY (Biro Tata Pemerintahan Setda DIY; Dispertaru DIY; Balitbang DIY; Bapperida DIY menurut kolom atribusi) | `DIY_34_PPIDS_ADMINISTRASIDESA_AR` | Kalurahan/kelurahan | 438 (Kulon Progo 88, Bantul 75, Gunungkidul 144, Sleman 86, Kota Yogyakarta 45) | Item dibuat dan diubah 2026-04-08; tahun data batas tidak tertulis | ArcGIS REST FeatureServer, poligon; kueri: JSON, GeoJSON, PBF; CRS layanan WKID 9489 (SRGI2013 UTM 49S); atribut: `namobj`, `wadmkd` (kalurahan), `wadmkc`, `wadmkk`, `kdebps` (format `34.NN.NN.NNNN`) | Tidak tertulis. Atribusi pada layanan: nama keempat instansi di kolom sebelumnya. Atribut `remark`: "Bukan referensi resmi mengenai garis-garis batas administrasi" | Kueri terbuka tanpa login (diamati). Untuk penggunaan produk/penyebaran ulang, saya sarankan konfirmasi tertulis ke Biro Tata Pemerintahan Setda DIY (belum diperlukan secara teknis) | https://geoportal.jogjaprov.go.id/server/rest/services/ADMIN_BATASWILAYAH/DIY_34_PPIDS_ADMINISTRASIDESA_AR/FeatureServer | DITEMUKAN | A untuk keberadaan dan jumlah; B untuk kelayakan batas (catatan `remark`) |
| 2 | Pemda DIY (Biro Tata Pemerintahan DIY) | `DIY_34_BIROTAPEM_BATAS_KALURAHAN_KELURAHAN_AR` | Kalurahan/kelurahan | 174 saja (Kota Yogyakarta 27, Bantul 32, Sleman 61, Gunungkidul 54; Kulon Progo tidak ada) | Item dibuat 2026-07-23; skala tertulis 1:250000 | ArcGIS REST FeatureServer, hanya kapabilitas Query; CRS WKID 9489 | Tidak tertulis; atribusi "Biro Tata Pemerintahan DIY" | Sama seperti #1 | https://geoportal.jogjaprov.go.id/server/rest/services/BIROTAPEM/DIY_34_BIROTAPEM_BATAS_KALURAHAN_KELURAHAN_AR/FeatureServer | DITEMUKAN tetapi **tidak lengkap** | B (resmi tetapi cakupan parsial) |
| 3 | Pemda DIY | `_34_ADMINISTRASIKEC_AR` (dan versi lebih baru `DIY_34_ADMINISTRASIKEC_AR`) | Kapanewon/kemantren | 78 fitur di keduanya (77 nilai `namobj` unik karena nama kembar antar kab/kota, mis. "Jetis") | `_34_...` dibuat 2024-09-10; `DIY_34_...` dibuat 2026-04-08 | FeatureServer. `_34_...`: kapabilitas Query saja. `DIY_34_...`: daftar kapabilitas memuat Editing | Tidak tertulis; atribusi sama dengan #1 | Sama seperti #1 | https://geoportal.jogjaprov.go.id/server/rest/services/ADMIN_BATASWILAYAH/_34_ADMINISTRASIKEC_AR/FeatureServer ; https://geoportal.jogjaprov.go.id/server/rest/services/ADMIN_BATASWILAYAH/DIY_34_ADMINISTRASIKEC_AR/FeatureServer | DITEMUKAN | A (jumlah 78 cocok jangkar) |
| 4 | Pemda DIY | `_34_ADMINISTRASIKABKOT_AR` | Kabupaten/kota | 5 | Dibuat 2024-09-10 | FeatureServer, kapabilitas Query dan Extract (ekspor berkas dari layanan tersedia menurut daftar kapabilitas) | Tidak tertulis | Sama seperti #1 | https://geoportal.jogjaprov.go.id/server/rest/services/ADMIN_BATASWILAYAH/_34_ADMINISTRASIKABKOT_AR/FeatureServer | DITEMUKAN | A |
| 5 | BNPB (Geoportal Data Bencana Indonesia) | `Basemap/batas_administrasi` (lapisan 1 Provinsi, 2 Kabupaten, 3 Kecamatan, 4 Desa) | Provinsi s.d. desa, seluruh Indonesia | DIY: kab/kota 5, kecamatan 79 fitur (78 unik; "Wates" muncul dua kali sebagai multipart), desa 438 | Tidak ada tanggal/atribusi di metadata layanan (copyright kosong) | ArcGIS REST MapServer; kueri JSON/GeoJSON/PBF; `MaxRecordCount` 4000; CRS WKID 3395; atribut desa: `NO_PROP`, `NO_KAB`, `NO_KEC`, `NO_KEL`, `KODE_DESA_` (10 digit tanpa titik), `NAMA_KAB`, `NAMA_KEC`, `NAMA_KEL`. Halaman kueri tidak mendukung paginasi (`resultRecordCount` ditolak) | Tidak tertulis | Terbuka tanpa login (diamati). Sumber asal poligon tidak dinyatakan: perlu klarifikasi ke BNPB sebelum dipakai produk | https://gis.bnpb.go.id/server/rest/services/Basemap/batas_administrasi/MapServer | DITEMUKAN | B (lengkap tetapi tanpa provenans) |
| 6 | cahyadsn (komunitas, GitHub) | repositori `wilayah_boundaries` | Provinsi, kab, kota, kecamatan, kelurahan, desa (sebagian provinsi punya celah) | Tabel README untuk DIY: 4/4 kabupaten, 1/1 kota, 78/78 kecamatan, 46/46 kelurahan, 392/392 desa | Mengikuti Kepmendagri 300.2.2-2430 Tahun 2025 menurut README | Berkas basis data di folder `db` (SQL; poligon disederhanakan/simplified, centroid sebagai koordinat). Format persisnya tidak saya verifikasi | Lisensi MIT untuk repositori. Halaman repositori **tidak menyebut sumber geometri**; README induk `wilayah` menyatakan poligon dari BIG (tanahair.indonesia.go.id). Lisensi data BIG yang mendasarinya tidak jelas | Tidak ada izin diperlukan untuk mengunduh; keabsahan data turunan BIG perlu dipastikan | https://github.com/cahyadsn/wilayah_boundaries ; https://github.com/cahyadsn/wilayah | DITEMUKAN (metadata halaman) | B untuk daftar kode; C untuk geometri (provenans tidak terverifikasi) |
| 7 | OCHA/HDX (COD-AB Indonesia) | "Indonesia - Subnational Administrative Boundaries" | Level 0-3 menurut ringkasan penelusuran (kecamatan sebagai level terendah) | tidak dibuka | Menurut ringkasan penelusuran: dibuat 2020, ditinjau Oktober 2024, sumber BPS | Tidak dapat dibuka | Tidak diketahui | Tidak diketahui | https://data.humdata.org/dataset/cod-ab-idn | **TIDAK_DAPAT_DIAKSES** (HTTP 403 dari alat saya; tidak saya lewati). Rincian di kolom lain berasal dari ringkasan mesin pencari, bukan dari halaman | C. Catatan: tidak berlaku sebagai sumber tingkat kalurahan karena (menurut ringkasan itu) hanya sampai kecamatan |
| 8 | BIG (Ina-Geoportal / Tanah Air) | tidak teridentifikasi per dataset | Rupabumi Indonesia | - | - | Halaman utama memuat tetapi isinya dirender dinamis; yang terbaca hanya judul. Halaman dataset `https://tanahair.indonesia.go.id/sdi/dataset/34_dinkes_puskesmas_pt` mengembalikan HTTP 403 | - | - | https://tanahair.indonesia.go.id/portal-web | TIDAK_DAPAT_DIAKSES (konten dinamis/403). Saya tidak mengklaim apa pun tentang katalog BIG | C |
| 9 | BPS (WebGIS BPS) | Peta Wilkerstat, Kode Relasi | Wilayah kerja statistik sampai SLS; pemetaan kode BPS ke kode Kemendagri | - | Contoh sumber peta bertahun 2021 | Halaman dapat dibaca; tidak ada keterangan unduhan, syarat penggunaan tidak tertulis, ada tautan Login | Tidak tertulis | Kemungkinan perlu akun/izin; tidak saya coba | https://sig.bps.go.id/ | DITEMUKAN (sebagian) | B. Peta Wilkerstat bukan batas administrasi hukum |
| 10 | Komunitas OSM (proposal impor, 2020) | Batas desa BPS untuk OSM | Desa/kelurahan | - | Halaman terakhir diubah 2020-08-30 | Hanya proposal impor | Izin khusus dari BPS kepada UNICEF/HOT; bukan lisensi data umum | - | https://wiki.openstreetmap.org/wiki/Import/Catalogue/Indonesia/VillageBoundaries | DITEMUKAN; bukan sumber siap pakai | C |

## 3. Rekomendasi satu sumber terbaik per tingkat

| Tingkat | Rekomendasi | Alasan |
|---|---|---|
| Kalurahan/kelurahan | **#1 `DIY_34_PPIDS_ADMINISTRASIDESA_AR` (Geoportal DIY)** | 438 fitur lengkap; atribusi instansi Pemda DIY tertulis; kode `kdebps` sudah berformat `34.NN.NN.NNNN` (sesuai aturan kode proyek); himpunan kodenya identik dengan layanan BNPB, jadi saling menguatkan. Cadangan: #5 lapisan 4 (BNPB) bila Geoportal DIY mati. Syarat: simpan snapshot + hash karena kapabilitas editing tertulis, dan tandai "bukan batas hukum" sesuai `remark` sumbernya. |
| Kecamatan (kapanewon/kemantren) | **#3 `_34_ADMINISTRASIKEC_AR` (Geoportal DIY)** | 78 fitur persis sesuai jangkar; hanya kapabilitas Query (lebih kecil risiko berubah) dibanding versi `DIY_34_...` yang lebih baru. |
| Kabupaten/kota | **#4 `_34_ADMINISTRASIKABKOT_AR` (Geoportal DIY)** | 5 fitur; kapabilitas Query + Extract. |
| Provinsi | **Turunan: gabungkan (dissolve) lima poligon #4** | Saya tidak menemukan lapisan provinsi khusus DIY di Geoportal DIY dari penelusuran saya. Alternatif langsung: #5 lapisan 1 (BNPB), tetapi provenansnya tidak dinyatakan. Turunan ini TURUNAN (rumus: union kab/kota 34.01, 34.02, 34.03, 34.04, 34.71). |

Alasan umum: keempat rekomendasi berasal dari satu penyedia yang jelas (Pemda DIY) sehingga atribusi bisa dituliskan; keterbatasan bersama: lisensi tertulis tidak ada.

## 4. Cara mengakses (tanpa mengunduh ke chat)

Pola kueri ArcGIS REST standar (saya memakai pola yang sama untuk kueri jumlah dan atribut; kueri geometri tidak saya jalankan):

- Jumlah fitur: `<URL layanan>/0/query?where=1%3D1&returnCountOnly=true&f=json`
- Poligon sebagai GeoJSON WGS84: `<URL layanan>/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson` (Geoportal DIY: maks. 2000 fitur per permintaan menurut metadata layanan #2; BNPB: maks. 4000, tanpa paginasi).
- Untuk layanan BNPB, saring DIY dengan `where=NAMA_PROP LIKE '%YOGYAKARTA%'` (cara yang saya pakai; mengembalikan 438 desa).
- Perkiraan ukuran berkas: **tidak diukur**.

## 5. Yang saya yakin

- Kedua layanan (#1 dan #5) benar-benar dapat dikueri tanpa login dan masing-masing memuat 438 kode kalurahan unik yang identik; jumlah per kab/kota 88/75/144/86/45.
- Layanan kecamatan memuat 78 fitur; layanan kab/kota 5 fitur.
- Layanan #1 membawa catatan atribut bahwa ia bukan referensi resmi garis batas administrasi.

## 6. Yang tidak saya yakin

- Tahun dan resolusi geometri (skala 1:250000 tertulis pada layanan Biro Tata Pemerintahan #2; skala layanan #1 dan #5 tidak tertulis, jadi mungkin kasar).
- Asal poligon #5 (BNPB) dan #6 (komunitas).
- Selisih nomor Kepmendagri: prompt menyebut 300.2.2-2138 Tahun 2025, sedangkan halaman cahyadsn menyebut 300.2.2-2430 Tahun 2025 (ditandatangani 23 Juni 2025 menurut halaman itu). Saya tidak dapat memastikan mana yang benar; periksa sebelum dikutip.
- Perkiraan di ringkasan penelusuran tentang HDX (level 0-3) belum terverifikasi karena halaman tidak terbuka.

## 7. Yang tidak ditemukan

- Pernyataan lisensi terbuka (CC-BY, ODbL, dsb.) pada layanan mana pun.
- Lapisan batas provinsi khusus DIY di Geoportal DIY.
- Katalog BIG per dataset (halaman tidak terbaca/403).
- Peta batas kalurahan berdasarkan peraturan (hukum) dalam bentuk spasial: hanya ada indikasi dokumen peraturan bupati per kalurahan dalam hasil penelusuran (belum saya buka), bukan berkas poligon.

## 8. Langkah selanjutnya untuk Anda (pemilik)

1. Kirim permohonan tertulis ke Biro Tata Pemerintahan Setda DIY (dan tembusan Dispertaru DIY) untuk: (a) konfirmasi syarat penggunaan/atribusi layanan `DIY_34_PPIDS_ADMINISTRASIDESA_AR`; (b) versi terbaru yang berstatus resmi bila ada.
2. Simpan snapshot GeoJSON tanggal 2026-12-14 dan hash-nya bila akan dijadikan acuan proyek.
3. Bila batas harus berstatus hukum, minta daftar peraturan penetapan batas kalurahan ke bagian pemerintahan tiap kabupaten/kota.

## 9. Cara verifikasi

- Seluruh angka (438, 88/75/144/86/45, 78, 5, 174) berasal dari kueri langsung ke layanan pada tanggal akses; himpunan kode dibandingkan satu per satu antara dua layanan di sisi peramban (selisih himpunan 0 di kedua arah).
- URL yang ditulis adalah URL yang benar-benar dibuka; yang gagal dibuka ditandai TIDAK_DAPAT_DIAKSES.
