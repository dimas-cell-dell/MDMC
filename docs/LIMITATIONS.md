# Transparansi Keterbatasan & Peta Jalan Pilot — MDIS

Dokumen ini menjabarkan secara jujur dan terbuka seluruh batasan prototipe **MDIS v0.1 (Pilot DIY)** agar tidak terjadi salah tafsir operasional saat presentasi di hadapan Pimpinan MDMC PP maupun saat uji coba lapangan. Daftar ini selaras dengan seksi Transparansi Keterbatasan yang tampil langsung di antarmuka `/kesiapan-pilot`.

---

## 1. Model Bahaya Konseptual (Bukan Peta Bahaya Resmi)

- **Lahar Dingin (`mdis-lahar-0.1`) & Banjir Opak–Oyo:** Poligon bahaya dihitung menggunakan pendekatan *buffer* koridor sungai berbasis `@turf/turf` (mis. 150 m hulu hingga 300 m hilir pada Kali Gendol & Kali Boyong) dan secara eksplisit diberi atribut **`probability_validated = false`** serta label **`SIMULASI`**.
- **Batas Penggunaan:** Model ini **bukan** model hidrologi/lahar probabilistik dan **tidak menggantikan** peta kawasan rawan bencana resmi **BPPTKG/PVMBG**, **InaRISK BNPB**, maupun pemodelan sungai **BBWS Serayu Opak**.
- **Rencana Tahap Pilot/Produksi:** Mengintegrasikan *layer* GeoJSON/WMS resmi InaRISK, BPPTKG, dan BBWS serta memvalidasi kalibrasi dampak bersama tim teknis MDMC DIY.

---

## 2. Data Penduduk, Kapasitas, Personil, Kontak, & Rekening Bersifat `SIMULASI`

- **100% Data Fiktif & Privasi Terjaga:** Tidak ada nama orang nyata, nomor HP nyata, atau nomor rekening bank nyata di dalam repositori maupun basis data. Seluruh pejabat/pengurus ditulis dalam bentuk jabatan (mis. `"Ketua MDMC PWM DIY"`), seluruh relawan/warga diambil dari `data/fiktif/nama.csv`, nomor telepon memakai format `0800-SIMULASI-XXXX`, dan rekening Lazismu memakai label `SIMULASI`.
- **Pengecualian Standar Bersumber (`BERSUMBER`):** Hanya 3 standar kemanusiaan **Sphere 2018** pada modul kebutuhan yang berstatus `BERSUMBER` (air bersih `15 L/orang/hari`, ruang hunian `3,5 m²/orang`, dan jamban `1/20 orang`). Seluruh parameter profil 7 jenis bencana lainnya bersifat parameter demo yang memerlukan penetapan SK pimpinan.
- **Kejujuran Kapasitas `unknown`:** Sebagian unit PDM, PCM, PRM, dan aset AUM sengaja diberi status kapasitas `unknown`. Sistem **tidak pernah** menganggap `unknown` sebagai tersedia dan tidak pernah mengizinkan data `unknown` menurunkan Kelas Respons; penanda `"sebagian kapasitas tidak diketahui (n unit)"` selalu ditampilkan.
- **Batas Wilayah DIY (`offline_fallback`):** Paket wilayah DIY di `data/region/diy/` memuat GeoJSON lokal pendekatan berlabel `SIMULASI — Koordinat Pendekatan` agar berjalan 100% luring tanpa ketergantungan jaringan eksternal.

---

## 3. Pemisahan Mutlak Kewenangan Pemerintah vs. Internal MDMC

- **Status Internal vs. Status Resmi:** **Tingkat Siaga MDMC** dan **Kelas Respons MDMC (`C`/`B`/`A`)** selalu diberi lencana **`Internal MDMC (usulan)`** dan **bukan** pernyataan resmi BMKG, PVMBG, BNPB, atau BPBD.
- **Cakupan *Live Feed* Saat Ini:** Pada **Mode Pantau Live**, konektor resmi yang terhubung baru mencakup *feed* gempa publik BMKG (`autogempa.json` & `gempadirasakan.json` TEWS) dengan *cache* 5 menit dan *fallback* `"Cache Luring"`. Status aktivitas gunung api PVMBG (MAGMA Indonesia) dan status tanggap darurat BNPB/BPBD pada Mode Simulasi tetap diisi manual oleh operator manusia pada kolom terpisah **`Status Resmi`**.

---

## 4. Korpus Aturan & Pengesahan Demo (Bukan Pengesahan Resmi MDMC)

- **Korpus Referensi Ringkasan:** Berkas `data/aturan/korpus-referensi.json` berisi ringkasan rujukan pasal dari 8 dokumen tata kelola persyarikatan & kebencanaan (`PDB2019`, `ADART`, `QUPP2013`, `SK264`, `QORTOM`, `SE2013`, `PBMKG9`, `FIKIH`) berlabel *"Ringkasan rujukan demo — verifikasi terhadap naskah resmi PP Muhammadiyah"*.
- **Pengesahan Demo:** Klik tombol **`Sahkan (demo)`** oleh `pimpinan_pwm` atau `admin_pusat` hanya menguji mekanisme alur `USULAN` → `DISAHKAN` dan cek konflik tata urutan **SK PP 264/2012**, disertai spanduk `"Pengesahan demo, bukan pengesahan resmi MDMC"`. Penetapan aturan operasional nyata wajib mengunggah naskah PDF resmi bertanda tangan PP Muhammadiyah / LPB PP.
- **Ekstraksi AI Opsional:** Ekstraksi usulan aturan dari dokumen baru mendukung `GEMINI_API_KEY` atau `OPENAI_API_KEY` secara opsional dan otomatis jatuh ke preset terverifikasi **`Mode Luring (Siap Pakai)`** jika kunci API kosong atau laptop luring. Seluruh logika inti operasional (dampak, kebutuhan, Siaga, Kelas Respons, QRD, Dua Jalur) **100% deterministik tanpa LLM**.
- **Audit Lazismu:** Laporan publik harian Lazismu selalu mencantumkan status jujur **`"Diaudit LPPK: Belum"`** hingga proses audit keuangan resmi dilaksanakan.

---

## 5. Infrastruktur Basis Data & Keamanan Akses Prototipe

