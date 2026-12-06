# PROMPT FASE N12: Matriks Operasional 12 Bencana Indonesia & Agregator Multi-Sumber 3 Lapis Kepercayaan

> **PANDUAN EKSEKUSI AGEN (ANTIGRAVITY IDE — WINDOWS):**
> - Baca `AGENTS.md` dan `PROGRESS.md` terlebih dahulu sebelum menulis kode.
> - Patuhi seluruh konstitusi di `AGENTS.md`: pagar teknis Windows (dilarang perintah shell Linux seperti `rm -rf`, `grep`, `export`; wajib `npm scripts`, `cross-env`, `path.join`, driver `@libsql/client`), disiplin **TDD** (`RED -> GREEN -> REFACTOR`), **Verification Before Completion**, serta 10 aturan domain mutlak MDMC.
> - **Zero Regression:** Seluruh rute, mesin simulasi 7 Desember DIY (`seed=2026`), Tur 20 Bab, dan tes dari `S-00`–`S-12` serta `RUX-1`–`RUX-4` **wajib tetap lulus**.
> - Kerjakan berurutan dari kartu **`N12-1`** sampai **`N12-4`**. Setiap kartu ditutup dengan tes lulus (`0 failed`) dan 1 `git commit`.

---

## 1. Tujuan & Gambaran Besar Fase N12

Fase ini meningkatkan kapabilitas MDIS dari 7 jenis bahaya lokal menjadi **12 jenis bencana alam Indonesia yang selaras dengan standar nasional InaRISK BNPB**, sekaligus memperkuat **Mode Pantau Live** dengan mesin agregasi multi-sumber yang tahan banting, bebas hoaks, dan memiliki sistem penilaian akurasi **3 Lapis Kepercayaan (*Trust Tier*)**:

1. **Ekspansi Katalog Bencana (7 → 12 Jenis Bencana Indonesia):** Menambahkan 5 bencana krusial untuk pesisir selatan DIY dan skala nasional: **Tsunami**, **Banjir Bandang**, **Likuifaksi**, **Gelombang Ekstrem & Abrasi**, serta **Kebakaran Hutan & Lahan (Karhutla) / Kabut Asap**.
2. **Matriks Parameter Operasional MDMC:** Setiap dari 12 bencana memiliki rumus kebutuhan relawan (10 kompetensi), 4 SPM (Sphere 2018), peralatan khusus (perahu karet, alat berat, *water cannon*/pompa karhutla, masker N95, *early warning* tsunami), tenaga medis, serta preset skenario geografis yang saling berbeda.
3. **Agregator Multi-Sumber 3-Tier (Mode Live):** Menggabungkan API resmi otoritas (BMKG JSON/CAP, USGS GeoJSON), jaringan kemanusiaan & RSS media kredibel (ANTARA, ANTARA Yogyakarta, CNN Indonesia, Google News RSS, ReliefWeb, GDACS), serta laporan relawan/OSINT dengan **skoring verifikasi otomatis (Tier 1, Tier 2, Tier 3)** dan **geocoding wilayah Indonesia + DIY**.

---

## 2. Matriks Parameter Operasional MDMC — 12 Jenis Bencana Indonesia

Perluas tipe `HazardType` di seluruh codebase (`src/lib/engines/needsProfile.ts`, `src/lib/engines/hazardPresets.ts`, dan skema terkait) menjadi 12 nilai:

```ts
export type HazardType =
  | 'banjir'
  | 'banjir_bandang'
  | 'lahar_dingin'
  | 'longsor'
  | 'gempa'
  | 'tsunami'
  | 'likuifaksi'
  | 'erupsi'
  | 'cuaca_ekstrem'
  | 'gelombang_ekstrem'
  | 'kekeringan'
  | 'karhutla';
```

### 2.1 Tabel Matriks Rumus & Parameter (Parameter Demo — Perlu SK, kecuali 3 Standar Sphere 2018)

