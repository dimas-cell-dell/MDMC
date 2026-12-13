# AUDIT-DAMPAK — Ekstraksi & penilaian angka dampak (Track G / N25)

> Dihasilkan `npm.cmd run audit:impact` dari `data/fixtures/impact-golden.json` (golden set SINTETIS: kalimat ditulis ulang, tanpa nama orang). Deterministik: tanpa jaringan dan tanpa jam sistem. Golden set ini ikut dipakai menyusun ekstraktor (ukuran DALAM-SAMPEL): 100% di sini adalah bukti bahwa pola yang ditulis berfungsi, BUKAN perkiraan presisi/recall pada berita nyata (luar-sampel lebih rendah dan belum diukur karena tidak ada korpus berlabel nyata di repositori).

Kalimat berlabel: 104. Kesalahan satuan: 0.

## Presisi dan recall

Keseluruhan: Presisi 100,0% (TP 134, FP 0), recall 100,0% (FN 0). Ambang tes: presisi >= 95%, recall >= 80% per bidang dan keseluruhan.

| Bidang | TP | FP | FN | Presisi | Recall |
|---|---:|---:|---:|---:|---:|
| desaTerdampak | 11 | 0 | 0 | 100,0% | 100,0% |
| fasumRusak | 5 | 0 | 0 | 100,0% | 100,0% |
| hilang | 3 | 0 | 0 | 100,0% | 100,0% |
| jiwaTerdampak | 13 | 0 | 0 | 100,0% | 100,0% |
| kecamatanTerdampak | 3 | 0 | 0 | 100,0% | 100,0% |
| kkTerdampak | 11 | 0 | 0 | 100,0% | 100,0% |
| lahanHa | 2 | 0 | 0 | 100,0% | 100,0% |
| lukaLuka | 3 | 0 | 0 | 100,0% | 100,0% |
| mengungsiJiwa | 12 | 0 | 0 | 100,0% | 100,0% |
| mengungsiKk | 10 | 0 | 0 | 100,0% | 100,0% |
| meninggal | 7 | 0 | 0 | 100,0% | 100,0% |
| rtTerdampak | 10 | 0 | 0 | 100,0% | 100,0% |
| rumahHanyut | 1 | 0 | 0 | 100,0% | 100,0% |
| rumahRusak | 3 | 0 | 0 | 100,0% | 100,0% |
| rumahRusakBerat | 3 | 0 | 0 | 100,0% | 100,0% |
| rumahRusakRingan | 2 | 0 | 0 | 100,0% | 100,0% |
| rumahRusakSedang | 1 | 0 | 0 | 100,0% | 100,0% |
| rumahTerdampak | 8 | 0 | 0 | 100,0% | 100,0% |
| rumahTerendam | 10 | 0 | 0 | 100,0% | 100,0% |
| rwTerdampak | 1 | 0 | 0 | 100,0% | 100,0% |
| tinggiAirCm | 15 | 0 | 0 | 100,0% | 100,0% |

Tidak ada selisih (FP/FN) pada golden set.

## Kesalahan satuan

Kesalahan satuan: 0 — rumah/KK/jiwa tidak pernah menjadi cm (dan sebaliknya); satuan setiap bidang selalu sesuai `IMPACT_FIELD_UNIT`.

## Distribusi basis

Distribusi basis bidang hasil fusi (satu kalimat golden = satu insiden berisi satu sumber media):

| Basis | Jumlah bidang |
|---|---:|
| RESMI | 0 |
| DILAPORKAN | 128 |
| TURUNAN | 23 |
| MODEL | 10 |
| TIDAK_ADA | 19 |

`RESMI` = 0 dari teks media: angka resmi hanya dari impor manusia berwenang (N25-10) atau umpan terstruktur otoritas. `MODEL` = 10 (mengungsiJiwa (10): laju pengungsian model berlabel asumsi, bukan angka dilaporkan). TURUNAN/MODEL tanpa label asumsi: 0. `TIDAK_ADA` menghitung kalimat tanpa angka dampak (ditampilkan "Belum ada angka dampak", bukan 0).

## Contoh nilai TURUNAN (selalu berlabel, berupa rentang)

Audit ini memakai konstanta ASUMSI bawaan tanpa data paparan wilayah dan tanpa kalibrasi riwayat BNPB: seluruh nilai TURUNAN di sini BELUM TERKALIBRASI (rentang lebar, keyakinan rendah).

