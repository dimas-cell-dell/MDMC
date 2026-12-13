# Masukan data paparan (diletakkan pemilik)

Letakkan berkas CSV publik (BPS / Kemendagri / pemerintah daerah) di folder ini, lalu jalankan `npm.cmd run exposure:build`.
Panduan lengkap: `docs/DATA-PAPARAN.md`. Agen tidak mengunduh atau mengarang angka apa pun.

## Templat kolom (baris pertama = nama kolom, pemisah koma, UTF-8)

```csv
kode,nama,penduduk,kk,rt,rw,luas_km2,rumah
```

| Kolom | Wajib | Arti |
|---|---|---|
| `kode` | ya | Kode wilayah kelurahan/desa `NN.NN.NN.NNNN` (provinsi.kab/kota.kecamatan.desa), format Kemendagri/BPS yang sama dengan `data/gazetteer/` |
| `nama` | ya | Nama kelurahan/desa |
| `penduduk` | ya | Jumlah penduduk (jiwa) |
| `kk` | ya | Jumlah kepala keluarga / rumah tangga (harus <= penduduk) |
| `rt` | tidak | Jumlah RT (kosongkan bila tidak ada) |
| `rw` | tidak | Jumlah RW |
| `luas_km2` | tidak | Luas wilayah (km2) |
| `rumah` | tidak | Jumlah rumah/bangunan tempat tinggal |

Contoh sintetis (BUKAN data nyata): `data/fixtures/exposure-synthetic.csv`.
Berkas `.csv` di folder ini dipindai `exposure:build`; berkas lain (termasuk README ini) diabaikan.