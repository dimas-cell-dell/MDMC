# PROMPT FASE N19: Tur 20 Bab MDIS Setara Tur "Satu Hari di [Daerah]" GAMADA Satu Daerah (Pembuka, Poster Bab, Pemutar 38/62, Narasi Berfakta, Jejak Data, Ringkasan)

> **LAMPIRAN L1 dari `prompt_master_n19_n24_eksekusi_berkelanjutan.md`.** Dokumen ini mengikat sebagai spesifikasi Track A. Bila dijalankan lewat prompt induk, **Gerbang ⛔ dan instruksi "buka Chat Baru" di bawah tidak berlaku**; ganti dengan *titik periksa* (verifikasi wajib hijau, lalu lanjut otomatis ke kartu berikutnya).

> **PANDUAN EKSEKUSI AGEN (VS CODE CLAUDE — WINDOWS):**
> - Baca `AGENTS.md` dan `PROGRESS.md` lebih dulu. Pagar teknis Windows, 10 Aturan Domain MDMC, dan disiplin TDD (`RED -> GREEN -> REFACTOR`) di `AGENTS.md` berlaku **mutlak**.
> - **Baseline (pasca N18):** `233` unit test · `36` E2E test · sidik jejak simulasi (`seed=2026`, `22:00`) `95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920` · Tur 20 Bab `fallbacks === 0`. Semuanya **wajib tetap hijau/identik** setelah fase ini.
> - Kerjakan `N19-1` s.d. `N19-6` berurutan. 1 kartu = 1 `git commit` (`feat(n19-X): ...`). Berhenti di gerbang ⛔ setelah `N19-6`, lalu perbarui `PROGRESS.md`.
> - Catat setiap penyimpangan dari prompt ini di `docs/DEVIATIONS.md`.

---

## 1. Tujuan & Tafsir

Tur 20 Bab MDIS ("Satu Hari di MDMC DIY") harus **terasa dan bekerja sama seperti tur 20 bab GAMADA Satu Daerah ("Satu Hari di [Daerah]")**: pembuka sinematik → 20 bab di mana tiap bab menjalankan **modul yang sebenarnya** (bukan video) dengan narasi singkat berfakta di kiri → satu benang cerita yang tersambung lintas modul → ringkasan penutup dengan angka hidup, PDF bawa pulang, dan "Coba sendiri".

**Tafsir yang dipakai (ubah hanya dengan catatan di `DEVIATIONS.md`):**
- **Disamakan dengan GAMADA:** struktur, ritme, tata letak, perilaku pemutar, format narasi, mesin langkah (DSL), aturan "angka sama di semua layar", aksesibilitas, mode terdegradasi, dan pola pengujian.
- **Tetap milik MDIS:** isi cerita 20 bab skenario `7 Desember` (`05:30` → `22:00`), domain MDMC, dan seluruh aturan `AGENTS.md`. **Bab 1–20 tetap 20 bab isi**; **Ringkasan** tetap layar penutup setelah Bab 20 (di GAMADA Ringkasan dihitung sebagai bab ke-20 karena isinya 19 bab + ringkasan; MDIS mempertahankan 20 bab isi karena `AGENTS.md` §4.10 dan tes yang ada mengunci hal ini).
- **Tidak disalin:** nama "Bojonegoro", warna/branding GAMADA, nama tokoh (Siti Aminah dst.), narasi, atau aset gambar. MDIS memakai identitas visual sendiri, nama fiktif dari `data/fiktif/nama.csv`, dan jabatan (bukan nama) untuk pejabat.

## 2. Sumber Referensi (Wajib Dibaca; Port Pola, Bukan Salin Mentah)

Repositori utama (spesifikasi + implementasi tur lengkap 20 bab): `https://github.com/deckemr-rgb/GAMADA`
Repositori pendamping (ekstrak 5 bab, adaptasi region DIY — berguna untuk nada narasi DIY dan *region-agnostic* placeholder): `https://github.com/deckemr-rgb/GAMADA-Tur-DIY`

