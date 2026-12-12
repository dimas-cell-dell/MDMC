# PROMPT FASE N21: Kesiapan Produksi Pilot — Penyimpanan Persisten, Login & Audit Nyata, Pelindungan Data (UU PDP), Notifikasi Relawan, dan Registri Sumber Daya Mandiri

> **LAMPIRAN L3 dari `prompt_master_n19_n24_eksekusi_berkelanjutan.md`.** Mengikat sebagai spesifikasi Track C. Bila dijalankan lewat prompt induk, **Gerbang ⛔ tidak berlaku** (diganti titik periksa lalu lanjut otomatis). `N21-1` **wajib memigrasikan** `live_incidents`, `live_incident_timeline`, dan `news_feedback` (dari N18/N20) ke `opsDb`.

> **PANDUAN EKSEKUSI AGEN (VS CODE CLAUDE — WINDOWS):**
> - Baca `AGENTS.md` dan `PROGRESS.md` lebih dulu. Pagar Windows, 10 Aturan Domain MDMC, dan TDD berlaku mutlak.
> - **Baseline (pasca N20):** semua tes N19–N20 hijau; sidik jejak simulasi `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` identik; Tur 20 Bab `fallbacks === 0`.
> - **Prinsip pemisah:** Mode Simulasi tetap **deterministik, luring, dan tanpa login** (demo/tur/presentasi). Fitur produksi di fase ini berlaku untuk **Mode Live dan data tata kelola**. Tidak boleh ada perubahan pada `world_events`, `facts.ts`, atau sidik jejak.
> - Kerjakan `N21-1` s.d. `N21-6` berurutan; 1 kartu = 1 commit (`feat(n21-X): ...`). Catat penyimpangan di `docs/DEVIATIONS.md`.
> - **Larangan tegas:** tidak boleh ada nama orang nyata, nomor HP nyata, rekening nyata, atau rahasia (token/kunci/kata sandi) di kode, fixture, log, atau `PROGRESS.md`. Rahasia hanya lewat variabel lingkungan; sediakan `.env.example` berisi nama variabel tanpa nilai.

---

## 1. Latar Belakang (Fakta dari Kode Saat Ini)

- `src/db/index.ts`: di Vercel (`isVercelRuntime()`), basis data jatuh ke `os.tmpdir()/mdis.db` → **tidak persisten**; riwayat insiden Live (N18) hilang saat instans didaur ulang. `MDIS_DB_URL` sudah dapat diatur.
- Peran (`src/lib/auth/roles.ts`, 16 peran) berupa *role switcher* demo; belum ada autentikasi sungguhan. `audit_logs` ada, tetapi belum dijamin tak-dapat-diubah.
- Kapasitas unit berstatus `unknown` masih sering karena belum ada cara unit memperbarui datanya sendiri.
- Relawan belum dapat dihubungi di luar aplikasi.

## 2. Kartu Kerja

### `N21-1` — Penyimpanan Persisten untuk Data Live & Tata Kelola
- **Implementasi:**
  - Pisahkan dua jalur koneksi di `src/db/index.ts`: **`simDb`** (lokal/`tmp`, deterministik, boleh dibuat ulang — tidak berubah) dan **`opsDb`** (persisten) untuk tabel operasional: `live_incidents`, `live_incident_timeline`, `news_feedback`, `users`, `sessions`, `audit_logs_ops`, `notification_outbox`, `resource_registry`, dsb. Bila `MDIS_OPS_DB_URL` bertipe `libsql://…` (+ `MDIS_OPS_DB_AUTH_TOKEN`) → pakai basis data jarak jauh (mis. Turso) dengan **driver yang sama `@libsql/client`/`drizzle-orm/libsql`** (tetap sesuai `AGENTS.md` §2.4; dilarang `better-sqlite3`/`sqlite3`). Bila tidak diatur → fallback file lokal (`file:./data/mdis-ops.db`) seperti sekarang.
  - Skrip `npm.cmd run db:push:ops`, `db:backup` (ekspor JSON/SQL ke `data/backup/` bertanda waktu, tanpa memuat rahasia), dan `db:restore`.
  - **Spanduk jujur:** bila berjalan di Vercel **tanpa** `MDIS_OPS_DB_URL` persisten, tampilkan peringatan di `/sumber-data` dan beranda Live: `Penyimpanan sementara — riwayat insiden dapat hilang`.
  - Performa: `world/reset` tetap ≤ 10 dtk dan `/facts` ≤ 300 ms (hanya memakai `simDb`).
- **Tes (`tests/unit/n21-storage.test.ts`):** fallback ke file lokal; URL `libsql://` dipilih saat variabel diatur (tanpa koneksi jaringan, uji lewat resolver); tabel operasional tidak pernah ditulis ke `simDb` dan sebaliknya; `db:backup`→`db:restore` identik; sidik jejak simulasi tidak berubah.
- **Commit:** `feat(n21-1): pemisahan simDb dan opsDb persisten, backup, serta spanduk penyimpanan sementara`

