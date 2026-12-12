# PROMPT FASE N17: Penugasan Konfirmasi Lapangan Relawan (Ground Check), Fusi Eskalasi BMKG × Berita Dampak Nyata, & Perbaikan Presisi Nowcast

> **PANDUAN EKSEKUSI AGEN (ANTIGRAVITY IDE — WINDOWS):**
>
> * Baca `AGENTS.md` dan `PROGRESS.md` terlebih dahulu sebelum menulis kode.
>
> * Patuhi seluruh konstitusi di `AGENTS.md`: pagar teknis Windows (dilarang perintah shell Linux seperti `rm -rf`, `grep`, `export`; dilarang menambah dependensi native C++; wajib `npm scripts`, `cross-env`, `path.join`, driver `@libsql/client`), disiplin **TDD** (`RED -> GREEN -> REFACTOR`), **Verification Before Completion**, serta 10 aturan domain mutlak MDMC (status internal MDMC tidak pernah mengaku status resmi BMKG/BNPB, larangan instruksi oleh lembaga HTTP 422, tanpa nama orang nyata, determinisme Mode Simulasi `seed=2026`).
>
> * **Zero Regression:** Seluruh fitur & tes lama (`S-00`–`S-12`, `RUX`, `N12`–`N16`, `MapLegend`, dan konsistensi `fingerprint` Tur 20 Bab) **wajib tetap lulus 100%**.
>
> * Kerjakan berurutan dari kartu **`N17-1`** sampai **`N17-4`**. Setiap kartu ditutup dengan tes lulus (`0 failed`) dan 1 `git commit`.

---

## 1. Latar Belakang Masalah & Tujuan Fase N17

Berdasarkan inspeksi langsung pada Mode Pantau Live, ditemukan empat celah operasional yang perlu dituntaskan agar alur komando MDMC benar-benar akurat dan sesuai prosedur lapangan:

1. **Peringatan Dini Cuaca (BMKG Nowcast CAP) belum memiliki alur Penugasan Konfirmasi Relawan (*Ground Check*):**
   * Data BMKG Nowcast (`Hujan Lebat disertai Petir`) tetap perlu menampilkan **potensi paparan indikatif** (jiwa, pengungsi, luas $\text{km}^2$, kalurahan), tetapi pengerahan penuh QRD seharusnya baru dipicu setelah ada **konfirmasi bencana nyata** dari laporan relawan di lapangan atau berita resmi terverifikasi.
   * Diperlukan fitur langsung di `Command Drawer` untuk **menugaskan relawan (TRC MDMC setempat) melakukan konfirmasi keadaan**, lengkap dengan status tiket, batas waktu lapor, instruksi siap salin ke WhatsApp/Radio, serta formulir input hasil konfirmasi (`Terkonfirmasi Bencana` vs. `Terkonfirmasi Aman`).

2. **Berita bencana nyata dari media kredibel regional luput dari peta (kasus *"Lampahan Aceh Kembali Diterjang Banjir Bandang, Kayu dan Lumpur Tutup Jalur Nasional"* — Kompas.com Regional, 6 Des 2026):**
   * Terjadi karena 5 faktor: jendela RSS terlalu sempit (`when:1d`), kamus *event verbs* belum mengenali kata kerja pasif/singkat judul berita (`diterjang`, `tutup jalur`), nama lokasi lokal (`Lampahan`) belum dipetakan ke kabupaten (`Bener Meriah, Aceh`), berita tunggal media arus utama terkunci di Tier 3, serta belum adanya **Fusi Eskalasi (BMKG Nowcast × Berita Dampak Nyata)**.

3. **Bug parsing zona waktu BMKG CAP XML:**
   * Timestamp BMKG `2026-12-08T00:43:00+08:00` (WITA) sebelumnya terformat menjadi `07/12/2026 16:43 WIB` (selisih 7 jam karena terpotong ke UTC). Seharusnya tampil akurat sebagai **`07/12/2026 23:43 WIB`**.

4. **Bug routing QRD lintas pulau pada kejadian luar DIY:**
   * Untuk peringatan di Kalimantan Timur, footer `Command Drawer` sebelumnya menghitung mobilisasi armada darat DIY (`ETA ±2091 mnt`). Seharusnya kejadian luar DIY otomatis diarahkan ke **Koordinasi & Penugasan Relawan MDMC Wilayah (PWM) setempat**, bukan armada darat DIY.

---

## 2. Spesifikasi Teknis Rinci