```powershell
git clone --depth 1 https://github.com/deckemr-rgb/GAMADA C:\Users\Admin\_ref\GAMADA
git clone --depth 1 https://github.com/deckemr-rgb/GAMADA-Tur-DIY C:\Users\Admin\_ref\GAMADA-Tur-DIY
```

- Klon **di luar** folder `MDMC`. Stack referensi: Vite + React Router + GSAP (bukan Next.js) — tulis ulang polanya untuk Next.js App Router + TypeScript strict. Jangan menambah `gsap`/`lenis` bila CSS/`requestAnimationFrame` sudah cukup; bila menambah dependensi, catat di `DEVIATIONS.md` (dilarang pustaka native/`node-gyp`).
- **Spesifikasi (baca dulu):** `docs/PROMPT-VSCODE-DEMO-EKOSISTEM.md` §12 (Tur "Satu Hari di [DAERAH_1]": pengalaman, skrip 20 bab, aturan skrip), §14 (mobile/aksesibilitas/performa), §15 (pengujian); `docs/build/tahap5-plan.md` (**paling penting**: §0 aturan, §0.6 daftar periksa, §2.0 perilaku bersama bab, §3 tata letak & kontrol, §5 tes, §6 keputusan pemilik).
- **Implementasi (`src/demo-kit/tour/` pada repo utama):** `content/tour.ts` (indeks 20 bab), `chapters.ts` (DSL + durasi), `types.ts`, `engine.ts` (jam virtual, `fallbacks`, `doneLog`), `exec.ts`, `world-steps.ts` (`prepareThrough`, fakta bab, `tourSummary`), `narration.id.ts` / `narration.en.ts` (≤ 60 kata), `narration-load.ts`, `Opener.tsx`, `TourPage.tsx`, `ChapterDrawer.tsx`, `Player.tsx`, `Stage.tsx`, `Narration.tsx`, `Constellation.tsx`, `Summary.tsx`, `SummaryPaper.tsx`, `Notes.tsx`, `store.ts`, `strings.ts`, `tour.css`; uji: `tests/e2e/tahap5/tour.spec.ts`.
- Aturan tidak tertulis yang harus ditiru dari referensi: **satu sumber teks** (indeks → drawer → poster → PDF), **tidak ada angka diketik** (semua dari selector dunia), **kontrol tanpa fungsi dinonaktifkan dengan alasan terlihat**, dan **nol nama wilayah literal di komponen tur** (nama diisi dari data wilayah via `{region}`).

## 3. Peta Kesenjangan GAMADA → MDIS (Audit Dulu, Lalu Bangun)

Audit `src/components/tour/*`, `src/lib/tour/*`, `src/app/tur/*`, `tests/e2e/tur-*.spec.ts` terhadap tabel ini. Isi kolom "Status" (`ADA` / `SEBAGIAN` / `BELUM`) di `docs/AUDIT-TUR-GAMADA-VS-MDIS.md` **sebelum** menulis kode.

