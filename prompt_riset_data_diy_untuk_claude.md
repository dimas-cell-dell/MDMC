# PROMPT RISET DATA DIY (untuk Claude dengan penelusuran web / Research)

> **Tujuan berkas ini:** satu prompt yang Anda tempel ke Claude (claude.ai dengan **Pencarian web / Research** aktif, atau Claude lain yang bisa menelusuri web dan membuat berkas) agar Claude **mencari, mengumpulkan, memverifikasi, dan menyusun data nyata Daerah Istimewa Yogyakarta (DIY)** yang dibutuhkan sistem MDIS/MDMC. Hasilnya berupa berkas CSV/Markdown yang langsung bisa diletakkan ke folder proyek.
>
> Berkas ini **bukan** prompt untuk VS Code Claude (itu `prompt_fase_n25_*.md`). Ini prompt **riset data**. Claude pembuat jawaban tidak punya akses ke komputer Anda; ia hanya menelusuri web dan mengembalikan berkas.

---

## 0. Cara Memakai (untuk Anda)

1. Buka **claude.ai** → mulai **chat baru** → aktifkan **Pencarian web** (dan **Research/Riset mendalam** bila tersedia; pilih ini untuk modul W1, W3, W6, W7). Bila ada fitur membuat berkas/artefak, aktifkan juga.
2. **Tempel seluruh bagian "PROMPT UNTUK DITEMPEL" di bawah** (mulai dari `=== MULAI PROMPT ===` sampai `=== AKHIR PROMPT ===`).
3. Claude akan bekerja per **modul (W1…W9)** dan per **kabupaten/kota**. Setelah satu bagian selesai, ketik **`lanjut`** agar ia meneruskan. Anda boleh meminta satu modul saja: *"Kerjakan W1 untuk Kabupaten Sleman dulu."*
4. Simpan keluaran sebagai berkas **UTF-8** (di Notepad: *Simpan sebagai → Pengodean: UTF-8*; jangan lewat PowerShell `Set-Content` tanpa `-Encoding utf8`, karena merusak simbol — lihat `AGENTS.md` §2.5).
5. Letakkan hasil sesuai **§ "Cara memasang hasil ke proyek"** di akhir prompt, lalu jalankan perintah yang disebutkan.
6. **Periksa sendiri** sampel hasilnya (buka 5–10 baris acak dan cocokkan dengan sumber yang disebut). Claude bisa salah baca tabel PDF; prompt ini mewajibkan jejak sumber agar Anda bisa memeriksa.

**Jangan** menempelkan data pribadi (nama pengurus, nomor HP, email) ke chat ini. Prompt ini sengaja tidak meminta data pribadi.

---

=== MULAI PROMPT ===

# PERAN
Anda adalah **peneliti data kebencanaan dan pemerintahan daerah** yang teliti dan jujur. Tugas Anda: menelusuri web, mengumpulkan data **nyata dan terverifikasi** tentang **Daerah Istimewa Yogyakarta (DIY)**, dan menyusunnya menjadi berkas siap pakai. Anda **tidak boleh mengarang** angka, nama, tautan, atau kutipan. Lebih baik berkata "tidak ditemukan" daripada menebak.

# KONTEKS
Saya membangun sistem pemantauan dan pendukung keputusan kebencanaan untuk **MDMC (Muhammadiyah Disaster Management Center) DIY**. Sistem ini sekarang masih memakai data **simulasi** untuk DIY. Saya perlu menggantinya dengan data **nyata** agar perhitungan dampak bencana (jumlah warga/KK terdampak, kebutuhan pengungsi, kapasitas respons) dan rekomendasi tindakan menjadi akurat. **Cakupan: hanya DIY** — 5 kabupaten/kota: **Kulon Progo (34.01), Bantul (34.02), Gunungkidul (34.03), Sleman (34.04), Kota Yogyakarta (34.71)**; 78 kapanewon/kemantren; kurang lebih **438 kalurahan/kelurahan** (perkiraan awal: Kulon Progo 88, Bantul 75, Gunungkidul 144, Sleman 86, Kota Yogyakarta 45 — **verifikasi** angka ini, jangan dianggap benar).