### 2.1 Skema Database & API Penugasan Konfirmasi Relawan (`VerificationAssignment`)

1. **Tabel Drizzle / SQLite (`src/db/schema.ts`):**
   Tambahkan tabel `verification_assignments` dengan kolom:
   * `id` (`text`, primary key, UUID/slug deterministik)
   * `incidentId` (`text`, not null, terindeks)
   * `incidentTitle` (`text`, not null)
   * `regionName` (`text`, not null — mis. `Kalimantan Timur` atau `Sleman, DIY`)
   * `hazardType` (`text`, not null)
   * `assignedUnit` (`text`, not null — mis. `TRC MDMC PDM Sleman` untuk DIY, atau `TRC MDMC PWM Kalimantan Timur` untuk luar DIY)
   * `assigneeName` (`text`, not null — gunakan jabatan/nama fiktif demo)
   * `assigneeContact` (`text`, nullable — nomor fiktif/kanal radio)
   * `deadlineMinutes` (`integer`, default `45`)
   * `checklistJson` (`text`, not null — JSON array item cek: `genangan_banjir`, `longsor_pohon_tumbang`, `kerusakan_rumah_akses`, `korban_pengungsi`, `foto_dan_gps`)
   * `notes` (`text`, nullable)
   * `status` (`text`, not null — `'ASSIGNED' | 'IN_PROGRESS' | 'CONFIRMED_DISASTER' | 'CONFIRMED_SAFE' | 'EXPIRED'`)
   * `resultSummary` (`text`, nullable)
   * `confirmedHazardType` (`text`, nullable — memungkinkan eskalasi mis. dari `cuaca_ekstrem` ke `banjir_bandang`)
   * `confirmedAffected` (`integer`, nullable)
   * `confirmedDisplaced` (`integer`, nullable)
   * `confirmedSource` (`text`, nullable — `'RELAWAN' | 'BERITA_RESMI' | 'OTORITAS'`)
   * `createdAt` (`text`, ISO timestamp)
   * `updatedAt` (`text`, ISO timestamp)

2. **Endpoint REST (`src/app/api/v1/verification-assignments/`):**
   * `GET /api/v1/verification-assignments?incidentId=<id>`: Mengembalikan daftar tiket penugasan beserta status terbarunya.
   * `POST /api/v1/verification-assignments`:
     * Memvalidasi peran pengirim (`x-mdis-role`, tolak peran yang tidak berwenang dengan HTTP 403).
     * Menyimpan tiket penugasan baru dengan status `'ASSIGNED'`.
     * Menghasilkan teks `whatsappMessage` dan `radioScript` siap kirim yang memuat lokasi, jenis peringatan, daftar cek lapangan, batas waktu, dan tautan pelaporan `/field?assignmentId=<id>`.
   * `PATCH /api/v1/verification-assignments/[id]`:
     * Memperbarui status tiket menjadi `'IN_PROGRESS'`, `'CONFIRMED_DISASTER'`, atau `'CONFIRMED_SAFE'`.
     * Jika `'CONFIRMED_DISASTER'`, simpan `confirmedHazardType`, `confirmedAffected`, `confirmedDisplaced`, dan `resultSummary` agar `Command Drawer` langsung memperbarui angka dampak dan membuka tombol pengerahan QRD penuh.

3. **Sinkronisasi Otomatis dengan `/api/v1/field-reports` & Berita Resmi:**
   * Jika halaman `/field` dibuka dengan `?assignmentId=<id>`, otomatis isi lokasi, jenis bencana, dan tautkan laporan lapangan ke tiket tersebut saat dikirim.
   * Jika suatu kejadian BMKG Nowcast sudah mengalami **Fusi Eskalasi** dengan berita dampak nyata (lihat §2.3), tandai otomatis `confirmationState = 'CONFIRMED_BY_NEWS'`.

---

### 2.2 Pembaruan UI `Command Drawer` (Tab `Dampak` & Footer Bawah)

Perbarui komponen `CommandDrawer.tsx` sesuai tata letak eksisting:

1. **Header & 4 Kartu Dampak Indikatif (Tetap Ditampilkan):**
   * Untuk item **BMKG Nowcast** yang belum dikonfirmasi relawan atau berita resmi dampak bencana:
     * Ubah lencana status dari `Aktif Terkonfirmasi` menjadi **`Peringatan Dini · Perlu Konfirmasi`** (warna amber/biru tegas).
     * Keempat kartu angka (`Perkiraan Jiwa Terdampak`, `Estimasi Pengungsi`, `Luasan Terdampak`, `Kalurahan Terdampak`) **tetap dihitung dan ditampilkan**, tetapi tambahkan sub-header/label jelas di atas grid: **`Potensi Paparan Indikatif (Menunggu Konfirmasi Lapangan)`**.

