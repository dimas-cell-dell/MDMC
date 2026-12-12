# PROMPT FASE N20: Sumber Berita & Data Lebih Kaya, serta Filter "Hanya Bencana Alam" yang Terukur (Golden Set, Umpan Balik Manusia, Kesehatan Sumber)

> **LAMPIRAN L2 dari `prompt_master_n19_n24_eksekusi_berkelanjutan.md`.** Mengikat sebagai spesifikasi Track B. Bila dijalankan lewat prompt induk, **Gerbang ⛔ tidak berlaku** (diganti titik periksa lalu lanjut otomatis). Tabel `news_feedback` yang dibuat di `N20-3` akan dimigrasikan ke `opsDb` oleh `N21-1` (lihat prompt induk §6).

> **PANDUAN EKSEKUSI AGEN (VS CODE CLAUDE — WINDOWS):**
> - Baca `AGENTS.md` dan `PROGRESS.md` lebih dulu. Pagar Windows, 10 Aturan Domain MDMC, TDD, dan larangan API key pada peta (`tests/unit/no-apikey-maps.test.ts`) berlaku mutlak.
> - **Baseline (pasca N19):** seluruh tes N19 hijau; sidik jejak simulasi `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` identik. Fase ini **hanya** menyentuh Mode Live; nol dampak pada `world_events`, `facts.ts`, dan Mode Simulasi.
> - Kerjakan `N20-1` s.d. `N20-6` berurutan, 1 kartu = 1 commit (`feat(n20-X): ...`). Catat penyimpangan di `docs/DEVIATIONS.md`.

---

## 1. Masalah yang Diselesaikan

1. **Sumber berita terlalu sempit.** Saat ini: 4 query Google News, Antara nasional + Antara Jogja (2 feed), CNN Indonesia, dengan whitelist hanya 7 domain (`CREDIBLE_MEDIA_WHITELIST_DOMAINS` di `src/lib/live/newsScraper.ts`). Media lokal DIY, kanal BPBD, siaran pers BNPB, dan kanal Muhammadiyah belum ada.
2. **Berita non-bencana-alam masih lolos** meski ada saringan 2-tingkat N13 (`newsFilterLexicon.ts`, `newsFilterEngine.ts`). Penyebab belum diaudit; **jangan menebak** — ukur dulu (`N20-1`).
3. Filter belum **terukur**: tidak ada himpunan uji berlabel yang menjaga presisi/recall dari regresi, dan tidak ada jalur umpan balik manusia.

## 2. Definisi Cakupan ("Bencana Alam")

Yang **lolos** hanya kejadian aktual (atau peringatan resmi aktif) untuk **12 `HazardType` MDIS** di `src/lib/types/incident.ts`: `banjir, banjir_bandang, lahar_dingin, longsor, gempa, tsunami, likuifaksi, erupsi, cuaca_ekstrem, gelombang_ekstrem, kekeringan, karhutla`.

Yang **ditolak** (`DITOLAK_NON_KEJADIAN`, dengan alasan terstruktur `rejectReason`), antara lain:

| Kategori tolak | Contoh |
|---|---|
| Bukan bencana alam | kecelakaan lalu lintas/kapal/pesawat, kriminal, kebakaran gedung/rumah/pasar (kecuali karhutla), keracunan, konflik/kerusuhan, bencana non-alam seperti wabah (bukan cakupan modul ini) |
| Metafora & kiasan | "banjir promo", "gempa politik", "tsunami PHK", "longsor suara" |
| Seremonial / non-kejadian | simulasi, gladi, apel siaga, sosialisasi, pelatihan, HUT, jambore, lomba, seminar |
| Anggaran / kebijakan tanpa kejadian | BTT, APBD, rapat anggaran, penetapan status tanpa kejadian |
| Retrospektif / usang | peringatan "N tahun lalu", kilas balik, berita > batas usia (lihat `N20-2`) |
| Opini / advertorial / jualan | kolom opini, promosi produk "tahan banjir" |
| Luar cakupan geografis | bencana luar negeri (kecuali sumber humaniter GDACS/ReliefWeb yang memang ditandai asing) |
| Hoaks teridentifikasi | cocok dengan antrean/klarifikasi hoaks MEAL |