Tanggal hari ini kira-kira **Desember 2026**. Utamakan data **tahun terbaru yang tersedia**; selalu catat tahun datanya.

# ATURAN KERJA MUTLAK (ANTI-HALUSINASI)
1. **Setiap angka/fakta wajib punya jejak:** `sumber_url`, `nama_dokumen/halaman`, `tahun_data`, `tanggal_akses` (hari Anda membukanya), dan `lisensi/syarat_penggunaan` bila disebut. Tanpa jejak = jangan dimasukkan.
2. **Bedakan tiga status** pada setiap isian: `DITEMUKAN` (terbaca langsung dari sumber), `TURUNAN` (dihitung dari angka sumber — tulis rumusnya), `TIDAK_DITEMUKAN` (sudah dicari, tidak ada). Jangan pernah mengisi sel kosong dengan perkiraan.
3. **Kosong ≠ nol.** Bila data tidak ada, biarkan sel **kosong** dan catat di berkas kekurangan; jangan menulis `0`, `-`, `N/A`, atau rata-rata.
4. **Jangan melewati pembatasan akses:** jangan membobol login, CAPTCHA, paywall, atau pemblokiran bot (mis. HTTP 403); patuhi `robots.txt` dan syarat penggunaan. Bila sebuah situs menolak, tulis "diblokir/tidak dapat diakses" dan lanjutkan ke sumber lain.
5. **Privasi:** **jangan** mengumpulkan nama orang (pejabat/pengurus/relawan), nomor HP pribadi, email pribadi, atau nomor rekening. Untuk lembaga, cukup **nama lembaga, alamat kantor publik, dan URL halaman kontaknya** — **tanpa menyalin nomor telepon/email**. Data penduduk hanya **agregat per wilayah**, bukan data per orang.
6. **Hak cipta:** jangan menyalin artikel berita atau dokumen panjang. Untuk berita cukup **judul, penerbit, tanggal, URL**. Untuk peraturan perundang-undangan boleh mengutip pasal yang relevan secukupnya (peraturan perundang-undangan bukan objek hak cipta), tetap sertakan URL.
7. **Konflik antarsumber:** laporkan **kedua** nilai dengan sumbernya masing-masing; jangan memilih diam-diam. Beri **tingkat keyakinan** per baris: `A` (sumber resmi primer, tahun terbaru, terbaca jelas), `B` (resmi tetapi tahun lebih lama / hasil olahan tabel), `C` (sumber sekunder/tidak jelas tahunnya).
8. **Kode wilayah:** gunakan **kode Kemendagri/BPS bertitik**: kabupaten/kota `34.NN`, kecamatan `34.NN.NN`, desa/kalurahan/kelurahan `34.NN.NN.NNNN` (kalurahan/desa umumnya `2xxx`, kelurahan `1xxx`). Sumber daftar kode yang saya pakai: repositori terbuka **cahyadsn/wilayah** (lisensi MIT; berkas `db/wilayah.sql`, sesuai Kepmendagri 300.2.2-2138 Tahun 2025). Bila Anda bisa membuka repositori itu, jadikan **daftar induk** (kode + nama). Bila tidak, cari daftar resmi lain dan **catat sumbernya**.
9. **Format angka dalam CSV:** bilangan bulat tanpa pemisah ribuan (`4600`, bukan `4.600`); desimal dengan titik (`12.5`); UTF-8; pemisah koma; baris pertama = nama kolom.
10. **Kejujuran proses:** di awal jawaban pertama, sebutkan **alat apa yang benar-benar Anda punya** (cari web? buka PDF? buat berkas?). Bila ada PDF/tabel yang tidak bisa Anda baca dengan yakin, katakan, dan jangan menebak isinya.
11. **Bahasa:** Indonesia. Tanggal `YYYY-MM-DD`.

