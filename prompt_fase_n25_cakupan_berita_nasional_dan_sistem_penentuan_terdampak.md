# PROMPT FASE N25 (LAMPIRAN L5 / TRACK G): Cakupan Berita Bencana Nasional yang Benar-Benar Masuk · Sistem Penentuan Dampak (Terdampak) yang Riil, Berjenjang, dan Jujur

> **Lampiran L5 dari Prompt Induk** `prompt_master_n19_n24_eksekusi_berkelanjutan.md` (lihat §14 di sana). Master Run N19–N24 sudah `SELESAI` (commit terakhir `1ad68c7`). Berkas ini adalah **Track G**: satu prompt, satu kali jalan, **tanpa berhenti per kartu** (`N25-0` → `N25-11`). Aturan operasi (siklus kartu RED→GREEN→REFACTOR, V1/V2/V3, 1 kartu = 1 commit, buku besar, debugging 3 putaran → `DITUNDA`, kebersihan pekerjaan) **identik** dengan Prompt Induk §3–§4 dan `AGENTS.md`. Bila bertentangan dengan `AGENTS.md`, **`AGENTS.md` menang** (catat di `docs/DEVIATIONS.md`).

---

## 0. Cara Memakai (untuk Pemilik Proyek)

Buka **satu chat baru** di VS Code Claude pada folder `C:\Users\Admin\MDMC`, tempel:

> Baca `AGENTS.md`, `PROGRESS.md`, `docs/MASTER-LEDGER.md`, `prompt_master_n19_n24_eksekusi_berkelanjutan.md` §3–§4 dan §14, lalu `prompt_fase_n25_cakupan_berita_nasional_dan_sistem_penentuan_terdampak.md` sampai habis. Laksanakan **seluruh** kartu `N25-0` → `N25-11` berurutan tanpa berhenti di antara kartu. Bila terputus, saya akan mengetik `lanjut`; teruskan dari kartu pertama yang belum `SELESAI` di `docs/MASTER-LEDGER.md`.

---

## 1. Latar Belakang: Apa yang Terjadi (Bukti, Bukan Dugaan)

Pemilik proyek menunjukkan ringkasan kejadian bencana 12–13 Desember 2026 yang **tidak muncul** di sistem Live, padahal sepatutnya muncul:

| Kejadian pada tangkapan layar (diparafrasekan) | Angka dampak yang tertulis |
|---|---|
| Banjir **Jakarta Selatan** — luapan Kali Krukut dan Anak Kali Cideng | 32 RT terendam (puncak) → surut, tersisa 28 RT; tinggi genangan maks. 108 cm di Cipete Utara; 140 warga terdampak |
| Banjir **Kab. Tangerang** — Cipayeun, perumahan Grand Daru Jambe | genangan 70–120 cm; ±100 KK dievakuasi |
| Tanah bergerak **Kab. Trenggalek** — Dusun Kojur, Desa Gemaharjo, Kec. Watulimo | 8 rumah, 11 KK, 17 jiwa |
| Laporan Penanganan **BNPB** (tabel per kabupaten) — Padang Pariaman: banjir & longsor, 8 kecamatan | 118 KK / 472 jiwa terdampak; 2 KK mengungsi |
| …Kab. Bima (NTB): banjir 4 desa Madapangga | 116 KK / 422 jiwa / 49 rumah |
| …Kab. Dompu (NTB): banjir 3 desa | 23 KK |

Pemilik juga menilai **estimasi terdampak tidak riil**. Diagnosis di bawah dibuat dengan **membaca kode dan menjalankan probe baca-saja** di mesin ini (skrip sementara di luar repo). Perhatikan pembedaan **TERBUKTI** vs **DUGAAN** — jangan menganggap dugaan sebagai fakta; kartu `N25-1` yang membuktikan atau menggugurkannya dengan tes.

### 1.1 Terbukti (kode dibaca / probe dijalankan)

**D-1 — Saringan relevansi bukan penyebab utama, tetapi punya celah nyata.** Probe `evaluateNewsRelevance` pada judul rekonstruksi (bukan judul asli artikel — saya tidak punya tautan aslinya):
- LOLOS: "Banjir Jakarta Selatan, 32 RT Terendam…", "Kali Cideng Meluap, 32 RT … Terendam", judul Tangerang berverba "meluap/terendam/dievakuasi", judul BNPB berpola "… KK Terdampak".
- **DITOLAK keliru** (`DITOLAK_MITIGASI_PENCEGAHAN`): "Tanah Bergerak di Trenggalek, 8 Rumah Warga Retak dan **Terancam** Longsor" (kata "terancam" memicu lapisan *prakiraan* walau ada kerusakan nyata "retak").
- **DITOLAK keliru** (`DITOLAK_TANPA_BUKTI_KEJADIAN`): "**Genangan** di Cipete Utara **Capai 108 Cm** Akibat **Luapan** Kali Krukut" — "genangan/luapan/capai … cm" tidak dihitung sebagai bukti kejadian.
- **"Tanah Gerak … Terjadi Lagi, Warga Mengungsi"**: prasaring kosakata (`isDisasterRelevant`) `false` **dan** `DITOLAK_TANPA_BUKTI_KEJADIAN` — "tanah gerak" tidak dikenal.
- **"Air Merendam Perumahan … Warga Mengungsi"** (tanpa kata "banjir"): prasaring `false` ⇒ dibuang diam-diam di `newsScraper.ts` sebelum saringan semantik; lokasi "Tangerang" pun tidak ter-geocode (geo `-`).

**D-2 — Penyebab utama hampir pasti ada di cakupan umpan, bukan saringan.** `sourceRegistry.ts` (konstanta `GOOGLE_NEWS_*_RSS`, baris ±147–156):
- Kueri berbasis **frasa tepat** dalam tanda kutip (`"banjir bandang"`, `"rumah terendam"`, `"tanah longsor"`, `"gempa bumi"`…). Kata "banjir" saja, "genangan", "meluap", "tanah bergerak", "pergerakan tanah", "luapan" **tidak ada** dalam kueri mana pun.
- Kueri nasional mensyaratkan salah satu kata wilayah: `Indonesia OR Aceh OR Sumatra OR Kalimantan OR Sulawesi OR Papua OR Jawa OR NTT OR NTB`. **Jakarta, Banten, Tangerang, Sumatera (ejaan resmi; kueri memakai "Sumatra"), Jawa Timur/Jawa Barat tanpa kata "Jawa"** tidak tertangkap bila artikel tidak memuat salah satunya.
- `fetchNewsIncidents` membatasi **18 insiden nasional** (`maxNationalItems`) dan **16 DIY** secara *first-come*: pada hari ramai, kejadian yang terlambat dalam urutan umpan **dibuang oleh batas tampilan**, bukan oleh mutu.
- Sumber resmi BNPB: siaran pers/informasi dicatat `tidak_tersedia` (HTTP 403, `sourceRegistry.ts` id `bnpb_siaran_pers`). Satu-satunya jalur BNPB adalah `bnpbGeoportalSource.ts` (ArcGIS `FeatureServer`, 30 baris terbaru). **"Laporan Penanganan BNPB" berbentuk tabel per kabupaten tidak punya adaptor sama sekali.**

**D-3 — Geocoding turun ke tingkat provinsi.** Probe `geocodeCleanNewsText`: Trenggalek → `kabupatenNames = ["Jawa Timur"]`, Jakarta Selatan → `["DKI Jakarta"]`, Padang Pariaman → `["Sumatra Barat"]`, Bima/Dompu → `["Nusa Tenggara Barat"]`, walau `geoPrecision` bertuliskan `kabupaten` dan "trenggalek/bima/dompu" ada di gazetteer. Penyebab belum diselidiki (kandidat: entri gazetteer berlabel provinsi). Akibat: poligon/radius/estimasi dampak salah tempat.

**D-4 — Sinyal "surut" tidak dikenali.** Probe `detectResolutionSignal`: "Banjir Jakarta Selatan **Mulai Surut, Tersisa 28 RT** Tergenang" ⇒ `hasResolutionSignal = false`. Sistem tidak membedakan **puncak (32 RT)** dari **kondisi sekarang (28 RT)**; keduanya tak punya tempat dalam model data.

**D-5 — Estimasi terdampak tidak riil, dan angka di teks tidak dipakai.**
- Berita media (Tier 3) selalu `affected = 0`, `impactVerified = false` (`newsScraper.ts` ±489–537: "DILARANG mengarang angka"). Angka yang **tertulis di artikel** (140 warga, 32 RT, 100 KK, 17 jiwa) **tidak pernah diekstrak**. Satu-satunya ekstraksi: tinggi air cm di `bnpbGeoportalSource.ts` (`extractExplicitWaterLevelCm`).
- Begitu insiden dikonfirmasi koordinator / dikorroborasi (`aggregator.ts` ±691–717) atau berasal dari sumber lain, angka dihasilkan `estimatePreliminaryLiveImpact(hazard, severity, radiusKm)` (`indonesiaGeocoder.ts` ±1919): **`luas = π·r²·0,45` × kepadatan-per-bahaya × pengali-keparahan**, lantai 120 orang. Contoh nyata dari rumus: **banjir, "siaga", radius nasional 4,5 km ⇒ ≈ 14.430 "terdampak"** (DIY, r = 2 km ⇒ ≈ 2.848) — padahal laporan menyebut **140 warga / 32 RT**. Rumus ini tidak membaca RT, KK, rumah, kedalaman, maupun sumber, dan memberi `±15%` rentang palsu-presisi.
- Tipe `IncidentRecord` punya `affected/affectedLow/affectedHigh/displaced/vulnerable/damagedHouses/submergedHouses/waterLevelCm`, tetapi **tanpa** asal-usul tiap angka (resmi? dilaporkan? turunan? model?), tanpa waktu-berlaku, tanpa kepercayaan per bidang.

### 1.2 Dugaan (belum terbukti — jangan dianggap fakta; buktikan di `N25-1`)

