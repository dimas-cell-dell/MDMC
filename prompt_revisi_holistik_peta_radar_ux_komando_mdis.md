# PROMPT REVISI FASE R-UX: Peta Radar Interaktif, Pusat Komando Terpadu, & 7 Skenario Dinamis MDIS

> **PANDUAN EKSEKUSI AGEN (ANTIGRAVITY IDE — WINDOWS):**
> - Baca `AGENTS.md` dan `PROGRESS.md` terlebih dahulu sebelum menyentuh satu baris kode pun.
> - Seluruh konstitusi di `AGENTS.md` tetap berlaku penuh: pagar teknis Windows (dilarang perintah shell Linux seperti `rm -rf`, `grep`, `export`; wajib `npm scripts`, `cross-env`, `path.join`, driver `@libsql/client`), disiplin **TDD** (`RED -> GREEN -> REFACTOR`), **Verification Before Completion**, serta 10 aturan domain mutlak MDMC (status internal MDMC tidak pernah mengaku status resmi BMKG/BNPB, larangan instruksi oleh lembaga HTTP 422, tanpa nama orang nyata, determinisme di Mode Simulasi).
> - **JANGAN merusak fitur dan tes lama:** Seluruh rute lama (`/siaga`, `/dampak`, `/kebutuhan`, `/kelas`, `/qrd`, `/tur`, dll.) tetap dipertahankan agar deep-link dan `Stage.tsx` pada Tur 20 Bab tetap berjalan tanpa regresi.
> - Kerjakan berurutan dari kartu **`RUX-1`** sampai **`RUX-4`**. Setiap kartu ditutup dengan tes lulus (`0 failed`) dan 1 `git commit`. Berhenti di gerbang `⛔` jika diminta, atau jalankan tuntas per 2 kartu agar konteks tetap bersih.

---

## 1. Masalah yang Diperbaiki & Tujuan Arsitektur Baru

Berdasarkan evaluasi langsung pada build `http://localhost:3000/`, terdapat lima masalah pengalaman pengguna dan fungsional yang wajib diselesaikan secara menyeluruh pada fase ini:

1. **Peta belum terasa seperti peta real berjenjang:** Peta sebelumnya masih terlalu polos. Peta harus menggunakan *basemap* real (jalan, nama kota, kontur, perairan) dengan **garis batas tegas 5 Kabupaten/Kota DIY** pada zoom jauh, lalu otomatis memunculkan **garis pembatas Kapanewon & Kalurahan** beserta labelnya saat pengguna melakukan *zoom in*.
2. **Belum ada lapisan radar cuaca & interaksi klik bencana yang menyatu:** Peta harus berfungsi seperti **peta radar cuaca kebencanaan interaktif**—pengguna melihat awan/curah hujan radar sekaligus tanda/zona bencana (misalnya banjir di sekitar Kali Code). Begitu tanda bencana diklik, detail perkiraan warga terdampak, luasan daerah terdampak ($\text{km}^2$), kebutuhan, kelas respons, hingga rute bantuan terdekat langsung muncul di tempat yang sama.
3. **Navigasi terlalu padat (16 tab dalam 2 baris) & terpecah-pecah:** Halaman *Siaga*, *Dampak*, *Kebutuhan*, *Kelas C/B/A*, dan *QRD* yang sebelumnya terpisah di navbar harus disatukan ke dalam **Beranda (`/`) sebagai Pusat Komando Peta Radar Interaktif**, sementara navbar dirampingkan menjadi 1 baris bersih. Selain itu, menu **`Tur 20 Bab`** **wajib hanya tampil saat Mode Simulasi aktif** (tersembunyi total di Mode Live).
4. **Pemisahan Live (Multi-Sumber via Wi-Fi) vs. Simulasi (Fiktif Terisolasi) belum kontras:**
   - Di **Mode Live** (saat terhubung Wi-Fi), sistem menarik dan menggabungkan sinyal bencana nyata dari multi-sumber: **BMKG**, **Radar Cuaca RainViewer**, **Scraping/RSS Berita Bencana Indonesia & DIY**, serta **Laporan Relawan & Pantauan Media Sosial/OSINT**.
   - Di **Mode Simulasi**, tampilan dan seluruh data harus **berubah total**—tidak boleh lagi menampilkan data BMKG/berita/radar asli, melainkan menampilkan katalog skenario bencana fiktif (banjir Kali Code & Opak, lahar dingin Merapi, badai/cuaca ekstrem, longsor Menoreh, gempa M5,9 Bantul, erupsi Merapi, kekeringan Gunungkidul).
5. **Bug pada tab Kebutuhan (7 profil bencana tidak mengubah angka dampak & wilayah):** Saat memilih kartu *Banjir*, *Lahar Dingin*, *Tanah Longsor*, *Gempa Bumi*, *Erupsi*, *Cuaca Ekstrem*, atau *Kekeringan*, angka `Jiwa Terdampak`, `Jumlah Kalurahan`, `Aliran/Koridor`, dan `Kabupaten Terdampak` sebelumnya tetap diam pada angka yang sama. Setiap jenis bencana wajib terikat ke preset skenario DIY yang berbeda secara geografis dan demografis sehingga seluruh angka dampak, kebutuhan, dan usulan kelas langsung berubah otomatis saat kartu diklik.

---

