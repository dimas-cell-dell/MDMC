# PROMPT FASE N26 (LAMPIRAN L6 / TRACK H): Integrasi Data Riset DIY ke Sistem · Jujur tentang Kualitas, Lisensi, dan Kesenjangan

> **Lampiran L6 dari Prompt Induk** `prompt_master_n19_n24_eksekusi_berkelanjutan.md` (lihat §15 di sana). Track G (N25) sudah `SELESAI` (commit `5efb6cd`) dan hasil riset data DIY (modul W1–W9 dari `prompt_riset_data_diy_untuk_claude.md`) sudah masuk repositori di `data/diy-riset/` (commit `1e7072e`). Berkas ini adalah **Track H**: satu prompt, satu kali jalan, **tanpa berhenti per kartu** (`N26-0` → `N26-11`). Aturan operasi (siklus kartu RED→GREEN→REFACTOR, V1/V2/V3, 1 kartu = 1 commit, buku besar, debugging 3 putaran → `DITUNDA`, kebersihan pekerjaan) **identik** dengan Prompt Induk §3–§4 dan `AGENTS.md`. Bila bertentangan dengan `AGENTS.md`, **`AGENTS.md` menang** (catat di `docs/DEVIATIONS.md`).

---

## 0. Cara Memakai (untuk Pemilik Proyek)

Buka **satu chat baru** di VS Code Claude pada folder `C:\Users\Admin\MDMC`, tempel:

> Baca `AGENTS.md`, `PROGRESS.md`, `docs/MASTER-LEDGER.md`, `prompt_master_n19_n24_eksekusi_berkelanjutan.md` §3–§4 dan §15, lalu `prompt_fase_n26_integrasi_data_riset_diy.md` sampai habis. Laksanakan **seluruh** kartu `N26-0` → `N26-11` berurutan tanpa berhenti di antara kartu. Bila terputus, saya akan mengetik `lanjut`; teruskan dari kartu pertama yang belum `SELESAI` di `docs/MASTER-LEDGER.md`.

**Yang harus Anda siapkan/putuskan secara terpisah (bukan tugas agen):** lihat §6 (daftar tindakan pemilik). Prompt ini **tidak** bergantung pada semuanya; kartu yang membutuhkan keputusan Anda berjalan dalam mode aman (default §5) dan menandai hasilnya `MENUNGGU PEMILIK`.

---

## 1. Latar Belakang: Apa yang Sudah Ada dan Apa yang Ditemukan (Bukti, Bukan Dugaan)

Hasil riset berada di `data/diy-riset/` (sudah di-commit) dan **sebagian sudah terpasang** oleh N25-6: `data/exposure/input/paparan-diy.csv` -> `data/exposure/exposure.json` (438 kalurahan, 0 ditolak). Pemeriksaan saya (membaca berkas riset + menjalankan `npm.cmd run exposure:build` + membaca kode) menemukan:

### 1.1 Isi data riset (ringkas, apa adanya)

| Berkas | Isi | Kualitas/peringatan dari berkas itu sendiri |
|---|---|---|
| `paparan-diy.csv` (+ per kab, + `paparan-diy-jejak*.csv`) | 438 kalurahan/kelurahan: `penduduk` & `kk` 100% (Dukcapil Smt II 2025; Kota Yogyakarta portal Pemkot 2025). `rt`/`rw`/`luas_km2` hanya **45/438** (Kota Yogyakarta, 2024). `rumah` **0/438**. | KK = Kartu Keluarga administratif (bukan rumah tangga survei). Kota Yogyakarta: penduduk 2025 tetapi KK 2024. Kulon Progo: baris JUMLAH Kapanewon Temon tidak cocok (25.199 vs 29.095), parsing Smt I 2026 ditolak peneliti. **Lisensi tidak dinyatakan.** |
| `fasilitas-diy.csv` | 80 RS + 121 puskesmas (Geoportal DIY). Kolom kecamatan, kalurahan, kapasitas **kosong** sengaja. | Kolom lintang/bujur RS **tertukar** di sumber (peneliti sudah menukar kembali = TURUNAN); 4 RS berkonflik koordinat -> koordinat dikosongkan, keyakinan C. Lisensi tak dinyatakan. |
| `inventaris-zona-rawan.md` | KRB Merapi per desa/dusun **hanya Sleman** (Pergub DIY 62/2020 hlm. 33-34, merujuk penetapan 2011); layer RTRW 2023 per **kapanewon** x kelas (banjir bandang, longsor, gempa, likuefaksi, gelombang/abrasi); kekeringan tanpa nama wilayah. **Tsunami: tidak ditemukan.** | Skala 1:250.000, sumber atribut "IRBI DIY 2021"; Pergub KRB II tidak konsisten internal ("7 desa" vs daftar lebih panjang). Layer "Risiko Kelurahan" kemungkinan risiko **kebakaran** - jangan dipakai sebagai risiko bencana alam. |
| `inventaris-evakuasi-fasilitas.md` | Tabel barak Merapi Sleman (Pergub 62/2020 Tabel 5.6) dengan daya tampung; **tanpa koordinat**; total 16.266 vs teks 16.462. TES/TEA tsunami, jalur evakuasi, titik kumpul: **tidak ditemukan**. | Penjajaran PDF ambigu - **jangan dipakai sebagai kapasitas per barak.** |
| `kelembagaan-diy.csv` (+ kekurangan) | 36 lembaga (BPBD, BPPTKG, BMKG, PMI, dst.), tanpa telepon/email/nama orang. | Baris keyakinan C bersumber ringkasan pencarian: jangan dipakai sebagai fakta alamat. Situs resmi PWM/PDM/MDMC/Lazismu **tidak terverifikasi**. PCM per PDM tidak ditemukan. Ekspor SICARA harus diminta resmi. |
| `inventaris-sumber-live-diy.csv` (+ catatan) | 30 kanal. Terbuka-terbaca 18; diblokir-bot 3; perlu-izin-resmi 2 (MAGMA); tidak-ditemukan 7. | **MAGMA: robots.txt `Disallow: /`**. BPBD Kota Yogyakarta: robots.txt memblokir crawler AI. BPBD Sleman: 403. TMA/pos hujan, sirene/EWS, kanal Telegram/WA: tidak ditemukan. |
| `sampel-berita-diy.csv` | 150 judul 2026 + `kategori_usulan` (usulan peneliti, **bukan label manusia**). | Hanya judul + metadata. Kategori perlu dikoreksi pemilik. |
| `dasar-aturan-diy.csv` | 35 baris pasal peraturan dengan kutipan pendek (UU 24/2007 dst.). | Dikutip peneliti dari teks resmi; **belum diverifikasi manusia**. |
| `riwayat-bencana-diy-catatan.md` | **Tidak ada tabel riwayat**; DIBI tidak terbaca; langkah unduh mandiri + kejadian besar (gempa 2006, Merapi 2010, Cempaka 2017, 2026) dari dokumen yang dibuka. | `data/calibration/dibi-export.csv` **belum ada** -> kalibrasi empiris tetap `BELUM TERKALIBRASI`. |
| `inventaris-batas-wilayah.md` | Dua layanan poligon 438 kalurahan yang terbuka (Geoportal DIY; BNPB) dengan himpunan kode identik. | Tanpa lisensi tertulis; layanan DIY memuat `remark`: "Bukan referensi resmi mengenai garis-garis batas administrasi"; beberapa layanan publik menampilkan kapabilitas Editing -> simpan snapshot + hash. |
| `surat-permintaan-data.md` | Templat surat resmi (placeholder `[...]`). | Hanya dokumentasi; pemilik yang mengirim. |