- **H-1** Google News RSS mengembalikan ≤ ~100 butir per kueri dan urutannya tidak menjamin kejadian di atas muncul; kueri lebih luas diperlukan, tetapi **perilaku persis Google (pencocokan varian ejaan "Sumatra/Sumatera", pembobotan frasa)** hanya bisa diukur dari jaringan nyata. Tes unit tidak boleh memanggil jaringan (I-5); ukur dengan skrip `audit:coverage` manual **di luar `verify`**, dan simpan hasilnya sebagai ringkasan jumlah, bukan salinan artikel (I-19).
- **H-2** Endpoint `gis.bnpb.go.id/.../Kejadian_Bencana/FeatureServer/0` mungkin lambat/tidak merespons atau memuat data tertunda; belum diuji dari mesin ini.
- **H-3** Sebagian artikel mungkin berusia > jendela segar (48/72/336 jam per bahaya) atau lolos tetapi terbuang batas 18 butir.

---

## 2. Tafsir & Sasaran

1. **Cakupan:** kejadian bencana alam **di seluruh Indonesia** yang diberitakan media kredibel atau dilaporkan resmi harus **masuk** Mode Live — tanpa bergantung pada kata wilayah tertentu — dengan mutu saringan tetap (D3 Prompt Induk: presisi ≥ 0,95; 0 *false positive* kategori bukan-bencana-alam; recall tidak turun).
2. **Dampak riil:** setiap insiden Live punya **Penilaian Dampak** (`ImpactAssessment`) yang menyatakan, **per bidang**: nilai/rentang, **dasar** (`RESMI` / `DILAPORKAN` / `TURUNAN` / `MODEL` / `TIDAK_ADA`), sumber & kutipan, waktu-berlaku, fase (*meningkat / puncak / surut / pulih*), dan keyakinan. Angka yang tertulis di artikel/laporan **diekstrak dan dikutip**; angka turunan **diberi label dan rentang**; bila tidak ada dasar, tampil **"Belum ada angka dampak"**, bukan angka karangan.
3. **Kejujuran tata kelola:** Penilaian Dampak adalah **Internal MDMC (usulan)** (I-9); angka `RESMI` hanya dari BNPB/BPBD/BMKG/PVMBG (umpan terstruktur atau input manusia berwenang) dan tampil di kolom **Status Resmi** terpisah; mesin tidak pernah menyalin keduanya.
4. **Dihitung dari data nyata, bukan konstanta karangan:** bila angka lapangan tidak lengkap, perhitungan memakai **data paparan wilayah** (penduduk/KK/RT per kelurahan-desa) dan **rasio empiris dari riwayat kejadian BNPB** dengan rentang, sumber, dan ukuran sampel (§3.8). Tanpa data itu, turunan dinonaktifkan dan sistem menyebut data apa yang kurang. Tidak ada presisi semu.
5. **Bisa langsung ditindaklanjuti (tujuan akhir):** setiap angka dampak dan setiap aspek lain (verifikasi, kebutuhan, sumber daya, peringatan, laporan warga, rapat, pemulihan) disertai **kartu tindakan** — *apa yang dilakukan, oleh unit MDMC mana, kepada siapa lewat jalur Koordinasi, kapan, dengan angka dan dasar apa, data apa yang masih kurang* — sehingga pimpinan MDMC mengerti langkah berikutnya tanpa menafsirkan angka sendiri (§3.9). Kartu hanya berupa **Koordinasi/tugas internal, bukan Instruksi** (I-11) dan berlabel Internal MDMC (usulan).
6. **Tidak menyentuh Mode Simulasi:** dunia simulasi (`src/lib/world/`, `src/lib/engines/impact.ts` `estimatePolygonImpact`) **tidak berubah**; sidik jejak `95b4a7c1…e4e920` (39 event) tetap identik byte (I-6).

**Yang tidak boleh dilakukan:** mengarang angka; mengalikan jumlah rumah menjadi cm (`ANTI-BUG #1` BNPB tetap berlaku untuk **semua** pengekstrak); menjumlahkan angka yang sama dari dua media seolah dua kejadian; menyalin potongan artikel berhak cipta ke fixture/repo (fixture ditulis ulang **sintetis** + nama tempat publik, tanpa nama orang — I-12, I-19); memanggil jaringan dari tes; menambah pustaka native.

---

## 3. Arsitektur Penilaian Dampak (Spesifikasi)

### 3.1 Modul baru (semua murni, deterministik, tanpa jaringan)
`src/lib/live/impact/` — `impactExtractor.ts`, `impactFusion.ts`, `impactDerivation.ts`, `impactAssessment.ts`, `impactTypes.ts`, `impactLexicon.ts`. Boleh memakai `src/lib/engines/impact.ts` (`getHazardRates`) hanya untuk laju pengungsian generik.

### 3.2 Tipe inti (`impactTypes.ts`)
```ts
type ImpactBasis = "RESMI" | "DILAPORKAN" | "TURUNAN" | "MODEL" | "TIDAK_ADA";
type ImpactPhase = "MENINGKAT" | "PUNCAK" | "SURUT" | "PULIH" | "TAK_DIKETAHUI";
interface ImpactValue {             // satu bidang dampak
  min: number; max: number;         // nilai tunggal = min===max
  unit: ImpactUnit;                 // 'rt'|'rw'|'kk'|'jiwa'|'rumah'|'desa'|'kecamatan'|'cm'|'unit'|'ha'|...
  basis: ImpactBasis;
  confidence: number;               // 0..1, rumus deterministik (lihat 3.6)
  asOf: string;                     // ISO waktu-berlaku (waktu terbit sumber), BUKAN waktu ambil
  phase: ImpactPhase;
  scope: string | null;             // lokasi yang dicakup angka ("Cipete Utara", "Kab. Bima")
  evidence: ImpactEvidence[];       // {sourceId, sourceName, url, span (potongan ≤ 200 karakter ditulis ulang), kind:'kutipan-langsung'|'turunan'}
  derivedFrom?: string[];           // id bidang lain bila TURUNAN + nama aturan (mis. 'kk×rataJiwaPerKK')
}
interface ImpactAssessment {
  incidentId: string;
  fields: Partial<Record<ImpactField, ImpactValue>>;   // rtTerdampak, kkTerdampak, jiwaTerdampak, rumahTerendam,
                                                       // rumahRusakRingan|Sedang|Berat, rumahHanyut, mengungsiKk, mengungsiJiwa,
                                                       // meninggal, lukaLuka, hilang, desaTerdampak, kecamatanTerdampak,
                                                       // tinggiAirCm, fasumRusak, lahanHa
  history: ImpactSnapshot[];                           // jejak per waktu (puncak vs sekarang)
  headline: { affectedLow: number; affectedHigh: number; affectedBest: number|null; basis: ImpactBasis; label: string };
  completeness: number;                                 // 0..1: berapa bidang inti terisi dengan basis ≠ TIDAK_ADA
  conflicts: ImpactConflict[];                          // sumber saling bertentangan
}
```
`headline` memetakan ke `affected/affectedLow/affectedHigh/displaced` lama (kompatibel mundur). Bila `headline.basis === "TIDAK_ADA"` → `affected = 0` **dan** UI menampilkan "Belum ada angka dampak" (bukan `0`).

### 3.3 Ekstraktor angka (`impactExtractor.ts`) — inti "sistem penentuan terdampak"
Fungsi murni `extractImpact(text: string, ctx: {publishedAt, hazard, sourceName}): ExtractedImpact[]`.
- **Pola satuan (Indonesia)**: `RT`/`RW` ("32 RT", "3 RW"), `KK` ("±100 KK", "sekitar 118 kepala keluarga"), `jiwa`/`warga`/`orang`/`penduduk` ("140 warga", "472 jiwa"), `rumah`/`unit rumah`/`bangunan` dengan **kelas** (terendam, rusak ringan/sedang/berat, hanyut, hancur, retak), `desa`/`kelurahan`/`kecamatan`/`dusun` (jumlah **atau** daftar nama), `mengungsi`/`dievakuasi`/`pengungsi` (+ KK/jiwa), korban (`meninggal/tewas/korban jiwa`, `luka`, `hilang`), `cm`/`sentimeter`/`m`/`meter` **hanya** dalam konteks tinggi air/genangan/kedalaman (reuse & perluas `extractExplicitWaterLevelCm`), fasilitas (`sekolah`, `jembatan`, `jalan`, `puskesmas`, `masjid`), luas (`hektare`/`ha`).
- **Angka**: digit (`1.200`, `1,5`, `108`), pemisah ribuan titik & desimal koma, **kata bilangan** (`seratus`, `dua puluh`, `puluhan`→ rentang 10–99 dengan basis `DILAPORKAN` & keyakinan rendah, `ratusan`, `ribuan`), **rentang** (`70–120 cm`, `70 sampai 120 cm`, `70 s.d. 120 cm`), pendekatan (`±`, `sekitar`, `lebih dari`, `kurang dari`, `hingga`, `maksimal` → batas bawah/atas, **bukan** nilai pasti), gabungan ("8 rumah, 11 KK, 17 jiwa" → tiga bidang).
- **Anti-bug wajib (tes khusus):** (1) jumlah rumah/KK/jiwa **tidak pernah** menjadi cm; (2) angka bukan dampak diabaikan: jam ("pukul 14.30"), tanggal, magnitudo (`M5,3`), kedalaman gempa (km), kode pos, nomor jalan, jarak, suhu, curah hujan (mm) — kecuali curah hujan masuk bidang terpisah `curahHujanMm` (opsional); (3) satuan harus melekat pada angka (`jarak ≤ 4 token`), bukan angka tetangga; (4) "x dari y" ("2 dari 8 kecamatan") dipecah benar; (5) angka yang sama muncul di judul **dan** isi dihitung **sekali** (dedupe per bidang+lokasi+asOf); (6) kutipan sumber bersyarat ("diperkirakan", "berpotensi", "bisa mencapai") ⇒ `basis` tetap `DILAPORKAN` tetapi `confidence` diturunkan dan `phase` bukan `PUNCAK` — prakiraan **bukan** dampak.
- **Fase**: kata kunci → `MENINGKAT` ("terus naik", "meluas"), `PUNCAK` ("terparah", "mencapai", "hingga"), `SURUT` ("surut", "tersisa", "berangsur", "masih tergenang X"), `PULIH` ("sudah normal", "bersih"). **Perbaiki D-4:** tambahkan sinyal "surut/tersisa/berangsur" ke `RESOLUTION_CUES` **hanya sebagai penanda fase**, **bukan** untuk mengarsipkan: insiden dengan sisa genangan/korban/pengungsi **tetap `PEMANTAUAN_LANJUTAN`** (jangan `SELESAI_ARSIP`) sampai tak ada laporan baru ≥ jendela segar **atau** ada penutupan eksplisit ("kembali normal", "pengungsi pulang", penutupan resmi). Tes: "tersisa 28 RT" ⇒ fase `SURUT`, `rtTerdampak.max = 28` (asOf kini) dan riwayat memuat `32` (puncak) — **keduanya tersimpan**, tidak saling menimpa.
- **Per lokasi**: "Cipete Utara 108 cm" dan "lokasi lain 40 cm" tidak digabung menjadi satu angka; `tinggiAirCm` memuat `max` global **dan** daftar per-lokasi di `evidence`.

