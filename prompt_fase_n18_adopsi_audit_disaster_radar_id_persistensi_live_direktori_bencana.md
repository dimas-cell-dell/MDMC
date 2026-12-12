# PROMPT FASE N18: Persistensi Histori Live, 4 Sumber Otoritas Baru, Clustering & Search Peta, serta Direktori Bencana (`/kejadian`, `/gunung-api`, `/sumber-data`)

> **PANDUAN EKSEKUSI AGEN (ANTIGRAVITY IDE — WINDOWS):**
> - Baca `AGENTS.md` dan `PROGRESS.md` terlebih dahulu sebelum menyentuh kode.
> - **Baseline Terverifikasi Saat Ini (Pasca N17):** `219` Unit Test · `33` E2E Test · `83` Rute · Sidik Jejak Simulasi (`seed=2026`, `22:00`): `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920`.
> - **Pagar Teknis Windows Mutlak:**
>   - Dilarang perintah Linux (`rm -rf`, `grep`, `export`, chaining `&&`); wajib `npm.cmd run`, `cross-env`, dan `path.join()`.
>   - Database wajib tetap `@libsql/client` + `drizzle-orm/libsql` (dilarang keras `better-sqlite3` atau `sqlite3`).
>   - Peta 100% bebas API Key: dilarang menambah URL `basemaps.cartocdn.com`, `maptiler.com`, `stadiamaps.com`, `api.mapbox.com`, atau `thunderforest.com` (dijaga oleh `tests/unit/no-apikey-maps.test.ts`).
> - **Zero Regression & 10 Aturan Domain MDMC:** Seluruh fitur MDMC (12 Bencana & Kalkulator Kebutuhan, Kelas C/B/A + What-If, QRD $\le 5$ dtk + Routing 38 PWM, Penugasan Konfirmasi Relawan *Ground Check* N17, Fusi Berita N17, Filter *Fail-Closed* N13, Tur 20 Bab Compact 100vh + TTS `id-ID` + Split-Screen HP Relawan, 4 warna RGB BMKG kontras $\ge 4,5:1$, `<DasarAturan />`, HTTP 422 larangan instruksi lembaga, serta sidik jejak simulasi) **wajib tetap utuh 100%**.
> - Kerjakan berurutan dari kartu **`N18-1`** sampai **`N18-4`** dengan disiplin **TDD** (`RED -> GREEN -> REFACTOR`). Setiap kartu ditutup dengan tes hijau (`0 failed`) dan 1 `git commit`.

---

## 1. Tujuan & 4 Bug Situs Referensi yang Wajib Dihindari

Fase N18 mengadopsi seluruh keunggulan P1/P2 (dan P3 terpilih) dari hasil audit perbandingan *Disaster Radar Indonesia* ke dalam MDIS agar database kebencanaan MDIS jauh lebih kaya, persisten, dan mudah dinavigasi, sekaligus **menghindari 4 bug nyata** yang ditemukan pada situs referensi:

1. **DILARANG Bug Konversi Tinggi Air BNPB:** Jangan pernah mengalikan jumlah rumah terendam $\times 10$ menjadi `waterLevelCm`. Pisahkan tegas field `damagedHouses` / `submergedHouses` dari `waterLevelCm` (hanya ekstrak tinggi genangan jika tertulis eksplisit dengan satuan `cm` atau `m` pada deskripsi).
2. **DILARANG Buletin VAAC Berakhir Tampil sebagai Kritis:** Setiap buletin Darwin VAAC yang mengandung `ADVISORY TERMINATED` atau `noVaExpected === true` (poligon kosong) **WAJIB** dipetakan ke `SELESAI_ARSIP` (*Resolution Cue*), bukan pin darurat aktif.
3. **DILARANG Timestamp Sintetis & Zona Salah Label:** Katalog gunung api PVMBG/MAGMA tidak boleh diberi timestamp palsu (`updatedAt - 4 jam`); tampilkan label jujur (`katalog_pvmbg` + tanggal rilis/pembaruan nyata). Jangan pernah memberi label `flood` pada zona Karhutla.
4. **DILARANG Popover Peta Saling Tumpang Tindih:** Seluruh panel mengambang di peta (`MapLegend.tsx`, panel `ISPU`, kotak `Search`, dan panel kontrol layer) wajib **mutually exclusive** (membuka satu panel otomatis melipat panel lain yang berpotensi bertabrakan) dan tidak pernah menutupi atribusi peta maupun `IncidentCommandDrawer.tsx`.