**Privasi:** pemindaian saya atas seluruh `data/diy-riset/` mencari pola telepon/email -> 0 temuan nyata (dua kecocokan hanyalah deret digit koordinat). Nama RS/puskesmas/lembaga adalah nama institusi, bukan nama orang (AGENTS §4.8 tetap terpenuhi). `npm.cmd run audit:privacy` harus tetap hijau.

### 1.2 Temuan di sistem (terbukti dari kode/eksekusi)

- **F-1 Penyebut cakupan salah:** `npm.cmd run exposure:build` mencetak `438 / 434 (100.9%)`. Gazetteer (`src/lib/live/regencyGazetteer.ts` -> `getSubdistricts(kode).desa`) menyimpan **daftar nama desa tanpa kode**, jadi 434 adalah hitungan nama unik; paket wilayah simulasi `data/region/diy/kalurahan.geojson` memuat **443** fitur berlabel populasi `SIMULASI`; data riset 438. Tiga angka beda untuk satu hal. Persentase >100% menyesatkan.
- **F-2 MAGMA:** `sourceRegistry.ts` mendaftarkan `pvmbg_magma` (`dedicated`, refresh "60 detik") sementara riset mencatat `robots.txt` MAGMA melarang semua crawler (`Disallow: /`). Sistem tidak boleh melakukan polling terjadwal ke situs yang melarangnya tanpa izin tertulis (kesopanan sumber; prinsip N20: "tidak dielakkan").
- **F-3 BPBD DIY:** `bpbd_diy` terdaftar sebagai `newFeed` dengan `url: https://bpbd.jogjaprov.go.id/rss.xml` dan `robots: "mengizinkan"`, sedangkan riset menemukan beranda tanpa RSS yang tampak, `/informasi` kosong, `/profil` 404 (dan robots.txt belum diperiksa). Klaim `robots: "mengizinkan"` harus punya bukti. `bpbd_kulonprogo`, `bpbd_bantul`, `bpbd_gunungkidul` konsisten dengan riset (RSS terbuka).
- **F-4 BPBD Kota Yogyakarta/Sleman:** registri menandai `unavailable` (500 / 403). Riset: Kota Yogyakarta punya halaman web "Artikel/Laporan Kejadian" tetapi robots memblokir crawler AI; Sleman 403. Tetap `unavailable`, tetapi alasan perlu diperbarui dan diteruskan ke papan izin.
- **F-5 BMKG:** adaptor `bmkg_autogempa`/`dirasakan` memakai `data.bmkg.go.id/DataMKG/TEWS/*.json`; riset mencatat endpoint lama dialihkan 301 ke `www.bmkg.go.id/publik/gempa` (bukan API terdokumentasi). Jangan beralih tanpa bukti; pastikan adaptor mengikuti redirect atau mengaku gagal dengan jujur.
- **F-6 Paparan di Live:** `exposureLoader.ts` dan `impactIncident.ts` sudah memakai `exposure.json`, tetapi `rt` hanya ada di Kota Yogyakarta. Untuk 393 kalurahan lain, rumus banjir-RT per kalurahan tidak dapat dipakai; sistem harus jatuh ke kuartil jiwa/KK kabupaten/kota dengan keyakinan rendah, dan **tidak** boleh meminjam rasio KK/RT Kota Yogyakarta (perkotaan padat) untuk Gunungkidul/Kulon Progo. Belum terbukti diuji.
- **F-7 Label:** `AGENTS.md` §4.8 mewajibkan angka populasi/kapasitas/sensor berlabel `SIMULASI` (kecuali 3 standar Sphere `BERSUMBER`). Data riset adalah data **nyata** berkeyakinan A/B/C dengan lisensi tak jelas. Perlu label ketiga yang jujur dan batas tegas agar tidak tercampur dengan dunia simulasi (I-6, aturan domain 7).

