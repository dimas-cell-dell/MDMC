# Audit Filter Berita Bencana Alam (Fase N20)

> Dokumen kerja kartu `N20-1` (angka **SEBELUM** perbaikan, §3), dilengkapi pada `N20-2` (angka **SESUDAH**, §9) dan diperbarui lagi pada `N20-6` (regresi penuh fase).
> Angka §3 dihasilkan oleh `npm.cmd run audit:news` pada commit `ff98bbc` (sebelum `N20-2`); angka §9 dihasilkan oleh perintah yang sama pada commit kartu `N20-2`. Semuanya keluaran mesin, bukan perkiraan.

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

272 butir berlabel manual: **103 positif** (`LOLOS`) dan **169 negatif** (`TOLAK`). Pada `N20-1` set berisi 253 butir (97 positif / 156 negatif); `N20-2` menambah 19 butir (butir N157–N169 dan P098–P103) setelah tinjauan manual atas tangkapan RSS nyata, dan menggeser `pubDate` N076/N079 (lihat §2.2). Butir tambahan ditulis ulang tanpa menyalin artikel, dan **hasil audit sesudah penambahan bersifat DALAM-SAMPEL** (§9.1).

* **Positif:** tersebar di 12 jenis bahaya (7–12 butir per jenis); sepertiga lebih berwilayah DIY. Termasuk pola yang sulit: kejadian tanpa kata kerja baku ("Gempa M 5,3 ... dirasakan"), awan panas, titik panas, dampak lewat kata "rusak/hancur", lokasi tingkat kabupaten, dan peringatan dini resmi yang spesifik.
* **Negatif:** 8 kategori tolak pada tabel cakupan L2 §2, 17–22 butir per kategori (syarat ≥ 8). Sebagian besar *negatif keras*, yaitu memuat kata bahaya/dampak/BPBD/pengungsi tetapi bukan kejadian bencana alam.
* **Metadata:** `id`, `title`, `snippet`, `publisher`, `pubDate` (ISO), `expected`, serta `hazard`+`region` (positif) atau `rejectCategory` (negatif). `referenceNow` tetap (`2026-12-12T05:00:00Z`) agar uji usia berita pada `N20-2` deterministik.
* **Sintetis dan ditulis sendiri.** Judul/cuplikan bukan kutipan artikel dan tidak memuat nama orang; nama penerbit hanya label metadata untuk menguji pembersihan nama penerbit. Pola judul dipelajari dari **satu** tangkapan RSS nyata pada 2026-12-13 (Google News ×3 efektif, ANTARA, ANTARA Yogyakarta, CNN Indonesia), lalu ditulis ulang. Tangkapan mentah **tidak disimpan di repo** (master I-19: tidak mengomit tangkapan berhak cipta) — lihat `docs/DEVIATIONS.md` N20-1.
* **Label ditetapkan dari definisi cakupan**, bukan dari keluaran mesin (tidak ada pelabelan sirkular).

### 2.2 Kebijakan label (keputusan untuk kasus abu-abu)