| # | Perilaku GAMADA | Spesifikasi untuk MDIS |
|---|---|---|
| G1 | **Pembuka sinematik (±12 dtk)** | Awan titik centroid kalurahan DIY (dari `data/region/diy/`, tanpa geometri tambahan) muncul dari kabut (hanya `opacity`), jam analog berputar ke `05:30` (hanya `rotate`), eyebrow `Tur MDIS · 05.30–22.00`, judul `Satu Hari di MDMC DIY`, tombol **Mulai tur (±N menit)** dan **Pilih bab**. `prefers-reduced-motion` / `?static=1` / `?off=tourCinematics` → langsung keadaan akhir. |
| G2 | **Poster bab dingin** `/tur/[bab]` | `/tur/12` langsung menampilkan nomor+jam, judul, narasi, kartu modul, **Putar bab 12** dan **Mulai dari awal**; poster muncul ≤ 1 dtk; modul/pemutar dipramuat saat hover/fokus tombol. Bab di luar 1–20 → redirect `/tur`. Memutar bab N menyiapkan dunia sampai bab N−1 secara **idempoten** (jangan menjalankan ulang langkah yang sudah berlaku). |
| G3 | **Pemilih bab (laci)** | `role="dialog"`: 20 baris (nomor 2 digit, jam, judul, chip modul beraksen, ✓ sudah tampil), `↑ ↓ Home End`, `Enter` melompat (menjalankan penyiapan dunia), `Esc` menutup dan **mengembalikan fokus** ke pemicu. |
| G4 | **Pemutar responsif** | Desktop ±38% narasi / ±62% panggung (modul hidup). Tablet 640–1023: pita narasi atas + `<details>` "Yang terjadi". Ponsel 360–430: panggung penuh di atas **bottom sheet** 3 posisi — `peek` ±120 px (n/20 · jam · judul satu baris · ⏯ · ⏭), `half` 50 dvh (isi + "Yang terjadi" + Ambil alih + kecepatan), `full` (daftar bab); seret pada pegangan (pointer events, hanya `transform`, snap berdasar kecepatan) + tombol pegangan 44 px; saat memutar tetap `peek`, saat jeda naik `half`; `Esc` kembali ke `peek`; sheet tidak menutup toast panggung maupun tombol Ambil alih. Tanpa scroll horizontal; target sentuh ≥ 44 px. |
| G5 | **Kontrol & pintasan** | Sebelumnya · Putar/Jeda · Berikutnya · kecepatan `0,75× / 1× / 1,5×` (`role="radiogroup"`) · Bab · Presenter · Catatan · Keluar. Pintasan: `Spasi`, `← →`, `L`, `P`; saat presenter `F` (layar penuh), `B` (layar hitam), `R` (ulang bab). Diabaikan di input/textarea/select dan di dalam panggung. *Skip link* "Ke kontrol tur". |
| G6 | **Progres 20 segmen** | `role="progressbar"` (`aria-valuenow`=bab), segmen aktif terisi `scaleX` sesuai jam virtual bab, segmen lewat bertanda selesai. |
| G7 | **Jam besar** | Jam analog + digital `HH.MM` mengikuti **jam dunia simulasi**. |
| G8 | **Narasi berfakta** | Per bab: `title`, `body` (**≤ 60 kata**), `happened[]` ("Yang terjadi", 2–3 butir), `caps[]` (teks langkah tersinkron dengan langkah DSL). Placeholder `{x}` diisi dari `facts.ts` saat bab mulai. **`hasFacts`**: baris dengan placeholder belum terisi **ditahan** (tak pernah `0`, `NaN`, `undefined`, `…`); tampil `Ringkasan bab tampil setelah data simulasi tersedia.` Setiap uang/skor/angka estimasi berlabel `SIMULASI`. |
| G9 | **Wilayah live (a11y)** | `aria-live="polite"`: judul + kalimat pertama saat bab berganti; caption ≤ 1 per 5 dtk. Langkah panggung **tidak pernah memindahkan fokus keyboard** (sorotan hanya visual). Konstelasi punya padanan teks ("k dari 14 modul sudah tampil"). |
| G10 | **Mesin DSL data-driven** | Bab = data: `setClock`, `story`, `world`, `navigate`, `focus`, `click`, `type`, `ai/ask`, `wait`, `await`, `caption` (+ `fb` = kunci dunia pengganti bila selector hilang → dihitung di `fallbacks`, wajib `0`). Jam virtual berskala `rate` (`0,75`–`16`); **timer bab baru berjalan setelah modul siap** (waktu muat tidak memakan waktu bab); jam dunia berhenti saat jeda; 0 *listener* tur saat jeda; jeda otomatis saat tab tersembunyi. |
| G11 | **Perilaku awal bab** | Urutan: transisi (tirai `opacity` / jam berputar / peta terbang) → `setClock` → `prepareThrough(n)` (instan, tanpa UI) → panggung memuat modul dengan *URL handoff* (`role`, `tab`, `focus`) → tunggu modul `ready` → timer bab → langkah → tahan sampai `duration` → bab berikut. Bab berikutnya **dipramuat** saat bab ini berjalan. `seen` bertambah (titik konstelasi menyala, waktu tayang dihitung saat terlihat). |
| G12 | **Anggaran durasi** | Setiap bab ±20–30 dtk; total pada 1× **7–10 menit** (jumlah `duration` + pembuka; dicetak oleh tes unit). Bila audit menunjukkan lebih panjang, pangkas `wait`, bukan isi. |
| G13 | **Ambil alih ⇄ Kembali ke tur** | Menyimpan `{ bab, rate, seen }` ke `sessionStorage`, membuka modul dengan keadaan dunia saat itu (`role`, `focus` entitas yang sama; entitas disorot sekilas), tombol **Kembali ke tur** → `/tur/<n>?resume=1` melanjutkan bab yang sama tanpa mengulang langkah dunia. Sentuhan pengunjung di panggung → jeda + chip **Lanjutkan tur**. Dinonaktifkan dengan alasan terlihat saat bab berupa poster. |
| G14 | **Suara & subtitel** | Pertahankan TTS `id-ID` N16; tambahkan `Suara` (toggle), volume, `Subtitel` (toggle) memakai kalimat yang sama dengan `body`. Suara tak tersedia → `Narasi teks aktif.` tanpa error. **Satu sumber teks** untuk tampil, TTS, subtitel, catatan presenter, dan PDF. |
| G15 | **Presenter + Catatan** | `?present=1` / `P`: layar penuh, kolom narasi ±30%, kursor sembunyi setelah 2 dtk diam; Catatan di jendela kedua via `BroadcastChannel` (sudah ada — pertahankan). |
| G16 | **Konstelasi modul** | Titik per modul (14) menyala saat modulnya muncul; ponsel: chip `k/14 modul` di baris `peek` yang membuka daftar bab; akhir tur semua menyala. |
| G17 | **Benang cerita lintas modul + "Jejak Data"** | Satu tokoh fiktif (nama dari `nama.csv`, mis. relawan/warga pelapor) hadir sebagai benang di Bab laporan lapangan → asesmen → kebutuhan → Kelas Respons → QRD → posko → SITREP. Bab 19 menutup dengan **Jejak Data**: linimasa simpul yang diputar otomatis, tiap simpul = satu baris `audit_logs`/peristiwa dunia nyata (bukan teks karangan), menunjukkan satu laporan melintasi N modul. |
| G18 | **Ringkasan penutup** | `Hari ini di MDMC DIY`: **6 angka hidup** (hitung-naik) yang berasal dari `tourSummary` ≙ selector `facts.ts` (mis. laporan lapangan diverifikasi, warga terdampak, pengungsi terlayani, peringatan/koordinasi terkirim, hoaks diklarifikasi, dana Lazismu tersalurkan) + konstelasi semua menyala + **Bawa pulang ringkasan (PDF 2 halaman, tema terang, watermark `DRAF · SIMULASI`, lewat dialog cetak tanpa pustaka PDF baru)** + **Coba sendiri** (tautan tiap modul, terbuka dengan keadaan hari tur) + **Ulangi tur**. Ganti "Jadwalkan demo personal" milik GAMADA dengan tautan **Kesiapan Pilot** (`/kesiapan-pilot`); jangan memuat nomor telepon/WhatsApp nyata. |
| G19 | **Mode terdegradasi (poster)** | Modul yang belum siap, atau `?e2e=1&tourDegrade=<modul>`, diputar sebagai **poster**: langkah dunia tetap jalan, panggung menampilkan kartu tenang berisi nama modul + 2–3 angka hasil dari selector + keterangan jujur; Ambil alih dinonaktifkan dengan alasan; bab tetap `done`. |
| G20 | **Region-agnostic** | Komponen tur tidak mengetik nama kabupaten/kalurahan/sungai; seluruhnya `{region}`, `{river}`, `{kec}`, `{kalurahan}` dari paket wilayah/dunia. (`grep` nama wilayah di `src/components/tour` dan `src/lib/tour` harus kosong kecuali berkas data.) |
| G21 | **Kait uji & audit kait** | `?e2e=1` mengekspos `window.__MDIS_TOUR_METRICS__` (sudah ada) **ditambah** `doneLog`, `fillsLog`, `fallbackLog`, `state`, `summary()`. Skrip `npm.cmd run audit:tour` (`scripts/audit-tour-hooks.ts`) memeriksa **setiap selector di DSL** ada di kode halaman modul dan mencetak yang hilang. Penambahan kait hanya berupa atribut `data-tour="…"` aditif (tanpa mengubah perilaku/teks/gaya modul). |
| G22 | **Performa** | `/tur` dan `/tur/[bab]` tidak menaikkan JS awal beranda (impor dinamis); hanya `transform`/`opacity` dianimasikan; satu loop animasi; INP ≤ 200 ms pada Mulai tur, bab berikutnya, Ambil alih, PDF. |