- **SQLite Lokal (`@libsql/client`):** Prototipe memakai berkas SQLite lokal `file:./data/mdis.db` (bebas kompilasi C++ di Windows) agar tangguh untuk laptop presentasi dan skenario sinyal putus. Untuk implementasi produksi nasional lintas **38 PWM** secara bersamaan, skema Drizzle ORM perlu dimigrasikan ke **PostgreSQL + PostGIS** dengan mekanisme replikasi/sinkronisasi luring perangkat lapangan.
- **Dua penyimpanan, satu keterbatasan di Vercel (N21-1):** dunia simulasi (`simDb`) dipisah dari data operasional Mode Live (`opsDb`: kejadian + linimasa, umpan balik berita, kandidat kamus, kesehatan sumber, penugasan verifikasi, cache BMKG, sinyal OSINT, log audit Live). Di komputer lokal `opsDb` berupa berkas `data/mdis-ops.db` yang tidak tersentuh `world/reset`/`db:reset`. Di Vercel, **tanpa `MDIS_OPS_DB_URL` (libSQL/Turso) `opsDb` hanya berada di direktori sementara dan riwayat dapat hilang saat instans didaur ulang** — antarmuka menampilkan spanduk jujur "Penyimpanan sementara — riwayat insiden dapat hilang" di `/sumber-data` dan di panel Live beranda. Laporan lapangan relawan dan pos komando berstatus `LIVE` masih disimpan bersama tabel mesin simulasi (`field_reports`, `command_posts`) di `simDb`, sehingga ikut hilang bila `simDb` dibuat ulang; pemisahannya dicatat sebagai utang (`docs/DEVIATIONS.md`, kartu `N21-1`). Cadangan/pemulihan `opsDb` tersedia lewat `npm.cmd run db:backup` / `db:restore`, tetapi cadangan berkala tetap tanggung jawab pengelola.
- **Role Switcher Demo (hanya Mode Simulasi sejak N21-2):** *Role Switcher* 1-klik di bilah atas dirancang khusus untuk mempercepat simulasi lintas peran saat presentasi dan **tidak lagi memberi akses tulis ke data Mode Live** (aksi tulis Live memerlukan sesi login nyata — lihat §8). Rute tata kelola/simulasi (`/aturan`, `/jalur`, SITREP, MEAL, Lazismu, posko, kontrol dunia, dll.) tetap berbasis peran demo karena hanya menulis data simulasi. Pada tahap pilot produksi, autentikasi lokal berbasis `scrypt` wajib diganti/ditambah SSO Muhammadiyah atau akun terverifikasi per unit PDM/PWM/PP dengan penegakan RBAC backend yang sama.
- **Dokumen Draf:** Seluruh keluaran DOCX dan PDF (SK Poskor, Surat Tugas, Rencana Operasi 36–72 jam, SITREP, dan Ringkasan Hari 2 halaman) diberi watermark **`"DRAF · SIMULASI"`** dan memerlukan penomoran surat serta tanda tangan resmi pimpinan sebelum berlaku.

---

## 6. Tiga Kebutuhan Utama untuk Pilot 3 Bulan MDMC DIY

Agar prototipe MDIS dapat naik kelas dari demo tervalidasi menjadi **Pilot Operasional 3 Bulan di DIY** (sebagai *Region Pack* acuan replikasi 38 PWM), dibutuhkan 3 prasyarat konkret:

1. **Ekspor Struktur Resmi PCM & PRM DIY dari SICARA** *(Bulan 1)* — Menggantikan pohon sampel simulasi dengan daftar resmi 5 PDM, seluruh PCM, dan PRM se-DIY.
2. **Impor Data Kapasitas Nyata 5 PDM DIY & Jaringan AUM** *(Bulan 1–2)* — Mengonversi status `unknown` pada PDM (terutama Gunungkidul & Kulon Progo) serta kapasitas 10 kompetensi relawan, ambulans, dapur umum, dan RS PKU/AUM menjadi data riil terverifikasi.
3. **Penetapan SK Parameter Pimpinan & 1 Latihan Gabungan DIY** *(Bulan 2–3)* — Pengesahan resmi ambang curah hujan Siaga, rasio kecukupan Kelas C/B/A, dan tabel parameter 7 jenis bencana oleh Pimpinan MDMC PP & PWM DIY, dilanjutkan validasi lapangan melalui 1 latihan gabungan lintas PDM.

---

## 7. Sumber Data Mode Live: Cakupan, Tingkat Kepercayaan, dan Sumber yang Tidak Tersedia (N20-4)

Seluruh sumber eksternal Mode Live didaftarkan di **satu registri** (`src/lib/live/sourceRegistry.ts`); halaman `/sumber-data`, whitelist media kredibel, dan adaptor feed membaca registri yang sama. Pemeriksaan ketersediaan dilakukan **satu kali pada 2026-12-13** dengan klien generik (`MDIS-MDMC/0.1 (DisasterNewsMonitor)`), tanpa API key, dengan menghormati `robots.txt`. Status situs dapat berubah kapan saja; sumber yang mati tampil sebagai *Offline/Backoff* di `/sumber-data`, dan aplikasi tetap berjalan dari cache terakhir.

**Cakupan saat ini:** 10 adaptor khusus (BMKG ×3, BNPB, PVMBG/MAGMA, Darwin VAAC, USGS, GDACS, ReliefWeb, Open-Meteo) + 22 feed berita/siaran pers aktif (8 lama + 14 baru: Harian Jogja, Radar Jogja, Liputan6, Okezone, Sindonews, Tempo, Kumparan, BPBD DIY/Kulon Progo/Bantul/Gunungkidul, Muhammadiyah, MDMC, Lazismu) + 16 kandidat `tidak_tersedia`.

**Tingkat kepercayaan (tidak ada yang naik ke Tier 1 dari berita):**
- Tier 1 hanya untuk adaptor terstruktur resmi (BMKG, BNPB, PVMBG, Darwin VAAC, USGS, GDACS, ReliefWeb). Siaran pers BPBD dan kanal Persyarikatan adalah teks bebas dari situs, sehingga **paling tinggi Tier 2** (Fast-Track media kredibel dengan syarat yang sama: skor, tanpa kata negatif, bukti dampak keras) dan tidak pernah menggantikan data resmi BNPB/BMKG.
- Media umum baru (Harian Jogja, Radar Jogja, Liputan6, Okezone, Sindonews, Kumparan) tetap **Tier 3 — Perlu Verifikasi** sampai terkonfirmasi ≥ 2 penerbit berbeda.
- Hanya judul, cuplikan singkat (≤ 500 karakter), tautan, dan metadata yang diambil; isi artikel penuh tidak pernah dibaca atau disimpan; atribusi penerbit selalu ditampilkan.

**Kandidat yang diperiksa dan TIDAK tersedia (tidak dipaksakan; perlindungan bot tidak dielakkan):**

| Sumber | Hasil pemeriksaan 2026-12-13 | Dampak / pengganti |
|---|---|---|
| Tribun Jogja | HTTP 403 pada beranda dan seluruh jalur feed | Artikelnya masih dapat masuk lewat agregator Google News |
| Kedaulatan Rakyat | `/feed` HTTP 404; `/rss` mengembalikan halaman HTML, bukan feed | — |
| detik.com / detikJogja | Host `rss.detik.com` gagal koneksi; jalur feed konvensional HTTP 404 | Tetap berstatus media kredibel bila muncul lewat Google News |
| Kompas.com (regional Jogja) | Jalur feed HTTP 404; tanpa tautan alternate RSS | Tetap berstatus media kredibel bila muncul lewat Google News |
| Suara.com | `/rss.xml` HTTP 200 tetapi isinya bukan feed | — |
| Merdeka.com | `/feed/` HTTP 404 | — |
| Republika | HTTP 403 pada beranda dan `robots.txt` | Tetap berstatus media kredibel bila muncul lewat Google News |
| BNPB (situs web: siaran pers) | HTTP 403 | Data kejadian resmi tetap lewat adaptor `bnpb_geoportal` (ArcGIS) |
| BPBD Sleman | HTTP 403 pada beranda dan `robots.txt` | — |
| BPBD Kota Yogyakarta | Beranda dan `robots.txt` HTTP 200, tetapi seluruh jalur feed konvensional menjawab HTTP 500 | — |
| BPPTKG (aktivitas Merapi) | Gagal koneksi | Status gunung api tetap lewat adaptor `pvmbg_magma` |
| BMKG (situs web: berita/siaran pers) | HTTP 403 pada beranda dan `robots.txt` | Peringatan dini/CAP tetap lewat `bmkg_nowcast` (indeks CAP nasional terverifikasi HTTP 200) |
| Basarnas | Jalur feed HTTP 404; tanpa tautan alternate RSS | — |
| KLHK SiPongi (karhutla/hotspot) | Gagal koneksi; tidak ada API tanpa kunci yang terverifikasi | — |
| Suara Muhammadiyah | Jalur feed HTTP 404 | — |
| PetaBencana.id | Tidak ada feed RSS/Atom valid (jalur feed menjawab HTTP 200 berisi halaman HTML); cakupan wilayah dan izin penggunaan API belum terverifikasi | Dapat ditinjau ulang bila izin dan cakupan terverifikasi |