### 3.4 Fusi multi-sumber (`impactFusion.ts`)
Untuk satu insiden (hasil klaster, lihat `N25-2`), kumpulkan seluruh `ExtractedImpact` dari: umpan resmi terstruktur (BNPB ArcGIS/BMKG/PVMBG), **impor laporan resmi manual** (`N25-10`), laporan relawan terverifikasi & *ground check* (`N23-3`), koordinator, media. Aturan:
1. **Prioritas basis per bidang:** `RESMI` > relawan/koordinator terverifikasi (`DILAPORKAN`, `trustTier` 2) > media dengan angka eksplisit (`DILAPORKAN`, `trustTier` 3) > `TURUNAN` > `MODEL` > `TIDAK_ADA`. Prioritas **tidak** menghapus yang lebih rendah: yang lebih rendah tetap tampil sebagai pembanding bila berbeda > 25 %.
2. **Sumber sama, waktu beda:** ambil **terbaru menurut `asOf`** untuk kondisi sekarang; **simpan puncak** (maks historis) di `history` — keduanya tampil.
3. **Sumber berbeda, nilai berbeda:** bila saling tumpang tindih → rentang gabungan `[min, max]` dengan `conflicts[]`; bila terpisah jauh (> 2×) → **jangan** merata-ratakan; tampilkan nilai berprioritas tertinggi + peringatan "angka bertentangan".
4. **Tidak ada penjumlahan lintas-sumber untuk kejadian yang sama.** Penjumlahan hanya antar-**lokasi berbeda** dalam satu insiden (mis. tiga desa di Dompu) dan hanya bila `scope` berbeda.
5. **Dedup kutipan ulang:** media yang menyalin siaran BNPB bukan konfirmasi independen (pakai deteksi dasar `newsDedupe.ts`; kloning ≥ 0,8 kemiripan dihitung satu).

### 3.5 Turunan berlabel (`impactDerivation.ts`) — hanya mengisi bidang yang **kosong**, tidak menimpa yang dilaporkan
> **Konstanta pada tabel ini adalah CADANGAN.** Bila data paparan wilayah dan kalibrasi empiris tersedia (§3.8), nilai dari sana menggantikannya dan konstanta ini tidak dipakai; bila tidak tersedia, konstanta dipakai berlabel `ASUMSI` dengan spanduk **BELUM TERKALIBRASI**.

| Dari | Ke | Aturan (konstanta berlabel `SIMULASI`/asumsi model, rentang bukan titik) |
|---|---|---|
| `kk` | `jiwa` | × rata-rata jiwa/KK **3,5–4,5** (asumsi model; ganti dengan nilai provinsi bila tersedia dari data bersumber) — `TURUNAN`, keyakinan ≤ 0,5 |
| `rt` | `kk` | × **25–60 KK/RT** (rentang perkotaan padat vs. perdesaan; asumsi model) — keyakinan ≤ 0,3; bukan `RESMI` |
| `rumahTerendam` | `kk` | ≈ 1 rumah : 1 KK (rentang 0,8–1,2) |
| `kk`/`jiwa` terdampak | `mengungsi` | hanya bila **tidak ada** laporan pengungsi; laju dari `getHazardRates` (tetap `MODEL`, keyakinan ≤ 0,3, berlabel) |
| `tinggiAirCm` | kelas kerusakan indikatif | < 30 cm ringan; 30–100 sedang; > 100 berat (**indikatif, bukan penilaian resmi**) — untuk menyarankan prioritas kaji cepat, tidak mengisi `rumahRusak*` |
| `jiwa`/`kk` | kebutuhan dasar | standar **Sphere 2018 (`BERSUMBER`)**: air, tempat tinggal, sanitasi — dihitung dari **mengungsi** (bila ada) × rentang; bila tidak ada dasar ⇒ "belum dapat dihitung" |
Aturan keras: turunan **tidak pernah** berbasis `RESMI`/`DILAPORKAN`; rantai turunan ≤ 1 tingkat (jangan turunan-dari-turunan); tampilkan rumus di antarmuka (`derivedFrom`).

### 3.6 Keyakinan (deterministik, tanpa LLM)
`confidence = base(basis) × sourceReliability × recency × explicitness × consistency`, dengan `base`: RESMI 0,95; DILAPORKAN-terverifikasi 0,8; DILAPORKAN-media 0,6; TURUNAN 0,4; MODEL 0,2. `recency` meluruh menurut jendela segar bahaya (N13); `explicitness` turun bila `±/sekitar/puluhan/ratusan`; `consistency` turun bila `conflicts`. Rumus ditulis di `docs/METODE-PENILAIAN-DAMPAK.md` lengkap dengan contoh angka; **nilai konstanta dicatat sebagai asumsi model** (I-12), bukan fakta.

### 3.7 Mengganti sumber angka lama
- `newsScraper.ts`: hapus pengaturan paksa `affected: 0` murni; isi `impactAssessment` dari `extractImpact(judul+deskripsi)`. `impactVerified` tetap `false` untuk Tier 3 (angka = **"dilaporkan media, belum terverifikasi"**, bukan klaim MDMC).
- `aggregator.ts` ±691–717 (konfirmasi koordinator): **jangan lagi** memanggil `estimatePreliminaryLiveImpact` untuk menimpa; koordinator **mengonfirmasi/mengoreksi** angka (lihat `N25-7`). Bila tak ada angka dilaporkan, status tetap `TIDAK_ADA`.
- `estimatePreliminaryLiveImpact`: **dipertahankan** hanya untuk sumber model-fisik (`bmkgSource` gempa MMI, `usgsSource`, `pvmbgVolcanoSource`, `darwinVaacSource`, `bmkgNowcast`), dilabeli `MODEL` dan **dipisah** dari `headline` bila ada angka `DILAPORKAN`/`RESMI`. Catat daftar pemanggil di `docs/DEVIATIONS.md`; ekspektasi tes lama **tidak diubah** — jika sebuah tes lama mengunci angka model untuk jalur berita/koordinator, perbarui **penyiapan** (bukan asersi niat) dan jelaskan di `DEVIATIONS.md`.

### 3.8 Dari "Rumus Generik" ke Perhitungan Riil: Data Paparan Nyata + Kalibrasi Empiris

**Prinsip "tepat" yang jujur.** Tidak ada model yang dapat menebak jumlah warga terdampak tanpa data lapangan. Maka tingkat ketepatan mengikuti tingkat bukti: (1) **angka lapangan/resmi** dipakai apa adanya; (2) bila harus dihitung, pakai **data paparan nyata wilayah itu** (penduduk, KK, RT per kelurahan/desa) dan **rasio empiris dari kejadian historis** (bukan konstanta karangan); (3) hasil **selalu berupa rentang + dasar + ukuran sampel**; (4) bila data paparan atau kalibrasi tidak ada, turunan **dinonaktifkan** dan sistem berkata apa yang kurang ("butuh jumlah RT per kelurahan"), bukan memakai asumsi diam-diam. **Presisi semu dilarang**: angka dibulatkan menurut lebar rentangnya (rentang > 1,3× ⇒ maksimal 2 angka signifikan) dan tidak pernah ditampilkan lebih rinci daripada dasarnya.

**3.8.1 Data paparan (`src/lib/live/exposure/`, `data/exposure/`)** — per kelurahan/desa: kode wilayah, nama, penduduk, jumlah KK (rumah tangga), jumlah RT/RW (bila ada), luas km², (opsional) jumlah rumah. Skrip `npm.cmd run exposure:build` membangun `data/exposure/*.json` dari **berkas masukan publik yang diletakkan pemilik** di `data/exposure/input/` (kandidat sumber: BPS — Sensus Penduduk 2020/proyeksi; data agregat kependudukan Kemendagri; data publik pemerintah daerah untuk jumlah RT/RW). **Agen tidak boleh mengarang angka, menebak URL, atau mengunduh dari sumber yang tidak terbukti terbuka** (D9): sediakan skema, pemuat, validator (kode wilayah, rentang wajar, KK ≤ penduduk), templat CSV, dan `docs/DATA-PAPARAN.md` yang memberi tahu pemilik persis berkas apa yang harus diunduh dan di mana diletakkan. Tes memakai fixture **sintetis** kecil. Skrip melaporkan **cakupan per provinsi** (berapa kelurahan/desa memiliki data); wilayah tanpa data ⇒ hitungan paparan `TIDAK_ADA` dengan pesan "butuh data paparan <wilayah>".

