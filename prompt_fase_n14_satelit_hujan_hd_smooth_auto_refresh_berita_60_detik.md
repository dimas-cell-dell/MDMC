# PROMPT FASE N14: Visualisasi Satelit Hujan HD Smooth (NASA IMERG & RainViewer) & Auto-Refresh Scraping Berita 60 Detik

> **PANDUAN EKSEKUSI AGEN (ANTIGRAVITY IDE — WINDOWS):**
>
> * Baca `AGENTS.md` dan `PROGRESS.md` terlebih dahulu sebelum menulis kode.
>
> * Patuhi seluruh konstitusi di `AGENTS.md`: pagar teknis Windows (dilarang perintah shell Linux seperti `rm -rf`, `grep`, `export`; dilarang menambah dependensi native C++ seperti `sharp` atau `node-canvas`; wajib `npm scripts`, `cross-env`, `path.join`, driver `@libsql/client`), disiplin **TDD** (`RED -> GREEN -> REFACTOR`), **Verification Before Completion**, serta 10 aturan domain mutlak MDMC.
>
> * **Zero Regression:** Seluruh rute, mesin simulasi 7 Desember DIY (`seed=2026`), Tur 20 Bab, 12 Profil Bencana (`N12`), Filter Berita Anti-False Positive (`N13`), Peta Radar (`RUX`), dan Legenda Peta **wajib tetap lulus 100%**.
>
> * Kerjakan berurutan dari kartu **`N14-1`** sampai **`N14-4`**. Setiap kartu ditutup dengan tes lulus (`0 failed`) dan 1 `git commit`.

---

## 1. Latar Belakang Masalah & Tujuan Fase N14

Berdasarkan inspeksi visual langsung pada Mode Live:

1. **Layer Satelit Hujan (NASA IMERG) masih tampak kotak-kotak (*pixelated/blocky*) pada zoom $\ge 8$:** Resolusi native NASA GIBS IMERG adalah $0.1^\circ \times 0.1^\circ$ ($\approx 10\text{ km}$ per piksel) dengan batas *native zoom* di level 6. Ketika dirender langsung di MapLibre pada zoom 8–12, piksel besar tersebut tertarik kasar membentuk kotak-kotak hijau/kuning yang mengganggu estetika peta radar.
2. **Kebutuhan *Real-Time* Scraping Berita per Menit (60 Detik):** Sistem harus menyegarkan berita bencana dan sinyal otoritas secara otomatis setiap **60 detik** di Mode Live, namun harus tetap aman dari pemblokiran HTTP `429 Too Many Requests`, hemat bandwidth, dan **tidak boleh menyebabkan peta berkedip, mereset posisi zoom, atau menutup Command Drawer/Legenda** yang sedang dibuka.

---

## 2. Spesifikasi Teknis: Layer Satelit & Radar Hujan HD Smooth

### 2.1 Custom MapLibre Protocol untuk Smoothing HD NASA IMERG (`src/lib/map/smoothTileProtocol.ts`)

Karena proyek berjalan di Windows tanpa dependensi C++ native, lakukan *upscaling* dan *Gaussian smoothing* **100% di sisi browser** menggunakan `maplibregl.addProtocol('smooth-imerg', ...)` dan HTML5 Canvas / `OffscreenCanvas`:

1. **Konfigurasi Sumber Raster NASA IMERG:**
   * Ubah URL source NASA IMERG di MapLibre menjadi skema protokol khusus: `smooth-imerg://{z}/{x}/{y}?url=<encodedGibsTemplate>`.
   * Tetapkan `maxzoom: 6` dan `tileSize: 512` pada konfigurasi `source` MapLibre agar MapLibre melakukan *overzooming* mulus di atas zoom 6 tanpa meminta tile kosong ke NASA GIBS.
   * Tetapkan properti paint layer:
     * `'raster-resampling': 'linear'`
     * `'raster-fade-duration': 300`
     * `'raster-opacity': opacity` (default `0.62`, terhubung dengan slider opasitas).
2. **Pipeline Smoothing di `smoothTileProtocol.ts`:**
   * Terima request tile `{z}/{x}/{y}`, lalu fetch tile asli dari NASA GIBS (dengan cache memori *LRU* maksimal 120 tile di browser agar perpindahan/panning peta instan dan tidak berulang-ulang memanggil NASA).
   * Decode gambar tile asli menggunakan `createImageBitmap(blob)` (atau `Image` fallback).
   * Render ke kanvas berukuran **`512 × 512`** (`OffscreenCanvas` jika didukung, fallback ke `document.createElement('canvas')`) dengan langkah:
     1. Aktifkan `ctx.imageSmoothingEnabled = true` dan `ctx.imageSmoothingQuality = 'high'`.
     2. Terapkan filter penghalusan (`ctx.filter = 'blur(5px) saturate(1.15)'`) saat menggambar gambar sumber ke kanvas `512 × 512` untuk menghilangkan tepi kotak-kotak tajam antar piksel $10\text{ km}$ menjadi gradasi awan hujan yang halus seperti Windy/BMKG Radar.
     3. Jaga kanal transparansi (*alpha*) tetap bersih (piksel tanpa hujan tetap transparan sempurna).
   * Konversi hasil kanvas menjadi PNG `ArrayBuffer` dan kembalikan ke MapLibre.
   * Jika fetch NASA GIBS gagal atau luring, kembalikan tile transparan `1×1` PNG kosong secara diam-diam tanpa memunculkan error di konsol browser.
