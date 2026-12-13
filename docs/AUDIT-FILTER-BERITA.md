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

Semua angka dari `npm.cmd run audit:news -- --strict` (exit 0, "AMBANG MUTU: SEMUA TERPENUHI") dan tes pada commit kartu `N20-2`. Regresi penuh fase (kartu `N20-6`) ada di §10.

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

## 10. Regresi penuh fase N20 (kartu `N20-6`)

Angka bagian ini berasal dari `npm.cmd run audit:news -- --strict` (exit 0), seluruh `npm.cmd run test:unit`, dan `npm.cmd run verify` pada commit kartu `N20-6`. Pembanding **sebelum** adalah titik awal fase (`ff98bbc`, golden set 253 butir, §3).

### 10.1 Golden set: sebelum fase vs sesudah fase

| Ukuran | SEBELUM fase (253 butir) | SESUDAH `N20-2` (272 butir) | **SESUDAH `N20-6` (288 butir)** | Ambang L2 |
|---|---|---|---|---|
| Matriks | TP 68 · FP 14 · FN 29 · TN 142 | TP 103 · FP 0 · FN 0 · TN 169 | **TP 111 · FP 0 · FN 0 · TN 177** | — |
| Presisi | 82,9% | 100% | **100%** | ≥ 95% |
| Recall | 70,1% | 100% | **100%** | ≥ 85% |
| FP `bukan_bencana_alam` · `metafora` · `seremonial` | 2 · 1 · 0 | 0 · 0 · 0 | **0 · 0 · 0** (bocor 0/23 · 0/22 · 0/38) | 0 |
| Recall per bahaya (12 jenis) | terendah karhutla 1/7, erupsi 4/9 | semuanya 100% | **semuanya 100%** | — |
| Klasifikasi jenis bahaya (informatif) | 65/68 (95,6%) | 99/103 (96,1%) | **107/111 (96,4%)** | — |

Kartu `N20-3`, `N20-4`, dan `N20-5` tidak mengubah keputusan gerbang (golden set tetap TP 103 / FP 0 / FN 0 / TN 169 pada tiap kartu itu). `N20-6` menambah **16 butir** (P104–P111 positif, N170–N177 negatif), seluruhnya ditulis ulang dari temuan luar-sampel §10.2; ke-272 butir lama tetap benar semuanya (FP = FN = 0 pada 288 butir).

**Peringatan keras (kejujuran angka):** 100% di atas tetap angka **DALAM-SAMPEL**: golden set dipakai menyetel filter, dan 16 butir baru lahir dari kebocoran yang justru sudah diperbaiki. Fungsinya penjaga regresi (`n20-news-golden.test.ts`), bukan klaim akurasi produksi. Estimasi luar-sampel ada di §10.2.

### 10.2 Uji luar-sampel: tangkapan RSS nyata baru (22 umpan aktif)

Satu tangkapan pada 2026-12-13 (≈02:25 UTC) dari seluruh 22 umpan aktif registri `N20-4`: 941 butir mentah, 569 dibuang prasaring, 128 usang, 25 duplikat judul persis, **219 dievaluasi penuh**. Dijalankan lewat jalur produksi `fetchNewsIncidents` → `classifyTrustTier`. Tangkapan disimpan **di luar repo** (hak cipta; master I-19). Sesudah perbaikan, tangkapan yang sama dimainkan ulang dengan `fetch` tiruan pada jam acuan yang sama, sehingga sebelum/sesudah sebanding. Tidak satu pun tes memakai jaringan (master I-5).

| Ukuran | SEBELUM perbaikan `N20-6` (kode `5d58e42`, jaringan nyata) | SESUDAH (kode `N20-6`, tangkapan sama diputar ulang) |
|---|---|---|
| Insiden diterima → pin (setelah klasifikasi kepercayaan + dedupe) | 84 → 41 | 85 → **47** |
| Ditolak dan tercatat untuk audit | 135 | 134 |
| Pin yang salah menurut tinjauan manual (§di bawah) | ±6–7 dari 41 ⇒ presisi pin **±83–85%** | **1 jelas + 4 pinggiran** dari 47 ⇒ presisi pin **±97,9%** (≥ 89,4% bila keempat pinggiran dihitung salah) |
| Laporan kejadian nyata yang tertolak | ±9–10 | ±5–8 (kelas yang tersisa di §10.4) |
| Gempa: insiden → pin | 15 → 4 (dua kelompok salah-gabung yang memuat gempa di tempat berbeda) | 15 → **12** pin berbeda (satu gempa dari 3 media menyatu: Tier 2) |