> **Aturan Mode (jangan diubah):** Tur 20 Bab hanya aktif di **Mode Simulasi** (`RUX-3`); di Mode Live `/tur` tetap menampilkan kartu transisi ramah. Tur tidak boleh memanggil sumber Live, dan AI tetap Mode Luring terverifikasi.

## 4. Kartu Kerja

### `N19-1` — Audit, Spesifikasi 20 Bab, & Indeks Tunggal (tanpa mengubah tampilan)
- **Implementasi:**
  - Tulis `docs/AUDIT-TUR-GAMADA-VS-MDIS.md` (G1–G22 + status + berkas MDIS terkait).
  - Tulis `docs/TUR-20-BAB-SPEC.md`: untuk **tiap bab** format 6 bagian ala `tahap5-plan.md` §2 — **link** (apa yang dibuka panggung: rute + peran), **auto** (apa yang berputar otomatis), **visitor** (apa yang boleh dilakukan pengunjung), **narasi** (ringkasan isi), **done** (predikat sukses berbasis dunia), **hook** (daftar selector). Pertahankan 20 judul/jam/modul yang sudah ada; tandai di bab mana benang cerita (G17) muncul.
  - Buat **indeks tunggal** `src/lib/tour/index.ts` (`TOUR_INDEX`: `bab`, `waktu`, `modul[]`, `judul`); `chapters.ts`, `narrationScripts.ts`, `presenterNotes.ts`, laci, poster, PDF membaca dari sini (tak ada judul ganda).
  - Perluas tipe narasi menjadi `{ title, body, happened[], caps[] }` + `hasFacts`/`fillText` (port dari `narration-load.ts`).
  - Buat `npm.cmd run audit:tour` (G21) — awalnya hanya melaporkan.
