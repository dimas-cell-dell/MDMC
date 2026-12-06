# PROMPT FASE N13: Mesin Filter Berita Anti-False Positive & Siklus Hidup Cross-Check Sumber Trusted

> **PANDUAN EKSEKUSI AGEN (ANTIGRAVITY IDE — WINDOWS):**
> - Baca `AGENTS.md` dan `PROGRESS.md` terlebih dahulu sebelum mengubah kode.
> - Patuhi seluruh konstitusi di `AGENTS.md`: pagar teknis Windows (dilarang perintah shell Linux seperti `rm -rf`, `grep`, `export`; wajib `npm scripts`, `cross-env`, `path.join`, driver `@libsql/client`), disiplin **TDD** (`RED -> GREEN -> REFACTOR`), **Verification Before Completion**, serta 10 aturan domain mutlak MDMC.
> - **Zero Regression:** Seluruh rute, mesin simulasi 7 Desember DIY (`seed=2026`), Tur 20 Bab, 12 Profil Bencana (`N12`), Peta Radar (`RUX`), dan Legenda Peta **wajib tetap lulus 100%**.
> - Kerjakan berurutan dari kartu **`N13-1`** sampai **`N13-4`**. Setiap kartu ditutup dengan tes lulus (`0 failed`) dan 1 `git commit`.

---

## 1. Latar Belakang Masalah & Tujuan Fase N13

Pada Mode Pantau Live sebelumnya, agregator berita masih menggunakan pencocokan kata kunci mentah sehingga berita non-kejadian—seperti kliping BPK Perwakilan DIY berjudul *"Atasi Kekeringan dan Karhutla, BPBD Kulon Progo Gunakan Rp100 Juta"* (terbit 11 November 2026)—lolos dan tampil sebagai pin bencana aktif di peta.

Fase N13 membangun **Mesin Validasi & Siklus Hidup Insiden Live (*Live Incident Filter & Lifecycle Engine*)** dengan tiga prinsip utama:
1. **Saringan Semantik Berbasis Skor (Anti-*False Positive*):** Memisahkan *Hard Reject* (metafora, simulasi/seremonial, arsip/kliping, domain non-operasional), *Soft Penalty* (anggaran, rapat, kajian), *Event Verbs*, *Impact Cues*, *Hazard-Specific Cues* (untuk 12 jenis bencana Indonesia), dan *Resolution Cues*.
2. **Jangan Langsung Hapus Berita Melewati Batas Segar — Lakukan *Cross-Check* ke Sumber *Trusted*:** Bencana berkepanjangan (seperti kekeringan, erupsi, karhutla, atau banjir berhari-hari) tidak boleh hilang begitu saja hanya karena berita awalnya berumur >48 jam. Sistem memeriksa ulang status aktifnya ke sumber *trusted* (BMKG, USGS, MAGMA/BPPTKG, BPBD/BNPB, ADINet/ReliefWeb, PetaBencana, SiPongi+/FIRMS, dan Posko/Relawan MDMC).
3. **Empat Status Siklus Hidup yang Transparan di UI:** Memisahkan secara tegas `AKTIF_TERKONFIRMASI` (pin utama peta), `PEMANTAUAN_LANJUTAN` (layer opsional pantauan), `SELESAI_ARSIP` (tab riwayat/arsip), dan `DITOLAK_NON_KEJADIAN` (log audit saringan yang bisa ditinjau operator).

---

## 2. Kamus Saringan Berita (`src/lib/live/newsFilterLexicon.ts`)

Buat modul kamus terpusat yang ternormalisasi (*lowercase*, tanpa tanda baca berlebih, mendukung pencocokan frasa utuh/batas kata):

### 2.1 *Hard Reject* (Langsung ditolak → `DITOLAK_NON_KEJADIAN`)
- **Metafora & Non-Bencana:**
  `banjir promo`, `banjir diskon`, `banjir orderan`, `banjir pesanan`, `banjir gol`, `banjir pujian`, `banjir hujatan`, `banjir kritikan`, `banjir air mata`, `banjir darah`, `gempa politik`, `tsunami politik`, `tsunami trofi`, `badai cedera`, `badai phk`, `badai kritik`, `kebakaran jenggot`, `api semangat`, `gunung utang`, `longsor harga`, `kekeringan ide`, `kekeringan gol`.
