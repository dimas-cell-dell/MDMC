# Sumber data wilayah administratif (Track G / N25-3)

Dokumen ini menjelaskan asal, lisensi, isi, dan cara membangkitkan ulang data wilayah yang dipakai geocoder berita (`src/lib/live/newsGeocoder.ts`, `regencyGazetteer.ts`).

## 1. Sumber

| Butir | Nilai |
|---|---|
| Nama | Kode dan Data Wilayah Administrasi Indonesia |
| Repositori | https://github.com/cahyadsn/wilayah |
| Lisensi | **MIT** (diperiksa lewat API GitHub pada 2026-12-14; atribusi wajib dipertahankan) |
| Berkas yang dibaca | `db/wilayah_level_1_2.sql` (provinsi + kabupaten/kota, dengan titik pusat, luas, penduduk) dan `db/wilayah.sql` (kecamatan + desa/kelurahan) |
| Dasar hukum menurut sumber | Kepmendagri No 300.2.2-2138 Tahun 2025 |
| Dihasilkan | 2026-12-14 |

Tidak ada nilai yang dikarang. Koordinat pada berkas adalah **titik pusat wilayah menurut sumber**, bukan lokasi kejadian.

## 2. Berkas yang dikomit

| Berkas | Isi | Ukuran |
|---|---|---|
| `data/gazetteer/regencies.json` | 38 provinsi (ejaan aplikasi: "Sumatra", "DKI Jakarta", "Daerah Istimewa Yogyakarta") dan **514 kabupaten/kota**: kode (mis. `35.03`), nama tampilan, nama inti, jenis, provinsi, ibu kota, lintang/bujur, luas km², penduduk | ±158 KB |
| `data/gazetteer/subdistricts.json` | per kode kabupaten/kota: daftar kecamatan dan desa/kelurahan (**7.285 kecamatan, 81.142 desa/kelurahan**) | ±1,1 MB |

Penduduk dan luas kabupaten/kota dari sumber dipakai nanti oleh data paparan (N25-6) sebagai **kasar tingkat kabupaten**; label `SIMULASI`/`BELUM TERKALIBRASI` tetap berlaku di sana.

## 3. Koreksi yang dilakukan skrip (tercatat, bukan diam-diam)

* Titik pusat yang jatuh di luar kotak Indonesia dihitung ulang dari kotak pembatas poligon sumber dan diberi `koordinatDikoreksi: true`. Saat ini satu butir: **74.07 Kabupaten Wakatobi** (bujur sumber 23,54 jelas salah ketik; dikoreksi ke lintang -5,689 / bujur 124,040).
* Nama provinsi diseragamkan ke ejaan aplikasi (`canonicalProvinceName`) agar cocok dengan `INDONESIA_38_PROVINCES`.

## 4. Membangkitkan ulang

```
npm.cmd run region:gazetteer                       # mengunduh dari raw.githubusercontent.com (agen pengguna generik)
npm.cmd run region:gazetteer -- --regencies-file=<jalur> --wilayah-file=<jalur>   # dari berkas lokal
npm.cmd run region:gazetteer -- --check            # hanya memeriksa berkas keluaran terhadap sumber
```

Skrip hanya dijalankan manusia/agen sekali pada saat pembaruan data; **tes membaca berkas yang sudah dikomit dan tidak pernah memakai jaringan**. Hasil dikomit agar aplikasi tetap berjalan luring.

## 5. Keterbatasan

* Data adalah daftar resmi; nama yang tidak ada di dalamnya (mis. kampung/dusun, tempat fiktif pada fixture) hanya dicatat sebagai `localMention`, tidak pernah dimasukkan ke `kalurahanNames`.
* Pin geocoder pada kabupaten/kota adalah **titik pusat kabupaten/kota dengan radius indikatif 3 km (kota) atau 5 km (kabupaten)**, bukan lokasi kejadian; `geoPrecision` jujur (`kabupaten`, atau `provinsi` bila hanya provinsi yang diketahui).
* Nama kecamatan/kelurahan/desa yang muncul di lebih dari satu kabupaten/kota tidak dipakai untuk menurunkan kabupaten (kasus "Gemaharjo" ada di dua kabupaten).
* Pembaruan administratif (pemekaran, perubahan nama) mengikuti rilis sumber; periksa tanggal `dihasilkan` pada `regencies.json`.