**3.8.2 Rumus paparan (deterministik, aritmetika interval)** — memakai data §3.8.1; hanya mengisi bidang yang kosong (§3.5):
- **Banjir/genangan, bila RT tergenang diketahui:** `KK = Σ_kelurahan( RT_tergenang × KK_kel / RT_kel )`, `jiwa = KK × (penduduk_kel / KK_kel)`. Bila kelurahan tak disebut, pakai median KK/RT **kabupaten/kota** dengan rentang P25–P75 dari data paparan.
- **Bila hanya "desa/kelurahan terdampak" tanpa RT:** `jiwa = penduduk_desa × f`, dengan `f` = fraksi terdampak dari kalibrasi (§3.8.3) per bahaya dan kelas tinggi air; rentang lebar dan keyakinan rendah.
- **Longsor/tanah bergerak:** `KK = rumah_terdampak × 0,8–1,2` (rentang diganti kuantil empiris bila terkalibrasi); ancaman susulan **tidak** dihitung tanpa poligon zona.
- **Poligon resmi (BNPB/BMKG/PVMBG) bila ada:** tumpang-tindih poligon dengan sel paparan (penduduk desa × fraksi luas). **Tanpa poligon resmi, radius lingkaran hanya untuk menggambar di peta dan tidak pernah dipakai menghitung jumlah orang** (inilah akar angka 14.430 pada §1.1 D-5).
- **Gempa/erupsi:** tetap model MMI/zonasi yang sudah ada, berlabel `MODEL`, terpisah dari `headline` bila ada angka `DILAPORKAN`/`RESMI`.
- **Propagasi ketidakpastian:** setiap hasil memuat `uncertaintyDrivers[]` (mis. "rentang lebar terutama karena jumlah KK/RT tidak diketahui — minta data RT ke BPBD") agar pengguna tahu **data apa yang paling menurunkan ketidakpastian**.

**3.8.3 Kalibrasi empiris (`npm.cmd run calibrate:impact`)** — membaca **riwayat kejadian BNPB** (ekspor DIBI/data bencana resmi) yang diunduh pemilik ke `data/calibration/dibi-export.csv` (kolom minimal: tanggal, kabupaten/kota, jenis bencana, meninggal, hilang, luka, terdampak/menderita, mengungsi, rumah rusak berat/sedang/ringan, rumah terendam, fasilitas). Menghitung **per jenis bahaya** (dan per kelas keparahan bila ada) distribusi rasio — `mengungsi/terdampak`, `rumah terendam/KK`, `rusak/terendam`, `korban/terdampak`, `fraksi terdampak/penduduk desa` — dengan **kuantil P10/P25/P50/P75/P90, jumlah sampel `n`, dan periode data**; menulis `data/calibration/impact-ratios.json` + `docs/KALIBRASI-DAMPAK.md`. Rentang "tipikal" = P25–P75; "batas lebar" = P10–P90. Kategori dengan `n < 30` ⇒ pakai kategori induk atau nonaktif + peringatan. **Back-test** wajib: sisihkan 20 % kejadian (pembagian deterministik berdasar hash id), hitung median galat relatif dan **cakupan interval** (target ≥ 70 % nilai nyata jatuh dalam P10–P90); bila tidak tercapai ⇒ lebarkan rentang atau nonaktifkan turunan itu, dan catat jujur. Bila berkas **tidak ada** ⇒ status **BELUM TERKALIBRASI**: konstanta §3.5 tetap dipakai tetapi berlabel `ASUMSI` dengan spanduk di panel. **Agen tidak boleh mengarang isi ekspor BNPB**; tes memakai fixture sintetis. Catatan penting: laporan awal media/BPBD lazim direvisi naik/turun pada laporan akhir — karena itu angka awal selalu membawa `asOf` dan label "laporan awal".

### 3.9 Lapisan Tindakan: "Apa yang Harus Dilakukan MDMC" (berlaku di semua aspek)

**Tujuan akhir Track G: setiap layar yang menampilkan angka juga menjawab "lalu apa yang harus saya lakukan, ke siapa, kapan, dan dengan dasar apa".** Angka tanpa tindakan tidak membantu pimpinan. Seluruh aspek memakai **satu tipe kartu tindakan** (`ActionCard`) yang dihasilkan **mesin aturan deterministik** (bukan LLM), sehingga hasilnya dapat diuji, ditelusuri, dan diaudit.

**3.9.1 Anatomi `ActionCard` (`src/lib/live/actions/actionTypes.ts`)**
```ts
interface ActionCard {
  id: string;                         // stabil: hash(ruleId + incidentId/topic + versi data)
  aspect: "VERIFIKASI" | "DAMPAK" | "KEBUTUHAN" | "SUMBER_DAYA" | "PERINGATAN" | "KOORDINASI" | "PEMULIHAN" | "DATA_KURANG" | "LAPORAN_WARGA" | "RAPAT";
  priority: "SEGERA" | "HARI_INI" | "PANTAU";   // tiap tingkat punya tenggat konkret dari aturan (mis. SEGERA = dalam 2 jam)
  headline: string;                   // 1 kalimat tindakan, diawali kata kerja, <= 140 karakter, memuat apa + siapa/di mana
  why: { text: string; figures: Array<{ field: string; valueText: string; basis: ImpactBasis; asOf: string; sourceName: string }> };
  who: { ownerUnit: string; counterpart?: string; channel: "KOORDINASI" | "INTERNAL" };  // counterpart TIDAK PERNAH PCM/PRM; lewat Pimpinan (PDM) bila perlu
  how: { kind: "informasi" | "peringatan" | "permintaan_data" | "tawaran_asistensi" | "tugas_internal"; checklist: string[]; draftMessage?: string };  // draf <= 1.500 karakter
  missing: string[];                  // data yang belum ada + cara memperolehnya
  basis: { ruleId: string; status: "DISAHKAN" | "USULAN" | "TANPA_ATURAN" };            // dirender <DasarAturan />
  reviewAt: string;                   // kapan dinilai ulang atau pemicu perubahan
  confidence: number;                 // dari ImpactAssessment
  state: "BARU" | "DIKERJAKAN" | "SELESAI" | "DITUNDA";                                 // keputusan manusia, tercatat audit
}
```

**3.9.2 Aturan pemetaan (`src/lib/live/actions/actionRules.ts` + `data/action-rules.json`)** — tabel data, bukan kode tersebar. Setiap aturan: kondisi atas `ImpactAssessment`/insiden/registri/peringatan → satu kartu. **Seluruh ambang berstatus `USULAN`** (I-10) dengan kolom `sumber` (standar bersumber / korpus aturan `DISAHKAN` / "ambang demo"); mengubahnya hanya lewat klik manusia berwenang + audit. Himpunan awal:
| Id | Pemicu | Kartu (inti) |
|---|---|---|
| A1 | basis terkuat hanya media (Tier 3) **atau** `completeness` < 0,4 **atau** ada `conflicts` | **Verifikasi dulu:** buat tugas *ground check* (`verificationAssignments`) + draf `permintaan_data` ke BPBD kab/kota untuk bidang yang kurang (mis. RT tergenang, jumlah pengungsi). Kartu tindakan lain tetap muncul tetapi diberi penanda "angka belum terverifikasi". |
| A2 | KK ≥ 50 **atau** jiwa ≥ 200 **atau** mengungsi > 0 (ambang awal "demo") | **Siapkan kaji cepat 3–12 jam** (Asesmen I–X) dengan daftar data yang dikumpulkan. |
| A3 | `mengungsi` ber-basis ≥ `DILAPORKAN` | **Hitung kebutuhan dasar pengungsi** dengan standar Sphere yang **sudah tercatat `BERSUMBER` di repo** (cari `Sphere`; standar yang belum tercatat bersumber berstatus `ASUMSI`): air, jamban, tempat berteduh = rentang jiwa × standar; draf `tawaran_asistensi`. Bila jiwa hanya `TURUNAN`: kartu pertama "konfirmasi jumlah jiwa", hitungan tampil sebagai **sementara**. |
| A4 | `mengungsi` ada | **Kelompok rentan:** rentang lansia/balita/ibu hamil/disabilitas dari proporsi berlabel asumsi; cek kebutuhan khusus. |
| A5 | meninggal/hilang/luka > 0 | **Eskalasi internal** (briefing Ketua) + `informasi` ke BPBD; pencarian-penyelamatan **bukan wewenang MDMC mandiri** ⇒ koordinasi, bukan tindakan sendiri. |
| A6 | akses/jalan/jembatan terputus | `informasi` rute logistik alternatif; tidak menjanjikan kapasitas yang `unknown`. |
| A7 | peringatan BMKG/hidrologi aktif di wilayah sama/hilir (N22-1) | `peringatan` kepada **Pimpinan PDM setempat** (jalur Pimpinan, bukan PCM/PRM langsung) dengan lead time dan label "model, bukan pengamatan" bila model. |
| A8 | fase `SURUT` | **Transisi pemulihan:** asesmen kerusakan, kebersihan, risiko kesehatan lingkungan; jangan menutup insiden sebelum syarat G3 dipenuhi. |
| A9 | kebutuhan (A3) dan registri sumber daya (N21-5) | **Kesenjangan:** "butuh X, terdaftar segar Y, `unknown` Z unit (tidak dihitung)"; saran unit terdekat bersumber registri; `unknown` tidak pernah dihitung tersedia (I-12). |
| A10 | kombinasi dampak + kapasitas | **Usulan Kelas Respons** C/B/A dengan ambang eksplisit, berlencana `Internal MDMC (usulan)`; kapasitas `unknown` tidak menurunkan kelas. |
| A11 | headline `TIDAK_ADA` | Kartu tunggal **"Belum ada angka dampak"** berisi langkah mendapatkannya (bukan layar kosong). |
| A12 | penolakan manusia | "Bukan bencana alam" (N20-3) menutup semua kartu insiden itu. |

