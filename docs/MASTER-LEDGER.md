# MASTER-LEDGER — Buku Besar Master Run N19–N24

> Memori resmi **Master Run** (`prompt_master_n19_n24_eksekusi_berkelanjutan.md`). Diperbarui **setelah setiap kartu**.
> Saat memulai atau melanjutkan sesi (`lanjut`): baca `AGENTS.md` → `PROGRESS.md` → berkas ini → lampiran track aktif, lalu mulai dari **kartu pertama yang bukan `SELESAI`/`DITUNDA`**.

---

## Kartu Aktif

**`N19-5`** — Track A (Tur 20 Bab setara GAMADA): Ambil Alih ⇄ Kembali ke Tur (`resume` lewat `sessionStorage` + `/tur/<n>?resume=1`, entitas disorot sekilas, chip `Lanjutkan tur`), presenter `?present=1` + Catatan, konstelasi 14 modul, dan Ringkasan penutup (6 angka hitung-naik dari fakta, PDF 2 halaman terang berwatermark lewat `window.print` yang di-*stub* di tes, "Coba sendiri", "Ulangi tur", tautan Kesiapan Pilot `/kesiapan-pilot`, kontrol ponsel ≥ 44 px, naskah Ringkasan ditulis ulang). Sekaligus menutup utang `N19-4`: bagian (d) "angka sama" untuk 6 angka Ringkasan + PDF, dan literal cadangan pada fakta/Ringkasan (`kabupatenCount ?? 2`, `qrdQuakeElapsedMs ?? 95`, `5.9`/`2026`, `highlights.combinedKabupatenCount`, label sementara `TOUR_RINGKASAN_WILAYAH`). Lampiran terikat: `prompt_fase_n19_tur_20_bab_gaya_gamada_satu_daerah.md` (L1, kartu `N19-5`).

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
| Durasi total tur pada 1× | **belum terukur** — tur lama berjalan dengan dwell 4 dtk/langkah atau menunggu narasi suara; anggaran 7–10 menit (D4) dicetak oleh tes unit baru di `N19-3` → **terukur di `N19-3`: 516 dtk (8 mnt 36 dtk)** dari anggaran `durasi.ts`; durasi nyata (jam virtual) disejajarkan di `N19-4` dan diukur ulang di `N19-6` |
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
| `N19-4` Narasi berfakta, suara/subtitel, DSL, Jejak Data | SELESAI | (lihat `git log`: `feat(n19-4)`) | 422 (70 berkas; +5 berkas/+53 tes) | 43 terarah lulus (10 baru `n19-narasi-jejak` + 33 terdampak: `n19-player-responsif` 9, `n19-tour-gamada` 11, `n15` 3, `n16` 3, `tur-presenter`, `tur-lompat-bab`, `tur-autoplay`, `tur-ambil-alih`, `tur-angka-sama`, `no-dead-buttons` 2 → 24 rute/562 tombol/135 tautan/0 mati; reset 915 ms, facts ≤ 7 ms, QRD ≤ 8 ms); total suite kini 18 berkas / 66 tes | =B | Narasi 20 bab (`body ≤ 60 kata`, `happened[]`, `caps[]`) seluruhnya dari `facts.ts`; DSL 12 kata kerja + `opRunner` (`fb`, `PausableSleeper`); `?rate=` = pacing nyata, `?dwellMs=` = mode cepat; Suara/Volume/Subtitel + "Narasi teks aktif."; waktu tunggu panggung 30 dtk → poster + 1 fallback; Jejak Data 8 simpul dari `world_events`+`audit_logs` (tanpa baris baru) + `GET /api/v1/tour/jejak`; kait `doneLog/fillsLog/fallbackLog/state/summary()`; `audit:tour` 35/35, 0 hilang. Beranda 585,4 kB (=N19-3), `/tur` 134,0 kB. Bagian (d) untuk 6 angka Ringkasan + PDF dipindah ke `N19-5`; INP ke `N19-6`. Lihat `DEVIATIONS.md` N19-4 (16 butir). |
| `N19-5` Ambil alih/resume, presenter, konstelasi, ringkasan | BELUM | | | | | |
| `N19-6` Regresi penuh track A (titik periksa) | BELUM | | | | | |
| **Track B — Berita Akurat & Sumber Kaya (L2)** | | | | | | |
| `N20-1` … `N20-6` | BELUM | | | | | Diperinci saat track dimulai. |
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