### `N21-2` — Login & Sesi Nyata untuk Mode Live (Simulasi Tetap Tanpa Login)
- **Implementasi:**
  - Autentikasi sendiri tanpa pustaka native: kata sandi di-hash dengan `scrypt` dari `node:crypto` (garam unik, parameter di konfigurasi), sesi berupa cookie `HttpOnly`, `Secure` (produksi), `SameSite=Lax`, ditandatangani `MDIS_SESSION_SECRET`, kedaluwarsa + pembaruan, pembatasan percobaan masuk (rate limit) dan penguncian sementara.
  - Tabel `users` (peran dari 16 peran yang ada, **terikat unit organisasi**), `sessions`. Pembuatan pengguna hanya oleh `admin_pusat` (undangan/setel ulang kata sandi sekali pakai). **Seed hanya akun fiktif uji** berdomain `.test`, dengan kata sandi acak yang dicetak sekali ke konsol saat `db:seed` (tidak disimpan di repo).
  - Middleware/guard (`src/lib/auth/guard.ts`): di Mode Live semua rute tulis (`POST/PUT/PATCH/DELETE`) dan data personal wajib sesi valid + izin peran (HTTP 401/403); rute publik baca-saja (peta, `/kejadian`, `/sumber-data`) tetap terbuka. Di Mode Simulasi, *role switcher* demo tetap ada dan **tidak** memberi akses ke data Live.
  - Aturan domain tetap: peran MDMC tidak dapat menerbitkan instruksi (HTTP 422 dengan pesan persis `Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)`); pengesahan aturan hanya `pimpinan_pwm`/`admin_pusat`.
- **Tes:** hash/verify `scrypt`; login benar/salah; rate limit; kedaluwarsa sesi; 401 tanpa sesi, 403 peran salah, 422 larangan instruksi tetap utuh; cookie atribut keamanan; tidak ada rahasia di repo (`check:static` menolak literal kunci/token yang dikenal polanya).
- **Commit:** `feat(n21-2): autentikasi scrypt, sesi aman, dan guard peran untuk Mode Live`

### `N21-3` — Log Audit Tak-Dapat-Diubah & Pelindungan Data Pribadi (UU PDP)
- **Implementasi:**
  - `audit_logs_ops` bersifat **append-only dengan rantai hash** (`hash = sha256(prevHash + canonicalJson(entry))`); tidak ada endpoint ubah/hapus; endpoint verifikasi rantai `GET /api/v1/audit/verify` (admin) melaporkan baris pertama yang rusak. Catat: login, pengesahan aturan, penerbitan koordinasi/instruksi, penolakan berita, penugasan relawan, ekspor data, perubahan registri.
  - Klasifikasi data pribadi relawan/warga (nama, kontak, lokasi presisi): halaman `/privasi` (tujuan, dasar, retensi, hak subjek data), **minimisasi** (lokasi relawan dibulatkan untuk tampilan non-berwenang), **retensi** terjadwal (`npm.cmd run retention:run`: anonimisasi/hapus data lewat masa simpan yang dapat diatur), ekspor & hapus data pribadi atas permintaan (hanya `admin_pusat`, tercatat di audit).
  - Persetujuan (*consent*) eksplisit saat relawan mendaftar menerima notifikasi (`N21-4`); tanpa persetujuan → tidak pernah dikirimi pesan.
  - Semua contoh/seed tetap fiktif (Aturan §4.8); tanda `SIMULASI` pada nomor HP/rekening demo dipertahankan.
- **Tes:** rantai hash utuh dan terdeteksi saat 1 baris diubah; tidak ada jalur API mengubah/menghapus audit; retensi menganonimkan sesuai ambang; ekspor/hapus data pribadi hanya oleh peran berwenang; data kontak tidak muncul di log/aplikasi untuk peran tak berwenang.
- **Commit:** `feat(n21-3): audit log rantai hash dan pelindungan data pribadi UU PDP`

### `N21-4` — Notifikasi Relawan (Kotak Keluar + Web Push; WhatsApp/Telegram Opsional via Env)
- **Implementasi:**
  - **Kotak keluar** `notification_outbox` (`id`, `channel`, `recipientId`, `templateId`, `payloadJson`, `status` ∈ {`DIANTRIKAN`,`TERKIRIM`,`GAGAL`,`DITAHAN_BELUM_SETUJU`}, `attempts`, `createdAt`) dengan adapter per kanal:
    1. **Web Push (PWA)** — `web-push` (JavaScript murni) + kunci VAPID dari env; *service worker* untuk `/field`; pendaftaran dengan persetujuan.
    2. **Telegram Bot** dan 3. **WhatsApp Business API** — adapter opsional yang hanya aktif bila token/kredensial ada di env; **default `DRY_RUN`** (pesan hanya masuk kotak keluar dan dapat dilihat di UI). Tidak ada kredensial di repo.
  - Pemicu terbatas dan beralasan: penugasan *ground check* N17, eskalasi merah ≥ 30 menit, dan perubahan Kelas Respons. **Aturan domain:** notifikasi dari unit MDMC adalah **Koordinasi** (informasi/peringatan/permintaan data/tawaran asistensi), **bukan instruksi**; PCM/PRM tidak pernah dikontak langsung MDMC (hanya lewat jalur Pimpinan).
  - Templat pesan pendek, berbahasa Indonesia, tanpa data pribadi berlebih, memuat label `Internal MDMC (usulan)` bila menyebut siaga/kelas; tanpa pernah menyalin status resmi ke kolom internal.
  - Pembatasan laju per penerima, pengurangan duplikat, dan *quiet hours* yang dapat diatur.
  - **Tes tidak boleh mengirim pesan sungguhan**; semua adapter diuji dengan *mock* dan mode `DRY_RUN`.