| Jenis berita | Label | Alasan |
|---|---|---|
| Laporan kejadian aktual 12 bahaya di Indonesia dengan bukti kejadian/dampak, usia dalam jendela kesegaran bahaya itu (48 jam cuaca ekstrem/gelombang ekstrem/gempa M < 5,5; 72 jam banjir/longsor/gempa M ≥ 5,5 dan sejenisnya; 336 jam kekeringan/karhutla/erupsi) | `LOLOS` | Inti cakupan. Jendela sama dengan mesin siklus hidup N13 (`getFreshnessWindowHours`), bukan angka tetap. |
| Laporan kejadian yang melewati jendela tetapi masih ≤ 2× jendela (96 / 144 / 672 jam) | `LOLOS` (berstatus `PEMANTAUAN_LANJUTAN` oleh siklus hidup) | Kejadian masih relevan sebagai pemantauan; tidak pernah `AKTIF_TERKONFIRMASI` untuk Tier 3. Ambang datar dapat dipaksa lewat `MDIS_NEWS_MAX_AGE_HOURS` / `maxAgeHours`. |
| Penyaluran bantuan / penjaminan layanan ("pastikan kebutuhan warga terpenuhi", "utamakan pertolongan") tanpa fakta kejadian pada klausa utama | `TOLAK` (`seremonial`) | Bukan kejadian baru. |
| Kisah penyelamatan satwa (orangutan/harimau/gajah dievakuasi dari lahan terbakar) | `TOLAK` (`opini_advertorial`) | Kisah human-interest, bukan laporan kejadian; tetap lolos bila klausa utama memuat kejadian kuat (mis. banjir merendam kebun binatang). |
| Pencarian korban yang sedang berlangsung ("Alat Berat dan K9 Dikerahkan Cari Korban Longsor") | `LOLOS` | Bukti kejadian aktual (operasi darurat) bila ada kata bahaya; tidak berlaku untuk simulasi/hoaks/non-bahaya. |
| Dampak lanjutan yang memuat fakta kejadian (rumah rusak, korban, pengungsi) | `LOLOS` | Masih kejadian aktual; digabung sebagai sumber pendukung (dedupe `N20-2`). |
| Peringatan dini **resmi** yang spesifik (jenis bahaya + rentang tanggal + wilayah), atau peringatan tsunami setelah gempa | `LOLOS` | "Peringatan resmi aktif" termasuk cakupan L2 §2. |
| Prakiraan cuaca umum / imbauan "potensi ... diimbau waspada" tanpa kejadian | `TOLAK` (`seremonial`) | Bukan kejadian. |
| Simulasi, gladi, apel siaga, pengukuhan kampung siaga, dies natalis, seminar | `TOLAK` (`seremonial`) | Kegiatan. |
| Penyaluran bantuan / kunjungan pejabat tanpa fakta kejadian baru | `TOLAK` (`seremonial`) | Bukan kejadian baru; sudah tercakup berita kejadiannya. |
| Anggaran, BTT, APBD, pernyataan kebijakan, penetapan status tanpa kejadian | `TOLAK` (`anggaran_kebijakan`) | |
| "N tahun lalu", kilas balik, arsip, **dan berita lebih tua dari 2× jendela kesegaran bahayanya** (`DITOLAK_USANG`) | `TOLAK` (`retrospektif_usang`) | Bukan kejadian terkini. **Perubahan kebijakan pada `N20-2`:** pada `N20-1` batasnya ditulis "72 jam" datar (keputusan D2); sekarang per bahaya agar selaras dengan N13. Akibatnya butir N076/N079 (erupsi/karhutla berusia ±4 hari, valid untuk jendela 336 jam) dilabeli ulang dengan menggeser `pubDate` ke 800 jam sebelum `referenceNow`, sehingga tetap menguji penolakan berita usang. |
| Kisah inspiratif, opini, editorial, promosi/wisata | `TOLAK` (`opini_advertorial`) | Bukan laporan kejadian. |
| Kebakaran gedung/pasar/rumah, kecelakaan, ledakan gas/pabrik, keracunan, kriminal, kerusuhan, wabah | `TOLAK` (`bukan_bencana_alam`) | Bukan bencana alam (kecuali karhutla). |
| Banjir promo/pesanan, gempa politik, tsunami PHK, badai PHK, erupsi kemarahan | `TOLAK` (`metafora`) | Kiasan. |
| Hoaks, klarifikasi, bantahan, cek fakta | `TOLAK` (`hoaks`) | Bukan kejadian. |
| Bencana luar negeri | `TOLAK` (`luar_cakupan`) | Di luar cakupan geografis. |

### 2.3 Jalur yang diukur

Pada `N20-1` (commit `ff98bbc`) audit meniru `fetchNewsIncidents`: **prasaring kosakata** (`isDisasterRelevant`) → **`evaluateNewsRelevance`** (diterima bila `accepted` atau `hasResolutionSignal`) → **`geocodeCleanNewsText`** (tanpa fallback DIY). Sejak `N20-2`, audit dan produksi memakai **satu** gerbang yang sama, `evaluateNewsGate` (`src/lib/live/newsGate.ts`): prasaring → usia → relevansi → lokasi; tes `n20-news-gate.test.ts` bagian I menjaga keduanya tetap identik pada seluruh golden set. Lapis AI Gemini opsional tidak diukur karena butuh kunci dan jaringan.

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