**Tinjauan manual** dilakukan **satu peninjau (agen)** atas 47 pin dan 134 butir yang ditolak — bukan label independen, dan kelas yang sudah diperbaiki bersifat dalam-sampel. Pin yang disingkirkan perbaikan (judul ditulis ulang): kecelakaan pekerja tersengat listrik; kunjungan pejabat "tinjau wilayah terdampak"; PLN perbaiki jaringan rusak sambil menyalurkan bantuan; prakiraan BMKG "hujan guyur" (sempat Tier 2); pemetaan ruas jalan "rawan pohon tumbang"; prakiraan "diguyur hujan, berpotensi terjadi"; penyaluran bantuan untuk korban puting beliung/pohon tumbang. Pin yang dipulihkan (laporan kejadian nyata): erupsi dengan "kolom debu", angin kencang di Lombok Barat, guguran Merapi, gempa "getarkan" di Gayo Lues, dua buletin gempa berpenerbit "the OPINI" (Tahuna; Melonguane menyatu dengan Liputan6 dan BMKG), serta 8 pin gempa tambahan yang sebelumnya terserap ke dua kelompok salah-gabung.

Sisa pin yang dinilai salah: **1 jelas** (fitur kisah warga desa yang masih terisolasi pascabanjir bandang; Tier 2 karena dua media) dan **4 pinggiran** (rilis lembaga amal tentang dampak banjir bandang; rekap lembaga penanggulangan bencana "tujuh daerah dilanda bencana hidrometeorologi"; fitur kisah pribadi yang memuat rumah rusak diterjang puting beliung di Bekasi, terpeta ke "DKI Jakarta & Jabodetabek"; kebakaran lahan persawahan berusia 394 jam yang masih dalam jendela 2× karhutla).

### 10.3 Akar masalah temuan luar-sampel dan perbaikannya

Setiap baris punya tes di `tests/unit/n20-news-realfeed.test.ts` (bagian A–M) dengan kontrol positif/negatif agar perbaikan menyempit, bukan melebar.

| Bagian | Gejala pada RSS nyata | Akar masalah | Perbaikan |
|---|---|---|---|
| A | Buletin gempa dan laporan longsor ditolak | Cuplikan Google News berbentuk "Judul Penerbit" **tanpa pemisah**; nama penerbit ("Opini …", "Jurnal …", "the OPINI") ikut dihitung sebagai kata penalti genre | `stripPublisherFromNewsText` juga memotong penerbit di ujung teks tanpa pemisah |
| B | Prakiraan cuaca lolos | "Hujan guyur …, waspada petir/angin kencang" dihitung kejadian | `guyur/mengguyur/diguyur` menjadi kata kerja lunak prakiraan |
| C | Pekerja tersengat listrik lolos | Tidak ada pola non-alam untuk sengatan listrik | Pola baru "tersengat/tersetrum/kesetrum listrik" ⇒ non-alam (kecuali bahaya sebenarnya disebut) |
| D | Pemetaan "rawan pohon tumbang" lolos | Frasa kerentanan dihitung kata kerja kejadian | `neutralizeSusceptibilityPhrases` (hanya untuk bukti; deteksi mitigasi tetap membaca teks asli) |
| E | "PLN perbaiki jaringan rusak" lolos | Kata kerusakan menerangkan benda yang diperbaiki | `stripRepairObjects` pada klausa utama |
| F | Kunjungan pejabat "tinjau wilayah terdampak" lolos | Frasa kunjungan hanya mengenal korban/pengungsi/posko | Frasa kunjungan diperluas (wilayah, dampak, kondisi, kerusakan, …) |
| G | Gempa "getarkan wilayah …" tertolak | "Getarkan/digetarkan" bukan kata kerja kejadian | Ditambahkan ke kata kerja kejadian |
| H | Buletin gunung api tertolak | "Erupsi beruntun 5 kali", "13 kali guguran", "kolom debu" tanpa kata kerja | Hitungan kejadian vulkanik = bukti; penjaga prakiraan ("diprediksi erupsi 5 kali" tidak lolos) |
| J | Berita Lombok tertolak (lokasi tidak dikenal) | Singkatan "Lobar", "Lotim" tidak ada di gazetteer | Ditambahkan; "Loteng" **sengaja tidak** (juga berarti "ruang atap") |
| L | 15 insiden gempa runtuh menjadi 4 pin (dua kelompok salah-gabung) | Arah mata angin, deskriptor magnitudo/kedalaman, dan singkatan provinsi dihitung token pembeda; gempa boleh lintas provinsi | Token generik diperluas + penjaga magnitudo (selisih > 0,3 ⇒ kejadian berbeda; identik + provinsi sama + ≤ 3 jam ⇒ sama) |
| M | "Salurkan bantuan untuk korban puting beliung dan pohon tumbang" lolos | Bahaya pada frasa **penerima** bantuan dihitung bukti kejadian di klausa utama | `stripBeneficiaryHazards` (hanya frasa "untuk/kepada/bagi … korban \<bahaya\>"; kata kerja kejadian yang berdiri sendiri tetap utuh sehingga laporan kejadian + bantuan tetap lolos) |