- **Tes Wajib (`tests/unit/n19-tour-index.test.ts`):** 20 bab unik berurutan; judul/jam konsisten di semua konsumen; `hasFacts` menahan placeholder yang belum terisi dan tak pernah menghasilkan `0/NaN/undefined/…`; sidik jejak tidak berubah.
- **Commit:** `feat(n19-1): audit tur GAMADA, spesifikasi 20 bab, dan indeks tunggal`

### `N19-2` — Pembuka, Poster Bab, Pemilih Bab (G1–G3, G19, G20)
- **Implementasi:** `Opener`, `ChapterPoster` pada `/tur/[bab]`, `ChapterDrawer` aksesibel, mode poster terdegradasi, penghormatan `prefers-reduced-motion`/`?static=1`/`?off=tourCinematics`, redirect bab tak valid, pramuat intensi (hover/fokus).
- **Tes Wajib:** unit `projectDots()` (proyeksi 0–100 deterministik); E2E `tests/e2e/n19-tour-gamada.spec.ts` bagian (a) — **20 tautan dingin** `/tur/1`…`/tur/20`: heading judul, eyebrow `Bab n / 20`, tombol `Putar bab n`, 0 `pageerror`, poster ≤ 1 dtk; `/tur/21` → `/tur`; laci: `↑↓ Home End Enter Esc` + fokus kembali; `?e2e=1&tourDegrade=<modul>` memutar bab itu sebagai poster dengan angka benar dan Ambil alih nonaktif beralasan.
- **Commit:** `feat(n19-2): pembuka sinematik, poster 20 bab, laci bab, dan mode poster terdegradasi`