| Hazard ID | Label Bencana | `displaced_rate` | `injury_rate` | Relawan Umum | SAR / Khusus | Peralatan Utama | Dokter / Perawat | Ambulans | Hari Operasi | Sumber Sensor / Berita Utama |
|---|---|---|---|---|---|---|---|---|---|---|
| `banjir` | Banjir Sungai & Genangan | `0.142` | `0.002` | `1 / 10` pengungsi | `perahu * 3` | Perahu karet (`pengungsi / 150`), pompa air | `1/120` · `1/50` pengungsi | `terdampak / 1500` (min 1) | 3 | BMKG Nowcast, BPBD, ANTARA, PetaBencana |
| `banjir_bandang` | Banjir Bandang | `0.45` | `0.015` | `1 / 8` pengungsi | `18` / titik | Alat berat (`1 / 2` titik), perahu karet (`pengungsi / 250`), gergaji mesin | `luka / 25` · `luka / 10` | `luka / 8` (min 2) | 7 | BMKG Nowcast, BNPB, ANTARA, Google News RSS |
| `lahar_dingin` | Banjir Lahar Dingin | `0.30` | `0.004` | `1 / 10` pengungsi | `12` / titik | Alat berat (`1 / 2 km` aliran), masker abu | `pengungsi/120 + luka/50` · `pengungsi/50` | `luka / 10` (min 2) | 7 | BPPTKG, MAGMA, BPBD DIY, ANTARA Jogja |
| `longsor` | Tanah Longsor | `0.50` | `0.020` | `1 / 8` pengungsi | `20` / titik | Alat berat (`1 / lokasi`), *extrication kit* | `luka / 20` · `luka / 8` | `luka / 5` (min 2) | 5 | MAGMA Gerakan Tanah, BMKG, BPBD, ANTARA |
| `gempa` | Gempa Bumi Tektonik | `f(MMI)` (0.15–0.60) | `0.010` (MMI VII) | `1 / 10` pengungsi | `15 / 1000` rumah rusak | Alat berat (`1 / 500` rumah rusak), tenda keluarga, *trauma kit* | `luka / 30` · `luka / 10` | `luka / 10` (min 2) | 14 | BMKG `autogempa`, USGS GeoJSON, GDACS |
| `tsunami` | Tsunami | `0.85` | `0.035` | `1 / 6` pengungsi | `25` / sektor pesisir | Perahu karet (`pengungsi / 120`), alat berat (`1 / 3 km` pantai), kantong jenazah, *mobile clinic* | `luka / 20` · `luka / 8` | `luka / 6` (min 4) | 21 | BMKG TEWS, USGS, GDACS, ReliefWeb |
| `likuifaksi` | Likuifaksi Tanah | `0.80` | `0.025` | `1 / 8` pengungsi | `20` / sektor | Alat berat (`1 / lokasi`), jembatan darurat, *rescue tripod* | `luka / 25` · `luka / 10` | `luka / 8` (min 3) | 21 | BMKG, Badan Geologi/PVMBG, BNPB, ANTARA |
| `erupsi` | Erupsi Gunung Api | `0.90` (KRB) | `0.003` | `1 / 12` pengungsi | `10` / sektor | Masker N95 (`terdampak * 2`), truk tangki air, kacamata pelindung | `pengungsi / 100` · `pengungsi / 40` | `pengungsi / 1000` (min 2) | 30 | MAGMA Indonesia, BPPTKG, BMKG, ANTARA |
| `cuaca_ekstrem` | Cuaca Ekstrem / Puting Beliung / Siklon | `0.05` | `0.001` | `1 / 20` pengungsi | `4` / titik | Gergaji mesin (`1 / 2` kalurahan), terpal atap darurat | `pengungsi / 200` · `pengungsi / 100` | `1 / kabupaten` | 2 | BMKG CAP Nowcast, RainViewer, GDACS, ANTARA |
| `gelombang_ekstrem` | Gelombang Ekstrem & Abrasi | `0.10` | `0.002` | `1 / 15` pengungsi | `8` / sektor pantai | Perahu penyelamat (`2 / sektor`), karung pasir/geobag | `pengungsi / 150` · `pengungsi / 60` | `1 / kabupaten` | 4 | BMKG Maritim, BPBD DIY, ANTARA Jogja |
| `kekeringan` | Kekeringan Ekstrem | `0` | `0` | `1 / 200` terdampak | `0` | Truk tangki air 5.000 L (`ceil(terdampak * 15 / 5000)` trip/hari), tandon portabel | `0` · `0` | `0` | 30 | BMKG Iklim, BPBD DIY, ANTARA, Google News RSS |
| `karhutla` | Karhutla & Kabut Asap | `0.08` | `0.005` (ISPA) | `1 / 50` terdampak | `12` (tim pemadam & *mopping up*) | Masker N95 (`terdampak * 2`), pompa pemadam portabel, *oxygen concentrator* (ISPA) | `terdampak / 500` · `terdampak / 200` | `1 / kabupaten` | 14 | SiPongi+, NASA FIRMS, BMKG, ANTARA, ReliefWeb |