Upaya pertama bagian M — menjadikan "untuk/kepada/bagi" penanda anak kalimat pada `extractMainClause` — **dibatalkan**: `n20-news-sources-pipeline` dan `n20-news-source-stats` (tes N20-4/N20-5, ekspektasi tidak diubah) menunjukkan judul "Lazismu salurkan bantuan untuk korban banjir RENDAM rumah di Demak, warga MENGUNGSI" ikut tertolak, padahal melaporkan kejadian sendiri. Perbaikan akhir lebih sempit (buang nama bahaya pada frasa penerima saja) dan judul itu dijadikan kontrol di tes M.

### 10.4 Keterbatasan yang tersisa (diketahui, tidak ditutup pada `N20-6`)

* **Judul nominal tanpa kata kerja** ("Banjir bandang di \<tempat\>") tetap ditolak fail-closed (`DITOLAK_TANPA_BUKTI_KEJADIAN`). Melonggarkannya membuka ratusan judul "banjir di …" (agenda, imbauan, rubrik) sehingga dibiarkan.
* "\<Gunung\> berpotensi meletus": "meletus" dihitung kata kerja kejadian konkret (perilaku lama, tidak diubah); prakiraan dengan "erupsi" tetap ditolak.
* **Laporan tindak lanjut/pascabencana** (kesaksian korban, pembersihan material, kesulitan air bersih sesudah banjir) adalah kasus abu-abu §2.2; sebagian tertolak.
* Judul yang hanya menyebut desa/dusun tanpa kabupaten ditolak (`DITOLAK_LOKASI_TIDAK_DIKENAL`, fail-closed).
* Gazetteer mengelompokkan **Bekasi dan Depok ke "DKI Jakarta & Jabodetabek"** (pemetaan provinsi kasar yang sudah ada sebelum fase ini), bukan Jawa Barat.
* Estimasi recall luar-sampel kasar ±80–90% dan presisi pin ±90–98% (satu peninjau; rentang menggambarkan penghitungan butir pinggiran). Kelas kebocoran baru akan terus muncul pada umpan nyata: masukkan lewat `npm.cmd run audit:news -- --export-feedback` + tinjauan manusia, bukan tambalan otomatis (master I-19, `N20-3`).
* Kueri Google News yang dipersempit tetap belum divalidasi ke jaringan nyata oleh tes (dilarang I-5); tangkapan nyata §10.2 memuat butir dari umpan Google News sehingga jalur parsing terbukti, tetapi kualitas hasil kueri belum diukur terpisah.

### 10.5 Kriteria terima L2 §4 → bukti

| # | Kriteria | Status | Bukti |
|---|---|---|---|
| 1 | Golden set ≥ 200 butir; presisi ≥ 0,95; recall ≥ 0,85; 0 FP kategori kritis; tes tanpa jaringan | **Terpenuhi** | 288 butir (111 positif / 177 negatif); presisi 100%, recall 100%, kebocoran kritis 0/23 · 0/22 · 0/38 (dalam-sampel, §10.1); `n20-news-golden`, `n20-news-gate`, `n20-news-realfeed` (penjebak `fetch`) |
| 2 | Sumber bertambah nyata; sisanya `tidak_tersedia` jujur | **Terpenuhi** | Registri 48 entri: 10 adaptor khusus, 22 umpan (14 baru, diverifikasi 2026-12-13), 16 `tidak_tersedia` beralasan; `n20-source-registry`, `n20-feed-adapter`, `n20-news-sources-pipeline`, E2E `n20-sumber` |
| 3 | Tombol "Bukan bencana alam" bekerja; kandidat kamus aktif hanya setelah pengesahan manusia | **Terpenuhi** | `n20-news-feedback`, `n20-news-feedback-store`, E2E `n20-umpan-balik`; kandidat lahir `USULAN`, `DISAHKAN` hanya oleh klik `admin_pusat`/`pimpinan_pwm` |
| 4 | `/sumber-data` menampilkan kesehatan dan mutu tiap sumber + peringatan otomatis | **Terpenuhi** | `n20-source-monitor`, `n20-news-source-stats`, `n20-source-monitor-store`, E2E `n20-pemantau` |
| 5 | Simulasi, sidik jejak, Tur 20 Bab tidak berubah; semua tes lolos lewat `verify` | **Terpenuhi** — lihat §10.1-§10.5 | `npm.cmd run verify` exit 0 |

