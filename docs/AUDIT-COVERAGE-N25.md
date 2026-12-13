# AUDIT-COVERAGE-N25 — Cakupan berita nasional (Track G)

> Dihasilkan `npm.cmd run audit:coverage` (manual, memakai jaringan, di luar `verify`). Hanya ringkasan angka; tidak ada salinan artikel. Potret satu waktu ambil, bukan jaminan.

## Potret sebelum-N25 — 2026-12-13T17:28:15.988Z

Umpan diambil sekali: 22 (Google News 4, lainnya 18); berhasil 22.

| Umpan | Status | Butir | Lolos prasaring | Segar | Lolos saringan | Lolos geocode | Ditolak per alasan |
|---|---|---:|---:|---:|---:|---:|---|
| google_news_diy | ok | 77 | 77 | 5 | 5 | 4 | - |
| google_news_nasional | ok | 100 | 95 | 79 | 33 | 27 | DITOLAK_MITIGASI_PENCEGAHAN: 18; DITOLAK_NON_KEJADIAN: 13; DITOLAK_LUAR_NEGERI: 2; DITOLAK_TANPA_BUKTI_KEJADIAN: 13 |
| google_news_banjir_longsor | ok | 59 | 54 | 54 | 21 | 21 | DITOLAK_MITIGASI_PENCEGAHAN: 5; DITOLAK_TANPA_BUKTI_KEJADIAN: 21; DITOLAK_NON_KEJADIAN: 7 |
| google_news_credible_regional | ok | 100 | 40 | 37 | 17 | 17 | DITOLAK_MITIGASI_PENCEGAHAN: 7; DITOLAK_NON_KEJADIAN: 5; DITOLAK_TANPA_BUKTI_KEJADIAN: 8 |
| antara_jogja_terkini | ok | 20 | 0 | 0 | 0 | 0 | - |
| antara_jogja_peristiwa | ok | 20 | 0 | 0 | 0 | 0 | - |
| antara_terkini | ok | 50 | 0 | 0 | 0 | 0 | - |
| cnn_indonesia | ok | 100 | 8 | 8 | 3 | 3 | DITOLAK_MITIGASI_PENCEGAHAN: 1; DITOLAK_NON_KEJADIAN: 2; DITOLAK_TANPA_BUKTI_KEJADIAN: 2 |
| harian_jogja | ok | 20 | 2 | 2 | 1 | 1 | DITOLAK_NON_KEJADIAN: 1 |
| radar_jogja | ok | 100 | 3 | 3 | 1 | 1 | DITOLAK_MITIGASI_PENCEGAHAN: 1; DITOLAK_NON_KEJADIAN: 1 |
| liputan6_news | ok | 50 | 6 | 6 | 6 | 6 | - |
| okezone_news | ok | 30 | 3 | 3 | 3 | 3 | - |
| sindonews | ok | 30 | 2 | 2 | 2 | 2 | - |
| tempo_nasional | ok | 50 | 2 | 1 | 0 | 0 | DITOLAK_MITIGASI_PENCEGAHAN: 1 |
| kumparan | ok | 25 | 3 | 3 | 2 | 1 | DITOLAK_TANPA_BUKTI_KEJADIAN: 1 |
| bpbd_diy | ok | 20 | 20 | 2 | 0 | 0 | DITOLAK_TANPA_BUKTI_KEJADIAN: 1; DITOLAK_MITIGASI_PENCEGAHAN: 1 |
| bpbd_kulonprogo | ok | 20 | 16 | 3 | 1 | 1 | DITOLAK_NON_KEJADIAN: 1; DITOLAK_TANPA_BUKTI_KEJADIAN: 1 |
| bpbd_bantul | ok | 10 | 10 | 0 | 0 | 0 | - |
| bpbd_gunungkidul | ok | 10 | 7 | 0 | 0 | 0 | - |
| muhammadiyah | ok | 10 | 0 | 0 | 0 | 0 | - |
| mdmc_pp | ok | 10 | 6 | 3 | 1 | 1 | DITOLAK_TANPA_BUKTI_KEJADIAN: 2 |
| lazismu | ok | 10 | 1 | 0 | 0 | 0 | - |

