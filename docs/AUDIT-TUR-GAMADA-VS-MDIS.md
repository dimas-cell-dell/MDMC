# Audit Tur 20 Bab: GAMADA Satu Daerah vs MDIS (Kartu `N19-1`)

> **Tujuan:** memetakan 22 perilaku tur GAMADA ("Satu Hari di [Daerah]") ke kondisi nyata tur MDIS ("Satu Hari di MDMC DIY") **sebelum** kode Track A ditulis. Dokumen ini ditulis pada kartu `N19-1`, hasil membaca langsung `src/components/tour/*`, `src/lib/tour/*`, `src/lib/world/facts.ts`, `src/app/tur/*`, dan `tests/e2e/tur-*.spec.ts`.
> **Sumber referensi (hanya-baca, pola saja, tidak disalin):** `docs/build/tahap5-plan.md` dan `src/demo-kit/tour/*` pada repo GAMADA.
> **Legenda status:** `ADA` = sudah setara; `SEBAGIAN` = ada tetapi belum memenuhi spesifikasi L1; `BELUM` = tidak ada.
> **Kartu pelaksana** merujuk ke `prompt_fase_n19_tur_20_bab_gaya_gamada_satu_daerah.md` (L1).

## 1. Ringkasan Kondisi Tur MDIS Saat Ini (Baseline Pasca-M-0)

| Aspek | Kondisi terukur |
|---|---|
| Rute | `/tur` (Bab 1), `/tur/[bab]` (1–20 → pemutar; `ringkasan`/`summary`/`21` → ringkasan; selain itu 404), `/tur/notes` (presenter) |
| Pemutar | `src/components/tour/Player.tsx` ±1.800 baris, satu berkas monolit; dimuat statis (tanpa `next/dynamic`) |
| Tata letak | `lg:grid-cols-[32%_68%]` (32/68, bukan 38/62); di bawah `lg` menjadi satu kolom; tidak ada bottom sheet ponsel |
| Mesin langkah | `TourStageStep` = `{ route, roleId, clickSelectors?, spotlightSelector, spotlightLabel, scrollSelector? }`; hanya 1–2 langkah per bab; tanpa jam virtual, `duration`, atau `fb` |
| Panggung | `<iframe>` satu-asal + `postMessage` (`stage:ping`, `spotlight:focus`, `step:click`, `step:scroll`; balasan `stage:ready`, `spotlight:rect`, `step:ack`) |
| Narasi | Tiga sumber teks terpisah: `narrativeTemplates` (`{{kunci}}`, layar), `TOUR_NARRATION_SCRIPTS` (kalimat TTS/subtitel), `docs/NASKAH-PRESENTER.md` (catatan presenter) |
| Judul/jam bab | Tersebar di **4 tempat**: `chapters.ts`, `narrationScripts.ts`, `facts.ts` (`TOUR_CHAPTER_SPECS`), `NASKAH-PRESENTER.md` (lihat §3) |
| JS awal | `/tur` 161 B rute + 588 kB *first load* (beranda `/` 583 kB) |
| Kait uji | `window.__MDIS_TOUR_METRICS__ = { fallbacks, completedSteps, currentBab, view, fingerprint }` |
| Tes | 5 berkas E2E `tur-*.spec.ts` + `n15`/`n16` yang menyentuh tur; unit `tour-engine`, `tour-narrator` |
| Sidik jejak | `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` (39 peristiwa, seed 2026, 22:00) |

## 2. Tabel Audit G1–G22