---

## 2. Sasaran

1. Data nyata DIY menjadi **masukan terverifikasi** bagi penilaian dampak Live, kartu tindakan, dan peta - **tanpa** mengubah Mode Simulasi (sidik jejak `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920`, 39 event, tetap identik byte).
2. Setiap angka/butir data nyata membawa **jejak**: sumber, tahun, keyakinan, status (`DITEMUKAN`/`TURUNAN`/`TIDAK_DITEMUKAN`), dan **tampil jujur** saat tidak lengkap (kosong != 0).
3. Kesenjangan data **terlihat** oleh pengguna MDMC (papan kelengkapan) lengkap dengan siapa yang harus diminta, agar keputusan tidak seolah-olah berbasis data yang tidak ada.
4. Pelanggaran kesopanan sumber (F-2, F-3) dibereskan; sumber baru hanya ditambahkan bila terbukti dan diizinkan.
5. Aturan/kelembagaan hasil riset masuk **hanya** sebagai `USULAN` / referensi, tanpa mengarang kewenangan (aturan domain 2-4).

Bukan sasaran: mengganti seluruh dunia simulasi dengan data nyata; mengunduh data dari jaringan di dalam tes; menebak data yang tidak ditemukan peneliti.

---

## 3. Arsitektur dan Aturan Khusus Track H

### 3.1 Tiga status provenans (label seragam; komponen `<ProvenanceBadge />`)

| Label | Arti | Dipakai di |
|---|---|---|
| `SIMULASI` | data buatan untuk latihan (aturan lama, **tidak berubah**) | seluruh Mode Simulasi dan `data/region/diy/*` |
| `DATA RISET` | data nyata dari sumber publik yang dicatat jejaknya; **belum disahkan** institusi; lisensi sesuai kolom `lisensi` | Mode Live: penilaian dampak, kartu tindakan, peta fasilitas, papan kelengkapan |
| `BERSUMBER` | hanya 3 standar Sphere 2018 (aturan lama) | tetap |

`DATA RISET` **tidak pernah** tampil di layar Mode Simulasi dan data `DATA RISET` **tidak pernah** dibaca oleh `src/lib/world/` atau mesin yang dipanggilnya (`npm run check:static` ditambah aturan: impor dari `src/lib/live/riset*` di dalam `src/lib/world/` dilarang). Usulan amandemen redaksi `AGENTS.md` §4.8 (satu paragraf: "Data nyata bersumber riset berlabel `DATA RISET` dengan jejak sumber diizinkan di Mode Live") ditulis di `docs/DEVIATIONS.md` sebagai **USULAN untuk pemilik**; **agen tidak mengubah `AGENTS.md`** pada track ini.

### 3.2 Kontrak berkas riset (`data/diy-riset/MANIFEST.json`)

Satu manifes (urut tetap, tanpa cap waktu) berisi per berkas: `path`, `sha256`, `modul` (W1..W9), `baris`, `tahunData`, `keyakinanTerendah`, `lisensi` (`"tidak dinyatakan"` bila demikian), `statusPakai` (`DIPAKAI` / `ARSIP` / `MENUNGGU_PEMILIK`), `catatan`. Skrip `npm.cmd run riset:validate` (baru, **tanpa jaringan**) memeriksa: hash cocok, UTF-8 bersih (`mojibake`), kolom sesuai skema tiap berkas, tidak ada telepon/email/rekening/nama orang (`audit:privacy` dipanggil), kode wilayah `34.NN.NN.NNNN` unik, `kk <= penduduk`, rasio jiwa/KK 1-12, koordinat dalam kotak DIY (lintang -8.25..-7.25, bujur 109.8..110.9), baris keyakinan `C` ditandai, `TIDAK_TERVERIFIKASI` tidak pernah lolos ke data terpakai. Ia dimasukkan ke `npm run verify`.

### 3.3 Berkas terkompilasi (deterministik, dibaca sistem; sumber mentah tidak dibaca saat jalan)

`npm.cmd run riset:build` menghasilkan `data/riset-compiled/*.json` (urut menurut kunci, tanpa cap waktu, build ulang identik byte): `fasilitas.json`, `krb-merapi-sleman.json`, `zona-kapanewon.json`, `mitra.json`, `aturan-eksternal.json`, `kelengkapan.json`. Setiap butir: `{..., provenance: {sumber, tahun, keyakinan, status}}`.

### 3.4 Prinsip kejujuran yang wajib diuji

- Sel kosong tetap kosong sampai UI (tampil "tidak diketahui", bukan `0`/`-`/`NaN`).
- Kapasitas fasilitas/barak yang kosong => `unknown`; **tidak pernah dihitung tersedia** dan tidak menurunkan Kelas Respons (aturan domain 8).
- Angka turunan (mis. kalurahan hasil titik-di-poligon) berlabel `TURUNAN` + rumus.
- Tahun data tidak seragam ditampilkan (paparan Kota Yogyakarta: penduduk 2025 / KK 2024).
- Tidak ada angka statis di teks tur/templat: angka cakupan datang dari `kelengkapan.json` melalui fungsi fakta (aturan domain 5).