AGENTS.md §3.2 melarang mengomit tes gagal, sehingga keempat asersi itu dipasang sebagai `it.fails` (penanda RED yang diketahui; lulus selama asersi memang gagal). Begitu perbaikan `N20-2` memenuhi ambang, tes `it.fails` itu **gagal** dan memaksa pengubahan kembali menjadi `it` biasa; hal ini sudah dilakukan pada `N20-2` (keempat asersi kini `it` biasa dan lulus) dan dicatat di `docs/DEVIATIONS.md`. Pada `N20-2` bukti RED diulang dua kali: (1) terhadap commit `8287de1` di worktree terpisah (4 gagal dari 17; suite `n20-news-gate` gagal dimuat karena modul belum ada); (2) untuk butir tambahan putaran kedua (audit TP=102 FP=3: N165, N167, N168) dan P103 (FN=1, tahap relevansi `DITOLAK_TANPA_BUKTI_KEJADIAN`) sebelum kode diubah.

## 7. Rencana `N20-2` (dipetakan ke L2) — **terealisasi, lihat §9**

1. **Gerbang berlapis fail-closed:** (a) kosakata bahaya 12 jenis terpusat sebagai prasaring **dan** syarat; (b) bukti kejadian = kata kerja/dampak **atau** isyarat kejadian per bahaya; (c) lokasi Indonesia (gazetteer diperluas).
2. **Daftar tolak non-alam & metafora** frasa utuh (batas kata), penanda hoaks, penalti genre fitur/opini.
3. **Usia berita:** `pubDate` lebih tua dari ambang (default 72 jam, dapat diatur) tidak boleh menjadi insiden aktif; kata retrospektif → `SELESAI_ARSIP`/tolak.
4. **Query RSS dipersempit** dengan frasa kejadian dan `when:`.
5. **Deduplikasi lintas media** → satu insiden + `corroboratingSources[]` (target: ±31 pin → ±8).
6. AI opsional hanya untuk zona ambigu; tidak diperlukan agar tes lulus.

## 8. Batasan audit

* Golden set sintetis dan berukuran terbatas (253 butir pada `N20-1`, 272 sejak `N20-2`): angka adalah **penjaga regresi**, bukan estimasi presisi produksi di dunia nyata. Uji asap pada RSS nyata (§3.4 sebelum, §9.3 sesudah) melengkapi.
* Label kasus abu-abu mengikuti kebijakan §2.2; perubahan kebijakan harus mengubah label dan dicatat di sini.
* Klasifikasi jenis bahaya hanya dihitung untuk positif yang lolos (informatif).

## 9. Angka SESUDAH perbaikan (kartu `N20-2`)

Semua angka dari `npm.cmd run audit:news -- --strict` (exit 0, "AMBANG MUTU: SEMUA TERPENUHI") dan tes pada commit kartu `N20-2`. `N20-6` menambahkan regresi penuh fase di bagian ini.

### 9.1 Golden set

| Ukuran | SEBELUM (253 butir, `ff98bbc`) | SESUDAH, set asli 253 butir | SESUDAH, set penuh 272 butir | Ambang |
|---|---|---|---|---|
| Matriks | TP 68 · FP 14 · FN 29 · TN 142 | TP 97 · FP 0 · FN 0 · TN 156 | **TP 103 · FP 0 · FN 0 · TN 169** | — |
| Presisi | 82,9% | 100% | **100%** | ≥ 95% |
| Recall | 70,1% | 100% | **100%** | ≥ 85% |
| F1 / akurasi | 76,0% / 83,0% | 100% / 100% | 100% / 100% | — |
| FP `bukan_bencana_alam` · `metafora` · `seremonial` | 2 · 1 · 0 | 0 · 0 · 0 | 0 · 0 · 0 | 0 |
| Kebocoran `retrospektif_usang` | 8/19 | 0/19 | 0/19 | — |
| Kebocoran `hoaks` | 2/18 | 0/18 | 0/18 | — |
| Kebocoran `opini_advertorial` | 1/18 | 0/18 | 0/21 | — |
| Recall per bahaya | 4/9 erupsi, 1/7 karhutla, dst. | 12 jenis semuanya 100% | 12 jenis semuanya 100% | — |
| Klasifikasi jenis bahaya (informatif) | 65/68 (95,6%) | 93/97 (95,9%) | 99/103 (96,1%) | — |
| Positif gugur per tahap | prasaring 11 · relevansi 14 · lokasi 4 | 0 | 0 | — |