| # | Perilaku GAMADA | Status | Berkas MDIS terkait | Temuan | Kartu |
|---|---|---|---|---|---|
| G1 | Pembuka sinematik (±12 dtk) | **BELUM** | `src/app/tur/page.tsx`, `Player.tsx` | `/tur` langsung memasang pemutar Bab 1. Tidak ada awan titik kalurahan, jam analog berputar ke 05:30, eyebrow, judul, maupun tombol "Mulai tur" / "Pilih bab". Belum ada penghormatan `prefers-reduced-motion`, `?static=1`, `?off=tourCinematics`. | N19-2 |
| G2 | Poster bab dingin `/tur/[bab]` | **BELUM** | `src/app/tur/[bab]/page.tsx` | `/tur/12` memasang pemutar dan langsung menyiapkan dunia. Tidak ada poster (nomor+jam, judul, narasi, kartu modul, "Putar bab 12", "Mulai dari awal"), tidak ada pramuat saat hover/fokus. Bab di luar 1–20 menghasilkan **404**, bukan redirect ke `/tur`. Penyiapan dunia (`runPrepareThrough`: `reset` bila mundur lalu `advance`) sudah idempoten secara perilaku. | N19-2 |
| G3 | Pemilih bab (laci) | **SEBAGIAN** | `Player.tsx` (±baris 864–950, `tour-chapter-drawer`, `drawer-bab-N`, `drawer-summary-btn`, `tour-drawer-close`) | Daftar 20 baris + ringkasan, dengan nomor 2 digit, jam, judul, jabatan peran, dan lompat bab sudah ada. Belum `role="dialog"`/`aria-modal`, belum navigasi `↑ ↓ Home End`, belum chip modul beraksen (hanya chip "HP Relawan"), belum tanda ✓ "sudah tampil". `Esc` menutup (penangan global) tetapi fokus **tidak dikembalikan** ke pemicu. | N19-2 |
| G4 | Pemutar responsif 38/62 + bottom sheet | **SEBAGIAN** | `Player.tsx` (±baris 1309–1700) | Kisi desktop 32/68 ada; tablet/ponsel hanya menumpuk satu kolom tanpa pita narasi atau `<details>`; tidak ada bottom sheet 3 posisi (`peek/half/full`), pegangan seret, maupun target sentuh 44 px terjamin. `Player.tsx` monolit perlu dipecah. | N19-3 |
| G5 | Kontrol & pintasan | **SEBAGIAN** | `Player.tsx` (±baris 684–757 penangan keyboard; ±1021–1300 kontrol) | Ada: `Spasi`, `← →`, `V`, `C`, `M`, `L`, `P`, `F`, `B`, `R`, `Esc`; kecepatan `0.75/1/1.5`; penangan sudah mengabaikan `INPUT/TEXTAREA/SELECT/contentEditable`. Kurang: `role="radiogroup"` pada kecepatan, tombol "Keluar", *skip link* "Ke kontrol tur". **Cacat ditemukan:** huruf pintasan tidak mengabaikan kombinasi `Ctrl/Alt/Meta`, sehingga `Ctrl+R` (muat ulang peramban) justru memicu ulang bab dan `preventDefault`. Diperbaiki di N19-3. | N19-3 |
| G6 | Progres 20 segmen | **SEBAGIAN** | `Player.tsx` (±baris 991–1019, `tour-segment-progress`, `tour-segment-N`) | Ada deret 20 segmen lompat bab (`role="group"`, `aria-label="Lompat ke Bab n: judul"`), segmen lewat berwarna, **disembunyikan di bawah `md`**. Bukan `role="progressbar"` dengan `aria-valuenow`; segmen aktif belum terisi `scaleX` mengikuti jam virtual bab. | N19-3 |
| G7 | Jam besar (analog + digital) | **SEBAGIAN** | `Player.tsx` (`tour-world-clock`) | Jam digital mengikuti jam dunia ada. Jam analog belum ada; tipografi belum "jam besar". | N19-3 |
| G8 | Narasi berfakta (`title/body/happened/caps`, `hasFacts`) | **SEBAGIAN** | `chapters.ts` (`narrativeTemplates`, `renderNarrativeLines`, `formatFactValue`), `facts.ts` (`getChapterFacts`) | Penahanan baris berplaceholder kosong **sudah bekerja** (`renderNarrativeLines` tak pernah mengeluarkan `0/NaN/undefined/...`; diuji `tour-engine.test.ts`). Kurang: bentuk `{ title, body ≤ 60 kata, happened[], caps[] }`, kalimat pengganti `Ringkasan bab tampil setelah data simulasi tersedia.`, dan label `SIMULASI` terpadu. Templat memakai `{{kunci}}`, GAMADA memakai `{kunci}`; `N19-1` menyediakan `hasFacts`/`fillText` yang menerima keduanya. | N19-1 (tipe+fungsi), N19-4 (isi) |
| G9 | Wilayah live (a11y) | **SEBAGIAN** | `Player.tsx` (±baris 1695–1760 bilah subtitel `role="status" aria-live="polite"`), `Constellation.tsx` | `aria-live` hanya ada pada bilah subtitel. Pergantian bab belum diumumkan (judul + kalimat pertama), belum ada batas ≤ 1 caption / 5 dtk. Sorotan (`Spotlight.tsx`) visual saja, tidak memindahkan fokus. Konstelasi punya teks `k / 14 menyala` tetapi SVG hanya `aria-label` statis. | N19-3 |
| G10 | Mesin DSL data-driven + jam virtual | **BELUM** | `chapters.ts` (`TourStageStep`), `Stage.tsx`, `TourStageBridge.tsx`, `Player.tsx` (`dwellMs`) | Langkah hanya `route/click/spotlight/scroll`. Tidak ada `setClock/story/world/navigate/focus/type/ai/wait/await/caption`, tidak ada `fb` per langkah, tidak ada jam virtual `rate` 0,75–16 (Autoplay memakai `dwellMs` atau akhir TTS). Penghitung `fallbacks` sudah ada di tingkat pemutar. Jeda otomatis saat tab tersembunyi belum ada (tanpa `visibilitychange`). | N19-4 (DSL), N19-3 (jam/jeda) |
| G11 | Perilaku awal bab | **SEBAGIAN** | `Player.tsx` (`runPrepareThrough`), `Stage.tsx` (`stage:ready`) | Penyiapan dunia lewat API dan jabat tangan `stage:ready` sudah ada. Belum ada transisi tirai, timer bab yang baru berjalan setelah modul `ready`, maupun pramuat bab berikutnya; `seen` belum ada. | N19-3 |
| G12 | Anggaran durasi 7–10 menit | **BELUM** | `Player.tsx` (`dwellMs` 4000/6000/2200 ms), `narrator.ts` | Durasi ditentukan dwell atau TTS; total pada 1× belum pernah diukur atau dicetak. | N19-3 (ukur+cetak), N19-6 (final) |
| G13 | Ambil alih ⇄ Kembali ke tur | **SEBAGIAN** | `Player.tsx` (`takeover`), `tur-ambil-alih.spec.ts` | Tombol `tour-takeover-btn`, spanduk, dan `tour-resume-btn` ada. Belum menyimpan `{ bab, rate, seen }` ke `sessionStorage`, belum `/tur/<n>?resume=1`, belum parameter `from=tur-N`/`focus`, belum chip "Lanjutkan tur" saat sentuhan pengunjung, belum nonaktif beralasan di poster. | N19-5 |
| G14 | Suara & subtitel satu sumber teks | **SEBAGIAN** | `narrator.ts`, `useTourNarrator.ts`, `narrationScripts.ts`, Player (bilah subtitel) | TTS `id-ID` (N16), toggle suara, laju bicara, dan subtitel sudah ada serta memakai `sentences` yang sama. Namun teks layar (`narrativeTemplates`) dan catatan presenter (markdown) **berbeda dari** teks TTS; belum ada kontrol volume dan pesan `Narasi teks aktif.` saat suara tak tersedia. | N19-4 |
| G15 | Presenter + Catatan | **SEBAGIAN** | `Notes.tsx`, `presenterNotes.ts`, `tur/notes/page.tsx`, `tur-presenter.spec.ts` | `BroadcastChannel` `mdis-tour-presenter-v1` dua arah, `P/F/B/R`, dan halaman Catatan sudah ada. Belum `?present=1` dengan kolom narasi ±30% dan kursor yang sembunyi setelah 2 dtk. | N19-5 |
| G16 | Konstelasi modul | **SEBAGIAN** | `Constellation.tsx` (varian `svg` dan `dock`), `TOUR_MODULES_14` | 14 modul, tepi, dan hitungan `k / 14 modul` sudah ada dan diuji. Belum chip `k/14 modul` pada baris `peek` ponsel yang membuka daftar bab. | N19-3 (chip), N19-5 (akhir tur menyala) |
| G17 | Benang cerita + Jejak Data | **BELUM** | `data/fiktif/nama.csv`, `audit_logs` | Tidak ada tokoh yang menembus Bab 6→19 dan tidak ada linimasa Jejak Data. | N19-4 |
| G18 | Ringkasan penutup (6 angka, PDF terang, Coba sendiri) | **SEBAGIAN** | `Summary.tsx`, `facts.ts` (`getTourSummary`), `docs/generator.ts` (`ringkasan_hari`) | Ada 4 kartu KPI dengan `AnimatedCounter`, PDF 2 halaman berwatermark via ekspor server `pdf-lib` (sudah ada dan lulus uji), tombol "Ulangi", dan tautan Kesiapan Pilot. Kurang: **6** angka, tema cetak terang lewat dialog cetak, bagian "Coba sendiri". **Temuan pelanggaran aturan:** `Summary.tsx` menampilkan `0` saat fakta kosong (baris 54–61, bertentangan dengan AGENTS.md §4.5) dan memuat literal cadangan `5.9` serta `2026` (baris 86, 217, 241). | N19-5 |
| G19 | Mode terdegradasi (poster) | **BELUM** | — | Belum ada `?e2e=1&tourDegrade=<modul>` maupun poster modul. | N19-2 |
| G20 | Region-agnostic | **BELUM** | `chapters.ts`, `narrationScripts.ts`, `MobileVolunteerPhone.tsx` | Nama wilayah, sungai, dan tokoh diketik langsung (Merapi, Sleman, Bantul, Kali Gendol, Kali Opak, PRM Glagaharjo, dst.) pada templat, narasi, label sorotan, dan data HP relawan. Aturan L1 §G20: pemeriksaan teks nama wilayah pada `src/components/tour` dan `src/lib/tour` harus kosong kecuali berkas data. Keputusan N19-1: `src/lib/tour/index.ts` (judul 20 bab) dan `src/lib/tour/chapters.ts` bagian data modul dihitung **berkas data** (setara `content/tour.ts` GAMADA); komponen (`*.tsx`) tidak boleh memuat nama wilayah. | N19-2 (komponen), N19-4 (narasi) |
| G21 | Kait uji & audit kait | **SEBAGIAN** | `Player.tsx` (`__MDIS_TOUR_METRICS__`), `scripts/audit-tour-hooks.ts` (baru di kartu ini) | Metrik dasar ada. Belum ada `doneLog`, `fillsLog`, `fallbackLog`, `state`, `summary()`. `npm.cmd run audit:tour` **dibuat pada N19-1** (hanya melaporkan; kait hilang diperbaiki di N19-4). | N19-1 (skrip), N19-4 (perbaikan) |
| G22 | Performa | **SEBAGIAN** | `src/app/tur/*`, `Player.tsx` | `/tur` rute 161 B tetapi *first load* 588 kB (+5 kB dari beranda) karena pemutar diimpor statis. Belum ada impor dinamis; animasi `transform/opacity` belum dijamin; belum ada uji INP. | N19-3 (dinamis), N19-6 |