*Catatan Standar Bersumber (`BERSUMBER`, Sphere 2018):* Air bersih `15 L/orang/hari`, ruang hunian `3,5 m²/orang`, jamban `1 / 20 orang` tetap berlaku di seluruh 12 jenis bencana (untuk `kekeringan` & `karhutla`, kebutuhan air/masker dihitung terhadap `terdampak` meskipun `displaced` kecil atau `0`).

### 2.2 Preset Skenario Geografis Berbeda untuk 12 Jenis Bencana (`hazardPresets.ts`)

Tambahkan 5 preset baru melengkapi 7 preset yang sudah ada (semuanya memiliki lokasi, kalurahan, kabupaten, luas $\text{km}^2$, dan jiwa terdampak yang unik):
- **`banjir_bandang`:** Banjir Bandang Hulu Sungai Progo & Oyo (Kulon Progo, Bantul · 6 kalurahan · `3.400` jiwa · `4,8 km²` · koridor `9,5 km`).
- **`tsunami`:** Potensi Tsunami Pesisir Selatan DIY (Bantul, Kulon Progo, Gunungkidul · 14 kalurahan pesisir termasuk *Parangtritis, Glagah, Baron, Kemadang* · `22.500` jiwa · `38,0 km²` · garis pantai `28,0 km`).
- **`likuifaksi`:** Likuifaksi Pesisir Pasir Bantul–Kulon Progo (Bantul, Kulon Progo · 5 kalurahan · `4.100` jiwa · `7,2 km²` · 3 sektor).
- **`gelombang_ekstrem`:** Gelombang Tinggi & Abrasi Pantai Selatan (Gunungkidul, Bantul, Kulon Progo · 8 kalurahan pesisir · `1.650` jiwa · `5,5 km²` · garis pantai `18,0 km`).
- **`karhutla`:** Simulasi Nasional Karhutla & Kabut Asap (Skala Nasional / Lintas Provinsi — demo kesiapan 38 PWM · 10 desa/kelurahan · `18.000` jiwa terpapar asap · `85,0 km²`).

---

## 3. Arsitektur Agregator Multi-Sumber 3 Lapis Kepercayaan (*Trust Tier*)

Perbarui mesin agregasi Mode Live (`src/lib/live/`) agar menarik data secara paralel (`Promise.allSettled`, timeout maks 6 detik per sumber, *in-memory cache* 5 menit, dan fallback aman ke cache/snapshot luring tanpa pernah mengembalikan HTTP 500).

### 3.1 Daftar Sumber Resmi & Kredibel yang Diintegrasikan

| Tier | Modul | Sumber & Endpoint | Format |
|---|---|---|---|
| **Tier 1 (Otoritas Resmi)** | `bmkgQuakeSource.ts` | BMKG Gempabumi: `https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json` & `gempadirasakan.json` | JSON |
| **Tier 1 (Otoritas Resmi)** | `bmkgNowcastSource.ts` | BMKG Peringatan Dini Cuaca (*Nowcast*): `https://www.bmkg.go.id/alerts/nowcast/id` | RSS/XML CAP |
| **Tier 1 (Otoritas Resmi)** | `usgsSource.ts` | USGS Earthquake (bbox Indonesia: `minlatitude=-11&maxlatitude=6&minlongitude=95&maxlongitude=141&minmagnitude=4.5`) | GeoJSON |
| **Tier 2 (Kemanusiaan & Multi-Media)** | `humanitarianSource.ts` | GDACS RSS (`https://www.gdacs.org/xml/rss.xml` — filter wilayah Indonesia) & ReliefWeb API/RSS (`https://api.reliefweb.int/v1/disasters` atau RSS Indonesia) | XML/JSON |
| **Tier 2 / 3 (Media Kredibel)** | `newsScraper.ts` | 1. ANTARA Nasional: `https://www.antaranews.com/rss/terkini.xml`<br>2. ANTARA Yogyakarta: `https://jogja.antaranews.com/rss/terkini.xml` & `peristiwa.xml`<br>3. CNN Indonesia: `https://www.cnnindonesia.com/nasional/rss`<br>4. Google News RSS (DIY & Nasional): `https://news.google.com/rss/search?q=(banjir+OR+longsor+OR+gempa+OR+tsunami+OR+erupsi+OR+karhutla+OR+puting+beliung)+(Indonesia+OR+Yogyakarta+OR+Sleman+OR+Bantul)+when:2d&hl=id&gl=ID&ceid=ID:id` | RSS XML |
| **Tier 3 (Lapangan & OSINT)** | `osintSource.ts` | Laporan relawan (`/api/v1/field-reports` mode `live`) & input sinyal media sosial/OSINT (`/api/v1/live/osint`) | SQLite DB |