---

## 4. Kartu Kerja (urut; 1 kartu = 1 commit; aturan siklus dari Prompt Induk §4.2)

### `N26-0` — Orientasi, Garis Dasar, dan Pendaftaran Kartu
- Baca `AGENTS.md`, `PROGRESS.md`, `docs/MASTER-LEDGER.md`, `docs/DEVIATIONS.md`, `docs/LIMITATIONS.md`, `docs/DATA-PAPARAN.md`, `docs/KALIBRASI-DAMPAK.md`, `docs/METODE-PENILAIAN-DAMPAK.md`, seluruh `data/diy-riset/*.md`, serta kode: `src/lib/live/exposure/*`, `src/lib/live/impact/*`, `src/lib/live/sourceRegistry.ts`, `src/lib/live/regencyGazetteer.ts`, `src/lib/engines/action*` (mesin kartu tindakan N25-8), `data/aturan/korpus-referensi.json`, `data/action-rules.json`.
- Baseline: `npm.cmd run check:static`, `npm.cmd run test:unit` (catat jumlah), sidik jejak simulasi harus `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920`; **verifikasi hermetik** memakai DB & port terpisah (`data/verify.db`, `data/verify-ops.db`, port 3101, `MDIS_DIST_DIR=.next-verify`) agar tidak mengganggu `next start` pemilik di port 3000.
- Tambahkan ke `docs/MASTER-LEDGER.md` bagian **"Track H - Addendum N26"** dengan `N26-0`…`N26-11` berstatus `BELUM`; perbarui `PROGRESS.md`. Konfirmasi bahwa `git status` bersih kecuali `tsconfig.json` (rewrite otomatis Next.js - **jangan dicommit**).
- **Commit:** `chore(n26-0): daftarkan Track H dan catat garis dasar`

### `N26-1` — Manifes, `riset:validate`, dan Rekonsiliasi Kode Wilayah (F-1)
- **RED dulu:** tes `tests/unit/n26-riset-manifest.test.ts` (manifes ada, hash cocok, kolom sesuai skema, 0 telepon/email, koordinat dalam kotak DIY) dan tes yang **membuktikan F-1** (`exposure:build` tidak boleh melaporkan >100%; penyebut harus berbasis **kode**).
- Buat `data/diy-riset/MANIFEST.json`, `scripts/riset-validate.ts`, skrip npm `riset:validate`.
- **Rekonsiliasi tiga hitungan** (438 riset / 434 gazetteer nama-unik / 443 paket simulasi): tulis skrip `scripts/riset-reconcile-codes.ts` (offline) yang membandingkan **kode** `kdebps` antara `paparan-diy.csv` dan `data/region/diy/kalurahan.geojson` (properti `kemendagriCode`), mencatat selisih (kode ada di satu sisi saja; nama berbeda ejaan) ke `docs/DATA-DIY-REKONSILIASI.md`. **Jangan** menghapus/mengubah berkas simulasi. Untuk penyebut cakupan di `exposureBuild.ts`: gunakan daftar kode resmi 438 dari `MANIFEST.json` (`jumlahKalurahanResmi`, dicatat dengan sumbernya: inventaris batas wilayah W2, himpunan kode identik di dua layanan) bila tersedia; jika tidak, tampilkan "n dari penyebut tidak diketahui" - **bukan** persentase. Batas atas 100%.
- Tambahkan aturan `check:static`: `src/lib/world/**` dilarang mengimpor modul `riset*`/`riset-compiled`.
- **Commit:** `feat(n26-1): manifes data riset, validator offline, dan perbaikan penyebut cakupan paparan`

### `N26-2` — Paparan Nyata di Penilaian Dampak (F-6)
- **RED:** golden `data/fixtures/impact-diy-n26.json` (sintetis, tanpa nama orang; nama tempat publik DIY saja) dengan kasus: (a) banjir di kelurahan **Kota Yogyakarta** menyebut "20 RT" -> memakai `KK = RT x KK_kel / RT_kel` dari data riset; (b) banjir di kalurahan **Bantul/Gunungkidul** menyebut RT tanpa data RT -> **tidak** memakai rasio Kota Yogyakarta; jatuh ke kuartil jiwa/KK kabupaten, keyakinan <= 0,3, `uncertaintyDrivers` memuat "RT per kalurahan tidak diketahui"; (c) kalurahan tanpa angka dampak sama sekali -> tidak dihitung (`TIDAK_ADA`), tidak pernah 0; (d) kabupaten berdata < `MIN_UNITS_FOR_RATIO` -> `TIDAK_ADA`; (e) Kulon Progo -> `uncertaintyDrivers` mengakui anomali Temon.
- Pastikan `exposureEstimate.ts` memakai kuartil **per kabupaten/kota** dan tidak meminjam antar kabupaten; perbaiki bila terbukti meminjam.
- Tambahkan ke setiap hasil berbasis paparan: `provenance` (`DATA RISET`, sumber, **tahun 2025/2024**, catatan "KK administratif, bukan rumah tangga") dan tampilkan lencana di panel dampak (N25-9). Tidak ada tombol baru yang mati.
- Cakupan hasil: tabel di `docs/DATA-DIY.md` (dibangkitkan dari `kelengkapan.json`): `rt` 45/438, `rumah` 0/438, dst. - **bukan diketik tangan**.
- **Commit:** `feat(n26-2): paparan nyata DIY pada penilaian dampak dengan jejak, tahun, dan batas antar-kabupaten`

