# PROMPT INDUK (MASTER RUN) N19–N24: Tur 20 Bab Setara GAMADA Satu Daerah · Berita Akurat & Sumber Kaya · Kesiapan Produksi · Hidrologi/Pascabencana/Latihan · Adopsi Fitur Satu Daerah · Integrasi Akhir

> **Satu prompt, satu kali jalan, sampai selesai.** Tidak ada berhenti per fase, tidak ada "buka Chat Baru" di tengah. Agen bekerja kartu demi kartu secara berkelanjutan sampai **seluruh** kartu `M-0` → `N24-3` berstatus `SELESAI` (atau `DITUNDA` dengan alasan tercatat) dan laporan akhir ditulis.

---

## 0. Cara Memakai (untuk Pemilik Proyek)

1. Pastikan lima berkas ini ada di akar proyek `C:\Users\Admin\MDMC` (sudah dibuat): `prompt_master_n19_n24_eksekusi_berkelanjutan.md` (berkas ini) dan lampiran terikat `prompt_fase_n19_*.md` (L1), `prompt_fase_n20_*.md` (L2), `prompt_fase_n21_*.md` (L3), `prompt_fase_n22_*.md` (L4).
2. Buka VS Code Claude di folder `MDMC`, **satu chat baru**, tempel pesan pembuka ini lalu biarkan berjalan:

   > Baca `AGENTS.md`, `PROGRESS.md`, lalu `prompt_master_n19_n24_eksekusi_berkelanjutan.md` sampai habis. Laksanakan **seluruh** isinya berurutan tanpa berhenti di antara fase, sesuai §1 (izin eksekusi berkelanjutan). Mulai dari kartu `M-0`. Bila sesi terputus, saya akan mengetik `lanjut`; teruskan dari kartu pertama yang belum `SELESAI` di `docs/MASTER-LEDGER.md`.

3. Bila sesi terpotong (batas konteks, listrik, dsb.), buka chat baru dan ketik `lanjut`. Agen melanjutkan dari buku besar (`docs/MASTER-LEDGER.md`), bukan dari awal.

## 1. Mandat & Izin Eksekusi Berkelanjutan

- Pemilik proyek **secara eksplisit mengizinkan** agen mengerjakan seluruh kartu di dokumen ini **tanpa berhenti di Gerbang ⛔** `AGENTS.md` §1 langkah 5 dan tanpa menunggu persetujuan antar-fase. Izin ini **hanya** meniadakan gerbang berhenti-per-sesi.
- **Tidak berubah sama sekali:** seluruh aturan lain `AGENTS.md` (§2 pagar Windows, §3 TDD/verifikasi/debugging/commit per kartu, §4 sepuluh aturan domain, §5 anti-tujuan). Bila prompt ini bertentangan dengan `AGENTS.md` selain gerbang berhenti, **`AGENTS.md` menang**; catat di `docs/DEVIATIONS.md`.
- Pada kartu `M-0`, tambahkan **satu paragraf** ke `AGENTS.md` §1 (hanya itu): *"Pengecualian Master Run: selama `docs/MASTER-LEDGER.md` memuat kartu belum selesai dan pemilik proyek telah menyetujui `prompt_master_n19_n24_eksekusi_berkelanjutan.md`, agen melanjutkan ke kartu berikutnya tanpa berhenti di gerbang ⛔; seluruh aturan lain tetap berlaku."* Dengan itu `lanjut` berikutnya otomatis meneruskan Master Run.
- **Kapan agen BOLEH berhenti bertanya** (sangat sempit): (a) berkas lampiran L1–L4 tidak ada; (b) tindakan akan membahayakan data pengguna di luar repo atau memerlukan rahasia/kredensial nyata yang tidak ada; (c) `git`/`npm.cmd` benar-benar tidak berfungsi. Selain itu: ambil **keputusan default** di §11, catat di `DEVIATIONS.md`, dan lanjut.

## 2. Dokumen Terikat

| Kode | Berkas | Isi | Track |
|---|---|---|---|
| L1 | `prompt_fase_n19_tur_20_bab_gaya_gamada_satu_daerah.md` | Spesifikasi tur 20 bab setara GAMADA (G1–G22, kartu `N19-1`…`N19-6`) | A |
| L2 | `prompt_fase_n20_sumber_berita_kaya_dan_filter_bencana_alam_akurat.md` | Golden set, filter bencana alam, umpan balik, sumber baru, kesehatan sumber (`N20-1`…`N20-6`) | B |
| L3 | `prompt_fase_n21_kesiapan_produksi_penyimpanan_login_audit_notifikasi_registri.md` | `opsDb`, login, audit berantai hash, PDP, notifikasi, registri (`N21-1`…`N21-6`) | C |
| L4 | `prompt_fase_n22_data_hidrologi_pascabencana_mode_latihan_uji_pengguna.md` | Hidrologi, pascabencana, tabletop, SUS (`N22-1`…`N22-5`) | D |
| L5 | `prompt_fase_n25_cakupan_berita_nasional_dan_sistem_penentuan_terdampak.md` | **Addendum pasca-Master Run:** cakupan berita nasional, celah saringan/geocoder, penentuan dampak berjenjang dengan data paparan + kalibrasi empiris, dan kartu tindakan MDMC (`N25-0`…`N25-11`) | G (§14) |
| L6 | `prompt_fase_n26_integrasi_data_riset_diy.md` | **Addendum pasca-Track G:** integrasi data riset DIY (`data/diy-riset/`) ke Mode Live dengan jejak sumber, lisensi jujur, kepatuhan robots, papan kelengkapan, dan gerbang pemilik (`N26-0`…`N26-11`) | H (§15) |
| — | berkas ini | protokol operasi, kartu `M-0`, Track E (`N23-1`…`N23-4`), Track F (`N24-1`…`N24-3`), integrasi lintas-track | E, F |

**Aturan baca:** sebelum memulai tiap track, baca lampiran track itu **sampai habis**. Instruksi "Gerbang ⛔", "berhenti dan laporkan", "buka Chat Baru" di lampiran **diganti** oleh *titik periksa* (§4.4): jalankan verifikasi, pastikan hijau, tulis buku besar, lanjut. Kartu penutup lampiran (`N19-6`, `N20-6`, `N21-6`, `N22-5`) tetap dikerjakan sebagai **regresi track** (isi sama), tetapi pembaruan `PROGRESS.md` akhir dilakukan oleh `N24`.