## 2. Spesifikasi Teknis Rinci

### 2.1 Peta Real + Batas Administratif Bertingkat (*Progressive Zoom*)

Komponen peta utama (`src/components/radar/RadarCommandMap.tsx`, menggantikan atau membungkus `MapDIY.tsx` di Beranda) dibangun dengan **MapLibre GL JS**:

1. **Basemap Real (Online Wi-Fi + Offline Fallback):**
   - Saat online, gunakan *raster tile* **Carto Voyager** beresolusi tinggi agar jalan, sungai, label kota (*Wates, Wonosari, Klaten, Muntilan, Yogyakarta*), dan kontur terlihat tajam seperti peta komersial tanpa memerlukan kunci API berbayar:
     - URL utama: `https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png`
     - Fallback tile #1 (jika Carto gagal): `https://tile.openstreetmap.org/{z}/{x}/{y}.png`
     - Fallback offline (jika tidak ada internet / `navigator.onLine === false` atau tile gagal dimuat): latar kanvas vektor bersih `#e8f4f8` + poligon daratan DIY lokal dari `data/region/diy/` + lencana status `"Peta Dasar Luring (Vektor Lokal)"`.
   - Atribusi wajib tampil rapi di pojok kanan bawah peta: `© OpenStreetMap contributors · © CARTO · Batas Wilayah DIY (HDX COD-AB / Simulasi)`.
   - Viewport awal Beranda: terpusat di DIY (`center: [110.3695, -7.8014]`, `zoom: 9.6`, `minZoom: 4.5`, `maxZoom: 17`), dengan tombol pintas `"Zoom Nasional"` (`zoom: 4.8`) dan `"Fokus DIY"` (`zoom: 9.8`).

2. **Layer Batas Wilayah Bertingkat (*Zoom-Dependent*):**
   Perkaya/pastikan berkas di `data/region/diy/` memuat tiga layer GeoJSON yang jelas (atau filter berdasarkan properti `admin_level` via skrip `scripts/enrich-diy-boundaries.ts`):
   - **Layer 1 — Batas Provinsi DIY (`diy-province-outline`):** Garis tepi luar DIY warna merah tegas `#dc2626`, `line-width: 2.5`, selalu terlihat pada `zoom <= 13`.
   - **Layer 2 — Batas 5 Kabupaten/Kota (`diy-kabupaten-line` & `diy-kabupaten-label`):**
     - Mencakup **Sleman, Bantul, Kota Yogyakarta, Kulon Progo, dan Gunungkidul**.
     - Selalu terlihat pada `zoom >= 7.5`. Gaya garis: `#1e293b` (slate gelap) dengan `line-width` interpolasi `1.5` (zoom 8) ke `2.5` (zoom 11) dan `line-dasharray: [3, 2]`.
     - Label nama kabupaten tampil jelas di centroid masing-masing dengan halo putih (`text-halo-color: #ffffff`, `text-halo-width: 2`), lalu memudar halus pada `zoom >= 13` agar tidak menabrak label kalurahan.
   - **Layer 3 — Batas Kapanewon & Kalurahan (`diy-kalurahan-line`, `diy-kalurahan-fill`, & `diy-kalurahan-label`):**
     - **Muncul otomatis saat zoom in (`zoom >= 11.5`)** menggunakan ekspresi interpolasi MapLibre:
       - `line-opacity`: `["interpolate", ["linear"], ["zoom"], 11.0, 0, 11.8, 0.75]`
       - `line-color`: `#475569`, `line-width: 1`
       - `text-opacity` (label nama kalurahan): `["interpolate", ["linear"], ["zoom"], 11.8, 0, 12.4, 1]`
     - Tambahkan interaksi `hover` pada poligon kalurahan saat `zoom >= 11.5` (menampilkan tooltip ringan nama Kalurahan, Kapanewon, Kabupaten, dan estimasi populasi simulasi).
     - Pastikan poligon kalurahan di koridor penting DIY (khususnya **Kali Code** di Kota Yogyakarta/Sleman seperti *Cokrodiningratan, Gowongan, Suryatmajan, Prawirodirjan, Brontokusuman, Sinduadi, Sariharjo*; **Kali Gendol/Boyong** di Cangkringan/Pakem/Ngaglik; **Kali Opak/Oyo** di Pundong/Imogiri/Kretek; **Perbukitan Menoreh** di Samigaluh/Kalibawang/Kokap; serta **Gunungkidul** seperti *Tepus, Rongkop, Panggang*) memiliki geometri dan koordinat yang akurat serta dapat diklik.

3. **Layer Sungai & Aset Muhammadiyah:**
   - Garis sungai utama DIY (`Kali Code`, `Kali Gendol`, `Kali Boyong`, `Kali Opak`, `Kali Oyo`, `Kali Progo`, `Kali Winongo`) dengan label nama sungai biru `#0284c7`.
   - Marker aset AUM/RS PKU/Posko (dapat di-toggle on/off dari kontrol layer peta).

---

### 2.2 Layer Radar Cuaca (Live RainViewer vs. Overlay Simulasi)

