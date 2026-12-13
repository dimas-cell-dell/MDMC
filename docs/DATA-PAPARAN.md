# Data Paparan Wilayah (N25-6)

Penilaian dampak Mode Live menurunkan jumlah warga/KK dari angka yang tertulis di berita. **Tanpa data paparan** (penduduk, KK, RT per kelurahan/desa), turunan hanya memakai konstanta ASUMSI umum dengan spanduk **BELUM TERKALIBRASI**. Dengan data paparan, rasio jiwa/KK dan KK/RT berasal dari data wilayah itu sendiri.

> Agen **tidak** mengunduh, menebak URL, atau mengarang angka (keputusan D9). Anda (pemilik) yang meletakkan berkas publik; skrip hanya membaca berkas lokal. Tidak ada jaringan yang dipakai.

## Apa yang perlu Anda siapkan

Satu atau lebih berkas **CSV** (UTF-8; pemisah koma atau titik-koma), satu baris per **kelurahan/desa**:

| Kolom | Wajib | Arti |
|---|---|---|
| `kode` | ya | Kode wilayah `NN.NN.NN.NNNN` (provinsi.kab/kota.kecamatan.desa), sama dengan kode pada `data/gazetteer/` |
| `nama` | ya | Nama kelurahan/desa |
| `penduduk` | ya | Jumlah penduduk (jiwa) |
| `kk` | ya | Jumlah KK / rumah tangga (harus <= penduduk) |
| `rt` | disarankan | Jumlah RT (diperlukan untuk rumus banjir-RT per kelurahan) |
| `rw` | tidak | Jumlah RW |
| `luas_km2` | tidak | Luas (km2) |
| `rumah` | tidak | Jumlah rumah tinggal |

Templat dan contoh SINTETIS (bukan data nyata): `data/exposure/input/README.md` dan `data/fixtures/exposure-synthetic.csv`.

## Kandidat sumber (Anda yang memeriksa keterbukaan dan lisensinya)

- **BPS** - Sensus Penduduk 2020 / proyeksi penduduk; publikasi "Kecamatan/Kabupaten Dalam Angka" memuat penduduk dan sering jumlah rumah tangga per desa/kelurahan.
- **Kemendagri (Dukcapil)** - data agregat kependudukan (penduduk dan KK per desa/kelurahan, per semester).
- **Pemerintah daerah / BPBD / Dinas Dukcapil kabupaten-kota** - jumlah **RT/RW** per kelurahan (jarang ada di data nasional; paling berharga untuk banjir).

Kode wilayah pada sumber di atas kadang tanpa titik (`1305012001`); ubah ke format bertitik `13.05.01.2001` sebelum diletakkan. Baris yang kodenya salah format ditolak dengan alasan.

## Cara memasang

1. Letakkan CSV di `data/exposure/input/` (nama bebas, ekstensi `.csv`).
2. Jalankan `npm.cmd run exposure:build`.
3. Skrip memvalidasi tiap baris (format kode, rentang wajar, KK <= penduduk, jiwa/KK 1-12, kode ganda), menolak yang cacat **dengan alasan**, lalu menulis `data/exposure/exposure.json` (urut menurut kode, tanpa cap waktu, build ulang identik byte).
4. Skrip mencetak **cakupan per provinsi** (berapa kelurahan/desa memiliki data dibanding total desa resmi pada gazetteer).
5. Mulai ulang server Live; indeks paparan dimuat sekali per proses.

Tidak ada berkas masukan => `exposure:build` mencetak "belum ada data paparan" dan exit 0 (tanpa galat).

## Bagaimana data dipakai (`src/lib/live/exposure/exposureEstimate.ts`)

- **Banjir dengan RT tergenang diketahui:** bila kelurahan disebut dan datanya ada: `KK = RT x KK_kel / RT_kel`. Bila tidak disebut: `KK = RT x kuartil KK/RT kabupaten/kota (P25-P75)`, keyakinan rendah (maks. 0,3), dan `uncertaintyDrivers` berkata "RT per kelurahan tidak diketahui".
- **KK -> jiwa:** rasio penduduk/KK kelurahan yang disebut, atau kuartil P25-P75 kabupaten/kota (bukan konstanta 3,5-4,5).
- **"Desa/kelurahan terdampak" tanpa RT/KK:** `jiwa = penduduk desa x f`, f = fraksi terdampak terkalibrasi (`docs/KALIBRASI-DAMPAK.md`); tanpa f => tidak dihitung.
- Kabupaten/kota dengan kurang dari 3 kelurahan/desa berdata (`MIN_UNITS_FOR_RATIO`) => hitungan paparan `TIDAK_ADA` dan pesan "butuh data paparan <wilayah>"; turunan jatuh ke konstanta ASUMSI.
- Hasil dibulatkan anti-presisi-semu (`intervalMath.roundAntiFalsePrecision`): rentang lebar tidak ditampilkan seolah teliti.
- **Radius lingkaran tidak pernah dipakai menghitung jumlah orang.** Tanpa poligon resmi, radius hanya untuk menggambar di peta.

## Privasi

Hanya agregat per kelurahan/desa (tidak ada data per orang). Tidak ada nama orang, nomor HP, atau rekening pada berkas ini; `npm run audit:privacy` tetap berlaku.