**Referensi eksternal (hanya dibaca; klon di luar repo):**
```powershell
git clone --depth 1 https://github.com/deckemr-rgb/GAMADA C:\Users\Admin\_ref\GAMADA
git clone --depth 1 https://github.com/deckemr-rgb/GAMADA-Tur-DIY C:\Users\Admin\_ref\GAMADA-Tur-DIY
```
Jangan `npm install` di folder referensi untuk keperluan proyek ini kecuali benar-benar perlu melihat visual; jangan menyalin kode/aset/narasi/nama dari referensi.

## 3. Hukum Besi (Invarian yang Tidak Boleh Dilanggar Kartu Mana Pun)

**Teknis & lingkungan**
- **I-1** Windows/PowerShell: dilarang `rm -rf`, `cp -r`, `mv`, `touch`, `grep`, `sed`, `export`, `cat <<EOF`, rantai `&&`. Semua otomasi lewat skrip Node/TS dan `npm.cmd run <skrip>`; env lewat `cross-env`; path lewat `path.join/resolve`.
- **I-2** Database tetap `@libsql/client` + `drizzle-orm/libsql` (file lokal **atau** `libsql://` jarak jauh). Dilarang `better-sqlite3`, `sqlite3`, pustaka native/`node-gyp`.
- **I-3** TypeScript `strict`; dilarang `any` tanpa alasan terdokumentasi. Dilarang `.skip`, `.only`, menghapus asersi, atau mengubah nilai ekspektasi agar hijau.
- **I-4** Peta bebas API key (`tests/unit/no-apikey-maps.test.ts` tetap hijau); tidak ada rahasia/token/kata sandi/nomor nyata di repo, log, fixture, `PROGRESS.md`. Rahasia hanya via env; sediakan `.env.example` tanpa nilai.
- **I-5** Tes **tidak boleh memanggil jaringan** dan **tidak boleh mengirim pesan sungguhan**. Data jaringan hanya masuk lewat fixture yang disimpan di repo.

**Determinisme & dunia simulasi**
- **I-6** Sidik jejak simulasi (`seed=2026`, `22:00`) baseline `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` (39 event) **harus identik byte** setelah **setiap** kartu. Dilarang `new Date()/Date.now()/Math.random()` di `src/lib/world/` dan mesin yang dipanggilnya (`check:static`). Fitur yang tidak bisa dibuat tanpa menulis ke dunia → simpan di tabel pendamping `sim_aux_*` yang tidak masuk sidik jejak, dan catat di `DEVIATIONS.md`.
- **I-7** Mode Live dan Simulasi terisolasi penuh; Mode Simulasi 100% berjalan luring; Tur 20 Bab hanya di Mode Simulasi dan tidak memanggil sumber Live.
- **I-8** Satu dunia, satu angka: semua angka layar/narasi/SITREP/PDF dari `src/lib/world/facts.ts`. Dilarang angka statis di narasi/templat. Placeholder tanpa data **ditahan**, tidak pernah tampil `0/NaN/undefined/…`.

**Domain MDMC (Aturan §4 — pelanggaran = kegagalan kritis)**
- **I-9** Status Internal MDMC (usulan) selalu berlencana `Internal MDMC (usulan)`; Status Resmi (BMKG/PVMBG/BNPB/BPBD) hanya di kolom `Status Resmi`; tidak pernah saling menyalin.
- **I-10** Keputusan yang butuh persetujuan menampilkan `<DasarAturan />` (aturan `DISAHKAN` + dokumen + pasal + kutipan), atau pesan `Belum ada aturan yang disahkan — keputusan ini bersifat demo`. Aturan lahir `USULAN`; pengesahan hanya klik manusia `pimpinan_pwm`/`admin_pusat` + spanduk `Pengesahan demo, bukan pengesahan resmi MDMC` + audit log. Kandidat kamus/ekstraksi/tindak lanjut hasil mesin lahir `USULAN`.
- **I-11** MDMC hanya mengirim **Koordinasi**; **Instruksi** hanya dari Pimpinan Persyarikatan ke anak langsung; permintaan instruksi atas nama MDMC → **HTTP 422** dengan pesan persis `Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)`. PCM/PRM tidak pernah dikontak langsung MDMC. Berlaku juga untuk notifikasi, disposisi notulen, dan briefing.
- **I-12** Privasi: tidak ada nama orang nyata (pejabat = jabatan; relawan/warga = `data/fiktif/nama.csv`); nomor HP/rekening selalu fiktif berlabel `SIMULASI`; angka populasi/kapasitas/sensor/model berlabel `SIMULASI` (kecuali 3 standar Sphere 2018 `BERSUMBER`). Kapasitas `unknown` tidak pernah dihitung tersedia dan tidak menurunkan Kelas Respons. Data hidrologi/ambang tak dikenal tampil `Data tidak tersedia`, bukan angka.
- **I-13** Warna Tingkat Siaga standar BMKG RGB (hijau `rgb(102,255,51)`, kuning `rgb(255,255,0)`, oranye `rgb(255,192,0)`, merah `rgb(255,0,0)`), teks gelap pada kuning/oranye (kontras ≥ 4,5:1); lencana Kelas Respons C/B/A berbingkai tebal dan berbeda gaya.
- **I-14** Tidak ada tombol mati: setiap kontrol berfungsi atau dinonaktifkan dengan alasan terlihat; `no-dead-buttons.spec.ts` diperluas ke setiap rute baru.
- **I-15** Anti-tujuan (§5): AI/sistem tidak boleh mengarang kewenangan/pasal/nomor SK; jawaban "Tanya Data" dan ekstraksi wajib bersumber atau menolak dengan jujur.

**Kualitas**
- **I-16** `Tur 20 Bab`: 20/20 bab `done`, `fallbacks === 0`, 0 error konsol, tanpa internet — setelah setiap track dan di akhir.
- **I-17** Aksesibilitas: fokus terlihat, urutan logis, `Esc` menutup dialog dan mengembalikan fokus, `aria-live` untuk pembaruan dinamis, target sentuh ≥ 44 px di ponsel, tanpa scroll horizontal 360–430 px.
- **I-18** Performa: hanya animasi `transform/opacity`; impor dinamis untuk modul berat; `/api/v1/world/reset` ≤ 10 dtk, `/api/v1/tour/facts/[bab]` ≤ 300 ms, QRD ≤ 5 dtk; JS awal beranda tidak naik berarti (ukur sebelum/sesudah dan catat).
- **I-19** Setiap kartu = 1 commit `feat(<kartu>): <ringkasan Bahasa Indonesia>` (atau `test(...)`/`chore(...)`/`docs(...)` bila sesuai); jangan mencampur dua kartu dalam satu commit; jangan commit `.env`, `data/*.db`, `data/backup/`, tangkapan jaringan mentah berhak cipta.
- **I-20** Setiap penyimpangan dari spesifikasi dicatat di `docs/DEVIATIONS.md` (alasan + dampak + kartu).

