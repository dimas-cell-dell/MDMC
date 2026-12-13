# MASTER-LEDGER — Buku Besar Master Run N19–N24

> Memori resmi **Master Run** (`prompt_master_n19_n24_eksekusi_berkelanjutan.md`). Diperbarui **setelah setiap kartu**.
> Saat memulai atau melanjutkan sesi (`lanjut`): baca `AGENTS.md` → `PROGRESS.md` → berkas ini → lampiran track aktif, lalu mulai dari **kartu pertama yang bukan `SELESAI`/`DITUNDA`**.

---

## Kartu Aktif

**`N20-4`** — Track B (lampiran L2, kartu `N20-4`), perkaya sumber **hanya dengan adapter yang terbukti** dapat diakses tanpa API key: media lokal DIY (Harian Jogja, Tribun Jogja, Kedaulatan Rakyat, Radar Jogja, Detik Jogja, Kompas regional, Kumparan/Liputan6 bila ada RSS) dan media nasional (Liputan6, Suara.com, Okezone, Merdeka, Sindonews, Kumparan) = `TIER_3_PERLU_VERIFIKASI` + dedup dengan media nasional; otoritas (BNPB, BPBD DIY/Sleman/Bantul/Kulon Progo/Gunungkidul/Kota Yogyakarta, BPPTKG, BMKG peringatan dini/CAP, Basarnas, SiPongi bila tanpa key) = Tier-1/2 sesuai sifat sumber; kanal Persyarikatan (Muhammadiyah, MDMC, Lazismu, Suara Muhammadiyah) = Tier-2 informatif; opsional PetaBencana.id/Open-Meteo. **Prosedur wajib per kandidat:** (1) buktikan feed/API publik benar-benar ada dan terbuka tanpa key, (2) simpan sampel ringkas ke `data/fixtures/` untuk tes luring (bukan salinan artikel; master I-19), (3) bila tidak ada/diblokir/berbayar → **jangan dipaksakan**: catat di `docs/LIMITATIONS.md` dan tampilkan di `/sumber-data` sebagai `tidak_tersedia`; **dilarang mengarang URL feed**. **Aturan setiap adapter:** `fetchSourceWithConditionalCache` (ETag `304`, *backoff* per sumber, timeout ≤ 6 dtk; HTTP 429 → backoff), tidak pernah HTTP 500, fallback luring ke cache/snapshot, hanya judul + cuplikan + tautan + metadata, atribusi penerbit terisi, hormati `robots.txt`/ketentuan layanan, dan lewat gerbang N20-2. Satu berkas adapter per sumber di `src/lib/live/`; registri tunggal `src/lib/live/sourceRegistry.ts` (id, nama, kelompok, tier, URL, interval, `enabled`, `requiresKey: false`); daftar putih domain diturunkan dari registri; `directoryHelpers.ts` dan `/sumber-data` membaca registri yang sama; panggilan **paralel** dengan batas konkurensi + *single-flight* yang ada. Tes: per adapter (parsing fixture, ETag 304, timeout/backoff, fallback tanpa jaringan, atribusi) dan registri (tanpa URL ganda, semua `requiresKey === false`); `no-apikey-maps.test.ts` tetap hijau; **tes tidak boleh memanggil jaringan** (I-5). Probe feed nyata dilakukan manual satu kali di luar tes. Kartu rute/UI (`/sumber-data`) ⇒ verifikasi V2 termasuk `no-dead-buttons.spec.ts`. Catatan dari `N20-1/2`: Google News membalas HTTP 429 → adapter wajib backoff; ambang usia/dedupe/gerbang berasal dari `evaluateNewsGate`. Commit: `feat(n20-4): registri sumber dan adapter media lokal, otoritas, serta kanal Persyarikatan`.

---

## Baseline (diukur nyata pada 2026-12-12, sebelum kartu `N19-1`)