1. **Mode Live — Proxy Radar Cuaca (`GET /api/v1/live/radar`):**
   - Server mengambil metadata frame radar terbaru dari **RainViewer Public API**: `https://api.rainviewer.com/public/weather-maps.json` dengan *in-memory cache* 5 menit dan timeout 5 detik.
   - Format respons JSON:
     ```ts
     export interface LiveRadarResponse {
       status: 'live' | 'cached' | 'offline';
       fetchedAt: string;
       host: string; // mis. "https://tilecache.rainviewer.com"
       frames: Array<{
         time: number; // unix seconds
         labelWib: string; // mis. "12:10 WIB"
         kind: 'past' | 'nowcast';
         tileUrl: string; // "{host}{path}/256/{z}/{x}/{y}/2/1_1.png"
       }>;
     }
     ```
   - Di peta MapLibre (Mode Live), pasang layer raster radar di atas basemap dan di bawah marker bencana dengan opasitas default `0.55` (dapat diatur lewat slider) serta kontrol pemutar animasi (*Play/Pause* siklus 6 frame terakhir + nowcast, dengan indikator jam WIB).
   - Jika tidak ada internet / API RainViewer timeout, kembalikan `status: 'offline'` dengan `frames: []` (HTTP 200, **bukan** HTTP 500) dan tampilkan lencana kecil `"Radar Cuaca Luring"`.

2. **Mode Simulasi — Layer Radar & Zona Bahaya Fiktif:**
   - Saat `mode === 'simulation'`, **unmount total** layer tile RainViewer.
   - Ganti dengan layer GeoJSON simulasi (`sim-radar-cells` & `sim-hazard-zones`) yang memvisualisasikan:
     - Sel hujan/badai animasi (gradasi hijau → kuning → oranye → merah sesuai intensitas simulasi mm/jam) di lereng Merapi, koridor Kali Code, atau DAS Opak.
     - Poligon zona terdampak bencana (buffer banjir Kali Code, aliran lahar Kali Gendol, zona guncangan MMI Gempa Bantul, radius KRB III Merapi, atau area kekeringan Gunungkidul) berlabel `"ZONA SIMULASI · MODEL KONSEPTUAL"`.

---

### 2.3 Agregasi Multi-Sumber Mode Live vs. Isolasi Penuh Mode Simulasi

#### A. Global App Mode (`src/contexts/AppModeContext.tsx`)
Buat konteks tunggal `mode: 'live' | 'simulation'` yang:
- Disinkronkan ke `localStorage` dan mendukung override lewat query URL (`?mode=simulation` atau `?mode=live`).
- Mengubah identitas visual bilah atas secara tegas:
  - **Mode Live:** Header slate gelap profesional (`#0f172a`), indikator titik hijau berdenyut `"MODE LIVE · MULTI-SUMBER"`, indikator status koneksi (`Wi-Fi Terhubung` / `Cache Luring`).
  - **Mode Simulasi:** Banner/header beraksen amber/indigo tegas (`"MODE SIMULASI · DATA FIKTIF — DATA LIVE DINONAKTIFKAN"`), dilengkapi tombol pintas kembali ke Live dan kontrol jam virtual.
- **Aturan Isolasi Ketat:**
  - Ketika `mode === 'simulation'`, frontend **dilarang** memanggil `/api/v1/live/incidents` atau `/api/v1/live/radar`, dan tidak boleh ada satu pun kartu berita nyata atau gempa nyata BMKG yang tampil di peta maupun daftar insiden.
  - Ketika `mode === 'live'`, seluruh kejadian fiktif simulasi disembunyikan dari peta utama dan menu `Tur 20 Bab` disembunyikan dari navbar.

#### B. Multi-Sumber Mode Live (`GET /api/v1/live/incidents`)
Buat agregator server-side (`src/lib/live/aggregator.ts`) dengan cache 5 menit dan timeout paralel (`Promise.allSettled`, masing-masing maks 6 detik) yang menggabungkan **4 sumber nyata**:

1. **Sumber 1 — BMKG (`src/lib/live/bmkgSource.ts`):**
   - Ambil gempa terkini & gempa dirasakan dari `https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json` dan `gempadirasakan.json`.
   - Parse koordinat lintang/bujur menjadi `[lng, lat]`, magnitudo, kedalaman, wilayah, dan waktu kejadian. Beri tag `sourceType: 'BMKG'`, `officialStatus` terisi langsung dari teks resmi BMKG.

2. **Sumber 2 — Scraping/RSS Berita Bencana Indonesia & DIY (`src/lib/live/newsScraper.ts`):**
   - Ambil umpan XML/RSS publik menggunakan parser ringan (`fast-xml-parser` atau parser XML TypeScript murni):
     - Google News RSS (Bahasa Indonesia):
       - Query DIY: `https://news.google.com/rss/search?q=(banjir+OR+longsor+OR+gempa+OR+"angin+kencang"+OR+merapi+OR+lahar+OR+kekeringan)+(Yogyakarta+OR+Sleman+OR+Bantul+OR+"Kulon+Progo"+OR+Gunungkidul+OR+"Kali+Code")&hl=id&gl=ID&ceid=ID:id`
       - Query Nasional: `https://news.google.com/rss/search?q=(banjir+OR+gempa+OR+erupsi+OR+longsor)+Indonesia+BPBD+OR+BNPB&hl=id&gl=ID&ceid=ID:id`
     - Feed terbuka BNPB/Antara (bila tersedia; jika gagal/timeout langsung dilewati tanpa error).
   - **Ekstraksi & Geocoding (`src/lib/live/diyGeocoder.ts`):**
     - Klasifikasikan jenis bencana (`banjir | lahar_dingin | longsor | gempa | erupsi | cuaca_ekstrem | kekeringan`) lewat kamus kata kunci.
     - Cocokkan nama wilayah/sungai di judul & ringkasan berita terhadap kamus koordinat DIY (5 kabupaten, 78 kapanewon, 7 sungai utama seperti *Kali Code*, *Kali Opak*, *Merapi*) dan kota utama Indonesia agar berita langsung muncul sebagai pin di peta.
     - Deduplikasi berdasarkan judul yang dinormalisasi; simpan `sourceUrl`, `publisher`, dan `publishedAt`. Beri tag `sourceType: 'BERITA'` dan `verificationStatus: 'PERLU_VERIFIKASI'`.