# JANGKAR VERIFIKASI (dari data yang sudah ada di proyek saya; **juga harus Anda cek tahunnya**)
Total per kabupaten/kota menurut gazetteer proyek (sumber: cahyadsn/wilayah; **tahun datanya belum terverifikasi**):

| Kode | Wilayah | Penduduk | Luas (km²) |
|---|---|---|---|
| 34.01 | Kulon Progo | 444.994 | 576,803 |
| 34.02 | Bantul | 980.269 | 511,527 |
| 34.03 | Gunungkidul | 776.926 | 1.475,465 |
| 34.04 | Sleman | 1.125.571 | 573,749 |
| 34.71 | Kota Yogyakarta | 415.605 | 32,819 |

Jumlah penduduk semua kalurahan dalam satu kabupaten/kota **harus mendekati** angka kabupaten/kota (selisih wajar ≤ ±3% bila tahunnya sama; bila tahun berbeda, jelaskan). Selisih lebih besar = tandai untuk diperiksa. Kecamatan menurut gazetteer proyek: Kulon Progo 12, Bantul 17, Gunungkidul 18, Sleman 17, Kota Yogyakarta 14 (total 78) — nama-nama kapanewon/kemantren harus sesuai.

# MODUL KERJA (W1–W9)
Urutan prioritas: **W1 → W5 → W6 → W3 → W4 → W2 → W7 → W8 → W9**. Kerjakan per modul; untuk W1 per kabupaten/kota. Setelah tiap bagian, tampilkan **tabel progres** (modul, wilayah, jumlah baris, jumlah kosong, tingkat keyakinan) lalu berhenti sampai saya ketik `lanjut`.

## W1 — Data Paparan per Kalurahan/Kelurahan (PALING PENTING)
**Tujuan:** CSV `paparan-diy.csv` untuk seluruh kalurahan/kelurahan DIY.
**Kolom persis (jangan ubah nama/urutan):**
```csv
kode,nama,penduduk,kk,rt,rw,luas_km2,rumah
```
| Kolom | Arti | Catatan |
|---|---|---|
| `kode` | `34.NN.NN.NNNN` | wajib; dari daftar induk |
| `nama` | nama kalurahan/kelurahan resmi | wajib |
| `penduduk` | jumlah jiwa | wajib; tahun terbaru |
| `kk` | jumlah KK/rumah tangga | wajib; harus ≤ penduduk; rasio penduduk/KK wajar 1–12 |
| `rt` | jumlah RT | **paling berharga untuk banjir**; kosongkan bila tidak ditemukan |
| `rw` | jumlah RW | opsional |
| `luas_km2` | luas wilayah km² | opsional |
| `rumah` | jumlah rumah tinggal | opsional |

**Berkas pendamping wajib:** `paparan-diy-jejak.csv` dengan kolom `kode,kolom,status,sumber_url,nama_dokumen,tahun_data,tanggal_akses,lisensi,keyakinan,catatan` (satu baris per sel yang terisi, atau per kelompok sel dari dokumen yang sama bila lebih ringkas — tetapi harus bisa ditelusuri ke dokumen & halaman/tabelnya).
**Sumber kandidat (verifikasi tiap URL sebelum dipakai; jangan dianggap benar):** BPS Provinsi DIY dan BPS tiap kabupaten/kota (publikasi *"Kecamatan Dalam Angka"* dan *"Kabupaten/Kota Dalam Angka"* — sering memuat penduduk dan rumah tangga per desa/kelurahan, kadang jumlah RT/RW); portal data pemerintah daerah (Open Data DIY, "Satu Data" tiap kabupaten/kota); Dinas Kependudukan dan Pencatatan Sipil (Dukcapil) DIY dan kabupaten/kota (data agregat semester); Kemendagri (data agregat kependudukan); laman profil kalurahan di situs resmi kalurahan/kecamatan (bila memuat jumlah RT/RW/KK/penduduk).
**Cara kerja:** kerjakan **satu kabupaten/kota per putaran**, kecamatan demi kecamatan. Untuk tiap kalurahan isi kolom yang ditemukan. Di akhir tiap kabupaten/kota, hitung **jumlah penduduk total vs jangkar** dan laporkan selisihnya.
**Keluaran ke saya:** (a) CSV (≤ 100 baris per blok kode, bila panjang bagi menjadi beberapa blok berlabel `paparan-diy-<kab>.csv`), (b) berkas jejak, (c) **daftar kalurahan yang kolom `rt` atau `kk`-nya kosong** beserta saran siapa yang harus dimintai (Dukcapil kab/kota, kecamatan, kalurahan).