H-2 — ArcGIS BNPB (satu permintaan): terjangkau (respons kosong); HTTP 200; latensi 132 ms; baris 0; tanggal kejadian terbaru tidak terbaca; kolom: -.

| Kejadian | Butir unik bercocok kata kunci wilayah | Di antaranya lolos saringan + geocode |
|---|---:|---:|
| E1 Banjir Jakarta Selatan (Kali Krukut/Cideng, Cipete Utara) | 8 | 5 |
| E2 Banjir Kab. Tangerang (Cipayeun, Grand Daru Jambe) | 12 | 6 |
| E3 Tanah bergerak Kab. Trenggalek (Kojur, Gemaharjo, Watulimo) | 0 | 0 |
| E4 Banjir-longsor Kab. Padang Pariaman | 0 | 0 |
| E5 Banjir Kab. Bima (Madapangga) | 1 | 0 |
| E6 Banjir Kab. Dompu | 0 | 0 |

Catatan: pencocokan kejadian memakai kata kunci wilayah pada judul+cuplikan (bukan jaminan bahwa butir itu benar kejadian yang dimaksud); angka adalah potret satu waktu ambil.

## Kesimpulan diagnosis (kartu `N25-1`, pengukuran dari mesin ini, 2026-12-13 ±17:30 UTC)

Angka di atas adalah **potret satu waktu ambil** dari mesin pemilik, bukan jaminan; pencocokan kejadian memakai kata kunci wilayah (bukan bukti bahwa butirnya benar kejadian yang dimaksud). Fixture sintetis dan tes bukti ada di `data/fixtures/news-coverage-n25.json` dan `tests/unit/n25-coverage-diagnosis.test.ts`.

| Dugaan | Hasil | Bukti |
|---|---|---|
| **H-1** Google News tidak menjangkau kejadian nasional karena kueri | **Terbukti sebagian** | Umpan Google News mengembalikan <= 100 butir per kueri (nasional tepat 100, kredibel 100). Kejadian berpenanda "Jakarta" (E1) dan "Tangerang" (E2) **muncul** di umpan yang ada (8 dan 12 butir bercocok); **Trenggalek (E3), Padang Pariaman (E4), dan Dompu (E6) tidak muncul sama sekali** (0 butir) dan Bima (E5) hanya 1 butir yang tidak lolos. Sejalan dengan kueri yang tidak memuat "tanah bergerak"/"pergerakan tanah" dan kata wilayah "Sumatera". Ukuran 100 butir/kueri menegaskan perlunya gelombang kueri (N25-2). |
| **H-2** ArcGIS BNPB bermasalah | **Terbukti, lebih parah dari dugaan** | Layanan `thematic/Kejadian_Bencana/FeatureServer/0` menjawab HTTP 200 dengan badan `{"error":{"code":404,"message":"Service not found"}}` (bukan lambat). Daftar layanan `thematic` tidak memuat layanan "Kejadian"; folder `Bencana_Harian` kosong dan `Bencana_Mingguan` meminta token. **Tidak ada layanan kejadian harian publik yang terbukti**; URL pengganti **tidak dikarang** (D9). Adaptor lama kini mengembalikan nol baris tanpa tanda galat (tindak lanjut `N25-2`: galat ArcGIS diperlakukan sebagai kegagalan sumber agar terlihat di pemantau N20-5). |
| **H-3** Artikel terbuang jendela segar/batas butir | **Terbukti** | `google_news_nasional`: 95 lolos prasaring tetapi hanya 79 segar; `google_news_diy`: 77 butir hanya 5 segar. Batas tampilan 18/16 (first-come) memotong butir yang lolos (D-5 pada tes bukti). |

Kesimpulan: penyebab utama adalah **cakupan umpan** (tanpa kata kunci "tanah bergerak" dan kata wilayah Sumatera/ejaan lain; batas 100 butir per kueri; BNPB ArcGIS mati), diikuti **celah saringan** (D-1) dan **geocoder** (D-3). Perbaikan: `N25-2` (kueri, pemilihan adil, klaster, galat ArcGIS), `N25-3` (saringan, geocoder).