Agen **wajib mengonfirmasi daftar 12 jenis di kode** sebelum memakainya; bila berbeda, kode yang benar dan catat di `DEVIATIONS.md`.

## 3. Kartu Kerja

### `N20-1` — Audit Presisi & Himpunan Uji Berlabel (*Golden Set*) — RED dulu
- **Implementasi:**
  - Buat `data/fixtures/news-golden.json` (**≥ 200 judul + cuplikan**, UTF-8) berlabel `{ id, title, snippet, publisher, pubDate, expected: "LOLOS"|"TOLAK", hazard?, rejectCategory? }`. Komposisi minimal: ≥ 80 positif (tersebar di 12 jenis bahaya, ±30% DIY), ≥ 120 negatif yang mewakili **setiap** kategori tolak pada tabel §2 (≥ 8 contoh per kategori).
  - Sumber contoh: tangkap **sekali** keluaran RSS nyata (Google News + Antara + CNN) ke `data/fixtures/rss-snapshots/*.xml` untuk dipelajari, lalu **tulis ulang/singkatkan** menjadi fixture berlabel manual (jangan menyalin isi artikel; cukup judul, cuplikan pendek, dan metadata). Tes **tidak boleh** memanggil jaringan.
  - Tulis `scripts/audit-news-filter.ts` (`npm.cmd run audit:news`) yang menjalankan `evaluateNewsRelevance` pada golden set dan mencetak: presisi, recall, matriks kesalahan per kategori, daftar *false positive* dan *false negative*.
  - Tulis `docs/AUDIT-FILTER-BERITA.md`: angka **sebelum** perbaikan + analisis akar masalah per false positive (kamus? query terlalu luas? logika skor? AI opsional?).
- **Tes (`tests/unit/n20-news-golden.test.ts`) — harus GAGAL dulu (RED):** presisi ≥ **0,95** dan recall ≥ **0,85** pada golden set; **0** false positive pada kategori `bukan bencana alam`, `metafora`, dan `seremonial`.
- **Commit:** `test(n20-1): golden set berita dan audit presisi filter`

### `N20-2` — Perbaikan Filter (GREEN) Berdasarkan Akar Masalah Nyata
Perbaiki **hanya** yang ditunjukkan audit; titik awal yang masuk akal:
1. **Gerbang berlapis (fail-closed):** lolos hanya bila judul/cuplikan memuat (a) kata bahaya dari 12 jenis, **dan** (b) kata kerja kejadian atau isyarat dampak (mis. terendam, longsor menimpa, rumah rusak, mengungsi, korban, menutup akses), **dan** (c) lokasi Indonesia teridentifikasi (`indonesiaGeocoder.ts`). Tanpa ketiganya → tolak.
2. **Daftar tolak non-alam** diperluas (kecelakaan, tabrakan, kriminal, pembunuhan, narkoba, pilkada, dsb.) dengan pencocokan frasa utuh/batas kata (hindari false positive parsial).
3. **Usia berita:** `pubDate` lebih tua dari ambang (default 72 jam untuk insiden baru, dapat diatur) tidak boleh menjadi `AKTIF_TERKONFIRMASI`; kata retrospektif ("tahun lalu", "kilas balik", "mengenang") → `SELESAI_ARSIP`/tolak.
4. **Query RSS dipersempit:** hindari kata tunggal ambigu; gunakan frasa kejadian (`"banjir bandang"`, `"tanah longsor"`, `"gempa bumi"`, dst.) dan operator `when:`; periksa ulang ke-4 `GOOGLE_NEWS_*_RSS`.
5. **Deduplikasi lintas media:** kelompokkan judul mirip (normalisasi + kemiripan token, ambang tetap) → satu insiden dengan `corroboratingSources[]`, bukan banyak pin; fusi berita N17 tetap utuh.
6. **AI opsional (Gemini)** hanya untuk kasus ambigu, tetap *fail-closed* dan tidak diperlukan agar tes lulus; luring → pakai aturan deterministik.
- **Tes:** `n20-news-golden.test.ts` hijau (presisi ≥ 0,95, recall ≥ 0,85, 0 FP kategori kritis); seluruh tes N13/N17 lama tetap hijau; tambahkan tes khusus: deduplikasi, usia berita, frasa utuh vs parsial, serta bahwa dua putaran menghasilkan keluaran identik (deterministik).
- **Commit:** `feat(n20-2): filter bencana alam berlapis, usia berita, dan deduplikasi lintas media`

