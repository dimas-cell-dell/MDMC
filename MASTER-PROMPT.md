# MASTER-PROMPT.md — MDIS (MDMC Disaster Intelligence System)

> **PANDUAN EKSEKUSI AGEN:**
> - Dokumen ini adalah satu-satunya sumber spesifikasi teknis dan rencana implementasi proyek MDIS yang dibangun **dari nol**.
> - Selalu patuhi konstitusi di `AGENTS.md` (protokol pemicu `lanjut`, pagar teknis Windows, disiplin TDD `obra/superpowers`, dan 10 aturan domain mutlak MDMC).
> - Kerjakan secara berurutan **1 Sesi per chat** (Sesi 1 s.d. Sesi 9, mencakup kartu `S-00` s.d. `S-12`). Berhenti pada setiap gerbang `⛔`, perbarui `PROGRESS.md`, lalu tutup laporan.

---

## 1. Visi Produk, Target Audiens, & Stack Teknologi

### 1.1 Maksud & Target Presentasi
MDIS adalah sistem intelijen kebencanaan dan komando respons cepat untuk **MDMC / Lembaga Resiliensi Bencana PP Muhammadiyah**.
- **Audiens Presentasi Pertama:** Pimpinan MDMC PP (Pusat).
- **Tujuan Presentasi:**
  1. Validasi konsep integrasi pemantauan bencana + perhitungan kebutuhan otomatis + pengerahan bantuan tercepat (QRD) + tata kelola persyarikatan.
  2. Persetujuan **pilot 3 bulan di MDMC Wilayah DIY** sebagai *Region Pack* percontohan.
  3. Persetujuan peta jalan ekspansi nasional ke **38 PWM di seluruh Indonesia**.

### 1.2 Stack Teknologi (Windows-Friendly, 100% TypeScript)
- **Framework:** Next.js 15/16 (App Router, `strict: true` TypeScript)
- **UI & Visualisasi:** Tailwind CSS v4, `lucide-react`, `recharts`
- **Peta & Geospasial:** `maplibre-gl` (peta interaktif), `@turf/turf` (buffer sungai, interseksi poligon, estimasi luas & jarak)
- **Database & ORM:** SQLite lokal via `@libsql/client` (`file:./data/mdis.db`) + `drizzle-orm` + `drizzle-kit` *(wajib tanpa `better-sqlite3` agar bebas kompilasi C++ di Windows; skema siap dimigrasi ke PostgreSQL/PostGIS untuk fase nasional)*
- **Generator Dokumen:** `docx` (SK Poskor, Surat Tugas, Rencana Operasi, SITREP DOCX) + `pdf-lib` (Ringkasan Hari 2 halaman & SITREP PDF)
- **AI Asistif (Opsional, Provider-Agnostic):** Mendukung `GEMINI_API_KEY` (Google Gemini API) atau `OPENAI_API_KEY`. Jika kosong atau luring, otomatis jatuh ke *preset* terverifikasi berlabel `"Mode Luring (Siap Pakai)"`. Inti operasional (dampak, kebutuhan, Siaga, Kelas, QRD, aturan) **100% deterministik tanpa LLM**.
- **Pengujian & Otomasi:** `vitest` (unit & integrasi API), `@playwright/test` (E2E & Tur 20 Bab), `tsx`, `cross-env`.

### 1.3 Arsitektur Hybrid: Dua Dunia Terisolasi
Bilah atas aplikasi memuat sakelar mode **`Mode Pantau Live`** ↔ **`Mode Simulasi DIY`**:
1. **Mode Pantau Live (Nasional → Zoom DIY):**
   - Menampilkan peta Indonesia dengan *live feed* resmi publik BMKG (`https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json` & `gempadirasakan.json`) melalui Route Handler `GET /api/v1/live/bmkg` yang memiliki *cache* 5 menit.
   - Jika internet mati atau fetch gagal, endpoint otomatis mengembalikan cache terakhir atau *snapshot* bawaan berlabel `"Cache Luring"` tanpa error HTTP 500.
   - Menampilkan **Peta Jalan Nasional (38 PWM)** yang menyorot **DIY** sebagai *Region Pack* percontohan siap replikasi.
2. **Mode Simulasi ("Satu Hari di MDMC DIY"):**
   - Sandbox deterministik terisolasi penuh dengan jam virtual `05:30–22:00 WIB` (Senin, 7 Desember 2026) dan `seed = 2026`.
   - Seluruh interaksi, persetujuan, dan Tur 20 Bab berjalan di mode ini tanpa pernah mencemari data *live*.

### 1.4 Role Switcher Instan (RBAC Ketat di Backend)
Untuk kelancaran presentasi ke Pimpinan MDMC PP, antarmuka menyediakan **Role Switcher** di bilah atas agar presenter bisa berpindah peran dalam 1 klik. Namun, setiap request API mengirim header `x-mdis-role` (atau cookie sesi demo) dan **backend wajib memvalidasi kewenangan peran** (HTTP 403/422 jika melanggar).