## Potret sesudah-N25 — 2026-12-13T21:27:49.075Z

Umpan diambil sekali: 42 (Google News 24, lainnya 18); berhasil 42.

| Umpan | Status | Butir | Lolos prasaring | Segar | Lolos saringan | Lolos geocode | Ditolak per alasan |
|---|---|---:|---:|---:|---:|---:|---|
| google_news_diy | ok | 77 | 77 | 6 | 6 | 5 | - |
| google_news_nasional | ok | 100 | 98 | 95 | 50 | 41 | DITOLAK_NON_KEJADIAN: 11; DITOLAK_MITIGASI_PENCEGAHAN: 21; DITOLAK_TANPA_BUKTI_KEJADIAN: 12; DITOLAK_LUAR_NEGERI: 1 |
| google_news_banjir_longsor | ok | 62 | 56 | 56 | 22 | 22 | DITOLAK_MITIGASI_PENCEGAHAN: 5; DITOLAK_TANPA_BUKTI_KEJADIAN: 21; DITOLAK_NON_KEJADIAN: 8 |
| google_news_credible_regional | ok | 100 | 40 | 37 | 18 | 18 | DITOLAK_MITIGASI_PENCEGAHAN: 7; DITOLAK_NON_KEJADIAN: 5; DITOLAK_TANPA_BUKTI_KEJADIAN: 7 |
| google_news_q_bahaya_banjir | ok | 100 | 100 | 100 | 74 | 47 | DITOLAK_TANPA_BUKTI_KEJADIAN: 13; DITOLAK_MITIGASI_PENCEGAHAN: 12; DITOLAK_NON_KEJADIAN: 1 |
| google_news_q_bahaya_longsor | ok | 100 | 95 | 95 | 41 | 30 | DITOLAK_MITIGASI_PENCEGAHAN: 20; DITOLAK_TANPA_BUKTI_KEJADIAN: 30; DITOLAK_NON_KEJADIAN: 3; DITOLAK_LUAR_NEGERI: 1 |
| google_news_q_bahaya_gempa | ok | 100 | 97 | 97 | 58 | 51 | DITOLAK_TANPA_BUKTI_KEJADIAN: 22; DITOLAK_LUAR_NEGERI: 6; DITOLAK_NON_KEJADIAN: 10; DITOLAK_MITIGASI_PENCEGAHAN: 1 |
| google_news_q_bahaya_angin | ok | 100 | 95 | 95 | 70 | 49 | DITOLAK_TANPA_BUKTI_KEJADIAN: 8; DITOLAK_MITIGASI_PENCEGAHAN: 10; DITOLAK_NON_KEJADIAN: 7 |
| google_news_q_bahaya_erupsi | ok | 53 | 47 | 47 | 28 | 26 | DITOLAK_TANPA_BUKTI_KEJADIAN: 14; DITOLAK_MITIGASI_PENCEGAHAN: 3; DITOLAK_LUAR_NEGERI: 2 |
| google_news_q_bahaya_karhutla | ok | 100 | 90 | 90 | 5 | 2 | DITOLAK_TANPA_BUKTI_KEJADIAN: 37; DITOLAK_MITIGASI_PENCEGAHAN: 33; DITOLAK_NON_KEJADIAN: 15 |
| google_news_q_bahaya_pesisir | ok | 62 | 54 | 54 | 6 | 5 | DITOLAK_MITIGASI_PENCEGAHAN: 30; DITOLAK_TANPA_BUKTI_KEJADIAN: 18 |
| google_news_q_bahaya_kekeringan | ok | 42 | 28 | 28 | 3 | 3 | DITOLAK_MITIGASI_PENCEGAHAN: 6; DITOLAK_TANPA_BUKTI_KEJADIAN: 17; DITOLAK_LUAR_NEGERI: 1; DITOLAK_NON_KEJADIAN: 1 |
| google_news_q_wilayah_sumatera_a | ok | 81 | 77 | 0 | 0 | 0 | - |
| google_news_q_wilayah_sumatera_b | ok | 79 | 78 | 1 | 0 | 0 | DITOLAK_TANPA_BUKTI_KEJADIAN: 1 |
| google_news_q_wilayah_jabodetabek_jabar_a | ok | 79 | 73 | 5 | 0 | 0 | DITOLAK_MITIGASI_PENCEGAHAN: 5 |
| google_news_q_wilayah_jabodetabek_jabar_b | ok | 79 | 78 | 1 | 0 | 0 | DITOLAK_TANPA_BUKTI_KEJADIAN: 1 |
| google_news_q_wilayah_jawa_tengah_diy_jatim_a | ok | 75 | 75 | 1 | 0 | 0 | DITOLAK_MITIGASI_PENCEGAHAN: 1 |
| google_news_q_wilayah_jawa_tengah_diy_jatim_b | ok | 79 | 78 | 1 | 0 | 0 | DITOLAK_TANPA_BUKTI_KEJADIAN: 1 |
| google_news_q_wilayah_bali_nusa_tenggara_a | ok | 100 | 100 | 7 | 0 | 0 | DITOLAK_MITIGASI_PENCEGAHAN: 3; DITOLAK_TANPA_BUKTI_KEJADIAN: 4 |
| google_news_q_wilayah_bali_nusa_tenggara_b | ok | 79 | 78 | 1 | 0 | 0 | DITOLAK_TANPA_BUKTI_KEJADIAN: 1 |
| google_news_q_wilayah_kalimantan_a | ok | 80 | 78 | 0 | 0 | 0 | - |
| google_news_q_wilayah_kalimantan_b | ok | 80 | 79 | 1 | 0 | 0 | DITOLAK_TANPA_BUKTI_KEJADIAN: 1 |
| google_news_q_wilayah_sulawesi_maluku_papua_a | ok | 100 | 98 | 2 | 0 | 0 | DITOLAK_MITIGASI_PENCEGAHAN: 1; DITOLAK_NON_KEJADIAN: 1 |
| google_news_q_wilayah_sulawesi_maluku_papua_b | ok | 79 | 78 | 1 | 0 | 0 | DITOLAK_TANPA_BUKTI_KEJADIAN: 1 |
| antara_jogja_terkini | ok | 20 | 0 | 0 | 0 | 0 | - |
| antara_jogja_peristiwa | ok | 20 | 0 | 0 | 0 | 0 | - |
| antara_terkini | ok | 50 | 1 | 1 | 0 | 0 | DITOLAK_TANPA_BUKTI_KEJADIAN: 1 |
| cnn_indonesia | ok | 100 | 8 | 8 | 3 | 3 | DITOLAK_MITIGASI_PENCEGAHAN: 1; DITOLAK_NON_KEJADIAN: 2; DITOLAK_TANPA_BUKTI_KEJADIAN: 2 |
| harian_jogja | ok | 20 | 2 | 2 | 1 | 1 | DITOLAK_NON_KEJADIAN: 1 |
| radar_jogja | ok | 100 | 3 | 3 | 1 | 1 | DITOLAK_MITIGASI_PENCEGAHAN: 1; DITOLAK_NON_KEJADIAN: 1 |
| liputan6_news | ok | 50 | 6 | 6 | 6 | 6 | - |
| okezone_news | ok | 30 | 3 | 3 | 3 | 3 | - |
| sindonews | ok | 30 | 2 | 2 | 2 | 2 | - |
| tempo_nasional | ok | 50 | 2 | 1 | 0 | 0 | DITOLAK_MITIGASI_PENCEGAHAN: 1 |
| kumparan | ok | 25 | 2 | 2 | 1 | 1 | DITOLAK_TANPA_BUKTI_KEJADIAN: 1 |
| bpbd_diy | ok | 20 | 20 | 2 | 0 | 0 | DITOLAK_TANPA_BUKTI_KEJADIAN: 1; DITOLAK_MITIGASI_PENCEGAHAN: 1 |
| bpbd_kulonprogo | ok | 20 | 16 | 3 | 2 | 2 | DITOLAK_NON_KEJADIAN: 1 |
| bpbd_bantul | ok | 10 | 10 | 0 | 0 | 0 | - |
| bpbd_gunungkidul | ok | 10 | 7 | 0 | 0 | 0 | - |
| muhammadiyah | ok | 10 | 0 | 0 | 0 | 0 | - |
| mdmc_pp | ok | 10 | 6 | 3 | 1 | 1 | DITOLAK_TANPA_BUKTI_KEJADIAN: 2 |
| lazismu | ok | 10 | 2 | 0 | 0 | 0 | - |