### `N26-3` — Fasilitas Kesehatan sebagai Lapisan dan Rujukan Tindakan
- `riset:build` -> `data/riset-compiled/fasilitas.json` dari `fasilitas-diy.csv`: 201 butir; **4 RS berkoordinat kosong** tetap ada tetapi `koordinat: null` (tidak masuk peta/jarak); `kapasitas: "unknown"`; `kecamatan`/`kalurahan` tidak diisi (TURUNAN hanya bila N26-9 disetujui).
- Mesin tindakan (N25-8): tambahkan aturan **rujukan fasilitas kesehatan terdekat** (jarak garis lurus haversine dari titik insiden, 3 terdekat, label "jarak garis lurus - bukan rute"; hanya butir berkoordinat). Bahasa **Koordinasi** (lint N25-8 tetap hijau): contoh "Koordinasikan dengan Dinas Kesehatan setempat/PKU terdekat" - **tidak** menugaskan, tidak menyebut kapasitas tersedia.
- Peta Mode Live: lapisan opsional "Fasilitas kesehatan (DATA RISET)" default **mati**, memakai MapLibre tanpa API key; legenda memuat sumber + tahun (2025 RS, 2023 puskesmas).
- RED: tes bahwa kapasitas `unknown` tidak pernah masuk hitungan kapasitas/Kelas Respons; tes jarak deterministik; tes 4 RS konflik tidak muncul di peta.
- **Commit:** `feat(n26-3): lapisan fasilitas kesehatan DATA RISET dan rujukan faskes terdekat pada kartu tindakan`

### `N26-4` — Zona Rawan: KRB Merapi Sleman dan Kelas Bahaya Kapanewon
- `riset:build` -> `krb-merapi-sleman.json` dari **teks yang tertulis** di `inventaris-zona-rawan.md` §2.1 (Area Terdampak Langsung 9 dusun; KRB III/II per desa-dusun; KRB I = nama sungai) dan `zona-kapanewon.json` (kapanewon yang memuat poligon kelas "Tinggi" per bahaya, §2.3-§2.6). **Jangan menyimpulkan zona dari pengetahuan umum**; ketidakkonsistenan KRB II ("7 desa" vs daftar lebih panjang) dicatat sebagai `catatan` pada butir.
- Pencocokan nama desa Pergub dengan daftar kalurahan: fungsi murni `matchKalurahanName()` (normalisasi huruf besar/kecil, "Desa/Kalurahan", ejaan); **yang tak cocok dilaporkan** di `docs/DATA-DIY-REKONSILIASI.md`, tidak ditebak.
- Pemakaian: kartu tindakan/panel dampak menampilkan "kejadian di Desa X berada di KRB III Merapi menurut Pergub DIY 62/2020 (penetapan 2011) - **DATA RISET**" **hanya sebagai konteks**; **tidak** mengubah angka dampak dan tidak menaikkan Tingkat Siaga/Kelas Respons otomatis. Untuk kapanewon: "kapanewon ini memuat zona longsor kelas Tinggi (peta RTRW 2023, skala 1:250.000, kasar)". **Tsunami: tetap `SIMULASI`/`tidak ada data`** dengan pesan jujur "zonasi tsunami DIY belum ditemukan terbuka - minta ke BPBD DIY".
- Lapisan "Risiko Kelurahan" **tidak dipakai** (kemungkinan risiko kebakaran; catat di dokumen).
- **Commit:** `feat(n26-4): KRB Merapi Sleman dan kelas bahaya kapanewon sebagai konteks DATA RISET`

### `N26-5` — Kelembagaan DIY sebagai Direktori Mitra (tanpa Data Pribadi)
- `riset:build` -> `mitra.json` dari `kelembagaan-diy.csv`: hanya baris berkeyakinan A/B menampilkan alamat; baris C tampil sebagai "belum terverifikasi" tanpa alamat. Tanpa telepon/email (skema menolak kolom itu; `audit:privacy` tetap).
- Dipakai kartu tindakan sebagai **tujuan koordinasi** (BPBD kab/kota, BPPTKG, BMKG, PMI, Basarnas, Dinsos, Dinkes), selalu **Koordinasi** (`informasi`/`peringatan`/`permintaan_data`/`tawaran_asistensi`). Rantai Persyarikatan **tidak** berubah: Instruksi hanya Pimpinan -> anak langsung; PCM/PRM tidak pernah dihubungi MDMC langsung (tes regresi aturan domain 4 tetap hijau; kartu tindakan tidak boleh menyarankan menghubungi PCM/PRM).
- Papan "yang harus diminta resmi" (ekspor SICARA, PCM per PDM, daftar relawan terverifikasi, kapasitas unit) ditampilkan di papan kelengkapan N26-10 dengan status `unknown`.
- **Commit:** `feat(n26-5): direktori mitra DIY tanpa data pribadi untuk kartu tindakan Koordinasi`