| Metrik | Nilai |
|---|---|
| `check:static` | 0 pelanggaran determinisme & pagar Windows |
| Tes unit | **51 file / 233 tes lulus** (+1 file / 2 tes penjaga sidik jejak `m0-fingerprint-baseline.test.ts` di `M-0` ⇒ **52 file / 235 tes**) |
| Tes E2E Playwright | **15 berkas / 36 tes lulus** (4,1 menit) |
| `npm.cmd run verify` | **exit 0**, total 5,81 menit |
| Build (`next build`) | 65 halaman statis dibuat; sukses |
| JS awal beranda (First Load JS) | `/` = **583 kB** (rute 32,5 kB) · `/tur` = **588 kB** (rute 161 B) · `/tur/notes` = 116 kB · bersama semua rute = 103 kB |
| Sidik jejak dunia (`seed=2026`, `22:00`) | `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` (**39 event**), dijaga `tests/unit/m0-fingerprint-baseline.test.ts` |
| Durasi total tur pada 1× | **belum terukur** — tur lama berjalan dengan dwell 4 dtk/langkah atau menunggu narasi suara; anggaran 7–10 menit (D4) dicetak oleh tes unit baru di `N19-3` → **terukur di `N19-3`: 516 dtk (8 mnt 36 dtk)** dari anggaran `durasi.ts`; durasi nyata (jam virtual) disejajarkan di `N19-4`; **diukur nyata di `N19-6` pada `rate=1`: 437,9 dtk (7 mnt 18 dtk), tanpa suara** |
| Commit baseline pohon kerja (N12–N18) | `72eb789` |

### Cara menjalankan verifikasi (terisolasi dari server pengguna)

Server `next start` milik pengguna dapat berjalan di port 3000 dan mengunci `data/mdis.db`. Agen **tidak** menghentikannya; verifikasi memakai berkas DB dan port terpisah:

```powershell
$env:MDIS_DB_URL='file:./data/verify.db'; $env:MDIS_E2E_PORT='3101'; npm.cmd run db:reset
$env:MDIS_DIST_DIR='.next-verify'; $env:MDIS_DB_URL='file:./data/verify.db'; $env:MDIS_E2E_PORT='3101'; npm.cmd run verify
```

Sejak `N19-2`, `MDIS_DIST_DIR=.next-verify` menaruh keluaran `next build`/`next start` di folder sendiri sehingga `.next` milik server pengguna tidak tertimpa (butir 3 `DEVIATIONS.md` N19-2).

Tingkat verifikasi (`§4.3`): **V1** = tes baru + `check:static` + seluruh `test:unit` (termasuk penjaga sidik jejak); **V2** = V1 + Playwright terarah + `no-dead-buttons.spec.ts`; **V3** = `verify` penuh di titik periksa akhir track.

---

## Keputusan Default yang Diambil (`§11`)

| Kode | Keputusan |
|---|---|
| D1 | Ringkasan tur = **layar penutup setelah Bab 20**; 20 bab isi tetap (terkunci `AGENTS.md` §4.10 & tes). |
| D2 | Ambang usia berita aktif 72 jam (dapat dikonfigurasi). |
| D3 | Target filter berita: presisi ≥ 0,95; recall ≥ 0,85; 0 *false positive* kategori bukan-bencana-alam/metafora/seremonial. |
| D4 | Durasi tur pada 1×: 7–10 menit; pangkas `wait`, bukan isi. |
| D5 | Penyimpanan produksi: `opsDb` `libsql://` bila env ada; selain itu file lokal + spanduk "Penyimpanan sementara" di Vercel. |
| D6 | Notifikasi: kotak keluar + Web Push; Telegram/WhatsApp opsional via env; default `DRY_RUN`; hanya dengan persetujuan penerima. |
| D7 | Kedaluwarsa registri sumber daya 72 jam → kembali `unknown`. |
| D8 | LLM tidak wajib; mesin aturan deterministik jalur utama; adaptor LLM opsional default mati. |
| D9 | Sumber yang tak terbukti dapat diakses tanpa API key → `tidak_tersedia` (jangan mengarang URL/data). |
| D10 | Dependensi baru hanya JS murni bila benar-benar perlu; dicatat di `DEVIATIONS.md`; dilarang native. |
| D11 | Kartu gagal 3 putaran akar-masalah → versi minimal aman + `DITUNDA` + catatan. |
| D12 | Bahasa UI Indonesia; tidak menambah EN. |