**Peringatan keras (kejujuran angka):** golden set yang sama dipakai untuk menyetel filter, jadi 100% di atas adalah angka **DALAM-SAMPEL** dan fungsinya **penjaga regresi** (tes `n20-news-golden.test.ts`), bukan klaim akurasi produksi. Kolom "set asli 253 butir" memakai label kebijakan terbaru (N076/N079 digeser, §2.2) agar sebanding dengan kolom SEBELUM. Estimasi di luar sampel ada di §9.3.

### 9.2 Apa yang berubah (peta ke L2 `N20-2`)

1. **Satu gerbang berlapis fail-closed** (`newsGate.ts`, dipakai produksi dan audit): prasaring kosakata bahaya 12 jenis (78 frasa utuh + 1 pola kata utuh, mis. `rob`; tidak lagi potongan kata) → **usia** → **relevansi** → **lokasi**. Berita tanpa tanggal tidak ditolak karena usia (tak dapat dibuktikan) tetapi tercatat `tanpa_tanggal`.
2. **Lapisan tolak berbasis klausa utama judul** (`newsRejectRules.ts`): bukan bencana alam (kebakaran bangunan, kecelakaan, ledakan, kriminal, wabah), metafora (frasa utuh `tsunami PHK`, `banjir promo`), hoaks/klarifikasi, genre (opini/advertorial/fitur/kisah satwa), prakiraan/ancaman, respons/bantuan/kunjungan, pemulihan, retrospektif. Kode tolak: `DITOLAK_NON_KEJADIAN`; khusus prakiraan dan pemulihan memakai `DITOLAK_MITIGASI_PENCEGAHAN` (selaras tes `live-fail-closed-gatekeeper`).
3. **Bukti kejadian** = kata kerja kejadian ∨ dampak kuat ∨ (dampak lemah ∧ kata benda bahaya aktual) ∨ label kejadian nominal ("gempa M5,3", "awan panas guguran", "titik panas") ∨ (isyarat bahaya ∧ operasi darurat/pencarian korban). Dampak lemah ("terdampak", "pengungsi") saja tidak cukup.
4. **Usia berita** per bahaya (48/72/336 jam, horizon 2×, kode baru `DITOLAK_USANG`) menggantikan ambang datar 72 jam; ambang datar tetap dapat diatur lewat `MDIS_NEWS_MAX_AGE_HOURS` (`.env.example`) atau `options.maxAgeHours` (keputusan D2).
5. **Gazetteer** +682 kata kunci kab/kota/gunung (37 provinsi) + entri perairan; total 1.248 kata kunci. Penjaga homonim: "nasib malang", "batang pohon", kata kerja "serang" (angin/badai/ombak menyerang ≠ kota Serang), "Tanjung Balai Karimun" (≠ Tanjung Balai Sumut), "Barito Kuala" (≠ Barito Tengah).
6. **Kueri RSS Google News dipersempit** (frasa kejadian berkutip + `when:`); domain marketplace diblokir.
7. **Deduplikasi lintas media** (`newsDedupe.ts` + `trustEngine.ts`): judul berita kejadian yang sama dari banyak media menjadi satu pin dengan `corroboratingSources[]`; Tier 2 bila ≥ 2 penerbit berbeda; id pin = id anggota paling awal (stabil saat duplikat baru datang); lokasi kasar (tingkat provinsi atau kabupaten semu seperti NTB) memakai kemiripan token judul, bukan hanya kabupaten, sehingga Bima ≠ Dompu; gempa dapat lintas provinsi; tidak pernah menurunkan tier (Fast-Track tetap).

### 9.3 Uji asap pada tangkapan RSS nyata yang sama dengan §3.4 (di luar golden set)

Jam acuan 2026-12-13T05:30Z; delapan umpan produksi; tidak ada permintaan jaringan baru (tangkapan lama dimainkan ulang lewat `fetch` tiruan).