### `N26-6` — Dasar Aturan Eksternal sebagai `USULAN`
- Impor `dasar-aturan-diy.csv` **hanya** ke korpus sebagai butir rank 4 "Rujukan Eksternal" berstatus **`USULAN`** (alur aturan domain 3 tidak berubah: `DISAHKAN` hanya klik manusia `pimpinan_pwm`/`admin_pusat` + spanduk "Pengesahan demo, bukan pengesahan resmi MDMC" + audit). Butir `TIDAK_TERVERIFIKASI` atau keyakinan < A **tidak diimpor** (dicatat di laporan impor).
- **`verifyCitation` wajib:** kutipan pendek dari CSV harus lolos verifikasi terhadap teks sumber **yang tersimpan di repo** - karena teks resmi tidak ada di repo, simpan kutipan ≤ 40 kata sebagai `passage` dan beri flag `verifikasiManusia: "BELUM"`; sampai pemilik mencentang, butir **tidak dapat disahkan** (tolak dengan alasan "kutipan belum diperiksa manusia terhadap teks resmi"). Tes: butir tanpa verifikasi manusia ditolak saat pengesahan; butir benar tetap `USULAN` setelah impor; impor idempoten.
- **Jangan** menambah nomor/pasal sendiri; jangan mencampur dengan korpus Persyarikatan (`korpus-referensi.json`) - berkas terpisah `aturan-eksternal.json`.
- **Commit:** `feat(n26-6): impor dasar aturan eksternal DIY berstatus USULAN dengan gerbang verifikasi manusia`

### `N26-7` — Registri Sumber Live Mengikuti Temuan Riset (F-2, F-3, F-4, F-5)
- **RED dulu** (`tests/unit/n26-source-compliance.test.ts`): (a) `pvmbg_magma` tidak boleh dijadwalkan polling bila `robots` = melarang; (b) sumber dengan `robots: "mengizinkan"` wajib menyertakan `robotsEvidence` (tanggal + sumber bukti) - `bpbd_diy` tidak punya; (c) `unavailable` memuat `reason` + `izinDiminta` (instansi + berkas templat surat).
- **MAGMA:** ubah ke mode **tanpa polling terjadwal**: status aktivitas gunung api dari **katalog luring jujur** (sudah ada) dengan label umur data; tampilkan "sumber menunggu izin PVMBG/BPPTKG" di `/sumber`. Jangan menghapus sumber; jangan memakai MAGMA untuk apa pun yang otomatis sampai izin tertulis dicatat di `data/diy-riset/IZIN-SUMBER.json` (diisi pemilik).
- **BPBD DIY:** karena RSS tidak terbukti dan robots belum diperiksa, ubah `robots` menjadi `"belum diperiksa"` dan turunkan ke `unavailable` dengan alasan "tidak ada umpan RSS yang terverifikasi (riset 2026-12-14); portal `/informasi` kosong saat diakses". Bila nanti terbukti, aktifkan lewat kartu tersendiri. **Jangan mengarang URL umpan.**
- **BPBD Kota Yogyakarta / Sleman:** pertahankan `unavailable`; perbarui `reason` dengan temuan riset (robots memblokir crawler AI / 403) dan `izinDiminta` (BPBD Kota Yogyakarta, Pusdalops BPBD Sleman).
- **BMKG:** tidak mengganti URL; tambahkan tes bahwa adaptor autogempa mengikuti redirect 301 **atau** melaporkan kegagalan sebagai `tidak_tersedia` dengan alasan (bukan diam-diam kosong). Catat di `docs/LIMITATIONS.md` bahwa `https://www.bmkg.go.id/publik/gempa` ditemukan tetapi bukan API terdokumentasi dan tidak dipakai tanpa persetujuan pemilik.
- **Sumber baru terbukti terbuka** (BMKG nowcast RSS DIY difilter di sisi klien sudah ada via `bmkg_nowcast`; BPBD Kulon Progo/Bantul/Gunungkidul sudah ada): **tidak menambah sumber baru** pada kartu ini. Kanal yang tidak ditemukan (TMA/pos hujan BBWS, EWS/sirene, Telegram/WA) didaftarkan sebagai `unavailable` dengan `izinDiminta` agar tampil di papan izin.
- Perbarui `docs/AUDIT-SUMBER.md` (atau dokumen audit sumber yang ada) dengan jejak riset (tanggal akses 2026-12-14, status per sumber).
- **Commit:** `fix(n26-7): patuhi robots MAGMA dan BPBD, bukti robots wajib, dan papan izin sumber`

### `N26-8` — Sampel Berita DIY untuk Mengukur Saringan (tanpa Sirkular)
- Buat skrip `npm.cmd run news:eval-diy` (offline): memuat `sampel-berita-diy.csv`, menjalankan **saringan berita yang sama** terhadap judul, memetakan `kategori_usulan` -> harapan (`KEJADIAN_NYATA` = TERIMA; `PRAKIRAAN_IMBAUAN`, `PEMULIHAN_BANTUAN`, `SEREMONIAL_ANGGARAN`, `LATIHAN_SIMULASI`, `METAFORA`, `LUAR_DIY` = TOLAK; `LAIN` = **dikecualikan**), dan mencetak matriks kebingungan + **daftar ketidaksesuaian** ke `docs/AUDIT-BERITA-DIY.md` (hanya judul/penerbit/tanggal/URL - tanpa isi artikel, I-19).
- **Anti-sirkular:** `kategori_usulan` adalah **usulan peneliti**, bukan label manusia. Tambahkan kolom `label_pemilik` (kosong). Skrip melaporkan dua mode: "terhadap usulan" (informatif, **tidak** menjadi gerbang `verify`) dan "terhadap label pemilik" (aktif hanya bila ≥ 30 baris berlabel; presisi ≥ 0,95 dan recall ≥ 0,85 menjadi gerbang). **Dilarang menyetel saringan agar cocok dengan usulan** sebelum label pemilik ada; ketidaksesuaian hanya dilaporkan.
- Tes: skrip deterministik; baris `LAIN` dikecualikan; tanpa jaringan.
- **Commit:** `feat(n26-8): evaluasi saringan berita terhadap sampel DIY dengan label pemilik dan tanpa sirkularitas`