2. **Kartu "Verifikasi Lapangan & Penugasan Relawan" (Tepat di Bawah Banner Biru pada Tab `Dampak`):**
   * **Saat belum ditugaskan (`UNASSIGNED`):** Menampilkan ringkasan status *"Belum ada konfirmasi bencana dari relawan lapangan atau berita resmi"* + tombol sekunder cepat *"Tugaskan Relawan"*.
   * **Saat sudah ditugaskan (`ASSIGNED` / `IN_PROGRESS`):** Menampilkan nama unit TRC yang ditugaskan, nama petugas, hitung mundur batas waktu lapor, daftar cek (*checklist*), tombol **"Salin Instruksi WhatsApp"** (dengan umpan balik `"Tersalin ✓"`), tautan **"Buka Form Lapangan (`/field`)"**, dan tombol **"Input Hasil Konfirmasi Relawan"** (membuka form cepat di tempat untuk memilih *Terkonfirmasi Bencana* atau *Terkonfirmasi Aman*).
   * **Saat `CONFIRMED_DISASTER`:** Menampilkan kartu hijau/merah tegas dengan ringkasan fakta lapangan (sumber: Relawan / Berita Resmi), angka dampak terkonfirmasi, dan jenis bencana teraktual (mis. naik dari *Cuaca Ekstrem* → *Banjir Bandang*).
   * **Saat `CONFIRMED_SAFE`:** Menampilkan kartu hijau tenang **`Terkonfirmasi Aman (Pantau Cuaca)`** beserta catatan relawan bahwa kondisi hanya hujan deras tanpa korban/kerusakan.

3. **Tombol Aksi Utama di Footer Bawah (Berubah Dinamis):**
   * **Kondisi 1 — Nowcast / Belum Terkonfirmasi Bencana:**
     * Tombol utama berwarna amber/emerald: **`Tugaskan Relawan Konfirmasi Lapangan (Ground Check)`**.
     * Mengklik tombol ini membuka modal/panel form penugasan langsung di dalam drawer (Unit TRC otomatis terisi sesuai provinsi/kabupaten kejadian, input nama koordinator/relawan, pilihan batas waktu `30 / 45 / 60 menit`, centang checklist verifikasi, catatan, dan tombol **"Kirim Tugas Konfirmasi"**).
   * **Kondisi 2 — Sudah `CONFIRMED_DISASTER` (oleh Relawan atau Fusi Berita Resmi):**
     * Tombol utama otomatis kembali menjadi **`Kerahkan Relawan (QRD) & Terbitkan Surat Tugas`**.
   * **Kondisi 3 — Luar DIY (Routing QRD Nasional):**
     * Jika kejadian berada di luar 5 Kabupaten/Kota DIY (mis. Kalimantan Timur, Aceh), **dilarang** menampilkan `ETA ±2091 mnt` dari armada darat DIY.
     * Ganti baris status QRD footer menjadi: **`Koordinasi Nasional: MDMC Wilayah (PWM [Nama Provinsi])`** (bukan hitung jarak darat dari Yogyakarta), dan unit DIY hanya ditampilkan sebagai opsi *Dukungan Nasional* bila skala mencapai **Kelas A**.

4. **Perbaikan Tampilan Tautan Sumber BMKG CAP:**
   * Parse dan tampilkan masa berlaku (`Effective` – `Expires` dalam WIB), `Urgency`, `Severity`, dan `Certainty` secara rapi di Tab `Dampak`.
   * Jika tag `<web>` tersedia di XML CAP (mis. `nowcasting.bmkg.go.id`), arahkan tombol utama **"Buka Sumber Resmi BMKG"** ke URL publik tersebut, dan sediakan tautan sekunder kecil **"Lihat Data Mentah CAP (XML)"** untuk audit teknis.

---

### 2.3 Pertajam Deteksi Berita & Fusi Eskalasi BMKG × Media (Solusi Kasus Lampahan Aceh)

Perbarui pipeline agregasi berita di `src/lib/live/`:

1. **Pencocokan Kata Dasar (*Morphological Stemming*) untuk *Event Verbs* (`newsFilterLexicon.ts` & `newsFilterEngine.ts`):**
   * Jangan hanya mencocokkan bentuk kata aktif (`menerjang`, `menutup akses`). Tambahkan pencocokan kata dasar/regex morfologi agar menangkap bentuk pasif (`di-` / `ter-`) dan gaya singkat judul berita Indonesia:
     * `terjang` → `menerjang`, `diterjang`, `terjang`
     * `landa` → `melanda`, `dilanda`
     * `rendam` / `genang` → `merendam`, `terendam`, `direndam`, `genangi`, `menggenangi`
     * `timbun` / `timpa` → `menimbun`, `tertimbun`, `menimpa`, `tertimpa`
     * `sapu` / `hanyut` → `menyapu`, `tersapu`, `disapu`, `hanyut`, `terseret`
     * Pola akses terputus: `(tutup|menutup|putus|memutus|lumpuh|melumpuhkan)\s+(jalur|jalan|akses|jembatan|lintas)` → menangkap **`tutup jalur nasional`**, `putus akses`, `lumpuhkan jalan lintas`.
   * Tambahkan *Impact Cues* khusus banjir bandang & longsor: `kayu dan lumpur`, `material lumpur`, `gelondongan kayu`, `arus deras`, `air bah`, `jalur nasional`, `jalan lintas`.

2. **Perluas Jendela RSS & Kueri Media Kredibel Regional (`newsScraper.ts`):**
   * Ubah jendela Google News RSS nasional dari `when:1d` menjadi **`when:3d`** (72 jam) agar bencana besar kemarin yang masih ditangani tidak langsung hilang.
   * Pecah penarikan berita nasional menjadi kueri terfokus (termasuk kueri khusus *Banjir Bandang & Longsor* serta kueri dengan *whitelist* media kredibel `regional.kompas.com`, `antaranews.com`, `detik.com`, `cnnindonesia.com`, `tempo.co`, `republika.co.id`) agar berita daerah (Aceh, Sumatra, Kalimantan, Sulawesi, Papua) tidak tenggelam oleh berita Jabodetabek.
   * Baca **judul + `<description>` / *lead* paragraf pertama** (termasuk *dateline* seperti `BENER MERIAH, KOMPAS.com —`) saat melakukan ekstraksi lokasi dan *impact cues*.

3. **Pengayaan Geocoder Nasional (`indonesiaGeocoder.ts`):**
   * Tambahkan pemetaan lokasi/kecamatan/koridor rawan bencana nasional penting (termasuk **`lampahan` → `Kabupaten Bener Meriah, Aceh`**) ke kamus geocoder.
   * Jika judul memuat nama provinsi valid (`Aceh`) + lokasi lokal yang belum terdaftar, jangan dibuang—petakan pada tingkat provinsi dengan metadata `localMention` dan ekstrak kabupaten dari *lead* berita bila tersedia.

4. **Fusi Eskalasi *Sensor-to-News* & *Fast-Track* Media Whitelist (`trustEngine.ts`):**
   * **Fusi Eskalasi BMKG × Media:** Jika di provinsi/kabupaten yang sama dalam $\le 48$ jam sudah aktif **BMKG Nowcast CAP (Tier 1)** DAN masuk minimal **1 berita dari Media Kredibel Whitelist** (Kompas, Antara, Detik, CNN Indonesia, Tempo, Republika) yang lolos filter ketat `N13` dengan bukti dampak fisik nyata (`banjir bandang`, `lumpur`, `tutup jalur`, `jembatan putus`, `mengungsi`), maka:
     * Otomatis **eskalasi** jenis bencana dari `cuaca_ekstrem` → jenis dampak aktual (`banjir_bandang` / `banjir` / `longsor`).
     * Naikkan ke **`TIER_2_TERKONFIRMASI`** dengan `confirmationState = 'CONFIRMED_BY_NEWS'` dan gabungkan kedua sumber (BMKG CAP + tautan artikel media) di `corroboratingSources[]`.
   * ***Fast-Track* Media Whitelist Dampak Keras:** Jika sebuah berita berasal dari **Media Kredibel Whitelist**, memiliki skor dampak keras tinggi (`score >= 6`, 0 *negative keywords*, ada dampak fisik/korban nyata), maka langsung naik ke **`TIER_2_TERKONFIRMASI`** (label: *"Terkonfirmasi Media Kredibel · Menunggu Kaji Cepat Relawan"*) agar tidak terjebak tersembunyi di Tier 3. Berita mitigasi/pencegahan/anggaran/luar negeri (`N13`) tetap **100% ditolak**.

