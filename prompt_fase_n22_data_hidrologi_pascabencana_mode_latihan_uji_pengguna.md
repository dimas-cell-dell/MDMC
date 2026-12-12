# PROMPT FASE N22: Data Hidrologi & Cuaca Nyata, Fase Pascabencana (Rehab-Rekon, After Action Review, Arsip SITREP), Mode Latihan (*Tabletop*), dan Uji Pengguna

> **LAMPIRAN L4 dari `prompt_master_n19_n24_eksekusi_berkelanjutan.md`.** Mengikat sebagai spesifikasi Track D. Bila dijalankan lewat prompt induk, **Gerbang ⛔ tidak berlaku** (diganti titik periksa lalu lanjut otomatis); penutupan akhir dilakukan oleh `N24` di prompt induk, bukan oleh `N22-5`.

> **PANDUAN EKSEKUSI AGEN (VS CODE CLAUDE — WINDOWS):**
> - Baca `AGENTS.md` dan `PROGRESS.md` lebih dulu. Pagar Windows, 10 Aturan Domain MDMC, dan TDD berlaku mutlak.
> - **Baseline (pasca N21):** semua tes N19–N21 hijau; sidik jejak simulasi `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` identik; Tur 20 Bab `fallbacks === 0`.
> - Kerjakan `N22-1` s.d. `N22-5` berurutan; 1 kartu = 1 commit (`feat(n22-X): ...`). Catat penyimpangan di `docs/DEVIATIONS.md`.
> - **Kejujuran data adalah aturan utama fase ini:** jika sumber hidrologi tidak dapat diakses tanpa API key atau tidak terbukti ada, **jangan mengarang** — tampilkan `Data tidak tersedia` dan catat di `docs/LIMITATIONS.md`.

---

## 1. Kartu Kerja

### `N22-1` — Data Hidrologi & Cuaca Nyata (Dari Sensor Simulasi ke Pemantauan Dini)
- **Tujuan:** Mode Live memantau kondisi yang mendahului bencana (bukan hanya mencatat kejadian): tinggi muka air sungai, curah hujan, dan peringatan dini berbasis dampak untuk DAS prioritas DIY (Kali Code, Gendol, Boyong, Opak, Oyo).
- **Prosedur wajib sebelum menulis adapter:** untuk tiap kandidat, (1) buktikan endpoint publik dapat diakses **tanpa API key**; (2) simpan sampel respons ke `data/fixtures/`; (3) bila tidak terbukti → tandai `tidak_tersedia`, jangan dipaksakan.
  - Kandidat: pos duga air/TMA (BBWS Serayu-Opak, PUPR), curah hujan pos hujan, **BMKG** prakiraan & peringatan dini cuaca berbasis dampak (perluas adapter nowcast/CAP yang sudah ada), **Open-Meteo** (sudah ada; tambah curah hujan kumulatif 1/3/6 jam per DAS), RainViewer (sudah ada), aktivitas **BPPTKG** Merapi.
- **Implementasi:** adapter dengan pola N18 (`fetchSourceWithConditionalCache`, ETag, *backoff*, timeout ≤ 6 dtk, fallback luring, atribusi). Model data `hydro_observations` (di `opsDb` bila ada dari N21, selain itu DB lokal) berisi `stationId`, `river`, `level`, `unit`, `thresholdSiaga/Awas` **hanya bila bersumber** (jika ambang tidak diketahui → `null`, bukan angka tebakan), `observedAt`, `sourceName`, dan `dataOrigin` jujur. Panel "Pemantauan Dini" di Peta Radar + `/dampak` untuk Mode Live, dengan indikator **tren** (naik/stabil/turun) dari ≥ 3 pembacaan terakhir.
  - **Pemisahan mutlak:** ambang resmi (BMKG/PUPR/BPBD) hanya tampil di kolom `Status Resmi`; saran naik tingkat internal tetap berlabel `Internal MDMC (usulan)`. Warna Tingkat Siaga mengikuti standar RGB BMKG (Aturan §4.9).
  - Data Live **tidak boleh** masuk `facts.ts`/Simulasi.
- **Tes:** parsing dari fixture luring; hitung tren; ambang `null` tidak pernah tampil sebagai `0`; fallback tanpa jaringan; pemisahan resmi vs internal; sidik jejak tidak berubah.
- **Commit:** `feat(n22-1): pemantauan dini hidrologi dan cuaca nyata dengan kejujuran data`

### `N22-2` — Fase Pascabencana: Rehab-Rekon, After Action Review, & Arsip SITREP
- **Implementasi:**
  - **Penutupan insiden** (`lifecycleStatus` → `SELESAI_ARSIP`) membuka *workspace* pascabencana per insiden: (a) **Kaji ulang pascakejadian (AAR)** — formulir terstruktur: apa yang direncanakan, apa yang terjadi, selisih, penyebab, tindakan perbaikan (penanggung jawab = jabatan, bukan nama orang nyata), tenggat; (b) **Rehabilitasi & rekonstruksi** — daftar kebutuhan pemulihan (hunian, sanitasi, sekolah, fasilitas ibadah, mata pencaharian) dengan status, perkiraan biaya (berlabel `SIMULASI` di Simulasi), dan rujukan ke Lazismu; (c) **Arsip SITREP** lintas kejadian (`/arsip`) dengan pencarian, filter jenis bahaya/periode, ekspor DOCX/PDF berwatermark `DRAF · SIMULASI` pada Simulasi.
  - Tindak lanjut AAR yang lewat tenggat memicu pengingat (lewat kotak keluar N21 bila tersedia) dan tampil di Ringkasan Hari.
  - Semua kutipan aturan memakai `<DasarAturan />` berstatus `DISAHKAN`; bila tidak ada → `Belum ada aturan yang disahkan — keputusan ini bersifat demo` (Aturan §4.2).
  - Angka pada Simulasi bersumber dari `facts.ts` (Aturan §4.5); tambahkan fakta baru di sana, bukan di teks.