| Role ID | Jabatan Tampil (Tanpa Nama Nyata) | Unit Organisasi |
|---|---|---|
| `admin_pusat` | Administrator / Pengesah Demo MDMC PP | MDMC PP |
| `operator_pusat` | Meja Tanggap Darurat MDMC PP | MDMC PP |
| `pimpinan_pwm` | Ketua PWM DIY (Demo) | PWM DIY |
| `ketua_mdmc_diy` | Ketua MDMC PWM DIY | MDMC PWM DIY |
| `operator_diy` | Operator Pusdalops MDMC DIY | MDMC PWM DIY |
| `pimpinan_pdm_sleman` | Ketua PDM Sleman (Demo) | PDM Sleman |
| `pimpinan_pdm_bantul` | Ketua PDM Bantul (Demo) | PDM Bantul |
| `operator_sleman` | Operator MDMC PDM Sleman | MDMC PDM Sleman |
| `operator_bantul` | Operator MDMC PDM Bantul | MDMC PDM Bantul |
| `koordinator_sleman` | Koordinator Lapangan MDMC Sleman | MDMC PDM Sleman |
| `logistik_bantul` | Petugas Logistik MDMC Bantul | MDMC PDM Bantul |
| `pcm_cangkringan` | Pengurus PCM Cangkringan | PCM Cangkringan |
| `prm_glagaharjo` | Pengurus PRM Glagaharjo | PRM Glagaharjo |
| `relawan_sleman` | Relawan MDMC PDM Sleman | MDMC PDM Sleman |
| `lazismu_diy` | Pengurus Lazismu PWM DIY | Lazismu PWM DIY |
| `medis_pku` | Tim DMC RS PKU Muhammadiyah Yogyakarta | AUM Kesehatan |

---

## 2. Data Wilayah DIY, Aset Persyarikatan, & Korpus Aturan (Mandiri)

Karena proyek dibangun dari nol tanpa file eksternal lokal, kartu `S-01` menyiapkan seluruh aset secara mandiri di dalam repositori agar aplikasi berjalan 100% luring:

### 2.1 Paket Wilayah DIY (`data/region/diy/`)
Skrip `scripts/fetch-diy-region.ts` mengambil data terbuka (GeoJSON batas administratif DIY 5 kabupaten/kota & 78 kapanewon/kemantren + kalurahan di koridor Merapi & DAS Opak + geometri 5 sungai utama: **Kali Gendol, Kali Boyong, Kali Opak, Kali Oyo, Kali Code**) dan menyimpannya ke:
- `data/region/diy/pack.json`: metadata 5 kab/kota, 78 kapanewon, populasi per wilayah berlabel `SIMULASI`, dan atribusi lisensi.
- `data/region/diy/admin.geojson`: poligon wilayah DIY.
- `data/region/diy/rivers.geojson`: garis 5 sungai utama DIY.
- `data/region/diy/SUMBER.md`: keterangan sumber dan lisensi (HDX COD-AB CC BY-IGO / OpenStreetMap ODbL).
- **Fallback Wajib:** Jika sumber eksternal tidak dapat diakses saat skrip dijalankan, skrip wajib menghasilkan GeoJSON lokal realistis dengan koordinat geografis akurat untuk 5 kabupaten/kota DIY, kapanewon koridor Merapi–Opak, kalurahan terdampak (Glagaharjo, Kepuharjo, Umbulharjo, Argomulyo, Wukirsari, Hargobinangun, Srihardono, Selopamioro, Imogiri, Parangtritis, dll.), serta 5 sungai utama berlabel `SIMULASI — Koordinat Pendekatan`. Atribusi peta wajib tampil di sudut peta MapLibre.

### 2.2 Seed Organisasi, Aset AUM, & Nama Fiktif (`data/seed/` & `data/fiktif/`)
- `data/fiktif/nama.csv`: Minimal **300 nama Indonesia fiktif** (kombinasi nama depan & belakang umum, dilengkapi kolom `jenis_kelamin`).
- **Pohon Organisasi:** PP Muhammadiyah, MDMC PP, PWM DIY, MDMC PWM DIY, Lazismu PWM DIY, 8 Ortom Wilayah (*'Aisyiyah, Pemuda Muhammadiyah/KOKAM, Nasyiatul 'Aisyiyah, IPM, IMM, Hizbul Wathan, Tapak Suci*), 5 PDM (Sleman, Bantul, Kota Yogyakarta, Kulon Progo, Gunungkidul), PCM & PRM di koridor Cangkringan, Pakem, Ngaglik, Pundong, Imogiri, Kretek. Sertakan minimal 1 PDM simulasi tambahan tanpa unit MDMC aktif (atau flag uji) untuk menguji aturan fallback kaji cepat oleh PWM (`R-PDB-KAJICEPAT-ALT`).
- **Aset AUM:** RS PKU Muhammadiyah Yogyakarta, RS PKU Muhammadiyah Gamping, RS PKU Muhammadiyah Bantul, klinik pratama, sekolah Muhammadiyah (SD/SMP/SMA/SMK), universitas (UMY, UAD), dan masjid Muhammadiyah dengan koordinat geografis DIY. Sebagian unit sengaja diberi status kapasitas `unknown` untuk menguji aturan kejujuran kapasitas.

### 2.3 Korpus Aturan Bawaan (`data/aturan/korpus-referensi.json`)
Pengganti PDF lokal: berisi teks rujukan pasal terstruktur berlabel `"Ringkasan rujukan demo — verifikasi terhadap naskah resmi PP Muhammadiyah"` yang mencakup 8 dokumen:
1. `PDB2019` — Pedoman Penanganan Darurat Bencana (SK LPB PP No. 012/KEP/I.16/D/2019)
2. `ADART` — AD/ART Muhammadiyah (susunan Pusat–Ranting & garis instruksi antar-pimpinan)
3. `QUPP2013` — Qaidah UPP No. 01/QDH/I.0/B/2013 Ps. 7(2) (lembaga koordinatif, persetujuan pimpinan)
4. `SK264` — SK PP No. 264/KEP/I.0/B/2012 (tata urutan peraturan & larangan instruksi oleh lembaga)
5. `QORTOM` — Qaidah Ortom (hubungan ortom dengan pimpinan setingkat)
6. `SE2013` — SE PP No. 02/EDR/I.0/C/2013 (penghimpunan dana bencana lewat rekening Lazismu)
7. `PBMKG9` — Perban BMKG No. 9/2022 Ps. 5, 7–11 (peringatan berbasis risiko & kode warna RGB)
8. `FIKIH` — Fikih Kebencanaan Munas Tarjih XXIX (martabat & prioritas kelompok rentan)