**Keterbatasan yang harus dipahami pengguna:**
- **"Tidak ada berita baru" bukan "tidak ada bencana."** Feed BPBD kabupaten jarang diperbarui (saat diperiksa: Bantul terbaru 2026-10-19, Kulon Progo 2026-12-01, Gunungkidul 2026-12-02, BPBD DIY 2026-12-11), dan BPBD Sleman serta Kota Yogyakarta tidak tersedia. Pemantau mutu sumber (N20-5) memakai ambang "diam wajar" per sumber agar feed yang memang jarang terbit tidak memicu alarm palsu.
- Situs kecil diambil dengan interval sopan (media 5 menit, BPBD/Persyarikatan 10 menit) dan satu permintaan per interval; batas konkurensi 8 feed bersamaan, timeout 6 detik, *backoff* 120→300→600 detik.
- Sampel feed pada `data/fixtures/feeds/` adalah **fixture sintetis** yang meniru struktur feed nyata (isi ditulis ulang, tanpa nama orang nyata dan bukan tangkapan berhak cipta); keluaran sebenarnya dari situs dapat berbeda.
- Kueri Google News yang dipersempit (N20-2) belum divalidasi ke jaringan nyata; Google News pernah membalas HTTP 429 sehingga adaptor menahan laju dan *backoff*.

**Pemantau kesehatan dan mutu sumber (N20-5) — apa yang dipantau dan apa yang tidak:**
- **Pemantau hanya berjalan selama polling Live berjalan.** Satu siklus pencatatan per siklus eksternal agregator (≈ tiap 60 detik) selama ada klien yang memicu Live; tanpa klien tidak ada siklus, jadi "tidak ada data > 24 jam" tidak terdeteksi saat tidak ada yang membuka aplikasi, dan hitungan 7 hari hanya mencakup butir yang terlihat selama aplikasi aktif. Keadaan tersimpan di DB utama pada satu proses server (belum untuk beberapa proses yang menulis bersamaan; penyimpanan operasional menyusul di N21-1).
- **"Tanpa data baru" berarti umur butir feed terbaru, bukan "tidak ada bencana".** Peringatan hanya untuk feed (bukan adaptor resmi) yang menjawab normal tetapi butir terbarunya lebih tua daripada ambang "sepi yang wajar" sumber itu; feed tanpa tanggal terbit yang terbaca tidak pernah memicunya.
- **Ambang "sepi yang wajar" per sumber adalah penilaian, bukan pengukuran.** Bukti nyata hanya ada untuk 14 feed baru (tanggal butir terbaru saat diperiksa 2026-12-13); delapan feed lama adalah taksiran konservatif. Feed BPBD kabupaten yang jarang terbit tetap dapat memicu peringatan (ambang Kulon Progo 144 jam, Gunungkidul 408, Bantul 696, MDMC PP 480; saat diperiksa, butir terbaru Kulon Progo 2026-12-01 dan Bantul 2026-10-19). Ambang perlu dikalibrasi dari data operasional.
- **Presisi hanya dari umpan balik manusia dan baru bermakna dari ≥ 10 insiden yang dinilai (ambang < 0,8).** Hanya insiden dari feed yang tercatat di ledger yang dapat diatribusikan ke sumbernya; satu alasan menolak dari peran mana pun menandai insiden "salah" (selaras penolakan otomatis N20-3). Presisi bukan recall: berita bencana yang terlewat tidak terhitung.
- **Hitungan butir memakai hasil PERTAMA tiap butir.** Butir yang saat pertama terlihat `usang` atau `ditolak` tidak dihitung ulang walau gerbang kemudian berubah; ledger dipangkas pada 35 hari.
- **Jeda otomatis sengaja konservatif, hanya untuk feed, dan hanya dicabut manual.** Syaratnya: ≥ 10 kegagalan beruntun (dihitung per percobaan jaringan, bukan per siklus), ≥ 6 jam sejak kegagalan pertama, tanpa sukses dalam 6 jam, dan sumber lain tampak hidup (≤ 15 menit) — pada jaringan lokal yang mati total tidak ada yang dijeda dan tidak ada peringatan "tidak terjangkau". Adaptor resmi (BMKG, BNPB, PVMBG, dan lain-lain) tidak pernah dijeda otomatis. Feed yang dijeda (mis. Google News bila terus membalas HTTP 429) tidak diambil sampai `admin_pusat` mengaktifkannya kembali dari `/sumber-data`; nilai ambang jeda adalah bawaan, bukan hasil kalibrasi.

**Mutu filter "hanya bencana alam" pada umpan nyata (N20-6) — apa yang boleh dan tidak boleh disimpulkan:**
- **100% presisi/recall pada golden set (288 butir) adalah angka dalam-sampel**, penjaga regresi, bukan akurasi produksi: himpunan yang sama dipakai menyetel filter. Sebelum fase N20 angkanya 82,9% / 70,1% (`docs/AUDIT-FILTER-BERITA.md` §3 dan §10).
- **Uji luar-sampel (satu tangkapan 22 umpan aktif, 2026-12-13, tinjauan manual satu peninjau — bukan label independen):** presisi pin ±98% (1 salah jelas + 4 pinggiran dari 47 pin; ≥ 89% bila pinggiran dihitung salah; sebelum perbaikan ±83–85%) dan ±5–8 laporan kejadian nyata masih tertolak dari 134 butir yang ditolak (recall kasar ±80–90%). Hasil ini sebagian dalam-sampel karena perbaikan digerakkan oleh tangkapan yang sama.
- **Kelas yang sengaja belum ditangani:** judul nominal tanpa kata kerja ("Banjir bandang di …") ditolak demi mencegah banjir agenda/imbauan; "\<gunung\> berpotensi meletus" dapat lolos karena "meletus" dihitung kata kerja kejadian; judul yang hanya menyebut desa/dusun tanpa kabupaten ditolak (lokasi tidak dikenal); laporan tindak lanjut/pascabencana (kesaksian, pembersihan material) adalah kasus abu-abu; singkatan "Loteng" tidak dikenali (juga berarti "ruang atap"); Bekasi dan Depok dipetakan ke "DKI Jakarta & Jabodetabek", bukan Jawa Barat.
- **Kelas kebocoran baru akan terus muncul** pada umpan nyata. Jalurnya manusia, bukan otomatis: tombol "Bukan Bencana Alam" → kandidat kamus berstatus `USULAN` → pengesahan oleh `admin_pusat`/`pimpinan_pwm`, atau `npm.cmd run audit:news -- --export-feedback` → butir golden baru yang ditulis ulang. Tidak ada pembelajaran otomatis.
- **Filter hanya membaca judul dan cuplikan bahasa Indonesia, tanpa AI;** lapis Gemini opsional tidak diukur dan tidak dipakai agar angka di atas dapat direproduksi tanpa jaringan.

---

## 8. Login & Sesi Mode Live: Keterbatasan yang Diketahui (N21-2)

Login lokal ini adalah **lapisan akses prototipe-siap-pilot**, bukan sistem identitas produksi. Yang belum ada atau perlu dipahami:

- **Belum ada uji penetrasi (pen-test) independen.** Pagar yang ada (hash `scrypt`, cookie bertanda tangan `HttpOnly; SameSite=Lax`, pembatasan percobaan, kunci akun, sesi dicabut di server saat keluar/penonaktifan) diuji otomatis, tetapi belum ditinjau pihak ketiga. Jangan menyebutnya "aman" tanpa tinjauan tersebut.
- **Pembatasan percobaan masuk dihitung per klien berdasarkan `X-Forwarded-For`.** Di belakang proksi tepercaya (Vercel) ini benar; bila aplikasi dibuka **langsung** ke internet tanpa proksi, header itu dapat dipalsukan penyerang sehingga batas per klien dapat dihindari. Kunci per akun (5 kali gagal ⇒ 15 menit) tetap berlaku. Pembacaan–penulisan tabel `login_attempts` tidak atomik (di bawah beban sangat tinggi hitungan bisa sedikit meleset).
- **Tidak ada token CSRF.** Perlindungan bergantung pada `SameSite=Lax` dan wajibnya `content-type: application/json` pada rute tulis. Cukup untuk peramban modern, bukan pertahanan berlapis penuh.
- **Rahasia penanda tangan sesi (`MDIS_SESSION_SECRET`) wajib diatur di produksi.** Tanpa itu login menjawab `503 AUTH_NOT_CONFIGURED`. Di luar produksi, rahasia acak sementara dipakai per proses sehingga seluruh sesi hilang saat server dimulai ulang. Memutar rahasia membatalkan semua sesi aktif.
- **Cakupan penegakan:** hanya rute tulis **Mode Live** yang menuntut sesi. Rute tata kelola/simulasi tetap memakai peran demo (ia hanya menulis data simulasi). Sinyal OSINT dapat dicatat oleh peran login mana pun dan statusnya ditentukan klien — tidak diperketat pada fase ini.
- **Belum ada antarmuka manajemen akun** (hanya API `api/v1/auth/users` dan perintah `auth:create-user`); tidak ada pemulihan kata sandi mandiri (admin menyetel ulang), tidak ada otentikasi dua faktor, dan tidak ada penautan ke daftar anggota Persyarikatan. Akun uji fiktif (`*@mdmc.test`) hanya untuk demo lokal.
- **Audit login ditulis ke log audit Live berantai hash** (lihat bagian 9); batasan rantai itu dijelaskan di sana.
- **Penilaian dampak privasi (DPIA) dan kajian hukum pelindungan data pribadi belum dilakukan** — butuh peninjau hukum/privasi, bukan hanya pengujian perangkat lunak.

---

## 9. Audit berantai & pelindungan data pribadi (N21-3)

- **Rantai hash bersifat tamper-*evident*, bukan tamper-*proof*.** Hash memakai SHA-256 polos (tanpa kunci). Penyerang yang menulis langsung ke berkas SQLite dan menghitung ulang seluruh rantai dapat memalsukan log; pemeriksaan hanya mendeteksi perubahan yang tidak disertai penghitungan ulang.
- **Pemotongan ekor rantai hanya terdeteksi bila `headHash` dicatat di luar aplikasi** (opsi `--expect-head`). Tanpa jangkar eksternal, menghapus baris-baris terakhir tidak terlihat.
- **Baris audit lama tanpa hash** (sebelum N21-3) tidak disegel ulang; dilaporkan sebagai `legacyUnchainedRows`.
- **Cakupan audit:** seluruh rute tulis Mode Live. Tata kelola Simulasi (pengesahan aturan, koordinasi, instruksi) memakai log audit simulasi, bukan rantai ini.
- **Kegagalan audit membuat permintaan gagal setelah aksi dijalankan** (fail-closed-after-action); aksi tidak dibatalkan otomatis.
- **Retensi dijalankan manual/terjadwal** (`npm.cmd run retention:run`); tidak ada penjadwal bawaan. Laporan lapangan `LIVE` tidak punya cap waktu asli, sehingga retensinya hanya informatif dan penghapusan dilakukan manual (permintaan hapus subjek).
- **Pencocokan subjek data berdasarkan nama/kontak persis**; dua orang bernama sama sama-sama tercakup. Selalu jalankan `dryRun` dahulu.
- **Cadangan (`db:backup`) berisi data pribadi** (nama pengguna, penugasan). Simpan dan hapus seperlunya; ia tidak ikut dianonimkan oleh retensi.
- **Linimasa lama dapat masih memuat nama petugas** (baris dibuat sebelum N21-3) sampai retensi/penghapusan subjek dijalankan; baris baru hanya menyebut unit.
- **Pengaburan lokasi** (`coarsenPoint`) disiapkan, tetapi belum dipakai karena belum ada lokasi relawan yang disimpan.
- **Halaman `/privasi` berstatus draf**; tidak mengutip pasal. Uji penetrasi independen, DPIA, dan tinjauan hukum belum dilakukan.

---

## 10. Notifikasi relawan (N21-4)

- **Tidak ada pesan sungguhan yang pernah dikirim dari mesin pengembangan ini.** Mode bawaan `DRY_RUN`; adapter Web Push/Telegram/WhatsApp hanya diuji dengan tiruan. Pengiriman nyata (VAPID, token bot, WhatsApp Business) **belum diverifikasi** terhadap layanan sebenarnya dan butuh kredensial di env serta uji manual oleh pemilik.
- **Web Push**: service worker `/field-sw.js` didaftarkan pada cakupan `/` (bukan hanya `/field`) dan perilaku di peramban/iOS belum diuji manual. Notifikasi hanya tampil bila izin peramban diberikan.
- **Pemindaian eskalasi merah tidak berjalan sendiri**: ia dijalankan oleh `POST /api/v1/notifications/run` atau `npm.cmd run notify:run` (jadwalkan sendiri, mis. tiap 5 menit). Tidak ada penjadwal bawaan.
- **Pencocokan unit penerima berdasarkan teks label** (`TRC MDMC PDM Bantul` ≈ `MDMC PDM Bantul`, tanpa peka huruf besar-kecil). Pengguna menulis unit bertugasnya sendiri, sehingga ia bisa menerima Koordinasi unit lain; isi pesan sengaja tanpa data pribadi untuk membatasi dampaknya. Tingkat organisasi (PCM/PRM) diambil dari peran sesi, bukan dari klien.
- **Pesan yang ditahan karena belum setuju tidak dikirim ulang otomatis** setelah persetujuan diberikan; pemicu berikutnya membuat pesan baru.
- **Penerima tanpa akun (`rcp_…`) belum punya antarmuka pendaftaran**; saat ini pendaftaran lewat akun login. Persetujuan atas nama penerima (admin) belum tersedia di UI.
- **Pemicu Kelas Respons** hanya pada persetujuan pengerahan QRD Live yang menyertakan kelas; belum ada pemantau perubahan kelas otomatis di Mode Live.
- **Alamat kanal tidak ikut cadangan**: setelah `db:restore`, penerima harus mendaftar ulang (persetujuan tetap tersimpan).

## 11. Registri sumber daya mandiri (N21-5)

- **Hanya unit pemilik atau Pimpinan induk yang dapat mengubah** entri; `admin_pusat` dan unit MDMC induk/saudara tidak otomatis berhak (sengaja, agar angka berasal dari unit yang tahu kondisinya). Relawan hanya membaca.
- **Aset AUM tetap `unknown` di Mode Live**: belum ada registri aset AUM; hanya kapasitas unit organisasi yang dicakup.
- **Jenis `kendaraan`, `logistik`, `tenaga_medis` bersifat informasional**: tersimpan dan tampil, tetapi belum dipetakan ke kunci kapasitas mesin kebutuhan/QRD.
- **Mode Live memakai registri hanya bila dipanggil dengan `live`** (panel perintah insiden Live). Halaman `/qrd` dan `/kebutuhan` mandiri tetap memakai data seed Simulasi dan belum sadar-Live.
- **Pengingat bergantung pada penjadwalan `notify:run`** (tidak ada penjadwal bawaan) dan pada penerima yang telah menyetujui notifikasi; unit yang tidak punya penerima tidak mendapat pengingat.
- **Nilai tidak diverifikasi silang**: registri berisi pernyataan unit; "keyakinan" adalah isian pengisi, bukan hasil verifikasi.

