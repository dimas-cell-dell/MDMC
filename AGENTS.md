# AGENTS.md — Konstitusi Agen MDIS (MDMC Disaster Intelligence System)

> **WAJIB DIBACA DI AWAL SETIAP SESI.**
> Dokumen ini adalah konstitusi permanen proyek MDIS. Seluruh aturan di bawah ini bersifat **mutlak** dan berlaku pada setiap sesi (`Sesi 1` s.d. `Sesi 9`) dan setiap kartu kerja (`S-00` s.d. `S-12`). Tidak ada instruksi sementara yang boleh melanggar dokumen ini.

---

## 1. Protokol Pemicu Estafet (`lanjut` / `lanjut,` / `/lanjut`)

Jika pengguna mengetik pesan singkat **`lanjut`**, **`lanjut,`**, **`Lanjut`**, atau **`/lanjut`** (dengan atau tanpa tanda baca tambahan), agen **WAJIB** langsung mengeksekusi protokol estafet berikut secara otomatis tanpa meminta konfirmasi ulang:

1. **Baca Memori Proyek:**
   - Baca `AGENTS.md` (file ini).
   - Baca `PROGRESS.md` untuk mengidentifikasi **Sesi aktif** dan **kartu kerja berikutnya** yang berstatus belum selesai (`[ ]`).
   - Jalankan pemeriksaan git (`git status` dan `git log -n 5`) untuk memverifikasi kondisi repositori terakhir.
2. **Muat Konteks Spesifikasi Terfokus:**
   - Buka `MASTER-PROMPT.md` dan baca bagian spesifikasi teknis serta daftar tugas/tes yang relevan dengan **Sesi aktif** tersebut.
3. **Eksekusi Sesi Aktif:**
   - Kerjakan seluruh kartu kerja yang termasuk dalam **1 Sesi aktif** secara berurutan (misalnya Sesi 2 mengerjakan `S-01` lalu `S-02`) dengan menerapkan disiplin TDD dan verifikasi penuh (§3).
   - Setiap 1 kartu kerja selesai dan seluruh tesnya lulus, lakukan **1 `git commit`** tersendiri dengan format `feat(S-XX): <ringkasan singkat dalam Bahasa Indonesia>`.
4. **Perbarui Memori Estafet (`PROGRESS.md`):**
   - Sebelum menutup sesi, perbarui `PROGRESS.md`: centang (`[x]`) kartu yang lulus, catat hash commit terakhir, catat nilai verifikasi penting (seperti `fingerprint` dunia simulasi atau jumlah tes lulus), dan perbarui kolom **"Sesi Berikutnya"**.
   - Commit pembaruan `PROGRESS.md` (atau sertakan dalam commit terakhir sesi tersebut).
5. **Berhenti di Gerbang (`⛔`) & Tutup Laporan:**
   - Setelah seluruh kartu dalam **1 Sesi aktif** selesai dan terverifikasi, **BERHENTI TOTAL**. Jangan melompat ke sesi berikutnya.
   - Tutup laporan dengan ringkasan hasil verifikasi nyata (jumlah tes lulus, status build, dan nilai metrik wajib) serta kalimat penutup:
     > *"Sesi [N] selesai dan `PROGRESS.md` sudah diperbarui. Silakan buka **Chat Baru** lalu ketik **`lanjut`** untuk memulai Sesi [N+1]."*

**Pengecualian Master Run:** selama `docs/MASTER-LEDGER.md` memuat kartu belum selesai dan pemilik proyek telah menyetujui `prompt_master_n19_n24_eksekusi_berkelanjutan.md`, agen melanjutkan ke kartu berikutnya tanpa berhenti di gerbang ⛔; seluruh aturan lain tetap berlaku.

---

## 2. Lingkungan Kerja & Pagar Teknis Windows (PowerShell)

Proyek ini dikembangkan dan dijalankan pada **Windows (PowerShell)** dengan stack **Next.js Full-Stack (TypeScript)**.

1. **Larangan Perintah Shell Linux/macOS:**
   - **DILARANG** menjalankan perintah khusus Unix/Linux secara langsung di terminal Windows, termasuk namun tidak terbatas pada: `rm -rf`, `cp -r`, `mv`, `touch`, `export VAR=val`, `grep`, `sed`, `awk`, `chmod`, `cat <<EOF`, atau chaining `&&` yang tidak kompatibel dengan PowerShell lama.