**3.9.3 Aspek lain memakai pola yang sama** (komponen bersama `<ActionCardView />`): **Kejadian & berita** (verifikasi/koordinasi, A1/A11); **Peringatan dini & hidrologi** N22-1 (apa yang disiapkan, kapan dicek ulang, kejujuran "model bukan pengamatan"); **Sumber daya** N21-5 (data unit yang kedaluwarsa ⇒ "perbarui data unit X sebelum <waktu>"; kesenjangan A9); **Laporan warga** N23-3 (klaster ⇒ prioritas *ground check*); **Briefing Pagi** N23-1 (bagian **"Tiga hal yang perlu diputuskan hari ini"** = tiga `ActionCard` berprioritas tertinggi + alasannya); **Rapat/notulen** N23-2 (tindak lanjut jatuh tempo ⇒ kartu); **SITREP Live** (bagian "Rekomendasi tindak lanjut" dari kartu); **Pascabencana** N22-2 (AAR/rehab-rekon jatuh tempo). Mode Simulasi/Tur **tidak berubah**.

**3.9.4 Aturan bahasa & tata kelola (diuji otomatis)**
1. Kalimat tindakan: diawali kata kerja dasar, ≤ 140 karakter, memuat apa + siapa/di mana, tanpa singkatan yang tidak dijelaskan.
2. **Bukan Instruksi (I-11):** lint teks atas semua templat melarang "instruksikan", "perintahkan", "wajib dilaksanakan oleh", dan semacamnya; draf pesan memakai "mohon informasi", "kami menawarkan", "kami sampaikan". Counterpart **tidak pernah** PCM/PRM; bila perlu, "melalui Pimpinan PDM". Permintaan penerbitan instruksi ⇒ HTTP 422 dengan pesan persis `Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)`.
3. Setiap kartu memuat `<DasarAturan />` (aturan `DISAHKAN` + dokumen + pasal + kutipan) atau pesan **"Belum ada aturan yang disahkan — keputusan ini bersifat demo"**, dan lencana `Internal MDMC (usulan)`.
4. Angka dalam kartu hanya dari fungsi tunggal `ImpactAssessment`/registri; **tidak ada angka di templat statis**; angka `TURUNAN`/`MODEL` selalu disebut demikian; untuk keputusan berisiko tinggi (mobilisasi), kartu pertama **selalu** "konfirmasi angka" bila basis hanya `TURUNAN`/`MODEL`.
5. Setiap kartu punya aksi yang **berfungsi** (I-14) dan tercatat audit: "Tandai dikerjakan/selesai", "Tunda + alasan", "Salin draf pesan", "Buat tugas ground check", "Masukkan ke kotak keluar" (`DRY_RUN`, hanya Koordinasi, dengan persetujuan penerima — N21-4).
6. **Peninjauan praktisi:** ambang awal dan templat pesan **belum divalidasi praktisi kebencanaan MDMC**. Sertakan `docs/PANDUAN-TINJAUAN-AMBANG.md` (lembar tinjau untuk tim kaji cepat/pimpinan: setiap ambang, alasannya, nilai usulan, kolom setuju/ubah). Sampai disahkan, kartu menampilkan "ambang demo".

---

## 4. Kartu Kerja (urut; 1 kartu = 1 commit; aturan siklus dari Prompt Induk §4.2)

### `N25-0` — Orientasi, Garis Dasar, dan Pendaftaran Kartu
- Baca `AGENTS.md`, `PROGRESS.md`, `docs/MASTER-LEDGER.md`, `docs/DEVIATIONS.md`, `docs/LIMITATIONS.md`, `docs/AUDIT-FILTER-BERITA.md`, dan berkas: `src/lib/live/{newsScraper,newsFilterEngine,newsFilterLexicon,newsRejectRules,newsDedupe,sourceRegistry,sourceFeedAdapter(*),aggregator,trustEngine,lifecycleEngine,bnpbGeoportalSource,indonesiaGeocoder,gazetteerExtra,livePersistence}.ts`, `src/lib/types/incident.ts`, `src/lib/engines/impact.ts`.
- Jalankan baseline: `npm.cmd run check:static`, `npm.cmd run test:unit` (catat jumlah), dan sidik jejak simulasi (harus `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920`, 39 event). Verifikasi hermetik memakai berkas DB & port terpisah seperti di buku besar (E1/E2).
- Tambahkan ke `docs/MASTER-LEDGER.md` bagian **"Track G — Addendum N25"** dengan kartu `N25-0`…`N25-11` berstatus `BELUM` (agar pengecualian Master Run `AGENTS.md` §1 berlaku untuk Track G; pemilik menyetujui dengan menjalankan berkas ini). Perbarui `PROGRESS.md` (daftar kartu).
- **Commit:** `chore(n25-0): daftarkan Track G dan catat garis dasar`

### `N25-1` — Bukti Diagnosis: Fixture Sintetis + Tes RED + `audit:coverage`
- Buat `data/fixtures/news-coverage-n25.json` — **≥ 60 judul/deskripsi sintetis** (ditulis ulang, **tanpa nama orang**, nama tempat publik saja) untuk enam kejadian di §1 dengan variasi: judul nominal, berverba, pasif, dengan/tanpa kata "banjir", "genangan", "luapan", "tanah bergerak/gerak/pergerakan tanah/amblas", pola "terancam", pola "surut/tersisa", pola "Laporan Penanganan BNPB". Tiap butir berlabel: `{expect: "TERIMA"|"TOLAK", hazard, regionExpected {provinsi, kabupaten}, impactExpected {...}}`. Sertakan **≥ 20 butir negatif** (anggaran, seremonial, "banjir pujian", pelatihan, luar negeri, prakiraan murni) agar presisi terjaga.
- Tulis tes RED `tests/unit/n25-coverage-diagnosis.test.ts` yang **membuktikan** D-1…D-4 (lihat §1.1): daftar judul yang kini ditolak/dibuang keliru; geocode turun ke provinsi; `surut` tak dikenali; kueri tidak memuat kata kunci keluarga {banjir, genangan, luapan, tanah bergerak, pergerakan tanah} dan kata wilayah {Jakarta, Banten, Sumatera, …}; `maxNationalItems` memangkas first-come (tes fixture 40 butir nasional valid → hanya 18 lolos). Tes yang kini gagal ditandai `it.fails` **dengan komentar kartu pembalik** (`N25-2`/`N25-3`) dan dibalik jadi `it` pada kartu itu (preseden `N20-1`→`N20-2`). Dilarang menurunkan ekspektasi.
- Tulis `scripts/audit-coverage.ts` (`npm.cmd run audit:coverage`): **hanya manual**, di luar `verify`, mengambil umpan Live **sekali** (menghormati `singleFlight`/interval), menghitung per kueri: jumlah butir, jumlah lolos prasaring/saringan/geocode, jumlah ditolak per alasan, dan **mengecek apakah enam kejadian §1 muncul** (pencocokan kata kunci wilayah). Keluaran: ringkasan angka ke `docs/AUDIT-COVERAGE-N25.md` (tanpa menyalin artikel; I-19). Bila jaringan mati ⇒ pesan jujur "tidak terjangkau", exit 0. Hasil ini membuktikan/menggugurkan **H-1…H-3**; catat jujur di dokumen.
- **Commit:** `test(n25-1): fixture sintetis cakupan, tes bukti diagnosis, dan skrip audit:coverage`

### `N25-2` — Cakupan Umpan: Kueri Nasional Tanpa Bergantung Kata Wilayah, Pemilihan Adil, Klaster Kejadian
- **Kueri:** ganti keluarga `GOOGLE_NEWS_*_RSS` dengan **gelombang kueri** yang dibangkitkan oleh fungsi (`buildNewsQueries()` murni, diuji): (a) per **keluarga bahaya** tanpa kata wilayah — `banjir OR genangan OR luapan OR "air meluap" OR "rumah terendam" OR "warga mengungsi"`, `longsor OR "tanah bergerak" OR "tanah gerak" OR "pergerakan tanah" OR amblas`, `gempa`, `"angin kencang" OR "puting beliung" OR "pohon tumbang"`, `erupsi OR "awan panas" OR lahar`, `karhutla OR kebakaran hutan`, `"gelombang tinggi" OR abrasi OR rob`, `kekeringan OR "krisis air bersih"`; (b) per **gelombang wilayah** (≥ 6 kelompok mencakup 38 provinsi — Sumatera [`Sumatera OR Sumatra OR Aceh OR Riau OR Jambi …`], DKI-Banten-Jabar, Jateng-DIY-Jatim, Bali-NTB-NTT, Kalimantan, Sulawesi-Maluku-Papua) digabung dengan keluarga bahaya utama; (c) jendela `when:2d` (nasional) dan `when:7d` (DIY) tetap. Setiap URL ≤ batas Google, di-*encode* benar, dan **terdaftar di `sourceRegistry.ts`** sebagai umpan terpisah (id stabil) agar pemantau N20-5 menilainya. Tambah beberapa umpan **resmi/regional** hanya bila **terbukti** terjangkau tanpa API key (probe nyata; D9 — selain itu `tidak_tersedia` dengan alasan; **dilarang mengarang URL**).
- **Pemilihan adil:** gantikan batas first-come 16/18 dengan **seleksi round-robin per (provinsi, bahaya)** yang menjamin tiap provinsi/bahaya aktif terwakili, lalu peringkat berdasarkan (kebaruan, jumlah sumber, kelengkapan angka dampak). Batas tampilan menjadi dapat diatur env (`MDIS_NEWS_MAX_NATIONAL`, bawaan ≥ 60). Butir yang lolos tetapi tertahan batas tetap dicatat `lolos` (perilaku N20-5 dipertahankan).
- **Klaster kejadian:** beberapa artikel tentang kejadian yang sama (mis. 12 judul "Banjir Jakarta Selatan") menjadi **satu insiden** dengan `corroboratingSources` banyak — kunci klaster = (hazard, kabupaten/kota ter-geocode, jendela waktu 24 jam, kemiripan token) dengan fungsi murni `clusterNewsEvents()`; judul berbeda lokasi (Cipete vs Cipayeun) **tidak** digabung. Tes: fixture 30 butir → ≤ 6 insiden benar.
- Balik tes RED `D-2`, `D-5(cap)` menjadi `it`.
- **Commit:** `feat(n25-2): gelombang kueri nasional, seleksi adil per provinsi-bahaya, dan klaster kejadian`