---

### 2.4 Perbaikan Parsing Zona Waktu BMKG CAP (`bmkgNowcastSource.ts`)

* Gunakan helper format waktu eksplisit `formatWibTimestamp(isoString)` berbasis `Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', ... })` yang mempertahankan offset asli (`+07:00`, `+08:00`, `+09:00`).
* Verifikasi contoh nyata: `2026-12-08T00:43:00+08:00` → **`07/12/2026 23:43 WIB`** (bukan `16:43 WIB`).

---

## 3. Kartu Kerja Eksekusi (`N17-1` s.d. `N17-4`)

Kerjakan secara berurutan mengikuti siklus TDD (`RED -> GREEN -> REFACTOR`).

### `N17-1` — Perbaikan Filter Morfologi, Geocoder Nasional, Fusi Eskalasi BMKG × Media, & Zona Waktu CAP
* **Implementasi:**
  * Perbarui `newsFilterLexicon.ts`, `newsFilterEngine.ts` (stemming pasif `diterjang`, pola `tutup jalur nasional`, impact cues `kayu dan lumpur`), `newsScraper.ts` (`when:3d`, kueri terfokus + baca *lead*), `indonesiaGeocoder.ts` (`lampahan` → `Bener Meriah, Aceh`), `trustEngine.ts` (Fusi Eskalasi BMKG × Media & *Fast-Track* Media Whitelist), serta `bmkgNowcastSource.ts` (perbaikan zona waktu WIB + ekstraksi `<web>` & masa berlaku).
* **Tes Wajib (`npm run test:unit` — `tests/unit/n17-fusion-and-timezone.test.ts`):**
  1. **Regresi Kasus Nyata Kompas Lampahan Aceh:** Judul `"Lampahan Aceh Kembali Diterjang Banjir Bandang, Kayu dan Lumpur Tutup Jalur Nasional"` (sumber `Kompas.com`) **WAJIB LOLOS**, terpetakan ke `Bener Meriah, Aceh`, dan naik ke `TIER_2_TERKONFIRMASI`.
  2. **Fusi Eskalasi:** BMKG Nowcast `Hujan Lebat disertai Petir di Aceh` + berita Kompas Lampahan Aceh → tergabung menjadi 1 insiden `banjir_bandang` dengan 2 sumber konfirmasi (BMKG + Kompas).
  3. **Zero Regression Anti-False Positive:** Berita `"Cegah Longsor, DLH Kulon Progo Tanam 6.260 Pohon"`, `"BPBD Kulon Progo Gunakan Rp100 Juta"`, dan `"Banjir Bandang Nepal - ANTARA News Yogyakarta"` tetap **100% DITOLAK**.
  4. **Zona Waktu CAP:** `2026-12-08T00:43:00+08:00` menghasilkan `07/12/2026 23:43 WIB`.
* **Commit:** `feat(n17-1): morphological news filter, BMKG-to-news escalation fusion, and CAP WIB timezone fix`

### `N17-2` — Skema DB & API Penugasan Konfirmasi Relawan (`verification_assignments`) + Fix Routing QRD Luar DIY
* **Implementasi:**
  * Tambahkan tabel `verification_assignments` di `src/db/schema.ts`, jalankan `npm run db:push`, dan buat endpoint `GET/POST /api/v1/verification-assignments` serta `PATCH /api/v1/verification-assignments/[id]` (lengkap dengan generator pesan WhatsApp/Radio & validasi RBAC).
  * Perbaiki kalkulasi QRD luar DIY agar merekomendasikan `MDMC Wilayah (PWM [Provinsi])` alih-alih menampilkan `ETA ±2091 mnt` armada darat DIY.
* **Tes Wajib (`npm run test:unit` — `tests/unit/verification-assignments.test.ts`):**
  1. `POST` membuat tiket `ASSIGNED` dengan `whatsappMessage` valid; peran tidak berwenang ditolak HTTP 403.
  2. `PATCH` mengubah status ke `CONFIRMED_DISASTER` (dengan update jumlah terdampak & jenis bencana) dan `CONFIRMED_SAFE`.
  3. Kejadian di Kalimantan Timur tidak mengembalikan ETA darat DIY ribuan menit, melainkan rekomendasi koordinasi PWM Kalimantan Timur.
  4. Pastikan seluruh record uji dibersihkan di `afterAll` agar tidak mengotori database dev.
* **Commit:** `feat(n17-2): volunteer field verification assignment API and out-of-DIY QRD routing fix`