## 4. Protokol Operasi

### 4.1 Buku Besar (`docs/MASTER-LEDGER.md`) — memori Master Run
Dibuat di `M-0`, diperbarui **setelah setiap kartu**. Format tabel: `Kartu | Status (BELUM/SEDANG/SELESAI/DITUNDA) | Commit | Unit lulus | E2E lulus | Sidik jejak | Catatan/Deviasi`. Di atasnya: **Baseline** (angka awal), **Kartu aktif**, dan **Keputusan default yang diambil**. Saat memulai atau melanjutkan sesi: baca `AGENTS.md` → `PROGRESS.md` → buku besar → lampiran track aktif. Selalu dimulai dari kartu pertama yang bukan `SELESAI`/`DITUNDA`.
Tambahkan juga bagian **"Master Run N19–N24"** di `PROGRESS.md` yang menyalin daftar kartu dan statusnya (agar `lanjut` standar tetap bekerja).

### 4.2 Siklus Kartu (wajib setiap kartu)
1. **Muat konteks:** baca bagian kartu di lampiran/berkas ini dan berkas kode yang akan disentuh (jangan menebak struktur; baca dulu).
2. **RED:** tulis tes yang gagal untuk perilaku spesifikasi; jalankan, buktikan gagal karena fitur belum ada.
3. **GREEN:** implementasi minimal yang bersih sampai tes hijau.
4. **REFACTOR:** rapikan tanpa mengubah perilaku; jalankan ulang tes.
5. **Verifikasi kartu (§4.3)**, baca keluaran sebenarnya (0 failed / exit 0).
6. **Commit** (I-19), lalu **perbarui buku besar** (dan `PROGRESS.md` pada titik periksa track).

### 4.3 Tingkat Verifikasi
- **V1 (setiap kartu):** tes unit baru + `npm.cmd run check:static` + `npm.cmd run test:unit` (seluruhnya) + cek sidik jejak simulasi (`GET /api/v1/world/fingerprint` atau tes yang ada) = baseline.
- **V2 (kartu yang menyentuh UI/rute):** V1 + Playwright **terarah** (`npx.cmd playwright test <berkas> --reporter=line`) untuk spec terkait + `tests/e2e/no-dead-buttons.spec.ts`.
- **V3 (titik periksa akhir track):** `npm.cmd run verify` penuh (`check:static` + `test:unit` + `build` + seluruh `test:e2e`) **exit code 0** dan Tur 20 Bab `fallbacks === 0`. Baca keluaran nyata; jangan menyimpulkan "seharusnya lulus".
- Perintah panjang (`verify`, e2e) dijalankan dengan `timeout` yang cukup dan di latar belakang bila perlu; jangan menunggu tanpa memeriksa keluaran. Hentikan hanya proses yang Anda mulai.

### 4.4 Titik Periksa (pengganti Gerbang ⛔)
Di akhir setiap track: jalankan **V3**, tulis buku besar + `PROGRESS.md` (centang, hash, jumlah tes, sidik jejak), commit `docs(...)`/`chore(...)` bila ada perubahan dokumen, lalu **langsung** lanjut ke track berikutnya. Bila V3 merah: berhenti menambah fitur, lakukan **debugging sistematis** (§4.5) sampai hijau, baru lanjut.

### 4.5 Debugging Sistematis & Batas Upaya
Tes/build gagal → baca pesan error dan *stack trace* utuh → isolasi akar masalah (bukan tambal gejala) → perbaiki akar → jalankan ulang rangkaian terkait. Dilarang mengubah ekspektasi spesifikasi agar hijau. Bila satu kartu gagal setelah **3 putaran akar-masalah yang jujur**, jangan menyerah diam-diam: implementasikan versi minimal yang aman dan lulus tes spesifikasinya, catat sisa pekerjaan sebagai `DITUNDA` + alasan di buku besar dan `DEVIATIONS.md`, lalu lanjut. Kartu `DITUNDA` ditinjau ulang di `N24-1`.

### 4.6 Kebersihan Pekerjaan
Tes yang menulis ke basis data membersihkan di `afterAll`; 0 baris uji tertinggal. Tidak ada berkas sementara di repo. Skrip baru didaftarkan di `package.json` (`audit:tour`, `audit:news`, `db:push:ops`, `db:backup`, `db:restore`, `retention:run`, dst.). Dokumentasi diperbarui bersamaan dengan kodenya, bukan di akhir saja.

### 4.7 Paralelisme (opsional)
Bila lingkungan menyediakan subagen: boleh dipakai untuk pekerjaan **baca-saja** yang independen (mis. membaca repo referensi, melabeli *golden set* untuk dikaji ulang). **Penulisan kode tetap satu alur** agar commit rapi dan tidak ada dua penulis di berkas yang sama.

## 5. Peta Eksekusi (Urutan Wajib)

| Urut | Track | Kartu | Ringkasan | Sumber spesifikasi |
|---|---|---|---|---|
| 0 | **M** | `M-0` | Orientasi, baseline hijau, snapshot, buku besar, referensi | §7 |
| 1 | **A** Tur | `N19-1`…`N19-6` | Tur 20 bab setara GAMADA Satu Daerah | L1 |
| 2 | **B** Berita | `N20-1`…`N20-6` | Golden set, filter, umpan balik, sumber baru, kesehatan sumber | L2 |
| 3 | **C** Produksi | `N21-1`…`N21-6` | `opsDb`, login, audit, PDP, notifikasi, registri | L3 + §6 |
| 4 | **D** Hidro/Pasca | `N22-1`…`N22-5` | Pemantauan dini, AAR/rehab-rekon, tabletop, SUS | L4 |
| 5 | **E** Satu Daerah | `N23-1`…`N23-4` | Briefing & Tanya Data, Notulen rapat, Laporan Warga suara/foto, Pemandu Modul | §8 |
| 6 | **F** Integrasi | `N24-1`…`N24-3` | Uji "Hari Penuh", audit mutu menyeluruh, dokumen & laporan akhir | §9 |