3. **Sumber 3 — Laporan Relawan Lapangan (`field_reports` DB):**
   - Muat laporan relawan yang dikirim melalui halaman `/field` pada mode `live` (`mode = 'live'`). Beri tag `sourceType: 'RELAWAN'`.

4. **Sumber 4 — Sinyal Media Sosial / OSINT (`src/lib/live/osintSource.ts` & `POST /api/v1/live/osint`):**
   - Karena scraping langsung ke X/Instagram/TikTok tanpa API berbayar rentan diblokir, sediakan kanal **Pantauan Media Sosial / OSINT**:
     - Memuat laporan pantauan medsos yang diinput/diteruskan operator atau dari RSS publik komunitas kebencanaan, lengkap dengan kolom platform (`X/Twitter`, `Instagram`, `TikTok`, `WhatsApp Grup`), tautan postingan, teks ringkas, lokasi, dan status verifikasi (`BELUM_DIVERIFIKASI | TERVERIFIKASI | HOAKS`).
     - Sediakan tombol cepat **"+ Catat Sinyal Medsos/OSINT"** di panel samping Mode Live agar operator dapat memasukkan laporan viral di lapangan dan langsung memetakan koordinatnya.
   - **Kejujuran Estimasi Live:** Untuk insiden live dari berita/OSINT yang belum memiliki asesmen lapangan, sistem menjalankan estimasi awal berlabel eksplisit `"ESTIMASI AWAL (INDRAJA/BERITA) — PERLU KAJI CEPAT RELAWAN"`.

#### C. Skema Insiden Terpadu (`IncidentRecord`)
Baik `/api/v1/live/incidents` maupun `/api/v1/sim/incidents` wajib mengembalikan struktur data yang seragam agar Peta Radar dan Command Drawer bekerja identik:

```ts
export type HazardType =
  | 'banjir'
  | 'lahar_dingin'
  | 'longsor'
  | 'gempa'
  | 'erupsi'
  | 'cuaca_ekstrem'
  | 'kekeringan';

export interface IncidentRecord {
  id: string;
  mode: 'live' | 'simulation';
  title: string;
  hazard: HazardType;
  severity: 'waspada' | 'siaga' | 'awas'; // warna resmi BMKG (internal MDMC)
  officialStatus: string | null; // terpisah, hanya dari BMKG/BPBD resmi atau input manusia
  sourceType: 'BMKG' | 'BERITA' | 'RELAWAN' | 'OSINT' | 'SIMULASI';
  sourceName: string;
  sourceUrl?: string;
  verificationStatus: 'TERVERIFIKASI' | 'PERLU_VERIFIKASI' | 'SIMULASI';
  occurredAt: string;
  coordinates: [number, number]; // [lng, lat]
  polygonGeoJson: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>;
  kabupatenCodes: string[];
  kabupatenNames: string[];
  kalurahanNames: string[];
  kalurahanCount: number;
  areaKm2: number;
  corridorKm: number;
  affected: number;
  affectedLow: number;
  affectedHigh: number;
  displaced: number;
  vulnerable: {
    lansia: number;
    balita: number;
    ibuHamil: number;
    disabilitas: number;
  };
  summary: string;
}
```

---

### 2.4 Beranda (`/`) sebagai Pusat Komando Peta Radar Interaktif

Beranda (`/`) dirancang ulang menjadi **layout full-viewport (`h-[calc(100vh-56px)]`) berbasis peta** dengan tata letak bersih bergaya dashboard radar kebencanaan:

1. **Kanvas Peta Penuh (100% area utama):**
   - Menampilkan pin interaktif berkedip (*pulsing marker*) + poligon zona terdampak berwarna sesuai tingkat bahaya/siaga untuk setiap insiden aktif.
   - Contoh di Mode Simulasi: tersedia langsung pin **Banjir Kali Code (Kota Yogyakarta & Sleman)**, **Lahar Dingin Kali Gendol/Boyong (Sleman)**, **Banjir Kali Opak (Bantul)**, **Tanah Longsor Menoreh (Kulon Progo)**, **Gempa M5,9 Sesar Opak**, **Erupsi Merapi KRB III**, **Cuaca Ekstrem DIY**, dan **Kekeringan Gunungkidul**.