### `N19-3` — Pemutar 38/62, Bottom Sheet Ponsel, Kontrol, Progres 20 Segmen (G4–G7, G9, G11, G12, G16, G22)
- **Implementasi:** refaktor `Player` ke 3 tata letak, `BigClock`, progres 20 segmen terhubung jam virtual, pintasan G5, `aria-live` G9, urutan awal bab & pramuat bab berikutnya G11, anggaran durasi G12 (tes unit mencetak total), chip `k/14 modul`.
- **Tes Wajib (E2E b/c):** viewport 360/390/430 → `scrollWidth <= innerWidth`, setiap kontrol ≥ 44 px, snap sheet `peek/half/full` (seret + tombol), toast panggung tak tertutup; laci berisi **20** `button[data-n]`; pintasan bekerja dan **tidak** aktif di input/panggung; `progressbar aria-valuenow` mengikuti bab; jeda ⇒ 0 *listener* tur; `emulateMedia({ reducedMotion: 'reduce' })` dan `?off=tourCinematics` tetap menyelesaikan autoplay.
- **Commit:** `feat(n19-3): pemutar responsif 38/62, bottom sheet ponsel, kontrol, dan progres 20 segmen`

### `N19-4` — Narasi Berfakta 20 Bab, Suara & Subtitel, DSL Data-Driven (G8, G10, G14, G17, G21)
- **Implementasi:**
  - Tulis ulang narasi **20 bab** bergaya GAMADA: adegan konkret, kalimat pendek, nada tenang, `body ≤ 60 kata`, `happened[]` 2–3 butir, `caps[]` per langkah. Seluruh angka = placeholder dari `facts.ts` (tambah fakta baru di `facts.ts`, bukan di teks). Pejabat hanya jabatan; tokoh benang cerita nama fiktif.
  - Pindahkan skrip langkah ke DSL data-driven bertipe (`src/lib/tour/types.ts`) dengan `fb` fallback; pertahankan iframe same-origin + `postMessage` (catat kompromi bila ada). Jalankan `audit:tour` dan **perbaiki semua kait hilang** (aditif).
  - Satukan sumber teks: TTS membaca `body` (`splitNarrationSentences`), subtitel memakai kalimat sama; kontrol `Suara`/`Volume`/`Subtitel`.
  - Bab penutup (19–20 pada MDIS: SITREP/rapat harian dan sinyal putus) mengerucut ke **Jejak Data** (G17) bersumber `audit_logs`/peristiwa dunia.
- **Tes Wajib:** `tests/unit/n19-narration.test.ts` — tiap bab `body ≤ 60 kata`; tak ada `{`/`}` tersisa setelah `fillText` dengan fakta lengkap; tak ada literal angka dinamis di templat (kecuali label jam); `caps` mencukupi jumlah langkah `caption`; `audit:tour` melaporkan **0 kait hilang**; **angka sama**: E2E bagian (d) — angka narasi bab 8/14/17/19 dan 6 angka Ringkasan **identik** dengan selector `facts.ts`, layar modul, SITREP, dan PDF (`fillsLog` vs `facts.ts`).
- **Commit:** `feat(n19-4): narasi berfakta 20 bab, DSL langkah, suara/subtitel, dan Jejak Data`