### `N25-3` — Celah Saringan & Geocoder (D-1, D-3)
- **Saringan (tanpa menurunkan presisi):** (1) tambahkan ke `HAZARD_SPECIFIC_CUES`/prasaring: `genangan`, `luapan`, `meluap`, `tanah gerak`, `tanah bergerak`, `pergerakan tanah`, `amblas`, `air merendam`, `retak`, `kali/sungai meluap`; (2) hitung `IMPACT_CUES`/bukti kejadian bila ada **angka dampak eksplisit** (hasil `extractImpact` ≥ 1 bidang dengan satuan dampak: RT/KK/jiwa/rumah/cm/mengungsi) — kalimat dengan angka dampak nyata adalah bukti kejadian; (3) lapisan *prakiraan* **tidak** menolak judul yang juga memuat **kerusakan/korban nyata** ("rumah retak", "KK mengungsi", "rusak", "terendam") meski ada "terancam" — "terancam" setelah dampak nyata menggambarkan **risiko lanjutan**, bukan seluruh peristiwa.
- **Regresi wajib:** golden set `data/fixtures/news-golden.json` (N20) dijalankan penuh — presisi ≥ 0,95, recall ≥ 0,85, **0 false positive** kategori bukan-bencana-alam/metafora/seremonial/anggaran/luar negeri/mitigasi murni; tes kategori N20 **tidak diubah**. Tiap perluasan kamus berstatus tertulis di `docs/AUDIT-FILTER-BERITA.md` dengan butir golden penguji.
- **Geocoder:** selidiki akar D-3 (mengapa `kabupatenNames` berisi nama provinsi). Perbaiki sehingga hasil memuat **kabupaten/kota yang benar** (`Jakarta Selatan`, `Kab. Trenggalek`, `Kab. Padang Pariaman`, `Kab. Bima`, `Kab. Dompu`, `Kab. Tangerang`/`Kota Tangerang`) dan **kecamatan/kelurahan/desa bila disebut** (Cipete Utara, Watulimo, Gemaharjo, Madapangga, Cipayeun) pada `kalurahanNames`. **Sumber data wilayah:** hanya data publik berlisensi jelas yang disimpan di repo dengan atribusi (`docs/SUMBER-DATA-WILAYAH.md`); koordinat **tidak boleh dikarang** — bila tidak ada sumber terverifikasi, pakai titik tengah wilayah dari berkas yang dihasilkan skrip `region:gazetteer` (dijalankan manual pemilik/agen **sekali**, hasil di-commit; tes membaca berkas, bukan jaringan). Presisi geografis (`geoPrecision`) harus **jujur** (`provinsi` jangan berlabel `kabupaten`). Dukung pola "RT 05/RW 03", "Kel. X", "Kec. Y", "Desa Z", "Dusun W".
- Balik tes RED `D-1`, `D-3` menjadi `it`.
- **Commit:** `feat(n25-3): perluas bukti kejadian bernilai dampak, perbaiki prakiraan keliru, dan geocoding tingkat kabupaten-kelurahan`

### `N25-4` — Ekstraktor Angka Dampak (`impactExtractor.ts`)
- Implementasi §3.3 dengan TDD: **golden set dampak ≥ 80 kalimat berlabel** (`data/fixtures/impact-golden.json`) — 6 kejadian §1 sebagai kasus utama (nilai yang diharapkan diambil dari §1: Jakarta Selatan `rt 32 PUNCAK → 28 SURUT`, `tinggiAirCm max 108` @Cipete Utara, `jiwa 140`; Tangerang `tinggiAirCm 70–120`, `mengungsiKk ≈100`; Trenggalek `rumah 8`, `kk 11`, `jiwa 17`; Padang Pariaman `kecamatan 8`, `kk 118`, `jiwa 472`, `mengungsiKk 2`; Bima `desa 4`, `kk 116`, `jiwa 422`, `rumah 49`; Dompu `desa 3`, `kk 23`) ditambah ≥ 70 kalimat variasi (kata bilangan, rentang, pendekatan, per-lokasi, angka non-dampak yang harus diabaikan, kalimat prakiraan, angka ganda di judul & isi).
- Metrik yang dijaga tes: **0 kesalahan satuan** (rumah/KK/jiwa ↔ cm tertukar), presisi per bidang ≥ 0,95, recall ≥ 0,80; tidak ada angka dari kalimat prakiraan murni; hasil identik pada dua putaran (determinisme); tanpa `Date.now()/Math.random()` (modul ini dipanggil dari mesin Live; tetap patuhi `check:static`).
- Satu fungsi turunan `detectImpactPhase()` (D-4) dan `RESOLUTION_CUES` diperbarui sesuai §3.3 tanpa memicu pengarsipan keliru — tes `lifecycleEngine` N13 tetap hijau (ekspektasi tidak diubah).
- **Commit:** `feat(n25-4): ekstraktor angka dampak unit-sadar dengan fase puncak-surut`

### `N25-5` — Fusi, Turunan Berlabel, dan `ImpactAssessment`
- Implementasi §3.4–§3.7: `impactFusion.ts`, `impactDerivation.ts`, `impactAssessment.ts`; sambungkan ke `newsScraper.ts`, `aggregator.ts`, `trustEngine.ts`, `bnpbGeoportalSource.ts` (angka atribut ArcGIS → `RESMI`), `osintSource.ts`, laporan relawan (`mapLiveVolunteerReportToIncident` → `DILAPORKAN` terverifikasi). Perluas `IncidentRecord` dengan `impactAssessment?: ImpactAssessment` **tanpa** mengubah bidang lama (`affected*` diisi dari `headline`).
- Tes (RED dulu): tiap aturan fusi §3.4 (prioritas, sumber sama waktu beda, bertentangan, tak ada penjumlahan lintas-sumber, dedup salinan), tiap aturan turunan §3.5 (rentang, label, rantai ≤ 1, tak pernah menimpa `DILAPORKAN`), **kasus emas**: Jakarta Selatan ⇒ `affectedBest` **bukan** ≈ 14.430; headline memakai laporan (140 warga), `rt` puncak 32 / sekarang 28; Bima ⇒ `jiwa 422 DILAPORKAN` (bukan turunan dari KK 116 × 4); Dompu ⇒ `kk 23`, `jiwa` = `TURUNAN` rentang ≈ 80–104 berlabel; insiden tanpa angka ⇒ `TIDAK_ADA` dan `affected = 0` **dengan** `label = "Belum ada angka dampak"`.
- **Pagar I-9:** `RESMI` hanya dari umpan terstruktur/impor manusia berwenang; tes bahwa nilai `TURUNAN/MODEL/DILAPORKAN` **tidak pernah** muncul di kolom Status Resmi dan sebaliknya. **I-12:** kapasitas `unknown` tidak pernah menjadi "tersedia"; konstanta asumsi berlabel `SIMULASI`/asumsi model.
- Verifikasi **sidik jejak simulasi identik** (kartu ini menyentuh `incident.ts`).
- **Commit:** `feat(n25-5): fusi multi-sumber, turunan berlabel, dan ImpactAssessment menggantikan rumus kepadatan generik`

### `N25-6` — Data Paparan Nyata & Kalibrasi Empiris (perhitungan riil, bukan konstanta karangan)
- Implementasi §3.8: `src/lib/live/exposure/{exposureTypes,exposureLoader,exposureValidate,exposureEstimate}.ts`, `scripts/build-exposure.ts` (`npm.cmd run exposure:build`), `scripts/calibrate-impact.ts` (`npm.cmd run calibrate:impact`), templat CSV di `data/exposure/input/README.md`, `docs/DATA-PAPARAN.md`, `docs/KALIBRASI-DAMPAK.md`. Skrip **tidak** memakai jaringan; hanya membaca berkas yang diletakkan pemilik (tidak ada berkas ⇒ keluaran jujur "belum ada data", exit 0).
- **Aritmetika interval** (`intervalMath.ts`): jumlah, kali, bagi, dengan propagasi min/max; pembulatan anti-presisi-semu (§3.8 prinsip); `uncertaintyDrivers[]`.
- **Ganti kepadatan generik:** `estimatePreliminaryLiveImpact` tidak lagi dipakai menghitung orang dari radius untuk jalur berita/koordinator (§3.7); tanpa poligon resmi radius hanya untuk gambar. Turunan §3.5 membaca rasio dari `impact-ratios.json` bila ada, jika tidak memakai konstanta berlabel `ASUMSI` + spanduk **BELUM TERKALIBRASI**.
- Tes (RED dulu, fixture sintetis): rumus banjir-RT (`Σ RT×KK/RT`), fallback median kabupaten, `f` empiris untuk "desa terdampak", propagasi interval benar, pembulatan anti-presisi-semu, wilayah tanpa data ⇒ `TIDAK_ADA` + pesan "butuh data paparan …", kalibrasi menghasilkan kuantil benar pada fixture (hitung manual di tes), `n < 30` ⇒ nonaktif/kategori induk, **back-test** deterministik (pembagian berdasar hash) melaporkan cakupan interval, berkas kalibrasi hilang ⇒ status `BELUM TERKALIBRASI`. **Kasus emas:** laporan "118 KK" Padang Pariaman dengan data paparan fixture ⇒ `jiwa` rentang dari data lokal (bukan konstanta 3,5–4,5) dan label sumber paparan; laporan Jakarta Selatan "32 RT" tanpa kelurahan ⇒ `KK` rentang dari median kota, keyakinan rendah, `uncertaintyDrivers` menyebut "RT per kelurahan tidak diketahui".
- **Commit:** `feat(n25-6): data paparan wilayah, kalibrasi empiris dari riwayat BNPB, dan aritmetika interval`