- **Simulasi, Latihan, & Seremonial:**
  `simulasi bencana`, `gladi`, `gladi bersih`, `gladi lapang`, `apel siaga`, `apel gelar pasukan`, `latihan gabungan`, `pelatihan relawan`, `workshop`, `seminar`, `webinar`, `bimtek`, `fgd`, `diklat`, `sosialisasi kebencanaan`, `penyuluhan`, `jambore`, `lomba`, `destana` *(khusus `destana`, tolak hanya jika tidak ada satupun Event Verb / Impact Cue)*.
- **Arsip, Kliping, & Kilas Balik:**
  `dari media`, `kliping`, `mengenang`, `peringatan tahunan`, `setahun lalu`, `dua tahun lalu`, `kilas balik`, `napak tilas`, `sejarah bencana`, `dokumenter`, `arsip berita`, `hasil pemeriksaan`, `lhp bpk`, `rekapitulasi tahunan`, `statistik tahun`.
- **Blacklist Domain Non-Operasional (`BLOCKED_DOMAINS`):**
  `bpk.go.id`, `ppid.`, `tokopedia.com`, `shopee.co.id`, `blibli.com`, `bolasport.com`, `bola.net`, `detik.com/sport`, `kompas.com/bola`.

### 2.2 *Soft Penalty* (Penalti skor kuat: `-3` per kecocokan; hanya bisa lolos jika bukti *Event Verbs* & *Impact Cues* sangat kuat)
- **Anggaran & Birokrasi:**
  `anggaran`, `dianggarkan`, `alokasi dana`, `pagu`, `apbd`, `apbn`, `btt`, `belanja tidak terduga`, `dpa`, `realisasi anggaran`, `memperkirakan kebutuhan`, `gunakan rp`, `rp`, `juta`, `miliar`, `triliun`, `tender`, `lelang`, `pengadaan`, `klaim asuransi`, `audit`.
- **Rapat, Kajian, & Kebijakan:**
  `rapat koordinasi`, `rakor`, `audiensi`, `kunjungan kerja`, `kunker`, `reses`, `perda`, `perbup`, `pergub`, `draf`, `rencana aksi`, `kajian`, `studi`, `penelitian`, `skripsi`, `tesis`, `jurnal`, `opini`, `tajuk`, `editorial`, `kolom`.
- **Politik & Rehabilitasi Lama:**
  `apresiasi`, `sindir`, `desak`, `soroti`, `kampanye`, `pilkada`, `pemilu`, `pelantikan`, `sertijab`, `rekonstruksi selesai`, `peresmian jembatan`, `serah terima huntap`, `renovasi rampung`.

### 2.3 *Event Verbs* (Skor `+3` per kecocokan — indikator kejadian aktif)
`melanda`, `menerjang`, `menghantam`, `mengguyur`, `mengguncang`, `menggetarkan`, `merendam`, `menggenangi`, `membanjiri`, `meluap`, `jebol`, `ambrol`, `amblas`, `longsor`, `runtuh`, `roboh`, `ambruk`, `tumbang`, `tersapu`, `hanyut`, `terbakar`, `melahap`, `membakar`, `meletus`, `erupsi`, `menyemburkan`, `memuntahkan`, `menggugurkan`, `meluncur`, `mengering`, `menyusut`, `menutup akses`, `memutus jalur`, `mengisolasi`, `melumpuhkan`.

### 2.4 *Impact Cues* (Skor `+3` per kecocokan — indikator dampak manusia, fisik, & darurat)
- **Korban & Pengungsian:** `mengungsi`, `pengungsi`, `dievakuasi`, `evakuasi`, `terdampak`, `korban jiwa`, `meninggal dunia`, `tewas`, `luka-luka`, `luka berat`, `luka ringan`, `dinyatakan hilang`, `tertimbun`, `terjebak`, `terseret arus`, `terisolir`, `terisolasi`, `kk terdampak`, `jiwa terdampak`, `dilarikan ke rs`, `sesak napas`, `ispa`, `krisis air bersih`, `antre air bersih`, `droping air bersih`.
- **Kerusakan Fisik & Akses:** `rumah rusak`, `rusak berat`, `rusak sedang`, `rusak ringan`, `atap terbang`, `genteng beterbangan`, `jembatan putus`, `jalan terputus`, `jalan amblas`, `tanggul jebol`, `talud longsor`, `tebing longsor`, `pohon tumbang`, `tiang listrik roboh`, `listrik padam`, `sawah terendam`, `hektare terbakar`, `ketinggian air`, `setinggi lutut`, `setinggi pinggang`, `setinggi dada`, `menenggelamkan`.
- **Operasi Darurat:** `tanggap darurat`, `siaga darurat`, `posko darurat`, `dapur umum didirikan`, `tim sar diterjunkan`, `operasi sar`, `pencarian korban`, `trc bpbd di lokasi`, `relawan dikerahkan`.