3. **Upgrade Ketajaman Layer RainViewer HD:**
   * Pastikan endpoint `/api/v1/live/radar` menghasilkan URL tile RainViewer beresolusi tinggi **`512px`** dengan flag smoothing aktif (`smooth=1`, `snow=1`):
     `{host}{path}/512/{z}/{x}/{y}/2/1_1.png`
   * Tetapkan `tileSize: 512` dan `'raster-resampling': 'linear'` pada layer RainViewer di MapLibre.
4. **Kontrol UI Ringkas:**
   * Pastikan slider `Opasitas` di bar bawah peta mengendalikan opasitas layer radar/satelit secara halus.
   * Tampilkan keterangan kecil pada tooltip/legenda NASA IMERG: *"NASA GIBS IMERG (Resolusi 10 km · Dihaluskan HD)"*.

---

## 3. Spesifikasi Teknis: Auto-Refresh Scraping Berita 60 Detik (Aman & Anti-Kedip)

### 3.1 Backend: Smart 60-Second Cache, Single-Flight, ETag, & Per-Source Backoff

Perbarui agregator `GET /api/v1/live/incidents` dan seluruh fetcher sumber di `src/lib/live/`:

1. **TTL 60 Detik (`LIVE_REFRESH_TTL_MS = 60_000`):**
   * Ubah TTL cache untuk agregator berita (ANTARA Nasional, ANTARA Yogyakarta, CNN Indonesia, Google News RSS, GDACS/ReliefWeb), BMKG (`autogempa`, `gempadirasakan`, `nowcast`), USGS, dan laporan relawan menjadi **60 detik**.
   * Pertahankan TTL cache **5 menit** khusus untuk `/api/v1/live/radar` (RainViewer) dan NASA GIBS karena data citra satelit/radar publik memang terbit per 10–30 menit.
2. **Single-Flight Lock (*In-Flight Deduplication* — `src/lib/live/singleFlight.ts`):**
   * Jika ada 5 request bersamaan ke `/api/v1/live/incidents` saat cache sudah kedaluwarsa, server **hanya boleh menjalankan 1 siklus fetch** ke sumber eksternal dan membagikan `Promise` yang sama ke seluruh pemanggil.
3. **Conditional HTTP (`ETag` & `If-Modified-Since`):**
   * Simpan header `etag` dan `lastModified` per sumber di cache server.
   * Pada siklus refresh 60 detik berikutnya, kirim header `If-None-Match` dan/atau `If-Modified-Since`.
   * Jika sumber luar membalas **`304 Not Modified`**, langsung gunakan data cache sumber tersebut tanpa parsing XML/JSON ulang, dan tandai status sumber sebagai `'cached_304'`.
4. **Per-Source Exponential Backoff (Anti-Blokir HTTP 429):**
   * Jika satu sumber (misalnya Google News RSS) mengembalikan HTTP `429` atau gagal/timeout, terapkan *backoff* **khusus untuk sumber itu saja**: `120 detik` → `300 detik` → maksimal `600 detik`.
   * Sumber lain (BMKG, ANTARA, CNN, Relawan) tetap berjalan normal pada siklus 60 detik.
   * Begitu sumber yang terkena *backoff* kembali sukses (`200` atau `304`), reset *backoff*-nya kembali ke `60 detik`.
5. **Force Refresh dengan Cooldown (`?force=1`):**
   * Dukung parameter `?force=1` untuk tombol manual **"Segarkan"** di UI, dengan pelindung *cooldown* minimum **15 detik** di server agar klik berulang tidak memicu spam ke sumber luar.
6. **Metadata Respons API:**
   Tambahkan field metadata berikut pada respons JSON `/api/v1/live/incidents`:
   ```ts
   export interface LiveRefreshMeta {
     fetchedAt: string; // ISO timestamp
     nextRefreshAt: string; // ISO timestamp
     refreshIntervalSec: number; // 60
     newIncidentIds: string[]; // ID kejadian AKTIF_TERKONFIRMASI baru dibanding siklus sebelumnya
     sourcesStatus: Record<string, {
       status: 'ok' | 'cached_304' | 'backoff' | 'offline';
       lastSuccessAt: string | null;
       nextRetryAt: string | null;
     }>;
   }
   ```