- **Tes:** alur penutupan → AAR → rehab-rekon → arsip; larangan angka statis; ekspor dokumen berwatermark; RBAC; sidik jejak simulasi tidak berubah (buat data pascabencana Simulasi **tanpa** menulis ke `world_events` kecuali lewat mekanisme dunia yang sudah ada dan terbukti identik 2 putaran).
- **Commit:** `feat(n22-2): fase pascabencana dengan AAR, rehab-rekon, dan arsip SITREP`

### `N22-3` — Mode Latihan *Tabletop* (Pimpinan Melatih Keputusan Tanpa Data Live)
- **Implementasi:** skenario latihan berpemandu di atas dunia Simulasi: fasilitator memilih skenario (tujuh preset bencana DIY yang ada + variasi), "menyuntikkan" kejadian bertahap (*inject*) pada jam dunia tertentu, peserta mengambil keputusan (Kelas Respons, koordinasi vs instruksi lewat Pimpinan, penempatan Poskor/Posyan, QRD) dan sistem mencatat **jalur keputusan + waktu**. Lembar penilaian otomatis (ketepatan jalur komunikasi, kepatuhan larangan instruksi, kecepatan, penggunaan `<DasarAturan />`) dan laporan pascalatihan (PDF `DRAF · SIMULASI`).
  - Terisolasi total: berjalan hanya di Mode Simulasi, tidak menyentuh data Live, deterministik (`createStream(seed, name)`, `worldNow(db)`; dilarang `new Date()/Date.now()/Math.random()` di `src/lib/world/` dan mesin yang dipanggilnya — dijaga `check:static`).
  - Antarmuka mengikuti pola tur (pembuka, jam besar, kontrol jeda/ulang) agar konsisten dengan Fase N19.
- **Tes:** *inject* berjalan deterministik (sidik jejak sama pada seed sama); penilaian benar untuk jalur benar/salah (instruksi MDMC → ditolak 422 dan dihitung sebagai kesalahan); latihan tidak mengubah sidik jejak dunia utama; 0 tombol mati.
- **Commit:** `feat(n22-3): mode latihan tabletop dengan inject deterministik dan lembar penilaian`

### `N22-4` — Uji Pengguna & Instrumen Kegunaan (SUS) Bawaan
- **Implementasi:**
  - Halaman `/uji-pengguna` untuk sesi uji dengan pengurus/relawan: skrip tugas (mis. "temukan insiden banjir terbaru", "tandai berita bukan bencana alam", "buat draf Surat Tugas QRD", "perbarui kapasitas unit"), pencatat waktu-tugas dan keberhasilan, serta kuesioner **SUS** (10 butir) berbahasa Indonesia dengan skor otomatis (rumus standar SUS 0–100).
  - Penyimpanan jawaban **anonim** (tanpa nama/kontak) di `opsDb`; ringkasan agregat (rata-rata SUS, tugas tersulit) di `/kesiapan-pilot`.
  - Tambahkan `docs/PANDUAN-UJI-PENGGUNA.md`: protokol, jumlah partisipan yang disarankan, persetujuan, dan pernyataan bahwa hasil dari data simulasi **bukan** bukti kesiapan operasional.
- **Tes:** rumus SUS benar pada kasus acuan (mis. semua jawaban netral ⇒ 50; semua ideal ⇒ 100); anonimitas (tidak ada kolom identitas); halaman tanpa tombol mati.
- **Commit:** `feat(n22-4): instrumen uji pengguna dan skor SUS`

### `N22-5` — Regresi Penuh, Dokumentasi, & Penutupan Seluruh Fase N19–N22 ⛔
- **Verifikasi:** `npm.cmd run verify` exit `0`; sidik jejak simulasi identik; Tur 20 Bab otomatis `fallbacks === 0`; audit tombol mati mencakup seluruh rute baru; seluruh Mode Simulasi tetap berjalan penuh tanpa internet.
- Perbarui `PROGRESS.md`, `README.md`, `docs/USER_MANUAL.md`, `docs/LIMITATIONS.md` (sumber hidrologi yang `tidak_tersedia`, batas validitas uji), `docs/NASKAH-PRESENTER.md`.
- **Commit:** `feat(n22-5): regresi penuh fase N22 dan penutupan N19-N22`
- **Gerbang ⛔:** berhenti dan laporkan hasil nyata (jumlah tes, status build, sidik jejak, daftar sumber hidrologi yang tersedia vs tidak tersedia).

## 2. Kriteria Terima Final Fase N22

1. Pemantauan dini hidrologi/cuaca Mode Live hanya memakai sumber yang terbukti dapat diakses; yang tidak ada tampil jujur sebagai `Data tidak tersedia`; ambang tak dikenal tidak pernah tampil sebagai angka.
2. Insiden yang ditutup membuka AAR, rehab-rekon, dan masuk arsip SITREP yang dapat dicari dan diekspor.
3. Mode Latihan *tabletop* berjalan deterministik, terisolasi dari Live, dengan lembar penilaian otomatis.
4. Instrumen SUS dan protokol uji pengguna tersedia dengan jawaban anonim.
5. Seluruh tes lama dan baru lulus lewat `npm.cmd run verify`; sidik jejak simulasi tetap `95b4a7c1…e4e920`.