2. **Kontrol Mengambang Ringkas di Atas Peta:**
   - **Pojok Kiri Atas — Panel Kontrol Layer & Filter:**
     - Toggle sakelar: `Radar Cuaca`, `Batas Kabupaten`, `Batas Kalurahan (Auto Zoom)`, `Sungai DIY`, `Aset AUM & RS PKU`.
     - Filter cepat jenis sumber (`Semua`, `BMKG`, `Berita`, `Relawan/OSINT` di Mode Live) atau **Pemilih 7 Skenario Bencana** (di Mode Simulasi).
     - Tombol zoom cepat: `Fokus DIY` dan `Nasional`.
   - **Pojok Kiri Bawah — Daftar Kejadian Aktif (Collapsible):**
     - Kartu ringkas daftar insiden aktif (maks tinggi 240 px, bisa diciutkan). Mengklik kartu langsung melakukan `map.flyTo()` ke lokasi bencana dan membuka Command Drawer di kanan.
   - **Tengah Bawah — Bar Animasi Radar / Jam Dunia:**
     - Di Mode Live: tombol Play/Pause animasi frame radar RainViewer + indikator waktu frame (WIB) + slider opasitas radar.
     - Di Mode Simulasi: jam virtual simulasi + tombol sinkron ke timeline 7 Desember 2026.

3. **Panel Samping Kanan — *Command Drawer* Terpadu (Lebar `420px–480px`, Slide-over):**
   Begitu pengguna mengklik tanda/poligon bencana di peta (misalnya **Banjir Kali Code**), drawer terbuka mulus di sisi kanan peta (tanpa memindahkan halaman) dan menyatukan seluruh analisis inti dalam **4 sub-tab**:

   - **Header Drawer:**
     - Judul kejadian, lencana jenis bencana, lencana sumber (`BMKG` / `Berita` / `Relawan` / `SIMULASI`), waktu kejadian.
     - Baris dua kolom sejajar: **`Status Resmi (BMKG/BPBD)`** di kiri vs. **`Siaga / Kelas Internal MDMC (usulan)`** di kanan (mematuhi Aturan 1 `AGENTS.md`).
   - **Tab 1 — Dampak & Sumber:**
     - Grid metrik utama: **Perkiraan Jiwa Terdampak** (lengkap rentang `±15%`), **Estimasi Pengungsi**, **Luasan Terdampak ($\text{km}^2$)**, dan **Jumlah Kalurahan Terdampak**.
     - Rincian **Kelompok Rentan** (Lansia, Balita, Ibu Hamil, Disabilitas).
     - Daftar **Kalurahan & Kabupaten Terdampak** (klik nama kalurahan untuk zoom lebih dekat ke batas kalurahannya).
     - Kartu **Bukti & Sumber Data** (tautan berita asli jika dari RSS, parameter gempa jika dari BMKG, atau keterangan model konseptual jika Simulasi).
   - **Tab 2 — Kebutuhan:**
     - Langsung memanggil mesin `needsProfile.ts` menggunakan parameter kejadian yang sedang diklik.
     - Menampilkan 3 pil tampilan: **10 Kompetensi Relawan**, **4 SPM (Sphere 2018)**, dan **Fasilitas (Poskor/Posyan/Dapur Umum/Poskes)**.
     - Setiap baris menampilkan `Dibutuhkan`, `Tersedia`, `Kekurangan`, penanda kapasitas `unknown` bila ada, dan tombol **"Rumus"** yang membuka ekspansi rumus lengkap dengan angka terisi.
   - **Tab 3 — Kelas C/B/A:**
     - Menampilkan hasil evaluasi `responseClass.ts` (`PANTAU / C / B / A`), skala (`Daerah / Wilayah / Nasional`), bar visual **Rasio Kecukupan Sumber Daya Daerah & Wilayah**, serta alasan dalam bahasa awam.
     - Memasang komponen **`<DasarAturan />`** (kutipan Pedoman 2019 / Qaidah UPP) dan tombol aksi persetujuan sesuai peran aktif di Role Switcher (menegakkan RBAC backend), plus tombol cepat **"Simulasi What-If Kelas A"**.
   - **Tab 4 — QRD & Rute:**
     - Langsung menjalankan `qrd.ts` terhadap koordinat insiden terpilih untuk menampilkan 5 unit Muhammadiyah terdekat (MDMC PDM, RS PKU, AUM, ortom) terurut berdasarkan estimasi waktu tempuh (menit) dan jarak (km).
     - Panel **"Mengapa unit ini?"** + tombol **"Tampilkan Rute di Peta"** yang menggambar garis rute pengerahan bantuan (`qrd-routes-layer`) langsung dari lokasi unit menuju pin bencana di atas peta, serta tombol buat draf Surat Tugas.

---

### 2.5 Penyederhanaan Bilah Navigasi & Menu Kondisional `Tur 20 Bab`

Rampingkan bilah navigasi dari 16 tab (2 baris) menjadi **1 baris bersih, elegan, dan terstruktur**:

| # | Menu Navbar | Tipe | Tujuan Rute | Keterangan Visibilitas |
|---|---|---|---|---|
| 1 | **Peta Radar** | Link langsung | `/` | Selalu tampil (Beranda Komando) |
| 2 | **Tata Kelola** | Dropdown | Pustaka Aturan (`/aturan`), Dua Jalur (`/jalur`), Posko & Draf (`/posko`) | Selalu tampil |
| 3 | **Lapangan** | Dropdown | Laporan Relawan (`/field`), Asesmen I–X (`/asesmen`), Radio & Sinyal Putus (`/qrd`) | Selalu tampil |
| 4 | **Laporan & Dana** | Dropdown | SITREP A–L (`/sitrep`), Lazismu (`/lazismu`), MEAL & Hoaks (`/meal`) | Selalu tampil |
| 5 | **Kesiapan Pilot** | Link langsung | `/kesiapan-pilot` *(sesuaikan dengan rute eksisting di kode)* | Selalu tampil |
| 6 | **Tur 20 Bab** | Link beraksen khusus | `/tur` | **HANYA TAMPIL SAAT `mode === 'simulation'`** |

