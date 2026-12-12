# Audit Filter Berita Bencana Alam (Fase N20)

> Dokumen kerja kartu `N20-1` (angka **SEBELUM** perbaikan), dilengkapi pada `N20-2` s.d. `N20-6` (angka **SESUDAH**).
> Semua angka di bawah dihasilkan oleh `npm.cmd run audit:news` pada commit sebelum `N20-2`, bukan perkiraan.

## 1. Tujuan dan cara menjalankan

Filter berita (`src/lib/live/newsFilterEngine.ts` + prasaring di `newsScraper.ts`) harus meloloskan **hanya kejadian bencana alam aktual** dari 12 `HazardType` MDIS (atau peringatan dini resmi yang aktif), dan menolak sisanya. Sebelum N20 belum ada ukuran objektif; audit ini menyediakannya.

| Perintah | Fungsi |
|---|---|
| `npm.cmd run audit:news` | Laporan teks lengkap: matriks kesalahan, presisi/recall, kebocoran per kategori tolak, recall per bahaya, daftar *false positive*/*false negative*. |
| `npm.cmd run audit:news -- --json` | Keluaran JSON (metrik + daftar FP/FN) untuk alat lain. |
| `npm.cmd run audit:news -- --strict` | Exit code 1 bila ambang mutu belum terpenuhi. |
| `npm.cmd run audit:news -- --max-list=10` | Membatasi daftar FP/FN yang dicetak. |
| `npm.cmd run test:unit -- tests/unit/n20-news-golden.test.ts` | Tes otomatis struktur golden set, rumus metrik, determinisme, dan ambang mutu. |

Audit **tidak memakai jaringan, database, jam sistem, maupun acak**; dua putaran menghasilkan keluaran identik (dijaga tes).

## 2. Metode

### 2.1 Golden set (`data/fixtures/news-golden.json`, versi 1)

253 butir berlabel manual: **97 positif** (`LOLOS`) dan **156 negatif** (`TOLAK`).

* **Positif:** tersebar di 12 jenis bahaya (7–10 butir per jenis); 31 butir (32%) berwilayah DIY. Termasuk pola yang sulit: kejadian tanpa kata kerja baku ("Gempa M 5,3 ... dirasakan"), awan panas, titik panas, dampak lewat kata "rusak/hancur", lokasi tingkat kabupaten, dan peringatan dini resmi yang spesifik.
* **Negatif:** 8 kategori tolak pada tabel cakupan L2 §2, 17–22 butir per kategori (syarat ≥ 8). Sebagian besar *negatif keras*, yaitu memuat kata bahaya/dampak/BPBD/pengungsi tetapi bukan kejadian bencana alam.
* **Metadata:** `id`, `title`, `snippet`, `publisher`, `pubDate` (ISO), `expected`, serta `hazard`+`region` (positif) atau `rejectCategory` (negatif). `referenceNow` tetap (`2026-12-12T05:00:00Z`) agar uji usia berita pada `N20-2` deterministik.
* **Sintetis dan ditulis sendiri.** Judul/cuplikan bukan kutipan artikel dan tidak memuat nama orang; nama penerbit hanya label metadata untuk menguji pembersihan nama penerbit. Pola judul dipelajari dari **satu** tangkapan RSS nyata pada 2026-12-13 (Google News ×3 efektif, ANTARA, ANTARA Yogyakarta, CNN Indonesia), lalu ditulis ulang. Tangkapan mentah **tidak disimpan di repo** (master I-19: tidak mengomit tangkapan berhak cipta) — lihat `docs/DEVIATIONS.md` N20-1.
* **Label ditetapkan dari definisi cakupan**, bukan dari keluaran mesin (tidak ada pelabelan sirkular).

### 2.2 Kebijakan label (keputusan untuk kasus abu-abu)

| Jenis berita | Label | Alasan |
|---|---|---|
| Laporan kejadian aktual 12 bahaya di Indonesia dengan bukti kejadian/dampak, usia ≤ 72 jam | `LOLOS` | Inti cakupan. |
| Dampak lanjutan yang memuat fakta kejadian (rumah rusak, korban, pengungsi) | `LOLOS` | Masih kejadian aktual; digabung sebagai sumber pendukung (dedupe `N20-2`). |
| Peringatan dini **resmi** yang spesifik (jenis bahaya + rentang tanggal + wilayah), atau peringatan tsunami setelah gempa | `LOLOS` | "Peringatan resmi aktif" termasuk cakupan L2 §2. |
| Prakiraan cuaca umum / imbauan "potensi ... diimbau waspada" tanpa kejadian | `TOLAK` (`seremonial`) | Bukan kejadian. |
| Simulasi, gladi, apel siaga, pengukuhan kampung siaga, dies natalis, seminar | `TOLAK` (`seremonial`) | Kegiatan. |
| Penyaluran bantuan / kunjungan pejabat tanpa fakta kejadian baru | `TOLAK` (`seremonial`) | Bukan kejadian baru; sudah tercakup berita kejadiannya. |
| Anggaran, BTT, APBD, pernyataan kebijakan, penetapan status tanpa kejadian | `TOLAK` (`anggaran_kebijakan`) | |
| "N tahun lalu", kilas balik, arsip, **dan berita lebih tua dari ambang usia 72 jam** | `TOLAK` (`retrospektif_usang`) | Bukan kejadian terkini. |
| Kisah inspiratif, opini, editorial, promosi/wisata | `TOLAK` (`opini_advertorial`) | Bukan laporan kejadian. |
| Kebakaran gedung/pasar/rumah, kecelakaan, ledakan gas/pabrik, keracunan, kriminal, kerusuhan, wabah | `TOLAK` (`bukan_bencana_alam`) | Bukan bencana alam (kecuali karhutla). |
| Banjir promo/pesanan, gempa politik, tsunami PHK, badai PHK, erupsi kemarahan | `TOLAK` (`metafora`) | Kiasan. |
| Hoaks, klarifikasi, bantahan, cek fakta | `TOLAK` (`hoaks`) | Bukan kejadian. |
| Bencana luar negeri | `TOLAK` (`luar_cakupan`) | Di luar cakupan geografis. |

### 2.3 Jalur yang diukur

Identik dengan `fetchNewsIncidents` pada commit `ff98bbc`: **prasaring kosakata** (`isDisasterRelevant`) → **`evaluateNewsRelevance`** (diterima bila `accepted` atau `hasResolutionSignal`) → **`geocodeCleanNewsText`** (tanpa fallback DIY). Lapis AI Gemini opsional tidak diukur karena butuh kunci dan jaringan.

## 3. Angka SEBELUM perbaikan

### 3.1 Ringkasan

| Ukuran | Hasil | Ambang | Status |
|---|---|---|---|
| Matriks | TP = 68 · FP = 14 · FN = 29 · TN = 142 | — | — |
| **Presisi** | **82,9%** | ≥ 95% | GAGAL |
| **Recall** | **70,1%** | ≥ 85% | GAGAL |
| F1 / akurasi | 76,0% / 83,0% | — | — |
| FP kategori `bukan_bencana_alam` | 2 (N129, N130) | 0 | GAGAL |
| FP kategori `metafora` | 1 (N018) | 0 | GAGAL |
| FP kategori `seremonial` | 0 | 0 | LULUS |
| Akurasi klasifikasi jenis bahaya (informatif) | 65/68 (95,6%) | — | — |

Tes `tests/unit/n20-news-golden.test.ts` membuktikan RED pada empat asersi (presisi, recall, `bukan_bencana_alam`, `metafora`); lihat §6.

### 3.2 Kebocoran per kategori tolak (negatif yang salah lolos)

| Kategori | Bocor / total | Catatan |
|---|---|---|
| `bukan_bencana_alam` | 2/22 (9,1%) | kritis |
| `metafora` | 1/22 (4,5%) | kritis |
| `seremonial` | 0/22 | kritis |
| `anggaran_kebijakan` | 0/18 | |
| `retrospektif_usang` | **8/19 (42,1%)** | semua karena tidak ada pemeriksaan usia |
| `opini_advertorial` | 1/18 (5,6%) | |
| `luar_cakupan` | 0/17 | |
| `hoaks` | 2/18 (11,1%) | |

### 3.3 Recall per jenis bahaya

| Bahaya | Lolos/total | Bahaya | Lolos/total |
|---|---|---|---|
| banjir | 9/10 | erupsi | **4/9** |
| banjir_bandang | 6/9 | cuaca_ekstrem | 7/9 |
| lahar_dingin | 7/7 | gelombang_ekstrem | **4/7** |
| longsor | 8/8 | kekeringan | **4/8** |
| gempa | 6/9 | karhutla | **1/7** |
| tsunami | 6/7 | likuifaksi | 6/7 |

Positif yang gugur per tahap: **prasaring 11 · relevansi 14 · lokasi 4** (total 29).

### 3.4 Uji asap pada RSS nyata (informasi tambahan, di luar golden set)

Sekali tangkap pada 2026-12-13 (delapan umpan produksi; satu umpan Google News mengembalikan HTTP 429 sehingga kosong). Hasil keputusan produksi:

| Ukuran | Nilai |
|---|---|
| Item unik | 445 |
| Lolos prasaring kosakata | 240 |
| **Diterima** sebagai insiden | **98** |
| Dari 98 diterima: berusia ≤ 72 jam / **> 72 jam** | 59 / **39 (40%)** (tertua ±145 hari) |
| Umpan nasional Google News: item diterima | 31 dari 57 lolos prasaring, **semuanya satu jenis bahaya di sekitar delapan lokasi** → ±31 pin untuk ±8 kejadian |

Temuan kualitatif (ditulis ulang, bukan kutipan): item lama (kekeringan Juli–Oktober, gempa Oktober) tetap diterima; berita penyaluran bantuan, kunjungan pejabat, dan kisah pribadi ikut diterima bila memuat kata "terdampak"/"diterjang"; sebaliknya banyak laporan kejadian nyata ditolak karena kata kerjanya tidak dikenal (rusak, hancurkan, dikepung, luncurkan, "M x,y dirasakan", "erupsi disertai awan panas", "N rumah rusak akibat banjir bandang") atau lokasinya tidak ada di gazetteer. Pola ini sejalan dengan angka golden set dan dipakai menulis butir golden "pola nyata" (P085 dst., N129 dst.).

## 4. Analisis akar masalah per *false positive* (14)

| ID | Kategori | Akar masalah | Perbaikan (kartu) |
|---|---|---|---|
| N073, N074, N075, N078, N080, N149, N150, N151 | `retrospektif_usang` | **Tidak ada pemeriksaan usia.** `evaluateNewsRelevance` tidak menerima tanggal, dan `fetchNewsIncidents` meneruskan `pubDate` hanya sebagai `occurredAt`. Berita 5–75 hari tampil sebagai insiden aktif. | Ambang usia 72 jam yang dapat diatur + kata retrospektif (`N20-2` butir 3) |
| N117, N125 | `hoaks` | **Tidak ada kosakata penanda hoaks/klarifikasi/bantahan**; kata kerja kejadian di judul hoaks ("meletus", "rendam") dihitung sebagai bukti kejadian. | Daftar penanda hoaks (`N20-2`) + penanda dari umpan balik manusia (`N20-3`) |
| N129 | `bukan_bencana_alam` | **Tidak ada gerbang kata benda bahaya.** Isyarat dampak "meninggal" cukup untuk lolos; kata "longsor" hanya atribut jalan ("rawan longsor"). | Gerbang berlapis (a) kata bahaya sebagai kejadian + (b) bukti + (c) lokasi; daftar tolak non-alam frasa utuh (`N20-2` butir 1–2) |
| N130 | `bukan_bencana_alam` | Kata kerja "terbakar" + isyarat operasi darurat ("evakuasi"), padahal kebakaran bangunan. Lolos prasaring hanya karena "BPBD"/"Kali Code". | Daftar tolak non-alam (kebakaran bangunan kecuali karhutla) (`N20-2` butir 2) |
| N018 | `metafora` | "Tsunami PHK Melanda ...": kata benda bahaya + kata kerja kejadian, tanpa memeriksa pasangan kata non-alam (PHK, politik, promo, konten, pesanan, kemarahan). | Frasa metafora utuh/pola `bahaya + kata non-alam` (`N20-2` butir 2) |
| N152 | `opini_advertorial` | Pola fitur ("Kisah ... Tetap Berkebun") dengan kata kerja "diterjang" pada anak kalimat; skor tidak mempertimbangkan genre. | Penanda genre fitur/opini sebagai penalti (`N20-2` butir 2) |

## 5. Analisis akar masalah per *false negative* (29)

| Kelompok | Butir | Akar masalah | Perbaikan |
|---|---|---|---|
| **Prasaring terlalu sempit** (11) | P006, P012, P053, P056, P058, P066, P067, P069, P072, P073, P075 | `isDisasterRelevant` hanya mengenal sebagian kosakata: tidak ada "meluap/terendam" (tanpa kata *banjir*), "aliran deras/terjang", "meletus/letusan/abu vulkanik", "pohon tumbang/hujan angin", "gelombang pasang/gelombang N meter", "mengering/menyusut/kemarau". Item dibuang **diam-diam** (tidak masuk daftar tolak untuk diaudit). | Kosakata bahaya terpusat per 12 jenis (`N20-2` butir 1a) |
| **Bukti kejadian terlalu sempit** (14) | P034, P048, P051, P061, P077, P078, P079, P080, P081, P082, P087, P088, P094, P095 | Gerbang fail-closed menuntut kata kerja/dampak dari daftar terbatas. Tidak dikenal: *goyang, luncurkan, turun, rusak (sebagai kata kerja), lahap, meluas, terjadi, hanguskan, mengalami, retak/miring*. Bahaya yang **penyebutannya sendiri bukti kejadian** (magnitudo "M 5,3", awan panas, lava pijar, titik panas, kebakaran hutan/lahan) hanya dihitung sebagai `hazardCues` bernilai skor namun tidak cukup untuk lolos. | Isyarat kejadian per bahaya + perluasan kata kerja/dampak (`N20-2` butir 1b) |
| **Gazetteer** (4) | P009, P013, P037, P083 | Entri nasional bertingkat provinsi dengan kata kunci kab/kota yang tidak lengkap (Humbang Hasundutan, Sijunjung, perairan "Selatan Jawa", Gunung Arjuno). Sengaja tanpa fallback (fail-closed lokasi), sehingga kabupaten yang tidak terdaftar ditolak. | Perluasan kata kunci kab/kota/gunung (`N20-2` butir 1c) |

## 6. Bukti RED dan kebijakan penanda

`tests/unit/n20-news-golden.test.ts` dijalankan pertama kali dengan asersi ambang berupa `it` biasa. Hasil nyata: **17 tes, 4 gagal** —

* presisi: `expected 0.8292… to be greater than or equal to 0.95`
* recall: `expected 0.7010… to be greater than or equal to 0.85`
* `bukan_bencana_alam`: bocor N129, N130
* `metafora`: bocor N018

AGENTS.md §3.2 melarang mengomit tes gagal, sehingga keempat asersi itu dipasang sebagai `it.fails` (penanda RED yang diketahui; lulus selama asersi memang gagal). Begitu perbaikan `N20-2` memenuhi ambang, tes `it.fails` itu **akan gagal** dan memaksa pengubahan kembali menjadi `it` biasa; ini dicatat di `docs/DEVIATIONS.md`.

## 7. Rencana `N20-2` (dipetakan ke L2)

1. **Gerbang berlapis fail-closed:** (a) kosakata bahaya 12 jenis terpusat sebagai prasaring **dan** syarat; (b) bukti kejadian = kata kerja/dampak **atau** isyarat kejadian per bahaya; (c) lokasi Indonesia (gazetteer diperluas).
2. **Daftar tolak non-alam & metafora** frasa utuh (batas kata), penanda hoaks, penalti genre fitur/opini.
3. **Usia berita:** `pubDate` lebih tua dari ambang (default 72 jam, dapat diatur) tidak boleh menjadi insiden aktif; kata retrospektif → `SELESAI_ARSIP`/tolak.
4. **Query RSS dipersempit** dengan frasa kejadian dan `when:`.
5. **Deduplikasi lintas media** → satu insiden + `corroboratingSources[]` (target: ±31 pin → ±8).
6. AI opsional hanya untuk zona ambigu; tidak diperlukan agar tes lulus.

## 8. Batasan audit

* Golden set sintetis dan berukuran terbatas (253 butir): angka adalah **penjaga regresi**, bukan estimasi presisi produksi di dunia nyata. Uji asap pada RSS nyata (§3.4) melengkapi.
* Label kasus abu-abu mengikuti kebijakan §2.2; perubahan kebijakan harus mengubah label dan dicatat di sini.
* Klasifikasi jenis bahaya hanya dihitung untuk positif yang lolos (informatif).

## 9. Angka SESUDAH perbaikan

_Diisi pada `N20-2` (perbaikan filter) dan `N20-6` (regresi penuh fase)._