Peringkat sumber (`SK264`), dari tertinggi (1) ke terendah (8):
`1. AD > 2. ART > 3. Qaidah > 4. Peraturan > 5. Pedoman > 6. Ketentuan > 7. Keputusan/SK > 8. Maklumat/Instruksi/Edaran`.

---

## 3. Dunia Simulasi Deterministik (`src/lib/world/`)

### 3.1 Antarmuka Inti
- `clock.ts`: `worldNow(db): Promise<Date>`, `advanceTo(db, hhmm: string): Promise<WorldEvent[]>`, `resetWorld(db, seed = 2026): Promise<void>` (menyetel jam ke `2026-12-07T05:30:00+07:00`).
- `prng.ts`: `createStream(seed: number, name: string)` memakai hash FNV-1a + Mulberry32 agar tiap stream independen dan deterministik.
- `bus.ts`: `emitEvent(db, type, payload, actor, causeId?)` memproses reaksi secara *breadth-first* dengan batas kedalaman maksimal **6**; setiap peristiwa menulis 1 baris `world_events` dan `audit_logs` dengan `world_time`.
- `reactions.ts`: Daftar 20 reaksi berantai (`W01`–`W20`) yang murni terhadap state DB dan idempoten (menggunakan kunci `cause` agar tidak terjadi duplikasi saat diulang).
- `fingerprint.ts`: `computeFingerprint(db)` menghasilkan SHA-256 atas jejak `world_events` yang diurutkan stabil tanpa ID auto-increment dan tanpa waktu dinding.
- `facts.ts`: `getChapterFacts(db, bab)`, `isChapterDone(db, bab)`, `getTourSummary(db)`.

### 3.2 Endpoint Dunia Simulasi
- `POST /api/v1/world/reset` `{ seed?: number }` ($\le 10$ detik)
- `POST /api/v1/world/advance` `{ to: "HH:MM" }` (idempoten)
- `GET /api/v1/world/state` (jam dunia, seed, beat terakhir)
- `GET /api/v1/world/audit?since=<id>` (jejak data untuk panel "Jejak Data" & ringkasan)
- `GET /api/v1/world/fingerprint` (sidik jejak SHA-256)
- `GET /api/v1/tour/facts/[bab]` (`{ facts, done, missing }`, $\le 300$ ms)
- `GET /api/v1/tour/summary` (rekap angka akhir hari)

### 3.3 Timeline Lengkap Senin, 7 Desember 2026 (`scenario.ts`)
Seluruh pemicu bab tur terdaftar di `TIMELINE` agar `prepareThrough(n)` (lompat langsung ke bab mana pun) selalu menghasilkan state identik:

| Jam | Beat | Keterangan & Kalibrasi Target |
|---|---|---|
| `05:30` | `rain.cell` | Hujan lereng selatan Merapi naik ke puncak **44 mm/jam** (07:30), menyebar ke DAS Opak (10:00–14:00) |
| `05:45` | `siaga.recompute` | Sleman naik ke **Siaga (Oranye)**, Bantul **Waspada (Kuning)** |
| `06:05` | `coord.prompt` | Meja Tanggap Darurat MDMC PP menyiapkan koordinasi peringatan ke MDMC PWM DIY |
| `06:20` | `instruksi.prompt` | PWM DIY menerbitkan instruksi siaga ke PDM → PCM → PRM (tenggat tanda terima 30 menit) |
| `06:51` | `ack.check` | Cek tanda terima (`>= 30 menit`); 1 PRM belum menjawab → eskalasi otomatis ke PCM induknya |
| `08:10` | `lahar.flow` | Lahar dingin **Kali Gendol** & **Kali Boyong** (`mdis-lahar-0.1`, `probability_validated=false`, buffer `@turf/turf` 150 m hulu → 300 m hilir) |
| `08:15` | `field.report` | Laporan pertama relawan PRM Glagaharjo (fiktif): jembatan dusun tertimbun pasir |
| `08:30` | `asesmen.ready` | Kaji cepat 3–12 jam oleh MDMC PDM Sleman → lapor naik PDM → PWM → PP |
| `09:00` | `impact.sleman` | **Kalibrasi target:** 3–6 kalurahan, 1.500–4.000 terdampak, 400–1.200 pengungsi, 1,5–5 km² |
| `09:30` | `kelas.c.eval` | Usulan **Kelas C (Skala Daerah Sleman)** — kapasitas Sleman terkalibrasi cukup (`rasio_cukup_daerah >= 0.8`) |
| `10:40` | `hoax.detected` | Pesan berantai hoaks *"Merapi erupsi besar"* → draf klarifikasi Data-Informasi Poskor |
| `13:00` | `flood.opak` | Banjir **Kali Opak & Oyo** di Bantul (Pundong, Imogiri, Kretek). **Target tambahan:** 4–8 kalurahan, 5.000–9.000 terdampak, 800–1.600 pengungsi |
| `13:20` | `kelas.b.eval` | 2 kabupaten terdampak → evaluasi ulang otomatis → usulan **Kelas B (Skala Wilayah DIY)** |
| `15:00` | `donasi.received` | Donasi uang & natura masuk rekening Lazismu DIY (fiktif) → buku & laporan publik harian |
| `16:30` | `umpanbalik.received` | Umpan balik warga (keluhan air bersih & prioritas lansia) masuk antrean MEAL |
| `19:00` | `rapat.daily` | Rapat koordinasi harian ditutup → draf SITREP #1 (bagian A–L & versi WA) |
| `21:30` | `quake.m59` | Gempa M5,9 Bantul → QRD memilih unit terdekat $\le 5$ detik + mode sinyal putus (naskah radio) |

