# Riwayat Kejadian Bencana DIY (W7): catatan akses, langkah unduh mandiri, dan kejadian besar

Tanggal akses semua URL di bawah: **2026-12-14** (dibuka lewat alat fetch web; bukan peramban interaktif).

## 1. Hasil: tidak ada tabel terbuka yang bisa dibaca langsung

Karena itu `riwayat-bencana-diy.csv` **tidak dibuat**. Tidak ada satu baris pun angka historis yang diisi dari ingatan. Kolom CSV yang dibutuhkan (`tanggal,kabupaten,jenis,meninggal,hilang,luka,terdampak,mengungsi,kk,rumah_rusak_berat,rumah_rusak_sedang,rumah_rusak_ringan,rumah_terendam,sumber_url,keyakinan`) harus diisi dari ekspor resmi (langkah di bagian 3).

### Status akses sumber (apa yang benar-benar terjadi)

| Sumber | URL yang saya buka | Hasil |
|---|---|---|
| DIBI BNPB (beranda) | https://dibi.bnpb.go.id | Terbuka, tetapi halaman dimuat dinamis (JavaScript). Yang terbaca hanya judul "Tentang DIBI" dan indikator pemuatan. Tidak ada menu, filter, tabel, atau tautan unduh yang terbaca oleh alat saya. |
| DIBI BNPB (`/xdibi`) | https://dibi.bnpb.go.id/xdibi | HTTP 404. |
| Portal data BNPB | https://data.bnpb.go.id | HTTP 403 (diblokir). **Tidak saya lewati** (sesuai aturan 4). |
| data.go.id, set data BNPB "Jumlah kejadian dan Dampak Bencana Tahun 2016" | https://data.go.id/dataset/dataset/jumlah-kejadian-dan-dampak-bencana-tahun-2016 | Terbuka. Metadata: penerbit BNPB; sumber tertulis `https://dibi.bnpb.go.id`; granularitas "menurut kabupaten/kota"; status "Terbuka"; lisensi tidak disebut; tautan sumber daya hanya tombol "Go to Resource" (URL tidak terbaca); nama kolom tidak tertulis; belum terbukti memuat DIY. Tahun 2016 saja. |
| BPBD DIY (beranda) | https://bpbd.jogjaprov.go.id | Terbuka. Menu yang terbaca hanya Layanan, Informasi, Foto, Video. |
| BPBD DIY (`/informasi`) | https://bpbd.jogjaprov.go.id/informasi | Terbuka, tetapi isi: "Tidak ada artikel ditemukan". |
| Buletin bulanan BPBD DIY (PDF) | `.../assets/uploads/Buletin_JANUARI_2026.pdf`, `Buletin_JULI_2026.pdf`, `Buletin_OKTOBER_2025.pdf` (URL ini muncul di hasil pencarian) | **HTTP 404 saat saya buka.** Angka dalam cuplikan hasil pencarian **tidak saya catat** karena dokumennya tidak bisa saya buka. |
| Laporan resmi BPBD kab/kota | tidak ditemukan tabel terbuka | Tidak ada yang bisa dibaca langsung. |

Kesimpulan: DIBI (sumber yang paling cocok untuk kolom di atas) ada dan dirujuk oleh data.go.id, tetapi tabelnya tidak bisa dibaca oleh alat fetch saya. Cara terbaik adalah mengunduh sendiri lewat peramban.

## 2. Pemetaan kolom (agar ekspor mudah dipasang)

Kolom yang diminta proyek dan kemungkinan padanannya di DIBI. **Nama kolom persis di DIBI belum bisa saya verifikasi** (halaman tidak terbaca), jadi pemetaan ini perlu Anda cocokkan sendiri.

| Kolom proyek | Padanan umum pada data kejadian dan dampak bencana |
|---|---|
| `tanggal` | tanggal kejadian (format `YYYY-MM-DD`) |
| `kabupaten` | kabupaten/kota (hanya 5: Kulon Progo, Bantul, Gunungkidul, Sleman, Kota Yogyakarta) |
| `jenis` | jenis bencana (banjir, tanah longsor, gempa bumi, letusan gunung api, cuaca ekstrem, kekeringan, karhutla, gelombang pasang/abrasi) |
| `meninggal`, `hilang`, `luka` | korban jiwa |
| `terdampak`, `mengungsi`, `kk` | jiwa terdampak, jiwa mengungsi, KK terdampak |
| `rumah_rusak_berat/sedang/ringan`, `rumah_terendam` | kerusakan rumah |
| `sumber_url`, `keyakinan` | isi sendiri (mis. `https://dibi.bnpb.go.id`, `A` bila ekspor resmi) |

