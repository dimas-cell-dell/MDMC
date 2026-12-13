# PERF-MASTER - Anggaran & pengukuran performa Master Run N19-N24

Sumber ukuran: keluaran `npm run build` (Next.js 15.5, First Load JS) dan `tests/e2e/no-dead-buttons.spec.ts` (anggaran HTTP nyata), dijalankan hermetik pada kode akhir `N24-2` (basis data `data/verify.db`, port 3101).

## 1. Ukuran JS (First Load)

| Rute | Awal Master Run (`N19`) | Akhir `N24-2` | Catatan |
|---|---|---|---|
| `/` (Beranda) | 33 kB / 585,4 kB | **33 kB / 591 kB** | Anggaran I-18 = tidak tumbuh melampaui 33 kB / 591 kB; terpenuhi. Selisih +5,6 kB terhadap awal terakumulasi lintas kartu (angka per kartu ada di ledger); tidak diatribusikan per komponen. |
| `/tur`, `/tur/[bab]` | 134,3 kB | 135 kB | Tidak berubah bermakna. |
| `/briefing` | - | 9,79 kB / 124 kB | Rute baru `N23-1`. |
| `/rapat` | - | 7,17 kB / 119 kB | Rute baru `N23-2`. |
| `/laporan-warga` | - | 9,36 kB / 121 kB | Rute baru `N23-3`. |
| `/bantuan` | - | 11,5 kB / 123 kB | Rute baru `N23-4`. |
| `/kejadian` | - | 9,14 kB / 134 kB | Rute baru `N20/N22`. |
| `/sumber-data` | 135 kB | 21,7 kB / 138 kB | Registri 48 sumber + 7 filter + bagian "Sumber Tidak Tersedia". |
| JS bersama semua rute | - | 103 kB | |

## 2. Anggaran waktu (HTTP nyata, `S-12 PERFORMA`)

| Anggaran | Batas | Terukur `N24-2` |
|---|---|---|
| `POST /api/v1/world/reset` | <= 10 dtk | 510 ms |
| `GET /api/v1/tour/facts/[bab]` (maks. 20 bab) | <= 300 ms | 10,2 ms |
| `GET /api/v1/qrd` (maks.) | <= 5 dtk | 12,4 ms |
| Sidik jejak sesudah pengukuran | `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` | identik |

## 3. Tur 20 Bab dan INP (dari `N19-6`, tidak berubah oleh `N24-2`)

- Durasi 1x nyata 437,9 dtk (7 mnt 18 dtk), anggaran 7-10 mnt. Otomatis (laju cepat): 74,4 dtk desktop, 80,4 dtk ponsel, `fallbacks = 0`.
- INP lab 32-120 ms (tur), anggaran 200 ms.

## 4. Perubahan `N24-2` yang menyentuh performa

- Header keamanan ditambahkan lewat `next.config.ts` (tanpa biaya JS).
- Penjaga laju (`rateLimit.ts`) berupa peta memori terbatas (`maxKeys`), tanpa dependensi.
- Proksi glyph peta: cache memori dibatasi 200 entri; nama font/rentang yang tidak lolos daftar putih dijawab PBF kosong tanpa akses cakram/jaringan.
- Navbar kini `flex-wrap` (tinggi bergantung lebar layar); tidak ada animasi baru (I-18: hanya `transform`/`opacity`).
- Tidak ada impor modul berat baru di jalur awal; JS Beranda tidak tumbuh.