### `N25-7` — Persistensi, Riwayat Puncak-Sekarang, dan Koreksi Manusia
- Simpan `ImpactSnapshot` ke `live_incident_timeline` (`opsDb`) tiap kali penilaian berubah bermakna (selisih > 10 % atau fase berganti), dengan `asOf`, sumber, dan hash isi; tidak menulis ke `world_events`/`simDb` Simulasi (I-6). Migrasi skema lewat `db:push:ops` (idempoten; tes keutuhan). Retensi mengikuti N21-4.
- **Koreksi angka oleh peran berwenang:** koordinator MDMC (login sesi, N21-2) dapat **menyetujui, mengoreksi, atau menolak** satu bidang (`DILAPORKAN` → `TERVERIFIKASI` / diganti nilai + alasan wajib). Koreksi **tidak menghapus** nilai sumber (tersimpan sebagai pembanding), tercatat ke `audit_logs_ops` berantai hash (N21-3), dan hasilnya tetap berlabel **Internal MDMC (usulan)** — **bukan** `RESMI`. Rute: `POST /api/v1/live/incidents/[id]/impact/correction` (guard sesi, validasi `zod`, 401/403/422 yang benar).
- Dampak ke tata kelola: koreksi **tidak** menerbitkan Instruksi; bila UI menawarkan tindak lanjut, hanya Koordinasi (I-11).
- Tes: riwayat bertahan setelah restart `opsDb`; koreksi tercatat & rantai audit terverifikasi; anonim ⇒ 401; peran tak berwenang ⇒ 403; Simulasi tak terpengaruh.
- **Commit:** `feat(n25-7): riwayat dampak puncak-sekarang dan koreksi manusia berjejak audit`

### `N25-8` — Mesin Tindakan: Kartu "Apa yang Harus Dilakukan MDMC"
- Implementasi §3.9: `src/lib/live/actions/{actionTypes,actionRules,actionEngine,needsCalculator,messageTemplates,languageLint}.ts`, `data/action-rules.json` (semua ambang `USULAN`, kolom `sumber`), tabel `action_card_state` di `opsDb` (state kartu, tunda + alasan, siapa/kapan; migrasi idempoten via `db:push:ops`), rute `GET /api/v1/live/incidents/[id]/actions` dan `POST /api/v1/live/incidents/[id]/actions/[cardId]` (guard sesi N21-2, validasi `zod`, audit berantai hash N21-3). `needsCalculator.ts` memakai **hanya standar Sphere yang sudah tercatat `BERSUMBER` di repo** (cari `Sphere` dahulu); standar lain berstatus `ASUMSI` sampai sumbernya dicatat di `docs/METODE-PENILAIAN-DAMPAK.md`.
- Tes (RED dulu): (1) **tiap aturan A1–A12** dengan fixture `ImpactAssessment` (menyala/tidak menyala tepat di ambang); (2) **lint bahasa** atas semua templat dan draf (tanpa kata instruksi, ≤ 140 karakter untuk headline, ≤ 1.500 untuk draf, tanpa nama orang/nomor — jalankan pada seluruh keluaran golden); (3) counterpart tidak pernah PCM/PRM; permintaan instruksi ⇒ 422 pesan persis; (4) `unknown` tidak pernah dihitung tersedia dan tidak menurunkan A10; (5) kartu `TURUNAN`/`MODEL` selalu didahului "konfirmasi angka"; (6) `<DasarAturan />`/pesan demo selalu ada; (7) determinisme (dua putaran identik); (8) Mode Simulasi/sidik jejak tidak berubah.
- **Golden tindakan untuk enam kejadian §1** (`data/fixtures/action-golden.json`, ditinjau praktisi; **bentuk contoh, bukan kebenaran operasional**): mis. Tangerang "±100 KK dievakuasi" ⇒ A3 menghasilkan `jiwa` = 100 KK × rentang jiwa/KK (sementara, `TURUNAN`), kebutuhan air/jamban/tempat berteduh sebagai rentang dengan Sphere tercatat (hitung di tes: air = jiwa × standar; jamban = ⌈jiwa/20⌉ bila standar itu tercatat bersumber), kartu pertama "konfirmasi jumlah jiwa" + `tawaran_asistensi` ke BPBD kab/kota; Jakarta Selatan (angka hanya media, fase `SURUT`, 28 RT tersisa) ⇒ A1 (`permintaan_data` RT/kelurahan & pengungsi ke BPBD) + A8 (transisi pemulihan/kesehatan lingkungan) dan **tidak** A3 (tak ada data pengungsi — kartu menjelaskan itu); Trenggalek (8 rumah/11 KK/17 jiwa, `DILAPORKAN` media) ⇒ A1 + A2 skala kecil + `informasi` ke MDMC Daerah setempat tentang risiko susulan; baris BNPB (impor `DISAHKAN`, basis `RESMI`) ⇒ A2/A3 tanpa kartu "konfirmasi" karena `RESMI`.
- **Aspek lain (§3.9.3):** sambungkan generator kartu ke Briefing Pagi (bagian "Tiga hal yang perlu diputuskan hari ini"), SITREP Live ("Rekomendasi tindak lanjut"), registri sumber daya (kedaluwarsa & A9), peringatan dini N22-1 (A7), laporan warga N23-3 (prioritas *ground check*), notulen N23-2 (tindak lanjut jatuh tempo), dan pascabencana N22-2. Tiap integrasi punya tes keluaran yang memuat kartu dengan anatomi lengkap.
- Dokumen: `docs/PANDUAN-TINJAUAN-AMBANG.md` (lembar tinjau ambang untuk praktisi MDMC; kolom nilai usulan, alasan, sumber, setuju/ubah).
- **Commit:** `feat(n25-8): mesin kartu tindakan MDMC lintas aspek dengan lint bahasa Koordinasi bukan Instruksi`

### `N25-9` — Panel Dampak + "Yang Perlu Dilakukan" (UI) & Integrasi QRD/Briefing/SITREP
- **Panel "Penilaian Dampak"** pada detail insiden Live dan `/kejadian`: tabel per bidang dengan **chip dasar** (`RESMI` hijau-tua bingkai, `DILAPORKAN` , `TURUNAN`, `MODEL` — gaya berbeda dari palet Tingkat Siaga, I-9/I-13), nilai atau rentang (`70–120 cm`), skala **keyakinan** (bilah + angka), **sumber & tautan**, `asOf` ("per 13 Des 14:20"), **fase** (ikon + teks), dan rumus untuk `TURUNAN` ("118 KK × 3,5–4,5 jiwa/KK"). Tampilkan **puncak vs sekarang** ("32 RT → 28 RT") dan peringatan "angka bertentangan". Kolom **Status Resmi** terpisah dan kosong bila tak ada. Lencana `Internal MDMC (usulan)` pada seluruh bidang non-resmi. Bidang `TIDAK_ADA` menampilkan "Belum ada angka dampak" (bukan 0). Tombol "Koreksi" (peran berwenang) membuka formulir dengan alasan wajib; tombol dinonaktifkan dengan alasan terlihat bagi yang tak berhak (I-14).
- **Integrasi:** peta (ukuran/warna penanda tidak lagi dari `affected` generik; pakai `headline` + keyakinan), kartu insiden, `/qrd` & `/kebutuhan` Live (kebutuhan dasar hanya dari `mengungsi`/`jiwa` ber-`basis` ≥ `DILAPORKAN`; selain itu "belum dapat dihitung" dan **tidak menurunkan Kelas Respons**, I-12), Briefing Pagi & Tanya Data (N23-1: jawaban mengutip bidang + sumber atau menolak jujur), SITREP Live. Semua angka Live dari fungsi tunggal `impactAssessment` (spirit I-8 untuk Live).
- **Aksesibilitas (I-17):** tabel dengan `<th scope>`, chip punya teks (bukan hanya warna), `aria-live` untuk pembaruan, target sentuh ≥ 44 px, tanpa scroll horizontal 360–430 px. Tambahkan rute/kontrol baru ke `tests/e2e/no-dead-buttons.spec.ts`.
- Tes E2E `tests/e2e/n25-panel-dampak.spec.ts` (fixture luring, tanpa jaringan): insiden Jakarta Selatan menampilkan "32 RT → 28 RT", `108 cm`, chip `DILAPORKAN`; insiden tanpa angka menampilkan "Belum ada angka dampak"; koreksi mengubah tampilan & menulis audit.
- **Bagian "Yang perlu dilakukan" (paling atas, sebelum tabel angka):** tampilkan `ActionCard` (§3.9) urut prioritas: lencana prioritas + tenggat ("SEGERA — dalam 2 jam"), kalimat tindakan, **mengapa** (angka + lencana dasar + `asOf`), **siapa → kepada siapa → lewat jalur apa**, **data yang kurang**, `<DasarAturan />`/pesan demo, lencana `Internal MDMC (usulan)`, dan tombol berfungsi: *Tandai dikerjakan*, *Tunda + alasan*, *Salin draf pesan*, *Buat tugas ground check*, *Masukkan ke kotak keluar (DRY_RUN)*. Di atasnya, **ringkasan satu layar 3 kalimat** yang disusun dari templat + fakta (bukan LLM): apa yang terjadi, seberapa yakin kita, apa langkah pertama. Bila headline `TIDAK_ADA`: kartu A11 (bukan layar kosong). Di Briefing Pagi: **"Tiga hal yang perlu diputuskan hari ini."**
- **Uji keterbacaan:** E2E memastikan setiap kartu pada fixture enam kejadian menampilkan *siapa, apa, kapan, mengapa, data kurang, dasar aturan*; tanpa kata instruksi; tombol tidak mati; hasil `no-dead-buttons` hijau. Sertakan skenario uji pengguna singkat di `docs/PANDUAN-UJI-PENGGUNA.md` ("Dari laporan ini, apa langkah pertama Anda?") untuk dijalankan bersama pengurus MDMC (di luar `verify`).
- **Commit:** `feat(n25-9): panel penilaian dampak, kartu tindakan, dan integrasi kebutuhan, briefing, serta sitrep`