### 2.5 *Hazard-Specific Cues* (Skor `+2` per kecocokan)
- **Gempa / Tsunami / Likuifaksi:** `magnitudo`, `skala mmi`, `dirasakan di`, `gempa susulan`, `episenter`, `peringatan tsunami`, `gelombang naik`, `air laut surut`, `tanah bergerak`, `tanah ambles`, `keluar lumpur`, `likuifaksi`.
- **Gunung Api / Lahar Dingin:** `awan panas guguran`, `apg`, `kolom abu`, `hujan abu`, `lava pijar`, `lontaran pijar`, `guguran lava`, `banjir lahar dingin`, `lahar hujan`, `material vulkanik`, `jembatan tertimbun pasir`, `status awas`, `status siaga level`.
- **Banjir / Bandang / Rob:** `debit air naik`, `tma`, `pintu air siaga`, `banjir kiriman`, `air bah`, `lumpur dan kayu`, `pasang maksimum`, `gelombang pasang`, `abrasi menggerus`.
- **Cuaca Ekstrem / Gelombang:** `angin puting beliung`, `angin kencang`, `hujan es`, `hujan deras disertai angin`, `bibit siklon`, `gelombang tinggi`, `perahu karam`.
- **Karhutla / Kekeringan:** `titik panas`, `hotspot`, `kabut asap`, `jarak pandang menurun`, `kualitas udara berbahaya`, `water bombing`, `pemadaman api`, `sumur mengering`, `embung kering`, `gagal panen`, `puso`, `tangki air bersih`.

### 2.6 *Resolution Cues* (Penanda Bencana Sudah Selesai)
`banjir surut`, `air mulai surut`, `sudah surut`, `api berhasil dipadamkan`, `sudah padam`, `kebakaran padam`, `operasi sar ditutup`, `pencarian dihentikan`, `pengungsi kembali ke rumah`, `kembali ke rumah masing-masing`, `akses jalan kembali normal`, `jalur kembali dibuka`, `status tanggap darurat dicabut`, `masa tanggap darurat berakhir`, `kondisi kembali kondusif`.

### 2.7 Rumus Keputusan Saringan (`src/lib/live/newsFilterEngine.ts`)
Fungsi `evaluateNewsRelevance(item)` mengembalikan `{ accepted, score, reason, matchedHardRejects, matchedSoftPenalties, matchedEventVerbs, matchedImpactCues, matchedResolutionCues }`:
1. Jika domain masuk `BLOCKED_DOMAINS` atau ada minimal 1 kecocokan `Hard Reject` → **`accepted = false`** (`DITOLAK_NON_KEJADIAN`).
2. Untuk sumber berita media (bukan API sensor resmi BMKG/USGS):
   - **Wajib** memiliki minimal 1 `Event Verb` **ATAU** minimal 1 `Impact Cue` (kecuali ada kecocokan `Hazard-Specific Cue` + `Operasi Darurat`). Jika 0 → **`accepted = false`**.
   - Hitung `score = (eventVerbs * 3) + (impactCues * 3) + (hazardCues * 2) - (softPenalties * 3)`.
   - Jika `score < 2` → **`accepted = false`** (`DITOLAK_NON_KEJADIAN`).
3. Jika `matchedResolutionCues.length > 0` dan tidak ada sinyal eskalasi baru → tandai `hasResolutionSignal = true` (diteruskan ke mesin siklus hidup untuk memindahkan kejadian terkait ke `SELESAI_ARSIP`).
4. *(Opsional AI Copilot)* Jika `GEMINI_API_KEY` aktif dan item berada di zona abu-abu (`score` antara `1`–`3`), sediakan fungsi opsional `classifyAmbiguousNewsWithAI()` untuk mengklasifikasikan `KEJADIAN_AKTIF | PERINGATAN_DINI | NON_KEJADIAN` dengan fallback deterministik penuh saat luring.

---

## 3. Mesin Siklus Hidup & *Cross-Check* Sumber *Trusted* (`src/lib/live/lifecycleEngine.ts`)

**Aturan Utama:** Berita yang melewati batas segar **TIDAK BOLEH langsung dihapus**, melainkan di-*cross-check* terhadap sumber *trusted* sesuai jenis bencananya.