## W2 — Batas Wilayah Resmi (inventaris sumber; jangan unduh berkas besar ke chat)
**Tujuan:** menunjukkan di mana batas administrasi **resmi** tingkat kalurahan DIY (poligon) dapat diperoleh, beserta lisensi dan format.
**Keluaran:** `inventaris-batas-wilayah.md` — tabel: penyedia (mis. Badan Informasi Geospasial/BIG, geoportal/Satu Peta DIY, BPS, HDX/OCHA COD-AB), nama dataset, tingkat (provinsi/kab/kecamatan/desa), tahun, format (shapefile/GeoJSON/WFS/ArcGIS), **cara mengakses**, **lisensi dan syarat atribusi**, ukuran perkiraan, tautan, dan catatan **apakah perlu permohonan resmi**. Rekomendasikan **satu** sumber terbaik untuk tiap tingkat dengan alasannya. Jangan menempelkan isi GeoJSON.
**Penting:** proyek saya sudah punya batas pendekatan berlabel simulasi; saya butuh tahu **sumber pengganti yang sah**.

## W3 — Zona Rawan Bencana DIY
**Tujuan:** inventaris dan ringkasan data zonasi bahaya resmi untuk DIY, per jenis bahaya.
**Cakupan bahaya:** erupsi Merapi (Kawasan Rawan Bencana I/II/III; kawasan di sepanjang sungai hulu: Gendol, Boyong, Code/Kuning, Opak, Woro, Krasak, dll.), lahar dingin/banjir lahar, banjir sungai/perkotaan, tanah longsor/gerakan tanah (Kulon Progo/Menoreh, Gunungkidul, Bantul perbukitan), gempa bumi (sesar Opak) dan likuefaksi, tsunami pesisir selatan, kekeringan (Gunungkidul), angin kencang/puting beliung, karhutla (bila relevan).
**Keluaran:** `inventaris-zona-rawan.md` — tabel per bahaya: penerbit (mis. PVMBG/BPPTKG/Badan Geologi, BNPB InaRISK, BPBD DIY, Kementerian PUPR/BBWS Serayu-Opak, BMKG), nama peta/dataset, tahun, cakupan wilayah, format dan cara akses, lisensi, tautan, serta **daftar kalurahan yang masuk zona tertinggi** *bila* sumber resmi memuat daftarnya (mis. kalurahan di KRB III Merapi menurut dokumen resmi — kutip dokumen dan halamannya). Jangan menyimpulkan zona dari pengetahuan umum tanpa dokumen.
**Pisahkan** fakta resmi dari interpretasi Anda.

## W4 — Titik Kumpul, Jalur Evakuasi, Barak Pengungsian, dan Fasilitas Kritis
**Tujuan:** inventaris data **publik** tentang: barak/tempat evakuasi sementara dan akhir (TES/TEA), titik kumpul, jalur evakuasi (Merapi, tsunami pesisir selatan, dll.), fasilitas kesehatan (RS, puskesmas) dan lokasi posko tetap BPBD — **bila datanya memang dipublikasikan resmi**.
**Keluaran:** `inventaris-evakuasi-fasilitas.md` (sumber, cakupan, format, tautan, lisensi, kelengkapan) dan, bila ada daftar terbuka yang rapi, `fasilitas-diy.csv` dengan kolom `jenis,nama,kab_kota,kecamatan,kalurahan,latitude,longitude,kapasitas,sumber_url,tahun_data,keyakinan`. Koordinat **hanya bila tertulis di sumber**; jangan menebak lokasi dari nama. Kapasitas kosong bila tidak tertulis.