## 12. Pemantauan dini hidrologi & cuaca (N22-1)

- **Sumber yang `tidak_tersedia` (probe 2026-12-13):** pos duga air / tinggi muka air BBWS Serayu-Opak (hanya halaman HTML dan PDF tabel harian di `sda.pu.go.id`; domain lain tidak ter-resolve), pos curah hujan PUPR, API BPPTKG (domain tidak ter-resolve), dan prakiraan BMKG per kelurahan (endpoint publik terbukti tetapi kode adm4 per DAS tidak diverifikasi). Tidak dikarang dan tidak di-scrape; bila feed resmi ditemukan kelak, tambahkan adaptor + fixture.
- **Angka adalah keluaran model, bukan pengamatan:** hujan = analisis model numerik Open-Meteo pada titik acuan hulu DAS (koordinat perkiraan, bukan lokasi pos); debit = model global GloFAS pada sel grid ±5 km. Model dapat meleset terutama pada sungai kecil lereng Merapi (Gendol, Boyong tidak dipantau debitnya). **Tidak ada ambang resmi** (`threshold*` = `null`); usulan internal memakai ambang hujan internal MDMC (20/40/80 mm/jam) dan hanya petunjuk dini.
- **Tren** memakai tiga pembacaan terakhir dan toleransi tetap (1 mm untuk hujan 3 jam, 0,2 m³/s untuk debit); toleransi belum dikalibrasi terhadap kejadian nyata.
- **Peringatan resmi** hanya dari BMKG CAP nowcast (disaring untuk DIY dengan pencocokan nama wilayah); peringatan non-BMKG (BPBD, PVMBG) tidak masuk kolom ini.
- **Tidak ada pemantauan latar belakang:** data diambil saat panel/rute dibuka (interval minimum 10 menit per sumber); tidak ada peringatan otomatis yang dikirim dari data ini (belum terhubung ke kotak keluar notifikasi).
- **Validasi:** diuji dengan fixture respons nyata dan fetch tiruan; ketepatan model terhadap kejadian banjir/lahar nyata belum dievaluasi.

## 13. Fase pascabencana (N22-2)

- **Bukan pengesahan resmi:** AAR, tindak lanjut, dan rencana rehabilitasi-rekonstruksi adalah catatan **Internal MDMC (usulan)**. Belum ada aturan `DISAHKAN` untuk keputusan pascabencana, sehingga panel dasar aturan menyatakan "Belum ada aturan yang disahkan - keputusan ini bersifat demo". Hasil ekspor berwatermark draf (`DRAF · SIMULASI` / `DRAF · LIVE`) dan tidak memakai nomor surat resmi.
- **Penanggung jawab = jabatan:** validasi hanya mengenali awalan jabatan/unit umum (Ketua, Koordinator, Tim, Unit, dll.); ini penyaring praktis, bukan jaminan bahwa teks bukan nama orang. Penanda "unit penerima pengingat" harus sama dengan label unit pada pendaftaran notifikasi.
- **Live tanpa SITREP tersimpan:** tabel `sitrep_reports` hanya ada pada Simulasi, sehingga arsip SITREP kosong di Mode Live. Arsip Live hanya memuat ruang kerja pascabencana (AAR/pemulihan) untuk insiden berstatus Selesai/Arsip.
- **Ringkasan Hari dan Tur tidak diubah:** tindak lanjut lewat tenggat tampil di `/arsip` dan lewat pengingat, bukan di Ringkasan Hari/Tur, agar angka tur tetap deterministik dan sidik jejak tidak berubah. Angka di halaman ini dihitung dari data ruang kerja, bukan dari `facts.ts`.
- **Biaya** adalah perkiraan input manusia (Simulasi: berlabel `SIMULASI`); tidak ada integrasi anggaran/Lazismu dan tidak ada nomor rekening yang disimpan.
- **Pengingat Live** hanya berjalan lewat `notify:run`/`POST notifications/run` (belum ada penjadwal) dan tetap DRY_RUN bawaan; pengiriman nyata belum diuji.

## 14. Mode Latihan tabletop (N22-3)

- **Kunci jawaban adalah kunci latihan**, bukan keputusan resmi: Kelas Respons dikunci Awas -> A, Siaga -> B, Waspada -> C berdasarkan tingkat siaga preset; ini belum diselaraskan dengan mesin Kelas Respons penuh (`evaluateResponseClass`) dan tidak disahkan aturan apa pun (panel dasar aturan menyatakan bersifat demo).
- **Skrip tetap 5 inject** (Kelas Respons, jalur komunikasi, Poskor/Posyan, QRD, laporan ke Pimpinan) dengan variasi terbatas (urutan opsi, jitter menit, lokasi benar); bukan simulasi keputusan terbuka dan tidak menilai isi teks bebas. Skor tidak memakai jam nyata: "kecepatan" berarti diputuskan sebelum inject berikutnya dirilis fasilitator.
- **Satu keputusan per inject** (tanpa koreksi); belum ada kontrol jeda otomatis/pemutar waktu seperti tur (fasilitator merilis inject manual).
- **Angka skenario** berasal dari catatan preset insiden (SIMULASI) dan tidak ditambahkan ke `facts.ts`; narasi latihan tidak masuk Tur 20 Bab.
- **Hasil latihan** disimpan di simDb dan terhapus saat reset dunia; tidak ada ekspor agregat lintas peserta.

## 15. Uji pengguna dan SUS (N22-4)

- **Bukan bukti kesiapan operasional:** SUS hanya mengukur persepsi kemudahan penggunaan oleh partisipan yang mengisi; sampel kecil, tugas tanpa kelompok pembanding, dan lingkungan simulasi membatasi validitas. Skor acuan 68 adalah rata-rata lintas sistem, bukan target MDIS.
- **Pengiriman anonim tanpa login:** siapa pun yang dapat membuka halaman dapat mengirim sesi (dibatasi 2000 baris dan validasi ketat); belum ada pembatas laju per perangkat (sengaja tidak menyimpan IP/perangkat demi anonimitas), sehingga data dapat dicemari pengiriman palsu. Gunakan untuk sesi terfasilitasi.
- **Pencatat waktu berjalan di peramban** (jam klien) dan tidak memeriksa apakah tugas benar-benar dikerjakan; keberhasilan adalah penilaian diri partisipan/fasilitator.
- **Tugas** t2 dan t4 membutuhkan akun uji Mode Live; halaman tidak memverifikasi tugas dilakukan.
## 16. Briefing Pagi & Tanya Data (N23-1)

