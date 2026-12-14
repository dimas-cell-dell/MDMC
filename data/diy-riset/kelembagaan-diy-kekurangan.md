# Kekurangan data kelembagaan DIY (modul W5)

Tanggal akses seluruh catatan: 2026-12-14. Berkas data: `kelembagaan-diy.csv` (36 baris data). Tidak ada nama orang, nomor telepon, email, atau rekening yang dicatat.

## Yang harus diminta resmi

| Kebutuhan | Instansi yang dimintai | Alasan |
|---|---|---|
| Ekspor resmi SICARA (struktur, unit, cakupan Persyarikatan) | Pengelola SICARA di PP Muhammadiyah, melalui PWM DIY | SICARA memerlukan login; tidak diakses sama sekali. Wajib diminta lewat jalur organisasi. |
| Daftar PCM per PDM beserta nama cabang | Sekretariat PWM DIY dan lima PDM | Tidak ditemukan di sumber terbuka yang saya buka. |
| Alamat kantor dan kanal resmi PWM DIY, MDMC PWM DIY, lima PDM, dan Lazismu DIY | PWM DIY | Hanya bukti sekunder (kop surat dari ringkasan pencarian, judul berita). Situs resmi tidak terverifikasi. |
| Daftar relawan MDMC terverifikasi | MDMC PWM DIY | Dilarang dikumpulkan dari web; hanya boleh lewat pimpinan. Pakai nama fiktif di aplikasi. |
| Kapasitas dan ketersediaan unit (ambulans, posko, AUM kesehatan) | MDMC PWM DIY, MPS, RS PKU | Tidak ada data publik. Hingga ada, berstatus `unknown` dan tidak dihitung tersedia. |

## Yang belum ditemukan atau belum diperiksa

- Alamat kantor BPBD DIY, BPBD Sleman, Kantor SAR Yogyakarta, Stasiun Geofisika Kelas I Sleman, Dinsos DIY, Dinkes DIY, Bapperida DIY, BNPB (tidak diambil), FPRB DIY.
- Situs resmi dan halaman kontak: BPBD Sleman (HTTP 403 pada beranda dan /feed/), PWM DIY, PDM (5), MDMC PWM DIY, Lazismu DIY, RS PKU Muhammadiyah Yogyakarta, FPRB DIY, dinas kependudukan provinsi.
- Tidak diperiksa sama sekali: Korem/Kodim/Polda/Polres (hanya sebagai instansi), Dinsos/Dinkes/Dukcapil kabupaten/kota, BMKG Stasiun Klimatologi dan Stasiun Meteorologi di DIY, PMI per kabupaten/kota (alamat), Dinas Kominfo, UPT Dinas, lembaga mitra non-pemerintah.

## Peringatan kualitas

- Baris dengan keyakinan C bersumber dari ringkasan hasil pencarian atau judul berita; halaman sumbernya tidak saya buka (atau gagal dibuka). Jangan dipakai sebagai fakta alamat sebelum diverifikasi.
- `mediamu.id` tertulis di kop surat PWM DIY, tetapi saat dibuka berisi halaman domain dijual. Tidak dipakai.
- Situs PMI DIY memuat alamat dan kontak contoh milik pihak lain di header (tampak templat). Alamat Gamping diambil dari teks halaman dan perlu dicek.
- BPBD Kota Yogyakarta memblokir crawler AI lewat robots.txt (termasuk ClaudeBot). MAGMA melarang semua crawler (`Disallow: /`). Pembacaan satu kali oleh saya lewat alat fetch tidak menjadi izin untuk polling otomatis oleh sistem; lihat `inventaris-sumber-live-diy-catatan.md`.
- Pada beberapa halaman, alat fetch mengembalikan nomor telepon atau email di jawabannya. Semuanya sengaja tidak disalin ke berkas.