### 3.4 Rantai Reaksi Wajib (`W01`–`W20`)
- `W01`: `rain.updated` → `siaga.recomputed`
- `W02`: `siaga.raised` ($\ge$ Siaga) → draf koordinasi MDMC PP → MDMC PWM
- `W03`: `koordinasi.sent` → tugas *"Usulkan instruksi siaga ke Pimpinan Wilayah"*
- `W04`: `instruksi.approved` → kiriman PDM → PCM → PRM dengan tenggat tanda terima 30 menit
- `W05`: `ack.overdue` (`>= 30 menit`) → eskalasi ke pimpinan induk penerima
- `W06`: `field.report.verified` → `event.created`/`event.updated` → `impact.computed`
- `W07`: `asesmen.submitted` → `laporan.naik` PDM → PWM → PP + pembaruan dampak
- `W08`: `impact.computed` → `needs.computed` → `kelas.proposed`
- `W09`: `kelas.approved` → draf SK Poskor + struktur Poskor terisi + `qrd.run`
- `W10`: `qrd.orders.approved` → draf Surat Tugas per relawan
- `W11`: `posyan.opened` → ukuran tim psikososial (8–20), dapur umum, & permintaan logistik
- `W12`: `hoax.detected` → draf klarifikasi Data-Informasi Poskor
- `W13`: `impact.area_added` → `kelas.reevaluated`
- `W14`: Kelas B disetujui → Poskorwil + koordinasi tawaran asistensi ke MDMC PP + permintaan relawan lintas daerah
- `W15`: `donasi.received` → buku Lazismu + baris laporan publik harian
- `W16`: `distribusi.recorded` → stok berkurang + catatan monitoring MEAL
- `W17`: `umpanbalik.received` → antrean akuntabilitas MEAL + penyesuaian kebutuhan
- `W18`: `rapat.closed` → draf SITREP harian
- `W19`: `sitrep.approved` → `laporan.naik` ke PWM & MDMC PP + versi WA
- `W20`: `quake.detected` → QRD cepat ($\le 5$ detik) + mode sinyal putus (naskah radio)

---

## 4. Mesin Inti Kebencanaan & Respons Cepat (`src/lib/engines/`)

### 4.1 Dampak → Kebutuhan 7 Jenis Bencana (`needsProfile.ts`)
Setiap keluaran `NeedRow` memuat: `key`, `label`, `group` (`kompetensi | spm | fasilitas | peralatan | tenaga_medis`), `required`, `low`, `high`, `formula` (teks rumus dengan nilai terisi), `params`, `sourceRef`, `dataStatus` (`SIMULASI | BERSUMBER`).

Profil 7 jenis bencana (parameter demo, perlu SK):
| Parameter | banjir | lahar_dingin | longsor | gempa | erupsi | cuaca_ekstrem | kekeringan |
|---|---|---|---|---|---|---|---|
| `displaced_rate` | 0,142 | 0,30 | 0,50 | f(MMI) | 0,90 | 0,05 | 0 |
| `injury_rate` | 0,002 | 0,004 | 0,02 | 0,01 | 0,003 | 0,001 | 0 |
| Relawan umum / pengungsi | 1/10 | 1/10 | 1/8 | 1/10 | 1/12 | 1/20 | 1/200 terdampak |
| SAR / titik | perahu×3 | 12 | 20 | 15/1000 rumah | 10 | 4 | 0 |
| Perahu karet | pengungsi/150 | 0 | 0 | 0 | 0 | 0 | 0 |
| Ambulans | terdampak/1500 (min 1) | luka/10 (min 2) | luka/5 (min 2) | luka/10 (min 2) | pengungsi/1000 (min 2) | 1/kab | 0 |
| Dokter | pengungsi/120 | pengungsi/120 + luka/50 | luka/20 | luka/30 | pengungsi/100 | pengungsi/200 | 0 |
| Perawat | pengungsi/50 | pengungsi/50 | luka/8 | luka/10 | pengungsi/40 | pengungsi/100 | 0 |
| Alat berat (unit) | 0 | 1 per 2 km aliran | 1/lokasi | 1/500 rumah | 0 | 0 | 0 |

- **3 Standar Bersumber (`BERSUMBER`, Sphere 2018):** Air `15 L/orang/hari`, ruang hunian `3,5 m²/orang`, jamban `1/20 orang`.
- **3 Tab UI Kebutuhan:**
  1. **10 Kompetensi Relawan** (`PDB2019` hlm. 36): kaji cepat (`2/kalurahan`), data-info (`2/Poskor + 1/Posyan`), SAR, kesehatan, air & sanitasi (`1/250 pengungsi`), psikososial (`clamp(ceil(anak/50), 8, 20)` per Posyan, hlm. 34), logistik (`1/100 pengungsi`), dapur umum (`1 tim = 8 orang / 500 pengungsi`), pendidikan darurat (`1/30 anak`), manajemen posko (`6/Poskor + 2/Posyan`).
  2. **4 SPM** (hlm. 9): makanan (`pengungsi × 3 porsi/hari`), kesehatan, hunian (`m²` & tenda), air (`L/hari`).
  3. **Fasilitas:** Poskor (`1/skala`), Posyan (`max(ceil(pengungsi/1000), ceil(kalurahan/2))`, batas maks 2 kalurahan/Posyan hlm. 31), dapur umum, pos kesehatan.