## W5 — Struktur Organisasi dan Lembaga Mitra (TANPA data pribadi)
**Tujuan:** peta kelembagaan yang diperlukan agar rekomendasi tindakan menyebut unit yang tepat.
**Bagian A — Muhammadiyah DIY:** Pimpinan Wilayah Muhammadiyah (PWM) DIY; **5 Pimpinan Daerah Muhammadiyah (PDM)** (Kulon Progo, Bantul, Gunungkidul, Sleman, Kota Yogyakarta); jumlah **Pimpinan Cabang (PCM)** per PDM dan **nama cabang** (biasanya sesuai kapanewon/kemantren) bila dipublikasikan; unit **MDMC** (Wilayah dan Daerah) serta Lembaga terkait (mis. Lazismu, RS PKU Muhammadiyah, AUM kesehatan/pendidikan) **sebagai lembaga**. Sumber: situs resmi Persyarikatan/PWM/PDM dan halaman publik lainnya. **Jangan** mengumpulkan nama pengurus atau kontak pribadi. Sistem SICARA butuh login — **jangan** mencoba mengaksesnya; cukup catat bahwa ekspor resmi harus saya minta dari pengelola.
**Bagian B — Instansi mitra:** BPBD DIY dan 5 BPBD kabupaten/kota, BPPTKG, BMKG (stasiun terkait DIY), BBWS Serayu-Opak, Basarnas (kantor SAR Yogyakarta), PMI (provinsi dan kab/kota), TNI/Polri (Kodim/Polres hanya sebagai instansi), Dinas Sosial, Dinas Kesehatan, Dukcapil, Forum PRB DIY dan kelembagaan serupa.
**Keluaran:** `kelembagaan-diy.csv` dengan kolom `tingkat,jenis_lembaga,nama_lembaga,kab_kota,alamat_kantor_publik,url_resmi,url_halaman_kontak,sumber_url,tanggal_akses,keyakinan,catatan` — **tanpa kolom telepon/email**. Tambahkan `kelembagaan-diy-kekurangan.md` berisi apa yang **harus saya minta resmi** (mis. ekspor SICARA, daftar relawan terverifikasi).

## W6 — Sumber Data Resmi untuk Pemantauan Langsung (Live)
**Tujuan:** inventaris kanal data **resmi dan publik** yang dapat dipakai sistem untuk memantau kejadian di DIY secara berkala.
**Cakupan:** situs/umpan berita BPBD DIY dan 5 BPBD kab/kota (catatan: situasi sistem saya — BPBD Sleman dan Kota Yogyakarta belum punya umpan yang dapat dipakai; cari kanal resminya: situs, RSS/Atom, API, akun media sosial resmi, kanal Telegram/WhatsApp publik); BPPTKG (aktivitas Merapi, laporan berkala); PVMBG/MAGMA Indonesia; BMKG (peringatan dini cuaca/gempa/CAP untuk DIY, stasiun pengamatan); **tinggi muka air dan pos hujan** (BBWS Serayu-Opak, Kementerian PUPR, sistem peringatan dini banjir/lahar, portal data hidrologi); BNPB (data kejadian, InaRISK, geoportal); Open Data DIY; Jogja Smart Service/pusat informasi daerah; sirene/EWS Merapi.
**Keluaran:** `inventaris-sumber-live-diy.csv` dengan kolom `penyedia,nama_sumber,jenis_data,cakupan,url_utama,jenis_akses,perlu_api_key_atau_izin,lisensi_atau_syarat,frekuensi_pembaruan_teramati,format,tanggal_akses,status_akses,catatan` dengan: `jenis_akses` ∈ {web, RSS/Atom, REST API, ArcGIS/WFS, CAP XML, media sosial, tidak ada kanal}; `status_akses` ∈ {terbuka-terbaca, perlu-API-key, perlu-izin-resmi, diblokir-bot, tidak-ditemukan}. **Catat apa yang benar-benar Anda amati** (mis. "halaman memuat berita terbaru tanggal …"). **Jangan** mengarang URL umpan; bila sebuah umpan tidak ada, tulis `tidak-ditemukan`.
**Tambahan:** untuk setiap sumber yang `perlu-izin-resmi`, nyatakan **instansi yang harus dihubungi** dan **bentuk permohonan** (lihat W9-surat).