2. **Otomasi Lintas-OS via `npm scripts` & Node/TS:**
   - Seluruh operasi otomasi (hapus folder/DB, reset & seed database, pemeriksaan statis, verifikasi menyeluruh) **WAJIB** dibungkus ke dalam skrip Node/TypeScript (`tsx scripts/...`) dan dipanggil melalui `npm run <script>`.
3. **Variabel Lingkungan & Path File:**
   - Gunakan `cross-env` di `package.json` setiap kali menyetel variabel lingkungan (mis. `cross-env NODE_ENV=test ...`).
   - Di seluruh kode TypeScript, selalu gunakan `path.join()` atau `path.resolve()` dari modul `node:path`. Dilarang menggabungkan path dengan string `/` atau `\` secara manual.
4. **Driver SQLite Bebas Kompilasi C++:**
   - Gunakan **`@libsql/client`** dengan koneksi file lokal (`file:./data/mdis.db`) bersama **`drizzle-orm/libsql`**.
   - **DILARANG KERAS** memasang `better-sqlite3`, `sqlite3`, atau pustaka native C++ lain yang membutuhkan `node-gyp` / Visual Studio Build Tools di Windows.
5. **Pengkodean Teks UTF-8 (Cegah Simbol Aneh):**
   - Windows PowerShell 5.1 membaca/menulis berkas dengan pengkodean ANSI bila `-Encoding` tidak disebut; teks UTF-8 yang melewatinya berubah menjadi simbol aneh (mis. tanda pisah en/em dan titik tengah tampil sebagai deretan karakter `â`/`Â`).
   - **DILARANG** mengubah berkas proyek lewat `Get-Content`/`Set-Content`/`Out-File`/`>`/`>>` tanpa `-Encoding utf8`. Gunakan alat Edit/Write, atau skrip Node/TS (`fs.readFileSync(path, "utf8")`).
   - `npm run check:static` menolak teks rusak; perbaikan otomatis: `npm run fix:encoding`.
6. **TypeScript Ketat Ujung ke Ujung:**
   - Seluruh kode backend (Route Handlers, mesin simulasi, mesin domain, skema DB) dan frontend ditulis dalam TypeScript dengan `strict: true` di `tsconfig.json`. Dilarang menggunakan `any` tanpa alasan kuat yang terdokumentasi.

---

## 3. Disiplin Kerja Rekayasa (`obra/superpowers`)

Agen wajib menjalankan empat disiplin berikut secara ketat pada setiap kartu kerja:

### 3.1 Test-Driven Development (TDD) Wajib
- Untuk setiap fungsi mesin domain (`src/lib/engines/`), dunia simulasi (`src/lib/world/`), aturan validasi, dan API Route Handler:
  1. **RED:** Tulis tes Vitest/Playwright yang menguji perilaku spesifikasi terlebih dahulu, lalu jalankan untuk membuktikan tes tersebut **gagal** karena fitur belum ada.
  2. **GREEN:** Tulis implementasi kode seminimal mungkin yang bersih sampai tes tersebut **lulus**.
  3. **REFACTOR:** Rapikan struktur kode tanpa mengubah perilaku, lalu jalankan ulang tes untuk memastikan tetap hijau.
- Dilarang menulis `.skip`, `.only`, atau menghapus asersi tes demi meloloskan verifikasi.

### 3.2 Verification Before Completion
- **Dilarang keras** mengklaim kartu selesai, memperbarui `PROGRESS.md`, atau membuat `git commit` sebelum menjalankan perintah verifikasi nyata di terminal (`npm run test:unit`, `npm run check:static`, `npm run build`, atau `npm run test:e2e` sesuai kartu) dan membaca langsung keluaran **0 failed / exit code 0**.
- Jangan pernah mengasumsikan "seharusnya sudah jalan" tanpa bukti eksekusi terminal pada kondisi kode terakhir.

### 3.3 Systematic Debugging
- Jika tes atau build gagal:
  1. Baca pesan error dan *stack trace* secara utuh.
  2. Isolasi akar masalahnya (*root cause*)—jangan menambal gejala secara acak.
  3. Perbaiki akar masalah, lalu jalankan ulang seluruh rangkaian tes terkait.
- Dilarang mengubah nilai ekspektasi tes spesifikasi hanya agar tes berubah menjadi hijau.

### 3.4 Batas Kartu, Commit, & Catatan Penyimpangan
- Kerjakan kartu secara berurutan (`S-00` → `S-12`). Jangan mencampur dua kartu dalam satu commit.
- Jika ada penyesuaian teknis kecil yang terpaksa menyimpang dari nama file, pustaka, atau detail implementasi di `MASTER-PROMPT.md`, wajib catat alasannya di `docs/DEVIATIONS.md`.

---

## 4. Sepuluh Aturan Domain & Tata Kelola Mutlak MDMC

Pelanggaran terhadap salah satu aturan di bawah ini dianggap **kegagalan kritis**:

1. **Pemisahan Mutlak Status Internal MDMC vs. Status Resmi Pemerintah:**
   - Setiap tampilan **Tingkat Siaga MDMC** dan **Kelas Respons MDMC** wajib memuat lencana `"Internal MDMC (usulan)"`.
   - Status resmi **BMKG, PVMBG, atau BNPB/BPBD** hanya tampil di kolom terpisah berjudul `"Status Resmi"` (diisi dari feed resmi BMKG pada Mode Live atau input manual manusia pada Mode Simulasi).
   - Mesin dilarang menyalin nilai internal ke kolom status resmi, atau sebaliknya.

2. **Tidak Ada Kewenangan Tanpa Kutipan Aturan:**
   - Setiap tombol atau panel keputusan yang membutuhkan persetujuan wajib menampilkan komponen `<DasarAturan />` berisi aturan berstatus `DISAHKAN`, lengkap dengan nama dokumen, pasal/halaman, dan potongan teks kutipannya.
   - Jika belum ada aturan yang disahkan untuk jenis keputusan tersebut, tampilkan pesan: `"Belum ada aturan yang disahkan — keputusan ini bersifat demo"`.

3. **Alur Pengesahan Aturan (`USULAN` → `DISAHKAN`):**
   - Semua aturan baru (dari korpus bawaan, unggahan dokumen pedoman baru, maupun ekstraksi LLM) wajib lahir dengan status **`USULAN`**.
   - Status hanya bisa berubah menjadi **`DISAHKAN`** melalui aksi klik manusia oleh peran berwenang (`pimpinan_pwm` atau `admin_pusat`), disertai spanduk `"Pengesahan demo, bukan pengesahan resmi MDMC"`, dan dicatat ke audit log.
   - Aturan yang gagal verifikasi kutipan (`verifyCitation !== "ok"`) atau berstatus **`KONFLIK`** terhadap aturan berperingkat lebih tinggi (`SK PP 264/2012`) **wajib ditolak** saat hendak disahkan.

4. **Lembaga Tidak Menerbitkan Instruksi (Dua Jalur Persyarikatan):**
   - Unit **MDMC** (Pusat/Wilayah/Daerah) hanya boleh mengirim **Koordinasi** (`informasi`, `peringatan`, `permintaan_data`, `tawaran_asistensi`).
   - **Instruksi** hanya boleh diterbitkan oleh **Pimpinan Persyarikatan** (`PP`, `PWM`, `PDM`, `PCM`) kepada anak langsungnya di pohon organisasi.
   - Permintaan penerbitan instruksi atas nama unit MDMC wajib ditolak backend dengan **HTTP 422** dan pesan persis: `"Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)"`.
   - **PCM dan PRM** tidak pernah dihubungi langsung oleh MDMC; keduanya hanya dijangkau melalui jalur Pimpinan (`PDM → PCM → PRM`).

5. **Satu Dunia, Satu Angka (`Single Source of Truth`):**
   - Seluruh angka pada layar aplikasi, narasi Tur 20 Bab, SITREP (A–L & WA), Ringkasan Hari, dan dokumen PDF wajib diambil dari fungsi fakta terpusat (`src/lib/world/facts.ts`).
   - Dilarang mengetik angka statis (*hardcode*) di dalam teks narasi tur atau templat laporan.
   - Placeholder yang datanya belum dihasilkan dunia simulasi **dilarang** tampil sebagai `0`, `NaN`, `undefined`, atau `...`; baris narasi terkait ditahan sampai fakta tersedia.

6. **Determinisme Penuh pada Mode Simulasi:**
   - Seed sama (`2026`) + jam dunia sama wajib menghasilkan sidik jejak (`GET /api/v1/world/fingerprint`) yang identik secara byte.
   - **Dilarang keras** menggunakan `new Date()`, `Date.now()`, atau `Math.random()` di dalam `src/lib/world/` dan seluruh mesin yang dipanggilnya (`src/lib/engines/`). Semua waktu harus memakai `worldNow(db)` dan semua keacakan memakai PRNG deterministik `createStream(seed, name)`. Aturan ini ditegakkan secara otomatis oleh `npm run check:static`.

7. **Isolasi Mode Hybrid (Live vs. Simulasi) & Ketahanan Luring:**
   - **Mode Pantau Live** (feed resmi BMKG) dan **Mode Simulasi** (`Satu Hari di MDMC DIY`) terisolasi penuh dan tidak boleh saling mencemari data.
   - Aplikasi wajib tetap berjalan 100% normal saat laptop dalam keadaan **luring (tanpa internet)**: Mode Live jatuh ke cache/snapshot terakhir tanpa error, ekstraksi AI jatuh ke preset luring terverifikasi, dan Tur 20 Bab berjalan penuh secara lokal.

8. **Privasi, Kejujuran Data, & Penanganan Kapasitas `unknown`:**
   - **Tidak ada nama orang nyata.** Pejabat/pengurus organisasi hanya ditulis jabatannya (mis. `"Ketua MDMC PWM DIY"`). Relawan dan warga wajib memakai nama fiktif dari `data/fiktif/nama.csv`.
   - Nomor HP dan nomor rekening Lazismu selalu fiktif dan diberi tanda `SIMULASI`.
   - Semua angka populasi, kapasitas, sensor, dan model bahaya konseptual wajib berlabel `SIMULASI` (kecuali 3 standar Sphere 2018 yang dicatat sumbernya sebagai `BERSUMBER`).
   - Kapasitas unit yang berstatus `unknown` **tidak pernah dihitung sebagai tersedia** dan tidak boleh menurunkan Kelas Respons.

9. **Standar Warna Tingkat Siaga (Perban BMKG No. 9/2022 Ps. 8–11):**
   - Tidak ada peringatan: hijau `rgb(102, 255, 51)`
   - Waspada: kuning `rgb(255, 255, 0)`
   - Siaga: oranye `rgb(255, 192, 0)`
   - Awas: merah `rgb(255, 0, 0)`
   - Teks di atas warna kuning dan oranye wajib gelap (kontras $\ge 4.5:1$).
   - Lencana **Kelas Respons (`C`, `B`, `A`)** wajib menggunakan gaya visual berbeda (bingkai tebal + huruf kapital besar, bukan palet warna Siaga) agar tidak pernah tertukar.

10. **Kualitas Antarmuka & Keandalan Tur:**
    - Tidak ada tombol mati di seluruh rute utama.
    - Tur 20 Bab wajib berjalan otomatis dari awal sampai ringkasan akhir tanpa error konsol dan dengan **`fallbacks === 0`**.

---

## 5. Anti-Tujuan (Proyek Dianggap Gagal Jika Ini Terjadi)

Meskipun aplikasi berhasil *build*, proyek dinyatakan **GAGAL** apabila terjadi salah satu hal berikut:
- Tingkat Siaga atau Kelas Respons MDMC tampil seolah-olah status resmi BMKG/BNPB/BPBD.
- AI atau sistem mengarang kewenangan, pasal, atau nomor SK tanpa kutipan yang lolos `verifyCitation`.
- Aturan hasil ekstraksi berlaku otomatis tanpa klik pengesahan manusia.
- Angka di narasi tur berbeda dengan angka di layar/SITREP/PDF, atau sidik jejak berubah antar-putaran dengan seed sama.
- Nama orang nyata, nomor HP nyata, atau nomor rekening bank nyata muncul di aplikasi.
- Halaman atau bab tur macet karena mengandalkan koneksi internet aktif.

---

## 6. Peta File Proyek

| File | Peran |
|---|---|
| `AGENTS.md` | Konstitusi agen & protokol pemicu `lanjut` (file ini). |
| `MASTER-PROMPT.md` | Spesifikasi desain holistik, arsitektur, rumus, skenario 20 bab, dan 13 kartu kerja (`S-00`–`S-12`). |
| `PROGRESS.md` | Pelacak estafet otomatis antar-sesi (diperbarui agen di setiap akhir sesi). |
| `docs/NASKAH-PRESENTER.md` | Naskah presentasi 20 bab & tabel Q&A untuk Pimpinan MDMC PP (juga dipakai `Notes.tsx`). |
| `.agents/workflows/lanjut.md` | Pintasan workflow `/lanjut` untuk Antigravity. |
| `docs/DEVIATIONS.md` | Catatan penyimpangan teknis bila ada penyesuaian saat implementasi. |