**Aturan Navigasi Wajib:**
- Saat pengguna berada di **Mode Live**, item **`Tur 20 Bab`** **tidak boleh dirender** di DOM navbar (bukan sekadar disabled).
- Jika pengguna mengakses URL `/tur` atau `/tur/[bab]` secara langsung ketika `mode === 'live'`, tampilkan kartu transisi ringkas: *"Tur 20 Bab hanya tersedia pada Mode Simulasi (data fiktif)"* dengan tombol 1-klik **"Aktifkan Mode Simulasi & Mulai Tur"** (atau otomatis beralih ke `simulation` jika URL membawa `?autoplay=1` / `?tourStage=1` agar tes Playwright lama tetap hijau).
- Di sebelah kanan navbar, tempatkan komponen kendali ringkas: **Sakelar `Live ↔ Simulasi`** dan **Role Switcher**.
- Rute lama (`/siaga`, `/dampak`, `/kebutuhan`, `/kelas`) **tidak dihapus**—tambahkan tautan kecil *"Buka Tampilan Penuh"* di dalam tab Command Drawer bila pengguna ingin membuka kalkulator penuhnya, dan pertahankan rute tersebut agar seluruh 20 bab di `Stage.tsx` tetap lulus tes.

---

### 2.6 Perbaikan Dinamis 7 Profil Bencana (`src/lib/engines/hazardPresets.ts`)

Untuk memperbaiki bug di halaman `/kebutuhan` (di mana semua kartu bencana menampilkan angka dampak dan wilayah yang identik) sekaligus menyuplai data bagi 7 skenario simulasi di Peta Radar Beranda, buat modul sumber tunggal **`src/lib/engines/hazardPresets.ts`** dengan 7 skenario realistis DIY yang saling berbeda:

| Jenis Bencana | Nama Skenario DIY | Kabupaten Terdampak | Jml Kalurahan | Contoh Kalurahan | Jiwa Terdampak | Luas ($\text{km}^2$) | Koridor (km) | Parameter Khusus |
|---|---|---|---|---|---|---|---|---|
| `banjir` | Banjir Luapan Kali Code & Opak | Kota Yogyakarta, Sleman, Bantul | `7` | Cokrodiningratan, Gowongan, Prawirodirjan, Sinduadi, Srihardono, Imogiri, Jetis | `4.850` | `6,4` | `14,2` | Ruas jalan putus: `3` |
| `lahar_dingin` | Lahar Dingin Kali Gendol & Boyong | Sleman | `5` | Glagaharjo, Kepuharjo, Umbulharjo, Argomulyo, Hargobinangun | `2.450` | `3,2` | `10,6` | Endapan pasir jembatan |
| `longsor` | Tanah Longsor Perbukitan Menoreh & Imogiri | Kulon Progo, Bantul | `4` | Samigaluh, Kalibawang, Kokap, Selopamioro | `920` | `1,8` | `3,5` | Titik longsoran: `6` |
| `gempa` | Gempa Bumi M5,9 Sesar Opak | Bantul, Kota Yogyakarta, Sleman, Gunungkidul | `18` | Pundong, Kretek, Pleret, Jetis, Umbulharjo, Patuk, dll. | `16.400` | `42,0` | `0` | MMI `VII`, Rumah rusak berat: `450` |
| `erupsi` | Erupsi Gunung Merapi (KRB III) | Sleman | `6` | Glagaharjo, Kepuharjo, Umbulharjo, Purwobinangun, Girikerto, Wonokerto | `8.200` | `18,5` | `12,0` | Zona evakuasi KRB III |
| `cuaca_ekstrem` | Badai & Angin Kencang Lintas DIY | Kota Yogyakarta, Sleman, Bantul | `9` | Gondokusuman, Depok, Mlati, Kasihan, Sewon, Banguntapan, dll. | `3.100` | `11,0` | `8,0` | Pohon tumbang & atap rusak |
| `kekeringan` | Kekeringan Ekstrem Karst Selatan | Gunungkidul, Kulon Progo | `12` | Tepus, Rongkop, Panggang, Purwosari, Girisubo, Samigaluh, dll. | `14.500` | `65,0` | `0` | Krisis air bersih (`displaced = 0`, fokus dropping air & tangki) |