---

## 2. Spesifikasi Teknis Rinci

### 2.1 Persistensi Histori Insiden Live (`src/db/schema.ts` & `src/lib/live/aggregator.ts`)

1. **Dua Tabel Baru Terisolasi Total dari Simulasi (`world_events`):**
   Tambahkan pada `src/db/schema.ts`:
   - **`live_incidents`**:
     - `id` (`text`, primary key — deterministik berdasarkan hash/ID otoritas atau `hazardType + regency + dateBucket`)
     - `title`, `hazardType` (12 jenis bahaya MDIS), `province`, `regency`, `localMention`
     - `lat` (`real`), `lng` (`real`), `geoPrecision` (`kalurahan | kabupaten | provinsi | nasional`)
     - `trustTier` (`TIER_1_OTORITAS | TIER_2_TERKONFIRMASI | TIER_3_PERLU_VERIFIKASI`)
     - `lifecycleStatus` (`AKTIF_TERKONFIRMASI | PEMANTAUAN_LANJUTAN | SELESAI_ARSIP | DITOLAK_NON_KEJADIAN`)
     - `confirmationState` (`UNCONFIRMED_NOWCAST | ASSIGNED | CONFIRMED_BY_VOLUNTEER | CONFIRMED_BY_NEWS | CONFIRMED_SAFE`)
     - `officialStatus` (`text`, nullable — murni status resmi pemerintah, terpisah dari status internal MDMC)
     - `internalAlertLevel` (`text`, nullable — usulan internal MDMC)
     - `damagedHouses` (`integer`, nullable), `submergedHouses` (`integer`, nullable), `waterLevelCm` (`integer`, nullable), `affectedEstimate` (`integer`, nullable), `displacedEstimate` (`integer`, nullable)
     - `shakemapUrl` (`text`, nullable), `feltReport` (`text`, nullable)
     - `sourcesJson` (`text` — array `corroboratingSources[]`), `metadataJson` (`text`)
     - `firstSeenAt` (`text`, ISO), `lastSeenAt` (`text`, ISO), `eventTime` (`text`, ISO)
   - **`live_incident_timeline`**:
     - `id` (`text`, primary key), `incidentId` (`text`, not null, terindeks)
     - `eventType` (`INGESTED | BMKG_ALERT | NEWS_FUSION | GROUND_CHECK_ASSIGNED | GROUND_CHECK_CONFIRMED | QRD_DISPATCHED | RESOLVED`)
     - `sourceName`, `summary`, `sourceUrl` (`text`, nullable), `occurredAt` (`text`, ISO)
2. **Upsert Deterministik di `aggregator.ts`:**
   - Setiap siklus refresh 60 detik di **Mode Live**, insiden yang lolos filter di-*upsert* ke `live_incidents` dan perubahan penting (mis. fusi berita baru, perubahan status, atau *resolution*) dicatat sebagai baris baru di `live_incident_timeline`.
   - **Isolasi Mutlak:** Tabel ini hanya dibaca/ditulis di Mode Live; 0 dampak ke `world_events`, `facts.ts`, maupun sidik jejak Simulasi `seed=2026`.

### 2.2 Integrasi 4 Sumber Otoritas Baru + API Kualitas Udara / ISPU (`src/lib/live/`)

Seluruh adapter wajib menggunakan `fetchSourceWithConditionalCache` (`src/lib/live/singleFlight.ts`) dengan dukungan **ETag `304`**, **per-source backoff**, **timeout maks 6 detik**, serta **fallback luring aman** (tidak pernah melempar HTTP 500):