### `N26-9` — Batas Wilayah dan Riwayat Bencana (Gerbang Pemilik, Mode Aman)
- **Batas kalurahan nyata (opsional, MATI secara bawaan):** skrip `npm.cmd run boundary:snapshot -- --confirm` (**dijalankan pemilik**, perlu jaringan; tes tidak pernah memanggilnya) mengambil poligon 438 kalurahan dari layanan #1 inventaris W2, menyimpan ke `data/region-nyata/` (**di `.gitignore`**), menulis `sha256` + tanggal + `remark` "bukan referensi resmi" + atribusi instansi. Pemuat (`regionNyata.ts`) hanya aktif bila berkas ada; menyediakan `pointInKalurahan()` untuk mengisi `kecamatan`/`kalurahan` fasilitas dan kejadian berlabel `TURUNAN`. **Tidak ada poligon yang di-commit** sampai pemilik menyetujui lisensinya (catat di `IZIN-SUMBER.json`). Tanpa berkas, sistem berperilaku seperti sekarang.
- **Kalibrasi empiris:** `data/calibration/dibi-export.csv` belum ada. Perbarui `scripts/calibrate-impact.ts` agar memuat **peta kolom** `data/calibration/kolom-dibi.map.json` (nama kolom ekspor pemilik -> kolom proyek; nama kolom DIBI **belum terverifikasi**, jadi pemilik yang mengisi), memvalidasi baris, menolak yang cacat dengan alasan, dan - bila tidak ada berkas - mencetak jujur `BELUM TERKALIBRASI` (exit 0). Tulis `data/calibration/README.md` dengan langkah unduh mandiri dari `riwayat-bencana-diy-catatan.md` §3 (tandai bagian **[perlu dicek]** seperti aslinya). **Jangan** memasukkan angka kejadian 2006/2010/2017/2026 dari catatan sebagai data kalibrasi (cakupan gabungan/sekunder).
- Tes: pemuat batas tidak error saat berkas tak ada; `calibrate:impact` tanpa berkas -> pesan jujur; peta kolom menolak kolom hilang dengan pesan jelas.
- **Commit:** `feat(n26-9): pemuat batas wilayah nyata opsional dan pemetaan kolom ekspor DIBI untuk kalibrasi`

### `N26-10` — Papan Kelengkapan Data DIY dan Daftar Permintaan Resmi
- Halaman baru `/data-diy` (Mode Live; ikuti pola rute & navigasi yang ada; **tidak ada tombol mati**) dibangkitkan dari `data/riset-compiled/kelengkapan.json`: per set data - cakupan (mis. paparan `penduduk/kk` 438/438, `rt` 45/438, `rumah` 0/438; fasilitas 201 dengan 4 tanpa koordinat; KRB Merapi hanya Sleman; tsunami **tidak ada**; riwayat bencana **tidak ada**), tahun data, keyakinan terendah, **lisensi** ("tidak dinyatakan" tampil jelas), dampaknya bagi akurasi, siapa yang diminta, dan tautan ke templat surat (`surat-permintaan-data.md` - dirender sebagai dokumen, placeholder `[...]` dibiarkan; **tidak ada pengiriman**).
- Papan menampilkan **Sumber menunggu izin** (MAGMA, BPBD Sleman, BPBD Kota Yogyakarta, BBWS TMA, EWS) dari registri N26-7.
- Semua angka dari fungsi fakta (`src/lib/world/facts.ts` untuk simulasi tidak disentuh; untuk Live pakai modul fakta Live yang ada/baru `src/lib/live/riset/facts.ts`); tidak ada angka statis. Aksesibilitas: kontras, urutan fokus, tanpa warna Siaga (aturan domain 9).
- `docs/DATA-DIY.md`: ringkasan untuk pimpinan (apa yang nyata, apa yang belum, apa yang harus diminta), `docs/LISENSI-DATA-DIY.md`: tabel lisensi per berkas, peringatan "lisensi sumber tidak dinyatakan - periksa sebelum repositori dipublikasikan atau data didistribusikan".
- Uji: unit (kelengkapan.json), komponen/E2E (`tests/e2e/data-diy.spec.ts`: halaman termuat, tidak ada 0/NaN/undefined, semua tombol berfungsi), dan **tur tidak berubah** (`fallbacks === 0`).
- **Commit:** `feat(n26-10): papan kelengkapan data DIY, daftar izin sumber, dan dokumen lisensi`

