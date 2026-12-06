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
- **Role Switcher Demo:** *Role Switcher* 1-klik di bilah atas dirancang khusus untuk mempercepat simulasi lintas peran saat presentasi. Pada tahap pilot produksi, *Role Switcher* wajib diganti dengan autentikasi pengguna resmi (SSO Muhammadiyah / akun terverifikasi per unit PDM/PWM/PP) dengan penegakan RBAC backend yang sama.
- **Dokumen Draf:** Seluruh keluaran DOCX dan PDF (SK Poskor, Surat Tugas, Rencana Operasi 36–72 jam, SITREP, dan Ringkasan Hari 2 halaman) diberi watermark **`"DRAF · SIMULASI"`** dan memerlukan penomoran surat serta tanda tangan resmi pimpinan sebelum berlaku.

---

## 6. Tiga Kebutuhan Utama untuk Pilot 3 Bulan MDMC DIY

Agar prototipe MDIS dapat naik kelas dari demo tervalidasi menjadi **Pilot Operasional 3 Bulan di DIY** (sebagai *Region Pack* acuan replikasi 38 PWM), dibutuhkan 3 prasyarat konkret:

1. **Ekspor Struktur Resmi PCM & PRM DIY dari SICARA** *(Bulan 1)* — Menggantikan pohon sampel simulasi dengan daftar resmi 5 PDM, seluruh PCM, dan PRM se-DIY.
2. **Impor Data Kapasitas Nyata 5 PDM DIY & Jaringan AUM** *(Bulan 1–2)* — Mengonversi status `unknown` pada PDM (terutama Gunungkidul & Kulon Progo) serta kapasitas 10 kompetensi relawan, ambulans, dapur umum, dan RS PKU/AUM menjadi data riil terverifikasi.
3. **Penetapan SK Parameter Pimpinan & 1 Latihan Gabungan DIY** *(Bulan 2–3)* — Pengesahan resmi ambang curah hujan Siaga, rasio kecukupan Kelas C/B/A, dan tabel parameter 7 jenis bencana oleh Pimpinan MDMC PP & PWM DIY, dilanjutkan validasi lapangan melalui 1 latihan gabungan lintas PDM.