- **M01 · kkTerdampak**: 800–1920 (TURUNAN). Aturan/asumsi: RT x KK/RT 25-60 (ASUMSI; RT per kelurahan tidak diketahui). Diturunkan dari: rtTerdampak, RT x KK/RT 25-60 (ASUMSI; RT per kelurahan tidak diketahui).
- **M02 · kkTerdampak**: 700–1680 (TURUNAN). Aturan/asumsi: RT x KK/RT 25-60 (ASUMSI; RT per kelurahan tidak diketahui). Diturunkan dari: rtTerdampak, RT x KK/RT 25-60 (ASUMSI; RT per kelurahan tidak diketahui).
- **M03 · kkTerdampak**: 700–1680 (TURUNAN). Aturan/asumsi: RT x KK/RT 25-60 (ASUMSI; RT per kelurahan tidak diketahui). Diturunkan dari: rtTerdampak, RT x KK/RT 25-60 (ASUMSI; RT per kelurahan tidak diketahui).
- **M15 · jiwaTerdampak**: 80–104 (TURUNAN). Aturan/asumsi: KK x jiwa/KK 3,5-4,5 (ASUMSI). Diturunkan dari: kkTerdampak, KK x jiwa/KK 3,5-4,5 (ASUMSI).
- **N01 · kkTerdampak**: 960–1440 (TURUNAN). Aturan/asumsi: rumah terendam x KK/rumah 0,8-1,2 (ASUMSI). Diturunkan dari: rumahTerendam, rumah terendam x KK/rumah 0,8-1,2 (ASUMSI).
- **N08 · jiwaTerdampak**: 1050–1350 (TURUNAN). Aturan/asumsi: KK x jiwa/KK 3,5-4,5 (ASUMSI). Diturunkan dari: kkTerdampak, KK x jiwa/KK 3,5-4,5 (ASUMSI).
- **N09 · kkTerdampak**: 32–48 (TURUNAN). Aturan/asumsi: rumah terendam x KK/rumah 0,8-1,2 (ASUMSI). Diturunkan dari: rumahTerendam, rumah terendam x KK/rumah 0,8-1,2 (ASUMSI).
- **N16 · jiwaTerdampak**: 1400–1800 (TURUNAN). Aturan/asumsi: KK x jiwa/KK 3,5-4,5 (ASUMSI). Diturunkan dari: kkTerdampak, KK x jiwa/KK 3,5-4,5 (ASUMSI).

## Enam kejadian prompt (kelompok utama golden)

Tiga kejadian pertama difusikan dari beberapa kalimat/sumber; tiga kabupaten pada tabel BNPB dinilai sendiri-sendiri (insiden berbeda tidak boleh digabung).

| Kelompok | Kalimat | Headline | Basis | Bidang hasil fusi |
|---|---:|---|---|---|
| utama-bnpb (M13) | 1 | Dilaporkan: 472 jiwa terdampak (belum terverifikasi MDMC) | DILAPORKAN | jiwaTerdampak 472 jiwa (DILAPORKAN); kecamatanTerdampak 8 kecamatan (DILAPORKAN); kkTerdampak 118 kk (DILAPORKAN); mengungsiKk 2 kk (DILAPORKAN) |
| utama-bnpb (M14) | 1 | Dilaporkan: 422 jiwa terdampak (belum terverifikasi MDMC) | DILAPORKAN | desaTerdampak 4 desa (DILAPORKAN); jiwaTerdampak 422 jiwa (DILAPORKAN); kkTerdampak 116 kk (DILAPORKAN); mengungsiJiwa 29-90 jiwa (MODEL); rumahTerdampak 49 rumah (DILAPORKAN) |
| utama-bnpb (M15) | 1 | Turunan (bukan laporan): 80-104 jiwa terdampak - KK x jiwa/KK 3,5-4,5 (ASUMSI) | TURUNAN | desaTerdampak 3 desa (DILAPORKAN); jiwaTerdampak 80-104 jiwa (TURUNAN); kkTerdampak 23 kk (DILAPORKAN) |
| utama-jaksel | 7 | Dilaporkan: 140 jiwa terdampak (belum terverifikasi MDMC) | DILAPORKAN | jiwaTerdampak 140 jiwa (DILAPORKAN); mengungsiJiwa 9-30 jiwa (MODEL); rtTerdampak 32 rt (DILAPORKAN); tinggiAirCm 108 cm (DILAPORKAN) |
| utama-tangerang | 3 | Jumlah warga terdampak belum dilaporkan | TIDAK_ADA | mengungsiKk 100 kk (DILAPORKAN); tinggiAirCm 70-120 cm (DILAPORKAN) |
| utama-trenggalek | 2 | Dilaporkan: 17 jiwa terdampak (belum terverifikasi MDMC) | DILAPORKAN | jiwaTerdampak 17 jiwa (DILAPORKAN); kkTerdampak 11 kk (DILAPORKAN); mengungsiJiwa 4-13 jiwa (MODEL); rumahTerdampak 8 rumah (DILAPORKAN) |

Kelompok `utama-*` memuat kejadian Jakarta Selatan, Kab. Tangerang, Kab. Trenggalek, dan tabel BNPB (Padang Pariaman, Bima, Dompu). Penilaian di atas adalah INTERNAL MDMC (usulan), bukan Status Resmi.

Catatan: audit memberi semua kalimat waktu terbit yang sama, sehingga "sekarang" dan "puncak" tidak dapat dibedakan di sini (nilai Jakarta Selatan 32 RT adalah salah satu angka dalam kelompok itu). Urutan waktu, puncak, dan koreksi diuji pada tes N25-5 dan N25-7.