### `N25-10` — Impor Laporan Resmi (BNPB/BPBD): Tabel "Laporan Penanganan" → Baris Terstruktur `USULAN`
- Karena `bnpb.go.id` menolak klien otomatis (403; **jangan dielakkan**) dan umpan ArcGIS hanya memuat 30 baris, sediakan **jalur impor manusia**: halaman `/sumber-data` tab **"Impor Laporan Resmi"** (peran `admin_pusat`/koordinator, login sesi): tempel teks/CSV tabel laporan → `parseOfficialReportTable()` (murni, diuji) menghasilkan baris per kabupaten/provinsi: jenis bencana, jumlah kecamatan/desa, KK, jiwa, rumah (per kelas), mengungsi (KK/jiwa), korban, periode laporan, nama dokumen/penerbit/tanggal.
- Semua baris lahir **`USULAN`** (I-10). Pratinjau menampilkan hasil ekstraksi **berdampingan dengan teks asli** dan peringatan baris yang tak dapat diurai; manusia memilih, mengoreksi, lalu **mengesahkan** per baris (spanduk "Pengesahan demo, bukan pengesahan resmi MDMC", audit log). Hanya baris `DISAHKAN` menjadi bidang `RESMI` pada insiden terkait (dicocokkan dengan klaster `N25-2`) atau membuat insiden baru berstatus sumber `BNPB (diinput manual)`; keterangan jelas bahwa ini **input manual oleh manusia berwenang, bukan umpan otomatis** (I-9, AGENTS §4.1).
- Tes dengan fixture tabel **sintetis** meniru bentuk laporan (mis. kolom Provinsi/Kabupaten/Kejadian/Kecamatan-Desa/KK/Jiwa/Rumah/Mengungsi) berisi enam baris §1; kasus sulit: sel digabung, angka berpemisah titik, "-" berarti kosong (bukan 0), baris total (dikecualikan agar tak terhitung ganda), satuan campur.
- **Pagar privasi (I-12):** tidak menyimpan nama kontak/nomor telepon dari teks tempelan; deteksi pola nomor HP/rekening ⇒ ditolak/disamarkan dengan pesan.
- **Commit:** `feat(n25-10): impor laporan resmi BNPB-BPBD berstatus USULAN dengan pengesahan manusia`

### `N25-11` — Audit, Regresi Penuh, Dokumen, dan Penutupan Track G
- `scripts/audit-impact.ts` (`npm.cmd run audit:impact`): menjalankan golden dampak → cetak presisi/recall per bidang, daftar kesalahan satuan (harus 0), distribusi `basis`, contoh `TURUNAN` berlabel; ekspor `docs/AUDIT-DAMPAK.md`. Perbarui `docs/AUDIT-FILTER-BERITA.md` (perluasan N25-3, presisi/recall sebelum → sesudah, keterbatasan jujur) dan `docs/AUDIT-COVERAGE-N25.md` (hasil `audit:coverage`: cakupan sebelum → sesudah, **dengan catatan bahwa angka ini dari satu waktu ambil, bukan jaminan**).
- Dokumen baru `docs/METODE-PENILAIAN-DAMPAK.md` (rumus keyakinan, aturan fusi, rumus paparan, tabel turunan + asumsi, standar Sphere yang dipakai + statusnya, contoh tertelusur untuk enam kejadian §1, batas validitas), `docs/DATA-PAPARAN.md`, `docs/KALIBRASI-DAMPAK.md` (cakupan data per provinsi, `n` sampel, hasil back-test jujur), `docs/PANDUAN-TINJAUAN-AMBANG.md`, dan pembaruan `README.md`, `docs/USER_MANUAL.md` (cara membaca panel dampak, koreksi, impor laporan), `docs/LIMITATIONS.md` (media bisa keliru/menyalin; angka turunan bukan data; cakupan bergantung pada umpan; BNPB belum otomatis), `docs/DEVIATIONS.md`, `docs/MASTER-LEDGER.md`, `PROGRESS.md`.
- **V3:** `npm.cmd run db:reset` (+ berkas DB hermetik) lalu `npm.cmd run verify` **exit 0**; baca keluaran nyata; sidik jejak simulasi `95b4a7c1…e4e920` identik; Tur 20 Bab `20/20`, `fallbacks === 0`; `no-dead-buttons` hijau; tidak ada `.skip/.only`; jumlah tes ≥ baseline + tes baru.
- **Commit:** `docs(n25-11): audit cakupan-dampak, metode penilaian dampak, dan regresi penuh Track G`
- **Laporan akhir (tulis di chat):** (1) kartu `SELESAI`/`DITUNDA`; (2) angka nyata: tes unit/E2E, presisi/recall filter sebelum → sesudah, presisi/recall ekstraksi dampak, **0 kesalahan satuan**, hasil `audit:coverage` (enam kejadian §1 kini tertangkap? — nyatakan jujur apa yang **tidak** bisa dibuktikan tanpa jaringan), sidik jejak; (3) penyimpangan terpenting; (4) yang perlu dilakukan pemilik (menjalankan `audit:coverage` dengan internet, menjalankan `region:gazetteer` bila diminta, menguji impor laporan dengan tabel BNPB asli, **mengunduh data paparan wilayah (penduduk/KK/RT per kelurahan-desa) dan ekspor riwayat kejadian BNPB sesuai `docs/DATA-PAPARAN.md` agar perhitungan keluar dari status BELUM TERKALIBRASI**, serta **meninjau semua ambang kartu tindakan bersama praktisi MDMC (`docs/PANDUAN-TINJAUAN-AMBANG.md`)** — sampai disahkan, ambang tampil sebagai "demo"); (5) kalimat penutup: *"Track G (N25) selesai dan `PROGRESS.md` sudah diperbarui."*

---

## 5. Definisi Selesai Track G

1. Semua kartu `N25-0`…`N25-11` `SELESAI` (atau `DITUNDA` sah dan tercatat); 1 kartu = 1 commit; buku besar & `PROGRESS.md` mutakhir.
2. Enam kejadian §1 (sintetis) **lolos** saringan, ter-geocode ke kabupaten/kota/kelurahan yang benar, menjadi insiden dengan **angka dampak diekstrak, berdasar, dan berlabel**; kejadian yang sama menjadi **satu** insiden terkorroborasi.
3. Tidak ada angka dampak Live yang berasal dari rumus kepadatan generik tanpa label `MODEL`; tidak ada angka karangan; `TIDAK_ADA` tampil jujur; **0 kesalahan satuan** pada golden dampak.
3a. **Perhitungan riil:** tidak ada angka orang yang dihitung dari radius lingkaran; turunan memakai data paparan + rasio empiris berrentang (atau berlabel `ASUMSI`/**BELUM TERKALIBRASI** bila datanya belum ada); tidak ada presisi semu; `uncertaintyDrivers` menyebut data yang paling menurunkan ketidakpastian; back-test kalibrasi dilaporkan jujur.
3b. **Bisa ditindaklanjuti:** setiap insiden Live (dan Briefing, SITREP, registri, peringatan dini, laporan warga, rapat, pascabencana) menampilkan kartu tindakan berisi apa/siapa/kepada siapa/kapan/mengapa/data kurang/dasar aturan; 0 kata instruksi (lint), counterpart tidak pernah PCM/PRM, tombol kartu berfungsi dan tercatat audit; ambang berstatus `USULAN` dengan lembar tinjauan praktisi.
4. Status Internal MDMC vs Status Resmi tidak pernah tertukar; impor/koreksi manusia berjejak audit dan berstatus `USULAN`/Internal; MDMC tidak menerbitkan Instruksi.
5. Presisi filter berita ≥ 0,95 dan recall ≥ 0,85 **tidak turun**; 0 *false positive* kategori bukan-bencana-alam.
6. `npm.cmd run verify` exit 0; sidik jejak simulasi identik byte; Tur 20 Bab `fallbacks === 0`; tes tidak memanggil jaringan; tidak ada nama/nomor nyata di repo (`npm.cmd run audit:privacy` 0 temuan).

## 6. Keputusan Default Track G (ambil tanpa bertanya; catat di buku besar)

| Kode | Keputusan |
|---|---|
| G1 | Angka dari media ditampilkan sebagai **"Dilaporkan media (belum terverifikasi)"** dengan kutipan & tautan — itu bukan mengarang; `impactVerified` tetap `false` sampai ada konfirmasi koordinator/relawan/resmi. |
| G2 | Konstanta turunan (jiwa/KK, KK/RT) berupa **rentang asumsi model** berlabel; boleh diganti data bersumber bila ada, dicatat di `docs/METODE-PENILAIAN-DAMPAK.md`. |
| G3 | "Surut" mengubah **fase**, bukan status arsip; arsip hanya bila tak ada laporan baru ≥ jendela segar atau ada penutupan eksplisit. |
| G4 | Sumber BNPB tabel: jalur **impor manual** berstatus `USULAN` (bukan scraping yang diblokir). Jangan mengakali HTTP 403. |
| G5 | `estimatePreliminaryLiveImpact` dipertahankan hanya untuk bahaya model-fisik dan berlabel `MODEL`; tidak dipakai untuk berita/koordinator. |
| G8 | Tanpa data paparan/kalibrasi, turunan tetap boleh tampil **hanya** sebagai `ASUMSI` berrentang dengan spanduk BELUM TERKALIBRASI dan kartu "konfirmasi angka" mendahului keputusan berisiko; tidak ada angka orang dari radius. |
| G9 | Kartu tindakan adalah **saran Internal MDMC (usulan)** berbentuk Koordinasi/tugas internal; pengiriman hanya ke kotak keluar `DRY_RUN` dengan persetujuan; MDMC tidak menerbitkan Instruksi dan tidak menghubungi PCM/PRM langsung. |
| G10 | Ambang kartu (mis. KK ≥ 50) adalah **ambang demo `USULAN`** sampai praktisi MDMC meninjau dan pimpinan mengesahkannya lewat klik manusia + audit; agen tidak boleh menyatakannya sebagai standar resmi. |
| G6 | Dependensi baru: hanya JS murni bila perlu (mis. pembaca CSV); catat di `DEVIATIONS.md`; dilarang native. |
| G7 | Bahasa UI Indonesia; tanpa nama orang nyata; tempat boleh nama publik. |