- **Parser aturan, bukan pemahaman bahasa bebas:** Tanya Data mencocokkan kata kunci berbobot pada 15 templat; kalimat yang kompleks, bernegasi, atau campuran beberapa pertanyaan dapat salah dipetakan atau ditolak. Penolakan selalu jujur, tetapi cakupannya sempit. Tidak ada adaptor LLM yang terpasang; flag `MDIS_ASK_LLM=on` hanya membuka titik sambung (jawaban wajib bersumber).
- **Mode Live membaca data tersimpan:** briefing tidak memanggil jaringan; hidrologi hanya dari pembacaan yang sudah disimpan oleh Pemantauan Dini (lebih tua dari 6 jam tidak disajikan sebagai terkini), Status Resmi hanya dari kolom resmi pada insiden Live (peringatan BMKG terbaru ada di Pemantauan Dini). Kesehatan sumber hanya ada bila pemantau sumber pernah berjalan.
- **Belum ada di Live:** hoaks (tidak ada penyimpanan hoaks Live), Kelas Respons, perkiraan terdampak/pengungsi, kebutuhan, dan donasi; bagian itu ditahan atau dijawab "belum tersedia".
- **Indeks risiko wilayah (Simulasi)** berasal dari mesin Siaga model konseptual berlabel `SIMULASI`, bukan peta bahaya resmi. Peringkat Live hanya dari curah hujan 1 jam hasil analisis model (bukan pos hujan).
- **Dengarkan** bergantung pada suara id-ID di perangkat; tanpa suara hanya subtitel.

## 17. Rapat Harian (N23-2)

- **Ekstraksi berbasis aturan dan kamus, bukan pemahaman bahasa bebas:** kalimat majemuk, bernegasi, atau tanpa penanda (diputuskan/disepakati, jabatan + kata kerja, diteruskan/dikoordinasikan) dapat terlewat atau salah pilah. Kalimat yang tidak dijadikan butir selalu ditampilkan beserta alasannya; peninjau manusia tetap wajib memeriksa sebelum menekan Sahkan.
- **Penjaga nama orang adalah heuristik:** sapaan/gelar (Pak, Bu, Bapak, Ibu, Dr, Prof) dan kata berhuruf kapital di luar kamus organisasi pada frasa jabatan dibuang. Nama pribadi yang menyerupai kata organisasi/wilayah tidak terdeteksi; jangan mengetik nama orang pada notulen.
- **Tenggat relatif** dibaca terhadap jam dunia (Simulasi) atau jam server WIB (Live); frasa tenggat yang tidak dikenal menghasilkan "belum disebut" (bukan tebakan). Tidak ada penanggalan Hijriah.
- **Teks mentah rapat tidak disimpan** (hanya sidik dan jumlah karakter); butir yang sudah diekstraksi tidak dapat disunting di antarmuka (ulangi ekstraksi dengan teks yang diperbaiki; rapat baru dibuat bila teks berbeda).
- **Koordinasi Live hanya dicatat pada butir** (kolom "dikirim sebagai Koordinasi"); pengiriman nyata hanya lewat pengingat kotak keluar (DRY_RUN bawaan, butuh persetujuan penerima, label unit harus sama persis dengan registri kanal). Pada Simulasi pengiriman memakai mesin jalur Koordinasi dan mencatat baris koordinasi simulasi.
- **Dikte** bergantung pada Web Speech API peramban (umumnya Chrome/Edge, sering memerlukan internet); tanpa dukungan tombol dikte tidak ditampilkan. Audio tidak pernah direkam atau dikirim oleh aplikasi ini.
- **Tidak ada pemilihan peran jabatan nyata:** pada Simulasi peran demo; pada Live peran akun yang masuk. Pengesahan tetap "demo, bukan pengesahan resmi MDMC".

## 18. Laporan Warga (N23-3)

- **Tidak ada penjamin kebenaran laporan:** semua laporan `Belum diverifikasi`. Pengklasteran memakai kesamaan jenis bahaya, jarak (<= 1,5 km) dan waktu (<= 3 jam); laporan massal terkoordinasi dari banyak perangkat dapat memicu ground check palsu. Ambang >= 3 perangkat dan pembatas 5 laporan/jam adalah heuristik anti-spam, bukan jaminan. Identitas perangkat hanya identifier acak di localStorage (hilang bila data peramban dihapus); tidak ada CAPTCHA.
- **Ground check Simulasi hanya usulan** karena penugasan N17 (`verification_assignments`) hanya ada di basis data operasional (Live); pada Simulasi klaster menampilkan usulan berlabel SIMULASI.
- **Pemilih lokasi di peta tidak disediakan:** lokasi diisi lewat nama tempat dan/atau GPS perangkat opsional (dibulatkan ~10 m). Klaster tanpa koordinat hanya cocok pada nama tempat yang sama setelah normalisasi.
- **Foto:** hanya JPEG hasil pengecilan di klien (<= 150 KB); metadata EXIF/GPS tidak pernah disimpan, bahkan dengan persetujuan (lebih ketat dari spesifikasi). Di server, JPEG dibersihkan sekali lagi; deteksi wajah/konten tidak dilakukan, sehingga peringatan "jangan memotret wajah orang" hanya imbauan. Foto Simulasi bukan foto nyata.
- **Dikte** bergantung pada Web Speech API peramban (sering memerlukan internet); tanpa dukungan hanya ketik.
- **Antrean luring** terbatas 20 laporan di localStorage; laporan ditolak server (4xx) dibuang dari antrean; kuota penyimpanan penuh dapat menggagalkan penyimpanan antrean.
- **Retensi:** laporan Live lebih tua dari `MDIS_RETENTION_FIELD_REPORT_DAYS` dianonimkan (kontak, foto, uraian, sidik perangkat) lewat `npm run retention:run`; belum ada penjadwal otomatis.

## 19. Pemandu Modul (N23-4)

- **Palet Perintah hanya membuka halaman:** tidak mengeksekusi aksi tulis. Pembatasan peran memakai daftar izin yang sama dengan guard backend, tetapi daftar perintah adalah registri statis (`src/lib/guide/registry.ts`); perintah baru harus ditambahkan manual. Pencarian fuzzy berbasis token/awalan/subsekuens sederhana (bukan pemahaman bahasa); salah ketik berat tidak ditoleransi.
- **Tanya Data di palet** memakai parser maksud yang sama dengan Briefing (aturan baku); pertanyaan di luar templat dijawab "belum dapat dijawab" beserta saran.
- **Deteksi misi:** sinyal "kunjungan" hanya mencatat jalur halaman di localStorage perangkat ini (hilang bila data peramban dihapus). Sinyal keadaan nyata hanya empat: rapat diekstrak, butir rapat disahkan, laporan warga terkirim, Koordinasi terkirim (Koordinasi hanya terdeteksi di Simulasi; di Live "hanya manual"). Misi tidak dapat mendeteksi interaksi dalam halaman (mis. membuka drawer, What-If); misi dirumuskan pada tingkat halaman/keadaan.
- **Cerita Modul** hanya di Mode Simulasi (iframe `tourStage=1` memaksa Simulasi) dan tidak mengubah jam dunia atau keadaan (hanya menyorot, menggulir, dan bertanya baca-saja). Skrip memakai selector `data-testid` yang dijaga tes statis; perubahan UI modul yang menghapus selector akan membuat tes gagal. Durasi 60-90 detik adalah total jeda skrip pada kecepatan 1x (waktu muat modul tidak dihitung).
- **Palet dan Misi tidak ikut Tur 20 Bab:** tidak dimuat pada rute `/tur` dan iframe panggung tur.

## 20. Uji Hari Penuh (N24-1)

- Langkah berita Live memakai muatan peta tiruan (bukan umpan RSS hidup) dan gerbang saringan atas fixture golden set; adaptor berita sisi server tidak diuji ujung-ke-ujung tanpa jaringan.
- Pengiriman notifikasi nyata (Telegram/WhatsApp/email) tidak pernah diuji: hanya mode DRY_RUN dan kotak keluar.

## 21. Audit mutu (N24-2)

