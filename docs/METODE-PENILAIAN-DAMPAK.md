# METODE-PENILAIAN-DAMPAK — Cara Penilaian Dampak Live dihitung (Track G / N25)

> Dokumen ini menjelaskan, dengan rumus dan contoh, bagaimana angka pada **Penilaian Dampak** Mode Pantau Live dibentuk. Setiap konstanta di bawah dibaca dari kode (`src/lib/live/impact/`, `src/lib/live/exposure/`); bila kode berubah, dokumen ini wajib diperbarui. Penilaian ini adalah **INTERNAL MDMC (usulan)**, bukan Status Resmi BMKG/BNPB/BPBD, dan tidak pernah menerbitkan Instruksi.

Prinsip dasar: **tidak ada angka tanpa asal-usul**. Setiap angka punya basis (`RESMI`, `DILAPORKAN`, `TURUNAN`, `MODEL`, atau `TIDAK_ADA`), rentang (min–max), keyakinan (0–1), waktu data (`asOf`), dan kutipan bukti. Ketiadaan angka ditampilkan "Belum ada angka dampak", tidak pernah `0`.

## 1. Alur ringkas

1. **Ekstraksi** (`impactExtractor.ts`): kalimat berita/laporan → kandidat angka per bidang (jiwa, KK, RT, rumah, tinggi air cm, dst.). Satuan dipatok per bidang (`IMPACT_FIELD_UNIT`): jumlah rumah/KK/jiwa tidak pernah menjadi cm dan sebaliknya.
2. **Fusi** (`impactFusion.ts`): kandidat dari banyak sumber/waktu → satu nilai per bidang (+ puncak, riwayat, pertentangan).
3. **Turunan** (`impactDerivation.ts`): hanya mengisi bidang yang **kosong**, berlabel `TURUNAN`, selalu berupa rentang.
4. **Koreksi manusia** (`impactCorrection.ts`): koordinator menyetujui/mengoreksi/menolak satu bidang; jejak audit tersimpan.
5. **Impor resmi** (`officialImport/`): laporan BNPB/BPBD yang ditempel manusia, lahir `USULAN`, menjadi `RESMI` hanya setelah pengesahan manusia berwenang.
6. **Konsumen**: kebutuhan (Sphere), Briefing, SITREP, kartu tindakan membaca fungsi penilaian yang sama (satu sumber kebenaran, aturan #5).

## 2. Rumus keyakinan

Untuk nilai hasil fusi (`confidenceOf`):

```
keyakinan = DASAR[tingkat] x keandalan x kesegaran(umur) x kejelasan x konsistensi   (dibatasi 0..1, dibulatkan 2 desimal)
```

| Komponen | Nilai (dari kode) |
|---|---|
| `DASAR` (`BASE_CONFIDENCE`) | RESMI 0,95 · TERVERIFIKASI 0,80 · MEDIA 0,60 · TURUNAN 0,40 · MODEL 0,20 |
| keandalan | media biasa 0,9 (bawaan), umpan terverifikasi 1; sumber agregat tak terverifikasi 0,7 pada aggregator; koreksi manusia 1 |
| kesegaran (`recencyFactor`, jendela segar bawaan 72 jam) | umur ≤ jendela: `1 − 0,3 × umur/jendela`; antara 1× dan 2× jendela: `0,7 − 0,3 × (umur − jendela)/jendela`; lebih tua dari 2× jendela: 0,4 |
| kejelasan (`explicitness`) | angka tegas 1 (angka ditulis dengan kata 0,95) · rentang 0,85 · "sekitar/perkiraan" 0,8 · batas bawah/atas 0,7 · kata kasar 0,4 |
| konsistensi | 1; **0,75** bila ada pertentangan antar-sumber tercatat |

**Contoh (angka dari konstanta di atas):** satu berita media menyebut "32 RT terendam" tepat 24 jam sebelum "sekarang": 0,60 × 0,9 × (1 − 0,3 × 24/72 = 0,90) × 1 × 1 = 0,486 → **0,49**. Bila ada media kedua yang bertentangan > 25%: 0,486 × 0,75 = 0,3645 → **0,36**.

Nilai `TURUNAN` memakai `min(batas, 0,40 × kesegaran)` dengan batas per aturan: jiwa dari KK 0,5 · KK dari RT 0,3 · KK dari rumah 0,35 (konstanta asumsi); data paparan menetapkan batas sendiri (kelurahan 0,5 · kabupaten 0,3 · jiwa/KK kabupaten 0,4 · fraksi desa 0,2). Keyakinan rendah adalah fitur: ia menandakan perkiraan kasar.

## 3. Aturan fusi

1. **Prioritas per bidang:** RESMI > TERVERIFIKASI > MEDIA. Yang lebih rendah tidak dihapus; bila berbeda > 25% (`COMPARATOR_DIFFERENCE`) ia dicatat sebagai pembanding pada `conflicts`.
2. **Sumber sama, waktu berbeda:** kondisi **sekarang** = laporan terbaru menurut `asOf`; **puncak** disimpan terpisah. Dalam satu laporan "sempat 32 RT … tersisa 28 RT": 28 = sekarang, 32 = puncak.
3. **Sumber berbeda, nilai berbeda:** sumber **setingkat** yang rentangnya tumpang tindih digabung menjadi rentang gabungan (tidak dirata-ratakan). Bila terpisah > 2× (`FAR_APART_RATIO`), nilai sumber berprioritas tertinggi dipakai dan peringatan dicatat.
4. **Tidak pernah menjumlahkan angka yang sama dari dua media.** Penjumlahan hanya antar-**lokasi** berbeda dalam satu sumber dan satu waktu, pada bidang hitungan (bukan tinggi air; tinggi air = maksimum) dan tanpa lokasi tingkat kabupaten/provinsi (agar bagian + agregat tidak dijumlahkan).
5. **Pengulangan identik** (bidang, nilai, sumber, waktu, fase, lokasi sama) dihapus sebelum fusi.

## 4. Turunan berlabel dan asumsinya

Turunan hanya mengisi bidang kosong, tidak menimpa angka `RESMI`/`DILAPORKAN`, dan rantainya satu tingkat (turunan tidak menjadi masukan turunan lain). Angka yang bersifat batas ("lebih dari", "hingga") atau kata kasar tidak dipakai sebagai masukan.

| Turunan | Rumus | Konstanta asumsi (`DEFAULT_RATIOS`) | Dibatasi keyakinan |
|---|---|---|---|
| jiwa terdampak dari KK | `KK × jiwa/KK` | 3,5–4,5 | 0,5 |
| KK terdampak dari RT | `RT × KK/RT` | 25–60 | 0,3 |
| KK terdampak dari rumah terendam | `rumah × KK/rumah` | 0,8–1,2 | 0,35 |
| mengungsi (jiwa) | laju pengungsian model `getHazardRates` × sebaran 0,5–1,5; label **MODEL** | — | basis MODEL 0,2 |
| jiwa dari "desa terdampak" | penduduk desa (data paparan) × fraksi terdampak terkalibrasi | tanpa data paparan atau kalibrasi: `TIDAK_ADA` | 0,2 |

Pembulatan: batas bawah `floor`, batas atas `ceil`, sehingga rentang tidak mengecil karena pembulatan. Contoh nyata dari audit (`docs/AUDIT-DAMPAK.md`): 32 RT × 25–60 → **800–1920 KK**; 23 KK × 3,5–4,5 → **80–104 jiwa**. Semua nilai ini berlabel **ASUMSI** dan spanduk **BELUM TERKALIBRASI** selama data paparan wilayah dan kalibrasi riwayat BNPB belum dimuat.

Kelas kerusakan indikatif dari tinggi air (`indicativeDamageClass`): < 30 cm ringan, 30–100 cm sedang, > 100 cm berat; hanya urutan prioritas kaji cepat, bukan penilaian resmi. Tinggi air tidak pernah dikalikan menjadi jumlah rumah.

## 5. Rumus paparan (data wilayah, N25-6)

Bila `data/exposure/exposure.json` memuat kelurahan/desa terkait (lihat `docs/DATA-PAPARAN.md`), rasio lokal menggantikan konstanta asumsi:

- **KK dari RT, kelurahan disebut:** `RT × (KK_kel / RT_kel)`; batas keyakinan 0,5.
- **KK dari RT, kelurahan tak disebut:** `RT × kuartil P25–P75 KK/RT` se-kabupaten (minimal 3 satuan data, `MIN_UNITS_FOR_RATIO`); batas 0,3.
- **Jiwa dari KK:** `KK × (penduduk_kel / KK_kel)` atau kuartil P25–P75 kabupaten; batas 0,5 / 0,4.
- **Jiwa dari "desa terdampak" tanpa RT/KK:** `penduduk desa × fraksi (P25–P75 kalibrasi)`; batas 0,2. Tanpa fraksi terkalibrasi: `TIDAK_ADA` ("butuh kalibrasi").
- Hasil dibulatkan agar tidak tampak presisi palsu (`roundAntiFalsePrecision`). **Tidak ada angka orang dari radius lingkaran.** Wilayah tanpa data: `TIDAK_ADA` + "butuh data paparan <wilayah>".

Kalibrasi (`docs/KALIBRASI-DAMPAK.md`) memakai ekspor riwayat DIBI BNPB: minimal 30 sampel per kategori (`MIN_SAMPLES_PER_CATEGORY`), rentang P25–P75, dan uji-balik dengan target cakupan 70%. Contoh ilustrasi (BUKAN data nyata): bila kuartil KK/RT kabupaten 30–45 dan dilaporkan 10 RT, maka KK = 300–450.

## 6. Standar Sphere dan statusnya

Kebutuhan dasar Live (air, hunian, jamban) memakai **tiga standar Sphere 2018 berstatus `BERSUMBER`**: 15 L air/orang/hari, 3,5 m² hunian/orang, 1 jamban per 20 orang. Jumlah orang hanya boleh dari angka `RESMI`/`DILAPORKAN` (`livePeopleForNeeds`); jiwa pengungsi `TURUNAN` dari KK pengungsi yang dilaporkan dipakai sebagai hitungan **sementara**. Tanpa angka berbasis laporan: "Belum dapat dihitung" — bukan 1 dan bukan 0 — dan ketiadaan itu **tidak menurunkan Kelas Respons**. Semua angka populasi/kapasitas lain berlabel `SIMULASI` atau asumsi.

## 7. Koreksi manusia

Koordinator dapat **menyetujui** (hanya angka `DILAPORKAN`), **mengoreksi** (nilai min–max bilangan bulat, 0 ≤ min ≤ max), atau **menolak** satu bidang, dengan alasan 5–400 karakter tanpa deretan angka panjang (telepon/rekening). Hasil berjenjang `TERVERIFIKASI` (keyakinan minimum 0,85, sumber "Koordinator MDMC"), tetap di bawah angka resmi, berlabel "Internal MDMC (usulan)", dan tercatat di audit log. Angka `RESMI` tidak dapat dikoreksi dari panel dampak; satu-satunya jalan adalah mencabut pengesahan impor (alur pengesahan manusia).

## 8. Contoh tertelusur: enam kejadian prompt §1

Hasil `npm.cmd run audit:impact` pada kalimat golden sintetis (tanpa nama orang; satu waktu terbit yang sama untuk semua kalimat). Tabel lengkap dan basisnya ada di `docs/AUDIT-DAMPAK.md`.

| Kejadian | Hasil fusi yang tertelusur | Catatan |
|---|---|---|
| Banjir Jakarta Selatan (7 kalimat) | 140 jiwa (DILAPORKAN), 32 RT, tinggi air 108 cm, mengungsi 9–30 jiwa (MODEL) | Tanpa kalimat bertanggal berbeda, "sekarang" vs "puncak" tidak dapat dibedakan dalam audit; urutan waktu diuji pada tes N25-5/N25-7 |
| Banjir Kab. Tangerang (3 kalimat) | tinggi air 70–120 cm, 100 KK mengungsi; jiwa terdampak **TIDAK_ADA** | Headline "Jumlah warga terdampak belum dilaporkan" — tidak ditebak |
| Banjir Kab. Trenggalek (2 kalimat) | 17 jiwa, 11 KK, 8 rumah (DILAPORKAN); mengungsi 4–13 jiwa (MODEL) | |
| Tabel BNPB — Padang Pariaman | 472 jiwa, 118 KK, 8 kecamatan (DILAPORKAN) | Dinilai terpisah dari dua kabupaten lain |
| Tabel BNPB — Bima | 422 jiwa, 116 KK, 4 desa, 49 rumah (DILAPORKAN); mengungsi 29–90 jiwa (MODEL) | |
| Tabel BNPB — Dompu | 23 KK, 3 desa (DILAPORKAN); jiwa 80–104 (TURUNAN, KK × 3,5–4,5 ASUMSI) | Satu-satunya angka orang di sini berasal dari rumus turunan, dan berlabel demikian |

Kecocokan nama kabupaten pada tabel BNPB dan kejadian golden di atas adalah **uji mesin ekstraksi pada teks sintetis**, bukan klaim bahwa laporan nyata tertentu telah ditangkap.

## 9. Batas validitas (baca sebelum memakai angka)

- **Media bisa keliru atau saling menyalin.** Dua berita dengan angka sama belum tentu dua sumber independen; sistem hanya mencegah menjumlahkannya, tidak dapat memverifikasi kebenarannya.
- **Golden set bersifat dalam-sampel** (presisi/recall 100% membuktikan pola berfungsi, bukan akurasi pada berita nyata). Kinerja luar-sampel lebih rendah dan belum diukur.
- **Angka TURUNAN dan MODEL bukan data.** Rentangnya lebar, keyakinannya rendah, dan sampai data paparan serta kalibrasi dimuat, semuanya berlabel BELUM TERKALIBRASI.
- **Cakupan bergantung umpan.** Kejadian yang tidak muncul di umpan yang dipantau tidak akan dinilai; `audit:coverage` hanyalah potret satu waktu.
- **BNPB belum otomatis.** Sumber ArcGIS BNPB saat ini tidak mengembalikan baris; angka resmi masuk lewat impor manual yang disahkan manusia.
- **Ambang kartu tindakan berstatus demo** sampai ditinjau praktisi MDMC (`docs/PANDUAN-TINJAUAN-AMBANG.md`).
- Keluaran adalah **bahan koordinasi** (informasi, peringatan, permintaan data, tawaran asistensi). Mesin tidak menerbitkan Instruksi dan tidak mengubah Status Resmi.