### `N20-3` — Umpan Balik Manusia: "Bukan Bencana Alam" (Tata Kelola, Bukan Otomatis)
- **Implementasi:**
  - Tabel baru `news_feedback` (`id`, `incidentId`, `reason` ∈ {`BUKAN_BENCANA_ALAM`, `METAFORA`, `SEREMONIAL`, `USANG`, `LUAR_CAKUPAN`, `SUDAH_BENAR`}, `reportedByRole`, `createdAt`) di `src/db/schema.ts`; `db:push`.
  - Tombol **"Bukan bencana alam"** + pilihan alasan pada kartu insiden Live (`IncidentCommandDrawer.tsx`, `/kejadian`, `/kejadian/[id]`) → insiden langsung `DITOLAK_NON_KEJADIAN` dan hilang dari peta; tercatat di audit log.
  - Endpoint `POST /api/v1/live/incidents/[id]/feedback` dan antrean tinjauan `/sumber-data` (tab "Tinjauan Filter") yang menampilkan umpan balik dikelompokkan, plus **kandidat entri kamus** hasil ekstraksi n-gram — kandidat lahir berstatus **`USULAN`** dan hanya aktif setelah **disahkan manusia** berperan `admin_pusat`/`pimpinan_pwm` (selaras alur `USULAN → DISAHKAN`, Aturan §4.3). **Tidak ada pembelajaran otomatis tanpa klik manusia.**
  - Umpan balik berlabel `SUDAH_BENAR` ikut menjadi kandidat tambahan golden set (`npm.cmd run audit:news -- --export-feedback`).
- **Tes:** unit (penolakan, audit log, RBAC 403, kandidat kamus berstatus `USULAN`, pengesahan hanya oleh peran berwenang); E2E: klik tombol pada insiden uji → insiden hilang dari peta Live tanpa console error; 0 baris uji tersisa.
- **Commit:** `feat(n20-3): umpan balik manusia pada berita dan antrean tinjauan kamus berstatus USULAN`

### `N20-4` — Perkaya Sumber: Adapter Baru yang Terverifikasi
**Aturan umum setiap adapter** (sama seperti N18): memakai `fetchSourceWithConditionalCache` (ETag `304`, *backoff* per sumber, timeout ≤ 6 detik), tidak pernah melempar HTTP 500, fallback luring ke cache/snapshot, hanya mengambil **judul + cuplikan + tautan + metadata** (tanpa menyalin isi artikel penuh), menampilkan **atribusi penerbit**, menghormati `robots.txt`/ketentuan layanan, dan melewati filter N20-2 yang sama. Berita media = `TIER_3_PERLU_VERIFIKASI` sampai terkonfirmasi (Tier-1 hanya untuk sumber otoritas).

**Prosedur wajib per kandidat:** (1) cek apakah feed RSS/API publik **benar-benar ada dan dapat diakses tanpa API key**; (2) simpan sampel respons ke `data/fixtures/` untuk tes luring; (3) jika feed tidak ada/diblokir/berbayar → **jangan dipaksakan**, catat di `docs/LIMITATIONS.md` dan `/sumber-data` sebagai `tidak_tersedia`. Dilarang mengarang URL feed.

| Kelompok | Kandidat (verifikasi dulu) | Peran |
|---|---|---|
| Media lokal DIY | Harian Jogja, Tribun Jogja, Kedaulatan Rakyat, Radar Jogja, Detik Jogja, Kompas regional (Jogja), Kumparan/Liputan6 bila ada RSS | Tier-3, dedup dengan media nasional |
| Media nasional | Liputan6, Suara.com, Okezone, Merdeka, Sindonews, Kumparan (RSS kategori peristiwa/nasional) | Tier-3 |
| Otoritas | BNPB (siaran pers/informasi bencana), BPBD DIY dan BPBD Sleman/Bantul/Kulon Progo/Gunungkidul/Kota Yogyakarta, BPPTKG (aktivitas Merapi), BMKG peringatan dini cuaca/CAP (perluas adapter nowcast yang ada), Basarnas (operasi SAR), KLHK SiPongi/hotspot karhutla bila tersedia tanpa key | Tier-1/2 sesuai sifat sumber |
| Persyarikatan | Situs resmi Muhammadiyah, MDMC, Lazismu, Suara Muhammadiyah (kanal berita) | Tier-2 informatif; memperkaya konteks respons, bukan menggantikan data resmi |
| Tambahan opsional | PetaBencana.id (laporan banjir *crowdsourced*, hanya bila cakupan & izin API terverifikasi), Open-Meteo (cuaca, sudah ada) | Tier-3 / pendukung |

