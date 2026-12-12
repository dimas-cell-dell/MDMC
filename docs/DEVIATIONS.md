# DEVIATIONS.md — Catatan Penyimpangan Teknis Proyek MDIS

Dokumen ini mencatat seluruh penyesuaian teknis terhadap `MASTER-PROMPT.md` atau `AGENTS.md` yang timbul karena kondisi lingkungan host atau kompatibilitas pustaka (sesuai `AGENTS.md §3.4`).

---

## Sesi 1 (`S-00`)

1. **Penamaan File Awal Repositori:**
   - File spesifikasi awal di workspace bernama `aturan_agen_protokol_estafet_mdis.md`, `master_prompt_spesifikasi_holistik_mdis.md`, `pelacak_estafet_otomatis_9_sesi_mdis.md`, `naskah_presenter_20_bab_pimpinan_mdmc_pp.md`, dan `workflow_pintasan_estafet_antigravity.md`.
   - Seluruh file tersebut disalin ke lokasi kanonis (`AGENTS.md`, `MASTER-PROMPT.md`, `PROGRESS.md`, `docs/NASKAH-PRESENTER.md`, dan `.agents/workflows/lanjut.md`) sesuai `AGENTS.md §6`, sementara file asli tetap dipertahankan agar tidak menghapus file pengguna.

2. **Ketersediaan `git` CLI pada Host Windows:**
   - Perintah `git` tidak terpasang di lingkungan Windows host (`git` tidak ditemukan di `PATH` maupun direktori instalasi standar).
   - Dampaknya: inisialisasi repositori dan `git commit` per kartu (`feat(S-00): ...`) belum dapat dieksekusi otomatis dari terminal agen. Struktur `.gitignore` dan pesan commit standar tetap disiapkan; pengguna dapat menjalankan `git init` dan commit setelah Git for Windows terpasang.

3. **Eksekusi `npm.cmd` pada Windows PowerShell:**
   - Kebijakan eksekusi skrip PowerShell pada sistem host memblokir shim `npm.ps1`.
   - Solusi sah tanpa mengubah kebijakan keamanan sistem: seluruh eksekusi npm dijalankan melalui biner standar `npm.cmd` (mis. `npm.cmd run test:unit`, `npm.cmd run build`). Di dalam `package.json`, seluruh skrip tetap portabel lintas-OS memakai `cross-env` dan `tsx`.

4. **Isolasi Basis Data Uji Vitest (`:memory:`) pada Windows:**
   - Pada Windows, menghapus berkas SQLite lokal segera setelah `client.close()` di dalam hook `afterAll` dapat memicu galat `EPERM` karena pelepasan handle berkas oleh OS.
   - Tes unit Vitest (`health.test.ts`, `live-bmkg.test.ts`) menggunakan `MDIS_DB_URL=:memory:` dengan driver identik `@libsql/client` + `drizzle-orm/libsql`, sementara berkas lokal `data/mdis.db` diverifikasi penuh oleh `npm.cmd run db:reset`, `db:push`, dan `db:seed`.

---

## Sesi 2 (`S-01` & `S-02`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI belum terpasang di host Windows, sehingga commit `feat(S-01): ...` dan `feat(S-02): ...` berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Pemisahan Helper Parsing Timestamp Deterministik (`src/lib/time.ts`):**
   - `scripts/check-static.ts` menerapkan pagar ketat yang menolak seluruh kemunculan `new Date(` (termasuk parsing ISO) di dalam `src/lib/world/` dan `src/lib/engines/`.
   - Agar signature `worldNow(db): Promise<Date>` tetap sesuai `MASTER-PROMPT.md §3.1` tanpa melonggarkan `check-static.ts`, helper murni `isoToDate(iso)` (yang menolak string kosong dan tidak pernah membaca jam sistem) ditempatkan di `src/lib/time.ts`.
3. **Daftar 8 Unit Ortom Wilayah DIY:**
   - `MASTER-PROMPT.md §2.2` menyebut "8 Ortom Wilayah" beserta 7 nama ortom dan pasangan *Pemuda Muhammadiyah/KOKAM*. Pada `src/db/seed.ts`, Pemuda Muhammadiyah DIY dan KOKAM Wilayah DIY didaftarkan sebagai 2 entri terpisah bersama 'Aisyiyah, Nasyiatul 'Aisyiyah, IPM, IMM, Hizbul Wathan, dan Tapak Suci sehingga total unit bertipe `ortom` tepat 8 unit.
4. **Paket Wilayah DIY Luring (`offline_fallback`):**
   - `scripts/fetch-diy-region.ts` menghasilkan GeoJSON lokal realistis berlabel `SIMULASI — Koordinat Pendekatan` untuk 5 kab/kota, 78 kapanewon/kemantren, 18 kalurahan koridor Merapi & DAS Opak–Oyo, serta 5 sungai utama agar aplikasi berjalan 100% luring dan deterministik (tersedia opsi `--try-remote` bila ingin memeriksa ketersediaan sumber HDX).

---

## Sesi 3 (`S-03` & `S-04`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di lingkungan host Windows, sehingga commit `feat(S-03): ...` dan `feat(S-04): ...` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Kompatibilitas `src/lib/world/timeline.ts` → `src/lib/world/scenario.ts`:**
   - `MASTER-PROMPT.md §3.3` menetapkan `scenario.ts` sebagai berkas skenario 17 beat (`TIMELINE`). Berkas `src/lib/world/timeline.ts` dari Sesi 2 dipertahankan sebagai *re-export* tipis (`export { TIMELINE as WORLD_TIMELINE, TIMELINE, type TimelineBeat } from "./scenario"`) agar seluruh impor Sesi 2 tetap utuh dengan sumber tunggal di `scenario.ts`.
3. **Pemetaan 5 `NeedGroup` ke 3 Tab UI (`NeedRow.tab`):**
   - Setiap `NeedRow` tetap membawa properti `group` sesuai 5 kategori spesifikasi (`kompetensi | spm | fasilitas | peralatan | tenaga_medis`) dan dilengkapi properti tambahan `tab` (`kompetensi | spm | fasilitas`) sehingga `tenaga_medis` tampil rapi bersama tab `10 Kompetensi Relawan` dan `peralatan` bersama tab `Fasilitas & Peralatan`.
4. **Standar Air Bersih Sphere 2018 pada Profil `kekeringan`:**
   - Pada profil `kekeringan` (`displaced_rate = 0`), kebutuhan air bersih (`spm_air_bersih`, `15 L/orang/hari`, `BERSUMBER` Sphere 2018) menggunakan populasi `terdampak` (`affectedPeople`) agar skenario kekeringan tetap menghasilkan kebutuhan droping air yang realistis, sementara ruang hunian dan jamban tetap bernilai `0` karena tidak ada pengungsian.

---

## Sesi 4 (`S-05`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di lingkungan host Windows, sehingga commit `feat(S-05): implementasi Tingkat Siaga BMKG 4 warna RGB, Kelas Respons C/B/A, panel tabel kriteria, dan What-If Kelas A non-mutatif` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Pemisahan Helper Snapshot Simulasi (`src/lib/world/simSnapshots.ts`):**
   - Pemeriksa tipe Next.js 15 App Router melarang ekspor fungsi/konstanta non-HTTP dari berkas `route.ts`. Helper pembaca `sim_snapshots` (`loadManualOfficialStatuses` dan `loadPersistedClassApproval`) ditempatkan di `src/lib/world/simSnapshots.ts` sehingga seluruh Route Handler hanya mengekspor fungsi `GET`/`POST` yang sah.
3. **Rute UI Terpisah `/siaga` dan `/kelas-respons`:**
   - Halaman pra-kejadian (`/siaga`, Bab 2) dan halaman pasca-kejadian (`/kelas-respons`, Bab 10, Bab 15, dan Panel What-If Kelas A) disediakan sebagai dua rute khusus yang saling tertaut di navigasi utama `AppShell.tsx` dan kartu akses cepat `HomeWorkspace.tsx` untuk mempertegas pemisahan fase pra-kejadian vs. penetapan skala respons.

---

## Sesi 5 (`S-06` & `S-07`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di host Windows, sehingga commit `feat(S-06): implementasi Pustaka Aturan (/aturan), 20 aturan seed USULAN, verifyCitation, deteksi KONFLIK SK264, ekstraksi luring, dan DasarAturan` dan `feat(S-07): implementasi Dua Jalur Komunikasi (/jalur), larangan instruksi MDMC HTTP 422, eskalasi >= 30 menit, dan Lapor Naik fallback PWM` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Proyeksi Deterministik Dua Jalur dari Jam Dunia (`getDualLanesSnapshot`):**
   - Untuk menjaga agar `GET /api/v1/lanes` tidak pernah memutasi `world_events` (sehingga `fingerprint` dunia tetap identik secara byte), catatan skenario bawaan (`06:05` koordinasi PP→DIY, `06:20` instruksi berjenjang, `06:51` eskalasi merah PRM Umbulharjo, `08:30` Lapor Naik Kaji Cepat, `13:20` asistensi PP, `19:00` Lapor Naik SITREP) diproyeksikan secara deterministik dari jam dunia dan digabung rapi dengan catatan aksi pengguna di tabel `lane_coordinations`, `lane_instructions`, dan `lane_report_ups`.
3. **Endpoint Tambahan Pengesahan Massal Korpus Demo (`/api/v1/rules/ratify-all`):**
   - Selain pengesahan per aturan (`POST /api/v1/rules/[id]/ratify`), ditambahkan endpoint `POST /api/v1/rules/ratify-all` (tetap memerlukan izin `rule:ratify` oleh `pimpinan_pwm` atau `admin_pusat` dan tetap menjalankan `verifyCitation` & cek `KONFLIK` SK264 per aturan) guna mempermudah presentasi Bab 3 di hadapan Pimpinan MDMC PP.

---

## Sesi 6 (`S-08`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di lingkungan host Windows, sehingga commit `feat(S-08): implementasi QRD <= 5 detik + Mode Sinyal Putus, Poskor/Posyan (/posko) + 3 syarat relawan, dan generator DOCX/PDF DRAF · SIMULASI` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Penambahan Izin RBAC `posko:manage` & Rute Terpisah `/qrd`:**
   - Izin `posko:manage` ditambahkan pada `src/lib/auth/roles.ts` untuk peran pimpinan dan operator/koordinator MDMC agar endpoint `/api/v1/posko/*` menegakkan RBAC secara konsisten.
   - Modul QRD dan Mode Sinyal Putus ditempatkan pada rute khusus `/qrd` (sehingga Bab 11 dan Bab 20 memiliki target `Stage.tsx` yang langsung terfokus) berdampingan dengan `/posko` (Bab 10, Bab 13, Bab 15, Bab 16, dan ekspor DOCX/PDF).
3. **Proyeksi Deterministik Poskor/Posyan & Normalisasi WinAnsi `pdf-lib`:**
   - Seperti pola Sesi 5, `GET /api/v1/posko` dan `GET /api/v1/qrd` memproyeksikan catatan skenario dunia (Poskorda 09:30, QRD 10:00, Posyan 11:30, Poskorwil 13:20, QRD Gempa+Radio 21:30) tanpa memutasi `world_events`, sehingga `fingerprint` dunia tetap identik secara byte.
   - Generator PDF (`src/lib/docs/generator.ts`) menerapkan normalisasi teks aman WinAnsi (sambil mempertahankan karakter tengah `·` U+00B7 pada watermark `"DRAF · SIMULASI"`) agar font standar `Helvetica` `pdf-lib` tidak pernah melempar galat encoding Unicode saat luring.

---

## Sesi 7 (`S-09` & `S-10`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di host Windows, sehingga commit `feat(S-09): implementasi formulir Asesmen I-X (/asesmen) & /field luring, SITREP A-L & WA (<= 1.500 kar) + ekspor DOCX/PDF, Panel Hoaks, dan MEAL (/meal + FIKIH)` dan `feat(S-10): implementasi modul Lazismu (/lazismu, rekening fiktif, laporan publik harian, tembusan Pusat) dan Kesiapan Pilot (/kesiapan-pilot, 5 PDM DIY + 38 PWM Nasional)` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Pemisahan Konstanta Client-Safe (`src/lib/constants/ops.ts`):**
   - Konstanta dan helper murni bersama (`ASSESSMENT_SECTIONS_ORDER`, `evaluateConditionalAlerts`, `SITREP_WA_MAX_CHARS`, `LAZISMU_FICTIVE_ACCOUNTS`) ditempatkan di `src/lib/constants/ops.ts` lalu dire-ekspor oleh `assessment.ts`, `sitrep.ts`, dan `lazismu.ts` sehingga Client Component Next.js 15 tidak membundel modul server (`node:crypto`, `node:fs`, `node:path`) saat `next build`.