- **CSP hanya sebagian** (`frame-ancestors`, `object-src`, `base-uri`, `form-action`); tidak ada `script-src`/`style-src` karena skrip inline Next.js tanpa nonce. XSS tetap bergantung pada escape React dan tidak adanya `dangerouslySetInnerHTML` atas masukan pengguna.
- **Penjaga laju per proses dalam memori:** hilang saat server dihidupkan ulang, tidak dibagi antarinstans, dan di balik proksi tanpa `x-forwarded-for` semua klien berbagi satu ember. Hanya 3 rute tulis publik yang dijaga; rute `login` memiliki penguncian akun dan `RATE_LIMITED` sendiri (N21).
- **17 rute lama tanpa zod** (validasi manual `typeof`), tidak ada batas ukuran badan global di luar bawaan Next.js.
- **Pemindai privasi berbasis pola:** tidak menangkap nama orang nyata tanpa honorifik, nomor tanpa pola umum, atau data dalam gambar/PDF biner. Hasil 0 temuan berarti "tidak ada pola yang dikenali", bukan jaminan.
- **Audit axe** hanya `serious`/`critical` pada 28 rute desktop dan 10 rute ponsel; `moderate`/`minor` belum diaudit. Target sentuh Navbar 28 px (< 44 px). Modul di dalam iframe tur diaudit lewat rute modulnya, bukan di dalam bingkai.
- **Luring:** diuji dengan memutus permintaan non-lokal; Wi-Fi tanpa internet (`navigator.onLine = true`) dapat memicu kaskade tile peta radar pada tema non-`dark`.
- **Teks lencana Awas hitam** (bukan putih) demi kontras 5,25:1; tampilan berbeda dari praktik umum peta peringatan.- **Audit axe bergantung data:** hanya keadaan dunia/rute yang dirender saat uji yang terukur (mis. lencana gunung api aktif baru tampak pada putaran penuh). Status/warna yang hanya muncul pada data tertentu dapat lolos sampai dijumpai; perbaikan pola (oranye/zamrud/langit + teks putih) sudah dilakukan pada komponen yang diketahui.

## 22. Utang yang dibawa setelah Master Run N19-N24

- **Fakta & PDF:** literal cadangan pada `getWorldOperationalFacts` (`?? 0`, rasio, `sitrepNumber ?? 1`, gempa) dan angka kebijakan di templat PDF belum seluruhnya turunan `facts.ts`.
- **Notifikasi:** pengiriman nyata (Telegram/WhatsApp/Web Push) tidak pernah diuji; tidak ada penjadwal untuk `notify:run`; hidrologi belum tersambung ke notifikasi.
- **Berita/sumber:** Google News HTTP 429 dan kueri sempit belum divalidasi ke jaringan nyata; peringatan dini resmi yang sudah lewat tanggalnya masih diterima sebagai `PEMANTAUAN_LANJUTAN`; pemantau sumber hanya berjalan selama polling Live; Briefing Live tidak memuat semua sumber; tidak ada adaptor LLM (hanya preset luring terverifikasi).
- **Peta/UI:** kaskade tile peta radar saat Wi-Fi tanpa internet pada tema non-`dark`; target sentuh Navbar 28 px; axe `moderate`/`minor` belum diaudit; `FilterReviewPanel` belum dimuat malas.
- **Data/peran:** `field_reports`/`command_posts` Live masih di simDb; `ROLE_DEFAULT_ORG_UNIT.medis_pku = pwm_diy`; tindak lanjut `N22-2`/`N23-2` belum masuk Ringkasan Hari/`facts.ts`; kiriman uji pengguna hanya dibatasi per-IP.
- **Rapat/pemandu:** pengiriman Live pada rapat hanya mencatat; Cerita Modul tidak mencakup panel bergerbang `sessionReady`; Misi tidak mendeteksi interaksi dalam halaman.
- **Tes:** klik tautan arsip pada beban penuh sesekali hilang (dikeraskan dengan ulang-klik; penyebab sisi produk belum terbukti).

## 23. Cakupan berita nasional (Track G / N25)

