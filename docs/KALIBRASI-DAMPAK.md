# Kalibrasi Empiris Dampak (N25-6)

Rasio yang dipakai turunan penilaian dampak (mengungsi per terdampak, rumah terendam per KK, rusak per terendam, korban per terdampak, fraksi terdampak per penduduk desa) dihitung dari **riwayat kejadian BNPB** yang Anda unduh sendiri. Tanpa berkas itu status tetap **BELUM TERKALIBRASI**: konstanta asumsi dipakai, berlabel `ASUMSI`, dengan spanduk di panel.

> Agen tidak mengarang isi ekspor BNPB dan tidak memakai jaringan. Tes memakai fixture sintetis yang dibangkitkan di tes.

## Berkas yang diperlukan

`data/calibration/dibi-export.csv` - ekspor DIBI / data bencana resmi BNPB (Anda yang mengunduh dan memeriksa lisensinya). Kolom (nama kolom dinormalkan; beberapa alias diterima):

| Kolom | Wajib | Alias yang diterima |
|---|---|---|
| `tanggal` | ya | `tgl`, `tanggal_kejadian` (format `YYYY-MM-DD` atau `DD/MM/YYYY`) |
| `kabupaten` | ya | `kabupaten_kota`, `kab_kota` |
| `jenis_bencana` | ya | `jenis`, `kejadian`, `jenis_kejadian` |
| `terdampak` | ya | `menderita`, `menderita_dan_terdampak`, `jiwa_terdampak` |
| `meninggal`, `hilang`, `luka` | tidak | `luka_luka`, `korban_*` |
| `mengungsi` | tidak | `pengungsi` |
| `rumah_rusak_berat`, `rumah_rusak_sedang`, `rumah_rusak_ringan` | tidak | `rusak_berat`, ... |
| `rumah_terendam` | tidak | `terendam` |
| `fasilitas` | tidak | `fasilitas_rusak` |
| `kk` | tidak | `terdampak_kk`, `kk_terdampak` (diperlukan untuk rasio rumah terendam per KK) |
| `penduduk_desa` | tidak | `penduduk_wilayah` (diperlukan untuk fraksi terdampak per penduduk desa) |

Ekspor DIBI standar umumnya **tidak** memuat `kk` dan `penduduk_desa`; rasio yang bergantung padanya tetap tidak tersedia sampai kolom itu ditambahkan (misalnya dari data paparan). Rasio lain tetap dihitung.

## Cara menjalankan

`npm.cmd run calibrate:impact` membaca CSV, menulis `data/calibration/impact-ratios.json` (deterministik, tanpa cap waktu), dan mengganti bagian bertanda `HASIL-OTOMATIS` di bawah.

## Metode

1. Jenis bencana dipetakan ke kunci bahaya aplikasi (`hazardFromDibi`); jenis di luar cakupan (mis. konflik sosial) diabaikan dan dihitung.
2. Per bahaya dan per rasio dihitung **kuantil P10/P25/P50/P75/P90** (interpolasi linier), jumlah sampel `n`, dan periode data. Rentang "tipikal" = P25-P75; "batas lebar" = P10-P90.
3. Hanya baris dengan **kedua angka > 0** yang masuk satu rasio, karena nilai 0 pada DIBI sering berarti "tidak dilaporkan" (bukan nol sungguhan). Ini menaikkan bias ke arah laporan yang lengkap dan dicatat sebagai keterbatasan.
4. **n < 30** => bahaya itu memakai kategori induk (banjir bandang/lahar dingin -> banjir; likuifaksi -> longsor; tsunami -> gempa) bila induknya cukup sampel; selain itu **nonaktif** dengan peringatan dan turunan tetap memakai konstanta ASUMSI. Rasio individual dengan n < 30 juga tidak dipakai.
5. **Back-test** (wajib): 20% kejadian disisihkan lewat hash FNV-1a atas id baris (`tanggal|kabupaten|bahaya|urutan`; deterministik, tidak bergantung urutan baris). Kuantil dihitung dari 80% latih; dilaporkan **median galat relatif** (median latih sebagai prediksi) dan **cakupan** = porsi nilai uji yang jatuh dalam P10-P90 latih (target >= 70%). Bila tidak tercapai, rentang **dilebarkan** ke min-maks latih; bila tetap < 70%, rasio itu **dinonaktifkan**. Hasilnya dicatat apa adanya di tabel di bawah. Kuantil akhir dihitung dari seluruh data.
6. Laporan awal media/BPBD lazim direvisi naik/turun pada laporan akhir; karena itu angka awal selalu membawa `asOf` dan label "laporan awal".

## Hasil

<!-- HASIL-OTOMATIS:MULAI -->
Status: **BELUM TERKALIBRASI** - belum ada data. Letakkan ekspor DIBI/BNPB di `data/calibration/dibi-export.csv` lalu jalankan `npm run calibrate:impact`. Sampai itu, turunan memakai konstanta ASUMSI berlabel dan spanduk BELUM TERKALIBRASI.
<!-- HASIL-OTOMATIS:SELESAI -->