Sel yang kosong di sumber **biarkan kosong** (bukan 0).

## 3. Langkah rinci unduh mandiri (belum saya uji; saya tidak bisa melihat menunya)

Langkah umum berikut harus Anda sesuaikan dengan tampilan sebenarnya. Bagian yang bertanda **[perlu dicek]** belum saya verifikasi.

1. Buka https://dibi.bnpb.go.id di peramban biasa (Chrome/Edge) dengan JavaScript aktif.
2. Cari menu data kejadian atau "Data Bencana" **[perlu dicek: nama menu]**.
3. Setel filter: provinsi = Daerah Istimewa Yogyakarta; rentang tahun 2010 sampai 2026; kabupaten/kota = semua (atau satu per satu bila ekspor dibatasi) **[perlu dicek: nama filter dan batas baris]**.
4. Pilih tampilan tabel per kejadian (bukan agregat tahunan) **[perlu dicek]**, lalu cari tombol ekspor Excel/CSV **[perlu dicek: apakah ada]**. Bila tidak ada tombol ekspor, salin tabel ke lembar kerja per halaman.
5. Pilih hanya kolom yang ada di bagian 2; ubah format tanggal menjadi `YYYY-MM-DD`; tulis ulang nama kolom persis seperti di bagian 1; simpan sebagai CSV UTF-8 (koma sebagai pemisah, tanpa pemisah ribuan).
6. Letakkan di `C:\Users\Admin\MDMC\data\calibration\dibi-export.csv`, lalu jalankan `npm.cmd run calibrate:impact`.

Jalur cadangan bila DIBI tidak menyediakan ekspor:

- **data.go.id:** set data BNPB per tahun (saya hanya membuka set 2016; hasil pencarian menunjukkan ada set serupa untuk 2012). Buka halamannya, klik "Go to Resource" untuk melihat berkas aslinya, dan periksa apakah kolom dan baris DIY ada. Ini agregat per kabupaten/kota per tahun, bukan per kejadian, sehingga kurang cocok untuk kalibrasi rasio per kejadian.
- **Permintaan resmi:** ajukan permohonan informasi publik ke BPBD DIY (dan BPBD tiap kab/kota) untuk rekap kejadian dan dampak per kejadian 2010 sampai 2026. Templat surat ada di modul W9 (`surat-permintaan-data.md`). Buletin bulanan BPBD DIY yang disebut hasil pencarian (mis. buletin Januari 2026) juga bisa diminta langsung, karena tautan PDF-nya 404 saat saya buka.

## 4. Kejadian besar bersejarah (dampak hanya dari dokumen yang benar-benar saya buka)

Penting: angka berikut bukan data per kabupaten dan tidak seragam definisinya antarkejadian. Jangan dipakai sebagai pengganti ekspor DIBI.