**Rekap status (22 perilaku):** `ADA` = **0** · `SEBAGIAN` = **15** (G3, G4, G5, G6, G7, G8, G9, G11, G13, G14, G15, G16, G18, G21, G22) · `BELUM` = **7** (G1, G2, G10, G12, G17, G19, G20).

## 3. Temuan Judul/Jam/Modul Ganda (Dasar Indeks Tunggal `TOUR_INDEX`)

Empat tempat mengetik judul dan jam yang sama, dan **sudah menyimpang**:

| Sumber | Peran | Penyimpangan ditemukan |
|---|---|---|
| `src/lib/tour/chapters.ts` (`TOUR_CHAPTERS[].title/targetTime/moduleIds`) | Pemutar, laci, konstelasi | Judul Bab 12 memakai tanda kutip ganda: `Hoaks "Merapi erupsi besar"` |
| `src/lib/tour/narrationScripts.ts` (`title`, `timeLabel`) | TTS + subtitel | Judul Bab 12 **tanpa** tanda kutip; `timeLabel` berformat `05:30 WIB` |
| `src/lib/world/facts.ts` (`TOUR_CHAPTER_SPECS`) | API `/api/v1/tour/facts/[bab]`, ringkasan | Judul Bab 12 memakai tanda kutip tunggal: `Hoaks 'Merapi erupsi besar'` |
| `docs/NASKAH-PRESENTER.md` (`### Bab n · HH.MM — judul`) | Catatan presenter (`presenterNotes.ts`) | Judul Bab 11 bertambah `(QRD)`: `Unit terdekat bergerak (QRD)`; jam berformat `05.30` |