1. **BNPB Geoportal ArcGIS (`src/lib/live/bnpbGeoportalSource.ts`):**
   - Tarik data kejadian resmi BNPB/BPBD (`TIER_1_OTORITAS`, `officialStatus` murni dari atribut BNPB).
   - Terapkan sanitasi ketat: pisahkan `damagedHouses` / `submergedHouses` dari `waterLevelCm`; hanya isi `waterLevelCm` bila terdapat pola angka eksplisit dengan satuan `cm` atau `m` di uraian.
2. **PVMBG / MAGMA Gunung Api (`src/lib/live/pvmbgVolcanoSource.ts`):**
   - Sediakan katalog terstruktur 40+ gunung api aktif Indonesia (prioritas **Merapi**, Semeru, Lewotobi Laki-Laki, Marapi, Ili Lewotolok, Dukono, Ibu, Ruang, dll.) lengkap dengan koordinat, provinsi, `activityLevel` (`Level I Normal` s.d. `Level IV Awas`), radius bahaya kawah ($\text{km}$), dan `officialStatus` PVMBG.
   - Integrasikan pembaruan status live jika tersedia, dengan fallback katalog lokal luring yang berlabel jujur (`dataOrigin: 'katalog_pvmbg'`, tanggal rilis nyata — tanpa timestamp sintetis).
3. **Darwin VAAC Abu Vulkanik (`src/lib/live/darwinVaacSource.ts`):**
   - Tarik buletin advisori abu vulkanik wilayah Indonesia (termasuk poligon `observed`, `forecast6h`, `forecast12h`, `forecast18h`, `flightLevel`, dan teks mentah ICAO).
   - **Aturan Wajib:** Jika buletin mengandung `ADVISORY TERMINATED` atau `noVaExpected === true`, langsung set `lifecycleStatus = 'SELESAI_ARSIP'` agar tidak tampil sebagai pin kritis aktif.
4. **BMKG ShakeMap & Felt Report (`bmkgQuakeSource.ts`):**
   - Ekstrak `shakemapUrl` (URL gambar `https://data.bmkg.go.id/DataMKG/TEWS/{Shakemap}`) dan `feltReport` (`Dirasakan` skala MMI) dari feed `autogempa.json` & `gempadirasakan.json`, lalu tampilkan pratinjau ShakeMap (dengan fallback aman saat luring) di `IncidentCommandDrawer.tsx`, `/dampak`, dan `/kejadian/[id]`.
5. **Kualitas Udara / ISPU (`GET /api/v1/live/air-quality`):**
   - Gunakan **Open-Meteo Air Quality API** (gratis tanpa API key) untuk mengambil `PM2.5`, `PM10`, `CO`, `NO2`, `SO2`, `O3`, konversi kategori **ISPU Indonesia** (`Baik` / `Sedang` / `Tidak Sehat` / `Sangat Tidak Sehat` / `Berbahaya`), saran kesehatan (relevan dengan kebutuhan **Masker N95 & Oksigen ISPA** untuk Karhutla/Erupsi), serta deret histori `24J` / `7H` / `30H`. Cache 15 menit + fallback luring aman.

### 2.3 Upgrade Peta Radar Interaktif (`RadarCommandMap.tsx` & `HomeWorkspace.tsx`)

1. **MapLibre Native GeoJSON Clustering:**
   - Aktifkan `cluster: true`, `clusterMaxZoom: 9`, `clusterRadius: 48` pada source insiden Mode Live ketika cakupan `Seluruh Indonesia` aktif.
   - Render lingkaran klaster bergradasi warna + label `cluster-count` yang jelas; klik pada klaster otomatis melakukan `map.easeTo()` ke `getClusterExpansionZoom`.
2. **Kotak Pencarian Lokal + FlyTo (`MapSearchBox.tsx`):**
   - Pencarian instan **100% lokal/luring** (0 API eksternal) yang mengindeks: 38 Provinsi & 514 Kab/Kota (`indonesiaGeocoder.ts`), 438+ Kalurahan DIY (`kalurahan.geojson`), 40+ Gunung Api aktif, 20 Aset AUM/RS PKU, serta judul insiden aktif.
   - Memilih hasil pencarian langsung memanggil `map.flyTo()` mulus dan membuka drawer jika yang dipilih adalah insiden.