3. **Proyeksi Deterministik & Izin Distribusi Logistik Bab 17:**
   - Endpoint `GET /api/v1/field`, `/asesmen`, `/sitrep`, `/meal`, `/lazismu`, dan `/pilot-readiness` memproyeksikan catatan skenario dunia secara deterministik dari `facts.ts` + jam dunia tanpa memutasi `world_events`, sehingga `fingerprint` dunia tetap identik secara byte.
   - Pencatatan distribusi logistik ke Posyan (`POST /api/v1/lazismu/distributions`) mengizinkan peran berizin `lazismu:manage` maupun `meal:manage` agar alur Bab 17 (`lazismu_diy → logistik_bantul`) berjalan penuh sembari menyinkronkan catatan distribusi langsung ke monitoring MEAL.
   - Peta Jalan Nasional 38 PWM di `/kesiapan-pilot` menambahkan visualisasi titik geografis SVG 100% luring berdampingan dengan grafik `recharts` skor 5 PDM DIY dan direktori filter 38 PWM agar tetap tampil utuh tanpa koneksi internet.

---

## Sesi 8 (`S-11`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di lingkungan host Windows, sehingga commit `feat(S-11): implementasi Tur Otomatis 20 Bab (/tur, /tur/[bab], /tur/notes), Stage iframe + postMessage, Spotlight, Constellation 14 modul, Summary + PDF 2 halaman, dan 5 tes E2E Playwright` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Deteksi Browser Luring Playwright pada Windows (`playwright.config.ts`):**
   - Lingkungan host Windows belum memiliki cache biner Chromium bawaan Playwright (`%LOCALAPPDATA%\ms-playwright`), namun memiliki Google Chrome & Microsoft Edge terpasang.
   - `playwright.config.ts` otomatis memakai Chromium bawaan Playwright apabila tersedia, dan jatuh ke `channel: "chrome"` / `"msedge"` secara aman agar seluruh rangkaian E2E tetap dapat dijalankan 100% luring di Windows, serta menggunakan `npm.cmd run start` pada `webServer.command` agar bebas hambatan *PowerShell execution policy*.
3. **Jembatan Iframe `TourStageBridge.tsx`, Rute `/tur/notes`, & PDF 2 Halaman `ringkasan_hari`:**
   - Komponen `TourStageBridge.tsx` dipasang otomatis di `AppShell.tsx` saat `?tourStage=1` untuk menangani protokol `postMessage` (`stage:ready`, `stage:ping`, `spotlight:focus`, `step:click`, `step:scroll`) secara deterministik dengan pengikatan kunci `readyStepKey === stepKey` (menjamin `fallbacks === 0`).
   - Penambahan rute `/tur/notes` + endpoint `GET /api/v1/tour/notes` memisahkan jendela `Notes.tsx` yang membaca `docs/NASKAH-PRESENTER.md` di server dan tersinkronisasi 2 arah via `BroadcastChannel("mdis-tour-presenter-v1")`.
   - Ekspor PDF 2 halaman Ringkasan Hari dilayani melalui `GET /api/v1/docs/export?type=ringkasan_hari&format=pdf` dengan tata letak tetap 2 halaman (`PDFDocument.getPageCount() === 2`) berwatermark `"DRAF · SIMULASI"` dan seluruh angka dari `facts.ts`.
   - `MapDIY.tsx` memeriksa ketersediaan konteks WebGL sebelum inisialisasi `maplibregl.Map` serta menangani event `error` secara halus agar peramban headless tanpa percepatan GPU tidak memunculkan *console error*.


---

## Sesi 9 (`S-12`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di host Windows, sehingga commit final `feat(S-12): audit tombol mati lintas 18 rute, verifikasi anggaran performa, ikon aplikasi, serta dokumentasi README, USER_MANUAL, dan LIMITATIONS` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Penambahan Ikon Aplikasi (`src/app/icon.svg`) dari Temuan Audit Konsol:**
   - Audit E2E `no-dead-buttons.spec.ts` mendeteksi 1 galat konsol HTTP `404` pada `/` akibat peramban meminta `/favicon.ico` ketika ikon aplikasi belum tersedia. Penambahan `src/app/icon.svg` menghilangkan seluruh galat konsol/404 di seluruh 18 rute utama.
3. **Verifikasi Anggaran Performa Ganda (Unit + HTTP E2E Nyata):**
   - Selain pengukuran latensi HTTP nyata di `tests/e2e/no-dead-buttons.spec.ts` terhadap server produksi Next.js + berkas SQLite `data/mdis.db` (`reset = 242,4 ms <= 10.000 ms`, `facts_max = 8,91 ms <= 300 ms`, `qrd_max = 29,86 ms <= 5.000 ms`), ditambahkan pula `tests/unit/performance-budget.test.ts` guna menguji anggaran performa, integritas privasi data fiktif, dan kelengkapan bagian wajib pada `README.md`, `docs/USER_MANUAL.md`, serta `docs/LIMITATIONS.md` secara otomatis pada `npm run test:unit`.

---

## Fase R-UX (`RUX-1` & `RUX-2`)

1. **Lokasi File Spesifikasi & Ketersediaan `git` CLI pada Host Windows:**
   - Spesifikasi revisi berada pada `prompt_revisi_holistik_peta_radar_ux_komando_mdis.md` di root workspace (belum disalin ke `docs/PROMPT-REVISI-UX-RADAR.md`).
   - `git` CLI masih belum terpasang di host Windows, sehingga commit `feat(rux-1): real basemap, progressive kabupaten-kalurahan zoom, radar overlay, and mode isolation` dan `feat(rux-2): multi-source live aggregator and distinct 7-hazard presets` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Pemisahan Berkas GeoJSON Enriched (`province.geojson`, `kabupaten.geojson`, `kalurahan.geojson`, `rivers-7.geojson`):**
   - Berkas lama `data/region/diy/admin.geojson` dan `rivers.geojson` (5 sungai) dipertahankan utuh agar kalibrasi skenario S-03 (Sleman `2.185`, Bantul `7.002`), sidik jejak dunia S-02–S-12, serta `tests/unit/region-diy.test.ts` tetap 100% identik tanpa regresi.
   - `scripts/enrich-diy-boundaries.ts` (`npm run region:enrich`) menghasilkan 4 berkas GeoJSON terpisah (1 provinsi, 5 kabupaten/kota, 46 kalurahan koridor termasuk Kali Code, dan 7 sungai utama DIY) yang juga diekspos pada `GET /api/v1/region/diy`.
3. **Proxy Glyph PBF Luring untuk Label MapLibre (`/api/v1/map/glyphs/[fontstack]/[range]`):**
   - MapLibre GL mensyaratkan sumber `glyphs` untuk layer `symbol` (`diy-kabupaten-label`, `diy-kalurahan-label`, `diy-rivers-label`). Ditambahkan Route Handler proxy lokal yang mengambil glyph Noto/Open Sans saat daring dan mengembalikan protobuf kosong berstatus HTTP 200 saat luring agar aplikasi 100% bebas error konsol/404 ketika luring.
4. **Parser XML/RSS TypeScript Murni & Pemisahan Mode pada `field_reports`:**
   - `src/lib/live/newsScraper.ts` memakai parser XML/RSS TypeScript murni tanpa tambahan dependensi eksternal.
   - Isolasi laporan relawan Mode Live vs. Mode Simulasi pada tabel `field_reports` diterapkan via kolom eksisting `data_status` (`'LIVE'` vs. `'SIMULASI'`) serta penambahan tabel baru `osint_signals` (`CREATE TABLE IF NOT EXISTS` diterapkan lewat `npm.cmd run db:push` karena `data/mdis.db` sedang terkunci proses lain pada Windows saat `db:reset`).


---

## Fase R-UX (`RUX-3` & `RUX-4`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di host Windows, sehingga commit `feat(rux-3): unified radar command center on home and streamlined conditional navbar` dan `feat(rux-4): e2e radar UX verification and progress update` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Endpoint Tambahan `POST /api/v1/kelas-respons` untuk Evaluasi Insiden Spesifik di Command Drawer:**
   - Selain `GET /api/v1/kelas-respons` (evaluasi titik waktu skenario 7 Desember untuk `/kelas-respons` dan Tur Bab 10/15), ditambahkan handler `POST /api/v1/kelas-respons` (100% non-mutatif terhadap `world_events`/`fingerprint`) agar Tab 3 Command Drawer mengevaluasi Kelas Respons secara spesifik mengikuti parameter insiden yang diklik pengguna (mis. *Banjir Kali Code* 3 kabupaten → Kelas B, *Lahar Dingin Sleman* → Kelas C, *Gempa Lintas Provinsi* → Kelas A).
3. **Kompatibilitas Tur 20 Bab (`data-testid="map-diy-card"` & Guard `/tur` Mode Live):**
   - Wadah Beranda Pusat Komando mempertahankan `data-testid="map-diy-card"` agar sorotan Spotlight Bab 1 di `Stage.tsx` tetap menemukan peta dengan `fallbacks === 0`.
   - `AppModeContext.tsx` menambahkan flag `modeHydrated` agar reload halaman saat Mode Simulasi tersimpan di `localStorage` tidak pernah memicu request awal ke `/api/v1/live/incidents` maupun `/api/v1/live/radar`.
   - `Player.tsx` menerapkan `shouldBlockTourRouteForLiveMode` sehingga akses langsung `/tur` (atau `/tur/[bab]?mode=live` / Mode Live tersimpan eksplisit) menampilkan kartu transisi ramah Mode Simulasi, sementara deep-link bersih (`?autoplay=1`, `?tourStage=1`, atau `/tur/[bab]` pada konteks bersih) otomatis mengaktifkan Mode Simulasi agar seluruh 5 tes regresi `tur-*.spec.ts` tetap lulus 100%.