| Ukuran | SEBELUM (§3.4) | SESUDAH |
|---|---|---|
| Item | 445 unik | 451 mentah |
| Lolos prasaring | 240 | 245 (206 dibuang prasaring) |
| Dibuang karena usia / duplikat judul persis | tidak ada pemeriksaan usia / tidak dilaporkan | 73 / 3 |
| Dievaluasi penuh | 240 | 169 |
| Diterima sebagai insiden | 98 | **91** |
| Usia diterima paling tua | ±145 hari | **121 jam** (±5 hari) |
| Diterima > 72 jam | 39 (40%), sebagian berbulan-bulan | 30 (33%), semuanya ≤ 2× jendela bahayanya (`PEMANTAUAN_LANJUTAN`) |
| Pin sesudah klasifikasi kepercayaan + dedupe | 98 (umpan Google nasional: ±31 pin untuk ±8 kejadian) | **33** (13 kejadian multi-sumber: puting beliung Sumedang 14 sumber → 1, gempa Pacitan 7 sumber lintas provinsi → 1, badai Bali 6 → 1) |
| Ditolak (78) menurut kode | — | mitigasi/pencegahan 29 · tanpa bukti kejadian 27 · non-kejadian 20 · luar negeri 1 · lokasi tidak dikenal 1 |

**Tinjauan manual** (satu peninjau, yaitu agen; bukan label independen) atas 91 butir yang diterima dan 78 yang ditolak:

* Diterima: ±88 butir adalah kejadian aktual atau dampak langsungnya; **3 pinggiran** (peringatan dini banjir rob yang sudah 93 jam, dampak lanjutan gempa Flores di rutan, laporan longsor Lebak "sudah sepekan menunggu penanganan"). Bila ketiganya dihitung salah, presisi tinjauan ≥ **96,7%**. Sebelum putaran perbaikan kedua tinjauan serupa memberi ±94% (±6 butir salah: berita penjaminan bantuan, kisah orangutan, tindak lanjut gempa lapas); angka 96,7% **sebagian dalam-sampel** karena perbaikan putaran kedua digerakkan oleh tangkapan yang sama.
* Ditolak: 3 butir tampak seharusnya lolos pada tingkat butir (1 jelas: puting beliung yang hanya menyebut dusun "Sembung" tanpa kabupaten → `DITOLAK_LOKASI_TIDAK_DIKENAL`, sengaja fail-closed; 2 pinggiran: dampak lanjutan KA berhenti usai gempa, pernyataan sebab banjir Pasteur); kejadiannya sendiri tetap terwakili butir lain yang diterima. Satu laporan pencarian korban longsor Ciamis sempat salah ditolak dan diperbaiki (butir golden P103). Sisanya sesuai kebijakan §2.2 (imbauan, bantuan, kunjungan, pemulihan, kebijakan).

### 9.4 Keterbatasan yang diketahui (tidak ditutup pada `N20-2`)

* Kueri Google News yang dipersempit **belum divalidasi ke jaringan nyata** (tes dilarang memakai jaringan, master I-5); satu umpan Google News sempat HTTP 429 pada tangkapan §3.4, jadi pembatasan laju/backoff dikerjakan di `N20-4`/`N20-5`.
* Peringatan dini resmi yang sudah lewat tanggalnya (mis. "10–12 Desember" dibaca 13 Desember) tetap diterima sebagai `PEMANTAUAN_LANJUTAN`: gerbang tidak membaca rentang tanggal di dalam judul.
* Gazetteer berpresisi provinsi untuk banyak "kabupaten" (mis. NTB); dedupe menutupi sebagian lewat token judul, tetapi pin tetap provinsi/kabupaten semu.
* Gemini tidak diukur (butuh kunci dan jaringan); filter lulus tanpa AI dan AI hanya dipakai untuk zona ambigu.
* Judul-saja: deskripsi RSS Google News hanya mengulang judul, sehingga seluruh bukti harus ada pada judul. Butir golden positif "pola nyata" (mis. P103) memakai cuplikan minimal agar menguji kondisi ini.

### 9.5 Cara mereproduksi

```
npm.cmd run audit:news -- --strict
npm.cmd run test:unit -- tests/unit/n20-news-gate.test.ts tests/unit/n20-news-golden.test.ts
```

Tes `n20-news-gate.test.ts` (203 tes): prasaring frasa utuh, jendela kesegaran per bahaya (selaras N13), urutan gerbang, tiap lapisan tolak (dengan contoh pengecualian), bukti nominal, klasifikasi bahaya dan gazetteer (termasuk uji properti semua kata kunci tambahan), dedupe murni dan lewat jalur produksi (`fetchNewsIncidents` → `classifyTrustTier` dengan RSS tiruan), struktur kueri RSS, kesamaan produksi dan audit atas seluruh golden set, serta determinisme dua putaran tanpa panggilan jaringan.