- **Tes:** persetujuan wajib (tanpa itu `DITAHAN_BELUM_SETUJU`); idempoten (pemicu sama tidak mengirim dua kali); rate limit; larangan instruksi & larangan kontak PCM/PRM tetap berlaku; `DRY_RUN` tidak melakukan permintaan jaringan; tidak ada rahasia di repo.
- **Commit:** `feat(n21-4): kotak keluar notifikasi, web push, dan adapter Telegram/WhatsApp opsional`

### `N21-5` — Registri Sumber Daya yang Diperbarui Unit Sendiri (Menurunkan Kapasitas `unknown`)
- **Implementasi:**
  - Tabel `resource_registry` (`unitId`, `kind` ∈ {relawan, kendaraan, perahu, dapur_umum, tenda, logistik, tenaga_medis, ...}, `qty`, `status` ∈ {`tersedia`,`bertugas`,`tidak_tersedia`}, `updatedBy`, `updatedAt`, `confidence`) dan halaman `/sumber-daya` (formulir cepat ramah ponsel, aksi satu ketukan "Konfirmasi masih benar").
  - **Kesegaran data:** nilai yang tidak diperbarui > ambang (default 72 jam) otomatis kembali ke **`unknown`** — `unknown` **tidak pernah dihitung tersedia** dan tidak menurunkan Kelas Respons (Aturan §4.8). Tampilkan lencana "diperbarui X jam lalu".
  - Integrasi: `loadAvailableCapacityFromDb` dan QRD hanya memakai registri **Live** untuk Mode Live; Mode Simulasi tetap memakai data seed (sidik jejak tidak berubah).
  - Pengingat pembaruan berkala lewat kotak keluar `N21-4` (dengan persetujuan).
- **Tes:** kedaluwarsa → `unknown`; `unknown` diabaikan dalam hitungan rasio/kelas; hanya unit pemilik atau pimpinan induk yang dapat mengubah (403 selain itu); audit tercatat; Mode Simulasi tidak terpengaruh.
- **Commit:** `feat(n21-5): registri sumber daya mandiri dengan kedaluwarsa menjadi unknown`

### `N21-6` — Regresi Penuh & Pembaruan Dokumen ⛔
- **Verifikasi:** `npm.cmd run verify` exit `0`; sidik jejak simulasi identik; `fallbacks === 0`; `no-dead-buttons.spec.ts` mencakup rute baru (`/sumber-daya`, `/privasi`, login) dengan 0 tombol/tautan mati; luring tetap 100% jalan untuk Mode Simulasi.
- Perbarui `PROGRESS.md`, `README.md` (variabel lingkungan + `.env.example`), `docs/USER_MANUAL.md`, `docs/LIMITATIONS.md` (hal yang belum diverifikasi: uji penetrasi, DPIA), dan `docs/DEVIATIONS.md`.
- **Commit:** `feat(n21-6): regresi penuh fase N21 dan pembaruan dokumentasi`
- **Gerbang ⛔:** berhenti dan laporkan hasil nyata.

## 3. Kriteria Terima Final Fase N21

1. Data Live/tata kelola dapat disimpan persisten (basis data jarak jauh `libsql://` bila diatur, file lokal bila tidak), dengan spanduk jujur saat penyimpanan sementara; Mode Simulasi tetap deterministik.
2. Login nyata (scrypt + sesi aman + rate limit) melindungi seluruh aksi tulis Mode Live; aturan domain 422/403 tidak berubah.
3. Log audit berantai hash terverifikasi, kebijakan retensi dan `/privasi` berfungsi, tanpa data pribadi nyata di repo.
4. Notifikasi relawan lewat kotak keluar + Web Push berjalan (kanal lain opsional via env, default `DRY_RUN`), hanya dengan persetujuan, tanpa melanggar aturan Koordinasi vs Instruksi.
5. Registri sumber daya memperbarui kapasitas dan mengembalikan data basi ke `unknown`.
6. Seluruh tes lama dan baru lulus lewat `npm.cmd run verify`.
