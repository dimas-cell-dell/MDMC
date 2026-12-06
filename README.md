# MDIS — MDMC Disaster Intelligence System

**MDIS (MDMC Disaster Intelligence System)** adalah prototipe sistem intelijen kebencanaan dan komando respons cepat untuk **MDMC / Lembaga Resiliensi Bencana Pimpinan Pusat Muhammadiyah**, dirancang untuk presentasi validasi konsep di hadapan Pimpinan MDMC PP menuju **Pilot 3 Bulan di MDMC Wilayah DIY** dan replikasi nasional ke **38 Pimpinan Wilayah Muhammadiyah (PWM)**.

---

## Ringkasan Kapabilitas Utama

1. **Arsitektur Hybrid Terisolasi (`Mode Pantau Live` ↔ `Mode Simulasi DIY`)**
   - **Mode Pantau Live:** Mengambil *feed* resmi publik gempa BMKG (`data.bmkg.go.id` TEWS) dengan *cache* 5 menit melalui `GET /api/v1/live/bmkg`, lengkap dengan *fallback* otomatis `"Cache Luring"` saat tanpa internet, berdampingan dengan **Peta Jalan Nasional 38 PWM**.
   - **Mode Simulasi DIY (`Satu Hari di MDMC DIY`):** Dunia simulasi deterministik (`seed = 2026`, jam virtual Senin, 7 Desember 2026, `05:30–22:00 WIB`, 17 *beat* + 20 reaksi berantai `W01`–`W20`) yang terisolasi penuh dari data *live*.
2. **Satu Sumber Fakta & Determinisme Penuh**
   - Seluruh angka pada antarmuka, narasi Tur 20 Bab, SITREP A–L & WA, Ringkasan Hari, serta ekspor DOCX/PDF ditarik dari `src/lib/world/facts.ts`.
   - Sidik jejak SHA-256 (`GET /api/v1/world/fingerprint`) identik secara *byte* pada setiap putaran dengan `seed=2026` (`95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` pada 22:00 WIB).
   - Seluruh direktori `src/lib/world/` dan `src/lib/engines/` bebas `new Date()`, `Date.now()`, dan `Math.random()` (ditegakkan otomatis oleh `npm run check:static`).
3. **Tata Kelola Persyarikatan & 10 Aturan Domain Mutlak**
   - Pemisahan tegas **Status Internal MDMC (usulan)** (Tingkat Siaga 4 warna RGB Perban BMKG No. 9/2022 & Kelas Respons C/B/A) vs. kolom terpisah **Status Resmi** BMKG/PVMBG/BNPB/BPBD.
   - **Pustaka Aturan (`/aturan`):** 20 aturan bawaan dari 8 dokumen korpus (termasuk `PDB2019`, `ADART`, `QUPP2013`, `SK264`, `QORTOM`, `SE2013`, `PBMKG9`, `FIKIH`), seluruhnya lahir sebagai `USULAN`, diverifikasi `verifyCitation`, cek konflik tata urutan `SK PP 264/2012`, dan disahkan klik manusia oleh `pimpinan_pwm` atau `admin_pusat`.
   - **Dua Jalur Komunikasi (`/jalur`):** Lembaga (MDMC) hanya menerbitkan **Koordinasi**; penerbitan **Instruksi** oleh MDMC ditolak backend **HTTP 422** (`"Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)"`). Jalur instruksi mengalir berjenjang `PP → PWM → PDM → PCM → PRM` dengan eskalasi merah otomatis `>= 30 menit` dan **Lapor Naik (`ReportUp`)** hingga PP (termasuk *fallback* PWM `R-PDB-KAJICEPAT-ALT`).
4. **Operasional Kebencanaan Ujung-ke-Ujung**
   - Model bahaya konseptual Lahar Dingin Kali Gendol–Boyong (`mdis-lahar-0.1`, `probability_validated=false`) & Banjir Kali Opak–Oyo dengan `@turf/turf` (`/dampak`).
   - Mesin Kebutuhan 7 Jenis Bencana → 10 Kompetensi Relawan, 4 SPM (3 standar Sphere 2018 berlabel `BERSUMBER`), Fasilitas, Panel `"Rumus"`, & kejujuran kapasitas `unknown` (`/kebutuhan`).
   - Kelas Respons C/B/A anti-turun otomatis + Panel **What-If Kelas A** non-mutatif (`/kelas-respons`).
   - **Quick Response Dispatch (`/qrd`)** memilih unit MDMC/RS PKU/AUM/Ortom terdekat `<= 5 detik` + **Mode Sinyal Putus** (naskah radio ORARI/RAPI).
   - **Poskor/Posyan (`/posko`)** dengan lokasi AUM di luar zona bahaya, batas maks 2 kalurahan/Posyan, 3 syarat relawan `bertugas`, serta ekspor DOCX & PDF berwatermark `"DRAF · SIMULASI"`.
   - **Asesmen I–X (`/asesmen`) & Laporan Lapangan Luring (`/field`)**, **SITREP A–L & WA (`<= 1.500` karakter) (`/sitrep`)**, **MEAL & Klarifikasi Hoaks (`/meal` + `FIKIH`)**, **Lazismu (`/lazismu`, rekening fiktif & tembusan Pusat)**, serta **Kesiapan Pilot 5 PDM DIY & 38 PWM Nasional (`/kesiapan-pilot`)**.