H-2 — ArcGIS BNPB (satu permintaan): terjangkau (respons kosong); HTTP 200; latensi 137 ms; baris 0; tanggal kejadian terbaru tidak terbaca; kolom: -.

| Kejadian | Butir unik bercocok kata kunci wilayah | Di antaranya lolos saringan + geocode |
|---|---:|---:|
| E1 Banjir Jakarta Selatan (Kali Krukut/Cideng, Cipete Utara) | 34 | 8 |
| E2 Banjir Kab. Tangerang (Cipayeun, Grand Daru Jambe) | 36 | 24 |
| E3 Tanah bergerak Kab. Trenggalek (Kojur, Gemaharjo, Watulimo) | 1 | 1 |
| E4 Banjir-longsor Kab. Padang Pariaman | 3 | 3 |
| E5 Banjir Kab. Bima (Madapangga) | 4 | 1 |
| E6 Banjir Kab. Dompu | 1 | 1 |

Catatan: pencocokan kejadian memakai kata kunci wilayah pada judul+cuplikan (bukan jaminan bahwa butir itu benar kejadian yang dimaksud); angka adalah potret satu waktu ambil.

## Kesimpulan sebelum → sesudah N25 (N25-11)

> **Potret satu waktu ambil, bukan jaminan.** Kedua potret diambil pada waktu berbeda dari umpan hidup; isi umpan berubah dari menit ke menit, sehingga selisih angka sebagian berasal dari perbedaan isi umpan, bukan hanya perbaikan sistem.