### 3.1 Jendela Segar Awal (*Freshness Window*) berdasarkan Karakter Onset
- **Rapid-onset (`48 jam`):** `cuaca_ekstrem`, `gelombang_ekstrem`, `gempa` (M < 5,5 tanpa laporan kerusakan berat).
- **Medium-onset (`72 jam`):** `banjir`, `banjir_bandang`, `longsor`, `lahar_dingin`, `gempa` (M ≥ 5,5 atau merusak), `tsunami`, `likuifaksi`.
- **Slow-onset (`14 hari` / 336 jam):** `kekeringan`, `karhutla`, `erupsi`.

### 3.2 Tabel *Cross-Check* Sumber *Trusted* (`crossCheckIncidentStatus`)
Ketika umur berita melewati `freshnessWindowHours`, statusnya masuk tahap `PERLU_CROSSCHECK` lalu sistem mengecek kumpulan sinyal *trusted* yang sudah ditarik pada siklus agregasi yang sama (`TrustedSignalsSnapshot`):
- **Gempa / Tsunami / Likuifaksi:** Cek BMKG (`autogempa`/`gempadirasakan`), USGS, ADINet/ReliefWeb, & Posko/Relawan MDMC. Aktif jika ada gempa susulan ≤ 48 jam di radius 100 km **atau** laporan tanggap darurat aktif ≤ 72 jam.
- **Erupsi / Lahar Dingin:** Cek PVMBG/MAGMA/BPPTKG (status ≥ Level III atau VAR/VONA ≤ 72 jam), BMKG Nowcast hujan lebat di hulu, & Posko MDMC.
- **Banjir / Bandang / Longsor / Cuaca Ekstrem / Gelombang:** Cek BMKG Nowcast CAP di provinsi/kabupaten sama, berita lanjutan media *trusted* (ANTARA/CNN/BPBD) ≤ 72 jam tanpa *Resolution Cues*, & Laporan Relawan/Posko MDMC.
- **Karhutla:** Cek data *hotspot* (SiPongi+/NASA FIRMS jika tersedia) atau rilis BPBD/ANTARA ≤ 72 jam tanpa *Resolution Cues*.
- **Kekeringan:** Cek status Siaga/Tanggap Darurat BPBD/BMKG atau laporan distribusi air bersih relawan/BPBD ≤ 14 hari.
- **Semua Bencana (Jalur Internal MDMC):** Jika terdapat Poskor/Posyan aktif atau laporan relawan terverifikasi di DB untuk kabupaten & jenis bencana tersebut → **selalu dipertahankan sebagai `AKTIF_TERKONFIRMASI`**.

### 3.3 Empat Status Akhir (`lifecycleStatus`)
Setiap item keluaran `/api/v1/live/incidents` wajib menyertakan:
- `lifecycleStatus`: `'AKTIF_TERKONFIRMASI' | 'PEMANTAUAN_LANJUTAN' | 'SELESAI_ARSIP' | 'DITOLAK_NON_KEJADIAN'`
- `crossCheckMeta`: `{ checkedAt: string, checkedSources: string[], result: 'CONFIRMED_ACTIVE' | 'RESOLVED' | 'UNCONFIRMED_STALE' | 'WITHIN_FRESHNESS', summary: string }`

Aturan transisi:
1. Lolos filter & masih dalam jendela segar (tanpa *Resolution Cues*) → **`AKTIF_TERKONFIRMASI`**.
2. Melewati jendela segar, hasil *cross-check* menemukan ≥ 1 sumber *trusted* masih aktif (dan tanpa *Resolution Cues*) → **`AKTIF_TERKONFIRMASI`** (dengan keterangan *"Terkonfirmasi aktif lewat cross-check [nama sumber]"*).
3. Ada *Resolution Cues* dari sumber *trusted* (mis. *"banjir surut"*, *"api padam"*, *"tanggap darurat dicabut"*) **ATAU** melewati `2 × freshnessWindow` dengan hasil *cross-check* negatif di semua sumber *trusted* → **`SELESAI_ARSIP`**.
4. Melewati jendela segar, belum ada *Resolution Cues*, tetapi belum ada sinyal sensor/berita lanjutan baru → **`PEMANTAUAN_LANJUTAN`** (menunggu konfirmasi relawan/koordinator, tidak langsung dihapus).
5. Gagal filter *Hard Reject* / skor negatif → **`DITOLAK_NON_KEJADIAN`** (tidak tampil di peta, disimpan di daftar audit saringan `/api/v1/live/incidents?includeAudit=1`).