### 4.1 Gempa bumi Yogyakarta dan Jawa Tengah, 2006-05-27 (cakupan DIY + Jawa Tengah, tidak dipisah)
- Dokumen: ADB, *Preliminary Damage and Loss Assessment: Yogyakarta and Central Java Natural Disaster*, Juni 2006, disusun di bawah kepemimpinan BAPPENAS. Halaman: https://www.adb.org/node/29135 (dibuka 2026-12-14).
- Yang tertulis di halaman: korban jiwa lebih dari 5.700; luka-luka antara 40.000 dan 60.000; ratusan ribu orang kehilangan rumah dan mata pencaharian. Halaman web **tidak** memuat jumlah rumah rusak maupun nilai kerusakan dan kerugian.
- PDF laporan (https://www.adb.org/sites/default/files/publication/29135/damage-assessment-indonesia-earthquake.pdf) berhasil diunduh alat fetch tetapi isinya terkompresi dan **tidak bisa saya baca**. Jumlah rumah dan nilai kerugian: `TIDAK_DITEMUKAN` oleh saya. Anda dapat membuka PDF ini langsung.
- Angka lain yang muncul di hasil pencarian (UGM, Depsos, Wikipedia) **tidak saya buka**, jadi tidak dicatat. Perhatikan: angka korban jiwa berbeda antarsumber.
- Keyakinan: B (sumber resmi terbitan lembaga internasional dan BAPPENAS; cakupan gabungan DIY dan Jawa Tengah).

### 4.2 Erupsi Merapi 2010 (Oktober sampai November; cakupan DIY + Jawa Tengah)
- Dokumen: USGS Hawaiian Volcano Observatory, terbit 2011-02-03, https://www.usgs.gov/center-news/thousands-saved-accurate-eruption-forecasts-mount-merapi-indonesia (dibuka 2026-12-14).
- Yang tertulis: 341 orang meninggal; lebih dari 2.000 rumah hancur; hampir 350.000 orang mengungsi; perkiraan kerugian 781 juta dolar AS. Halaman ini menyebut letusan eksplosif mulai 26 Oktober dan letusan lebih kuat 4 sampai 5 November.
- Catatan konflik: hasil pencarian menyebut angka lain dari BNPB (mis. 410.338 pengungsi per 1 Desember 2010; 277 meninggal di DIY dan 109 di Jawa Tengah per 27 November 2010). Dokumen BNPB itu **tidak saya buka**, sehingga angkanya tidak dimasukkan sebagai fakta. Pengungsi dan korban DIY versus Jawa Tengah belum terpisah dari sumber yang saya buka.
- Keyakinan: B (sumber resmi lembaga pemerintah AS, tahun lebih lama, cakupan gabungan).

### 4.3 Siklon Tropis Cempaka, 2017-11-27 sampai 2017-11-29 (DIY)
- Dokumen: ANTARA, "Cuaca ekstrem akibatkan 114 titik bencana DIY", terbit 2017-11-28 23:19 WIB, https://m.antaranews.com/amp/berita/667821/cuaca-ekstrem-akibatkan-114-titik-bencana-diy (dibuka 2026-12-14).
- Yang tertulis: 114 titik bencana di lima kabupaten/kota DIY selama dua hari. Rinciannya tidak konsisten secara internal: angin kencang 68 titik (rincian per kabupaten bila dijumlah 84), banjir 29 titik, longsor 44 titik (rincian per kabupaten bila dijumlah 43); jumlah per jenis (141) tidak sama dengan 114. Artikel **tidak** memuat jumlah korban, pengungsi, atau rumah rusak.
- Korban jiwa dan pengungsi Cempaka di DIY: `TIDAK_DITEMUKAN` dari dokumen yang saya buka (dokumen BNPB, UGM, dan UII yang muncul di pencarian tidak terbaca; PDF UII terkompresi).
- Keyakinan: C (sekunder, internal tidak konsisten).

### 4.4 Kejadian 2026 (laporan berita; angka dikutip dari BPBD DIY menurut artikel)
Semua dibuka 2026-12-14; ringkasan angka dibaca oleh alat fetch, jadi **cocokkan dengan artikelnya** sebelum dipakai.

| Kejadian | Dokumen | Yang tertulis |
|---|---|---|
| Hujan ekstrem DIY, dilaporkan 2026-01-13 | Metrotvnews, "Hujan Ekstrem Landa DIY, Belasan Kecamatan Terdampak Pohon Tumbang dan Longsor" (https://www.metrotvnews.com/read/NOlC9gMy-hujan-ekstrem-landa-diy-belasan-kecamatan-terdampak-pohon-tumbang-dan-longsor) | Sekitar 18 kecamatan di 4 kabupaten terdampak (Sleman 8, Bantul 6, Kulon Progo 3, Gunungkidul 1); sekitar 33 pohon tumbang; 1 titik longsor di Gunungkidul; rumah rusak: 4 di Sleman dan beberapa di Gunungkidul; tidak disebut korban atau pengungsi. |
| Gempa Pacitan (Jawa Timur), dampak di DIY, 2026-02-06 | Metrotvnews, "Gempa Pacitan Berdampak di DIY, Bantul Paling Parah" (https://www.metrotvnews.com/read/NxGCPAxq-gempa-pacitan-berdampak-di-diy-bantul-paling-parah) | Bantul paling parah, 10 kecamatan; kerusakan: 8 titik rumah, 2 tempat ibadah, 2 fasilitas pendidikan, 1 fasilitas pemerintah, 1 fasilitas kesehatan; sekitar 40 orang dirujuk ke rumah sakit (jumlah luka tidak dinyatakan); tidak ada korban meninggal dilaporkan di DIY. Magnitudo tidak disebut di artikel. |
| Cuaca ekstrem 2026-02-15 sampai 2026-02-16 | Metrotvnews, "Cuaca Ekstrem Terjang DIY, 12 Titik Longsor Terjadi di Kulon Progo" (https://www.metrotvnews.com/read/bD2CwWAE-cuaca-terjang-diy-12-titik-longsor-terjadi-di-kulon-progo), terbit 2026-02-17 | Kulon Progo: 12 titik longsor di 5 kapanewon, 7 rumah rusak, 7 ruas jalan, 1 titik irigasi; Sleman: 25 titik kerusakan di 7 kapanewon (7 longsor); Gunungkidul: 3 pohon tumbang, 2 rumah rusak; Bantul: 1 longsor di Kasihan; Kota Yogyakarta: 2 rumah rusak, 4 luka ringan, 16 mengungsi (artikel kurang jelas wilayah mana yang dimaksud untuk angka korban dan pengungsi). |
| Cuaca ekstrem Februari 2026 (rekap) | Metrotvnews, "Cuaca Ekstrem, 4 Kabupaten/Kota di DIY Terdampak Bencana Hidrometeorologi", terbit 2026-02-19 | Hanya judul dan tanggal yang saya baca. |
| Aktivitas Merapi 2026 | Metrotvnews dan detikJogja (judul dan tanggal ada di `sampel-berita-diy.csv`) | Awan panas guguran tercatat pada 2026-03-16, 2026-04-12, 2026-07-13, 2026-07-24, 2026-08-11, 2026-08-25; kubah lava bertambah 2.600 meter kubik dilaporkan 2026-07-31 (status Siaga). Jarak luncur hanya dari judul. |

## 5. Yang saya yakin
- DIBI ada, dirujuk sebagai sumber oleh BNPB di data.go.id, tetapi tabelnya tidak terbaca oleh alat saya.
- data.bnpb.go.id memblokir akses saya (403) dan saya tidak melewatinya.
- Tiga angka dampak historis di bagian 4.1 sampai 4.3 benar seperti tertulis di halaman yang saya buka.

## 6. Yang tidak saya yakin
- Nama menu, filter, dan ada tidaknya tombol ekspor DIBI (langkah di bagian 3).
- Apakah set data BNPB di data.go.id memuat DIY dan nama kolomnya.
- Ringkasan angka kejadian 2026 (bagian 4.4) dibaca oleh alat fetch, bukan oleh saya langsung dari teks utuh.

## 7. Yang tidak ditemukan
- Tabel terbuka per kejadian untuk DIY 2010 sampai 2026.
- Jumlah rumah rusak dan kerugian gempa 2006 (PDF tidak terbaca).
- Korban jiwa dan pengungsi Siklon Cempaka 2017 di DIY.
- Angka Merapi 2010 yang dipisah DIY dan Jawa Tengah dari dokumen yang saya buka.
- Buletin bulanan BPBD DIY (semua tautan yang saya coba 404).

## 8. Langkah selanjutnya untuk Anda (pemilik)
1. Coba unduh dari DIBI dengan peramban (bagian 3) dan periksa baris DIY.
2. Bila tidak ada ekspor per kejadian, kirim surat permintaan data ke BPBD DIY dan BPBD 5 kab/kota (templat di W9).
3. Buka PDF ADB 2006 dan dokumen BNPB Merapi 2010 sendiri untuk angka rumah rusak dan pembagian wilayah.
4. Jangan memasang apa pun ke `data\calibration\dibi-export.csv` sampai ada ekspor resmi; berkas ini tidak memuat tabel yang dapat dipakai langsung.