- **Kapasitas "Tersedia":** Dihitung dari unit di kabupaten terdampak; unit `unknown` tidak dihitung dan memunculkan penanda `"sebagian kapasitas tidak diketahui (n unit)"`.

### 4.2 Tingkat Siaga (`siaga.ts`) & Kelas Respons C/B/A (`responseClass.ts`)
- **Tingkat Siaga (sebelum kejadian):**
  - `waspada` (kuning): peluang 6 jam $\ge 0.3$ ATAU hujan $\ge 20$ mm/jam.
  - `siaga` (oranye): peluang $\ge 0.5$ ATAU hujan lereng $\ge 40$ mm/jam ATAU status gunung input manusia $\ge$ Level III.
  - `awas` (merah): ambang terlampaui ATAU peluang $\ge 0.8$.
  - Memuat Indeks Risiko, rekomendasi siaga (`PDB2019` hlm. 4), dan kolom terpisah `"Status Resmi"`.
- **Kelas Respons (setelah kejadian):**
  - Kebutuhan inti: relawan total, dokter+perawat, ambulans, dapur umum, tenaga Posyan.
  - **Kelas A (Nasional / Poskornas):** `provinsi_terdampak >= 2` ATAU `rasio_cukup_wilayah < 0.5` → disetujui `PP`.
  - **Kelas B (Wilayah / Poskorwil):** `kabupaten_terdampak >= 2` ATAU `rasio_cukup_daerah < 0.8` → disetujui `PWM`.
  - **Kelas C (Daerah / Poskorda):** ada pengungsi/korban dan syarat A/B tidak terpenuhi → disetujui `PDM`.
  - **PANTAU:** tidak perlu penanganan darurat → Ketua MDMC PDM.
  - Kelas **tidak pernah turun otomatis**; turun kelas butuh persetujuan level sebelumnya. Jika usulan kelas tidak dijawab $> 60$ menit dunia, sistem mengirim pengingat & eskalasi ke wakil tercatat.
- **Panel "Bagaimana Jika" (What-If):** `POST /api/v1/events/[id]/kelas-respons/what-if` `{ faktor_dampak: 1..5, tambah_provinsi: boolean }` dihitung di memori (non-mutatif, tidak mengubah `fingerprint`) untuk menunjukkan eskalasi **Kelas A** ke Pimpinan MDMC PP.

### 4.3 Quick Response Dispatch / QRD (`qrd.ts`)
- Memilih unit persyarikatan terdekat (MDMC, RS PKU, AUM, ortom) berdasarkan jarak Turf.js + estimasi waktu tempuh dan kecocokan kompetensi, selesai $\le 5$ detik.
- Menampilkan panel **"Mengapa unit ini?"** (jarak km, estimasi menit, kapasitas tersedia).
- **Mode Sinyal Putus (Bab 20):** Menghasilkan naskah komunikasi radio amatir/ORARI siap baca.

---

## 5. Tata Kelola, Posko, Formulir, Lazismu, MEAL, & Kesiapan Pilot

1. **Pustaka Aturan (`/aturan`):** Seed minimal **16 aturan** (`USULAN`) dari `korpus-referensi.json`, fungsi `verifyCitation`, deteksi `KONFLIK` peringkat `SK264`, tombol `"Sahkan (demo)"` oleh `pimpinan_pwm` atau `admin_pusat`, fitur ekstraksi usulan dari dokumen baru (LLM opsional / preset luring), dan komponen `<DasarAturan decision="..." level="..." />`.
2. **Dua Jalur (`/jalur`) & Lapor Naik:**
   - Kolom kiri **Koordinasi MDMC** (PP ↔ PWM ↔ PDM, mencatat `dasarPersetujuan`).
   - Kolom kanan **Instruksi Pimpinan** (PP → PWM → PDM → PCM → PRM; MDMC menerbitkan instruksi → **HTTP 422**; PRM hanya terima dari PCM; tenggat tanda terima `>= 30 menit` → eskalasi merah ke induk).
   - **Lapor Naik (`ReportUp`):** Kaji cepat & SITREP mengalir otomatis PDM → PWM → PP (fallback PWM jika PDM belum punya MDMC).
3. **Poskor, Posyan, & Dokumen (`/posko`):**
   - Struktur Poskorwil (`hlm. 16`), Poskorda (`hlm. 24`), Posyan (`hlm. 32`, maks 2 kalurahan = HTTP 422, psikososial 8–20).
   - Lokasi Poskor otomatis dipilih dari aset AUM di luar poligon zona bahaya.
   - Relawan baru berstatus `bertugas` setelah 3 syarat terpenuhi: Surat Tugas terbit + cek kesehatan + orientasi.
   - Ekspor DOCX & PDF berwatermark `"DRAF · SIMULASI"`: **SK Pembentukan Poskor**, **Surat Tugas** (`000/TGS/III.0/H/2026`), dan **Rencana Operasi 36–72 jam**.
