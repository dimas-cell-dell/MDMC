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