### Keputusan tambahan Master Run (dicatat saat eksekusi)

- **E1 (`M-0`)** Verifikasi agen memakai port `3101` dan `data/verify.db` (lihat atas) agar tidak mengganggu server pengguna di port 3000. Detail: `docs/DEVIATIONS.md` → "Master Run N19–N24 — Kartu `M-0`".
- **E2 (`N19-2`)** Build verifikasi memakai `MDIS_DIST_DIR=.next-verify` (folder keluaran terpisah) agar `.next` server pengguna tidak tertimpa. Detail: `docs/DEVIATIONS.md` → N19-2 butir 3.
- **E3 (`N19-6`)** Uji "tanpa internet" = `navigator.onLine=false` + setiap permintaan HTTP(S) di luar `127.0.0.1` diputus **dan dicatat** (harus kosong). `context.setOffline` tidak dipakai karena ikut memutus server lokal. Pengukuran durasi 1× nyata bersifat opsional (`MDIS_E2E_DURASI_1X=1`, ±9 menit) dan tidak masuk `verify`. Detail: `docs/DEVIATIONS.md` → N19-6 butir 2 dan 4.
- **E4 (`N20-1`)** Golden set berita **sintetis** (ditulis ulang, tanpa nama orang); satu tangkapan RSS nyata dipelajari **di luar repo** (I-19), jadi `data/fixtures/rss-snapshots/` tidak dibuat. Ambang L2 dijaga tes yang sampai `N20-2` berupa `it.fails` (RED terbukti; dibalik menjadi `it` di `N20-2`). Kebijakan label kasus abu-abu: `docs/AUDIT-FILTER-BERITA.md` §2.2. Detail: `docs/DEVIATIONS.md` → N20-1 butir 1–3 dan 6.
- **E5 (`N20-2`)** Keputusan D2 (ambang usia berita) direalisasikan **per bahaya** (jendela siklus hidup N13 48/72/336 jam, horizon 2× → `DITOLAK_USANG`), bukan 72 jam datar, dan dapat dipaksa datar lewat `MDIS_NEWS_MAX_AGE_HOURS`. Id pin hasil dedupe = id anggota paling awal (stabil, dipakai kunci umpan balik `N20-3`). Angka SESUDAH pada golden set bersifat **dalam-sampel**; estimasi di luar sampel dan keterbatasan ada di `docs/AUDIT-FILTER-BERITA.md` §9.3–§9.4. Detail: `docs/DEVIATIONS.md` → N20-2 butir 1, 4, 8.
- **E6 (`N20-3`)** Penolakan lewat umpan balik **memakai override koordinator yang sudah ada** (tanpa kolom baru); satu baris umpan balik per (insiden, peran); kandidat kamus lahir `USULAN` dan hanya `DISAHKAN` oleh klik `admin_pusat`/`pimpinan_pwm`. Peralihan tambahan `DITOLAK → USULAN` ("Buka kembali") ditambahkan agar keputusan manusia dapat dipulihkan dan baris uji E2E dapat dibersihkan lewat API. Detail: `docs/DEVIATIONS.md` → N20-3 butir 4, 6, 8.

---

## Daftar Kartu