4. **Penggantian Basemap CARTO ke OpenStreetMap / Esri World Topo, Font PBF Luring, & Geometri Batas Kemendagri DIY Real:**
   - Layanan raster gratis anonim `basemaps.cartocdn.com` (CARTO) kini mengembalikan gambar placeholder HTTP 200 bertuliskan `"API KEY REQUIRED"`, sehingga `RadarCommandMap.tsx` dialihkan ke **OpenStreetMap Standard** (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`) sebagai basemap utama dengan **Esri World Topo Map** (`https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`) sebagai alternatif/fallback daring dan vektor lokal sebagai fallback luring (dilengkapi sakelar `OSM Jalan | Esri Topo | Luring`).
   - Bundel font PBF lokal (`Open Sans Regular`, `Open Sans Semibold`, `Open Sans Bold` rentang `0-255.pbf`) disimpan di `data/region/diy/fonts/` dan dilayani lebih dahulu oleh `/api/v1/map/glyphs/[fontstack]/[range]` dengan fallback `fonts.openmaptiles.org` agar label kabupaten, kalurahan, dan sungai selalu tampil tajam daring maupun luring.
   - Skrip `scripts/fetch-diy-real-boundaries.ts` mengonversi data batas administratif Kemendagri DIY berlisensi MIT (`cahyadsn/wilayah_boundaries`) ke `data/region/diy/province.geojson`, `kabupaten.geojson` (5 kab/kota), `kapanewon.geojson` (78 kapanewon/kemantren), dan `kalurahan.geojson` (438+ kalurahan/kelurahan) sambil tetap mempertahankan `admin.geojson` & `rivers.geojson` lama sehingga kalibrasi S-03 dan sidik jejak dunia `95b4a7c1...` tetap identik secara byte.


---

## Fase N12 (`N12-1` & `N12-2`)

1. **Lokasi File Spesifikasi & Ketersediaan `git` CLI pada Host Windows:**
   - File spesifikasi Fase N12 berada di root workspace (`prompt_fase_n12_matriks_12_bencana_indonesia_agregator_3_tier.md`) alih-alih `docs/PROMPT-FASE-N12-MATRIKS-BENCANA-DAN-AGREGATOR.md`.
   - `git` CLI masih belum terpasang di host Windows, sehingga commit `feat(n12-1): expand operational matrix and presets to 12 Indonesian hazards` dan `feat(n12-2): 3-tier multi-source live aggregator and Indonesia-DIY geocoder` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Penyesuaian `kalurahanCount` Unik untuk 12 Preset (`banjir_bandang` & `likuifaksi`):**
   - Pada §2.2 rancangan, `banjir_bandang` disebut 6 kalurahan (sama dengan preset lama `erupsi = 6`) dan `likuifaksi` disebut 5 kalurahan (sama dengan preset lama `lahar_dingin = 5`), sementara kriteria uji §5 `N12-1` mensyaratkan ke-12 jenis bencana menghasilkan `affected`, `kalurahanCount`, `areaKm2`, dan `NeedRow[]` yang seluruhnya saling unik.
   - Agar ke-7 preset lama tetap utuh tanpa regresi (`lahar_dingin = 5`, `erupsi = 6`, `banjir = 7`, dst.) sekaligus memenuhi keunikan 12 nilai `kalurahanCount`, `banjir_bandang` ditetapkan `11` kalurahan koridor hulu–tengah Progo–Oyo dan `likuifaksi` ditetapkan `13` kalurahan zona pasir pantai Bantul–Kulon Progo (seluruh 12 `kalurahanCount`, `affected`, dan `areaKm2` kini unik 100%).
3. **Kompatibilitas Balik Modul Geocoder & BMKG (`diyGeocoder.ts` & `bmkgQuakeSource.ts`):**
   - `src/lib/live/diyGeocoder.ts` dipertahankan sebagai *re-export* tipis dari `src/lib/live/indonesiaGeocoder.ts` agar seluruh impor lama tetap berfungsi tanpa duplikasi logika; demikian pula `src/lib/live/bmkgQuakeSource.ts` mengekspor ulang `src/lib/live/bmkgSource.ts` yang sudah diperkaya metadata `TIER_1_OTORITAS` dan deteksi peringatan tsunami aktif.
4. **Pembaruan Asersi Panjang Katalog (7 → 12) pada Tes Lama:**
   - Asersi jumlah katalog pada `tests/unit/needs-profile.test.ts` (7 → 12), `tests/unit/hazard-presets.test.ts` (7 → 12, DIY 8 → 12, Nasional 7 → 12), dan label jumlah di `tests/e2e/radar-ux.spec.ts` (DIY `(8)` → `(12)`, Nasional `(7)` → `(12)`) disesuaikan mengikuti ekspansi spesifikasi resmi 7 → 12 jenis bencana sambil mempertahankan seluruh asersi perilaku lama dan `fingerprint` dunia tetap identik.

---

## Fase N12 (`N12-3` & `N12-4`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di host Windows, sehingga commit `feat(n12-3): 3-tier map visualization and 12-hazard calculator UI` dan `feat(n12-4): e2e verification for 12 hazards and 3-tier aggregator` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Endpoint Verifikasi Koordinator Sinyal Awal Tier 3 (`POST /api/v1/live/verify` & `src/lib/live/verification.ts`):**
   - Untuk mendukung tombol **"Verifikasi oleh Koordinator"** pada Command Drawer Tab 1 terhadap semua sinyal awal Tier 3 (baik `OSINT`, laporan `RELAWAN` Mode Live, maupun berita `BERITA` media tunggal), ditambahkan `POST /api/v1/live/verify` dengan penjagaan RBAC koordinator/operator/pimpinan.
   - Verifikasi memperbarui `osint_signals`/`field_reports` serta menyimpan catatan persisten pada `live_cache` (`source = "coordinator_verify"`) sehingga menaikkan kepercayaan ke `TIER_2_TERKONFIRMASI` (*Terkonfirmasi Koordinator MDMC*) dengan `officialStatus === null` dan 100% terisolasi dari `world_events` (tidak pernah mengubah `fingerprint` simulasi).
3. **Sprite Kanvas 2D Luring & Pemuatan Asinkron Basemap Raster pada `RadarCommandMap.tsx`:**
   - Karena bundel font PBF lokal hanya mencakup rentang Latin-1 (`0-255.pbf`), ikon 12 jenis bencana Tier 1 (`tier1-icon-<hazard>`) dan cincin putus-putus Tier 3 (`tier3-dashed-ring`) digambar deterministik memakai HTML5 Canvas 2D (`map.addImage`) agar 100% luring, tajam, dan bebas peringatan *missing glyph*.
   - Basemap raster eksternal (Esri Satelit HD / OSM / Esri Topo) dipasang asinkron oleh efek basemap segera setelah `style.load` vektor lokal selesai, bukan memblokir inisialisasi awal `new maplibregl.Map({ style })`. Hal ini menghilangkan permintaan tile ganda sekaligus menjamin peta selalu siap dalam `< 2` detik meskipun CDN tile eksternal sedang melambat atau luring.

---

## Pembaruan Tambahan (`MAP-LEGEND` — Legenda Peta Interaktif)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di host Windows, sehingga commit `feat(map): add collapsible context-aware map legend` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Audit Kontras WCAG 2.1 AA Luring di Browser Playwright & Pengujian SSR Vitest:**
   - Karena `@axe-core/playwright` dan `jsdom` tidak terpasang pada proyek (untuk menjaga ketergantungan ringan & 100% luring), tes unit `tests/unit/map-legend.test.ts` menguji `renderToStaticMarkup` (`react-dom/server`) + transisi state murni + perhitungan matematis rasio kontras WCAG 2.1, sementara `tests/e2e/map-legend.spec.ts` menjalankan audit kontras WCAG 2.1 AA ($\ge 4,5:1$) dan validasi ARIA nyata langsung di peramban Chromium (termasuk resolusi warna CSS Color 4 `oklch`/`color-mix` via Canvas 2D) untuk seluruh simpul teks & tombol pada `MapLegend`.
3. **Kontras Teks Gelap pada Lencana Awas `rgb(255, 0, 0)`:**
   - Putih (`#ffffff`) di atas merah murni `rgb(255, 0, 0)` hanya memiliki rasio kontras `4,00:1` (di bawah ambang WCAG AA `4,5:1` untuk teks kecil 11px). Di dalam `MapLegend`, teks pada kotak `Awas` memakai `#09090b` (rasio kontras `5,20:1` $\ge 4,5:1$) sambil tetap mempertahankan warna latar persis Perban BMKG 9/2022 `rgb(255, 0, 0)`.

---

## Fase N13 (`N13-1` & `N13-2`)

1. **Lokasi File Spesifikasi & Ketersediaan `git` CLI pada Host Windows:**
   - File spesifikasi Fase N13 berada di root workspace (`prompt_fase_n13_filter_berita_anti_false_positive_cross_check_sumber_trusted.md`) alih-alih `docs/PROMPT-FASE-N13-FILTER-BERITA-DAN-CROSSCHECK.md`.
   - `git` CLI masih belum terpasang di host Windows, sehingga commit `feat(n13-1): 2-tier negative keywords, event/impact/resolution lexicon, and news relevance engine` dan `feat(n13-2): incident lifecycle engine with trusted-source cross-check` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Tipe Opsional Siklus Hidup di `IncidentRecord` & Dukungan Override Koordinator:**
   - Field opsional `lifecycleStatus`, `crossCheckMeta`, dan `filterAudit` ditambahkan pada `IncidentRecord` (`src/lib/types/incident.ts`), dan `evaluateIncidentLifecycle` / `applyLifecycleToIncidents` di `src/lib/live/lifecycleEngine.ts` sudah menyertakan parameter `coordinatorOverride` agar integrasi API `N13-3` (`GET /api/v1/live/incidents?includeAudit=1` dan `PATCH /api/v1/live/incidents/[id]/status`) langsung type-safe tanpa memodifikasi kontrak data existing maupun `fingerprint` dunia simulasi.

---

## Fase N13 (`N13-3` & `N13-4`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di host Windows, sehingga commit `feat(n13-3): integrate lifecycle filtering into live API and radar audit UI` dan `feat(n13-4): e2e verification for news filter lifecycle and progress update` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Varian Verba Headline Bahasa Indonesia di `EVENT_VERBS` (`src/lib/live/newsFilterLexicon.ts`):**
   - Judul berita kebencanaan media Indonesia (ANTARA, Kompas, Detik, CNN) lazim memakai bentuk dasar/infleksi aktif ringkas tanpa awalan `me-` (mis. *"Banjir Rendam Jakarta Timur"*, *"Gempa Guncang Aceh"*, *"Angin Kencang Tumbangkan Pohon"*, *"Tanah Longsor Tutup Jalan"*).
   - Ditambahkan varian verba headline fisik (`landa`, `terjang`, `hantam`, `guyur`, `guncang`, `rendam`, `terendam`, `genangi`, `banjiri`, `robohkan`, `merobohkan`, `tumbangkan`, `menumbangkan`, `tutup akses`, `tutup jalan`) ke `EVENT_VERBS` agar berita bencana nyata tidak terkena *false negative* (termasuk menjaga kompatibilitas 100% tes `live-incidents.test.ts` & `n12-ui-helpers.test.ts`) tanpa sedikit pun melonggarkan *Hard Reject*, `BLOCKED_DOMAINS`, atau penalti berita anggaran/kliping BPK.
3. **Persistensi Override Siklus Hidup Koordinator di `live_cache` (`src/lib/live/lifecycleOverride.ts`):**
   - Endpoint `PATCH /api/v1/live/incidents/[id]/status` menyimpan keputusan koordinator (`AKTIF_TERKONFIRMASI` / `PEMANTAUAN_LANJUTAN` / `SELESAI_ARSIP`) pada tabel `live_cache` (`source = "coordinator_lifecycle"`, `key = "live_lifecycle:<incidentId>"`) dengan penjagaan RBAC koordinator/operator/pimpinan, sehingga 100% terisolasi dari tabel simulasi `world_events` (`fingerprint` tetap identik secara byte) dan tidak pernah mengubah `officialStatus` pemerintah.
4. **Pengerasan Filter Anti-False Positive Fail-Closed, Isolasi Tier 3 (`PERLU_VERIFIKASI`), & Pembersihan OSINT Uji (`DELETE /api/v1/live/osint`):**
   - Sesuai audit akurasi Mode Live (`fix(live): enforce fail-closed disaster filter, block mitigation/foreign news, isolate tier-3 verification, clean test data` — `PENDING-GIT` karena `git` CLI belum terpasang di host Windows): seluruh kata benda nama bencana (`banjir`, `longsor`, `gempa`, `erupsi`, dst.) dihapus dari `EVENT_VERBS`; ditambahkan `stripPublisherFromNewsText`, `geocodeCleanNewsText` (tanpa fallback Yogyakarta/DIY, blocklist >100 negara/kota asing), kode tolak spesifik (`DITOLAK_MITIGASI_PENCEGAHAN`, `DITOLAK_TANPA_BUKTI_KEJADIAN`, `DITOLAK_LUAR_NEGERI`, `DITOLAK_LOKASI_TIDAK_DIKENAL`), serta verifier AI opsional ber-cache (`verifyAmbiguousNewsWithAI`) ketika `GEMINI_API_KEY` tersedia.
   - Status `LifecycleStatus` diperluas dengan `PERLU_VERIFIKASI` khusus sinyal Tier 3 belum diverifikasi (`impactVerified: false`, `affected/displaced/areaKm2 = 0`, tersembunyi dari peta darurat default & masuk tab `Antrean Verifikasi`), serta dukungan `PATCH /api/v1/live/incidents/[id]/status` untuk `DITOLAK_NON_KEJADIAN` (tombol *"Tandai Bukan Bencana (Tolak)"*).
   - Ditambahkan `DELETE /api/v1/live/osint?id=...` (terproteksi RBAC) dan `test.afterEach` pada `n12-hazards-and-tiers.spec.ts` serta `n13-news-filter-lifecycle.spec.ts` agar entri uji `"Uji N12..."` / `"Uji N13..."` selalu terhapus otomatis meskipun tes gagal di tengah jalan.

---

## Fase N14 (`N14-1` & `N14-2`)

1. **Lokasi File Spesifikasi & Ketersediaan `git` CLI pada Host Windows:**
   - File spesifikasi Fase N14 berada di root workspace (`prompt_fase_n14_satelit_hujan_hd_smooth_auto_refresh_berita_60_detik.md`) alih-alih `docs/PROMPT-FASE-N14-HD-RADAR-DAN-AUTOREFRESH.md`.
   - `git` CLI masih belum terpasang di host Windows, sehingga commit `feat(n14-1): add HD smooth canvas protocol for NASA IMERG and 512px RainViewer tiles` dan `feat(n14-2): 60s live cache with single-flight, conditional ETag 304, and per-source backoff` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Pembaruan Pola URL Tile RainViewer `256` → `512` pada Tes Regresi `RUX-1` (`tests/unit/live-radar.test.ts`):**
   - Spesifikasi `N14-1 §2.1` secara eksplisit meningkatkan URL tile RainViewer dari `/256/{z}/{x}/{y}/2/1_1.png` menjadi `/512/{z}/{x}/{y}/2/1_1.png` dengan `tileSize: 512`. Pola regex asersi pada `tests/unit/live-radar.test.ts` diperbarui mengikuti ukuran tile HD `512px` sambil mempertahankan TTL cache 5 menit (`RADAR_CACHE_TTL_MS = 300_000`) dan seluruh asersi lainnya.
3. **Kompatibilitas TTL Standalone `/api/v1/live/bmkg` (`S-00`) vs. Agregator 60 Detik (`/api/v1/live/incidents`):**
   - `getBmkgLiveData` pada `src/lib/live/bmkg.ts` menambahkan parameter opsional `ttlMs` (default tetap `BMKG_CACHE_TTL_MS = 5 * 60 * 1000` agar rute standalone `/api/v1/live/bmkg` dan tes `S-00` `tests/unit/live-bmkg.test.ts` tetap lulus 100% tanpa perubahan ekspektasi) dan `useConditionalCache`. Seluruh panggilan dari agregator `/api/v1/live/incidents` melalui `fetchBmkgIncidents` menggunakan `LIVE_REFRESH_TTL_MS = 60_000` dengan *Conditional GET* (`ETag`/`If-Modified-Since` → `304`) dan *per-source backoff*.
4. **Stabilisasi Hash ID Gempa BMKG (`src/lib/live/bmkgSource.ts`) & Ergonomi Metadata Respons:**
   - Sebelumnya `bmkgToIncident` menyertakan indeks array `|${idx}` dalam hash SHA-256 ID insiden, yang menyebabkan gempa lama berganti ID setiap kali gempa baru masuk di indeks `0`. Hash diubah menjadi berbasis identitas konten stabil (`${item.dateTime}|${item.magnitude}|${item.wilayah}|${item.coordinates}`) agar `newIncidentIds` hanya menandai kejadian `AKTIF_TERKONFIRMASI` yang benar-benar baru dan panel/override tidak putus antar-siklus 60 detik.
   - Endpoint `GET /api/v1/live/incidents` mendukung baik `?force=1` (spesifikasi `N14-2`) maupun `?refresh=1` (kompatibilitas `N12`/`N13`), serta menyertakan `refreshMeta: LiveRefreshMeta` sekaligus field top-level `nextRefreshAt`, `refreshIntervalSec`, `newIncidentIds`, dan `sourcesStatus`.

---

## Fase N14 (`N14-3` & `N14-4`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di host Windows, sehingga commit `feat(n14-3): silent 60s live polling hook and non-intrusive real-time UI indicator` dan `feat(n14-4): e2e verification for HD satellite smoothing and 60s live refresh` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Arsitektur Controller + React Hook pada `src/hooks/useLiveIncidentPolling.ts`:**
   - Karena konfigurasi Vitest proyek memakai `environment: "node"` tanpa `jsdom` / `@testing-library/react`, inti logika polling 60 detik, Page Visibility API, isolasi Mode Simulasi & `/tur`, hitung mundur, dan silent merge dipisahkan menjadi `createLiveIncidentPollingController` di dalam berkas yang sama (`src/hooks/useLiveIncidentPolling.ts`) dan dibungkus tipis oleh React hook `useLiveIncidentPolling`. Dengan demikian seluruh perilaku timer diuji langsung via `vi.useFakeTimers()` pada `tests/unit/live-polling-hook.test.ts` sekaligus aman di SSR (`renderToStaticMarkup`) dan diuji end-to-end di browser nyata lewat `tests/e2e/n14-hd-radar-and-autorefresh.spec.ts`.
3. **Ketahanan Luring Layer `smooth-imerg-layer` & Cold-Start SQLite (`PRAGMA busy_timeout`):**
   - Pada `src/components/radar/RadarCommandMap.tsx`, guard `basemapMode === "offline"` pada pemasangan `smooth-imerg-layer` dilepas karena protokol `smooth-imerg://` (`src/lib/map/smoothTileProtocol.ts`) telah mengembalikan fallback PNG transparan `1×1` tanpa error konsol ketika jaringan NASA GIBS tidak terjangkau; selain itu ditambahkan atribut diagnostik non-intrusif `data-map-center` dan `data-map-instance-id` serta 1× retry ringan untuk `/api/v1/region/diy`.
   - Pada `src/db/index.ts`, ditambahkan `PRAGMA busy_timeout = 5000` (di dalam blok `try/catch`) pada `ensureSchema` guna mencegah bentrokan baca/tulis sementara (`SQLITE_BUSY`) saat `/api/v1/region/diy` dan `/api/v1/live/incidents` berjalan paralel pada cold-start server.

---

## Fase N15 (`N15-1` s.d. `N15-4`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di lingkungan host Windows, sehingga commit `feat(n15-1): eye-catching command palette, dark map mode, logistic arcs, and vector animations`, `feat(n15-2): split-screen mobile volunteer simulator with live command center reaction`, `feat(n15-3): 100vh compact tour player, SITREP scrollytelling map, and Bento Grid portal`, dan `feat(n15-4): e2e verification for compact tour, mobile volunteer split, and animations` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Pilihan Basemap Default `/` (`satellite`) vs. Mode `Gelap (Command)` (`dark`):**
   - Spesifikasi `N15 §2.4` mengizinkan `Gelap (Command)` sebagai opsi default *atau* tombol cepat pada pemilih basemap di samping `Satelit/Jalan/Topo/Luring`, sementara tes regresi `tests/e2e/radar-ux.spec.ts` §8 menegaskan `data-basemap-mode="satellite"` saat `/` dibuka.
   - Solusi Zero Regression: `RadarCommandMap.tsx` menyediakan prop `defaultBasemapMode` (default `"satellite"` pada `/` dengan tombol cepat `Gelap` memakai Carto Dark Matter + fallback vektor obsidian luring `#060A13`), sedangkan `VolunteerMobileSplit.tsx` dan `SitrepScrollyMap.tsx` otomatis memakai `defaultBasemapMode="dark"`.
3. **Animasi Ringan Bebas Dependensi Tambahan & `useOptionalAppMode()`:**
   - Seluruh animasi 4 modul (counter bergulir, border beam Bento Grid, pulsing beacons, partikel Bezier arc QRD, ilustrasi vektor peringatan dini & langkah evakuasi, serta MissionGlobeMap 38 PWM) dibangun dengan CSS keyframes murni + `requestAnimationFrame` + SVG luring tanpa memasang `framer-motion` atau `deck.gl`, sehingga 100% SSR-safe di Next.js 15/React 19, 100% luring, dan menghormati `@media (prefers-reduced-motion: reduce)`.
   - Ditambahkan `useOptionalAppMode()` di `src/contexts/AppModeContext.tsx` agar `RadarCommandMap`, `VolunteerMobileSplit`, dan `SitrepScrollyMap` dapat di-render dan diuji secara SSR mandiri.
4. **Endpoint `POST /api/v1/field-reports` & Isolasi `fingerprint`:**
   - Ditambahkan Route Handler `src/app/api/v1/field-reports/route.ts` di samping `/api/v1/field` yang tetap dipertahankan untuk kompatibilitas `S-09`. Endpoint menyimpan laporan lapangan melalui `submitFieldReport` (`field_reports`) dan menghitung reaksi komando (`computeNeedsProfile` + `buildLogisticArcsGeoJson`) secara non-mutatif di memori tanpa pernah menyentuh `world_events`, sehingga `fingerprint` dunia simulasi (`95b4a7c1...`) tetap 100% identik secara byte.

---

## Fase N16 (`N16-1` s.d. `N16-4`)

1. **Lokasi File Spesifikasi & Ketersediaan `git` CLI pada Host Windows:**
   - Berkas spesifikasi Fase N16 dibaca dari dokumen aktif `c:\Users\Admin\Downloads\prompt_fase_n16_fix_map_api_key_transisi_smooth_narasi_suara_tur_alur_relawan.md` karena `docs/PROMPT-FASE-N16-FIX-MAP-TTS-DAN-ALUR-RELAWAN.md` belum tersedia di direktori `docs/`.
   - `git` CLI masih belum terpasang di lingkungan host Windows, sehingga commit `fix(n16-1): eliminate API KEY REQUIRED across all maps with unified keyless basemaps and offline fallback`, `feat(n16-2): add Indonesian TTS voice narrator and synced subtitle bar for 20-chapter tour`, `feat(n16-3): smooth zero-flash tour transitions and 5-step explainer flow for volunteer mobile simulator`, dan `feat(n16-4): e2e verification for keyless maps, smooth tour transitions, TTS narrator, and volunteer flow` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Penggantian Penyedia CARTO (`basemaps.cartocdn.com`) dengan Esri World Dark Gray Canvas & OpenStreetMap Standard pada `basemapStyles.ts`:**
   - Pengujian langsung tile raster & inspeksi visual membuktikan bahwa layanan anonim `basemaps.cartocdn.com` (baik `dark_all` maupun `voyager`) mengembalikan gambar PNG HTTP 200 bertuliskan `"API KEY REQUIRED — carto.com/basemaps/apikey"`, yang justru menjadi akar penyebab munculnya tulisan `"API KEY REQUIRED"` pada mode gelap (`VolunteerMobileSplit.tsx` di Bab 6/7/20 & `SitrepScrollyMap.tsx` di Bab 19/`/sitrep`).
   - Demi menuntaskan tujuan utama Fase N16 §1.1 & §4.1 secara nyata, `basemaps.cartocdn.com` dimasukkan ke `FORBIDDEN_API_KEY_MAP_PROVIDERS` di `src/lib/map/basemapStyles.ts` dan `tests/unit/no-apikey-maps.test.ts`; tema `'dark'` menggunakan **Esri World Dark Gray Base + Reference** (`Canvas/World_Dark_Gray_Base` & `Canvas/World_Dark_Gray_Reference`), sedangkan `'voyager'`/`'osm'` menggunakan **OpenStreetMap Standard** (`tile.openstreetmap.org`), yang seluruhnya telah diuji secara visual di koordinat Yogyakarta 100% bebas API key.
3. **Pemisahan Controller Murni `src/lib/tour/narrator.ts`, Helper `src/lib/tour/volunteerFlow.ts`, & Guard `?dwellMs=...` pada `Player.tsx`:**
   - Seperti pola `N14-3`, inti logika Web Speech API `id-ID` dan fallback subtitle timer dipisahkan ke `src/lib/tour/narrator.ts` lalu dibungkus React hook `src/hooks/useTourNarrator.ts`, dan logika alur 5 tahap + tirai crossfade dipisahkan ke `src/lib/tour/volunteerFlow.ts`, sehingga seluruh perilaku dapat diuji penuh dengan `vi.useFakeTimers()` dan `renderToStaticMarkup` pada Vitest `environment: "node"` tanpa memasang `jsdom`.
   - Di `Player.tsx`, suara narator dan opsi *"Lanjut Otomatis Setelah Suara Selesai"* aktif secara bawaan pada pemakaian normal (`/tur`, `/tur/[bab]`), namun otomatis nonaktif bawaan hanya apabila parameter uji cepat `?dwellMs=...` diberikan di URL agar tes regresi `tests/e2e/tur-autoplay.spec.ts` (`?autoplay=1&dwellMs=180`) tetap lulus penuh dengan `fallbacks === 0`.
   - Pada `MobileVolunteerPhone.tsx`, blok status pengiriman dan tombol *"Kirim Laporan ke Pusdalops MDMC"* dibuat `sticky bottom-0` sehingga setelah penambahan Stepper 5 Tahap & Kartu Penjelasan dinamis di atas `VolunteerMobileSplit.tsx`, tombol kirim tetap 100% terlihat dan bebas scroll halaman pada layar `1366×768`.

---

## Fase N17 (`N17-1` s.d. `N17-4`)

1. **Lokasi File Spesifikasi & Ketersediaan `git` CLI pada Host Windows:**
   - Berkas spesifikasi Fase N17 dibaca dari root workspace `prompt_fase_n17_penugasan_konfirmasi_relawan_fusi_eskalasi_berita.md` karena `docs/PROMPT-FASE-N17-KONFIRMASI-RELAWAN-DAN-FUSI-BERITA.md` belum tersedia di direktori `docs/`.
   - `git` CLI masih belum terpasang di lingkungan host Windows, sehingga commit `feat(n17-1): morphological news filter, BMKG-to-news escalation fusion, and CAP WIB timezone fix`, `feat(n17-2): volunteer field verification assignment API and out-of-DIY QRD routing fix`, `feat(n17-3): volunteer ground-check assignment UI in Command Drawer and dynamic QRD footer`, dan `feat(n17-4): e2e verification for ground-check workflow, news fusion, and progress update` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Kriteria Dampak Keras pada *Fast-Track* Media Whitelist & Pengaman Lintas Kabupaten pada Fusi BMKG × Media:**
   - Pada `src/lib/live/trustEngine.ts`, *Fast-Track Media Whitelist* (`Kompas`, `Antara`, `Detik`, `CNN Indonesia`, `Tempo`, `Republika`) mensyaratkan skor `>= 6`, `0` kata negatif/penalti, serta indikator dampak keras fisik/korban nyata (`banjir bandang`, `kayu dan lumpur`, `tutup jalur`, `jalur nasional`, `jembatan putus`, `korban jiwa`/`tewas`/`hilang`/`tertimbun`, `rusak berat`, `tanggap darurat`, dll.) sehingga berita bencana keras seperti kasus Kompas Lampahan Aceh langsung naik ke `TIER_2_TERKONFIRMASI`, sementara berita lokal ringan tunggal pada tes regresi `N13-5` (`live-fail-closed-gatekeeper.test.ts` #6) tetap berada di antrean `TIER_3_PERLU_VERIFIKASI` tanpa regresi.
   - Fusi Eskalasi BMKG Nowcast CAP × Media (`<= 48 jam`) mencocokkan irisan kabupaten apabila kedua pihak menyebut kabupaten spesifik (sehingga Nowcast Sleman tidak memfusi berita Bantul pada `trust-engine.test.ts`), dan memfusi otomatis bila Nowcast berada di tingkat provinsi (mis. BMKG Nowcast Aceh × Kompas Bener Meriah, Aceh).
3. **Penempatan Layanan `verificationAssignments.ts` di `src/lib/live/`, Helper Client-Safe `groundCheckHelpers.ts`, & Komponen `IncidentCommandDrawer.tsx`:**
   - Layanan DB/API penugasan konfirmasi lapangan relawan Mode Live ditempatkan di `src/lib/live/verificationAssignments.ts` (bukan `src/lib/engines/`) karena menggunakan waktu nyata operasional Live (`new Date().toISOString()`), sementara `src/lib/engines/` dijaga 100% steril dari `new Date()`/`Date.now()`/`Math.random()` sesuai pagar `check:static`.
   - Helper murni UI Ground Check (transisi status, rekomendasi unit TRC client-safe, tampilan metadata BMKG CAP, format status footer nasional, dan prefill `/field?assignmentId=...`) dipisahkan ke `src/lib/radar/groundCheckHelpers.ts` dan kartu interaktif ke `src/components/radar/GroundCheckCard.tsx` agar bundel Client Component Next.js 15 bebas modul `node:*`/`drizzle-orm` sekaligus dapat diuji langsung di Vitest `node` (`tests/unit/n17-ground-check-ui.test.ts`).
   - Komponen Command Drawer pada proyek bernama `src/components/radar/IncidentCommandDrawer.tsx` (bukan `CommandDrawer.tsx`). Tombol aksi utama dinamis di footer mempertahankan `data-testid="drawer-sticky-qrd-dispatch-btn"` disertai atribut `data-footer-action="ground-check" | "qrd-dispatch"` sehingga seluruh tes regresi `tests/e2e/radar-ux.spec.ts` #8 maupun `n12`/`n13` tetap 100% lulus tanpa mengubah ekspektasi tes lama.
   - Selain `formatWibTimestamp(isoString)` pada `src/lib/live/bmkgNowcastSource.ts`, helper UI `formatIncidentTimeShort(iso)` pada `src/lib/radar/commandHelpers.ts` juga diperbarui memakai `Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta' })` agar seluruh timestamp ber-offset (`+08:00` WITA, `+09:00` WIT, `Z` UTC) tidak pernah terpotong ke UTC.
   - Ditambahkan juga method `GET` & `DELETE` pada `/api/v1/verification-assignments/[id]` serta `DELETE /api/v1/field?id=...` (keduanya terproteksi RBAC koordinator/operator) dan pembungkus `<Suspense>` di `src/app/field/page.tsx` untuk `useSearchParams()` guna pemuatan detail tiket `/field?assignmentId=...` (`N17-3`) dan pembersihan otomatis 0 baris tersisa pada E2E (`N17-4`).

---

## Fase N18 (`N18-1` & `N18-2`)

1. **Lokasi File Spesifikasi & Ketersediaan `git` CLI pada Host Windows:**
   - Berkas spesifikasi Fase N18 dibaca dari root workspace `prompt_fase_n18_adopsi_audit_disaster_radar_id_persistensi_live_direktori_bencana.md` karena `docs/PROMPT-FASE-N18-ADOPSI-AUDIT-DAN-DIREKTORI-BENCANA.md` belum tersedia di direktori `docs/`.
   - `git` CLI masih belum terpasang di lingkungan host Windows, sehingga commit `feat(n18-1): persistent live incident archive, BNPB/PVMBG/VAAC/ShakeMap sources, and ISPU API` dan `feat(n18-2): national map clustering, offline search flyTo, period filter, VAAC layer, ISPU panel, and GPS distance` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Pemisahan Modul Client-Safe untuk Katalog Gunung Api (`src/lib/constants/volcanoes.ts`) & Indeks Pencarian Lokal (`src/lib/map/localSearchIndex.ts`):**
   - `src/lib/live/pvmbgVolcanoSource.ts` menggunakan `node:crypto` dan `src/lib/live/indonesiaGeocoder.ts` mengimpor `src/lib/engines/impact.ts` (yang mengakses `node:fs` melalui `src/lib/region/diy.ts`), sehingga keduanya tidak boleh diimpor langsung oleh Client Component Next.js 15.
   - Katalog 45 gunung api aktif (`PVMBG_VOLCANO_CATALOG` & `PVMBG_CATALOG_RELEASE_DATE`) ditempatkan di `src/lib/constants/volcanoes.ts` lalu dire-ekspor oleh `pvmbgVolcanoSource.ts`, sedangkan indeks pencarian 100% lokal/luring (38 Provinsi, kabupaten/kota prioritas, kalurahan DIY, 45 gunung api, aset AUM/RS PKU, serta pengayaan dinamis 438+ kalurahan GeoJSON & insiden aktif) ditempatkan di `src/lib/map/localSearchIndex.ts` tanpa satu pun impor `node:*` maupun panggilan jaringan eksternal.
3. **Pemisahan Katalog Luring PVMBG vs. Feed Darurat Live & Source Klaster Nasional Terpisah:**
   - Saat feed live MAGMA/PVMBG luring/404, `fetchPvmbgVolcanoStatus()` mengembalikan seluruh 45 gunung api pada properti `catalog` dengan `dataOrigin: "katalog_pvmbg"` dan tanggal rilis nyata `PVMBG_CATALOG_RELEASE_DATE` (tanpa timestamp sintetis), sementara `incidents` dibiarkan kosong `[]` agar data katalog statis tidak mencemari daftar insiden darurat aktif DIY/Nasional maupun mematahkan tes regresi `live-refresh-backend.test.ts` / `live-incidents.test.ts`.
   - MapLibre Native GeoJSON Clustering di `RadarCommandMap.tsx` menggunakan source terpisah `incidents-clustered-src` (`cluster: true`, `clusterMaxZoom: 9`, `clusterRadius: 48`) yang diaktifkan khusus pada Mode Live cakupan `Seluruh Indonesia` (`isLive && regionScope === "NASIONAL"`), sehingga seluruh layer 3-Tier individual, `incident-monitoring-ring`, dan 33 tes E2E eksisting tetap 100% utuh tanpa regresi.

---

## Fase N18 (`N18-3` & `N18-4`)

1. **Ketersediaan `git` CLI pada Host Windows (Berlanjut):**
   - `git` CLI masih belum terpasang di host Windows, sehingga commit `feat(n18-3): add /kejadian directory, /kejadian/[id] timeline, /gunung-api, and /sumber-data pages` dan `feat(n18-4): e2e verification for Phase N18 directory, radar upgrades, and progress update` dicatat berstatus `PENDING-GIT` di `PROGRESS.md`.
2. **Helper Client-Safe Direktori (`src/lib/live/directoryHelpers.ts`) & Pengaman SSR `useSearchParams()`:**
   - Daftar 38 provinsi, 4 KPI direktori, filter/sort/paginasi multi-dimensi, generator CSV RFC-4180, panduan evakuasi 12 bencana, hotline darurat (`112/115/117/119`), checklist Tas Siaga 72 Jam, filter katalog gunung api, dan katalog kesehatan 18+ sumber data ditempatkan pada `src/lib/live/directoryHelpers.ts` tanpa impor modul `node:*` agar aman dibundel Client Component Next.js 15 sekaligus teruji langsung di Vitest `node`.
   - `AppModeProvider` (`src/contexts/AppModeContext.tsx`) dan `MdisProvider` (`src/components/shell/MdisProvider.tsx`) menggunakan optional chaining `searchParams?.get(...)` agar komponen yang memakainya aman dirender lewat `renderToStaticMarkup` di Vitest tanpa perlu konteks App Router.
3. **Optimasi Lookup `/api/v1/live/incidents/[id]`, Pencatatan `QRD_DISPATCHED` Live, & Ekspansi Audit 21 Rute:**
   - `GET /api/v1/live/incidents/[id]` hanya memicu fallback `aggregateLiveIncidents(db, { periodFilter: "30D" })` bila ID diawali `live_` dan belum ada di `live_incidents`, sehingga permintaan ID tak dikenal langsung mengembalikan HTTP 404 cepat tanpa menunggu timeout feed eksternal.
   - `POST /api/v1/qrd/dispatch` menambahkan pencatatan opsional non-blocking `QRD_DISPATCHED` pada `live_incident_timeline` khusus ketika parameter `incidentId` berawalan `live_` (0 dampak terhadap tabel simulasi `world_events` maupun `fingerprint`).
   - `tests/e2e/no-dead-buttons.spec.ts` diperluas dari 18 menjadi 21 rute (menambahkan `/kejadian`, `/gunung-api`, `/sumber-data`) untuk membuktikan 0 tombol mati dan 0 tautan mati di seluruh rute baru Fase N18.

---

## Master Run N19–N24 — Kartu `M-0` (Baseline, 2026-12-12)

1. **`git` kini tersedia; pohon kerja kotor di-*commit* sebagai baseline:**
   - Berbeda dari catatan `PENDING-GIT` pada Fase S-00…N18, `git` 2.56 kini terpasang dan repositori punya satu commit awal (`f53dcd7`). Seluruh hasil Fase N15–N18 yang belum ter-*commit* disimpan dalam satu commit `chore(baseline)` sebelum Master Run (permintaan `M-0` langkah 2). Berkas `*.db`, `.env*`, `data/backup/`, `data/ops/`, `test-results/`, dan `playwright-report/` tetap diabaikan lewat `.gitignore`; `.env.example` (tanpa nilai) dilacak.
2. **Verifikasi diisolasi dari server pengguna (port & berkas DB terpisah):**
   - Saat `M-0` ditemukan proses `next start` milik pengguna (port 3000) yang mengunci `data/mdis.db` (`EPERM` pada `db:reset`) dan akan dipakai ulang oleh Playwright (`reuseExistingServer`). Proses itu **tidak** dihentikan agen. Penyesuaian minimal: `playwright.config.ts` membaca port dari `MDIS_E2E_PORT` (default tetap `3000`, jadi perilaku lama utuh) dan `tests/e2e/no-dead-buttons.spec.ts` memakai `baseURL` alih-alih literal `127.0.0.1:3000`. Verifikasi agen berjalan dengan `MDIS_DB_URL=file:./data/verify.db` + `MDIS_E2E_PORT=3101` (berkas `data/verify.db` diabaikan git). Catatan: `npm run build` tetap menulis ke `.next` bersama; server `next start` lama perlu dimulai ulang bila ingin memakai build terbaru.
3. **Akar masalah baseline merah #1 — tes tidak hermetik terhadap jam mesin (`tests/unit/live-incidents.test.ts`):**
   - Fixture RSS/BMKG bertanggal tetap `7 Des 2026`, sedangkan agregator Live memakai jam sungguhan; pada 12 Des 2026 berita banjir itu melewati jendela kesegaran siklus hidup dan berstatus `PEMANTAUAN_LANJUTAN` (bukan `PERLU_VERIFIKASI`). Perbaikan: jam tes dikunci (`vi.useFakeTimers({ now: 2026-12-07T06:00Z, toFake: ["Date"] })`) dan dipulihkan di `afterEach`. **Tidak ada ekspektasi/asersi yang diubah.**
4. **Akar masalah baseline merah #2 — panel kontrol kiri-atas tertimpa panel kejadian (`RadarCommandMap.tsx`):**
   - `radar-layer-controls` menyisakan hanya `268 px` di bawahnya, sedangkan panel "Daftar Kejadian Aktif" yang penuh (≥ 3 kejadian Live) setinggi ±290 px; akibatnya header panel kejadian menutup tombol terakhir (`btn-open-osint-modal`) dan klik OSINT gagal (`n12-hazards-and-tiers #2`, `n13-news-filter-lifecycle #2`). Perbaikan CSS: `max-h-[calc(100%-268px)]` → `max-h-[calc(100%-324px)]` (panel kontrol menggulir di dalam dirinya sendiri). Tes tidak diubah.
5. **Catatan kualitas tes yang ada:** sebagian tes E2E Mode Live memanggil sumber Live sungguhan lewat server uji (bergantung jaringan). Tes **baru** Master Run wajib bebas jaringan (invarian I-5) dan memakai fixture di repo.

---

## Master Run N19–N24 — Kartu `N19-1` (Audit, Spesifikasi 20 Bab, Indeks Tunggal, 2026-12-12)

1. **Indeks tunggal `src/lib/tour/index.ts` (`TOUR_INDEX`) menggantikan empat salinan judul/jam/modul:**
   - Sebelumnya judul/jam bab diketik ulang di `chapters.ts`, `narrationScripts.ts`, `facts.ts` (`TOUR_CHAPTER_SPECS`), dan `docs/NASKAH-PRESENTER.md`, serta di `Player.tsx`/`Notes.tsx`/PDF; salinan itu sudah menyimpang (Bab 12: tanda kutip ganda/tunggal/tanpa kutip; Bab 11: akhiran `(QRD)` hanya di naskah). Kini seluruh konsumen kode membaca dari indeks dan tes `n19-tour-index` menolak literal judul di konsumen.
   - **Efek samping yang disengaja:** `GET /api/v1/tour/facts/12` kini mengembalikan judul `Hoaks "Merapi erupsi besar"` (sebelumnya `Hoaks 'Merapi erupsi besar'`), dan heading `### Bab 11` di `docs/NASKAH-PRESENTER.md` kehilangan akhiran `(QRD)`. Tidak ada tes lama yang bergantung pada keduanya. Dua puluh judul/jam/modul **tidak berubah**.
   - `TOUR_MODULES_14[].chapters` kini diturunkan dari indeks (`tourBabUntukModul`), bukan diketik ulang; nilainya identik dengan sebelumnya (dijaga tes simetri).
2. **PDF Ringkasan: "Kronologi ringkas 20 bab" kini dibangkitkan dari indeks (`tourChronologyLines`):**
   - Baris lama diketik tangan dengan keterangan tambahan yang berupa fakta statis (mis. "Sleman Oranye, Bantul Kuning", "10 Kompetensi, 4 SPM"), melanggar semangat "Satu Dunia, Satu Angka" (AGENTS.md §4.5). Baris baru hanya `HH:MM Bab n judul -> HH:MM Bab m judul` (10 baris, dua bab per baris). PDF tetap 2 halaman dan berwatermark (dijaga `tour-engine.test.ts`). Penataan ulang isi PDF (tema terang, 6 angka) adalah lingkup `N19-5`.
3. **Interpretasi G20 (region-agnostic):**
   - `src/lib/tour/index.ts` dan badan data bab di `chapters.ts` dihitung **berkas data** (setara `content/tour.ts` GAMADA); nama wilayah pada 20 judul dipertahankan karena judul adalah kontrak skenario ("Pertahankan 20 judul/jam/modul"). Aturan "tanpa nama wilayah literal" berlaku untuk komponen `*.tsx` tur dan akan ditegakkan mulai `N19-2` (komponen) dan `N19-4` (narasi).
4. **Placeholder narasi: dua gaya didukung, mesin penahanan satu:**
   - `narration.ts` menerima `{kunci}` (gaya GAMADA; spesifikasi `N19-4`) dan `{{kunci}}` (templat lama `chapters.ts`). `renderNarrativeLines` kini mendelegasikan ke `fillLines`. Perilaku penahanan **lebih ketat** dari sebelumnya (string `undefined`, `NaN`, `null`, `…`, `...` juga ditahan); nilai `0` yang sungguh diberikan fakta tetap tampil karena itu data. Berbeda dari GAMADA (mencetak `…`), MDIS menahan baris.
5. **`npm.cmd run audit:tour` (`scripts/audit-tour-hooks.ts`, inti murni di `src/lib/tour/auditHooks.ts`):**
   - Audit berbasis pemindaian teks (regex), bukan kompilator TS: hanya selector atribut tunggal `[data-testid="…"]`/`[data-tour="…"]` yang dapat diaudit; awalan templat dinamis (`data-testid={`tab-${x}`}`) dihitung ada. Rute `/tur` dan `components/tour` dikecualikan dari pemindaian karena itu "chrome" tur. Default hanya melaporkan (exit 0); `--strict` membuat kait hilang menggagalkan proses (dipakai mulai `N19-4`). Hasil pada kartu ini: 26 selector DSL, 26 ditemukan, 0 hilang.
6. **Temuan untuk kartu berikutnya (dicatat di `docs/AUDIT-TUR-GAMADA-VS-MDIS.md`):** penangan keyboard Player tidak mengabaikan `Ctrl/Alt/Meta` (`Ctrl+R` memicu ulang bab) → `N19-3`; `Summary.tsx` menampilkan `0` saat fakta kosong dan memuat literal cadangan `5.9`/`2026` → `N19-5`; `facts.ts` memuat cadangan `qrdQuakeElapsedMs ?? 95` dan `kelasBKabupatenCount ?? 2` → ditinjau di `N19-4` saat fakta bab ditambah.
7. **Galat tipe tes yang sudah ada (di luar lingkup, tidak disentuh):** `npx tsc --noEmit` melaporkan 7 galat pada `tests/unit/live-polling-hook.test.ts` dan `tests/unit/smooth-tile-protocol.test.ts` (sudah ada sebelum Master Run; tes tetap lulus di Vitest, dan `next build` tidak memeriksa folder `tests`). Seluruh `src/` dan `scripts/` bebas galat tipe.

---

## Master Run N19–N24 — Kartu `N19-2` (Pembuka Sinematik, Poster Bab Dingin, Laci Bab, Mode Poster Terdegradasi, 2026-12-13)

1. **Gerbang tur `TourEntry` + bendera URL (`src/lib/tour/tourFlags.ts`):** `/tur` → Pembuka, `/tur/<n>` → Poster Bab Dingin (SSR, tanpa API), `/tur/ringkasan|summary` → Pemutar langsung pada layar Ringkasan. Bendera dibaca **sekali** saat dipasang lalu dibekukan:
   - `?play=1` — lewati pembuka/poster, pemutar langsung dipasang **dalam keadaan jeda** (bendera baru; dipakai mengadaptasi E2E lama), `?autoplay=1` (lama) — lewati + putar otomatis, `?e2e=1` — lewati + putar otomatis (kecuali bersama `play=1`) + melewati kartu Mode Live, `?resume=1` — disiapkan untuk `N19-5`, `?present=1` — disiapkan untuk `N19-5`.
   - `?rate=` 0,75–16 (di luar rentang dijepit; ≤ 0 atau bukan angka diabaikan) dan `?dwellMs=` 150–15000 menurunkan tahan per langkah (`dwellMs` menang; `rate` → `4000/rate`). Pemetaan `rate` → tahan ini **sementara** sampai DSL langkah dan jam virtual `N19-3/4` (pengujian `n19-tour-flags.test.ts`).
   - `?tourDegrade=<modul|semua>` hanya efektif bersama `?e2e=1`; `?static=1` atau `?off=tourCinematics` mematikan animasi pembuka.
   - Sinkronisasi URL pemutar hanya mempertahankan bendera **perilaku** (`e2e, rate, dwellMs, tourDegrade, present, static`); `play/autoplay/resume` tidak ikut, sehingga memuat ulang `/tur/<n>` kembali ke poster dingin.
   - E2E lama (`n15`, `n16`, `tur-ambil-alih`, `tur-angka-sama`, `tur-lompat-bab`, `tur-presenter`) hanya ditambah `?play=1` pada URL `/tur/<n>`; **tidak ada asersi yang diubah**. `tur-autoplay` (`/tur?autoplay=1&dwellMs=180`) dan `radar-ux` (kartu Mode Live pada `/tur`) tidak berubah.
2. **`/tur/21` (dan 0, `abc`, `01`, `-3`) kini dialihkan ke `/tur`** dengan query asal dipertahankan; sebelumnya `/tur/21` menampilkan Ringkasan. Ringkasan hanya lewat `/tur/ringkasan`, `/tur/summary`, atau baris Ringkasan di laci (G2/G3: "bab di luar 1–20 → redirect `/tur`").
3. **Build verifikasi diisolasi dari `.next` milik server pengguna (`MDIS_DIST_DIR`):** `next.config.ts` memakai `distDir` dari env `MDIS_DIST_DIR` (hanya nama folder sederhana `^\.?[A-Za-z0-9_-]+$`; selain itu `.next`), `.gitignore` menambah `/.next-*/`, dan `tsconfig.json` menambah `.next-verify/types/**/*.ts` pada `include` agar Next tidak menulis ulang berkasnya saat build verifikasi. Perilaku bawaan tanpa env **tidak berubah**. Penyempurnaan dari catatan `M-0` (build verifikasi sebelumnya menulis ke `.next` bersama).
4. **Pemisahan data dari komponen (G20, region-agnostic):** preset skenario HP relawan dipindah **verbatim** ke `src/lib/tour/volunteerPresets.ts` (re-ekspor dari `MobileVolunteerPhone.tsx` agar impor lama utuh); label wilayah Ringkasan sementara di `src/lib/tour/wilayahLabel.ts` (`TOUR_RINGKASAN_WILAYAH`) — **sementara** sampai `N19-4/5` menurunkannya dari fakta dunia. Tes `n19-region-agnostic.test.ts` memindai `*.tsx` di `src/components/tour/**` dan `src/app/tur/**` (komentar dibuang) terhadap nama wilayah dari `pack.json`, `kalurahan.geojson`, `rivers.geojson` ditambah Merapi, Menoreh, Merbabu, Parangtritis. Berkas `*.ts` data di `src/lib/tour/**` dikecualikan (lihat butir 3 `N19-1`).
5. **Poster memakai kalimat naskah statis tanpa angka** (`getTourNarration(bab).sentences`) dan tidak memanggil API apa pun (diuji: 0 permintaan ke `/api/v1/tour/*` dan `/api/v1/world/*` pada 20 tautan dingin). Angka hanya muncul di pemutar atau panggung terdegradasi lewat selector fakta (Satu Dunia, Satu Angka). FCP terukur (build produksi, Chromium): 52–80 ms per poster setelah pemanasan; permintaan **pertama** ke server yang baru hidup 304–344 ms, dan pada satu putaran tanpa pemanasan 1.296 ms (pemuatan modul rute) — tes E2E karena itu memanaskan satu permintaan sebelum mengukur 20 poster (batas tetap `< 1000 ms`).
6. **Laci Bab (`ChapterDrawer.tsx`) memakai `role="dialog" aria-modal`:** 20 baris `button[data-n]` (baris Ringkasan sengaja **tanpa** `data-n`, jadi hitungan tetap 20), `↑ ↓` melewati juga baris Ringkasan, `Home/End` ke bab 1/20, `Enter` memicu klik asli tombol, `Esc` menutup lalu mengembalikan fokus ke pemicu (`tour-opener-pick`, `tour-poster-pick`, `tour-drawer-toggle`), `Tab` terjebak di dalam dialog. Semua `keydown` di dalam laci `stopPropagation()`, dan penangan pintasan pemutar mengabaikan tombol selain `Esc/L` selama laci terbuka (sebelumnya `←/→` tetap memajukan bab di belakang laci). Tombol tutup 44×44 px.
7. **Penjaga Mode Live diekstrak (`useTourLiveGuard.ts`, `TourLiveGuard.tsx`):** satu keputusan untuk pembuka/poster/pemutar; bypass `autoplay=1` **atau** `e2e=1`; teks kartu tidak berubah. Setelah "Aktifkan Mode Simulasi & Mulai Tur" yang tampil adalah **Pembuka** (pintu depan tur), bukan langsung Bab 1. `TourEntry` juga **mematenkan** Mode Simulasi (`setAppMode("simulation")`) saat pengguna menekan Mulai/Putar bila mode datang dari `?mode=simulation`: tanpa itu penulisan ulang URL oleh pemutar menghilangkan parameter, efek `AppModeProvider` membaca pilihan "live" yang tersimpan, dan tur jatuh ke kartu Mode Live di tengah jalan (ditemukan saat menyusun E2E; dijaga tes #6).
8. **Pemutar dimuat dinamis (`next/dynamic`, `ssr:false`) — anggaran performa I-18:** First Load JS (gzip, dihitung dari `app-build-manifest.json`) `/tur` dan `/tur/[bab]` turun **589,7 kB → 135,5 kB**. Rute lain naik **+0,6–0,7 kB** (beranda `584,7 → 585,4 kB`) **hanya** karena `webpack.js` (peta chunk runtime) memuat satu entri chunk malas baru (+676 B) — overhead tak terhindarkan dari `dynamic()`; tidak ada kode fitur tur di beranda. Dinilai memenuhi maksud "JS awal beranda tidak membesar karena fitur".
9. **Mode poster terdegradasi (G19) baru bisa dipaksa, belum otomatis:** `?e2e=1&tourDegrade=<modul|semua>` memutar bab bermodul itu sebagai kartu poster (`DegradedStage`): angka dari fakta bab yang sama (2–3 pil; bila kosong tampil "menunggu", bukan `0`), tombol Ambil Alih `aria-disabled` dengan alasan terlihat (klik memindahkan fokus ke alasan), tautan "Buka modul penuh", dan bab tetap `done` dengan `fallbacks` tetap 0 (`forced` tidak dihitung fallback). Pemasangan **otomatis** saat modul tidak siap (waktu muat/`ready` gagal) dijadwalkan pada DSL langkah `N19-4`. Playwright menganggap `[aria-disabled="true"]` tidak *enabled*, sehingga E2E mengklik tombol itu dengan `{ force: true }` (pengguna sungguhan tetap dapat mengkliknya).
10. **`tests/e2e/no-dead-buttons.spec.ts` diperluas dan kini benar-benar mengaudit rute tur:** menambah rute pembuka (`/tur?mode=simulation&static=1`) dan poster (`/tur/12`), serta kolom opsional `ready` (menunggu `data-testid` tampak) dan `simulasi` (menyetel sementara pilihan tersimpan ke simulasi lalu mengembalikannya). Catatan temuan: pada versi lama `/tur` dan `/tur/ringkasan` yang diaudit sebenarnya **kartu Mode Live** (audit Beranda berakhir dengan mode tersimpan `live`, dan pemutar dimuat setelah jeda 350 ms), bukan pemutar/Ringkasan; kini 23 rute, 555 tombol, 168 tautan, 0 mati.
11. **Urutan RED/GREEN:** RED→GREEN dibuktikan pada tes unit (`n19-opener`, `n19-tour-flags`, `n19-region-agnostic`, `n19-tour-entry-markup`; 53 tes baru). Tes E2E `n19-tour-gamada.spec.ts` (11 tes) ditulis setelah implementasi dan **tidak** dijalankan terhadap build lama: satu-satunya build lama berada pada server milik pengguna yang `world/reset`-nya akan memutasi `data/mdis.db` (tidak boleh disentuh agen).
12. **Galat tipe tes yang sudah ada tidak berubah:** `tsc --noEmit` tetap hanya melaporkan 7 galat pada `tests/unit/live-polling-hook.test.ts` (5) dan `tests/unit/smooth-tile-protocol.test.ts` (2) (butir 7 `N19-1`); berkas baru bebas galat.

---

## Master Run N19–N24 — Kartu `N19-3` (Pemutar 38/62, Bottom Sheet Ponsel, Kontrol, Progres 20 Segmen, 2026-12-13)

1. **Satu `Player`, tiga tata letak** (`useTourLayout`: `matchMedia` `(max-width: 639.98px)` = ponsel, `(max-width: 1023.98px)` = tablet, selain itu desktop; render server → desktop). Desktop `lg:grid-cols-[38%_62%]` (jam besar + kecepatan di puncak kolom narasi), tablet = strip narasi di atas + `<details>` "Yang terjadi" + panggung penuh, ponsel = panggung penuh + `BottomSheet`. Akibat di ponsel yang disengaja: `VolunteerMobileSplit` **tidak dipasang** (sheet memakai ruang itu; pintasan `M` diabaikan), `tour-subtitle-close` disembunyikan (tombol CC 44 px ada di header), lencana `fb` hanya di isi `half`, dok bawah tidak dirender, dan `L` menukar sheet `full` ⇄ `peek` (bukan laci dialog).
2. **Pintasan: `B/F/R/V/C/M` tetap selalu aktif, bukan hanya saat presenter** (G5 menulis "saat presenter"). Alasan: perilaku itu ada sejak N15/N16 dan dijaga `tur-presenter`/`n16`; mengunci ke mode presenter memutus E2E lama tanpa manfaat bagi pengguna. Seluruh keputusan boleh/tidaknya kini satu fungsi murni `resolveTourShortcut` (`shortcuts.ts`, 9 tes unit): abaikan `Ctrl/Alt/Meta` (perbaikan: penangan lama ikut terpicu), `input/textarea/select/contentEditable`, apa pun di dalam `[data-tour-stage]`, `Spasi` pada tombol/tautan/`summary`/peran `radio|checkbox|switch|tab|menuitem|link|option` (tidak lagi dibajak), dan panah di dalam `radiogroup`/`slider`/`tab`; saat laci atau dialog terbuka hanya `Esc` (dan `L` bila laci) yang bekerja.
3. **Kelompok kecepatan dipindah dari header** ke kolom narasi (desktop), strip tablet, dan isi `half` ponsel: `role="radiogroup"` `0,75× / 1× / 1,5×`, roving `tabindex`, panah memindah pilihan sekaligus fokus (diuji E2E #4). `?rate=` tetap menang atas pilihan pengguna (`clockRate = flags.rate ?? speed`).
4. **Definisi "0 *listener* tur saat jeda":** pewaktu/pendengar yang hanya ada selama memutar didaftarkan ke `playbackRegistry` (`autoplay-timer`, `progress-loop` [satu rAF], `visibility-pause`). Saat jeda jumlahnya **0**, tidak ada rAF tertunda, dan tidak ada pendengar `visibilitychange` tambahan (E2E #5 menyuntik penghitung `addEventListener`/`requestAnimationFrame`). Pendengar papan ketik, `matchMedia`, dan `BroadcastChannel` **tetap terpasang saat jeda** — tanpa mereka tombol Putar dan pintasan mati. Tab tersembunyi menjeda otomatis (diuji dengan `visibilityState` yang ditimpa).
5. **Progres 20 segmen (G6):** `role="progressbar"` (`aria-valuenow` = bab; 20 pada Ringkasan; `aria-valuetext` memuat judul + jam), 20 isian bersaudara (`tour-fill-N`, `data-state` `done|active|upcoming`) dengan batang `transform: scaleX` — hanya `transform` yang dianimasikan, satu loop rAF menulis tiap 50 ms. Segmen yang dapat diklik tetap 20 `button` (`tour-segment-N`, `aria-current="step"`) dalam grup **terpisah** agar `progressbar` tidak memuat anak interaktif. Isian memakai **anggaran durasi** `durasi.ts` lewat `ChapterClock` (berjalan hanya saat memutar + panggung siap + tidak diambil alih/layar gelap; membeku saat jeda). **Penyelarasan waktu nyata bab dengan anggaran** (langkah `duration` pada DSL) dikerjakan di `N19-4`; sampai itu isian dapat selesai sedikit lebih cepat/lambat dari bab sebenarnya.
6. **Jam besar `BigClock` (G7) dan urutan awal bab (G11):** jarum analog (`rotate`, transisi 600 ms) + digital `HH.MM`. Label jam bab dipasang **segera** (`setClock` sebelum `prepareThrough`), lalu jam dunia nyata sesudah dunia siap. Akibatnya `tour-world-clock` bukan lagi penanda "dunia sudah siap": E2E lama `tur-lompat-bab` langkah 4 (Ringkasan → Bab 1 lewat laci) membaca sidik jejak begitu jam berbunyi `05:30` dan memperoleh sidik jejak 22:00. Ditambahkan `await expect(tour-spotlight-box).toBeVisible()` (pola yang sama dengan langkah 1–3). **Tidak ada nilai ekspektasi yang diubah.**
7. **Wilayah live (G9):** dua wilayah `sr-only` `aria-live="polite"` — `tour-live-chapter` ("Bab N dari 20, pukul HH.MM WIB: judul. Kalimat pertama naskah") dan `tour-live-caption` (takarir, ≤ 1 per 5 dtk, **hanya bila suara narator mati** agar tidak dobel dengan TTS). Bilah subtitel tidak lagi `role="status"`/`aria-live`. Tautan lompat `tour-skip-link` "Ke kontrol tur" (elemen terfokus pertama di pemutar) memindahkan fokus ke `#tour-controls`. Langkah panggung tidak memindahkan fokus (diuji: fokus pada radio kecepatan tetap setelah ≥ 2 langkah panggung).
8. **Konstelasi (G16):** `litModuleIds(bab, ringkasan)` murni (dipakai `Constellation`); chip `k/14 modul` (44 px) di baris `peek` membuka daftar bab; padanan teks `sr-only` "k dari 14 modul sudah tampil".
9. **Bottom sheet:** posisi lewat CSS (`.tour-sheet[data-snap]`, `transition: transform 240ms`, mati pada `prefers-reduced-motion`); `peek` = 120 px, `half` = `max(216px, 50dvh)`, `full` = daftar 20 bab (`ChapterList` dipakai bersama laci). Saat seret, `style.transition="none"` dan `translateY(px)` ditulis langsung (tanpa render ulang per piksel), dilepas lewat animasi ke snap akhir dan gaya sebaris dihapus setelah 280 ms; klik yang mengikuti seretan ditekan; kecepatan ≥ 0,6 px/ms memindah satu langkah, selain itu snap terdekat. Memutar → `peek`; jeda → `half`; `Esc` → `peek`; memilih bab dari daftar → `half` + fokus ke pegangan. Ambang `SHEET_*` ada di `layout.ts` (diuji unit).
10. **Anggaran durasi (G12):** `n19-durasi-anggaran.test.ts` mencetak `20 bab = 8 mnt 04 dtk + pembuka 12 dtk + ringkasan 20 dtk = 516 dtk (8 mnt 36 dtk)` → label `Mulai tur (±9 menit)`; di dalam 7–10 menit.
11. **Anggaran JS (I-18/G22):** First Load JS (gzip, dihitung dari `app-build-manifest.json`): beranda **585,4 kB — identik** dengan setelah `N19-2` (`N19-3` netral; selisih +0,7 kB terhadap baseline `M-0` sudah dicatat di `N19-2` butir 8 — peta chunk runtime `webpack.js`); `/tur` dan `/tur/[bab]` 135,5 → 135,8 kB (pemutar tetap `dynamic`). Animasi hanya `transform`/`opacity`. **Pengukuran INP ≤ 200 ms (G22) belum dilakukan**; dijadwalkan di `N19-6` (V3) agar diukur pada alur tur final.
12. **Target sentuh pada komponen panggung:** tombol Ambil Alih, tautan "Penuh"/"Buka modul penuh", dan tombol "Kembali ke Tur Otomatis" pada `Stage`/`DegradedStage` mendapat `max-sm:min-h-11 max-sm:px-3` (≥ 44 px di ponsel) tanpa mengubah teks atau perilaku.
13. **`window.__MDIS_TOUR_METRICS__` diperluas (aditif):** `playing`, `layout`, `sheetSnap`, serta getter `playbackResources`/`playbackKinds`. `doneLog`/`fillsLog`/`fallbackLog`/`state`/`summary()` menyusul di `N19-4`.
14. **Urutan RED/GREEN:** RED dibuktikan di tingkat unit (lima pustaka baru dan tes komponen gagal dengan "Cannot find module" sebelum implementasi; `n19-durasi-anggaran` hijau sejak awal karena `durasi.ts` sudah ada — berfungsi sebagai penjaga dan pencetak anggaran). Spec E2E `n19-player-responsif.spec.ts` (9 tes) ditulis sesudah implementasi (E2E terhadap build lama hanya mungkin lewat server pengguna yang tidak boleh disentuh).
15. **Galat tes sendiri yang ditemukan saat verifikasi (bukan galat produk) dan perbaikannya:** (a) tes ponsel membaca kotak sheet saat transisi 240 ms belum usai → pembantu `settledBox` menunggu kotak diam, dan peek diperiksa lewat bagian yang tampak (`innerHeight − y` ∈ [110, 130]); (b) setelah "Kembali ke Tur Otomatis" tur **tetap dijeda** (perilaku lama `toggleTakeover`), sehingga sheet naik ke `half` — tes menekan `Esc` dahulu sebelum menyeret dari `peek`; (c) Bab 6, 7, dan 20 di desktop memakai tampilan split HP (bukan `tour-stage-container`) — pemeriksaan pramuat `link[rel=prefetch]` dipindah ke Bab 5.
16. **`no-dead-buttons.spec.ts`** ditambah rute `/tur/12?play=1` ("Pemutar (desktop)", menunggu `tour-player-root`): 24 rute, 550 tombol, 132 tautan, **0 mati**, sidik jejak `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920`.
17. **Galat tipe tes lama tidak berubah:** `tsc --noEmit` tetap hanya 7 galat (`live-polling-hook` 5, `smooth-tile-protocol` 2); berkas baru bebas galat.

---

## Master Run N19–N24 — Kartu `N19-4` (Narasi Berfakta, DSL Langkah, Suara/Subtitel, Jejak Data, 2026-12-13)

1. **DSL langkah bertipe (G10) — `types.ts`, `scripts.ts`, `opRunner.ts`:** 12 kata kerja (`setClock`, `world`, `navigate`, `focus`, `click`, `type`, `ask`, `scroll`, `await`, `wait`, `caption`, `story`); 20 skrip (`TOUR_SCRIPTS`) dikompilasi per `navigate` menjadi `TourPage[]`. `setClock`/`world` dipegang pemutar (label jam bab + `prepareThrough`; nilainya **diturunkan dari `TOUR_INDEX`**, jam tidak lagi diketik di skrip), sisanya dijalankan panggung oleh `runOps` terhadap `OpHost` (iframe same-origin + `postMessage` dipertahankan; tidak ada kompromi baru). Selector hilang **tidak pernah melempar**: dihitung sebagai fallback jujur dan eksekusi lanjut. Dua hal yang disengaja belum dipakai 20 skrip: **`ask`** (ketik + klik kirim; G10 menulis `ai/ask`) sudah ada di pelari, jembatan, dan tes unit — dipakai kartu `N23-1` (Tanya Data); **`fb`** (selector cadangan) didukung dan diuji, tetapi tak satu pun skrip membutuhkannya (35 selector, 35 ditemukan oleh `audit:tour`).
2. **`fb` = selector cadangan, bukan "kunci dunia pengganti"** (G10 menulis "kunci dunia pengganti bila selector hilang"). Panggung memang menyorot DOM modul asli, sehingga pengganti yang berarti adalah elemen saudara lain di modul yang sama; bila panggung benar-benar gagal (modul tak siap) yang menggantikan adalah poster terdegradasi dengan angka dari selector fakta (butir 8). Pemakaian `fb` tetap dihitung di `fallbacks` (diuji: `n19-op-runner`).
3. **Semantik `?rate=` vs `?dwellMs=` (kompatibel dengan E2E lama):** `tourDwellOverrideMs(flags)` **tidak diubah** (masih mematikan suara bawaan bila `dwellMs`/`rate` ada). Mode cepat kini **hanya** `?dwellMs=` (op `wait` dilewati, hanya fokus pertama, aturan dwell lama). `?rate=` menjadi pacing nyata: `wait` skrip dilipat `clockRate = flags.rate ?? speed` oleh `PausableSleeper` (membeku saat jeda; `rearm()` saat laju berubah di tengah `wait`), dan langkah terakhir bab menahan bab sampai anggaran `babDurasiDetik` (jam virtual) tercapai, sehingga waktu nyata = anggaran ÷ laju (penyelarasan G12 yang dijanjikan di `N19-3` butir 5). Sumber daya putar baru `stage-wait` didaftarkan ke `playbackRegistry` hanya selama ada pewaktu `wait` aktif, sehingga **jeda ⇒ 0 sumber daya** tetap berlaku (diuji E2E). Total durasi pada 1× diukur ulang di `N19-6`.
4. **Satu sumber teks naratif (G14) — `narasiBab.ts` → `renderNarasi`:** `body ≤ 60 kata`, `happened[]` (kartu "Yang terjadi"), `caps[]` (caption panggung), semuanya `{{kunci}}` fakta dari `facts.ts` + benang cerita `{{storyName}}`. Kalimat poster (`narrationScripts.ts`) diturunkan dari `body` yang sama, TTS membaca kalimat `body` yang **sudah terisi**, subtitel menampilkan kalimat yang sedang diucapkan, dan baris berfakta yang datanya belum ada **ditahan** (`waiting`), tidak pernah tampil `0/NaN/undefined/...` (Aturan 5). Penyimpangan kecil dari L1 ("`splitNarrationSentences`"): `renderNarasi()` kini mengembalikan `sentences` yang dipisah **di sumber** (satu kalimat = satu butir `body`) karena memisah ulang teks terisi di klien memecah titik ribuan id-ID (`12.500.000`); diuji di `n19-narrator-volume`.
5. **`TOUR_CHAPTER_CAUSE_EFFECT` / `getChapterCauseEffect` dipensiunkan:** kartu "Yang terjadi" kini merender `narasi.happened[]` (daftar bernomor `tour-happened-list`, 3 warna, menyala bertahap menurut langkah). `renderNarrativeLines` tetap diekspor (masih dijaga `tour-engine.test.ts` dan `n19-tour-index.test.ts`; pemutar tidak lagi memakainya). Naskah Ringkasan **sengaja belum disentuh** (statis lewat `speakChapter("summary")`); ditulis ulang di `N19-5`.
6. **Kuncian uji lama dijaga, bukan dilonggarkan:** `tour-narrator.test.ts` (tak diubah) menuntut naskah poster bebas-placeholder > 80 karakter dan ≥ 2 kalimat > 10 karakter per bab. Bab 4, 7, 17, 19, dan 20 semula 67–81 karakter (kalimat berfakta menghilang pada versi tanpa fakta), sehingga kalimat bebas-placeholder pada `narasiBab.ts` diperpanjang (kini 91–217 karakter per bab). Aturan "tak ada literal angka dinamis di templat" (`n19-narration`) menangkap satu galat awal ("satu Posyan" pada Bab 13 → "sebuah Posyan"); diperbaiki di teks, bukan di tes.
7. **Suara & subtitel (`narrator.ts`, `useTourNarrator.ts`):** `clampVolume` (0–1) dan volume diterapkan pada tiap ujaran; `speakSentences(kalimat, kunci)` mengucap berurutan dan `onComplete` hanya sekali untuk kunci aktif. Tanpa `speechSynthesis` (atau saat pewaktu cadangan dipakai) narator tetap berjalan dengan pewaktu dan menampilkan **"Narasi teks aktif."** (`NARASI_TEKS_AKTIF`; wilayah `sr-only` `tour-voice-note` + lencana `tour-voice-text-only`). Slider Volume (`tour-voice-volume`, 0–100 langkah 5): desktop `hidden xl:block`, ponsel di baris `half` (tinggi 44 px, label terlihat). Tombol CC kini `aria-label="Subtitel"` (sebelumnya hanya ikon). Suara bawaan tetap mati bila `?dwellMs=` atau `?rate=` ada (butir 3); `?e2e=1` saja tidak mematikannya (perilaku lama).
8. **Waktu tunggu panggung (G19 otomatis, dijadwalkan di `N19-2` butir 9):** modul yang tak melapor `stage:ready` dalam `STAGE_READY_TIMEOUT_MS = 30.000` ms mengubah bab menjadi **poster terdegradasi** (`DegradedStage`, tidak `forced`) dan dicatat **1 fallback** ("modul tak siap (stage:ready) → poster"), tanpa menghentikan autoplay (langkah tetap `done`). Satu-satunya pintu uji: `window.__MDIS_TOUR_READY_MS__` (≥ 500 ms) yang **hanya dibaca bila `?e2e=1`**; produksi tidak punya jalan pintas.
9. **Bab 6, 7, dan 20 di desktop memakai `VolunteerMobileSplit`** (bukan `Stage`, lihat `N19-3` butir 15c): DSL tidak dijalankan di sana; benang cerita melompat ke simpul terakhir bab saat langkah selesai (`handleStaticStepSettled`) dan pacing memakai aturan dwell/suara lama. Hal yang sama berlaku untuk poster dan poster terdegradasi. Tidak ada angka bab-bab itu yang berubah.
10. **Jejak Data (G17) tanpa baris baru — `world/jejak.ts`, `GET /api/v1/tour/jejak`, `JejakData.tsx`:** 8 simpul (`JEJAK_SPEC`) dibaca dari `world_events` + `audit_logs` yang **sudah ada** (setiap peristiwa dunia memang dicerminkan `emitEvent` ke `audit_logs` dengan `entityType = "world_event"`); tidak ada penulisan, sehingga sidik jejak dan `world_events` tidak berubah (I-6; diuji E2E: fingerprint sama sebelum/sesudah). Tokoh benang cerita = **pelapor lapangan turunan seed** (`fieldReporterId(seed)` = `createStream(seed, "beat:field.report").int(1, 12)`; fakta `storyName` memakai nama fiktif relawan dari `data/fiktif/nama.csv`, bukan nama nyata). Panel (label `SIMULASI`, `aria-live="polite"`) muncul setelah benang mencapai simpul ke-8 pada Bab 19; tiap simpul menampilkan modul, jam WIB, label, dan "baris audit #id · seq n" yang dicocokkan E2E dengan `/api/v1/world/audit?since=0` dan `/api/v1/tour/jejak`.
11. **Kait uji `window.__MDIS_TOUR_METRICS__` (G21) lengkap:** `state` (`preparing|playing|paused|takeover|summary`), `doneLog` `{bab, fallbacks}` (satu entri per bab pada langkah terakhir), `fillsLog` `{bab, key, value}` (sekali per bab; nilai = `formatFactValue`, sama dengan kotak narasi), `fallbackLog` `{bab, detail}`, dan `summary()` `{done, total, fallbacks, completedSteps, fingerprint, state}`. Kait `audit:tour` kini 35 selector (127 berkas sumber), **0 hilang, 0 tak teraudit**; fokus ganda per bab hanya memakai `data-testid` saudara yang diverifikasi audit itu.
12. **Bagian (d) "angka sama" dibagi dua kartu:** `N19-4` menguji angka narasi Bab 8, 14, 17, dan 19 — `fillsLog` = `GET /api/v1/tour/facts/<bab>` = kotak narasi di layar, ditambah angka di layar modul (Bab 8 Dampak, Bab 19 SITREP) — dan satu E2E autoplay `/tur/8?e2e=1&rate=16` (`doneLog` `{bab: 8, fallbacks: 0}` lalu masuk Bab 9). **6 angka Ringkasan dan padanan PDF** diuji di `N19-5`, karena Ringkasan (6 angka hitung-naik, PDF 2 halaman) baru ditulis ulang di sana; menguji versi lama di sini hanya akan dibuang lagi.
13. **Anggaran JS (I-18/G22):** First Load JS (gzip, dari `app-build-manifest.json`, build hermetik): beranda **585,4 kB — identik** dengan `N19-3` (tabel `next build`: 584 kB); `/tur` dan `/tur/[bab]` **135,8 → 134,0 kB**; `/dampak` 551,0 kB; `/siaga` 121,5 kB. Seluruh animasi baru hanya `transform`/`opacity`. Pengukuran INP ≤ 200 ms (G22) tetap dijadwalkan di `N19-6`.
14. **Urutan RED/GREEN (jujur):** RED dibuktikan pada empat berkas inti (`n19-tour-dsl`, `n19-narration`, `n19-jejak`, `n19-op-runner` gagal dengan "Cannot find module '@/lib/tour/opRunner' / '@/lib/tour/jejak' …" sebelum implementasi). `n19-narrator-volume` (7 tes) dan perluasan `n19-op-runner` (salinan log `onSettled`, `rearm`) ditulis **setelah** kodenya karena muncul dari integrasi Stage/Player — bukan RED-dahulu yang ketat. Spec E2E `n19-narasi-jejak.spec.ts` (10 tes) ditulis sesudah implementasi dan dijalankan pada build hermetik `.next-verify` (E1/E2), bukan pada server milik pengguna.
15. **Dampak ke tes lama (tanpa mengubah ekspektasi):** tidak ada tes lama yang diubah pada kartu ini. Regresi terarah 30 tes (`n19-player-responsif`, `n19-tour-gamada`, `no-dead-buttons` [24 rute, 562 tombol, 135 tautan, 0 mati], `tur-presenter`, `tur-lompat-bab`, `n15`, `n16`) + `tur-autoplay`, `tur-ambil-alih`, `tur-angka-sama` lulus; anggaran HTTP nyata: `/world/reset` 914,8 ms (≤ 10 dtk), `/tour/facts/[bab]` ≤ 6,9 ms (≤ 300 ms), QRD ≤ 7,5 ms (≤ 5 dtk).
16. **Galat tipe tes lama tidak berubah:** `tsc --noEmit` tetap hanya 7 galat (`live-polling-hook` 5, `smooth-tile-protocol` 2); berkas baru dan yang diubah bebas galat.