- **Layanan ArcGIS BNPB hilang:** `thematic/Kejadian_Bencana/FeatureServer/0` menjawab HTTP 200 berisi `{"error":{"code":404,"message":"Service not found"}}` (diukur N25-1). Sejak N25-2 itu dihitung kegagalan sumber (status `offline`), tetapi Mode Live belum memiliki sumber kejadian resmi terstruktur pengganti; tidak ada URL pengganti yang dikarang. Impor manual laporan resmi disiapkan pada N25-10.
- **Gelombang kueri belum divalidasi ke jaringan nyata dalam tes** (tes tidak boleh memanggil jaringan). Jalankan `npm run audit:coverage` secara daring untuk snapshot "sesudah"; Google News tetap membatasi sekitar 100 butir per kueri dan dapat menjawab HTTP 429 (backoff adaptor bekerja, cakupan turun sementara).
- **Klaster kejadian berbasis judul** (bahaya sama, <= 24 jam, provinsi sama atau belum diketahui, token lokasi bersama): dua kejadian terpisah di kabupaten yang sama dengan nama tempat sama dalam satu hari dapat tergabung; kejadian satu peristiwa yang dilaporkan dengan nama tempat berbeda dapat tidak tergabung (digabung hilir oleh `trustEngine` bila lokasinya spesifik). Longsor tidak pernah digabung ke banjir demi presisi.
- **Batas tampilan berita nasional** 80 per siklus (`MDIS_NEWS_MAX_NATIONAL`, maks. 500) dipilih adil per provinsi x bahaya; insiden lolos yang tertahan batas tidak tampil tetapi tetap dicatat `lolos` pada sumbernya.
- **Geocoding kabupaten/kelurahan (N25-3):** pin berita yang hanya menyebut kabupaten/kota adalah titik pusat wilayah (radius indikatif 3/5 km), bukan lokasi kejadian. Kejadian yang menyebut hanya nama kampung/dusun yang tidak ada pada daftar resmi tetap berpresisi provinsi atau ditolak lokasi. Nama kelurahan/desa yang ada di lebih dari satu kabupaten tidak dipakai menebak kabupaten. Data wilayah mengikuti rilis sumber (`docs/SUMBER-DATA-WILAYAH.md`); pemekaran sesudah rilis belum tercakup.
- **Ekstraksi angka dampak (N25-4):** hanya pola bahasa Indonesia yang dikenal (RT/RW/KK/jiwa/rumah dengan kelas/desa/kecamatan/korban/tinggi air/hektare/fasilitas). Angka yang dipisah ("3 di antaranya rusak berat"), angka dalam tabel gambar/PDF, dan satuan tak dikenal terlewat (recall luar-sampel di bawah angka golden). Nol/"nihil" tidak diekstrak. Kalimat prakiraan tidak menghasilkan angka. Angka media tetap `DILAPORKAN` (belum terverifikasi), tidak pernah `RESMI`.- **Penilaian dampak (N25-5):** angka dampak berita hanyalah yang tertulis di berita (DILAPORKAN, belum terverifikasi). Bila tidak ada angka, sistem menyatakan "Belum ada angka dampak"; tidak ada lagi estimasi kepadatan untuk berita. Nilai TURUNAN/MODEL memakai rasio asumsi (belum terkalibrasi sampai data paparan dan riwayat BNPB dipasok, N25-6) dan selalu berupa rentang berlabel.- **Data paparan dan kalibrasi (N25-6):** repositori tidak membawa data penduduk/KK/RT per kelurahan-desa maupun ekspor DIBI; tanpa keduanya turunan jiwa/KK/RT memakai konstanta ASUMSI (BELUM TERKALIBRASI). Dengan data paparan, rentang berasal dari kuartil kabupaten/kota (keyakinan rendah) atau rasio kelurahan yang disebut; "RT per kelurahan" jarang ada pada data nasional. Back-test kalibrasi dilaporkan apa adanya; sampel kecil (n < 30) nonaktif. Nilai 0 pada DIBI diperlakukan sebagai "tidak dilaporkan" (bias ke laporan lengkap). Kode wilayah desa harus berformat `NN.NN.NN.NNNN` dan mengikuti rilis gazetteer.- **Koreksi dan riwayat dampak (N25-7):** riwayat hanya ditulis saat penilaian berubah > 10% atau fase berganti, sehingga perubahan kecil beruntun tidak tercatat satu per satu; snapshot memuat angka pada saat ditulis (bukan arsip teks sumber). Koreksi koordinator berstatus Internal MDMC (usulan), bukan angka resmi, dan hanya berlaku pada insiden yang punya penilaian dampak berbasis laporan; koreksi pada insiden yang kemudian hilang dari umpan tetap tersimpan sampai retensi menghapus insiden. Angka `TURUNAN`/`MODEL` tidak dapat "disetujui", hanya dikoreksi dengan nilai atau ditolak.
- **Kartu tindakan MDMC (N25-8):** seluruh ambang pada `data/action-rules.json` adalah USULAN (ambang demo) dan belum ditinjau praktisi MDMC (lihat `docs/PANDUAN-TINJAUAN-AMBANG.md`); kartu hanya Koordinasi atau tugas internal, bukan Instruksi. Perintah "Masukkan ke kotak keluar" hanya mencatat draf `DRAF_DRY_RUN` (tidak ada pesan terkirim). Peringatan hidrologi model (N22-1) belum dialirkan ke rute kartu; hanya peringatan BMKG yang sudah tersimpan. Hitungan kebutuhan dasar memakai standar Sphere 2018 untuk air/hunian/jamban (BERSUMBER) dan asumsi berlabel untuk yang lain; jiwa pengungsi TURUNAN selalu ditandai sementara dan didahului kartu konfirmasi.
- **Panel Penilaian Dampak & Yang perlu dilakukan (N25-9):** baris `live_incidents` tidak menyimpan `ImpactAssessment`; pembacaan tersimpan (detail, kartu, Briefing) memulihkan penilaian dari snapshot bidang terbaru dan menerapkan ulang koreksi koordinator. Snapshot hanya memuat bidang berbasis RESMI/DILAPORKAN hasil fusi; kandidat mentah, konflik antar-sumber, dan riwayat fusi lengkap hanya ada pada penilaian segar dari siklus agregator (daftar/peta). Bidang TURUNAN/MODEL dihitung ulang dan ditandai BELUM TERKALIBRASI sampai data paparan dan kalibrasi riwayat BNPB dipasang pemilik. Kelas Respons dan kebutuhan dasar Live memakai angka berbasis laporan atau resmi saja; tanpa itu tampil "belum dapat dihitung" dan tidak menurunkan kelas. SITREP Live belum ada sebagai dokumen; hanya blok terpisah "Rekomendasi tindak lanjut" (berlabel LIVE, Internal MDMC usulan) pada halaman `/sitrep`; peringatan hidrologi model (N22-1) belum diumpankan ke kartu A7.
- **Impor laporan resmi BNPB/BPBD (N25-10):** ini jalur INPUT MANUAL (bukan umpan otomatis; `bnpb.go.id` menolak klien otomatis dan itu tidak dielakkan). Parser dibuat dan diuji terhadap tabel SINTETIS yang meniru bentuk laporan; bentuk tabel BNPB/BPBD asli dapat berbeda (kolom bernama lain, sel digabung secara tak terduga, satuan tak lazim) sehingga hasil ekstraksi WAJIB diperiksa manusia pada pratinjau sebelum disahkan. Angka desimal, satuan yang tidak cocok dengan kolomnya, dan baris tanpa kabupaten/kota tidak ditebak (diberi peringatan atau tidak diimpor). Baris yang disahkan menjadi bidang `RESMI` (basis data dampak, bukan Status Resmi); satu baris memuat satu bahaya utama (mis. "Banjir & Longsor" -> banjir) dan pengesahan bersifat final kecuali DICABUT oleh manusia berwenang (karena bidang RESMI tidak dapat dikoreksi dari panel dampak insiden). Pencocokan ke insiden memakai kabupaten/kota yang sama, keluarga bahaya sama, dan selisih waktu <= 7 hari; tanpa kecocokan dibuat insiden baru berpresisi kabupaten (titik = ibu kota dari gazetteer) dan wilayah yang tak dikenali gazetteer tidak dapat disahkan. Pengesahan memakai spanduk "Pengesahan demo, bukan pengesahan resmi MDMC".

- **Audit dan metode dampak (N25-11):** (1) Media bisa keliru, saling menyalin, atau memakai angka kasar; dua berita beralur sama bukan dua sumber independen, dan sistem tidak dapat memverifikasi kebenaran angka, hanya mencegah penjumlahan ganda. (2) Angka TURUNAN/MODEL adalah perkiraan berlabel, bukan data; sebelum data paparan dan kalibrasi DIBI dipasang semuanya BELUM TERKALIBRASI. (3) Cakupan bergantung pada umpan yang dipantau: kejadian yang tidak ditulis media pada saat umpan diambil tidak akan muncul; `audit:coverage` hanyalah potret satu waktu (E3/E4/E6 hanya 1-3 butir bercocok kata kunci, tanpa bukti butir itu kejadian yang dimaksud). (4) BNPB belum otomatis: ArcGIS BNPB mengembalikan 0 baris dan angka resmi hanya lewat impor manual yang disahkan manusia. (5) Golden set dampak (104 kalimat, 134 angka) dan golden filter (288 butir) dalam-sampel: 100% bukan perkiraan presisi/recall pada berita nyata, dan ukuran luar-sampel belum ada karena tidak ada korpus berlabel nyata di repositori. (6) Audit dampak memberi semua kalimat waktu terbit sama, sehingga perbedaan "sekarang" vs "puncak" tidak diukur di sana (diuji pada tes N25-5/N25-7). Lihat `docs/METODE-PENILAIAN-DAMPAK.md` §9.

- **Notifikasi pengerahan QRD per unit:** (1) notifikasi hanya muncul saat akun membuka `/kotak-masuk` (polling 30 detik di halaman itu); tidak ada push, email, atau WhatsApp ke perangkat, dan tidak ada lencana hitung di navbar. (2) Unit yang punya akun di data demo hanyalah unit bawaan peran; PCM/PRM pada pohon organisasi seperti PCM Pundong tidak punya akun demo sehingga penerusan ke sana hanya dapat dilihat dengan akun yang terikat ke unit itu (Live) atau lewat peran demo PCM Cangkringan/PRM Glagaharjo. (3) Pada pohon organisasi tidak ada unit MDMC di tingkat cabang/ranting (hanya Pimpinan PCM/PRM), sehingga "MDMC cabang/ranting" tidak ada; PCM/PRM dijangkau hanya lewat Jalur Pimpinan oleh tindakan manusia (aturan MDMC tidak menghubungi PCM/PRM langsung). (4) Penerusan Jalur Pimpinan berupa pemberitahuan, bukan Instruksi formal (`lane_instructions` dengan tenggat tanda terima tidak dipakai). (5) Notifikasi Simulasi dikosongkan saat world/reset; notifikasi Live tersimpan di opsDb dan mengikuti retensi opsDb. (6) Penerima ditentukan dari unit yang dikerahkan; unit AUM non-organisasi tanpa keterkaitan ke unit organisasi tidak menerima notifikasi.