### `N17-3` — UI `Command Drawer`: Penugasan Relawan Ground Check & Tampilan Nowcast ⛔
* **Implementasi:**
  * Perbarui `CommandDrawer.tsx`:
    * Tetap tampilkan 4 kartu dampak indikatif untuk BMKG Nowcast dengan label *"Potensi Paparan Indikatif (Menunggu Konfirmasi Lapangan)"* dan lencana header *"Peringatan Dini · Perlu Konfirmasi"*.
    * Tambahkan kartu **Verifikasi Lapangan & Penugasan Relawan** tepat di bawah banner info biru pada Tab `Dampak` (status tiket, tombol salin instruksi WA, tautan `/field?assignmentId=...`, dan modal/form input hasil konfirmasi).
    * Jadikan tombol footer utama dinamis: **`Tugaskan Relawan Konfirmasi Lapangan (Ground Check)`** saat belum terkonfirmasi → berubah otomatis menjadi **`Kerahkan Relawan (QRD) & Terbitkan Surat Tugas`** setelah `CONFIRMED_DISASTER`.
    * Hubungkan halaman `/field` agar mengenali query `?assignmentId=...` dan otomatis memperbarui tiket saat laporan relawan dikirim.
* **Verifikasi:** Jalankan `npm run test:unit`, `npm run check:static`, dan `npm run build` hingga exit code `0`.
* **Commit:** `feat(n17-3): volunteer ground-check assignment UI in Command Drawer and dynamic QRD footer`
* **Gerbang ⛔:** Berhenti dan laporkan hasil build & unit test jika menjalankan bertahap, atau lanjut ke `N17-4`.

### `N17-4` — Pengujian E2E Playwright, Regresi Penuh, & Update `PROGRESS.md`
* **Implementasi & Tes Playwright (`tests/e2e/n17-ground-check-and-fusion.spec.ts`):**
  1. Buka `/` pada Mode Live, klik kejadian BMKG Nowcast → pastikan 4 kartu dampak indikatif tetap tampil, jam terformat WIB dengan benar, lencana menunjukkan perlu konfirmasi, dan tombol utama footer adalah **`Tugaskan Relawan Konfirmasi Lapangan (Ground Check)`**.
  2. Klik tombol penugasan, isi dan kirim tiket ke relawan → pastikan status kartu berubah menjadi **Relawan Ditugaskan** dan tombol **Salin Instruksi WhatsApp** tampil.
  3. Masukkan hasil konfirmasi **`Terkonfirmasi Bencana`** → pastikan status naik ke **Bencana Terkonfirmasi** dan tombol footer otomatis berganti menjadi **`Kerahkan Relawan (QRD) & Terbitkan Surat Tugas`**.
  4. Pastikan data uji dibersihkan setelah tes selesai.
* **Regresi Penuh:** Jalankan `npm run verify` (`check:static` + `test:unit` + `build` + seluruh `test:e2e`) hingga **exit code 0**.
* **Perbarui `PROGRESS.md`:** Tambahkan seksi `Fase N17 (Konfirmasi Relawan Ground Check & Fusi Eskalasi Berita)` dengan centang `N17-1`–`N17-4`, hash commit, dan total tes lulus.
* **Commit:** `feat(n17-4): e2e verification for ground-check workflow, news fusion, and progress update`

---

## 4. Kriteria Terima Final Fase N17

1. Kejadian BMKG Nowcast tetap menampilkan 4 kartu **Potensi Paparan Indikatif**, tetapi memiliki alur **Penugasan Relawan Konfirmasi Lapangan (*Ground Check*)** lengkap di `Command Drawer` (tiket, salin instruksi WA, input hasil konfirmasi) sebelum memicu pengerahan penuh QRD.
2. Berita bencana keras dari media kredibel regional seperti *"Lampahan Aceh Kembali Diterjang Banjir Bandang, Kayu dan Lumpur Tutup Jalur Nasional"* terdeteksi akurat (morfologi pasif + geocoding lokal + jendela 72 jam) dan melakukan **Fusi Eskalasi** dengan peringatan dini BMKG di wilayah yang sama, tanpa meloloskan berita mitigasi/anggaran/luar negeri.
3. Waktu BMKG CAP (`+07:00`/`+08:00`/`+09:00`) terkonversi akurat ke WIB, dan kejadian luar DIY tidak lagi menampilkan ETA darat ribuan menit dari DIY.
4. Seluruh tes lama dan tes baru lulus 100% melalui `npm run verify`.