---

## 4. Pembaruan UI Peta Radar & Panel Audit Saringan (Mode Live)

1. **Peta Radar Beranda (`/`) — Mode Live:**
   - Default hanya menampilkan pin **`AKTIF_TERKONFIRMASI`** di peta agar peta bersih dan 100% mencerminkan bencana yang benar-benar aktif.
   - Tambahkan toggle kontrol ringkas di panel filter kiri atas:
     - `Pemantauan Lanjutan (n)` — menampilkan pin berwarna abu-biru redup untuk kejadian yang menunggu konfirmasi penutupan.
     - `Riwayat / Selesai (n)` — membuka daftar/tab arsip kejadian yang sudah surut/padam/dicabut.
     - `Log Saringan (n ditolak)` — membuka drawer/modal transparan yang memperlihatkan berita yang ditolak sistem (mis. berita anggaran/kliping) lengkap dengan alasan skornya (`matchedHardRejects` / `matchedSoftPenalties`), agar pimpinan yakin sistem tidak menyembunyikan data secara buta.
2. **Command Drawer (Tab 1 — Dampak & Sumber):**
   - Tampilkan lencana status siklus hidup (`Aktif Terkonfirmasi` / `Pemantauan Lanjutan` / `Selesai`), hasil `crossCheckMeta.summary`, serta tombol aksi koordinator: **"Konfirmasi Masih Aktif"** atau **"Tandai Selesai / Surut"**.

---

## 5. Kartu Kerja Eksekusi (`N13-1` s.d. `N13-4`)

### `N13-1` — Kamus Saringan 2-Tingkat & Mesin Evaluasi Relevansi (`newsFilterLexicon.ts`, `newsFilterEngine.ts`)
- **Implementasi:** Bangun seluruh kamus §2.1–§2.6 dan fungsi `evaluateNewsRelevance()` beserta dukungan opsional `classifyAmbiguousNewsWithAI()`.
- **Tes Wajib (`npm run test:unit` — `tests/unit/news-filter.test.ts`):**
  - **Tes Regresi Kasus Nyata BPK Kulon Progo:** Artikel *"Atasi Kekeringan dan Karhutla, BPBD Kulon Progo Gunakan Rp100 Juta"* dari `bpk.go.id` (rubrik *Dari Media*, 11 Nov 2026) **WAJIB ditolak** (`accepted === false`, status `DITOLAK_NON_KEJADIAN`).
  - Metafora (*"Banjir promo 12.12 di Yogyakarta"*, *"Gempa politik jelang pilkada"*) → ditolak.
  - Seremonial (*"BPBD Sleman gelar apel siaga dan simulasi bencana Merapi"*) → ditolak.
  - Berita bencana nyata (*"Banjir melanda 5 kalurahan di Bantul, 420 warga mengungsi dan jembatan putus"*) → **lolos** (`accepted === true`, skor tinggi).
  - Berita bencana nyata yang juga menyebut bantuan dana di paragraf kedua (*"Longsor menerjang Samigaluh, 12 rumah rusak berat; Pemkab salurkan dana Rp50 juta"*) → **tetap lolos** karena *Event Verbs* & *Impact Cues* mengalahkan *Soft Penalty*.
  - Berita penutupan (*"Banjir di Imogiri sudah surut, pengungsi kembali ke rumah masing-masing"*) → terdeteksi `hasResolutionSignal === true`.
- **Commit:** `feat(n13-1): 2-tier negative keywords, event/impact/resolution lexicon, and news relevance engine`

### `N13-2` — Mesin Siklus Hidup & *Cross-Check* Sumber *Trusted* (`lifecycleEngine.ts`)
- **Implementasi:** Bangun `lifecycleEngine.ts` dengan jendela segar per onset (`48 jam`, `72 jam`, `14 hari`), mekanisme `crossCheckIncidentStatus()` ke sumber *trusted* (BMKG, USGS, MAGMA/BPPTKG, ADINet/ReliefWeb, media *trusted*, & Posko/Relawan MDMC), serta 4 status akhir.
- **Tes Wajib (`npm run test:unit` — `tests/unit/lifecycle-crosscheck.test.ts`):**
  - Berita banjir berumur 4 hari (>72 jam) **tidak langsung dihapus**; jika *cross-check* menemukan BMKG Nowcast aktif atau Posko MDMC aktif di kabupaten yang sama → status tetap `AKTIF_TERKONFIRMASI`.
  - Berita banjir berumur 4 hari tanpa sinyal baru dan tanpa *Resolution Cues* → masuk `PEMANTAUAN_LANJUTAN`.
  - Berita kekeringan berumur 5 hari di Gunungkidul (jendela *slow-onset* 14 hari) → tetap `AKTIF_TERKONFIRMASI`.
  - Kejadian yang menerima *Resolution Cues* dari sumber *trusted* (*"tanggap darurat dicabut"* / *"banjir surut"*) → berpindah ke `SELESAI_ARSIP`.