3. **Filter Periode Waktu (`LIVE` / `6J` / `24J` / `7H` / `30H`):**
   - Tambahkan pil filter periode pada kontrol Live yang meneruskan `?period=LIVE|6H|24H|7D|30D` ke `/api/v1/live/incidents` (membaca arsip persisten `live_incidents` untuk `7D`/`30D`).
4. **Layer Poligon Sebaran Abu Vulkanik (Darwin VAAC):**
   - Tambahkan toggle layer `Sebaran Abu Vulkanik (VAAC)` yang merender poligon `observed` (merah-oranye transparan) dan opsi prakiraan `+6h` / `+12h` / `+18h` (garis putus-putus amber) di MapLibre, serta masukkan simbolnya ke `MapLegend.tsx`.
5. **Panel ISPU Terlipat & Cek Jarak GPS Relawan Opsional:**
   - Tambahkan tombol kecil **`ISPU`** di dekat `MapLegend` yang membuka kartu ringkas indeks kualitas udara + mini grafik `recharts` (`24J`/`7H`/`30H`) secara **mutually exclusive** dengan `MapLegend` dan panel kontrol layer.
   - Tambahkan tombol opsional **"Cek Lokasi Saya (GPS)"** yang menghitung jarak Haversine ($\text{km}$) dari posisi pengguna ke kejadian aktif terdekat dan menampilkan status keamanan radius secara aman (tidak error bila izin GPS ditolak atau pada browser headless).

### 2.4 Halaman Direktori & Transparansi Baru

Tambahkan tautan navigasi yang rapi (tetap menjaga 0 tautan mati di seluruh rute) untuk 4 halaman baru:

1. **Direktori Bencana (`/kejadian`):**
   - **4 Kartu KPI:** `Kejadian Aktif`, `Status Awas / Siaga`, `Menunggu Ground Check`, dan `Terkonfirmasi Lapangan / Otoritas`.
   - **Pencarian & Filter Multi-Dimensi:** kata kunci, 38 Provinsi, 12 Jenis Bahaya, Rentang Periode (`LIVE/24J/7H/30H`), Trust Tier (`T1/T2/T3`), Status Siklus Hidup, dan Status *Ground Check*.
   - **Tabel / Kartu Responsif:** mendukung *sorting* (terbaru, dampak terbesar, severitas), paginasi, **Ekspor CSV**, tombol **"Lihat Kronologi"** (`/kejadian/[id]`), dan tombol **"Pusatkan di Peta"** (`/?focusIncident=<id>`).
2. **Halaman Detail & Kronologi Kejadian (`/kejadian/[id]`):**
   - Menampilkan metadata lengkap (memisahkan kolom `Status Resmi Pemerintah` vs `Internal MDMC (usulan)`), pratinjau **ShakeMap BMKG** (untuk gempa), komponen `GroundCheckCard.tsx` (jika perlu konfirmasi), **Linimasa Kronologi Persisten** dari `live_incident_timeline` (`BMKG` → `Fusi Media` → `Ground Check` → `QRD`), serta panel **Panduan Evakuasi & Hotline Darurat** (`tel:112`, `tel:115`, `tel:117`, `tel:119`, dan checklist *Tas Siaga Bencana 72 Jam*).
3. **Direktori Gunung Api (`/gunung-api`):**
   - Menampilkan sorotan utama **Gunung Merapi (DIY–Jateng)** dan daftar gunung api aktif Indonesia (filter Level II–IV, pencarian nama/provinsi), radius bahaya kawah, status resmi PVMBG/MAGMA, serta riwayat buletin **Darwin VAAC** (termasuk tampilan teks mentah ICAO untuk audit).
4. **Dashboard Transparansi Sumber Data (`/sumber-data`):**
   - Menampilkan status kesehatan *real-time* seluruh **15+ sumber data MDIS** langsung dari `sourcesStatus` (`singleFlight.ts`): `ok` (hijau), `cached_304` (biru), `backoff` (kuning), `offline` (abu), beserta waktu sukses terakhir, kebijakan *Single-Flight/ETag*, dan pernyataan tegas pemisahan status resmi pemerintah vs. internal MDMC.