### `N26-11` — Audit Akhir dan Regresi Penuh (V3)
- Jalankan: `npm.cmd run check:static`, `riset:validate`, `audit:privacy`, `audit:coverage` (manual/jaringan; boleh `tidak terjangkau`), `audit:impact`, `news:eval-diy`, `npm.cmd run test:unit`, `npm.cmd run build`, `npm.cmd run test:e2e`, lalu `npm.cmd run verify` hermetik. Sidik jejak simulasi **harus** `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` (39 event).
- Tulis `docs/AUDIT-N26.md`: temuan F-1…F-7 dan status tiap (diperbaiki/ditunda + alasan), keterbatasan jujur (mis. RT hanya 10,3%; rumah 0%; tsunami tanpa data; KK administratif; lisensi tidak dinyatakan), dan **daftar tindakan pemilik** (salin §6).
- Perbarui `docs/MASTER-LEDGER.md`, `PROGRESS.md`, `docs/USER_MANUAL.md` (bagian data riset), `docs/LIMITATIONS.md`, `docs/DEVIATIONS.md` (termasuk usulan amandemen §4.8).
- **Commit:** `docs(n26-11): audit akhir Track H dan regresi penuh`
- Setelah itu tulis laporan akhir dengan format Prompt Induk §13 dan tutup dengan kalimat Master Run.

---

## 5. Keputusan Default Track H (ambil tanpa bertanya; catat di buku besar)

| # | Keputusan | Alasan |
|---|---|---|
| H1 | Data riset dipakai **hanya Mode Live**; Mode Simulasi/`data/region/diy/*` tidak diubah | menjaga sidik jejak (aturan domain 6, 7) |
| H2 | Label baru `DATA RISET`; `AGENTS.md` tidak diubah, usulan amandemen di `DEVIATIONS.md` | konstitusi milik pemilik |
| H3 | `data/diy-riset/` tetap di repositori; lisensi "tidak dinyatakan" **ditampilkan**, dan **tidak ada push/publikasi** yang dilakukan agen | risiko redistribusi |
| H4 | Tidak ada pemanggilan jaringan di tes/`verify`; `boundary:snapshot` dan `audit:coverage` manual | hermetik |
| H5 | Poligon kalurahan nyata **tidak** di-commit (`.gitignore`) sampai pemilik menyetujui | lisensi + remark "bukan referensi resmi" |
| H6 | Kutipan aturan eksternal masuk `USULAN` dengan flag `verifikasiManusia: "BELUM"`; tidak dapat disahkan sampai dicentang | verifyCitation + aturan domain 2-3 |
| H7 | MAGMA tanpa polling terjadwal sampai izin; BPBD DIY diturunkan ke `unavailable` sampai umpan terbukti | kesopanan sumber; kejujuran |
| H8 | `kategori_usulan` bukan label; gerbang mutu berita hanya dari `label_pemilik` | cegah sirkularitas |
| H9 | Kapasitas kosong = `unknown`, tidak dihitung; tidak ada angka kapasitas barak per lokasi dari Tabel 5.6 | penjajaran PDF ambigu |
| H10 | Zona rawan hanya konteks (tidak mengubah angka dampak atau Siaga/Kelas Respons) | aturan domain 1 |

---

## 6. Daftar Tindakan Pemilik (di luar tugas agen; salin ke laporan akhir)

1. **Periksa 10 baris acak** `paparan-diy.csv` terhadap dokumen sumbernya (buka `paparan-diy-jejak*.csv` untuk tautan).
2. **Beri label** kolom `label_pemilik` pada `sampel-berita-diy.csv` (benar/salah), minimal 30 baris, agar gerbang mutu berita aktif.
3. **Centang verifikasi manusia** butir `dasar-aturan-diy.csv` terhadap teks resmi sebelum disahkan (pengesahan tetap klik pimpinan).
4. **Putuskan lisensi/redistribusi** data riset sebelum mem-push atau membagikan repositori; mintalah konfirmasi tertulis ke Biro Tata Pemerintahan Setda DIY (batas) dan sumber Dukcapil kabupaten/kota (paparan).
5. **Kirim surat** (templat di `surat-permintaan-data.md`; Anda yang mengisi nama/jabatan dan menandatangani): RT/RW/luas/rumah per kalurahan (Pemda kab/kota & BPS), TMA/pos hujan (BBWS Serayu Opak), izin pembacaan otomatis MAGMA (PVMBG/BPPTKG), umpan kejadian BPBD Sleman & Kota Yogyakarta, daftar barak/TES/TEA dengan koordinat dan kapasitas, zonasi tsunami, ekspor SICARA, kerja sama RS/AUM (kapasitas).
6. **Unduh sendiri DIBI** (langkah di `riwayat-bencana-diy-catatan.md` §3), simpan ke `data\calibration\dibi-export.csv`, isi `kolom-dibi.map.json`, lalu `npm.cmd run calibrate:impact`.
7. Setelah izin diperoleh, catat di `data/diy-riset/IZIN-SUMBER.json` agar sumber dapat diaktifkan.
8. Pertimbangkan **penyegaran data** tiap semester (Dukcapil menerbitkan Semester I 2026 untuk beberapa kabupaten; peneliti tidak memakainya di Kulon Progo karena ketidaksesuaian parser).

---

## 7. Definisi Selesai Track H

- `N26-0`…`N26-11` berstatus `SELESAI` di buku besar; 12 commit terpisah.
- `npm.cmd run verify` hermetik hijau; sidik jejak simulasi identik; `fallbacks === 0`; `audit:privacy`, `check:static`, `riset:validate` lulus.
- Tidak ada data nyata yang masuk Mode Simulasi; tidak ada angka `0/NaN/undefined` karena data kosong; kapasitas `unknown` tidak pernah dihitung; aturan eksternal hanya `USULAN`; tidak ada Instruksi dari MDMC; PCM/PRM tidak dihubungi.
- `/data-diy` menampilkan kesenjangan dan lisensi dengan jujur; `docs/AUDIT-N26.md` memuat F-1…F-7 dan daftar tindakan pemilik.