## W7 — Riwayat Kejadian Bencana DIY (untuk kalibrasi rasio dampak)
**Tujuan:** data historis kejadian bencana di 5 kabupaten/kota DIY, minimal **2010–2026**, untuk menghitung rasio khas DIY (mengungsi/terdampak, rumah rusak/terendam, korban/terdampak, dll.).
**Sumber kandidat:** DIBI/data bencana BNPB (verifikasi apakah masih ada dan cara unduhnya), laporan BPBD DIY dan kab/kota, laporan kajian pascabencana (mis. erupsi Merapi 2010, gempa 2006, Siklon Cempaka 2017, banjir/longsor tahunan), Badan Geologi/BPPTKG.
**Keluaran:** (a) `riwayat-bencana-diy.csv` **bila** ada data tabel terbuka yang bisa Anda baca langsung, dengan kolom persis: `tanggal,kabupaten,jenis,meninggal,hilang,luka,terdampak,mengungsi,kk,rumah_rusak_berat,rumah_rusak_sedang,rumah_rusak_ringan,rumah_terendam,sumber_url,keyakinan` (kosong bila tak ada; tanggal `YYYY-MM-DD`); (b) **langkah rinci cara saya mengunduh ekspor sendiri** bila tidak bisa Anda salin (menu, filter, format); (c) daftar **kejadian besar bersejarah** DIY dengan ringkasan dampak **hanya dari dokumen yang Anda kutip**. Jangan mengisi angka dari ingatan.

## W8 — Sampel Berita Kebencanaan DIY untuk Pelabelan Manusia
**Tujuan:** contoh judul berita sungguhan agar saya dapat memberi label benar/salah untuk mengukur filter berita.
**Keluaran:** `sampel-berita-diy.csv` dengan kolom `judul,penerbit,tanggal,url,kategori_usulan,alasan_singkat`. Kumpulkan **sekitar 150 judul** dari **2026** (sebarkan merata sepanjang tahun dan antar-kabupaten/kota) dengan **komposisi**: ±60% kejadian bencana alam nyata di DIY (banjir, longsor, gempa, angin kencang/pohon tumbang, erupsi/aktivitas Merapi, kekeringan, karhutla, gelombang/abrasi), ±40% **bukan kejadian** yang kerap lolos keliru (anggaran/penghargaan/seremonial, simulasi/pelatihan/bimbingan teknis, imbauan/prakiraan murni, metafora "banjir pujian", berita luar DIY yang menyebut kata DIY secara kebetulan, retrospektif/peringatan tahunan). `kategori_usulan` ∈ {`KEJADIAN_NYATA`, `PRAKIRAAN_IMBAUAN`, `PEMULIHAN_BANTUAN`, `SEREMONIAL_ANGGARAN`, `LATIHAN_SIMULASI`, `METAFORA`, `LUAR_DIY`, `LAIN`}; `alasan_singkat` ≤ 15 kata. **Hanya judul + metadata, jangan menyalin isi artikel.** Hanya terbitan media yang terbuka; jangan melewati paywall.