---

## 3. Kartu Kerja Eksekusi (`N18-1` s.d. `N18-4`)

Kerjakan berurutan mengikuti disiplin TDD (`RED -> GREEN -> REFACTOR`).

### `N18-1` — Persistensi DB Live (`live_incidents` & `live_incident_timeline`), 4 Sumber Otoritas Baru, & API ISPU
- **Implementasi:**
  - Tambahkan tabel `live_incidents` dan `live_incident_timeline` di `src/db/schema.ts`, jalankan `npm.cmd run db:push`, dan integrasikan *deterministic upsert* ke `src/lib/live/aggregator.ts` (khusus Mode Live, terisolasi dari `world_events`).
  - Buat adapter `bnpbGeoportalSource.ts`, `pvmbgVolcanoSource.ts`, `darwinVaacSource.ts`, lengkapi `shakemapUrl`/`feltReport` di `bmkgQuakeSource.ts`, dan buat endpoint `GET /api/v1/live/air-quality` (Open-Meteo Air Quality + cache 15 mnt + fallback luring).
- **Tes Wajib (`npm.cmd run test:unit` — `tests/unit/n18-sources-and-persistence.test.ts`):**
  1. **Anti-Bug BNPB:** Input 250 rumah terendam tanpa satuan `cm`/`m` menghasilkan `submergedHouses === 250` dan `waterLevelCm === null` (TIDAK pernah `2500`).
  2. **Anti-Bug VAAC:** Buletin `ADVISORY TERMINATED` / `noVaExpected: true` dipetakan ke `SELESAI_ARSIP`, bukan pin kritis aktif.
  3. **Anti-Bug Timestamp Gunung Api:** Katalog PVMBG memiliki `dataOrigin` jujur dan tidak menghasilkan timestamp sintetis.
  4. **Persistensi & Isolasi:** Upsert `live_incidents` menyimpan kronologi di `live_incident_timeline`, tidak menulis 1 baris pun ke `world_events`, dan membersihkan record uji di `afterAll`.
  5. **ISPU API:** Konversi PM2.5/PM10 ke kategori ISPU Indonesia berjalan akurat dan mengembalikan fallback aman saat luring.
- **Commit:** `feat(n18-1): persistent live incident archive, BNPB/PVMBG/VAAC/ShakeMap sources, and ISPU API`

### `N18-2` — Upgrade Peta Radar (`RadarCommandMap.tsx` & `HomeWorkspace.tsx`): Clustering, Search Lokal, Periode, VAAC, ISPU, & GPS
- **Implementasi:**
  - Aktifkan MapLibre native clustering (`cluster: true`) pada tampilan Nasional + `easeTo` saat klaster diklik.
  - Buat `MapSearchBox.tsx` (pencarian 100% lokal/luring + `flyTo`), bar Filter Periode (`LIVE/6J/24J/7H/30H`), layer poligon Abu Vulkanik VAAC (+ legenda di `MapLegend.tsx`), panel ISPU terlipat (mutually exclusive dengan legenda/kontrol), serta tombol cek jarak GPS Haversine opsional.
  - Tampilkan pratinjau **ShakeMap BMKG** di `IncidentCommandDrawer.tsx` untuk kejadian gempa bumi.
- **Tes Wajib (`npm.cmd run test:unit` — `tests/unit/n18-map-search-and-gps.test.ts`):**
  1. Indeks pencarian lokal menemukan `Glagaharjo`, `Gunung Merapi`, `Bener Meriah`, dan aset `RS PKU` tanpa memanggil jaringan eksternal.
  2. Fungsi jarak Haversine menghitung jarak akurat ($\pm 1\text{ km}$) dan menangani kondisi GPS ditolak secara aman.
  3. `tests/unit/no-apikey-maps.test.ts` tetap lulus 100%.
- **Commit:** `feat(n18-2): national map clustering, offline search flyTo, period filter, VAAC layer, ISPU panel, and GPS distance`