Status: `BELUM` · `SEDANG` · `SELESAI` · `DITUNDA`. Kolom *Unit*/*E2E* = total tes lulus **pada akhir kartu**. Sidik jejak "=B" berarti identik dengan baseline.

| Kartu | Status | Commit | Unit lulus | E2E lulus | Sidik jejak | Catatan / Deviasi |
|---|---|---|---|---|---|---|
| `M-0` Orientasi, baseline, buku besar | SELESAI | `c83e654` | 235 | 36 | =B | Baseline merah (2 akar masalah) diperbaiki; lihat `DEVIATIONS.md`. |
| **Track A — Tur 20 Bab (L1)** | | | | | | |
| `N19-1` Audit, spesifikasi 20 bab, indeks tunggal | SELESAI | `2b7539f` | 265 | 36 (tidak dijalankan ulang; kartu V1) | =B | `TOUR_INDEX` + `narration.ts` (`hasFacts`/`fillText`/`renderNarasi`) + `audit:tour` (26 selector, 0 hilang). Dua salinan judul ganda ditemukan & dihapus (`Notes.tsx`, PDF). Lihat `DEVIATIONS.md` N19-1. |
| `N19-2` Pembuka, poster bab, pemilih bab | SELESAI | `66c1ba3` | 318 | 32 terarah lulus (11 baru + 21 terdampak: `no-dead-buttons` 23 rute/555 tombol/0 mati, `radar-ux`, `n15`, `n16`, `tur-*`); total suite kini 16 berkas / 47 tes | =B | `TourEntry` (pembuka/poster/pemutar malas), `ChapterDrawer` dialog aksesibel, `DegradedStage`, bendera URL `tourFlags`. First Load JS `/tur` **589,7 → 135,5 kB**; beranda +0,7 kB (peta chunk runtime). `/tur/21` kini → `/tur`. Lihat `DEVIATIONS.md` N19-2 (12 butir). |
| `N19-3` Pemutar 38/62, bottom sheet, kontrol, progres | SELESAI | `f2e17fe` | 369 (65 berkas; +7 berkas/+51 tes) | 41 terarah lulus (9 baru `n19-player-responsif` + 32 terdampak: `n19-tour-gamada`, `n15`, `n16`, `tur-*`, `radar-ux`, `no-dead-buttons` 24 rute/550 tombol/0 mati); total suite kini 17 berkas / 56 tes | =B | `Player` 3 tata letak (38/62, tablet, ponsel + `BottomSheet`), `BigClock`, progres 20 segmen `progressbar`, `resolveTourShortcut`, `playbackRegistry` (jeda ⇒ 0 sumber daya), `aria-live`. Anggaran durasi tercetak: **516 dtk (8 mnt 36 dtk) → "Mulai tur (±9 menit)"**. Beranda 585,4 kB (netral vs N19-2). `tur-lompat-bab` langkah 4 ditambah tunggu `tour-spotlight-box` (jam bab kini dipasang lebih dulu, G11). INP diukur di `N19-6`. Lihat `DEVIATIONS.md` N19-3 (17 butir). |
| `N19-4` Narasi berfakta, suara/subtitel, DSL, Jejak Data | SELESAI | `3de8de2` | 422 (70 berkas; +5 berkas/+53 tes) | 43 terarah lulus (10 baru `n19-narasi-jejak` + 33 terdampak: `n19-player-responsif` 9, `n19-tour-gamada` 11, `n15` 3, `n16` 3, `tur-presenter`, `tur-lompat-bab`, `tur-autoplay`, `tur-ambil-alih`, `tur-angka-sama`, `no-dead-buttons` 2 → 24 rute/562 tombol/135 tautan/0 mati; reset 915 ms, facts ≤ 7 ms, QRD ≤ 8 ms); total suite kini 18 berkas / 66 tes | =B | Narasi 20 bab (`body ≤ 60 kata`, `happened[]`, `caps[]`) seluruhnya dari `facts.ts`; DSL 12 kata kerja + `opRunner` (`fb`, `PausableSleeper`); `?rate=` = pacing nyata, `?dwellMs=` = mode cepat; Suara/Volume/Subtitel + "Narasi teks aktif."; waktu tunggu panggung 30 dtk → poster + 1 fallback; Jejak Data 8 simpul dari `world_events`+`audit_logs` (tanpa baris baru) + `GET /api/v1/tour/jejak`; kait `doneLog/fillsLog/fallbackLog/state/summary()`; `audit:tour` 35/35, 0 hilang. Beranda 585,4 kB (=N19-3), `/tur` 134,0 kB. Bagian (d) untuk 6 angka Ringkasan + PDF dipindah ke `N19-5`; INP ke `N19-6`. Lihat `DEVIATIONS.md` N19-4 (16 butir). |
| `N19-5` Ambil alih/resume, presenter, konstelasi, ringkasan | SELESAI | `03c486d` | 474 (74 berkas; +4 berkas/+52 tes) | 26 terarah lulus pada putaran akhir (10 baru `n19-ambil-alih-ringkasan` + `n19-tour-gamada` 11, `no-dead-buttons` 2 → 24 rute/563 tombol/148 tautan/42 href internal/0 mati, `tur-ambil-alih`, `tur-angka-sama`, `tur-autoplay`); regresi V2 sebelumnya 52 tes (12 berkas) lulus; total suite kini 19 berkas / 76 tes | =B | "Penuh" = `from=tur-N`+`role`+`focus` (daftar putih) ⇒ modul penuh dalam Simulasi pada jam dunia yang sama (`isTourHandoff`), pil "Kembali ke tur · Bab N" → `?resume=1` tanpa `world/reset` (akar masalah `apiFetch` berganti identitas diperbaiki); chip "Lanjutkan tur" hanya untuk `pointerdown` tepercaya; presenter `P`/`?present=1` (30/70, kursor sembunyi 2 dtk, Catatan jendela kedua); Ringkasan 6 angka hitung-naik dari satu sumber fakta + konstelasi 14/14 + lembar cetak 2 halaman + PDF 6 kartu + "Coba sendiri" (`from=tur-ringkasan`) + Ulangi tur + Kesiapan Pilot; naskah Ringkasan ditulis ulang. Literal cadangan dihapus dari fakta tur/Ringkasan; baris "Eskalasi Skala" PDF dari fakta dunia. **Sisa untuk `N24-2`/`N24-3`:** cadangan `?? 0`/rasio/`sitrepNumber ?? 1`/gempa pada `getWorldOperationalFacts` dan angka kebijakan di templat PDF. Beranda 585,6 kB (+0,2 vs N19-4), `/tur` 134,3 kB. INP ke `N19-6`. Lihat `DEVIATIONS.md` N19-5 (20 butir). |
| `N19-6` Regresi penuh track A (titik periksa) | SELESAI | `ff98bbc` | 474 (74 berkas; kartu ini tanpa tes unit baru) | **82 (20 berkas) lulus lewat `verify` exit 0 dalam 12,21 mnt** (+6 tes `n19-regresi-tur`: 2 putaran luring, INP, 3 axe); `no-dead-buttons` 24 rute/566 tombol/148 tautan/42 href internal/0 mati | =B | Tur otomatis luring (`navigator.onLine=false` + semua permintaan di luar 127.0.0.1 diputus dan dicatat): desktop 74,4 dtk, ponsel 80,4 dtk (`rate=8`), 20/20 bab, `fallbacks=0`, 0 galat konsol/halaman, 0 percobaan internet, 0 panggilan Live, sidik jejak sama antarputaran. **Durasi 1× nyata 437,9 dtk (7 mnt 18 dtk)**, dalam 7–10 mnt (anggaran 516 dtk). INP lab 32–120 ms (tur) dan < 16–104 ms (PDF), anggaran 200 ms. axe WCAG A/AA pada pembuka, Bab 12, Ringkasan (desktop+ponsel): 0 serius/kritis setelah memperbaiki `aria-label` tombol "CC" (Label in Name). `@axe-core/playwright` = devDependency JS murni baru. Temuan luring untuk `N24-2`: Wi-Fi tanpa internet (`onLine=true`) memicu kaskade tile peta radar + galat konsol; penjaga luring `RadarCommandMap` hanya tema `dark`. Beranda 585,6 kB, `/tur` 134,3 kB (tidak berubah). `audit:tour` 35/35, 0 hilang. Lihat `DEVIATIONS.md` N19-6 (11 butir). |
| **Track B — Berita Akurat & Sumber Kaya (L2)** | | | | | | |
| `N20-1` Golden set berita & audit presisi (RED) | SELESAI | `8287de1` | 491 (75 berkas; +1 berkas/+17 tes) | tidak dijalankan ulang (kartu V1, tanpa UI) | =B | Golden set sintetis **253 butir** (97 positif/156 negatif; 12 bahaya, 32% DIY; 8 kategori tolak, 17–22 butir; banyak negatif keras) di `data/fixtures/news-golden.json`; `newsAudit.ts` murni (jalur identik produksi) + `npm run audit:news`. **Angka SEBELUM: presisi 82,9%, recall 70,1%** (TP 68/FP 14/FN 29/TN 142); FP kritis `bukan_bencana_alam` 2, `metafora` 1; `retrospektif_usang` bocor 8/19 (tanpa pemeriksaan usia); recall terendah karhutla 1/7, erupsi 4/9. RED terbukti (4 tes gagal) lalu dipasang `it.fails` agar komit hijau (dibalik di `N20-2`). Uji asap RSS nyata (445 item, tangkapan di luar repo): 40% yang diterima berusia > 72 jam; 31 pin ≈ 8 kejadian. Akar masalah per FP/FN: `docs/AUDIT-FILTER-BERITA.md`. Lihat `DEVIATIONS.md` N20-1 (9 butir). |
| `N20-2` Filter berlapis, usia berita, deduplikasi lintas media (GREEN) | SELESAI | `ff8e1d9` | 694 (76 berkas; +1 berkas/+203 tes `n20-news-gate`) | tidak dijalankan ulang (kartu V1, tanpa UI) | =B | **Angka SESUDAH (golden set 272 butir, dalam-sampel): TP 103 / FP 0 / FN 0 / TN 169 → presisi 100%, recall 100%**, semua ambang terpenuhi (`audit:news -- --strict` exit 0); pada 253 butir asli TP 97 / FP 0 / FN 0 (SEBELUM TP 68 / FP 14 / FN 29). Satu gerbang `evaluateNewsGate` untuk produksi **dan** audit; lapisan tolak `newsRejectRules.ts`; usia per bahaya (48/72/336 jam, horizon 2×, kode baru `DITOLAK_USANG`, `MDIS_NEWS_MAX_AGE_HOURS`); gazetteer +682 kata kunci + penjaga homonim; kueri Google News dipersempit (**belum divalidasi ke jaringan nyata**); dedupe lintas media `newsDedupe.ts` (id pin = anggota paling awal). **Tangkapan RSS nyata: 98 → 91 diterima, 98 → 33 pin, usia tertua ±145 hari → 121 jam**; tinjauan manual presisi ≥ 96,7% (sebagian dalam-sampel). Dua berkas tes bertanggal Des 2026 diberi jam palsu (ekspektasi tidak diubah). Lihat `docs/AUDIT-FILTER-BERITA.md` §9 dan `DEVIATIONS.md` N20-2 (12 butir). |
| `N20-3` Umpan balik manusia "Bukan bencana alam" + antrean kamus `USULAN` | SELESAI | (lihat `git log`: `feat(n20-3)`) | 792 (78 berkas; +2 berkas/+98 tes: `n20-news-feedback` 63 + `n20-news-feedback-store` 35) | 22 terarah lulus: **4 baru `n20-umpan-balik`** (19,3 dtk) + 18 terdampak (`no-dead-buttons` 2 → **25 rute/575 tombol/154 tautan/42 href internal/0 mati**, `n13`, `n18`, `n12`, `radar-ux`); total suite kini 21 berkas / 86 tes | =B | Tombol **"Bukan Bencana Alam"** + dialog alasan (5 alasan + "Sudah benar") di `IncidentCommandDrawer` (juga tombol Tier 3), `/kejadian`, `/kejadian/[id]` → berita media Live langsung `DITOLAK_NON_KEJADIAN` (override koordinator yang sudah ada), hilang dari peta, teraudit (mode `live`), Status Resmi tak berubah. Tabel `news_feedback` + `news_dictionary_candidates`; `POST/GET/DELETE /api/v1/live/incidents/[id]/feedback`; `GET /api/v1/live/filter-review`; `PATCH …/candidates/[id]` hanya `rule:ratify` (`admin_pusat`/`pimpinan_pwm`) + banner "Pengesahan demo…". Kandidat n-gram lahir **`USULAN`**, aktif di gerbang hanya setelah klik pengesahan manusia; frasa dijaga validator (bukan kosakata bahaya, bukan nama tempat, bukan angka). Tab **Tinjauan Filter** di `/sumber-data`. `npm run audit:news -- --export-feedback` → kandidat golden set. Golden set tak berubah (TP 103/FP 0/FN 0/TN 169). Beranda 588 kB (+4 kB), `/sumber-data` 135 kB (+9 kB). Tambahan di luar L2: peralihan `DITOLAK → USULAN` ("Buka kembali"). Lihat `DEVIATIONS.md` N20-3 (14 butir). |
| `N20-4` Registri sumber & adaptor terverifikasi | BELUM | | | | | |
| `N20-5` Pemantau kesehatan & mutu sumber (`/sumber-data`) | BELUM | | | | | |
| `N20-6` Regresi penuh Track B (titik periksa V3) | BELUM | | | | | |
| **Track C — Kesiapan Produksi (L3)** | | | | | | |
| `N21-1` … `N21-6` | BELUM | | | | | Diperinci saat track dimulai. |
| **Track D — Hidrologi, Pascabencana, Latihan, Uji Pengguna (L4)** | | | | | | |
| `N22-1` … `N22-5` | BELUM | | | | | Diperinci saat track dimulai. |
| **Track E — Adopsi Fitur Satu Daerah** | | | | | | |
| `N23-1` Briefing pagi & Tanya Data (`/briefing`) | BELUM | | | | | |
| `N23-2` Rapat → Notulen & Koordinasi (`/rapat`) | BELUM | | | | | |
| `N23-3` Laporan Warga suara & foto (`/laporan-warga`) | BELUM | | | | | |
| `N23-4` Palet perintah, misi terpandu, cerita modul (`/bantuan`) | BELUM | | | | | |
| **Track F — Integrasi & Penutupan** | | | | | | |
| `N24-1` Uji "Hari Penuh" & tinjauan `DITUNDA` | BELUM | | | | | |
| `N24-2` Audit mutu (keamanan, a11y, performa, luring, privasi) | BELUM | | | | | |
| `N24-3` Dokumentasi akhir, regresi penuh, laporan | BELUM | | | | | |

---

## Catatan Titik Periksa Track

*(diisi di akhir setiap track: hasil V3, jumlah tes, sidik jejak, durasi tur)*

### Track A — Tur 20 Bab (`N19-1`…`N19-6`) · V3 pada 2026-12-13

- `npm.cmd run verify` **exit 0 (12,21 menit)** pada build hermetik `.next-verify`/port 3101/`data/verify.db`: `check:static` 0 pelanggaran · unit **74 berkas / 474 tes** · `next build` sukses · E2E **20 berkas / 82 tes** (10,3 mnt) · `no-dead-buttons` 24 rute, 566 tombol, 148 tautan, 42 href internal, 0 mati · `/world/reset` 250,7 ms, fakta ≤ 11,7 ms, QRD ≤ 6,4 ms.
- Sidik jejak `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` (39 event) tetap sama di setiap kartu dan di dua putaran tur luring (desktop 1440×900 dan ponsel 390×844).
- Tur 20 Bab: 20/20 bab, `fallbacks === 0`, 0 galat konsol/halaman, tanpa internet; durasi nyata 1× **437,9 dtk** (anggaran 516 dtk); INP lab ≤ 120 ms; axe 0 serius/kritis. `audit:tour --strict` 35/35 selector, 0 hilang.
- JS awal: `/` 585,6 kB (baseline 583), `/tur` 134,3 kB (baseline 588). Tes baru Track A: unit 235 → 474 (+239), E2E 36 → 82 (+46).
- Utang yang dibawa: literal cadangan `getWorldOperationalFacts` dan angka kebijakan templat PDF (`N24-2`/`N24-3`, lihat `DEVIATIONS.md` N19-5 butir 13–14); kaskade tile/penjaga luring peta radar (`N24-2`, `DEVIATIONS.md` N19-6 butir 2); pelanggaran axe `moderate`/`minor` dan audit modul di dalam iframe (`N24-2`).