## 11. Perluasan kosakata dan pembetulan prakiraan (kartu `N25-3`, Track G)

Dipicu diagnosis N25-1 (D-1): enam butir kejadian nyata-sintetis (K002, K010, K021, K022, K025, K042) ditolak karena media lokal tidak memakai kata "banjir/longsor" atau kata kerja kejadian baku. Setiap perluasan di bawah punya butir penguji; seluruhnya berlaku untuk jalur produksi yang sama (`evaluateNewsRelevance`).

| Perluasan | Tempat | Butir penguji (fixture `news-coverage-n25.json`) |
|---|---|---|
| "genangan", "luapan", "sungai meluap", "kali meluap", "air merendam", "tanah gerak", "pergerakan tanah", "amblas", "retakan tanah" sebagai cue bahaya spesifik (`HAZARD_CUES_LOCAL_PHRASING`) | `newsFilterLexicon.ts` | K002 (genangan + luapan), K010 (luapan masuk rumah), K022 (tanah gerak), K025 (retakan tanah) |
| "tanah gerak", "retak", "retakan", "retakan tanah", "air merendam" pada prasaring kosakata | `HAZARD_VOCABULARY_PHRASES` | K022, K025 |
| Angka dampak eksplisit (angka + RT/RW/KK/jiwa/rumah/desa/dusun/kelurahan/kecamatan/cm) dihitung bukti kejadian, **hanya bila ada kata benda bahaya sebenarnya** | `matchImpactFigures` + `newsFilterEngine.ts` | K042 (laporan penanganan yang hanya memuat angka dampak) |
| "terancam/mengancam/ancaman" **sesudah kerusakan nyata** (retak, rusak, terendam, mengungsi, …) tidak lagi dibaca prakiraan; penanda prakiraan lain tetap menolak | `isThreatAfterRealDamage` di `newsRejectRules.ts` | K021 |
| Kata benda bahaya diperluas (genangan, luapan, meluap, tanah gerak, pergerakan tanah, amblas, banjir rob) agar penjaga bukti kejadian mengenalinya | `HAZARD_NOUN_REGEX` | K002, K022 |

Catatan: "meluap" **tidak** ditambahkan sebagai cue bahaya tersendiri karena sudah kata kerja kejadian (`EVENT_VERBS`); menambahkannya menghitung ganda dan mengubah zona abu-abu pada `news-filter.test.ts` dan `live-fail-closed-gatekeeper.test.ts` (ekspektasi kedua tes itu tidak diubah).

### Hasil (golden set N20, 288 butir, `npm.cmd run audit:news -- --no-write`)

| Ukuran | Sebelum N25-3 | Sesudah N25-3 | Ambang |
|---|---|---|---|
| Presisi | 100% | **100%** | >= 95% |
| Recall | 100% | **100%** | >= 85% |
| FP `bukan_bencana_alam` / `metafora` / `seremonial` | 0 / 0 / 0 | **0 / 0 / 0** | 0 |
| Fixture cakupan N25 (47 butir kejadian) | 41 lolos gerbang | **47 lolos gerbang** (K002/K010/K021/K022/K025/K042 dibalik) | semua |

Peringatan kejujuran: angka golden set tetap DALAM-SAMPEL (lihat §10.1). Fixture cakupan N25 sintetis dan ditulis ulang; ia membuktikan perilaku, bukan akurasi produksi.

### Regresi penutup Track G (N25-11)

`npm.cmd run audit:news` dijalankan ulang pada akhir Track G (setelah N25-4 sampai N25-10): TP 111, FP 0, FN 0, TN 177 pada 288 butir; presisi 100% dan recall 100%; FP kategori kritis `bukan_bencana_alam` / `metafora` / `seremonial` = 0 / 0 / 0. Perbandingan lintas fase: sebelum N20 presisi 82,9% dan recall 70,1%; sesudah N20 dan N25-3 100% / 100% pada golden set yang sama.

Keterbatasan jujur: (1) golden set ikut dipakai menyusun aturan sehingga 100% adalah ukuran dalam-sampel dan bukan perkiraan presisi/recall pada berita nyata; (2) belum ada korpus berlabel nyata di repositori untuk ukuran luar-sampel; (3) fail-closed berarti butir ambigu ditolak, sehingga recall nyata pada berita bahasa tidak baku dapat lebih rendah. Angka dampak yang diekstraksi dari butir yang lolos diaudit terpisah di `docs/AUDIT-DAMPAK.md`.