**Mengapa urutan ini:** tur (A) tidak bergantung data baru dan paling terlihat pemilik; berita (B) bergantung hanya pada Live yang ada; produksi (C) memindahkan tabel Live/ops ke penyimpanan persisten dan memasang login — dikerjakan setelah tabel B ada agar bermigrasi sekali; D memakai `opsDb`, notifikasi, dan registri dari C; E memakai notifikasi/registri/audit/login dari C dan AAR dari D; F menguji semuanya bersama.

## 6. Titik Integrasi Lintas-Track (Wajib Dipatuhi)

1. **`news_feedback` (B → C):** dibuat di `N20-3` pada skema yang ada. `N21-1` **memigrasikan** `live_incidents`, `live_incident_timeline`, `news_feedback`, `osint_signals`, dan tabel Live lain ke `opsDb`, dengan skrip migrasi + tes keutuhan data; kode B diperbarui memakai `opsDb`. Tes B harus tetap hijau setelah migrasi.
2. **Peran & RBAC (C → B/D/E):** setelah `N21-2`, tombol "Bukan bencana alam", pengesahan kandidat kamus, AAR, registri, notulen, dan data warga mengikuti guard sesi di Mode Live. Mode Simulasi tetap memakai *role switcher* demo.
3. **Audit (C → semua):** aksi sensitif track B/D/E (penolakan berita, pengesahan kamus, penutupan insiden, AAR, penerbitan koordinasi dari notulen, ekspor data) ditulis ke `audit_logs_ops` berantai hash setelah `N21-3`; sebelum itu ke `audit_logs` yang ada, lalu dimigrasikan.
4. **Notifikasi (C → D/E):** pengingat AAR (D), pengingat tindak lanjut notulen (E), eskalasi, dan pembaruan registri memakai `notification_outbox` (default `DRY_RUN`, hanya dengan persetujuan penerima, aturan Koordinasi vs Instruksi I-11).
5. **Registri sumber daya (C → E):** Briefing dan Tanya Data menyebut kapasitas hanya dari registri yang segar; `unknown` tidak dihitung tersedia (I-12).
6. **Hidrologi (D → E):** Briefing Pagi Live memuat panel "Pemantauan Dini" bila data tersedia; bila tidak, menyatakan `Data tidak tersedia`.
7. **Sumber teks tunggal (A → E):** TTS/subtitel/narator yang dibuat di A dipakai ulang oleh pembacaan Briefing (E1); jangan membuat mesin suara kedua.
8. **Jejak Data (A ← C/E):** Jejak Data di Bab 19 membaca rantai audit/peristiwa dunia; setelah `N21-3` ia membaca sumber yang sama tanpa mengubah keluaran Simulasi.
9. **Sidik jejak (semua):** data baru Simulasi **tidak** masuk `world_events` (I-6); gunakan selektor turunan deterministik atau `sim_aux_*`.
10. **Rute baru** yang harus masuk `no-dead-buttons.spec.ts`, `Navbar.tsx` (dropdown yang sesuai), peta rute `README`, dan `docs/USER_MANUAL.md`: `/tur/[bab]` (lengkap), `/sumber-data` (tab Tinjauan Filter), `/sumber-daya`, `/privasi`, login, `/arsip`, `/latihan`, `/uji-pengguna`, `/briefing`, `/rapat`, `/laporan-warga`, `/bantuan`.

## 7. Kartu `M-0` — Orientasi, Baseline, & Buku Besar

1. Baca `AGENTS.md`, `PROGRESS.md`, `docs/DEVIATIONS.md`, `docs/LIMITATIONS.md`, `package.json`, struktur `src/` (`components/tour`, `lib/tour`, `lib/live`, `lib/world`, `lib/engines`, `db`), dan keempat lampiran. Konfirmasi lampiran ada (jika tidak → §1(a)).
2. Jalankan `git status` dan `git log -n 5`. **Pohon kerja saat ini kotor** (banyak berkas N12–N18 belum di-*commit*; `PROGRESS.md` menandai `PENDING-GIT`). Setelah langkah 3 hijau, buat **satu commit baseline** `chore(baseline): snapshot hasil Fase N12-N18 sebelum Master Run` — pastikan `.gitignore` mengecualikan `data/*.db`, `.env*`, `node_modules`, `.next`, `test-results`, `playwright-report`; **jangan** meng-*commit* berkas rahasia atau PDF/arsip besar yang tidak perlu (periksa `docs/*.pdf` dan dua `prompt_*.md` lama: boleh di-*commit* bila kecil dan milik proyek). Jika `git` tidak tersedia, tulis `PENDING-GIT` dan lanjut.
3. Jalankan baseline penuh dan **catat angka nyata** (jangan memakai angka dari ingatan): `npm.cmd run db:reset`, `npm.cmd run verify`; catat jumlah tes unit/E2E, durasi, sidik jejak, total durasi tur, ukuran `.next` beranda (JS awal). Bila baseline **merah**, perbaiki akar masalah dulu (bukan menurunkan tes).
4. Klon dua repo referensi (§2). Baca spesifikasi referensi yang dirujuk L1.
5. Buat `docs/MASTER-LEDGER.md` (daftar seluruh kartu §5 + baseline + keputusan default §11) dan bagian "Master Run N19–N24" di `PROGRESS.md`. Tambahkan paragraf pengecualian ke `AGENTS.md` §1 (§1 berkas ini). Tambahkan `.env.example` bila belum ada.
6. **Commit:** `chore(m-0): baseline terverifikasi, buku besar Master Run, dan pengecualian gerbang`. Lanjut ke `N19-1`.

## 8. Track A–D (Ringkas) dan Track E (Rinci)

### 8.1 Track A — Tur 20 Bab (L1)
Kerjakan `N19-1`…`N19-6` persis spesifikasi L1 (G1–G22). Tambahan dari prompt induk:
- **Keputusan default:** 20 bab isi tetap + Ringkasan sebagai layar penutup (§11-D1).
- Tur **tidak** diperpanjang oleh fitur Track B–E; bab yang sudah ada tidak diganti ceritanya. Boleh menyisipkan **satu sorotan** ke `/briefing` atau `/laporan-warga` hanya bila bab yang ada sudah menyentuh topiknya (mis. Bab laporan lapangan), tanpa menambah bab.
- Setelah Track C/E selesai, `N24-2` memverifikasi ulang tur (regresi).