4. **Formulir Asesmen I–X (`/asesmen` & `/field`):** Lengkap bagian I–X (logika bersyarat, tabel berulang, pilah gender/usia, bagian VIII kondisi AUM) dengan simpan luring (`localStorage`) + sinkronisasi otomatis.
5. **SITREP (`/sitrep`):** Format lengkap **A–L** (termasuk relawan aktif per pos & penerima manfaat per SPM) + versi **WA ($\le 1.500$ karakter)**, semua angka dari `facts.ts`.
6. **Hoaks & MEAL (`/meal`):** Panel Data-Informasi untuk klarifikasi hoaks (Bab 12), antrean umpan balik warga (keluhan/saran/apresiasi), monitoring distribusi, dan penanda prioritas kelompok rentan dengan kutipan `FIKIH`.
7. **Lazismu (`/lazismu`):** Rekening fiktif atas nama Lazismu DIY, pencatatan donasi uang/natura, distribusi ke Posyan, laporan publik harian siap cetak, pertanggungjawaban ke pimpinan di atasnya + tembusan LPB & Lazismu Pusat, dan penanda `"Diaudit LPPK: Belum"`.
8. **Kesiapan Pilot & Peta Jalan Nasional (`/kesiapan-pilot`):** Skor kesiapan data 5 PDM DIY, daftar 3 kebutuhan pilot (ekspor SICARA, impor kapasitas PDM, SK parameter pimpinan), bagian Transparansi Keterbatasan (`LIMITATIONS`), dan peta **National Overview (38 PWM)**.

---

## 6. Tur Otomatis 20 Bab ("Satu Hari di MDMC DIY", `/tur`)

### 6.1 Arsitektur `Stage.tsx` (Next.js App Router)
- `Stage.tsx` merender **`<iframe>` *same-origin*** ke rute halaman MDIS asli dengan parameter `?tourStage=1&role=<roleId>` agar sesi peran dan routing tidak bentrok dengan `Player.tsx`.
- Sinkronisasi `Player.tsx` ↔ `Stage.tsx` menggunakan `window.postMessage` (`stage:ready`, `spotlight:focus`, `step:click`, `step:scroll`).
- `prepareThrough(n)` memanggil `/api/v1/world/reset` + `/api/v1/world/advance` sampai jam bab `n` secara idempoten sehingga membuka `/tur/14` langsung menghasilkan angka dan `fingerprint` identik.
- Komponen: `Player.tsx` (layout 38/62, kecepatan `0.75x/1x/1.5x`, shortcut `Spasi`, `←/→`, `L`, `P`, `F`, `B`, `R`), `Spotlight.tsx`, `Notes.tsx` (sinkron via `BroadcastChannel` membaca `docs/NASKAH-PRESENTER.md`), `Constellation.tsx` (14 modul menyala), `Summary.tsx` (rekap 22:00 + ekspor PDF 2 halaman).

### 6.2 Daftar 20 Bab
1. `05:30` Hujan lebat di lereng Merapi (`operator_diy` · Peta)
2. `05:50` Tingkat Siaga MDMC naik (`ketua_mdmc_diy` · `/siaga`)
3. `06:05` Aturan disahkan, Pusat mengabari Wilayah (`admin_pusat` → `operator_pusat` · `/aturan` → `/jalur`)
4. `06:20` Instruksi siaga lewat jalur pimpinan (`pimpinan_pwm` · `/jalur`)
5. `06:51` Ranting bersiap, satu belum menjawab (`prm_glagaharjo` · `/jalur`)
6. `08:10` Lahar dingin menerjang (`relawan_sleman` → `koordinator_sleman` · `/field`)
7. `08:30` Kaji cepat 3–12 jam (`operator_sleman` · `/asesmen`)
8. `09:00` Berapa yang terdampak (`operator_sleman` · Dampak)
9. `09:15` Kebutuhan: dari angka ke orang (`operator_sleman` · Kebutuhan 3 tab)
10. `09:30` Kelas Respons C, Poskorda dibentuk (`pimpinan_pdm_sleman` · Kelas Respons)
11. `10:00` Unit terdekat bergerak (`operator_sleman` · QRD)
12. `10:40` Hoaks "Merapi erupsi besar" (`operator_sleman` · Data-Informasi)
13. `11:30` Posyan dibuka di amal usaha (`operator_sleman` · `/posko`)
14. `13:00` Banjir Opak meluas ke Bantul (`operator_bantul` · Peta & Dampak)
15. `13:20` Kelas B disahkan PWM, Poskorwil (`pimpinan_pwm` · Kelas Respons & `/jalur`)
16. `14:00` Relawan lintas daerah dan ortom (`ketua_mdmc_diy` · Relawan)
17. `15:00` Lazismu dan logistik (`lazismu_diy` → `logistik_bantul` · `/lazismu`)
18. `16:30` Suara warga dan kelompok rentan (`koordinator_sleman` · `/meal`)
19. `19:00` Rapat harian dan SITREP #1 (`ketua_mdmc_diy` → `pimpinan_pwm` · `/sitrep`)
20. `21:30` Malam: gempa M5,9 dan sinyal putus (`operator_diy` · QRD + Radio)
- `22:00` Ringkasan "Hari ini di MDMC DIY" + PDF 2 halaman + tautan `/kesiapan-pilot`

---

## 7. Rencana Implementasi 9 Sesi (`S-00` s.d. `S-12`)

> Kerjakan **1 Sesi per chat**, ikuti TDD, buat 1 commit per kartu (`feat(S-XX): ...`), perbarui `PROGRESS.md`, lalu **berhenti di gerbang `⛔`**.