5. **Tur Otomatis 20 Bab (`/tur`) — 100% Luring**
   - Memutar seluruh cerita `"Satu Hari di MDMC DIY"` (`05:30–22:00 WIB`) lewat `Stage.tsx` (`<iframe>` *same-origin* + `postMessage`), `Spotlight`, `Constellation` 14 modul, jendela presenter terpisah `/tur/notes` (`BroadcastChannel`), mode **Ambil Alih**, serta Ringkasan Akhir Hari + PDF 2 halaman.

---

## Stack Teknologi (Windows-Friendly, 100% TypeScript)

| Lapisan | Teknologi |
|---|---|
| Framework & Bahasa | Next.js 15 App Router, React 19, TypeScript (`strict: true`) |
| Tampilan & Grafik | Tailwind CSS v4, `lucide-react`, `recharts` |
| Peta & Geospasial | `maplibre-gl`, `@turf/turf` (100% mampu luring) |
| Basis Data & ORM | SQLite lokal via `@libsql/client` (`file:./data/mdis.db`) + `drizzle-orm` *(bebas kompilasi C++ / `better-sqlite3`)* |
| Ekspor Dokumen | `docx` (DOCX) & `pdf-lib` (PDF berwatermark `"DRAF · SIMULASI"`) |
| AI Asistif (Opsional) | `GEMINI_API_KEY` atau `OPENAI_API_KEY` (otomatis jatuh ke preset `"Mode Luring (Siap Pakai)"` bila kosong/luring) |
| Pengujian & Otomasi | Vitest (unit/integrasi API), Playwright (E2E & Tur 20 Bab), `tsx`, `cross-env` |

---

## Panduan Cepat Menjalankan di Windows (PowerShell)

> **Catatan Windows PowerShell:** Apabila kebijakan eksekusi skrip PowerShell memblokir `npm.ps1`, gunakan biner standar **`npm.cmd`** (perintah di `package.json` tetap lintas-OS).

### 1. Instalasi Dependensi & Penyiapan Database
```powershell
npm.cmd install
npm.cmd run db:reset
```
Perintah `db:reset` akan membuat/mereset berkas SQLite lokal `data/mdis.db`, mendorong skema Drizzle, dan mengisi data awal secara idempoten (44 unit organisasi persyarikatan, 20 aset AUM DIY, 64 personil fiktif dari 360 nama `data/fiktif/nama.csv`, serta 20 aturan tata kelola `USULAN` dari `data/aturan/korpus-referensi.json`).

### 2. Mode Pengembangan (`dev`)
```powershell
npm.cmd run dev
```
Buka `http://127.0.0.1:3000` di peramban.

### 3. Mode Produksi (Disarankan untuk Presentasi Luring)
```powershell
npm.cmd run build
npm.cmd run start
```
Lalu buka:
- Beranda (Live / Simulasi): `http://127.0.0.1:3000/`
- Tur Otomatis 20 Bab: `http://127.0.0.1:3000/tur`
- Catatan Presenter (layar ke-2): `http://127.0.0.1:3000/tur/notes`

---

## Daftar Skrip `npm`

| Skrip | Fungsi |
|---|---|
| `npm.cmd run dev` | Menjalankan server pengembangan Next.js |
| `npm.cmd run build` | Membangun bundel produksi Next.js (termasuk pemeriksaan tipe TS strict) |
| `npm.cmd run start` | Menjalankan server produksi Next.js |
| `npm.cmd run db:push` | Mendorong skema SQLite/Drizzle ke `data/mdis.db` |
| `npm.cmd run db:seed` | Mengisi data awal secara idempoten |
| `npm.cmd run db:reset` | Menghapus lalu membangun ulang `data/mdis.db` + seed bersih |
| `npm.cmd run region:diy` | Menyusun paket wilayah GeoJSON DIY (`data/region/diy/`) |
| `npm.cmd run check:static` | Memeriksa 0 pelanggaran determinisme (`world/` & `engines/`) dan larangan pustaka native C++ |
| `npm.cmd run test:unit` | Menjalankan seluruh rangkaian tes unit & integrasi API (Vitest) |
| `npm.cmd run test:e2e` | Menjalankan seluruh tes E2E Playwright (Tur 20 Bab, audit tombol mati, & anggaran performa) |
| `npm.cmd run verify` | Gerbang verifikasi terpadu: `check:static` → `test:unit` → `build` → `test:e2e` (exit `0`) |