### 8.2 Track B — Berita Akurat & Sumber Kaya (L2)
Kerjakan `N20-1`…`N20-6`. Tambahan:
- Fixture jaringan hanya berisi **judul + cuplikan pendek + metadata** (hormati hak cipta; tidak menyalin isi artikel); tes tanpa jaringan (I-5).
- Setiap adapter baru yang gagal diverifikasi tercatat `tidak_tersedia` di `docs/LIMITATIONS.md` dan `/sumber-data` — itu **hasil sah**, bukan kegagalan kartu.
- Laporkan angka presisi/recall **sebelum dan sesudah** di `docs/AUDIT-FILTER-BERITA.md` dan buku besar.

### 8.3 Track C — Kesiapan Produksi (L3)
Kerjakan `N21-1`…`N21-6` sesuai §6 (migrasi tabel B). Tambahan:
- Mode Simulasi **tidak** diberi login (demo/tur/presentasi tetap bebas); Mode Live memakai sesi.
- Seed akun uji fiktif hanya untuk lingkungan lokal; kata sandi acak dicetak sekali ke konsol, tidak disimpan di repo/log.
- Notifikasi: tidak ada pengiriman sungguhan dalam tes maupun default (`DRY_RUN`).

### 8.4 Track D — Hidrologi, Pascabencana, Latihan, Uji Pengguna (L4)
Kerjakan `N22-1`…`N22-5`. Tambahan: `N22-5` hanya regresi track D; penutupan dokumen akhir ada di `N24-3`.

### 8.5 Track E — Adopsi Fitur "Satu Daerah" ke Domain MDMC (Rinci)

**Dasar:** ekosistem GAMADA Satu Daerah memiliki produk **Meja Pimpinan** (briefing pagi tersusun sendiri + tanya data bersumber), **Naskah Pintar** (rapat → notulen + tindak lanjut + disposisi), **Sapa Warga** (pesan suara/foto → tiket → klaster aduan), serta kit pemandu demo (**GuidePanel misi**, **CommandPalette**, **Mode Cerita**). Baca implementasi referensi di `src/demos/meja-pimpinan`, `src/demos/naskah-pintar`, `src/demos/sapa-warga`, `src/demo-kit/shell/{CommandPalette,GuidePanel,missions}.ts*`, `src/demo-kit/story/*` pada repo `GAMADA`. **Port pola, bukan kode/teks.** Semua mesin di Track E **deterministik dan berjalan luring** (aturan-berbasis, tanpa LLM wajib); adaptor LLM opsional (env) tidak boleh menjadi syarat tes dan wajib tetap bersumber/jujur (I-15).

#### `N23-1` — Meja Ketua MDMC: Briefing Pagi Otomatis & Tanya Data (`/briefing`)
- **Briefing:** disusun otomatis sebagai daftar butir bersumber (tiap butir bertaut ke modul/entitas sumbernya): (1) kejadian aktif & perubahan semalam; (2) **Tingkat Siaga** (lencana `Internal MDMC (usulan)`) berdampingan dengan **Status Resmi** (kolom terpisah); (3) wilayah paling berisiko (peringkat deterministik dari faktor terdokumentasi); (4) kapasitas & `unknown` yang perlu dikonfirmasi; (5) tindak lanjut jatuh tempo (dari notulen/AAR bila ada); (6) hoaks aktif; (7) Mode Live: cuaca/hidrologi & sumber yang mati (dari B/D). Tombol **Dengarkan** memakai mesin narator A (satu sumber teks) dengan subtitel.
- **Mode Simulasi:** seluruh angka dari `facts.ts`/selektor dunia (I-8). **Mode Live:** dari `live_incidents`, registri segar, hidrologi; bagian tanpa data ditahan jujur.
- **Tanya Data:** kotak tanya dengan **parser maksud berbasis aturan** (≥ 12 templat: wilayah paling berisiko, jumlah terdampak/pengungsi, unit terdekat, tindak lanjut belum selesai, status sumber, kelas respons & alasannya, dsb.) → jawaban **disertai kutipan sumber** (nama fakta/tabel/entitas + tautan). Pertanyaan di luar cakupan → `Belum dapat dijawab dari data yang ada` + saran pertanyaan; **dilarang** mengarang pasal/kewenangan/angka (I-15). Adaptor LLM opsional di belakang flag env, default mati.
- **Tes:** unit — komposer briefing deterministik (2 putaran identik), tiap butir punya sumber, tak ada `0/NaN/undefined`, pemisahan Internal vs Resmi, `unknown` tidak dihitung tersedia, semua templat Tanya Data menjawab dengan sumber, pertanyaan di luar cakupan ditolak jujur, kalimat berpotensi memuat nama orang nyata tidak ada; E2E — `/briefing` Simulasi & Live (fixture), tombol Dengarkan/subtitel, 0 tombol mati; sidik jejak tetap.
- **Commit:** `feat(n23-1): briefing pagi Ketua MDMC dan Tanya Data bersumber`

#### `N23-2` — Rapat Harian → Notulen, Tindak Lanjut, & Koordinasi (`/rapat`)
- **Masukan:** Simulasi → skrip rapat fiktif siap pakai (berisi ≥ 6 keputusan/tindak lanjut, jabatan bukan nama); Live → kotak teks tempel/ketik, opsional dikte lewat Web Speech API `id-ID` bila peramban mendukung (audio **tidak disimpan**; hanya teks).
- **Ekstraksi deterministik (aturan + kamus):** Keputusan, Tindak Lanjut (`penanggungJawab` = **jabatan**, `tenggat` terparse relatif ke jam dunia/jam server, `unit`), Disposisi. Semua butir lahir **`USULAN`** (I-10); disahkan klik peran berwenang.
- **Aturan domain:** disposisi/tindak lanjut ke unit **MDMC** diterbitkan sebagai **Koordinasi** (informasi/peringatan/permintaan_data/tawaran_asistensi) beserta `dasarPersetujuan`; permintaan memerintahkan unit lain atas nama MDMC → ditolak **HTTP 422** (pesan persis I-11); PCM/PRM hanya via jalur Pimpinan; setiap butir menampilkan `<DasarAturan />` bila ada aturan `DISAHKAN`, selain itu pesan demo.
- **Keluaran:** notulen DOCX/PDF berwatermark `DRAF · SIMULASI` (Simulasi) / `DRAF` (Live); tindak lanjut masuk daftar yang dipakai **SITREP bagian terkait**, **Briefing (N23-1)**, **AAR (N22-2)**, dan pengingat lewat outbox (N21-4, DRY_RUN).
- **Tes:** unit — ekstraksi benar pada ≥ 10 kalimat acuan (benar/salah/ambigu), butir `USULAN` tak berlaku sebelum disahkan, 422 untuk instruksi atas nama MDMC, tenggat terparse benar, tak ada nama orang nyata, idempoten (teks sama → butir sama), sidik jejak tetap; E2E — alur tempel → ekstraksi → sahkan → tampil di Briefing & SITREP → ekspor, 0 tombol mati.
- **Commit:** `feat(n23-2): rapat harian menjadi notulen, tindak lanjut USULAN, dan koordinasi`