### `N18-3` — Halaman Direktori Bencana (`/kejadian`), Kronologi (`/kejadian/[id]`), `/gunung-api`, & `/sumber-data` ⛔
- **Implementasi:**
  - Bangun `/kejadian` (4 KPI, search, filter multi-dimensi, sort, paginasi, ekspor CSV, tombol *Pusatkan di Peta*).
  - Bangun `/kejadian/[id]` (detail lengkap, ShakeMap BMKG, `GroundCheckCard`, linimasa `live_incident_timeline`, panduan evakuasi + hotline `tel:112/115/117/119` + checklist Tas Siaga 72 Jam).
  - Bangun `/gunung-api` (profil Merapi + direktori Level II–IV + riwayat buletin VAAC) dan `/sumber-data` (dashboard kesehatan 15+ feed dari `sourcesStatus`).
  - Pastikan semua halaman mematuhi pemisahan tegas `Status Resmi` vs `Internal MDMC (usulan)` dan tetap 100% jalan saat luring.
- **Verifikasi:** Jalankan `npm.cmd run test:unit`, `npm.cmd run check:static`, dan `npm.cmd run build` hingga exit code `0`.
- **Commit:** `feat(n18-3): add /kejadian directory, /kejadian/[id] timeline, /gunung-api, and /sumber-data pages`
- **Gerbang ⛔:** Berhenti dan laporkan hasil build & unit test jika menjalankan bertahap, atau lanjut ke `N18-4`.

### `N18-4` — Pengujian E2E Playwright, Regresi Penuh `npm run verify`, & Update `PROGRESS.md`
- **Implementasi & Tes Playwright (`tests/e2e/n18-directory-and-radar.spec.ts`):**
  1. Buka `/kejadian`, uji 4 KPI tampil, lakukan pencarian & filter jenis bahaya/provinsi, klik satu kejadian ke `/kejadian/[id]`, pastikan linimasa kronologi & panduan evakuasi tampil tanpa console error.
  2. Buka `/` Mode Live cakupan Nasional, pastikan klaster peta, kotak pencarian lokal (`Merapi`), filter periode (`7H`/`30H`), dan panel ISPU (mutually exclusive dengan `MapLegend`) bekerja mulus.
  3. Buka `/gunung-api` dan `/sumber-data`, pastikan daftar gunung api (termasuk Merapi) dan status kesehatan feed tampil bersih tanpa error.
  4. Pastikan 0 baris data uji tertinggal di database setelah seluruh tes selesai.
- **Regresi Penuh:** Jalankan `npm.cmd run verify` (`check:static` + seluruh `test:unit` + `build` + seluruh `test:e2e`) hingga **exit code 0**, dan pastikan sidik jejak Simulasi tetap persis `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` dengan `fallbacks === 0`.
- **Perbarui `PROGRESS.md`:** Tambahkan seksi `Fase N18 (Adopsi Audit Disaster Radar ID, Persistensi Live, & Direktori Bencana)` dengan centang `N18-1`–`N18-4`, hash commit, dan total tes lulus.
- **Commit:** `feat(n18-4): e2e verification for Phase N18 directory, radar upgrades, and progress update`

---

## 4. Kriteria Terima Final Fase N18

1. Seluruh insiden Live tersimpan persisten di `live_incidents` & `live_incident_timeline` (mendukung filter `7H`/`30H` dan kronologi nyata) tanpa menyentuh `world_events` maupun mengubah sidik jejak Simulasi.
2. 4 sumber otoritas baru (BNPB Geoportal, PVMBG/MAGMA, Darwin VAAC, ShakeMap BMKG) dan API ISPU Open-Meteo terintegrasi dengan aman, bebas 4 bug situs referensi, dan tahan luring.
3. Peta Radar memiliki clustering nasional, pencarian lokal 100% luring, filter periode, layer abu vulkanik VAAC, panel ISPU anti-tumpang-tindih, dan cek jarak GPS opsional.
4. Halaman `/kejadian`, `/kejadian/[id]`, `/gunung-api`, dan `/sumber-data` berfungsi penuh dengan 0 tombol/tautan mati.
5. Seluruh tes lama (`219` unit + `33` E2E) dan seluruh tes baru Fase N18 lulus 100% melalui `npm.cmd run verify`.