---

## Peta Rute Antarmuka Utama

| Rute | Modul / Kegunaan |
|---|---|
| `/` | Beranda Hybrid: Mode Pantau Live (BMKG TEWS + 38 PWM) & Mode Simulasi DIY (MapDIY + kontrol jam dunia) |
| `/tur`, `/tur/[bab]`, `/tur/ringkasan` | Tur Otomatis 20 Bab (`05:30–22:00`), lompat bab deterministik, & Ringkasan Hari + PDF 2 halaman |
| `/tur/notes` | Jendela Catatan Presenter & Q&A Pimpinan (sinkron 2 arah via `BroadcastChannel`) |
| `/siaga` | Tingkat Siaga MDMC (4 RGB BMKG) terpisah dari Status Resmi + Panel `"Mengapa?"` |
| `/aturan` | Pustaka Aturan (`USULAN` → `DISAHKAN`), `verifyCitation`, cek `KONFLIK` SK264, & ekstraksi luring |
| `/jalur` | Dua Jalur Komunikasi (Koordinasi MDMC vs. Instruksi Pimpinan) + Eskalasi `>= 30 mnt` + Lapor Naik |
| `/field` | Laporan Lapangan Relawan (simpan luring `localStorage` + antrean sinkronisasi + verifikasi berjenjang) |
| `/asesmen` | Formulir Kaji Cepat / Asesmen Lengkap Bagian I–X (termasuk Bag. VIII AUM & logika bersyarat) |
| `/dampak` | Model Bahaya Konseptual Lahar & Banjir + Estimasi Dampak Kalurahan (rentang `±20%`) |
| `/kebutuhan` | Mesin Kebutuhan 7 Jenis Bencana (3 Tab: 10 Kompetensi, 4 SPM, Fasilitas + Panel Rumus + penanda `unknown`) |
| `/kelas-respons` | Evaluasi Kelas Respons C/B/A + Tabel Kriteria + Sandbox **What-If Kelas A** (non-mutatif) |
| `/qrd` | Quick Response Dispatch (`<= 5 detik`) + Panel `"Mengapa unit ini?"` + Mode Sinyal Putus (naskah radio) |
| `/posko` | Poskorwil/Poskorda/Posyan (maks 2 kalurahan), 3 syarat relawan `bertugas`, & ekspor DOCX/PDF |
| `/lazismu` | Penghimpunan Rekening Fiktif, Distribusi Posyan, Laporan Publik Harian, & Tembusan Pusat |
| `/meal` | Panel Klarifikasi Hoaks (Data-Informasi) & Akuntabilitas MEAL (kelompok rentan + kutipan `FIKIH`) |
| `/sitrep` | SITREP Harian Lengkap A–L + Versi WA (`<= 1.500` karakter) + Ekspor DOCX/PDF |
| `/kesiapan-pilot` | Skor Kesiapan Data 5 PDM DIY, 3 Kebutuhan Pilot, Transparansi Keterbatasan, & Peta 38 PWM |

---

## Konfigurasi Lingkungan (Opsional)

Aplikasi berjalan penuh tanpa berkas `.env`. Variabel lingkungan berikut bersifat opsional:

- `MDIS_DB_URL`: Menimpa lokasi basis data SQLite (bawaan: `file:./data/mdis.db`; tes Vitest memakai `:memory:`).
- `GEMINI_API_KEY` atau `OPENAI_API_KEY`: Mengaktifkan ekstraksi usulan aturan berbasis LLM di `/aturan` (bila kosong atau luring, otomatis menggunakan preset terverifikasi berlabel `"Mode Luring (Siap Pakai)"`).

---

## Dokumentasi Pendukung

- **[Panduan Pengguna & Presenter (`docs/USER_MANUAL.md`)](docs/USER_MANUAL.md)** — Langkah operasional setiap modul, 16 peran RBAC, kontrol Tur 20 Bab, pintasan keyboard, dan tips presentasi 2 layar luring.
- **[Transparansi Keterbatasan (`docs/LIMITATIONS.md`)](docs/LIMITATIONS.md)** — Batasan model bahaya konseptual, data simulasi, tata kelola demo, infrastruktur SQLite vs. produksi nasional, serta 3 kebutuhan Pilot DIY.
- **[Naskah Presenter 20 Bab (`docs/NASKAH-PRESENTER.md`)](docs/NASKAH-PRESENTER.md)** — Naskah bicara bab demi bab dan daftar Q&A untuk Pimpinan MDMC PP.
- **[Catatan Penyimpangan Teknis (`docs/DEVIATIONS.md`)](docs/DEVIATIONS.md)** — Log penyesuaian teknis implementasi lintas sesi.
- **[Pelacak Estafet (`PROGRESS.md`)](PROGRESS.md)** — Ringkasan progres dan metrik verifikasi `S-00` s.d. `S-12`.