#### `N23-3` — Laporan Warga: Suara & Foto → Tiket & Klaster (`/laporan-warga`)
- **Formulir publik ramah ponsel** (bekerja luring lewat infrastruktur `/field`): jenis kejadian (12 `HazardType`), lokasi (GPS opsional/pilih di peta lokal), uraian teks; **suara** via Web Speech API `id-ID` jika ada (hanya transkrip, audio tidak disimpan); **foto** diperkecil di sisi klien, **metadata EXIF/GPS dibuang** kecuali persetujuan eksplisit, berlabel `Belum diverifikasi`.
- **Pemrosesan:** laporan masuk `citizen_reports` (di `opsDb` untuk Live; Simulasi memakai himpunan turunan deterministik, I-6) → **tiket** → **klaster** (jenis bahaya + radius + jendela waktu, deterministik) → klaster memicu **penugasan *ground check* N17** dan menjadi **korroborasi** pada insiden Live terkait; **tidak pernah otomatis `CONFIRMED`** — konfirmasi hanya oleh relawan/otoritas. Deteksi duplikat, pembatas laju per perangkat, tautan ke Panel Hoaks.
- **Privasi & etika:** persetujuan (*consent*) eksplisit; kontak opsional dan fiktif di Simulasi; foto Simulasi = ilustrasi SVG berlabel `SIMULASI`, **tanpa wajah/orang nyata**; retensi mengikuti N21-3; data warga tidak tampil ke peran tak berwenang.
- **Tes:** unit — pembersihan EXIF, pengklasteran deterministik, klaster → penugasan N17 (bukan konfirmasi otomatis), pembatas laju/duplikat, persetujuan wajib, tak ada data pribadi di log; E2E ponsel 390×844 (kirim laporan teks + foto ilustrasi uji, luring lalu sinkron), 0 tombol mati, 0 baris uji tertinggal; sidik jejak tetap.
- **Commit:** `feat(n23-3): laporan warga suara dan foto menjadi tiket, klaster, dan penugasan ground check`

#### `N23-4` — Pemandu Modul: Palet Perintah, Misi Terpandu, & Cerita Modul (`/bantuan`)
- **Palet Perintah** (`Ctrl+K`/tombol): pencarian fuzzy atas rute, aksi cepat (mis. "buka Peta Radar", "buat Laporan Lapangan", "ekspor SITREP"), dan pertanyaan Tanya Data; dialog aksesibel, `Esc` menutup + fokus kembali, hasil dibatasi peran (guard C).
- **Misi Terpandu** (panel kecil per modul): 3–5 misi/modul (mis. Peta Radar: temukan insiden → buka drawer → cek Kelas Respons → What-If) dengan **deteksi selesai otomatis** dari keadaan nyata; kemajuan tersimpan lokal; tidak memblokir pemakaian.
- **Cerita Modul:** memakai **mesin DSL tur (A)** untuk memutar cerita 60–90 dtk per modul dari `/bantuan` (tanpa menambah bab tur), dengan Ambil alih.
- **Tes:** unit — fuzzy/izin peran, deteksi selesai misi dari keadaan, cerita memakai DSL yang sama dan `fallbacks === 0`; E2E — palet keyboard penuh, misi selesai oleh skrip uji, 0 tombol mati.
- **Commit:** `feat(n23-4): palet perintah, misi terpandu, dan cerita modul`

**Titik periksa Track E:** V3 penuh; sidik jejak identik; Tur 20 Bab `fallbacks === 0`; tulis buku besar + `PROGRESS.md`.

## 9. Track F — Integrasi & Penutupan

### `N24-1` — Uji "Hari Penuh" Lintas-Track & Peninjauan `DITUNDA`
- Tulis `tests/e2e/n24-hari-penuh.spec.ts` (fixture luring, tanpa jaringan, tanpa pesan sungguhan): satu alur menyeluruh — (1) berita Live dari fixture lolos filter → insiden di peta; (2) tombol "Bukan bencana alam" menolak berita non-bencana; (3) login peran berwenang; (4) laporan warga → klaster → *ground check*; (5) briefing pagi memuat butir bersumber; (6) rapat menghasilkan butir `USULAN` → disahkan → muncul di briefing/SITREP; (7) koordinasi terkirim ke kotak keluar `DRY_RUN` (instruksi atas nama MDMC → 422); (8) insiden ditutup → AAR → arsip; (9) rantai audit terverifikasi utuh; (10) beralih ke Simulasi → sidik jejak tetap baseline, tur otomatis 20/20 `fallbacks === 0`.
- Tinjau kembali semua kartu `DITUNDA`: selesaikan yang bisa; yang tidak bisa dipertahankan sebagai batasan jujur di `docs/LIMITATIONS.md`.
- **Commit:** `test(n24-1): alur hari penuh lintas-track dan peninjauan kartu ditunda`