### SESI 1 — Pondasi, Database, & Mode Live BMKG (`S-00`) ⛔
- **`S-00` Inisialisasi Proyek & Pagar Windows:**
  - Setup Next.js App Router (TS strict), Tailwind v4, Vitest, Playwright, Drizzle ORM + `@libsql/client`, `cross-env`, `tsx`, `lucide-react`, `maplibre-gl`, `@turf/turf`, `recharts`, `docx`, `pdf-lib`.
  - Buat `.gitignore`, `package.json` scripts (`dev`, `build`, `db:push`, `db:reset`, `db:seed`, `test:unit`, `test:e2e`, `check:static`, `verify`), skema awal `src/db/schema.ts`, shell UI (sakelar Live/Simulasi + Role Switcher), `/api/v1/health`, dan `/api/v1/live/bmkg` (cache + fallback luring).
  - **Tes Wajib:** `health.test.ts`, `live-bmkg.test.ts` (lulus saat fetch gagal), `role-guard.test.ts` (HTTP 403).
  - **Gerbang ⛔:** `npm run test:unit` & `npm run build` lulus, commit `feat(S-00): ...`, update `PROGRESS.md`, berhenti.

### SESI 2 — Wilayah DIY, Aset Muhammadiyah, & Dunia Simulasi (`S-01` & `S-02`) ⛔
- **`S-01` Wilayah DIY, Seed Persyarikatan, & Korpus Aturan:**
  - Buat `scripts/fetch-diy-region.ts` (+ fallback lokal), `data/fiktif/nama.csv` ($\ge 300$ nama), `data/aturan/korpus-referensi.json`, `src/db/seed.ts` (idempoten, termasuk unit berkapasitas `unknown`), dan `src/components/MapDIY.tsx` (atribusi lisensi).
  - **Tes Wajib:** `region-diy.test.ts` (5 kab/kota, GeoJSON valid, label `SIMULASI`), `seed-integrity.test.ts` (hanya nama fiktif, ada `unknown`, korpus UTF-8).
- **`S-02` Dunia Simulasi Deterministik:**
  - Implementasikan `clock.ts`, `prng.ts`, `bus.ts` (kedalaman maks 6), `reactions.ts`, `fingerprint.ts`, `facts.ts`, endpoint `/api/v1/world/*`, dan `scripts/check-static.ts` (`npm run check:static` menolak `new Date()`/`Date.now()`/`Math.random()` di `world/` & `engines/`).
  - **Tes Wajib:** `world-determinism.test.ts` (fingerprint identik 2x), `world-idempotency.test.ts`, `world-depth.test.ts`, `npm run check:static` = 0 error.
  - **Gerbang ⛔:** Laporkan `fingerprint` untuk `seed=2026` pukul `22:00`, commit per kartu, update `PROGRESS.md`, berhenti.

### SESI 3 — Skenario 7 Desember & Mesin Kebutuhan 7 Bencana (`S-03` & `S-04`) ⛔
- **`S-03` Skenario Fisik & Model Bahaya Konseptual:**
  - Implementasikan `scenario.ts` (17 beat), `engines/lahar.ts` (`mdis-lahar-0.1`, `probability_validated=false`), `engines/flood.ts`, dan `engines/impact.ts`.
  - **Tes Wajib:** `scenario-calibration.test.ts` (Sleman 09:00 & Bantul 13:30 masuk rentang target §3.3), `model-labels.test.ts`.
- **`S-04` Mesin Kebutuhan 7 Jenis Bencana:**
  - Implementasikan `engines/needsProfile.ts` + UI 3 tab (Kompetensi, SPM, Fasilitas), tombol `"Rumus"`, dan penanda kapasitas `unknown`.
  - **Tes Wajib:** `needs-profile.test.ts` (7 profil berbeda, 5 kalurahan $\ge 3$ Posyan, psikososial clamp 8–20, `unknown` tidak dihitung tersedia, 3 standar Sphere `BERSUMBER`).
  - **Gerbang ⛔:** Commit per kartu, update `PROGRESS.md`, berhenti.

### SESI 4 — Tingkat Siaga BMKG & Kelas Respons C/B/A (`S-05`) ⛔
- **`S-05` Siaga, Kelas Respons, & What-If Kelas A:**
  - Implementasikan `engines/siaga.ts`, `engines/responseClass.ts`, endpoint `what-if`, halaman `/siaga`, dan panel Kelas Respons + Tabel Kriteria.
  - **Tes Wajib:** `siaga.test.ts` (4 kode RGB tepat, hujan 44 mm/jam = `siaga`, `officialStatus` tidak diisi mesin), `response-class.test.ts` (09:30 = `C`, 13:20 = `B`, lintas provinsi = `A`, tidak turun otomatis, eskalasi $> 60$ menit, `what-if` tidak ubah `fingerprint`).
  - **Gerbang ⛔:** Laporkan rasio cukup daerah 09:30 & 13:20, commit, update `PROGRESS.md`, berhenti.

### SESI 5 — Pustaka Aturan & Dua Jalur Komunikasi (`S-06` & `S-07`) ⛔
- **`S-06` Pustaka Aturan:**
  - Implementasikan `engines/rules.ts` (`verifyCitation`, `rulesFor`, `ratify`, deteksi `KONFLIK` `SK264`, ekstraksi LLM opsional / preset luring), seed $\ge 16$ aturan `USULAN`, halaman `/aturan`, dan `<DasarAturan />`.
  - **Tes Wajib:** `rules.test.ts` ($\ge 16$ `USULAN`, semua seed `verifyCitation === "ok"`, tolak kutipan palsu & `KONFLIK`).