Juga ada judul ringkasan yang diketik ulang pada `Player.tsx` (`Ringkasan "Hari ini di MDMC DIY"`, ±baris 556 dan 971) dan `Summary.tsx`.

**Keputusan:** satu indeks `src/lib/tour/index.ts` (`TOUR_INDEX`) memegang `bab`, `waktu` (`HH:MM`), `modul[]`, dan `judul` kanonik (judul `chapters.ts` dipertahankan: dua puluh judul/jam/modul tidak berubah). `chapters.ts`, `narrationScripts.ts`, `facts.ts`, dan `presenterNotes.ts` membaca darinya; `docs/NASKAH-PRESENTER.md` dan `docs/TUR-20-BAB-SPEC.md` dijaga identik oleh tes `tests/unit/n19-tour-index.test.ts` (heading markdown dibandingkan dengan indeks setelah normalisasi `.` ↔ `:`).

## 4. Ketidaksesuaian Modul ↔ Bab yang Dicek

`TOUR_MODULES_14[].chapters` dibandingkan dengan `TOUR_CHAPTERS[].moduleIds`: **konsisten** untuk 14 modul (mis. `jalur` = Bab 3, 4, 5, 15; `posko` = Bab 10, 13, 15, 16). Tes `n19-tour-index` mengunci kesimetrisan ini dengan `TOUR_INDEX[].modul`.