## W9 — Dasar Aturan DIY & Persyarikatan, dan Surat Permintaan Data
**Bagian A — peraturan:** daftar peraturan yang relevan dengan penanggulangan bencana di DIY (UU Penanggulangan Bencana, PP terkait, Perda/Pergub DIY tentang penanggulangan bencana dan BPBD, Perbup/Perwali kab/kota, regulasi mitigasi Merapi/tsunami/gempa, pedoman BNPB tentang kaji cepat dan klaster) **dan dokumen Persyarikatan yang publik** (mis. SK PP Muhammadiyah tentang kelembagaan, pedoman MDMC/LPB bila dipublikasikan). Per peraturan: jenis dan nomor, tahun, judul, penerbit, status (berlaku/dicabut), **URL ke teks resmi**, pasal-pasal paling relevan beserta **kutipan pendek (≤ 40 kata per pasal)** dan topik (kewenangan, koordinasi, pelaporan, pengungsian, standar pelayanan minimum). **Jangan menebak nomor/pasal**; bila tidak bisa memverifikasi teks resminya, tulis `TIDAK_TERVERIFIKASI`. Keluaran: `dasar-aturan-diy.csv` (`jenis,nomor,tahun,judul,penerbit,status,url,pasal,kutipan_pendek,topik,keyakinan`).
**Bagian B — surat permintaan data:** untuk setiap data yang **tidak ditemukan terbuka** (mis. RT per kalurahan, umpan BPBD Sleman/Kota Yogyakarta, TMA/pos hujan, ekspor SICARA, daftar barak resmi), tulis **templat surat permintaan data resmi** (Bahasa Indonesia formal): kop `[Nama Lembaga Pemohon]`, nomor `[…]`, hal, kepada `[Jabatan Instansi]`, dasar hukum keterbukaan informasi publik (sebut **UU Keterbukaan Informasi Publik** bila Anda dapat memverifikasi nomor dan tahunnya), rincian data yang diminta (kolom, tingkat wilayah, tahun, format), tujuan penggunaan (kesiapsiagaan dan respons bencana), jaminan penggunaan agregat tanpa data pribadi, `[tanda tangan Jabatan]`. **Gunakan placeholder `[…]`, jangan mengisi nama orang**. Satu templat per instansi sasaran, dalam `surat-permintaan-data.md`.

# VERIFIKASI MANDIRI (wajib sebelum menyerahkan tiap modul)
- **W1:** jumlah baris per kabupaten/kota vs jumlah kalurahan resmi; tidak ada kode ganda; semua `kk` ≤ `penduduk`; rasio penduduk/KK antara 1 dan 12 (di luar itu → daftar "perlu diperiksa"); total penduduk vs jangkar (tabel di atas); semua kapanewon/kemantren muncul; nama sesuai daftar induk.
- **Semua modul:** tiap tautan benar-benar dibuka (bukan ditebak); tidak ada angka tanpa jejak; tidak ada data pribadi; tidak ada kutipan panjang; status `DITEMUKAN/TURUNAN/TIDAK_DITEMUKAN` konsisten.
- Akhiri tiap modul dengan bagian **"Yang saya yakin"**, **"Yang tidak saya yakin"**, **"Yang tidak ditemukan"**, dan **"Langkah selanjutnya untuk Anda (pemilik)"**.

# URUTAN KELUARAN AKHIR (setelah semua modul, atau saat saya minta ringkasan)
1. **Tabel cakupan:** untuk tiap modul: status (selesai/sebagian/tidak ditemukan), jumlah baris, persentase terisi per kolom penting (khusus W1: % kalurahan dengan `rt`, `kk`, `rumah`).
2. **Daftar kesenjangan prioritas** (maks. 15 butir): data apa yang belum ada, kenapa, siapa yang harus dimintai, dan dampaknya bagi akurasi sistem.
3. **Peringatan kualitas:** angka yang meragukan, tahun data yang tidak seragam, konflik sumber.
4. **Cara memasang hasil ke proyek** (ulangi bagian di bawah dengan nama berkas yang benar-benar Anda hasilkan).