- **Commit:** `feat(n13-2): incident lifecycle engine with trusted-source cross-check`

### `N13-3` — Integrasi ke `/api/v1/live/incidents` & UI Peta Radar + Log Saringan ⛔
- **Implementasi:**
  - Integrasikan `newsFilterEngine` dan `lifecycleEngine` ke `GET /api/v1/live/incidents` (termasuk parameter `?includeAudit=1` dan endpoint override koordinator `PATCH /api/v1/live/incidents/[id]/status`).
  - Perbarui UI Peta Radar Beranda (Mode Live): default hanya pin `AKTIF_TERKONFIRMASI`, tambahkan toggle `Pemantauan Lanjutan`, tab `Riwayat / Selesai`, dan modal `Log Saringan (ditolak)` lengkap dengan alasan skor.
  - Perbarui Command Drawer Tab 1 dengan ringkasan `crossCheckMeta` dan tombol aksi koordinator (`Konfirmasi Masih Aktif` / `Tandai Selesai`).
- **Verifikasi:** Jalankan `npm run test:unit`, `npm run check:static`, dan `npm run build` hingga exit code `0`.
- **Commit:** `feat(n13-3): integrate lifecycle filtering into live API and radar audit UI`
- **Gerbang ⛔:** Berhenti dan laporkan jika menjalankan bertahap, atau lanjut ke `N13-4`.

### `N13-4` — Pengujian E2E Playwright, Regresi Penuh, & Update `PROGRESS.md`
- **Implementasi & Tes Playwright (`tests/e2e/n13-news-filter-lifecycle.spec.ts`):**
  1. Buka `/` pada Mode Live, pastikan pin yang tampil di peta hanya berstatus `AKTIF_TERKONFIRMASI` dan tidak ada berita anggaran/kliping BPK yang tampil sebagai pin aktif.
  2. Klik tombol `Log Saringan`, pastikan panel audit terbuka dan menampilkan alasan penolakan secara transparan.
  3. Uji toggle `Pemantauan Lanjutan` dan aksi koordinator di Command Drawer tanpa console error.
- **Regresi Penuh:** Jalankan `npm run verify` (`check:static` + `test:unit` + `build` + seluruh `test:e2e` termasuk Tur 20 Bab, RUX, N12, dan MapLegend) hingga **exit code 0**.
- **Perbarui `PROGRESS.md`:** Tambahkan seksi `Fase N13 (Filter Berita Anti-False Positive & Cross-Check Trusted)` dengan centang `N13-1`–`N13-4`, hash commit, dan total tes lulus.
- **Commit:** `feat(n13-4): e2e verification for news filter lifecycle and progress update`

---

## 6. Kriteria Terima Final Fase N13

1. Berita kliping anggaran/seremonial/metafora (termasuk kasus nyata BPK Kulon Progo Rp100 juta) **100% ditolak** dari pin aktif peta dan tercatat rapi di `Log Saringan`.
2. Berita bencana nyata yang juga menyebut nominal bantuan tetap lolos selama memiliki *Event Verbs* dan *Impact Cues* yang kuat.
3. Berita yang melewati jendela segar (`48 jam` / `72 jam` / `14 hari`) tidak langsung dihapus, melainkan di-*cross-check* ke sumber *trusted* (BMKG, USGS, MAGMA/BPPTKG, BPBD/BNPB, ADINet/ReliefWeb, media *trusted*, dan Posko MDMC) untuk menentukan status `AKTIF_TERKONFIRMASI`, `PEMANTAUAN_LANJUTAN`, atau `SELESAI_ARSIP`.
4. Operator/koordinator dapat meninjau `Log Saringan` maupun mengubah status kejadian di Command Drawer secara transparan.
5. Seluruh tes lama dan tes baru lulus 100% melalui `npm run verify`.