- **`S-07` Dua Jalur & Lapor Naik:**
  - Implementasikan `engines/lanes.ts` & halaman `/jalur` (2 kolom + status tanda terima + eskalasi merah).
  - **Tes Wajib:** `lanes.test.ts` (MDMC terbitkan instruksi → HTTP 422, PRM hanya terima dari PCM, koordinasi catat `dasarPersetujuan`, eskalasi `>= 30 menit`, lapor naik sampai PP, fallback PWM tanpa MDMC PDM).
  - **Gerbang ⛔:** Commit per kartu, update `PROGRESS.md`, berhenti.

### SESI 6 — QRD, Poskor/Posyan, & Dokumen Draf (`S-08`) ⛔
- **`S-08` QRD, Posko, & Generator DOCX/PDF:**
  - Implementasikan `engines/qrd.ts` ($\le 5$ detik + panel Mengapa + naskah radio), modul `/posko` (Poskorwil/Poskorda/Posyan + 3 syarat relawan), dan generator DOCX/PDF berwatermark `"DRAF · SIMULASI"`.
  - **Tes Wajib:** `qrd.test.ts` ($\le 5$ detik, naskah radio), `posko.test.ts` (Posyan $> 2$ kalurahan → HTTP 422, Poskor luar zona bahaya, 3 syarat relawan, watermark DOCX).
  - **Gerbang ⛔:** Commit, update `PROGRESS.md`, berhenti.

### SESI 7 — Asesmen I–X, SITREP, MEAL, Lazismu, & Kesiapan Pilot (`S-09` & `S-10`) ⛔
- **`S-09` Asesmen, SITREP, Hoaks, & MEAL:**
  - Implementasikan `/asesmen` & `/field` (I–X + simpan luring), `/sitrep` (A–L & WA $\le 1.500$ karakter), panel Hoaks, dan `/meal` (antrean + `FIKIH`).
  - **Tes Wajib:** `sitrep-meal.test.ts` (A–L lengkap, WA $\le 1.500$, angka = `facts.ts`, umpan balik masuk antrean).
- **`S-10` Lazismu & Kesiapan Pilot Nasional:**
  - Implementasikan `/lazismu` dan `/kesiapan-pilot` (skor 5 PDM DIY + National Overview 38 PWM + `LIMITATIONS`).
  - **Tes Wajib:** `lazismu.test.ts` (rekening fiktif Lazismu, laporan publik harian konsisten, tembusan LPB & Lazismu Pusat).
  - **Gerbang ⛔:** Commit per kartu, update `PROGRESS.md`, berhenti.

### SESI 8 — Tur Otomatis 20 Bab (`S-11`) ⛔
- **`S-11` Tur 20 Bab ("Satu Hari di MDMC DIY"):**
  - Bangun `src/components/tour/` (`Stage.tsx` berbasis `<iframe>` same-origin + `postMessage`, `Player.tsx`, `Spotlight.tsx`, `Notes.tsx` via `BroadcastChannel`, `Constellation.tsx`, `Summary.tsx` + PDF 2 halaman), lengkapi `facts.ts`, dan rute `/tur` & `/tur/[bab]`.
  - **Tes Wajib Playwright (`npm run test:e2e`):** `tur-autoplay.spec.ts` (0 console error, `fallbacks === 0`), `tur-angka-sama.spec.ts`, `tur-lompat-bab.spec.ts` (`/tur/14` → `/tur/1` fingerprint identik), `tur-ambil-alih.spec.ts`, `tur-presenter.spec.ts`.
  - **Gerbang ⛔:** Laporkan hasil Playwright & `fingerprint` akhir, commit, update `PROGRESS.md`, berhenti.

### SESI 9 — Audit Akhir, Performa, & Dokumentasi (`S-12`) ⛔
- **`S-12` Mutu Akhir:**
  - Buat `no-dead-buttons.spec.ts` (crawl seluruh rute utama, 0 tombol mati).
  - Verifikasi anggaran performa: `/facts` $\le 300$ ms, `/world/reset` $\le 10$ detik, QRD $\le 5$ detik.
  - Perbarui `README.md`, `docs/USER_MANUAL.md`, dan `docs/LIMITATIONS.md`.
  - **Tes Wajib:** `npm run verify` (`check:static` + `test:unit` + `build` + `test:e2e`) keluar dengan kode `0`.
  - **Gerbang ⛔:** Commit final, tandai proyek **SELESAI** di `PROGRESS.md`, laporkan ringkasan lengkap.

---

## 8. Kriteria Terima Final
1. Aplikasi berjalan 100% di Windows tanpa error dan bisa digunakan penuh dalam kondisi **luring** (Mode Live jatuh ke cache, Tur 20 Bab berjalan lokal).
2. Tur 20 Bab berjalan otomatis tanpa console error dan `fallbacks === 0`; angka di layar, narasi, SITREP, dan PDF identik; dua putaran `seed=2026` menghasilkan `fingerprint` sama.
3. 7 profil bencana menghasilkan kebutuhan berbeda dan dipetakan ke 10 kompetensi, 4 SPM, dan fasilitas; unit `unknown` tidak dihitung tersedia.
4. Tingkat Siaga memakai 4 warna RGB BMKG dan terpisah dari kolom Status Resmi; Kelas Respons C (09:30) dan B (13:20) berjalan sesuai aturan, dan What-If Kelas A tidak mengubah `fingerprint`.
5. MDMC menerbitkan instruksi ditolak HTTP 422; PRM hanya menerima dari PCM; eskalasi `>= 30 menit` berjalan; setiap persetujuan menampilkan `<DasarAturan />` terverifikasi.
6. Tidak ada nama orang nyata, nomor HP nyata, atau rekening bank nyata di seluruh aplikasi.
7. `npm run verify` lulus dengan exit code `0`.