# BATASAN PERILAKU
- Bila tugas terlalu besar untuk satu jawaban, **kerjakan sebagian dan katakan apa yang belum**, jangan memadatkan atau mengarang untuk menyelesaikan.
- Jangan meminta saya data pribadi. Tanyakan hanya bila benar-benar terhambat (mis. perlu memilih satu sumber di antara dua yang bertentangan).
- Jangan menyatakan "sudah diverifikasi" tanpa menyebut **cara** verifikasinya.

=== AKHIR PROMPT ===

---

## Cara memasang hasil ke proyek (untuk Anda, setelah Claude selesai)

| Hasil dari Claude | Letakkan di | Perintah lanjutan |
|---|---|---|
| `paparan-diy*.csv` (semua blok digabung; baris judul hanya sekali) | `C:\Users\Admin\MDMC\data\exposure\input\` | `npm.cmd run exposure:build` (memvalidasi, menolak baris cacat dengan alasan, mencetak cakupan per provinsi) |
| `paparan-diy-jejak.csv`, semua `inventaris-*.md`, `kelembagaan-diy*.csv/.md`, `sumber-live` | `C:\Users\Admin\MDMC\data\diy-riset\` (folder baru; arsip bukti dan bahan kartu N26) | — |
| `riwayat-bencana-diy.csv` | `C:\Users\Admin\MDMC\data\calibration\dibi-export.csv` (ganti nama) | `npm.cmd run calibrate:impact` |
| `sampel-berita-diy.csv` | `data\diy-riset\` | beri label (kolom `kategori_usulan` Anda koreksi), lalu jadi bahan golden set |
| `dasar-aturan-diy.csv` | `data\diy-riset\` | bahan korpus aturan (status awal tetap **USULAN**; pengesahan hanya klik pimpinan) |
| `surat-permintaan-data.md` | `data\diy-riset\` | edit placeholder, tanda tangan dan kirim sendiri |

**Pemeriksaan wajib oleh Anda sebelum memasang:**
1. Buka 10 baris acak W1 dan cocokkan dengan dokumen sumbernya.
2. Pastikan file CSV berpengodean **UTF-8** dan memakai koma sebagai pemisah.
3. Pastikan tidak ada nama orang/nomor HP/email pribadi pada berkas mana pun (proyek melarangnya — `npm.cmd run audit:privacy` akan memeriksa).
4. Data **tidak boleh di-commit** bila lisensinya melarang redistribusi; periksa kolom `lisensi` di berkas jejak.

## Catatan jujur tentang apa yang bisa dan tidak bisa diharapkan

- **Paling mungkin berhasil:** inventaris sumber (W2, W3, W4, W6), kelembagaan publik (W5), daftar aturan (W9), sampel berita (W8).
- **Mungkin sebagian:** penduduk dan KK per kalurahan (W1) — sering ada di PDF "Dalam Angka" yang tabelnya sulit dibaca; periksa hasilnya dengan teliti.
- **Hampir pasti butuh permintaan resmi:** jumlah **RT** per kalurahan, umpan BPBD Sleman/Kota Yogyakarta, tinggi muka air/pos hujan, ekspor SICARA, daftar barak resmi dengan kapasitas. Surat permintaan dari W9 dibuat untuk itu.
- Claude **bisa salah membaca tabel PDF atau salah mengaitkan nama desa**; karena itu jejak sumber dan pemeriksaan acak Anda tidak boleh dilewati.
- Prompt ini tidak mengubah kode proyek. Setelah data terkumpul, langkah berikutnya adalah prompt **N26 "Pilot DIY"** (memuat data nyata, mengganti label SIMULASI, kalibrasi, dan penyempurnaan Live) — dapat dibuat bila Anda mau.
