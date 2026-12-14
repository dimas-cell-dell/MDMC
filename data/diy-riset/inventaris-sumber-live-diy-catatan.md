# Catatan inventaris sumber Live DIY (modul W6)

Tanggal akses: 2026-12-14. Berkas data: `inventaris-sumber-live-diy.csv` (30 baris). Nilai `status_akses`: terbuka-terbaca 18, diblokir-bot 3, perlu-izin-resmi 2, tidak-ditemukan 7.

## Ringkasan: kanal yang paling siap dipakai

| Kebutuhan sistem | Kanal terbaik yang teramati | Catatan |
|---|---|---|
| Peringatan cuaca ekstrem DIY | BMKG nowcast RSS dan CAP 1.2 (`https://www.bmkg.go.id/alerts/nowcast/id/rss.xml`) | Halaman menyebut lisensi "public domain". Filter DIY di sisi klien. Contoh 2026-12-14: Girimulyo dan Kokap, Kulon Progo. |
| Kejadian BPBD Bantul, Kulon Progo, Gunungkidul | RSS WordPress/CMS masing-masing | Terbuka, tetapi isi campuran berita kegiatan dan kejadian; perlu filter. Bantul terbaru 2026-10-19 (jarang). |
| Kejadian BPBD Kota Yogyakarta | Halaman web "Laporan Kejadian" (tanpa RSS) | robots.txt memblokir crawler AI; ajukan izin sebelum scraping otomatis. |
| Kejadian BPBD Sleman | Tidak ada kanal terbaca | Beranda dan /feed/ 403. Kandidat permohonan. |
| Status gunung api Merapi | MAGMA (Level III Siaga pada 2026-12-14) dan BPPTKG | MAGMA melarang semua crawler lewat robots.txt (`Disallow: /`) sehingga perlu izin. Laporan BPPTKG di geologi.esdm.go.id terlihat terakhir Maret 2026. |
| TMA dan pos hujan waktu nyata | Tidak ditemukan | Kandidat permohonan ke BBWS Serayu Opak. |
| Gempa | `https://www.bmkg.go.id/publik/gempa` (JSON satu gempa terakhir) | Endpoint lama data.bmkg.go.id dialihkan 301. Bukan API terdokumentasi. |

## Sumber yang perlu permohonan resmi, instansi, dan bentuk permohonan

Catatan kejujuran: hanya dua baris berstatus `perlu-izin-resmi` karena robots.txt MAGMA yang teramati. Baris lain di bawah berstatus `diblokir-bot` atau `tidak-ditemukan` di CSV; saya tidak mengamati syarat izin dari instansinya, jadi daftar ini adalah usulan.

| Sumber | Instansi yang dihubungi | Bentuk permohonan (templat W9-surat) |
|---|---|---|
| MAGMA Indonesia (laporan harian, VONA, status level) dan laporan BPPTKG | Pusat Vulkanologi dan Mitigasi Bencana Geologi (Badan Geologi, Kementerian ESDM) dan BPPTKG Yogyakarta | Surat permohonan akses data berkala dan izin pembacaan otomatis (frekuensi, tujuan kesiapsiagaan dan respons, penggunaan agregat tanpa data pribadi). Minta juga dokumentasi API atau umpan resmi dan syarat atribusi. |
| Umpan kejadian BPBD Sleman | BPBD Kabupaten Sleman (Pusdalops) | Surat permohonan informasi publik untuk laporan kejadian berkala (format, frekuensi, kanal resmi) dan izin akses otomatis bila situs memblokir bot. |
| Pembacaan otomatis BPBD Kota Yogyakarta | BPBD Kota Yogyakarta | Surat izin pembacaan berkala laman Laporan Kejadian atau permintaan umpan data; robots.txt melarang crawler AI. |
| TMA dan pos hujan waktu nyata sungai DIY (Code, Gendol, Opak, Progo, dan lainnya) | BBWS Serayu Opak (Kementerian PU) | Surat permohonan data hidrologi: stasiun, parameter, interval, format, tahun; tanyakan status layanan "KALATIRTA". |
| Data sensor dan status sirene atau EWS Merapi dan EWS banjir kota | BPPTKG dan BPBD DIY serta BPBD Kota Yogyakarta | Surat permohonan informasi: daftar perangkat, status operasional, kanal data. |
| Data kejadian DIBI (ekspor tingkat kabupaten, 2010-2026) | BNPB (Pusdatin) dan BPBD DIY | Cara unduh mandiri atau surat permohonan data kejadian per kabupaten (kolom dampak, periode); DIBI hanya terbaca judulnya saat saya buka. |
| Dataset spasial DIY (batas, kawasan rawan) | Bapperida DIY (Geoportal) | Permohonan data spasial bila unduhan terbuka tidak tersedia; Geoportal belum terbaca isinya. |

## Peringatan penting tentang robots.txt

- Pemeriksaan robots.txt: bpbd.jogjakota.go.id (melarang sejumlah crawler AI termasuk ClaudeBot; path /pengelola/, /masuk dilarang), magma.esdm.go.id (`Disallow: /` untuk semua), bpbd.bantulkab.go.id dan bpbd.kulonprogokab.go.id (mengizinkan semua), www.bmkg.go.id (403, tidak terbaca).
- Belum diperiksa: bpbd.gunungkidulkab.go.id, bpbd.jogjaprov.go.id, geologi.esdm.go.id, sda.pu.go.id, dataset.jogjakota.go.id, data.go.id.
- Saya membuka beranda dan halaman beberapa situs melalui alat fetch sebelum membaca robots.txt-nya (urutan kerja saya yang salah). Bacaan satu kali itu bukan izin bagi sistem MDIS untuk memanggil situs tersebut secara terjadwal. Sistem harus mematuhi robots.txt dan syarat pakai masing-masing.

## Yang tidak sempat atau tidak bisa diverifikasi

- Isi halaman yang dirender skrip (gis.bnpb.go.id, inarisk.bnpb.go.id, dibi.bnpb.go.id) hanya terbaca judulnya.
- `https://inarisk.bnpb.go.id:6443/arcgis/rest/services/inaRISK` menolak koneksi dari lingkungan saya.
- Halaman yang gagal resolusi DNS dari lingkungan saya: bpptkg.esdm.go.id, merapi.bgl.esdm.go.id, opendata.jogjaprov.go.id, pusdalops.bnpb.go.id, dukcapil.jogjaprov.go.id. Ini belum membuktikan situs itu mati.
- URL sitrep BPBD DIY berpola `/berita/laporan-situasi-...` hanya dari hasil pencarian; satu contoh yang saya buka mengembalikan 404 dan contoh lain tidak dibuka.
- Portal data hidrologi, PUSDALOPS BNPB, Kemen PU, dan media sosial resmi (Instagram, X, YouTube, Telegram, WhatsApp) tidak diperiksa tuntas.
- Frekuensi pembaruan hanya dari satu pengamatan pada 2026-12-14 (tanggal item pada feed atau halaman), bukan pemantauan berulang.
- Saya tidak menjalankan validator RSS; "valid" berarti tampak berstruktur RSS 2.0 menurut pembacaan alat fetch.