### 3.2 Frontend: Silent Polling 60 Detik (`src/hooks/useLiveIncidentPolling.ts`)

Bangun custom hook `useLiveIncidentPolling` dan integrasikan ke Beranda (`/`):

1. **Interval 60 Detik di Mode Live:**
   * Menarik `/api/v1/live/incidents` otomatis setiap **60 detik** selama `mode === 'live'` dan `autoRefreshEnabled === true`.
2. **Aturan Jeda Otomatis (*Smart Pause*):**
   * **MATI TOTAL di Mode Simulasi & `/tur`:** Saat `mode === 'simulation'` atau rute diawali `/tur`, timer wajib dibersihkan (`clearInterval`) dan tidak boleh ada satu pun panggilan jaringan ke `/api/v1/live/incidents`.
   * **Jeda saat Tab Tersembunyi (*Page Visibility API*):** Pantau `visibilitychange`. Saat `document.visibilityState === 'hidden'`, hentikan polling. Saat tab kembali `'visible'` dan usia data sudah $\ge 60$ detik, langsung lakukan 1 kali refresh.
3. **Silent Background Merge (Zero Flicker):**
   * Saat data baru masuk, perbarui daftar insiden dan sumber GeoJSON MapLibre secara inkremental (`source.setData(...)`) **tanpa me-remount komponen peta, tanpa mengubah zoom/center/pitch peta, dan tanpa menutup `CommandDrawer` maupun `MapLegend` yang sedang terbuka**.
   * Jika insiden yang sedang dilihat di `CommandDrawer` mendapat pembaruan (misalnya tambahan sumber konfirmasi atau perubahan status *cross-check*), perbarui isi drawer secara mulus di tempat.
4. **Indikator UI Real-Time Ringkas (Hanya Tampil di Mode Live):**
   * Tambahkan pil status ringkas di bar atas/bawah peta:
     * Titik hijau berdenyut **`LIVE`**
     * Jam pembaruan terakhir (`Diperbarui HH:MM:SS WIB`)
     * Hitung mundur ringan (`Segarkan 59 dtk`)
     * Tombol **Segarkan Sekarang** (memanggil `?force=1` dengan ikon berputar halus saat loading)
     * Toggle **Auto-Refresh (`ON` / `Jeda`)**
   * Jika `newIncidentIds.length > 0` (ada kejadian `AKTIF_TERKONFIRMASI` baru yang lolos filter `N13`), tampilkan *toast* non-intrusif di pojok kanan atas peta: `"X kejadian bencana baru terdeteksi — Klik untuk lihat"` yang bila diklik langsung memfokuskan peta ke kejadian tersebut.

---

## 4. Kartu Kerja Eksekusi (`N14-1` s.d. `N14-4`)

Kerjakan berurutan mengikuti disiplin TDD (`RED -> GREEN -> REFACTOR`).

### `N14-1` — Smooth HD Protocol untuk NASA IMERG & RainViewer 512px
* **Implementasi:**
  * Buat `src/lib/map/smoothTileProtocol.ts` (registrasi `smooth-imerg://`, LRU cache 120 tile, upscaling Canvas `512×512`, `imageSmoothingQuality = 'high'`, filter `blur(5px) saturate(1.15)`, fallback PNG transparan saat luring).
  * Integrasikan ke `RadarCommandMap.tsx` dengan `maxzoom: 6`, `tileSize: 512`, `'raster-resampling': 'linear'`, dan `'raster-fade-duration': 300`.
  * Perbarui `/api/v1/live/radar` untuk memakai tile RainViewer HD `512px` (`smooth=1`).
* **Tes Wajib (`npm run test:unit` — `tests/unit/smooth-tile-protocol.test.ts`):**
  * Memverifikasi konfigurasi URL RainViewer menggunakan `512` dan flag smoothing `1_1`.
  * Memverifikasi handler `smooth-imerg` mengembalikan cache pada permintaan ulang URL yang sama (LRU hit) dan mengembalikan fallback aman tanpa melempar error saat fetch NASA gagal.
* **Commit:** `feat(n14-1): add HD smooth canvas protocol for NASA IMERG and 512px RainViewer tiles`

### `N14-2` — Backend Smart 60s Cache, Single-Flight, ETag `304`, & Per-Source Backoff
* **Implementasi:**
  * Buat `src/lib/live/singleFlight.ts` dan perbarui cache/fetcher di `src/lib/live/` dengan `LIVE_REFRESH_TTL_MS = 60_000`, dukungan `If-None-Match` / `If-Modified-Since` (`304`), *per-source backoff* untuk HTTP `429`/error, cooldown `15 detik` untuk `?force=1`, serta metadata `LiveRefreshMeta` di `/api/v1/live/incidents`.