**Perilaku Wajib di Halaman `/kebutuhan`:**
1. Mengklik salah satu dari 7 kartu jenis bencana **seketika memperbarui seluruh state input** (`Jiwa Terdampak`, `Jumlah Kalurahan`, `Luas Area`, `Aliran/Koridor`, `Kabupaten Terdampak`, serta parameter khusus seperti MMI/rumah rusak) **dan otomatis menghitung ulang** seluruh tabel kebutuhan (10 Kompetensi, 4 SPM, Fasilitas) tanpa memaksa pengguna menekan tombol "Hitung Ulang".
2. Tampilkan kotak ringkasan **"Skenario Aktif"** di atas form yang menyebut lokasi, daftar kalurahan terdampak, luas $\text{km}^2$, dan estimasi pengungsi hasil rumus profil bencana tersebut (sehingga perbedaan antar bencana langsung tampak mencolok di mata pengguna).
3. Pengguna tetap dapat mengubah angka input secara manual setelah memilih preset (tombol `"Hitung Ulang"` tetap ada untuk edit manual, plus tombol `"Reset ke Preset Bencana"`).
4. Tombol `"Preset 09:00 Sleman (Lahar)"`, `"Preset 13:30 Bantul (Banjir Opak)"`, dan `"Sinkron Jam Dunia"` tetap berfungsi normal.

---

## 3. Kartu Kerja Eksekusi (`RUX-1` s.d. `RUX-4`)

Kerjakan secara berurutan mengikuti siklus TDD. Setiap kartu wajib diakhiri verifikasi nyata (`0 failed`) dan 1 `git commit`.

### `RUX-1` — Konteks Mode Live/Simulasi, Basemap Real, Batas Progressive Zoom, & Radar Cuaca
- **Implementasi:**
  - Buat `src/contexts/AppModeContext.tsx` (`live | simulation`) dengan visual header yang kontras dan isolasi data ketat.
  - Buat/perkaya `scripts/enrich-diy-boundaries.ts` agar `data/region/diy/` memiliki layer terpisah untuk Provinsi DIY, 5 Kabupaten/Kota, dan Kalurahan koridor penting + 7 sungai utama DIY (termasuk **Kali Code**).
  - Buat `GET /api/v1/live/radar` (proxy RainViewer API + cache 5 menit + fallback luring HTTP 200).
  - Bangun `src/components/radar/RadarCommandMap.tsx` dengan MapLibre GL: basemap Carto Voyager + fallback OSM/vektor offline, garis batas 5 kabupaten tegas, layer batas & label kalurahan yang muncul otomatis saat `zoom >= 11.5`, overlay radar hujan (Live RainViewer dengan Play/Pause + slider opasitas; Simulasi dengan sel hujan/zona bahaya fiktif).
- **Tes Wajib (`npm run test:unit`):**
  - `tests/unit/live-radar.test.ts`: mengembalikan frame terstruktur saat online dan fallback `status: 'offline'` HTTP 200 saat fetch gagal.
  - `tests/unit/diy-boundaries.test.ts`: memverifikasi data GeoJSON memuat 5 kabupaten/kota DIY, layer kalurahan (termasuk koridor Kali Code), dan 7 sungai utama.
- **Commit:** `feat(rux-1): real basemap, progressive kabupaten-kalurahan zoom, radar overlay, and mode isolation`

### `RUX-2` — Multi-Sumber Live Aggregator & 7 Preset Bencana Dinamis
- **Implementasi:**
  - Buat `src/lib/live/diyGeocoder.ts`, `src/lib/live/newsScraper.ts` (RSS Google News Indonesia/DIY + deduplikasi + klasifikasi jenis bencana), `src/lib/live/osintSource.ts`, dan endpoint `GET /api/v1/live/incidents` serta `POST /api/v1/live/osint`.
  - Buat `src/lib/engines/hazardPresets.ts` berisi 7 preset skenario DIY yang berbeda secara geografis dan demografis, serta endpoint `GET /api/v1/sim/incidents`.
  - Refactor halaman `/kebutuhan` agar klik pada setiap kartu dari 7 jenis bencana otomatis memperbarui `Jiwa Terdampak`, `Jumlah Kalurahan`, `Luas km²`, `Aliran/Koridor`, `Kabupaten Terdampak`, dan langsung menghitung ulang kebutuhan + menampilkan kotak ringkasan skenario aktif.
- **Tes Wajib (`npm run test:unit`):**
  - `tests/unit/live-incidents.test.ts`: agregator menggabungkan BMKG + RSS berita + laporan relawan/OSINT, melakukan geocoding mention *"Kali Code"* ke koordinat Yogyakarta, dan tetap mengembalikan HTTP 200 saat RSS/BMKG offline.
  - `tests/unit/hazard-presets.test.ts`: memastikan ke-7 jenis bencana menghasilkan nilai `affected`, `kalurahanCount`, `areaKm2`, `kabupatenCodes`, dan hasil `needsProfile` yang saling berbeda (mis. `banjir` punya perahu karet, `lahar_dingin` punya alat berat, `kekeringan` punya `displaced === 0` dan kebutuhan air bersih besar).
- **Commit:** `feat(rux-2): multi-source live aggregator and distinct 7-hazard presets`