### `N24-2` — Audit Mutu Menyeluruh (Keamanan, Aksesibilitas, Performa, Luring, Privasi)
- **Keamanan:** tinjau semua rute `POST/PUT/PATCH/DELETE` baru (guard sesi, validasi masukan `zod`, pembatasan laju, tanpa SSRF pada adapter sumber — hanya host registri, tanpa ekspansi URL dari masukan pengguna), header keamanan, cookie, tak ada rahasia di repo (`git log -p` periksa pola kunci). Jalankan skill/tinjauan keamanan bila tersedia.
- **Aksesibilitas:** pemeriksaan keyboard penuh di rute baru; bila `@axe-core/playwright` dipasang (devDependency JS murni; catat), 0 pelanggaran serius/kritis pada: pembuka tur, satu bab (desktop+ponsel), Ringkasan, `/briefing`, `/rapat`, `/laporan-warga`, `/kejadian`, `/sumber-data`.
- **Performa:** ukur ulang JS awal beranda, `/tur`, rute baru; anggaran I-18; laporkan sebelum/sesudah di `docs/PERF-MASTER.md`. Perbaiki regresi.
- **Luring:** matikan jaringan (emulasi) → Mode Simulasi 100% normal, Mode Live jatuh ke cache tanpa error, tur 20/20.
- **Privasi:** `grep`-setara via skrip (`scripts/audit-privacy.ts`, `npm.cmd run audit:privacy`) memindai repo untuk pola nomor HP/rekening/NIK/email nyata dan nama bukan-fiktif pada data/fixture/seed → 0 temuan.
- **Commit:** `chore(n24-2): audit keamanan, aksesibilitas, performa, luring, dan privasi`

### `N24-3` — Dokumentasi Akhir, Regresi Penuh, & Laporan
- Perbarui: `README.md` (peta rute, variabel lingkungan, skrip), `docs/USER_MANUAL.md` (semua fitur baru), `docs/LIMITATIONS.md` (sumber `tidak_tersedia`, batas validitas uji, hal yang belum diverifikasi: uji penetrasi/DPIA), `docs/DEVIATIONS.md` (rapi, terurut kartu), `docs/NASKAH-PRESENTER.md` (selaras narasi tur baru), `docs/AUDIT-TUR-GAMADA-VS-MDIS.md`, `docs/AUDIT-FILTER-BERITA.md`, `docs/MASTER-LEDGER.md` (final), `PROGRESS.md` (Status Terkini: `MASTER RUN N19–N24 SELESAI`, hash commit terakhir, jumlah tes unit/E2E nyata, sidik jejak, durasi tur, presisi/recall berita, sumber tersedia vs tidak).
- Jalankan **V3 terakhir** (`npm.cmd run db:reset` lalu `npm.cmd run verify`, exit 0) dan tampilkan keluaran ringkasnya.
- **Commit:** `docs(n24-3): dokumentasi akhir Master Run N19-N24 dan PROGRESS`
- Tulis **laporan akhir** (§13) dan tutup dengan kalimat: *"Master Run N19–N24 selesai dan `PROGRESS.md` sudah diperbarui. Silakan tinjau `docs/MASTER-LEDGER.md` dan jalankan `npm.cmd run dev` untuk demo."*

## 10. Rangkuman Skrip & Berkas yang Diharapkan

- **Skrip `npm`:** `audit:tour`, `audit:news` (`-- --export-feedback`), `db:push:ops`, `db:backup`, `db:restore`, `retention:run`, `audit:privacy`.
- **Tes baru (nama acuan):** `tests/unit/n19-*.test.ts`, `n20-*.test.ts`, `n21-*.test.ts`, `n22-*.test.ts`, `n23-*.test.ts`; `tests/e2e/n19-tour-gamada.spec.ts`, `n20-*.spec.ts`, `n21-*.spec.ts`, `n22-*.spec.ts`, `n23-*.spec.ts`, `n24-hari-penuh.spec.ts`.
- **Dokumen baru:** `docs/MASTER-LEDGER.md`, `docs/AUDIT-TUR-GAMADA-VS-MDIS.md`, `docs/TUR-20-BAB-SPEC.md`, `docs/AUDIT-FILTER-BERITA.md`, `docs/PANDUAN-UJI-PENGGUNA.md`, `docs/PERF-MASTER.md`.
- **Fixture:** `data/fixtures/news-golden.json`, `data/fixtures/rss-snapshots/`, fixture hidrologi/CAP per adapter.

## 11. Keputusan Default (Ambil Tanpa Bertanya; Catat di Buku Besar)

| Kode | Pertanyaan | Default |
|---|---|---|
| D1 | Ringkasan tur: bab ke-20 atau layar penutup? | **Layar penutup setelah Bab 20**; 20 bab isi tetap (terkunci `AGENTS.md` §4.10 & tes). |
| D2 | Ambang usia berita aktif | 72 jam; dapat diatur lewat konfigurasi. |
| D3 | Target presisi/recall filter | presisi ≥ 0,95; recall ≥ 0,85; 0 *false positive* kategori bukan-bencana-alam/metafora/seremonial. |
| D4 | Durasi tur pada 1× | 7–10 menit; pangkas `wait`, bukan isi. |
| D5 | Penyimpanan produksi | `opsDb` `libsql://` bila env ada; selain itu file lokal + spanduk "Penyimpanan sementara" di Vercel. |
| D6 | Kanal notifikasi | Kotak keluar + Web Push; Telegram/WhatsApp opsional via env; default `DRY_RUN`; hanya dengan persetujuan penerima. |
| D7 | Kedaluwarsa registri sumber daya | 72 jam → kembali `unknown`. |
| D8 | LLM | Tidak wajib; mesin aturan deterministik jadi jalur utama; adaptor LLM opsional default mati. |
| D9 | Sumber tak terbukti dapat diakses tanpa API key | Tandai `tidak_tersedia`; jangan mengarang URL/data. |
| D10 | Dependensi baru | Hanya JS murni bila benar-benar perlu (mis. `web-push`, `@axe-core/playwright`, opsional animasi); catat di `DEVIATIONS.md`; dilarang native. |
| D11 | Kartu yang gagal 3 putaran | Versi minimal aman + `DITUNDA` + catatan (§4.5). |
| D12 | Bahasa UI | Indonesia; tidak menambah EN kecuali sudah ada. |

## 12. Definisi Selesai (Seluruhnya Harus Benar)