* **Tes Wajib (`npm run test:unit` — `tests/unit/live-refresh-backend.test.ts`):**
  * **Single-Flight:** 5 panggilan paralel saat cache kosong hanya memicu **1 kali** fetch ke sumber eksternal.
  * **Conditional GET (`304`):** Respons `304 Not Modified` mempertahankan data cache lama dan mencatat status `'cached_304'`.
  * **Per-Source Backoff:** Sumber yang mengembalikan HTTP `429` masuk status `'backoff'` (`nextRetryAt` $\ge 120$ detik) tanpa mengganggu sumber lain yang `200 OK`.
  * **Force Cooldown:** Panggilan `?force=1` dua kali berturut-turut dalam $< 15$ detik mengembalikan cache aman tanpa memukul sumber luar dua kali.
* **Commit:** `feat(n14-2): 60s live cache with single-flight, conditional ETag 304, and per-source backoff`

### `N14-3` — Frontend Silent Polling 60 Detik & Indikator UI Live ⛔
* **Implementasi:**
  * Buat `src/hooks/useLiveIncidentPolling.ts` (interval 60s, pause di Mode Simulasi & tab tersembunyi, silent merge, deteksi `newIncidentIds`).
  * Integrasikan ke Beranda (`/`) dan `RadarCommandMap.tsx` (update `source.setData` tanpa mereset zoom/center/drawer/legenda) + pil indikator `LIVE` dengan hitung mundur, tombol segarkan manual, toggle auto-refresh, dan *toast* kejadian baru.
* **Tes Wajib (`npm run test:unit` — `tests/unit/live-polling-hook.test.ts`):**
  * Dengan fake timers (`vi.useFakeTimers()`), verifikasi hook memanggil `/api/v1/live/incidents` setiap 60.000 ms di Mode Live.
  * Verifikasi polling berhenti total saat `mode === 'simulation'` atau `document.visibilityState === 'hidden'`.
* **Verifikasi:** Jalankan `npm run test:unit`, `npm run check:static`, dan `npm run build` hingga exit code `0`.
* **Commit:** `feat(n14-3): silent 60s live polling hook and non-intrusive real-time UI indicator`
* **Gerbang ⛔:** Berhenti dan laporkan hasil build & unit test jika menjalankan bertahap, atau lanjut ke `N14-4`.

### `N14-4` — Pengujian E2E Playwright, Regresi Penuh, & Update `PROGRESS.md`
* **Implementasi & Tes Playwright (`tests/e2e/n14-hd-radar-and-autorefresh.spec.ts`):**
  1. Buka `/` pada Mode Live, aktifkan layer **Satelit Hujan (NASA IMERG)**, pastikan tidak ada console error dan layer `smooth-imerg` terpasang pada style peta MapLibre.
  2. Pastikan pil indikator **`LIVE`** dan hitung mundur tampil; klik tombol **Segarkan**, pastikan jam pembaruan berubah tanpa menutup panel `MapLegend` atau `CommandDrawer` yang sedang terbuka dan tanpa mereset zoom peta.
  3. Beralih ke **Mode Simulasi**, pastikan indikator polling Live menghilang dan **0 request** dikirim ke `/api/v1/live/incidents`.
* **Regresi Penuh:** Jalankan `npm run verify` (`check:static` + `test:unit` + `build` + seluruh `test:e2e` termasuk Tur 20 Bab, RUX, N12, N13, dan MapLegend) hingga **exit code 0**.
* **Perbarui `PROGRESS.md`:** Tambahkan seksi `Fase N14 (Satelit HD Smooth & Auto-Refresh Berita 60 Detik)` dengan centang `N14-1`–`N14-4`, hash commit, dan total tes lulus.
* **Commit:** `feat(n14-4): e2e verification for HD satellite smoothing and 60s live refresh`

---

## 5. Kriteria Terima Final Fase N14

1. Layer **Satelit Hujan (NASA IMERG)** tampil halus dan menyatu (tidak lagi kotak-kotak tajam pada zoom 8–12) berkat protokol `smooth-imerg://` berbasis Canvas `512×512` + `raster-resampling: 'linear'`, dan tetap aman 100% di Windows tanpa library native C++.
2. Layer **Radar Hujan (RainViewer)** menggunakan tile HD `512px` dengan *smoothing* aktif.
3. Mode Live menyegarkan scraping berita & otoritas otomatis setiap **60 detik** dengan perlindungan *single-flight*, `ETag`/`304`, dan *per-source backoff* terhadap HTTP `429`.
4. Pembaruan tiap menit berjalan senyap di latar belakang tanpa mereset posisi zoom peta, tanpa menutup `CommandDrawer` atau `MapLegend`, dan berhenti total saat masuk Mode Simulasi.
5. Seluruh tes lama dan tes baru lulus 100% melalui `npm run verify`.