### `RUX-3` — Pusat Komando Beranda Terpadu (`/`) & Penyederhanaan Navbar ⛔
- **Implementasi:**
  - Refactor Beranda (`src/app/page.tsx`) menjadi **Pusat Komando Peta Radar Interaktif** full-viewport:
    - Peta Radar penuh + kontrol layer + daftar insiden aktif + bar timeline radar/simulasi.
    - **Command Drawer Slide-Over** saat pin/zona bencana diklik, memuat 4 sub-tab menyatu: **(1) Dampak & Sumber**, **(2) Kebutuhan** (10 kompetensi, 4 SPM, fasilitas + tombol Rumus), **(3) Kelas C/B/A** (rasio kecukupan + `<DasarAturan />` + tombol persetujuan RBAC), dan **(4) QRD & Rute** (daftar unit terdekat + tombol **"Tampilkan Rute di Peta"** yang menggambar garis rute di MapLibre).
    - Di Mode Live, tambahkan tombol cepat `"+ Catat Sinyal Medsos/OSINT"`.
    - Di Mode Simulasi, pastikan pin **Banjir Kali Code** beserta 6 skenario bencana fiktif lainnya langsung terlihat dan interaktif di peta.
  - Refactor Navbar (`src/components/Navbar.tsx` / shell utama) menjadi 1 baris bersih: `Peta Radar`, dropdown `Tata Kelola`, dropdown `Lapangan`, dropdown `Laporan & Dana`, `Kesiapan Pilot`, dan **`Tur 20 Bab` yang HANYA dirender saat `mode === 'simulation'`**.
  - Pastikan rute `/tur` menangani akses langsung dari Mode Live secara ramah (menawarkan/mengaktifkan Mode Simulasi) tanpa mematahkan `Stage.tsx`.
- **Verifikasi:** Jalankan `npm run test:unit`, `npm run check:static`, dan `npm run build` hingga exit code `0`.
- **Commit:** `feat(rux-3): unified radar command center on home and streamlined conditional navbar`
- **Gerbang ⛔:** Jika menjalankan bertahap, berhenti di sini atau lanjutkan ke `RUX-4` jika konteks masih lega.

### `RUX-4` — Pengujian E2E Playwright, Regresi Tur 20 Bab, & Update `PROGRESS.md`
- **Implementasi & Tes Playwright (`tests/e2e/radar-ux.spec.ts`):**
  1. **Beranda Peta Real & Batas Bertingkat:** Buka `/`, pastikan kanvas MapLibre dirender tanpa console error dan layer batas kabupaten & kalurahan terdaftar di style peta.
  2. **Isolasi Mode Live vs. Simulasi & Visibilitas `Tur 20 Bab`:**
     - Pada Mode Live, pastikan teks/link **`Tur 20 Bab`** **TIDAK ada** di navbar (`count === 0`).
     - Klik sakelar ke **Mode Simulasi**, pastikan banner `MODE SIMULASI` muncul, link **`Tur 20 Bab`** muncul di navbar, dan daftar insiden berganti ke skenario fiktif (termasuk *Banjir Kali Code*).
  3. **Klik Bencana di Peta → Command Drawer 4 Tab:**
     - Di Mode Simulasi Beranda, klik insiden *Banjir Kali Code* (dari peta atau daftar insiden), pastikan Command Drawer terbuka dan ke-4 tab (*Dampak & Sumber*, *Kebutuhan*, *Kelas C/B/A*, *QRD & Rute*) menampilkan angka valid non-kosong serta tombol *"Tampilkan Rute di Peta"* bekerja tanpa error.
  4. **Dinamika 7 Profil Bencana di `/kebutuhan`:**
     - Buka `/kebutuhan`, klik kartu `Banjir`, catat nilai input `Jiwa Terdampak` dan `Jumlah Kalurahan`; lalu klik `Gempa Bumi` dan `Kekeringan`, pastikan angka `Jiwa Terdampak`, `Jumlah Kalurahan`, dan hasil kebutuhan **benar-benar berubah** pada setiap klik.
- **Regresi Penuh:** Jalankan `npm run verify` (`check:static` + `test:unit` + `build` + seluruh `test:e2e` termasuk `tur-*.spec.ts`) hingga **exit code 0**.
- **Perbarui `PROGRESS.md`:** Tambahkan seksi `Fase R-UX (Peta Radar & UX Komando Terpadu)` beserta daftar centang `RUX-1` s.d. `RUX-4`, hash commit, dan jumlah tes lulus.
- **Commit:** `feat(rux-4): e2e radar UX verification and progress update`

---

## 4. Kriteria Terima Fase R-UX

1. Beranda (`/`) langsung menampilkan peta real berdetail jalan & label kota, garis batas 5 kabupaten DIY tegas, dan garis batas kalurahan yang muncul otomatis saat di-zoom in (`zoom >= 11.5`).
2. Layer radar cuaca bekerja di Mode Live (RainViewer via proxy, aman saat offline) dan berganti ke layer simulasi fiktif saat Mode Simulasi aktif.
3. Mode Live menggabungkan BMKG, berita RSS, laporan relawan, dan sinyal OSINT; Mode Simulasi terisolasi penuh tanpa mencampur data live.
4. Klik pin bencana di Beranda (mis. Banjir Kali Code) langsung membuka Command Drawer berisi Dampak, Kebutuhan, Kelas C/B/A, dan QRD + gambar rute di peta—tanpa harus bolak-balik antar halaman terpisah.
5. Navbar bersih dalam 1 baris, dan menu `Tur 20 Bab` **hanya tampil di Mode Simulasi**.
6. Mengklik masing-masing dari 7 jenis bencana di `/kebutuhan` langsung mengubah lokasi, jumlah kalurahan, luas $\text{km}^2$, jiwa terdampak, dan hasil kalkulasi kebutuhan secara nyata.
7. Seluruh tes lama (termasuk Tur 20 Bab) dan tes baru lulus 100% lewat `npm run verify`.