### 3.2 Mesin Penilaian Kepercayaan (*Trust Tier Engine* — `src/lib/live/trustEngine.ts`)

Setiap insiden yang masuk ke `/api/v1/live/incidents` wajib melewati `classifyTrustTier(items)` dengan aturan deterministik berikut:
1. **`TIER_1_OTORITAS`** (Lencana Hijau/Biru Solid — *"Terverifikasi Otoritas"*):
   - Berasal langsung dari **BMKG** (`autogempa`, `gempadirasakan`, `nowcast`) atau **USGS** (dengan status `officialStatus` terisi dari teks resmi).
2. **`TIER_2_TERKONFIRMASI`** (Lencana Kuning/Oranye — *"Terkonfirmasi Multi-Sumber"*):
   - Berasal dari **GDACS / ReliefWeb**, **ATAU**
   - Berita dari **minimal 2 media kredibel berbeda** (mis. ANTARA + CNN/Kompas/Detik via Google News) yang mendeteksi jenis bencana sama pada wilayah kabupaten/provinsi yang sama dalam rentang waktu $\le 24$ jam (otomatis digabung menjadi 1 insiden dengan array `corroboratingSources[]`).
3. **`TIER_3_PERLU_VERIFIKASI`** (Lencana Abu/Putus-putus — *"Sinyal Awal · Perlu Verifikasi Relawan"*):
   - Berita dari 1 media tunggal saja, laporan relawan yang belum diverifikasi koordinator, atau sinyal medsos/OSINT.
   - Tidak boleh langsung memicu status resmi; menampilkan tombol **"Verifikasi oleh Koordinator"** di Command Drawer.

### 3.3 Geocoding Indonesia & DIY (`src/lib/live/indonesiaGeocoder.ts`)
- Perluas `diyGeocoder.ts` menjadi `indonesiaGeocoder.ts` yang mengenali:
  - Seluruh **38 Provinsi Indonesia** dan kota-kota utama rawan bencana (Aceh, Padang, Palu, Makassar, Semarang, Surabaya, Denpasar, Mataram, Kupang, Manado, Jayapura, Palangkaraya, Pontianak, Pekanbaru, dll.).
  - Seluruh **5 Kabupaten/Kota DIY**, **78 Kapanewon**, kalurahan prioritas, serta **7 sungai utama DIY** (*Kali Code, Kali Gendol, Kali Boyong, Kali Opak, Kali Oyo, Kali Progo, Kali Winongo*).
- Setiap berita yang gagal dicocokkan ke lokasi spesifik tidak dibuang, melainkan masuk ke daftar berita nasional dengan koordinat pusat Indonesia/provinsi terkait dan flag `geoPrecision: 'nasional' | 'provinsi' | 'kabupaten' | 'kalurahan'`.

---

## 4. Pembaruan UI/UX Peta Radar & Kalkulator Kebutuhan

1. **Visualisasi Pin 3-Tier di `RadarCommandMap.tsx` (Mode Live):**
   - **Tier 1:** Pin solid berdenyut tegas + ikon jenis bencana.
   - **Tier 2:** Pin kuning/oranye dengan angka jumlah sumber konfirmasi (mis. `2 sumber`).
   - **Tier 3:** Pin bergaris putus-putus (*dashed ring*) menandakan perlu verifikasi relawan.
   - Tambahkan filter **Trust Tier** (`Semua`, `Tier 1 Otoritas`, `Tier 2 Multi-Media`, `Tier 3 Sinyal Awal`) dan filter **Cakupan** (`Fokus DIY` vs. `Seluruh Indonesia`) di panel kontrol kiri atas peta.