| Kejadian | Butir bercocok wilayah (sebelum → sesudah) | Lolos saringan + geocode (sebelum → sesudah) |
|---|---|---|
| E1 Jakarta Selatan | 8 → 34 | 5 → 8 |
| E2 Kab. Tangerang | 12 → 36 | 6 → 24 |
| E3 Kab. Trenggalek | 0 → 1 | 0 → 1 |
| E4 Padang Pariaman | 0 → 3 | 0 → 3 |
| E5 Bima | 1 → 4 | 0 → 1 |
| E6 Dompu | 0 → 1 | 0 → 1 |

Yang dapat dikatakan dengan jujur:

- Pada potret sesudah, **keenam kejadian punya setidaknya satu butir** yang bercocok kata kunci wilayah dan lolos saringan + geocode; pada potret sebelum, tiga kejadian (E3, E4, E6) tidak punya satu pun dan E5 tidak lolos.
- Itu **bukan bukti** bahwa butir tersebut adalah kejadian yang dimaksud: pencocokan hanya kata kunci wilayah pada judul dan cuplikan. Untuk E3, E4, dan E6 jumlahnya 1–3 butir sehingga dugaan salah-cocok tidak dapat dikesampingkan tanpa membaca butirnya.
- Banyak kueri "wilayah" baru yang ditambahkan N25-1 hanya menghasilkan 0–7 butir segar; cakupan tetap bergantung pada apakah media menulis kejadian itu pada saat umpan diambil.
- ArcGIS BNPB masih mengembalikan 0 baris (terjangkau tetapi kosong); angka resmi BNPB tetap masuk lewat impor manual yang disahkan manusia (N25-10).
- Yang **tidak dapat dibuktikan tanpa jaringan**: bahwa kejadian nyata yang sedang berlangsung akan tertangkap. Uji otomatis memakai fixture sintetis (tanpa jaringan, invarian I-5); `audit:coverage` hanya dijalankan manual dan dapat diulang pemilik dengan internet untuk potret baru.