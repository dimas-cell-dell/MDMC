# MDIS — MDMC Disaster Intelligence System

**MDIS (MDMC Disaster Intelligence System)** adalah prototipe sistem intelijen kebencanaan dan komando respons cepat untuk **MDMC / Lembaga Resiliensi Bencana Pimpinan Pusat Muhammadiyah**, dirancang untuk presentasi validasi konsep di hadapan Pimpinan MDMC PP menuju **Pilot 3 Bulan di MDMC Wilayah DIY** dan replikasi nasional ke **38 Pimpinan Wilayah Muhammadiyah (PWM)**.

> **Status:** Sesi 1–9 (`S-00`–`S-12`) + Fase R-UX + N12–N18 selesai. 233 tes unit (51 berkas) & 36 tes E2E lulus. Rincian per kartu ada di [`PROGRESS.md`](PROGRESS.md).
>
> Seluruh data simulasi (nama relawan, nomor HP, rekening Lazismu, populasi, model bahaya) **fiktif** dan berlabel `SIMULASI`. Tingkat Siaga & Kelas Respons MDMC adalah **status internal (usulan)**, bukan status resmi pemerintah.

---

## Daftar Isi

- [Mulai Cepat](#mulai-cepat)
- [Ringkasan Kapabilitas](#ringkasan-kapabilitas)
- [Stack Teknologi](#stack-teknologi)
- [Menjalankan di Windows (PowerShell)](#menjalankan-di-windows-powershell)
- [Daftar Skrip `npm`](#daftar-skrip-npm)
- [Peta Rute Antarmuka](#peta-rute-antarmuka)
- [API Utama](#api-utama)
- [Konfigurasi Lingkungan](#konfigurasi-lingkungan)
- [Deploy ke Vercel](#deploy-ke-vercel)
- [Struktur Proyek](#struktur-proyek)
- [Aturan Kontribusi](#aturan-kontribusi)
- [Dokumentasi Pendukung](#dokumentasi-pendukung)

---

## Mulai Cepat

```powershell
npm.cmd install
npm.cmd run db:reset
npm.cmd run build
npm.cmd run start
```

Buka `http://127.0.0.1:3000/` (beranda) atau `http://127.0.0.1:3000/tur` (Tur Otomatis 20 Bab). Tidak perlu berkas `.env` dan tidak perlu koneksi internet.

---

## Ringkasan Kapabilitas

### 1. Arsitektur Hybrid Terisolasi (`Mode Pantau Live` ↔ `Mode Simulasi DIY`)
- **Mode Pantau Live:** Agregator multi-sumber resmi (BMKG gempa TEWS + ShakeMap, BMKG Nowcast & cuaca, BNPB Geoportal, katalog 45 gunung api PVMBG, Darwin VAAC, USGS, ISPU kualitas udara, serta berita/OSINT yang disaring) dengan *cache* dan *fallback* otomatis `"Cache Luring"` saat tanpa internet, berdampingan dengan **Peta Jalan Nasional 38 PWM**.
- **Mode Simulasi DIY (`Satu Hari di MDMC DIY`):** Dunia simulasi deterministik (`seed = 2026`, jam virtual Senin, 7 Desember 2026, `05:30–22:00 WIB`, 17 *beat* + 20 reaksi berantai `W01`–`W20`) yang terisolasi penuh dari data *live*.

### 2. Satu Sumber Fakta & Determinisme Penuh
- Seluruh angka pada antarmuka, narasi Tur 20 Bab, SITREP A–L & WA, Ringkasan Hari, serta ekspor DOCX/PDF ditarik dari `src/lib/world/facts.ts`.
- Sidik jejak SHA-256 (`GET /api/v1/world/fingerprint`) identik secara *byte* pada setiap putaran dengan `seed=2026` (`95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` pada 22:00 WIB, 39 event).
- Direktori `src/lib/world/` dan `src/lib/engines/` bebas `new Date()`, `Date.now()`, dan `Math.random()` (ditegakkan otomatis oleh `npm run check:static`).

### 3. Tata Kelola Persyarikatan & 10 Aturan Domain Mutlak
- Pemisahan tegas **Status Internal MDMC (usulan)** (Tingkat Siaga 4 warna RGB Perban BMKG No. 9/2022 & Kelas Respons C/B/A) vs. kolom terpisah **Status Resmi** BMKG/PVMBG/BNPB/BPBD.
- **Pustaka Aturan (`/aturan`):** 20 aturan bawaan dari 8 dokumen korpus (`PDB2019`, `ADART`, `QUPP2013`, `SK264`, `QORTOM`, `SE2013`, `PBMKG9`, `FIKIH`), seluruhnya lahir sebagai `USULAN`, diverifikasi `verifyCitation`, dicek konflik tata urutan `SK PP 264/2012`, dan disahkan klik manusia oleh `pimpinan_pwm` atau `admin_pusat`.
- **Dua Jalur Komunikasi (`/jalur`):** Lembaga (MDMC) hanya menerbitkan **Koordinasi**; penerbitan **Instruksi** oleh MDMC ditolak backend **HTTP 422** (`"Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)"`). Jalur instruksi mengalir berjenjang `PP → PWM → PDM → PCM → PRM` dengan eskalasi merah otomatis `>= 30 menit` dan **Lapor Naik (`ReportUp`)** hingga PP.
- Daftar lengkap 10 aturan ada di [`AGENTS.md`](AGENTS.md) §4.

### 4. Operasional Kebencanaan Ujung-ke-Ujung
- Model bahaya konseptual Lahar Dingin Kali Gendol–Boyong (`mdis-lahar-0.1`, `probability_validated=false`) & Banjir Kali Opak–Oyo dengan `@turf/turf`, plus pratinjau ShakeMap BMKG (`/dampak`).
- Mesin Kebutuhan 7 Jenis Bencana → 10 Kompetensi Relawan, 4 SPM (3 standar Sphere 2018 berlabel `BERSUMBER`), Fasilitas, Panel `"Rumus"`, & kejujuran kapasitas `unknown` (`/kebutuhan`).
- Kelas Respons C/B/A anti-turun otomatis + Panel **What-If Kelas A** non-mutatif (`/kelas-respons`).
- **Quick Response Dispatch (`/qrd`)** memilih unit MDMC/RS PKU/AUM/Ortom terdekat `<= 5 detik` + **Mode Sinyal Putus** (naskah radio ORARI/RAPI).
- **Poskor/Posyan (`/posko`)**, **Asesmen I–X (`/asesmen`)**, **Laporan Lapangan Luring (`/field`)**, **SITREP A–L & WA (`/sitrep`)**, **MEAL & Klarifikasi Hoaks (`/meal`)**, **Lazismu (`/lazismu`)**, dan **Kesiapan Pilot (`/kesiapan-pilot`)**, termasuk ekspor DOCX & PDF berwatermark `"DRAF · SIMULASI"`.

### 5. Peta Radar & Intelijen Live (Fase R-UX, N12–N18)
- **Matriks 12 Bencana Indonesia** & agregator **3 lapis kepercayaan** (resmi / terverifikasi / sinyal) dengan mesin siklus hidup kejadian.
- **Filter Berita Anti-False Positive** dengan *cross-check* sumber tepercaya dan *auto-refresh* 60 detik.
- **Satelit Hujan HD** (NASA IMERG & RainViewer), *clustering* nasional, pencarian lokal 100% luring + *flyTo*, filter periode `LIVE/6J/24J/7H/30H`, layer abu vulkanik Darwin VAAC, panel ISPU, dan cek jarak GPS.
- **Penugasan Konfirmasi Lapangan (Ground Check)** ke relawan & fusi eskalasi BMKG × berita dampak nyata.
- **Persistensi live** (`live_incidents` & `live_incident_timeline`) dan **Direktori Bencana** (`/kejadian`, `/gunung-api`, `/sumber-data`) dengan ekspor CSV.

### 6. Tur Otomatis 20 Bab (`/tur`), 100% Luring
- Memutar seluruh cerita `"Satu Hari di MDMC DIY"` (`05:30–22:00 WIB`) lewat `Stage.tsx` (`<iframe>` *same-origin* + `postMessage`), `Spotlight`, `Constellation` 14 modul, narasi suara otomatis (TTS `id-ID` + subtitle), jendela presenter terpisah `/tur/notes` (`BroadcastChannel`), mode **Ambil Alih**, serta Ringkasan Akhir Hari + PDF 2 halaman.
- **Simulasi split-screen HP relawan ↔ sistem utama** di `/simulasi-relawan` (juga tampil di Bab 6).

---

## Stack Teknologi

Windows-friendly, 100% TypeScript.

| Lapisan | Teknologi |
|---|---|
| Framework & Bahasa | Next.js 15 App Router, React 19, TypeScript (`strict: true`), `zod` |
| Tampilan & Grafik | Tailwind CSS v4, `lucide-react`, `recharts` |
| Peta & Geospasial | `maplibre-gl` (tanpa API key), `@turf/turf` (100% mampu luring) |
| Basis Data & ORM | SQLite lokal via `@libsql/client` (`file:./data/mdis.db`) + `drizzle-orm` *(tanpa kompilasi C++ / `better-sqlite3`)* |
| Ekspor Dokumen | `docx` (DOCX) & `pdf-lib` (PDF berwatermark `"DRAF · SIMULASI"`) |
| AI Asistif (Opsional) | `GEMINI_API_KEY` atau `OPENAI_API_KEY` (otomatis jatuh ke preset `"Mode Luring (Siap Pakai)"` bila kosong/luring) |
| Pengujian & Otomasi | Vitest (unit/integrasi API), Playwright (E2E & Tur 20 Bab), `tsx`, `cross-env` |

---

## Menjalankan di Windows (PowerShell)

**Prasyarat:** Node.js 20 LTS atau lebih baru (disarankan) dan npm. Tidak perlu Visual Studio Build Tools.

> **Catatan PowerShell:** Apabila kebijakan eksekusi skrip memblokir `npm.ps1`, gunakan **`npm.cmd`** (perintah di `package.json` tetap lintas-OS).

### 1. Instalasi Dependensi & Penyiapan Database
```powershell
npm.cmd install
npm.cmd run db:reset
```
`db:reset` membuat/mereset `data/mdis.db`, mendorong skema Drizzle, dan mengisi data awal secara idempoten (44 unit organisasi persyarikatan, 20 aset AUM DIY, 64 personil fiktif dari `data/fiktif/nama.csv`, serta 20 aturan tata kelola `USULAN` dari `data/aturan/korpus-referensi.json`).

### 2. Mode Pengembangan
```powershell
npm.cmd run dev
```
Buka `http://127.0.0.1:3000`.

### 3. Mode Produksi (Disarankan untuk Presentasi Luring)
```powershell
npm.cmd run build
npm.cmd run start
```
Lalu buka:
- Beranda (Live / Simulasi): `http://127.0.0.1:3000/`
- Tur Otomatis 20 Bab: `http://127.0.0.1:3000/tur`
- Catatan Presenter (layar ke-2): `http://127.0.0.1:3000/tur/notes`

### 4. Pengujian
```powershell
npm.cmd run verify
```
Untuk E2E pertama kali, pasang peramban Playwright: `npx.cmd playwright install chromium`.

---

## Daftar Skrip `npm`

| Skrip | Fungsi |
|---|---|
| `dev` | Server pengembangan Next.js |
| `build` | Bundel produksi Next.js (termasuk pemeriksaan tipe TS strict) |
| `start` | Server produksi Next.js |
| `db:push` | Mendorong skema SQLite/Drizzle ke `data/mdis.db` |
| `db:seed` | Mengisi data awal secara idempoten (+ akun uji fiktif Mode Live di `opsDb` bila belum ada; kata sandi acak dicetak sekali ke konsol — lihat `auth:seed`) |
| `db:reset` | Menghapus lalu membangun ulang `data/mdis.db` + seed bersih (simDb saja; `opsDb` tidak disentuh) |
| `db:push:ops` | Membuat/menyelaraskan skema `opsDb` (penyimpanan operasional persisten, N21-1) |
| `db:backup` | Mencadangkan `opsDb` ke `data/backup/ops-backup-<UTC>.json` (`--out=<folder>` untuk folder lain) |
| `db:restore` | Memulihkan `opsDb` dari cadangan: `--file=<path>` atau `--latest`; menolak target tidak kosong kecuali `--replace` |
| `db:migrate:ops` | Sekali jalan setelah pembaruan: menyalin riwayat Live lama dari `data/mdis.db` ke `opsDb` (idempoten, tidak menghapus apa pun di simDb) |
| `auth:seed` | Membuat 16 akun uji fiktif (`*@mdmc.test`, satu per peran) bila belum ada; kata sandi **acak dicetak sekali ke konsol**, tidak disimpan di repo. Menolak `NODE_ENV=production` kecuali `MDIS_ALLOW_TEST_ACCOUNTS=1`; `-- --rotate` memutar kata sandi akun yang sudah ada (N21-2) |
| `auth:create-user` | Membuat satu akun: `npm.cmd run auth:create-user -- --username=<nama> --role=<peran> --name="<nama tampilan>" [--unit=<id unit>]`; kata sandi sekali pakai dicetak sekali dan wajib diganti saat masuk pertama (N21-2) |
| `auth:gen-secret` | Mencetak rahasia acak 64 heksa untuk `MDIS_SESSION_SECRET` (tidak menulis berkas apa pun) |
| `audit:verify` | Memverifikasi rantai hash `audit_logs_ops` (hanya membaca): exit `0` utuh · `1` rusak (baris pertama yang rusak dilaporkan) · `2` galat. `-- --expect-head=<sha256>` memeriksa jangkar `headHash` yang dicatat di luar basis data (mendeteksi pemotongan ekor); `-- --json` untuk keluaran mesin (N21-3) |
| `audit:privacy` | Memindai berkas terlacak untuk pola telepon/rekening/NIK/email/nama berhonorifik nyata dan literal rahasia; `-- --history` juga memindai baris tambahan di riwayat git (`git log -p`). Exit `0` bersih · `1` ada temuan (pratinjau tersamar). Penanda `privacy-scan:allow` + alasan untuk contoh negatif yang disengaja (N24-2) |
| `audit:impact` | Mengukur ekstraktor angka dampak pada golden set sintetis (`data/fixtures/impact-golden.json`): presisi/recall per bidang, kesalahan satuan (harus 0), distribusi basis, contoh nilai TURUNAN; menulis `docs/AUDIT-DAMPAK.md`. Tanpa jaringan. `-- --no-write` tidak menulis berkas; `-- --strict` gagal bila ambang tidak terpenuhi. |
| `retention:run` | Retensi data pribadi (UU PDP): menganonimkan penugasan/akun yang lewat masa simpan, menghapus persetujuan ditarik/sesi/ember login lama, menulis audit `privacy.retention_run`. `-- --dry-run` hanya menghitung (N21-3) |
| `notify:run` | Satu siklus notifikasi (N21-4): memindai eskalasi merah (Awas ≥ 30 menit tanpa konfirmasi/pengerahan) lalu mengirim kotak keluar. Mode mengikuti `MDIS_NOTIFY_MODE` (bawaan `DRY_RUN` = tidak ada pesan terkirim). `-- --json` untuk keluaran mesin; jadwalkan sendiri (mis. tiap 5 menit). Exit `0` selesai · `2` galat. |
| `region:diy` | Menyusun paket wilayah GeoJSON DIY (`data/region/diy/`) |
| `region:enrich` | Memperkaya batas wilayah DIY (provinsi/kabupaten/kalurahan) di `data/region/diy/` |
| `check:static` | Memeriksa 0 pelanggaran determinisme (`world/` & `engines/`), larangan pustaka native C++, dan **literal kunci/token berpola dikenal** di repo (N21-2; pengecualian sadar: penanda `secret-scan:allow` pada baris yang sama) |
| `test:unit` | Seluruh tes unit & integrasi API (Vitest) |
| `test:e2e` | Seluruh tes E2E Playwright (Tur 20 Bab, audit tombol mati 21 rute, radar, direktori, & anggaran performa) |
| `verify` | Gerbang verifikasi terpadu: `check:static` → `test:unit` → `build` → `test:e2e` (exit `0`) |

Jalankan dengan `npm.cmd run <skrip>`.

---

## Peta Rute Antarmuka

| Rute | Modul / Kegunaan |
|---|---|
| `/` | Beranda Hybrid: Peta Radar Live (12 bencana, 3 lapis kepercayaan, satelit hujan, VAAC, ISPU) & Mode Simulasi DIY (kontrol jam dunia) |
| `/tur`, `/tur/[bab]`, `/tur/ringkasan` | Tur Otomatis 20 Bab, lompat bab deterministik, & Ringkasan Hari + PDF 2 halaman |
| `/tur/notes` | Jendela Catatan Presenter & Q&A Pimpinan (sinkron 2 arah via `BroadcastChannel`) |
| `/simulasi-relawan` | Split-screen HP relawan lapangan ↔ sistem utama MDIS |
| `/kejadian` | Direktori Kejadian Bencana: KPI, filter 38 provinsi/12 bahaya/tier, paginasi, ekspor CSV |
| `/kejadian/[id]` | Detail & kronologi kejadian live (linimasa persisten + penugasan Ground Check) |
| `/gunung-api` | Direktori gunung api PVMBG & buletin abu vulkanik Darwin VAAC |
| `/sumber-data` | Kesehatan & katalog sumber data live |
| `/masuk` | Masuk (login) Mode Live: formulir nama pengguna + kata sandi, ganti kata sandi sekali pakai, keluar. Hanya aksi **tulis** Mode Live yang butuh login (N21-2) |
| `/privasi` | Privasi & pelindungan data pribadi Mode Live: katalog data pribadi, tujuan, masa simpan (dari env), siapa yang melihat, hak subjek data, keterbatasan. **Draf — belum ditinjau penasihat hukum** (N21-3) |
| `/notifikasi` | Notifikasi relawan (N21-4): banner mode `DRY_RUN`/`LIVE`, daftar kanal terkonfigurasi, formulir persetujuan + pendaftaran kanal (Web Push/Telegram/WhatsApp), kanal aktif akun, kotak keluar (semua penerima bagi MDMC; milik sendiri bagi peran lain), tombol "Jalankan siklus" untuk operator/admin |
| `/sumber-daya` | Registri sumber daya Mode Live (N21-5): daftar unit + jumlah/status/keyakinan, badge "diperbarui X jam lalu" dan "unknown (data basi)", formulir pembaruan untuk unit pemilik/Pimpinan induk, tombol "Konfirmasi masih benar"; relawan hanya membaca; anonim hanya melihat |
| `/arsip` | Arsip pascabencana (N22-2): ruang kerja per insiden (AAR, tindak lanjut berpenanggung jawab jabatan, rehabilitasi-rekonstruksi), pencarian/filter, tindak lanjut lewat tenggat, arsip SITREP (Simulasi), ekspor DOCX/PDF berwatermark; `/arsip/[incidentId]` = ruang kerja satu insiden |
| `/latihan` | Mode Latihan tabletop (N22-3): pilih skenario preset DIY + variasi, inject dirilis bertahap pada jam latihan T+menit, keputusan (Kelas Respons usulan, jalur komunikasi, Poskor/Posyan, QRD), lembar penilaian otomatis dan laporan PDF/DOCX `DRAF · SIMULASI`; hanya Mode Simulasi |
| `/uji-pengguna` | Uji pengguna anonim (N22-4): persetujuan, 5 tugas berwaktu (Mulai/Berhasil/Tidak berhasil) dan kuesioner SUS 10 butir dengan skor 0-100; ringkasan agregat tampil di `/kesiapan-pilot`. Protokol di `docs/PANDUAN-UJI-PENGGUNA.md` |
| `/briefing` | Briefing Pagi Ketua MDMC (N23-1): butir bersumber (kejadian aktif & perubahan, Tingkat Siaga `Internal MDMC (usulan)` berdampingan dengan kolom `Status Resmi`, wilayah paling berisiko, kapasitas `unknown`, tindak lanjut jatuh tempo, hoaks, cuaca/hidrologi & sumber mati di Mode Live), tombol Dengarkan + subtitel, dan Tanya Data berbasis aturan (15 templat, selalu bersumber; di luar cakupan => "Belum dapat dijawab dari data yang ada"). API `GET /api/v1/briefing`, `POST /api/v1/briefing/ask` |
| `/rapat` | Rapat Harian (N23-2): hasil rapat (skrip fiktif di Simulasi; tempel/ketik/dikte id-ID di Live) diekstraksi dengan aturan baku menjadi **Keputusan**, **Tindak lanjut** (penanggung jawab = jabatan, tenggat relatif terparse), dan **Disposisi**; semua butir lahir `USULAN` (`Internal MDMC (usulan)`) dan baru berlaku setelah disahkan klik Pimpinan PWM/Admin Pusat; Koordinasi (bukan instruksi) dengan dasar persetujuan; PCM/PRM tidak dihubungi langsung; ekspor notulen DOCX/PDF berwatermark; tindak lanjut disahkan muncul di Briefing, SITREP bagian L, dan pengingat kotak keluar (DRY_RUN). |
| `/laporan-warga` | Laporan Warga (N23-3): formulir publik ramah ponsel (jenis kejadian 12 bahaya, tempat/GPS opsional, uraian teks, dikte suara `id-ID`, foto diperkecil di klien; bekerja luring lewat antrean localStorage + sinkron saat `online`). Persetujuan eksplisit wajib; EXIF/GPS foto dibuang (tidak pernah disimpan); semua laporan `Belum diverifikasi` dan tidak pernah otomatis `CONFIRMED`. Laporan menjadi tiket, dikelompokkan menjadi klaster deterministik (jenis bahaya + radius 1,5 km + jendela 3 jam); klaster dari >= 3 perangkat berbeda memicu penugasan ground check N17 (Live) atau usulan (Simulasi) dan menjadi korroborasi linimasa insiden Live. Duplikat dan pembatas laju per perangkat; detail/foto hanya untuk peran berwenang; retensi mengikuti N21-3. |
| `/bantuan` | Pemandu Modul (N23-4): **Palet Perintah** global (`Ctrl+K` atau tombol kaca pembesar di bilah navigasi): pencarian fuzzy atas halaman, aksi cepat, dan pertanyaan **Tanya Data**; hasil dibatasi izin peran (perintah berizin yang tidak dimiliki peran tidak ditampilkan); dialog aksesibel (Esc menutup, fokus kembali, panah/Enter, perangkap fokus). **Misi Terpandu** 3-5 misi per modul dengan deteksi selesai otomatis dari kunjungan halaman dan keadaan nyata (`GET /api/v1/guide/state`), tanda manual menetap lokal, tidak memblokir. **Cerita Modul** 60-90 detik per modul diputar oleh mesin DSL Tur 20 Bab (`Stage` + `runOps`, tanpa bab baru) dengan Ambil Alih/Jeda/laju; hanya Mode Simulasi; selesai dengan `fallbacks === 0`. |
| `/siaga` | Tingkat Siaga MDMC (4 RGB BMKG) terpisah dari Status Resmi + Panel `"Mengapa?"` |
| `/aturan` | Pustaka Aturan (`USULAN` → `DISAHKAN`), `verifyCitation`, cek `KONFLIK` SK264, & ekstraksi luring |
| `/jalur` | Dua Jalur Komunikasi (Koordinasi MDMC vs. Instruksi Pimpinan) + Eskalasi `>= 30 mnt` + Lapor Naik |
| `/field` | Laporan Lapangan Relawan (simpan luring `localStorage` + antrean sinkronisasi + verifikasi berjenjang) |
| `/asesmen` | Formulir Kaji Cepat / Asesmen Lengkap Bagian I–X |
| `/dampak` | Model Bahaya Konseptual Lahar & Banjir + Estimasi Dampak Kalurahan (rentang `±20%`) + ShakeMap |
| `/kebutuhan` | Mesin Kebutuhan 7 Jenis Bencana (10 Kompetensi, 4 SPM, Fasilitas + Panel Rumus + penanda `unknown`) |
| `/kelas-respons` | Evaluasi Kelas Respons C/B/A + Tabel Kriteria + Sandbox **What-If Kelas A** (non-mutatif) |
| `/qrd` | Quick Response Dispatch (`<= 5 detik`) + Panel `"Mengapa unit ini?"` + Mode Sinyal Putus |
| `/kotak-masuk` | Kotak Masuk Unit: notifikasi pengerahan QRD untuk unit akun yang aktif (Koordinasi ke unit MDMC, tembusan ke Pimpinan, penerusan lewat Jalur Pimpinan PDM → PCM → PRM); Simulasi dan Live terpisah (`GET /api/v1/unit-notices?scope=simulasi|live`, `PATCH /api/v1/unit-notices/[id]`) |
| `/posko` | Poskorwil/Poskorda/Posyan (maks 2 kalurahan), 3 syarat relawan `bertugas`, & ekspor DOCX/PDF |
| `/lazismu` | Penghimpunan Rekening Fiktif, Distribusi Posyan, Laporan Publik Harian, & Tembusan Pusat |
| `/meal` | Klarifikasi Hoaks & Akuntabilitas MEAL (kelompok rentan + kutipan `FIKIH`) |
| `/sitrep` | SITREP Harian A–L + Versi WA (`<= 1.500` karakter) + Ekspor DOCX/PDF |
| `/kesiapan-pilot` | Skor Kesiapan Data 5 PDM DIY, 3 Kebutuhan Pilot, Transparansi Keterbatasan, & Peta 38 PWM |

---

## API Utama

Semua *endpoint* berada di bawah `/api/v1/` (Route Handlers di `src/app/api/v1/`).

| Kelompok | Endpoint |
|---|---|
| Kesehatan & Sistem | `GET health`, `GET system/storage` (status penyimpanan operasional untuk spanduk; tanpa URL/token) |
| Notifikasi (N21-4) | `GET notifications/config` (publik, tanpa rahasia), `GET notifications/outbox` (sesi; MDMC melihat semua, lainnya miliknya), `POST/GET/DELETE notifications/subscribe` (sesi; persetujuan eksplisit `consent:true`), `POST notifications/run` (operator/admin MDMC; pindai eskalasi merah + kirim kotak keluar) |
| Sumber daya (N21-5) | `GET resources` (publik, baca saja; `editableUnits` bila ada sesi), `PUT resources` (sesi; unit pemilik atau Pimpinan induk, selain itu 403 `FORBIDDEN_UNIT`), `POST resources/confirm` (satu ketukan "masih benar"); `qrd?live=1` dan `needs` dengan `live:true` memakai registri sebagai kapasitas Live (Simulasi tidak berubah) |
| Pemantauan dini (N22-1) | `GET hydro` (publik, baca saja, Mode Live): hujan kumulatif 1/3/6 jam + debit sungai model untuk 5 DAS prioritas DIY, usulan internal berlabel, kolom terpisah "Status Resmi" (BMKG CAP), daftar sumber (termasuk yang `tidak_tersedia`); riwayat disimpan di `opsDb` (`hydro_observations`) |
| Pascabencana (N22-2) | `GET postdisaster?mode=&q=&hazard=&from=&to=` (arsip, kandidat, tindak lanjut lewat tenggat, arsip SITREP), `GET/POST postdisaster/[incidentId]` (ruang kerja / tutup insiden; Live hanya untuk insiden Selesai/Arsip, selain itu 409), `PUT .../aar`, `PUT .../recovery`, `GET .../export?format=docx|pdf`; tulis: Simulasi = peran demo MDMC/Pimpinan, Live = sesi login; relawan 403 |
| Latihan (N22-3) | `GET exercise` (skenario + latihan terbaru), `POST exercise` (mulai), `GET exercise/[id]` (inject yang sudah dirilis; kunci terbuka setelah selesai), `POST .../decide` (pelanggaran => 422 + tercatat kesalahan), `POST .../advance`, `POST .../finish` (lembar penilaian), `GET .../report?format=pdf|docx`; hanya Simulasi, peran demo MDMC/Pimpinan |
| Uji pengguna (N22-4) | `GET usability` (agregat publik: partisipan, rata-rata/median SUS, tugas tersulit; kosong => `null`), `POST usability` (kirim sesi anonim; wajib `consent`; kolom nama/kontak dibuang; 422 bila tidak sah); tabel `usability_sessions` di `opsDb` (21 tabel) tanpa kolom identitas |
| Audit & Privasi (N21-3) | `GET audit/verify` (`admin_pusat`; memeriksa rantai hash, opsional `?expectHead=`), `POST privacy/export` dan `POST privacy/erase` (`admin_pusat` + sesi nyata; hapus nyata wajib `confirm:true`, `dryRun:true` hanya menghitung) |
| Autentikasi (N21-2) | `auth/login`, `auth/logout`, `auth/me`, `auth/password` (ganti kata sandi sendiri), `auth/users` (daftar/buat akun, `admin_pusat`), `auth/users/[id]` (aktifkan/nonaktifkan), `auth/users/[id]/reset-password` |
| Live | `live/bmkg`, `live/incidents`, `live/incidents/[id]`, `live/incidents/[id]/impact` (riwayat dampak), `live/incidents/[id]/impact/correction` (POST, koreksi koordinator), `live/incidents/[id]/actions` (kartu tindakan MDMC), `live/incidents/[id]/actions/[cardId]` (POST, tandai/tunda/ground check/kotak keluar DRY_RUN), `live/actions/digest` ("Rekomendasi tindak lanjut" SITREP Live, baca saja), `live/official-import` (GET daftar; POST tempel laporan resmi BNPB/BPBD sebagai USULAN), `live/official-import/[id]` (PATCH koreksi, sahkan, atau tolak per baris), `live/radar`, `live/weather`, `live/air-quality`, `live/volcanoes`, `live/sources`, `live/osint`, `live/verify` |
| Dunia Simulasi | `world/state`, `world/advance`, `world/reset`, `world/fingerprint`, `world/audit`, `sim/incidents` |
| Tata Kelola | `rules`, `rules/extract`, `rules/[id]/ratify`, `lanes/koordinasi`, `lanes/instruksi`, `lanes/report-up`, `lanes/escalations/check` |
| Operasional | `siaga`, `kelas-respons`, `impact`, `needs`, `qrd`, `qrd/dispatch`, `posko`, `asesmen`, `field`, `sitrep`, `meal`, `lazismu`, `pilot-readiness`, `verification-assignments` |
| Tur & Dokumen | `tour/facts/[bab]`, `tour/notes`, `tour/summary`, `docs/export` |

---

## Konfigurasi Lingkungan

Aplikasi berjalan penuh **tanpa** berkas `.env`. Semua variabel berikut opsional:

| Variabel | Kegunaan |
|---|---|
| `MDIS_DB_URL` | Menimpa lokasi basis data (bawaan: `file:./data/mdis.db`; tes Vitest memakai `:memory:`). Bisa diarahkan ke basis data libSQL/Turso jarak jauh. |
| `MDIS_DB_AUTH_TOKEN` | Token autentikasi untuk basis data libSQL jarak jauh. |
| `MDIS_OPS_DB_URL` | Lokasi **opsDb** (riwayat Mode Live, umpan balik berita, penugasan verifikasi, log audit Live). Kosong = berkas saudara simDb (`data/mdis.db` → `data/mdis-ops.db`); `libsql://…` = basis data jarak jauh persisten (disarankan di Vercel). |
| `MDIS_OPS_DB_AUTH_TOKEN` | Token untuk `MDIS_OPS_DB_URL` jarak jauh (rahasia; hanya lewat env). Bila kosong dan URL sama dengan `MDIS_DB_URL`, token `MDIS_DB_AUTH_TOKEN` dipakai. |
| `MDIS_NOTIFY_MODE` | `LIVE` untuk benar-benar mengirim; apa pun selain persis `LIVE` = `DRY_RUN` (bawaan: pesan hanya masuk Kotak Keluar, tidak ada permintaan jaringan). |
| `MDIS_RESOURCE_STALE_HOURS` | Ambang kedaluwarsa entri sumber daya (jam, bilangan bulat 1-720; bawaan 72). Entri lebih tua dianggap `unknown` dan tidak dihitung tersedia. |
| `MDIS_NOTIFY_QUIET_HOURS` / `MDIS_NOTIFY_TZ_OFFSET_MINUTES` / `MDIS_NOTIFY_RATE_PER_HOUR` | Jam tenang `HH:MM-HH:MM` atau `off` (bawaan `22:00-05:00`; hanya pesan non-mendesak ditunda, `peringatan` tidak), selisih zona waktu menit (bawaan `420` = WIB), batas pesan per penerima per jam (bawaan `5`). |
| `MDIS_VAPID_PUBLIC_KEY` / `MDIS_VAPID_PRIVATE_KEY` / `MDIS_VAPID_SUBJECT` | Web Push (pustaka `web-push`, JS murni). Ketiganya wajib agar kanal aktif. Bangkitkan sekali dengan `node -e "console.log(require('web-push').generateVAPIDKeys())"` dan simpan HANYA di env (jangan di repo). |
| `MDIS_TELEGRAM_BOT_TOKEN` | Kanal Telegram opsional (aktif hanya bila terisi dan mode `LIVE`). |
| `MDIS_WHATSAPP_TOKEN` / `MDIS_WHATSAPP_PHONE_NUMBER_ID` | Kanal WhatsApp Business API opsional (keduanya wajib). |
| `MDIS_SESSION_SECRET` | Rahasia (≥ 32 karakter) penanda tangan cookie sesi login Mode Live (N21-2). **Wajib di produksi** (`next start`/Vercel): tanpa itu login menjawab `503 AUTH_NOT_CONFIGURED` dan tidak ada sesi yang sah. Pengembangan tanpa nilai ini memakai rahasia acak sementara per proses (sesi hilang saat server dimulai ulang). Buat dengan `npm.cmd run auth:gen-secret`; isi hanya lewat env. |
| `MDIS_RETENTION_ASSIGNMENT_DAYS` / `MDIS_RETENTION_FIELD_REPORT_DAYS` / `MDIS_RETENTION_INACTIVE_USER_DAYS` / `MDIS_RETENTION_CONSENT_WITHDRAWN_DAYS` | Masa simpan data pribadi dalam hari (bilangan bulat 1–3650; bawaan 180 / 365 / 730 / 365; nilai tidak sah ⇒ bawaan + peringatan). Dipakai `npm.cmd run retention:run` dan ditampilkan di `/privasi` (N21-3). |
| `MDIS_ALLOW_TEST_ACCOUNTS` | `1` = izinkan `auth:seed`/`db:seed` membuat akun uji fiktif saat `NODE_ENV=production` (hanya untuk demo lokal; jangan di server nyata). |
| `MDIS_NEWS_MAX_AGE_HOURS` | Ambang usia berita datar (jam, bilangan positif) yang menggantikan ambang per bahaya (48/72/336 jam, horizon 2x). Kosong/tak valid = ambang per bahaya (N20-2). |
| `MDIS_NEWS_MAX_NATIONAL` | Batas insiden berita nasional per siklus setelah klaster kejadian (bilangan bulat positif, maks. 500). Kosong/tak valid = 80. Dipilih adil per provinsi x bahaya (N25-2). |
| `MDIS_DIST_DIR` / `MDIS_E2E_PORT` | Hanya untuk verifikasi: folder keluaran build terpisah (mis. `.next-verify`) agar `.next` server pengguna tidak tertimpa, dan port server E2E (bawaan `3100`; verifikasi hermetik memakai `3101`). |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` | Mengaktifkan ekstraksi usulan aturan berbasis LLM di `/aturan`; `GEMINI_API_KEY` juga dipakai mesin filter berita. Bila kosong/luring, otomatis memakai preset `"Mode Luring (Siap Pakai)"`. |

### Login Mode Live (N21-2)

- **Hanya aksi tulis Mode Live** (mencatat sinyal, memverifikasi, menugaskan relawan, umpan balik berita, mengaktifkan kembali sumber, pengesahan kandidat kamus, dsb.) yang menuntut sesi login; tanpa sesi server menjawab **HTTP 401 `SESSION_REQUIRED`** (peran salah = **403**). Rute baca-saja, **Mode Simulasi**, dan Tur 20 Bab tetap terbuka tanpa login. Sakelar peran demo di bilah atas hanya untuk Mode Simulasi dan **tidak** memberi akses tulis ke data Live.
- **Menyiapkan:** `npm.cmd run auth:gen-secret` → isi `MDIS_SESSION_SECRET` di lingkungan server. Akun pertama: `npm.cmd run auth:seed` (16 akun uji fiktif untuk demo lokal) atau `npm.cmd run auth:create-user -- --username=admin.demo@mdmc.test --role=admin_pusat --name="Admin Demo"`. Kata sandi acak dicetak **sekali** ke konsol dan tidak pernah disimpan di repo; akun buatan admin wajib mengganti kata sandi sekali pakai saat masuk pertama. Hanya `admin_pusat` yang dapat membuat/menonaktifkan akun atau menyetel ulang kata sandi lewat `api/v1/auth/users`.
- **Keamanan:** kata sandi di-hash `scrypt` (`node:crypto`, tanpa pustaka native); cookie `mdis_session` `HttpOnly; SameSite=Lax; Path=/` (+`Secure` bila HTTPS/`x-forwarded-proto: https`), kedaluwarsa tak-aktif 8 jam dan mutlak 24 jam; pembatasan percobaan gagal (per klien, per klien+pengguna, dan kunci akun sementara). Batasan yang diketahui dicatat di `docs/LIMITATIONS.md`.
- **Pengujian E2E:** `playwright.config.ts` membuat `MDIS_SESSION_SECRET` acak per jalankan bila belum ada; server uji harus dijalankan oleh Playwright (jangan memakai ulang server lain yang rahasianya berbeda).

### Log audit berantai & data pribadi (N21-3)

- **Audit tak-dapat-diubah:** `audit_logs_ops` hanya bertambah; setiap baris menyimpan `hash = sha256(prevHash + canonicalJson(entri))`. Tidak ada rute ubah/hapus. Periksa dengan `npm.cmd run audit:verify` atau `GET /api/v1/audit/verify` (`admin_pusat`). Catat `headHash` di luar basis data dan berikan sebagai `--expect-head` agar pemotongan ekor terdeteksi. Cakupan: login/akun, aksi tulis Mode Live (status siklus hidup, OSINT, verifikasi, penugasan, laporan lapangan Live, pengerahan QRD Live), umpan balik berita, kamus usulan, pemantau sumber, ekspor/hapus data, retensi, persetujuan, cadangan/pemulihan.
- **Minimisasi:** nama, kontak, dan catatan petugas hanya tampil untuk unit MDMC dan Pimpinan PWM/PDM yang sudah **login**; selain itu (anonim, peran demo, PCM/PRM, relawan, Lazismu, AUM) tersamar. Linimasa dan umpan Live publik tidak lagi memuat nama petugas/pelapor.
- **Hak subjek data:** hanya `admin_pusat` dengan sesi nyata dapat mengekspor/menganonimkan data (`privacy/export`, `privacy/erase`); tercatat di audit dengan pengenal pseudonim.
- **Retensi terjadwal:** jadwalkan `npm.cmd run retention:run` (mis. Task Scheduler Windows harian); coba dulu dengan `-- --dry-run`.

### Notifikasi relawan (N21-4)

- **Kotak keluar `notification_outbox`:** status `DIANTRIKAN` / `TERKIRIM` / `GAGAL` / `DITAHAN_BELUM_SETUJU`. Tanpa persetujuan aktif (tujuan `notifikasi_relawan`, per kanal) pesan **ditahan** dan tidak pernah dikirim. Pemicu idempoten (kunci unik per pemicu+penerima+kanal), batas laju per penerima, dan jam tenang yang dapat diatur.
- **Pemicu:** penugasan ground check (N17), eskalasi merah (Awas ≥ 30 menit tanpa konfirmasi lapangan/pengerahan; dijalankan oleh `POST notifications/run` atau `npm.cmd run notify:run`), dan usulan Kelas Respons Live pada persetujuan pengerahan QRD.
- **Aturan domain:** pesan unit MDMC berjenis **Koordinasi** (permintaan jenis `instruksi` ditolak dengan pesan SK PP 264/2012); penerima PCM/PRM **tidak dihubungi langsung** (hanya jalur Pimpinan); label **Internal MDMC (usulan)** pada pesan yang menyebut siaga/kelas.
- **Mode `DRY_RUN` bawaan:** tidak ada permintaan jaringan; pesan dapat dilihat di `/notifikasi`. Tes TIDAK PERNAH mengirim pesan sungguhan (semua adapter diuji dengan tiruan). Alamat kanal (langganan/chat id/nomor) adalah data pribadi: tidak masuk cadangan, audit, atau log, dan dihapus saat persetujuan ditarik.

### Registri sumber daya mandiri (N21-5)

- **Tabel `resource_registry` (opsDb):** satu baris per (unit, jenis): jumlah, status (	ersedia/ertugas/	idak_tersedia), keyakinan, pengisi (id pseudonim + peran) dan cap waktu. Tidak ada nama orang.
- **Kedaluwarsa = unknown:** entri lebih tua dari ambang (MDIS_RESOURCE_STALE_HOURS, bawaan 72 jam) dan unit tanpa entri dihitung unknown: tidak dijumlahkan sebagai tersedia dan tidak menurunkan Kelas Respons (aturan domain 8). Aset AUM tetap unknown di Mode Live karena belum ada registrinya.
- **Hak ubah:** unit pemilik (mis. mdmc_pdm_sleman) atau Pimpinan induknya; unit lain termasuk dmin_pusat mendapat 403 FORBIDDEN_UNIT. Relawan hanya membaca. Setiap perubahan dan konfirmasi masuk log audit berantai.
- **Pengingat:** 
otify:run / POST notifications/run membuat Koordinasi permintaan_data kepada penerima unit yang entri terbarunya >= 2/3 ambang (48 jam bawaan), sekali per hari, hanya bagi penerima yang menyetujui; PCM/PRM tidak dihubungi langsung.
- **Kapasitas Live:** panel perintah insiden Live memanggil qrd dan 

### Pemantauan dini hidrologi & cuaca (N22-1)

- **Tombol `Pemantauan Dini`** di panel kiri-atas Peta Radar (Mode Live saja) membuka dialog; panel yang sama tampil di `/dampak` untuk insiden Live. Dimuat malas (chunk terpisah), sehingga JS awal Beranda tidak membesar.
- **Sumber yang terbukti tanpa API key (probe 2026-12-13):** Open-Meteo (hujan per jam hasil model) dan Open-Meteo Flood (debit sungai model GloFAS); peringatan resmi dari BMKG CAP nowcast. **Tidak tersedia:** pos duga air/TMA BBWS Serayu-Opak, pos hujan PUPR, API BPPTKG, dan prakiraan BMKG per kelurahan (pemetaan DAS tidak diverifikasi) — tercatat dengan alasan di panel dan `docs/LIMITATIONS.md` §12.
- **Kejujuran data:** hujan/debit adalah keluaran model (bukan pos pengamatan) dan tidak punya ambang resmi (`null`, tidak pernah angka tebakan); nilai hilang tampil `tidak tersedia`, bukan 0; tren memerlukan >= 3 pembacaan. Tanpa jaringan: pembacaan tersimpan terakhir (berlabel `tersimpan`) atau `Data tidak tersedia`.
- **Pemisahan:** usulan internal selalu `Internal MDMC (usulan)` (warna siaga baku BMKG); status resmi hanya di kolom `Status Resmi` dari BMKG. Data ini tidak masuk `facts.ts`/Simulasi dan tidak mengubah sidik jejak dunia.

### Fase pascabencana: AAR, rehabilitasi-rekonstruksi, arsip (N22-2)

- **Alur:** `/arsip` -> "Tutup insiden dan buka ruang kerja" -> `/arsip/[incidentId]`: AAR (direncanakan, terjadi, kesenjangan, penyebab), tindakan perbaikan (penanggung jawab = **jabatan**, bukan nama orang; tenggat), butir rehabilitasi-rekonstruksi (hunian, sanitasi, sekolah, fasilitas ibadah, mata pencaharian; status; perkiraan biaya; rujukan Lazismu tanpa nomor rekening), dan ekspor laporan DOCX/PDF.
- **Dua mode, dua tabel:** Simulasi memakai `sim_aar`/`sim_recovery` (simDb, ikut dikosongkan oleh reset dunia, tidak menulis `world_events`, sidik jejak tetap); Live memakai `live_aar`/`live_recovery` (opsDb) dan hanya untuk insiden yang sudah ditandai `SELESAI_ARSIP` oleh koordinator (selain itu 409). Biaya yang belum diperkirakan disimpan `null` (tampil "Belum diperkirakan"), bukan 0; biaya Simulasi berlabel `SIMULASI`.
- **Pengingat:** tindak lanjut Live yang lewat tenggat dan memiliki "unit penerima" memicu Koordinasi `informasi` lewat kotak keluar N21 (`notify:run`), hanya bagi penerima yang menyetujui; PCM/PRM tidak dihubungi langsung. Pada Simulasi, tindak lanjut lewat tenggat tampil di panel `/arsip`.
- **Dasar aturan:** panel keputusan memakai `<DasarAturan decision="pascabencana" />`; belum ada aturan `DISAHKAN` sehingga tampil "Belum ada aturan yang disahkan - keputusan ini bersifat demo".

### Mode Latihan tabletop (N22-3)

- **Alur:** `/latihan` -> pilih skenario (preset DIY) dan variasi 1-3 -> 5 inject dirilis fasilitator ("Rilis inject berikutnya") pada jam latihan T+menit -> peserta memutuskan tiap inject (Kelas Respons usulan, jalur komunikasi, Poskor/Posyan, QRD) -> "Selesaikan latihan" menampilkan lembar penilaian dan laporan PDF/DOCX.
- **Deterministik:** skrip (urutan opsi, jitter menit, kalurahan benar) dibangun murni oleh `src/lib/engines/exercise.ts` dari `createStream(seed, "exercise:<skenario>:v<variasi>")`; seed dan skenario sama menghasilkan skrip identik. Id latihan diturunkan dari jam dunia, bukan UUID.
- **Penilaian (0-100):** ketepatan keputusan 30%, jalur komunikasi 25%, kepatuhan 20% (setiap pelanggaran -25), kecepatan 15% (diputuskan sebelum inject berikutnya dirilis), penggunaan dasar aturan 10% (membuka "Lihat dasar aturan"). Opsi yang menerbitkan Instruksi atas nama MDMC ditolak **HTTP 422** dengan pesan baku `Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)`, tetapi dicatat sebagai kesalahan; PCM/PRM langsung dan "Kelas Respons sebagai status resmi" juga pelanggaran.
- **Isolasi:** tabel `sim_exercise`/`sim_exercise_decision` (simDb, dikosongkan reset dunia), tidak menulis `world_events`, sidik jejak tetap `95b4a7c1...e920`; Live hanya menampilkan pemberitahuan.
eeds dengan live sehingga memakai registri; Mode Simulasi tetap memakai data seed (sidik jejak dunia tidak berubah).

---

### Audit mutu: keamanan, privasi, aksesibilitas (N24-2)

- **Header keamanan** semua respons (`next.config.ts` <- `src/lib/security/headers.ts`): `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, dan CSP sebagian (`frame-ancestors`, `object-src`, `base-uri`, `form-action`).
- **Penjaga laju per-IP** (dalam memori) pada rute tulis publik `citizen-reports`, `usability`, `briefing/ask`: lewat batas -> HTTP 429 `RATE_LIMITED` + `Retry-After`. Semua rute tulis lain wajib sesi/peran (dijaga `tests/unit/n24-security-audit.test.ts`).
- **Privasi:** `npm.cmd run audit:privacy` (tambahkan `-- --history` untuk riwayat git) harus 0 temuan; contoh negatif yang disengaja memakai penanda `privacy-scan:allow` + alasan.
- **Aksesibilitas/luring:** `tests/e2e/n24-audit-mutu.spec.ts` (axe 0 serius/kritis di 28 rute desktop dan 10 rute 390 px, papan ketik, luring Simulasi+Live). Angka performa: `docs/PERF-MASTER.md`.

## Deploy ke Vercel

Proyek siap di-*deploy* ke Vercel tanpa konfigurasi tambahan:

- Saat `VERCEL` terdeteksi dan `MDIS_DB_URL` tidak diisi, basis data SQLite dibuat di direktori sementara (`os.tmpdir()/mdis.db`) dan **di-seed otomatis saat *cold start***. Data ini **tidak persisten** antar-instance.
- Untuk data persisten, isi `MDIS_DB_URL` (mis. `libsql://...`) dan `MDIS_DB_AUTH_TOKEN`.
- **Dua penyimpanan (N21-1).** `simDb` = dunia simulasi deterministik (boleh dibuat ulang kapan saja; `world/reset` hanya menyentuh ini). `opsDb` = data operasional Mode Live yang harus selamat (kejadian + linimasa, umpan balik berita, kamus usulan, kesehatan sumber, penugasan verifikasi, cache BMKG, sinyal OSINT, log audit Live). Di Vercel **isi `MDIS_OPS_DB_URL`** (+ `MDIS_OPS_DB_AUTH_TOKEN`) ke basis data libSQL/Turso; bila tidak, `opsDb` berada di direktori sementara dan antarmuka menampilkan spanduk jujur **"Penyimpanan sementara — riwayat insiden dapat hilang"** (di `/sumber-data` dan panel Live beranda).
- **Migrasi sekali jalan** untuk pemasangan lama yang sudah punya riwayat Live di `data/mdis.db`: `npm.cmd run db:migrate:ops` (idempoten; tabel lama di simDb dibiarkan tidak aktif, tidak dihapus). Cadangan rutin: `npm.cmd run db:backup`; pemulihan: `npm.cmd run db:restore -- --latest` (tambahkan `--replace` bila target sudah berisi). Folder `data/backup/` tidak masuk git.
- Berkas data yang dibutuhkan API (`data/region/diy`, `data/fiktif`, `data/aturan`, `docs/NASKAH-PRESENTER.md`) sudah disertakan lewat `outputFileTracingIncludes` di `next.config.ts`.

---

## Struktur Proyek

```
MDMC/
├── data/            # SQLite lokal, GeoJSON wilayah DIY, nama fiktif, korpus aturan
├── docs/            # Manual pengguna, keterbatasan, naskah presenter, penyimpangan
├── scripts/         # Otomasi lintas-OS (db, region, check-static, verify) via tsx
├── src/
│   ├── app/         # Rute halaman & API (Next.js App Router)
│   ├── components/  # Komponen UI (peta radar, tur, direktori, modul)
│   ├── db/          # Skema Drizzle, koneksi libSQL, seed
│   └── lib/
│       ├── world/   # Dunia simulasi deterministik + facts.ts (sumber fakta tunggal)
│       ├── engines/ # Mesin domain (siaga, kelas respons, kebutuhan, aturan, QRD, ...)
│       ├── live/    # Sumber data live, agregator, filter berita, persistensi
│       ├── tour/    # Mesin Tur 20 Bab
│       └── ...      # auth, map, radar, region, constants, types
├── tests/           # Vitest (unit/) & Playwright (e2e)
├── AGENTS.md        # Konstitusi agen & 10 aturan domain mutlak
├── MASTER-PROMPT.md # Spesifikasi desain lengkap & kartu kerja S-00–S-12
└── PROGRESS.md      # Pelacak estafet antar-sesi
```

---

## Aturan Kontribusi

Sebelum mengubah kode, baca [`AGENTS.md`](AGENTS.md). Ringkasnya:

- **TDD wajib** untuk mesin domain, dunia simulasi, dan API; jangan pakai `.skip`/`.only`.
- Jangan klaim selesai sebelum `npm.cmd run verify` keluar dengan exit `0`.
- Jangan pakai `new Date()`, `Date.now()`, atau `Math.random()` di `src/lib/world/` & `src/lib/engines/` (gunakan `worldNow(db)` dan `createStream(seed, name)`).
- Jangan pasang pustaka native (`better-sqlite3`, `sqlite3`, dsb.); otomasi lewat skrip `tsx`, bukan perintah shell Unix.
- Gunakan `path.join()`/`path.resolve()` untuk path berkas.
- Catat penyimpangan dari spesifikasi di [`docs/DEVIATIONS.md`](docs/DEVIATIONS.md).

---

## Dokumentasi Pendukung

- **[Panduan Pengguna & Presenter](docs/USER_MANUAL.md)**: langkah operasional setiap modul, 16 peran RBAC, kontrol Tur 20 Bab, pintasan keyboard, dan tips presentasi 2 layar luring.
- **[Transparansi Keterbatasan](docs/LIMITATIONS.md)**: batasan model bahaya konseptual, data simulasi, tata kelola demo, infrastruktur SQLite vs. produksi nasional, serta 3 kebutuhan Pilot DIY.
- **[Naskah Presenter 20 Bab](docs/NASKAH-PRESENTER.md)**: naskah bicara bab demi bab dan daftar Q&A untuk Pimpinan MDMC PP.
- **[Catatan Penyimpangan Teknis](docs/DEVIATIONS.md)**: log penyesuaian teknis implementasi lintas sesi.
- **[Audit Perbandingan Disaster Radar vs. MDIS](docs/AUDIT-PERBANDINGAN-DISASTER-RADAR-VS-MDIS.pdf)**: dasar Fase N18.
- **[Buku Besar Master Run N19-N24](docs/MASTER-LEDGER.md)**: status, hash commit, dan metrik tiap kartu; **[Anggaran & Pengukuran Performa](docs/PERF-MASTER.md)**; **[Audit Tur vs. GAMADA](docs/AUDIT-TUR-GAMADA-VS-MDIS.md)** dan **[Audit Filter Berita](docs/AUDIT-FILTER-BERITA.md)**. Track G (N25, cakupan berita nasional dan penilaian dampak): **[Metode Penilaian Dampak](docs/METODE-PENILAIAN-DAMPAK.md)**, **[Audit Dampak](docs/AUDIT-DAMPAK.md)**, **[Audit Cakupan N25](docs/AUDIT-COVERAGE-N25.md)**, **[Data Paparan](docs/DATA-PAPARAN.md)**, **[Kalibrasi Dampak](docs/KALIBRASI-DAMPAK.md)**, dan **[Panduan Tinjauan Ambang](docs/PANDUAN-TINJAUAN-AMBANG.md)**.
- **[Pelacak Estafet](PROGRESS.md)**: progres dan metrik verifikasi seluruh sesi & fase.