1. Seluruh kartu §5 `SELESAI` (atau `DITUNDA` dengan alasan sah dan tercatat); semua commit sesuai I-19; buku besar & `PROGRESS.md` mutakhir.
2. `npm.cmd run verify` exit **0** pada kondisi kode terakhir; **0 failed**; jumlah tes unit/E2E ≥ baseline + tes baru; tak ada `.skip/.only`.
3. Sidik jejak simulasi `95b4a7c1…e4e920` identik byte setelah akhir; Tur 20 Bab `20/20 done`, `fallbacks === 0`, 0 error konsol, tanpa internet, dua putaran identik.
4. Tur setara GAMADA Satu Daerah: pembuka, poster 20 bab, laci, pemutar 38/62 + bottom sheet, progres 20 segmen, narasi ≤ 60 kata berfakta, suara/subtitel, Ambil alih/Kembali, Jejak Data nyata, Ringkasan 6 angka + PDF + Coba sendiri, mode poster terdegradasi, `audit:tour` 0 kait hilang.
5. Berita: golden set ≥ 200 butir; presisi/recall memenuhi D3; sumber baru hanya yang terbukti (sisanya `tidak_tersedia` jujur); umpan balik + kandidat kamus `USULAN`; `/sumber-data` menampilkan kesehatan & mutu sumber.
6. Produksi: `opsDb` persisten (atau fallback jujur), login `scrypt` + sesi aman di Mode Live, audit berantai hash terverifikasi, `/privasi` + retensi + ekspor/hapus, notifikasi `DRY_RUN` berpersetujuan, registri dengan kedaluwarsa → `unknown`.
7. Hidro/Pasca/Latihan/Uji: pemantauan dini jujur, AAR + rehab-rekon + arsip SITREP, tabletop deterministik, SUS anonim.
8. Satu Daerah → MDMC: Briefing & Tanya Data bersumber, Notulen → butir `USULAN`/Koordinasi (422 untuk instruksi), Laporan Warga → klaster → *ground check*, palet + misi + cerita modul.
9. Semua rute baru tanpa tombol/tautan mati; aksesibilitas, privasi, keamanan, luring, dan performa lolos audit `N24-2`.
10. Tidak ada rahasia/nomor/nama nyata di repo; tidak ada pelanggaran I-9…I-15 (anti-tujuan §5 `AGENTS.md`).

## 13. Format Laporan Akhir (Tulis di Chat Setelah `N24-3`)

1. **Status:** daftar kartu `SELESAI`/`DITUNDA` (dengan alasan singkat tiap `DITUNDA`).
2. **Angka nyata:** jumlah tes unit & E2E lulus, status `build`, sidik jejak, durasi tur 1×, presisi/recall berita (sebelum → sesudah), jumlah sumber tersedia vs `tidak_tersedia`, ukuran JS awal sebelum → sesudah.
3. **Penyimpangan** terpenting dari `DEVIATIONS.md` (≤ 7 butir) dan **batasan jujur** dari `LIMITATIONS.md`.
4. **Yang perlu dilakukan pemilik** (mis. mengisi variabel lingkungan untuk `libsql://`/VAPID/Telegram bila ingin kanal nyata; uji pengguna dengan pengurus; keputusan D1 bila ingin Ringkasan jadi bab ke-20).
5. Kalimat penutup §9 `N24-3`.

## 14. Addendum Track G — N25 (setelah `N24-3`; dibuat 2026-12-13)

Master Run N19–N24 telah `SELESAI`. Pengujian pemilik pada kejadian nyata (banjir Jakarta Selatan & Kab. Tangerang, tanah bergerak Trenggalek, laporan penanganan BNPB Padang Pariaman/Bima/Dompu) menunjukkan dua kekurangan: **kejadian itu tidak masuk** Mode Live, dan **estimasi terdampak tidak riil** (rumus kepadatan generik; angka di teks tidak diekstrak). Keduanya ditangani oleh **Track G** dalam lampiran **L5** (`prompt_fase_n25_cakupan_berita_nasional_dan_sistem_penentuan_terdampak.md`, kartu `N25-0`…`N25-11`).

- **Mode eksekusi:** sama dengan §1 — satu kali jalan, tanpa berhenti per kartu; protokol §3–§4 berlaku penuh (I-1…I-20, V1/V2/V3, 1 kartu = 1 commit, buku besar, 3 putaran → `DITUNDA`).
- **Kartu pertama `N25-0`** menambahkan bagian "Track G — Addendum N25" ke `docs/MASTER-LEDGER.md` sehingga pengecualian Master Run `AGENTS.md` §1 berlaku untuk Track G.
- **Titik integrasi tambahan:** (a) Penilaian Dampak (`ImpactAssessment`) menjadi sumber tunggal angka dampak Live untuk peta, `/kejadian`, `/qrd`, `/kebutuhan`, Briefing/Tanya Data (E), dan SITREP Live; (b) Koreksi angka & impor laporan resmi memakai login sesi (C), audit berantai hash (C), dan status `USULAN` (I-10); (c) Mode Simulasi **tidak berubah** — sidik jejak `95b4a7c1…e4e920` tetap identik byte (I-6).
- **Titik periksa Track G:** `N25-11` menjalankan V3 penuh; setelah itu tidak ada kartu lain.


## 15. Addendum Track H — N26 (setelah `N25-11`; dibuat 2026-12-14)

Track G telah `SELESAI` (commit `5efb6cd`) dan hasil riset data DIY (W1-W9) masuk ke `data/diy-riset/` (commit `1e7072e`). Data itu **nyata** tetapi tidak lengkap (RT hanya 45/438 kalurahan, rumah 0/438, tanpa zonasi tsunami, tanpa riwayat bencana, lisensi sumber tidak dinyatakan) dan menyingkap dua pelanggaran kesopanan sumber di registri (MAGMA melarang crawler; klaim `robots` BPBD DIY tanpa bukti). **Track H** (lampiran **L6**, `prompt_fase_n26_integrasi_data_riset_diy.md`, kartu `N26-0`...`N26-11`) memasangnya dengan jujur.

- **Mode eksekusi:** sama dengan §1 - satu kali jalan, tanpa berhenti per kartu; protokol §3-§4 berlaku penuh.
- **Kartu pertama `N26-0`** menambahkan bagian "Track H - Addendum N26" ke `docs/MASTER-LEDGER.md` sehingga pengecualian Master Run `AGENTS.md` §1 berlaku untuk Track H.
- **Batas keras:** Mode Simulasi **tidak berubah** (sidik jejak `95b4a7c1...e4e920` identik byte); data riset berlabel `DATA RISET` hanya di Mode Live; `AGENTS.md` tidak diubah oleh agen (usulan amandemen §4.8 masuk `docs/DEVIATIONS.md`); tidak ada jaringan di tes; tidak ada push/publikasi oleh agen.
- **Titik periksa Track H:** `N26-11` menjalankan V3 penuh; setelah itu tidak ada kartu lain.