- **Implementasi:** satu berkas adapter per sumber di `src/lib/live/`, registri sumber tunggal `src/lib/live/sourceRegistry.ts` (id, nama, kelompok, tier, URL, interval, `enabled`, `requiresKey: false`), whitelist domain diturunkan dari registri (bukan daftar manual), dan `directoryHelpers.ts` serta `/sumber-data` membaca registri yang sama. Mode Live memanggil sumber **paralel** dengan batas konkurensi dan *single-flight* yang sudah ada.
- **Tes:** per adapter — parsing dari fixture luring, ETag 304, timeout/backoff, fallback tanpa jaringan, atribusi terisi; registri: tidak ada URL duplikat, semua `requiresKey === false`; `no-apikey-maps.test.ts` tetap hijau.
- **Commit:** `feat(n20-4): registri sumber dan adapter media lokal, otoritas, serta kanal Persyarikatan`

### `N20-5` — Pemantau Kesehatan & Mutu Sumber (`/sumber-data`)
- **Implementasi:** perluas `/sumber-data` dengan per sumber: waktu sukses terakhir, status (`ok/cached_304/backoff/offline/tidak_tersedia`), jumlah item diambil/lolos/ditolak (7 hari), **presisi terukur dari umpan balik** (`news_feedback`), dan peringatan otomatis (banner + audit log) bila sumber tidak mengirim data berarti > 24 jam atau presisinya < 0,8 dengan ≥ 10 umpan balik. Sumber yang mati beruntun dapat ditandai *auto-pause* (bisa diaktifkan lagi manual oleh `admin_pusat`).
- **Tes:** unit untuk agregasi metrik, ambang peringatan, dan *auto-pause*; E2E: halaman memuat tanpa error dan luring tetap menampilkan status terakhir.
- **Commit:** `feat(n20-5): pemantau kesehatan dan mutu sumber data`

### `N20-6` — Regresi Penuh & Pembaruan `PROGRESS.md` ⛔
- **Verifikasi:** `npm.cmd run verify` exit code `0`; `npm.cmd run audit:news` mencetak presisi/recall **setelah** perbaikan (bandingkan dengan angka sebelum di `docs/AUDIT-FILTER-BERITA.md`); sidik jejak simulasi tetap identik; Tur 20 Bab `fallbacks === 0`.
- Perbarui `PROGRESS.md`, `docs/LIMITATIONS.md` (sumber tidak tersedia), dan `docs/USER_MANUAL.md` (cara memakai tombol "Bukan bencana alam").
- **Commit:** `feat(n20-6): regresi penuh fase N20 dan pembaruan PROGRESS`
- **Gerbang ⛔:** berhenti dan laporkan angka presisi/recall nyata sebelum vs sesudah.

## 4. Kriteria Terima Final Fase N20

1. Golden set ≥ 200 butir berlabel masuk repo; presisi ≥ 0,95, recall ≥ 0,85, **0** false positive pada kategori bukan-bencana-alam, metafora, dan seremonial; dijaga tes otomatis tanpa jaringan.
2. Sumber bertambah secara nyata (media lokal DIY, otoritas BNPB/BPBD/BPPTKG/BMKG-CAP, kanal Persyarikatan) — hanya yang terbukti dapat diakses tanpa API key; sisanya tercatat jujur sebagai `tidak_tersedia`.
3. Tombol "Bukan bencana alam" bekerja dan kandidat kamus hanya aktif setelah pengesahan manusia (tanpa pembelajaran otomatis).
4. `/sumber-data` menampilkan kesehatan dan mutu tiap sumber serta peringatan otomatis.
5. Mode Simulasi, sidik jejak, dan Tur 20 Bab tidak berubah; seluruh tes lama dan baru lulus lewat `npm.cmd run verify`.