### `N19-5` — Ambil Alih ⇄ Kembali ke Tur, Presenter, Konstelasi, & Ringkasan (G13, G15, G16, G18)
- **Implementasi:** rapikan Ambil alih + `resume` (entitas disorot sekilas), chip `Lanjutkan tur`, presenter + Catatan, konstelasi 14 modul, `Summary` (6 angka hitung-naik, PDF 2 halaman terang berwatermark, Coba sendiri, Ulangi tur, tautan Kesiapan Pilot).
- **Tes Wajib (E2E e):** Ambil alih Bab 15 dan Bab 11 → URL memuat `from=tur-N`/`focus`, entitas yang sama muncul, **Kembali ke tur** melanjutkan bab N; What-If Kelas A tetap non-mutatif; **isolasi**: tindakan pengunjung di modul sebelum tur tidak berubah setelah tur (hitungan audit & jam sama); `P F B R` + Catatan `BroadcastChannel` 2 arah; pointerdown di panggung → jeda + `Lanjutkan tur`; Ringkasan: 6 angka `> 0` dan = `tourSummary`; `window.print` (di-*stub*) dipanggil dengan kertas berisi angka yang sama.
- **Commit:** `feat(n19-5): ambil alih dan resume, presenter, konstelasi, dan ringkasan penutup`

### `N19-6` — Regresi Penuh, Determinisme, & Pembaruan `PROGRESS.md` ⛔
- **Verifikasi:** `npm.cmd run verify` (`check:static` + seluruh `test:unit` + `build` + seluruh `test:e2e`) **exit code 0**. Putar otomatis `/tur?e2e=1&rate=8` 1→20→Ringkasan pada **1440×900 dan 390×844**: **20/20 bab `done`, `fallbacks === 0`, 0 console/page error, tanpa internet**; **dua putaran menghasilkan sidik jejak identik**; sidik jejak tetap `95b4a7c1…e4e920`; total durasi 1× tercetak dan dalam anggaran G12; `no-dead-buttons.spec.ts` tetap 0 tombol/tautan mati (tambahkan `/tur/[bab]` dan pembuka); `audit:tour` 0 kait hilang. Bila `@axe-core/playwright` dipasang (devDependency murni JS, catat di `DEVIATIONS.md`), jalankan pada pembuka, satu bab (desktop+ponsel), dan Ringkasan: 0 pelanggaran serius/kritis.
- **Perbarui** `PROGRESS.md` (seksi Fase N19, hash commit, jumlah tes), `docs/NASKAH-PRESENTER.md`, dan `docs/USER_MANUAL.md` agar cocok dengan narasi/kontrol baru.
- **Commit:** `feat(n19-6): regresi penuh tur 20 bab gaya GAMADA dan pembaruan PROGRESS`
- **Gerbang ⛔:** berhenti, laporkan hasil nyata (jumlah tes, durasi total, sidik jejak, hasil `audit:tour`), lalu minta pengguna membuka Chat Baru untuk Fase N20.

## 5. Kriteria Terima Final Fase N19

1. Pembuka sinematik, 20 poster bab, laci bab aksesibel, pemutar 38/62 + bottom sheet, progres 20 segmen, kontrol/pintasan, presenter, Ambil alih/Kembali, dan Ringkasan setara GAMADA berfungsi di desktop, tablet, dan ponsel 360–430 px tanpa scroll horizontal.
2. Narasi 20 bab ≤ 60 kata, seluruh angka dari `facts.ts` dan **identik** di narasi/layar/SITREP/PDF; baris tanpa fakta ditahan; TTS dan subtitel satu sumber teks; benang cerita + **Jejak Data** nyata dari audit/peristiwa dunia.
3. Autoplay 1→20→Ringkasan lulus dengan `fallbacks === 0`, 0 error konsol, tanpa internet; dua putaran → sidik jejak identik byte; total 1× dalam 7–10 menit.
4. Tur tetap hanya aktif di Mode Simulasi; status Internal MDMC vs Resmi, Aturan Domain, dan larangan nama/nomor nyata tidak berubah.
5. Seluruh tes lama (`233` unit + `36` E2E) dan tes baru N19 lulus 100% lewat `npm.cmd run verify`.