## 5. Pagar yang Tidak Boleh Dilanggar Selama Track A

- Sidik jejak `95b4a7c1…e4e920` identik setelah **setiap** kartu; tidak ada data tur baru masuk `world_events`.
- Kait lama dipertahankan: `tour-player-root`, `tour-player-grid`, `tour-chapter-indicator`, `tour-spotlight-box`, `tour-narrative-box`, `tour-world-clock`, `tour-fingerprint`, `tour-chapter-drawer`, `drawer-bab-N`, `drawer-summary-btn`, `tour-takeover-btn`, `tour-takeover-banner`, `tour-resume-btn`, `tour-blackout-overlay`, `tour-stage-iframe`, `tour-constellation-lit-count`, `tour-summary-panel`, `summary-*`, `presenter-*`.
- Tur hanya aktif di Mode Simulasi dan tidak memanggil sumber Live (I-7).
- Titik gesekan yang sudah diketahui untuk `N19-2`: E2E lama membuka `/tur/N` dan langsung mengharapkan `tour-chapter-indicator`. Poster baru mengubah itu menjadi tombol "Putar bab N". Rencana: E2E lama diberi satu klik/parameter `?play=1` (dicatat di `docs/DEVIATIONS.md`), asersinya tidak diubah.

## 6. Hasil akhir Track A (`N19-6`, dikonfirmasi pada `N24-3`)

- Tur 20 Bab otomatis: 20/20 bab, `fallbacks = 0`, 0 galat konsol/halaman, sidik jejak sama antarputaran dan sama dengan baseline `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920`.
- Durasi 1x nyata 437,9 dtk (7 mnt 18 dtk), dalam rentang 7-10 mnt; laju cepat uji: 74,4 dtk desktop, 80,4 dtk ponsel. INP lab 32-120 ms (anggaran 200 ms).
- Luring penuh: dua putaran dengan semua permintaan non-lokal diputus, 0 percobaan internet, 0 panggilan Live.
- Aksesibilitas (axe WCAG A/AA): pembuka, Bab 12, dan Ringkasan (desktop + ponsel) 0 serius/kritis (`N19-6`); diperluas pada `N24-2` ke 28 rute desktop dan 10 rute ponsel termasuk Navbar yang kini membungkus baris pada <= 430 px.
- Beranda tidak tumbuh melampaui anggaran (33 kB / 591 kB First Load); lihat `docs/PERF-MASTER.md`.
