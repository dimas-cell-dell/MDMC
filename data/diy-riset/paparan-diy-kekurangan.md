# W1 — Kekurangan data paparan DIY (per 2026-12-14)

Berkas gabungan: `paparan-diy.csv` (438 kalurahan/kelurahan; jejak: `paparan-diy-jejak.csv`).

## Cakupan kolom

| Kolom | Terisi | Keterangan |
|---|---|---|
| `penduduk` | 438/438 (100%) | Dukcapil/Kemendagri Semester II 2025 (Kota Yogyakarta: portal Pemkot 2025) |
| `kk` | 438/438 (100%) | Jumlah Kartu Keluarga Semester II 2025 (Kota Yogyakarta: KK 2024) |
| `rt` | 45/438 (10,3%) | hanya Kota Yogyakarta (2024) |
| `rw` | 45/438 (10,3%) | hanya Kota Yogyakarta (2024) |
| `luas_km2` | 45/438 (10,3%) | hanya Kota Yogyakarta (2024) |
| `rumah` | 0/438 | tidak ditemukan untuk wilayah mana pun |

## Per kabupaten/kota

| Kode | Wilayah | Kalurahan | Penduduk (sumber) | Jangkar | Selisih | Dokumen |
|---|---|---|---|---|---|---|
| 34.01 | Kulon Progo | 88 | 445.318 | 444.994 | +0,07% | Buku Agregat Kulon Progo Smt II 2025 (keyakinan B, lihat catatan) |
| 34.02 | Bantul | 75 | 985.142 | 980.269 | +0,50% | Buku Agregat Bantul Smt II 2025 (A) |
| 34.03 | Gunungkidul | 144 | 780.806 | 776.926 | +0,50% | Data Agregat Gunungkidul Smt II 2025 (A) |
| 34.04 | Sleman | 86 | 1.135.496 | 1.125.571 | +0,88% | Buku Agregat Sleman Smt II 2025 (A) |
| 34.71 | Kota Yogyakarta | 45 | 415.779 | 415.605 | +0,04% | Portal data Pemkot 2025 (A) |

Total DIY dari berkas: 3.762.541 jiwa; 1.331.126 KK. Semua selisih di bawah batas 3%.

## Peringatan kualitas

1. **Tahun tidak seragam di Kota Yogyakarta:** penduduk 2025, tetapi KK/RT/RW/luas 2024.
2. **Kulon Progo (Smt II 2025):** baris JUMLAH Kapanewon Temon tertulis 25.199, padahal penjumlahan kalurahan dan tabel kapanewon = 29.095; baris JUMLAH KK Panjatan terbaca terpotong. Nilai tingkat kalurahan dipakai apa adanya dan totalnya sama persis dengan total kabupaten. Edisi Semester I 2026 tersedia di sumber yang sama, tetapi parsernya menemukan ketidaksesuaian (KK Pengasih dan Samigaluh) sehingga tidak dipakai.
3. **Sleman:** halaman sampul dokumen masih memuat sisa teks "Tahun 2022"/"Semester II 2023" dan kata pengantar mengutip surat Kemendagri Juli 2025. Isi tabel jelas Semester II 2025.
4. **Bantul:** daftar isi masih memuat "Semester 1" (salah ketik); isi tabel berlabel Semester II 2025.
5. **"KK" bukan rumah tangga survei.** Semua "KK" adalah jumlah Kartu Keluarga administratif (Kota Yogyakarta: KK menurut jenis kelamin kepala keluarga).
6. **Lisensi:** portal/dokumen tidak menyatakan lisensi. Periksa syarat redistribusi sebelum commit data ke repositori publik.
7. Katadata mengutip angka BPS Kota Yogyakarta 465,04 ribu jiwa (2025); tidak diverifikasi. Data Pemkot (415.779) dipakai karena memuat rincian per kelurahan.

## Yang harus diminta resmi / dicari berikutnya

| Data | Cakupan | Siapa dimintai | Dampak |
|---|---|---|---|
| Jumlah RT (dan RW) per kalurahan | 393 kalurahan (Kulon Progo, Bantul, Gunungkidul, Sleman) | Bagian Tata Pemerintahan/Pemerintahan Kalurahan Setda kab., atau Dinas PMK/PMD kab.; BPS "Kapanewon Dalam Angka" tiap kapanewon | Tertinggi untuk perhitungan banjir per RT |
| Luas wilayah per kalurahan | 393 kalurahan | BPS kab. ("Kabupaten Dalam Angka"), Bappeda/Bagian Pemerintahan | Kepadatan penduduk |
| Jumlah rumah tinggal per kalurahan | 438 kalurahan | BPS (Sensus Penduduk/Susenas), Dinas Perkim, kapanewon | Estimasi rumah terdampak |
| KK Kota Yogyakarta 2025 | 45 kelurahan | Dukcapil Kota Yogyakarta | Menyamakan tahun dengan penduduk |
| Edisi Semester I 2026 | Bantul (terdaftar di situs Disdukcapil Bantul), Kulon Progo (ada tetapi tidak dipakai, lihat peringatan 2); Sleman dan Gunungkidul belum diperiksa | situs Dukcapil masing-masing | Pembaruan data |

Surat permintaan data untuk butir di atas ada di `surat-permintaan-data.md` (W9).