2. **Tab "Sumber & Verifikasi" di Command Drawer:**
   - Menampilkan daftar seluruh sumber yang mengonfirmasi kejadian (`corroboratingSources[]`) lengkap dengan tautan klik ke artikel berita/BMKG asli, timestamp, dan tingkat kepercayaan (*Trust Tier*).
3. **12 Kartu Bencana di `/kebutuhan` & Mode Simulasi:**
   - Tampilkan ke-12 kartu bencana dikelompokkan rapi (Geologi, Hidrometeorologi Basah, Hidrometeorologi Kering) atau filter kategori agar tetap bersih.
   - Mengklik salah satu dari 12 kartu langsung mengubah seluruh input wilayah, jumlah kalurahan, luas $\text{km}^2$, jiwa terdampak, dan menampilkan peralatan spesifik bencana tersebut (mis. *Masker N95 & Pompa Karhutla* untuk `karhutla`, *Truk Tangki Air* untuk `kekeringan`, *Perahu & Alat Berat* untuk `tsunami`).

---

## 5. Kartu Kerja Eksekusi (`N12-1` s.d. `N12-4`)

Kerjakan secara berurutan mengikuti siklus TDD (`RED -> GREEN -> REFACTOR`).

### `N12-1` — Ekspansi 12 Profil Bencana & Preset Geografis (`needsProfile.ts` + `hazardPresets.ts`)
- **Implementasi:**
  - Perluas `HazardType` menjadi 12 jenis bencana sesuai §2.
  - Tambahkan rumus operasional lengkap untuk `banjir_bandang`, `tsunami`, `likuifaksi`, `gelombang_ekstrem`, dan `karhutla` ke `needsProfile.ts` (termasuk peralatan khusus seperti truk tangki air, masker N95, pompa pemadam, dan perahu penyelamat).
  - Tambahkan 5 preset skenario geografis baru ke `hazardPresets.ts` dan hubungkan ke `/api/v1/sim/incidents`.
- **Tes Wajib (`npm run test:unit`):**
  - `tests/unit/twelve-hazards.test.ts`: memverifikasi ke-12 jenis bencana menghasilkan `affected`, `kalurahanCount`, `areaKm2`, dan `NeedRow[]` yang unik; `tsunami` menghasilkan kebutuhan SAR & perahu tinggi; `karhutla` menghasilkan masker N95 & layanan ISPA; `kekeringan` menghasilkan trip truk tangki air dengan `displaced === 0`.
- **Commit:** `feat(n12-1): expand operational matrix and presets to 12 Indonesian hazards`

### `N12-2` — Agregator Multi-Sumber 3-Tier & Geocoder Indonesia–DIY
- **Implementasi:**
  - Bangun `src/lib/live/bmkgNowcastSource.ts`, `src/lib/live/usgsSource.ts`, `src/lib/live/humanitarianSource.ts` (GDACS/ReliefWeb), `src/lib/live/indonesiaGeocoder.ts`, dan `src/lib/live/trustEngine.ts`.
  - Perluas `src/lib/live/newsScraper.ts` untuk menarik ANTARA Nasional, ANTARA Yogyakarta, CNN Indonesia, dan Google News RSS (DIY + Nasional).
  - Integrasikan semuanya ke `GET /api/v1/live/incidents` dengan *corroboration* otomatis (2 media berbeda di lokasi & jenis bencana sama → otomatis naik ke `TIER_2_TERKONFIRMASI`) dan *graceful offline fallback*.
- **Tes Wajib (`npm run test:unit`):**
  - `tests/unit/trust-engine.test.ts`: BMKG/USGS → `TIER_1_OTORITAS`; 1 berita tunggal → `TIER_3_PERLU_VERIFIKASI`; 2 berita dari media berbeda (mis. ANTARA + CNN) untuk banjir di Bantul dalam 24 jam → tergabung menjadi 1 insiden `TIER_2_TERKONFIRMASI` dengan `corroboratingSources.length === 2`.
  - `tests/unit/indonesia-geocoder.test.ts`: mencocokkan nama wilayah DIY (*Kali Code, Imogiri, Glagaharjo*) dan nasional (*Palu, Padang, Aceh, Palangkaraya*) ke koordinat yang benar.
- **Commit:** `feat(n12-2): 3-tier multi-source live aggregator and Indonesia-DIY geocoder`

### `N12-3` — Pembaruan UI Peta Radar (Pin 3-Tier & Filter Nasional/DIY) & 12 Kartu `/kebutuhan` ⛔
- **Implementasi:**
  - Perbarui `RadarCommandMap.tsx` untuk menampilkan gaya pin berbeda per Trust Tier (Tier 1 solid, Tier 2 kuning + jumlah sumber, Tier 3 putus-putus), filter Trust Tier, serta tombol filter cakupan `Fokus DIY` vs. `Seluruh Indonesia`.
  - Perbarui Command Drawer Tab 1 untuk menampilkan daftar `corroboratingSources[]` (tautan berita/BMKG asli) dan tombol verifikasi koordinator untuk Tier 3.
  - Perbarui `/kebutuhan` agar menampilkan seluruh **12 kartu bencana** (dengan filter kategori *Geologi / Hidrometeorologi Basah / Kering*) yang langsung mengubah seluruh angka dampak & kebutuhan saat diklik.
- **Verifikasi:** Jalankan `npm run test:unit`, `npm run check:static`, dan `npm run build` hingga exit code `0`.
- **Commit:** `feat(n12-3): 3-tier map visualization and 12-hazard calculator UI`
- **Gerbang ⛔:** Berhenti dan laporkan hasil build & unit test jika menjalankan bertahap, atau lanjut ke `N12-4`.

### `N12-4` — Pengujian E2E Playwright, Regresi Penuh, & Update `PROGRESS.md`
- **Implementasi & Tes Playwright (`tests/e2e/n12-hazards-and-tiers.spec.ts`):**
  1. Buka `/kebutuhan`, pastikan seluruh **12 jenis bencana** tampil; klik `Tsunami`, `Karhutla`, dan `Kekeringan`, pastikan `Jiwa Terdampak`, `Jumlah Kalurahan`, dan peralatan khusus berubah dinamis sesuai matriks.
  2. Buka Beranda `/` pada Mode Live, pastikan filter **Trust Tier** dan cakupan **DIY / Indonesia** bekerja tanpa error konsol.
  3. Beralih ke Mode Simulasi, pastikan seluruh data live terisolasi, menu `Tur 20 Bab` muncul, dan skenario simulasi baru (termasuk *Tsunami Pesisir Selatan* dan *Banjir Kali Code*) dapat diklik dan membuka Command Drawer 4 tab.
- **Regresi Penuh:** Jalankan `npm run verify` (`check:static` + `test:unit` + `build` + seluruh `test:e2e`) hingga **exit code 0**.
- **Perbarui `PROGRESS.md`:** Tambahkan seksi `Fase N12 (Matriks 12 Bencana & Agregator 3-Tier)` dengan centang `N12-1`–`N12-4`, hash commit, dan total tes lulus.
- **Commit:** `feat(n12-4): e2e verification for 12 hazards and 3-tier aggregator`

---

## 6. Kriteria Terima Final Fase N12

1. Mesin kebutuhan dan preset simulasi mencakup **12 jenis bencana Indonesia** (selaras InaRISK BNPB) dengan rumus, peralatan khusus, dan dampak geografis yang saling berbeda.
2. Mode Live menggabungkan **BMKG (Gempa + Nowcast CAP), USGS, GDACS/ReliefWeb, ANTARA/ANTARA Jogja/CNN/Google News RSS, serta Relawan/OSINT** dengan penilaian otomatis **Tier 1 / Tier 2 / Tier 3** dan tetap berjalan aman saat luring.
3. Dua berita kredibel berbeda untuk bencana dan wilayah yang sama otomatis digabung dan dinaikkan ke `TIER_2_TERKONFIRMASI`.
4. Peta Radar menampilkan pembedaan visual antar Trust Tier dan mendukung cakupan **Fokus DIY** maupun **Seluruh Indonesia**.
5. Seluruh tes lama (termasuk Tur 20 Bab) dan tes baru lulus 100% melalui `npm run verify`.