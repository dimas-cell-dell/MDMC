# Naskah Presenter: "Satu Hari di MDMC DIY" (MDIS)

**Audiens:** Pimpinan MDMC PP (Lembaga Resiliensi Bencana PP Muhammadiyah).  
**Durasi Total:** 30 menit — Pembukaan Live (2 menit), Tur Simulasi 20 Bab (8–10 menit), Tanya Jawab & What-If Kelas A (13 menit), Permintaan Persetujuan Pilot & Peta Jalan Nasional (5 menit).  
**Tujuan Presentasi:**
1. Validasi konsep integrasi pemantauan bencana, kalkulasi kebutuhan otomatis, pengerahan bantuan tercepat (QRD), dan tata kelola persyarikatan.
2. Persetujuan **pilot 3 bulan di MDMC Wilayah DIY** sebagai *Region Pack* percontohan.
3. Persetujuan arah pengembangan tahap lanjut menuju **38 PWM di seluruh Indonesia**.

---

## Persiapan Teknis (15 Menit Sebelum Presentasi)

1. Buka terminal di folder proyek MDIS, jalankan `npm run db:reset` lalu `npm run dev`.
2. Buka browser ke `http://localhost:3000`. Pastikan sakelar di bilah atas dimulai di **Mode Pantau Live** (untuk menunjukkan peta Indonesia + feed resmi BMKG).
3. Buka tab kedua ke `http://localhost:3000/tur`, klik **Presenter (P)** untuk memunculkan jendela `Notes.tsx` di layar kedua (tersinkronisasi via `BroadcastChannel`). Mode presenter menyempitkan kolom narasi menjadi sekitar 30% (panggung 70%), meminta layar penuh, dan menyembunyikan kursor setelah 2 detik diam (gerakkan mouse untuk memunculkannya lagi). Membuka `/tur?present=1` hanya memilih tata letak 30/70 dan perilaku kursor itu; jendela Catatan dan layar penuh tetap dibuka dengan menekan **P** (peramban hanya mengizinkannya lewat tindakan pengguna).
4. Resolusi layar ideal `1920×1080`, kecepatan tur `1×`.
5. **Uji luring:** Jika Wi-Fi ruang rapat bermasalah, Mode Pantau Live tetap menampilkan *Cache Luring* tanpa error, dan seluruh Tur 20 Bab berjalan 100% lokal di laptop.

---

## Pembukaan: Mode Pantau Live & Peta Nasional (2 Menit)

- **Tunjukkan:** Halaman awal **Mode Pantau Live** (peta Indonesia, feed resmi gempa BMKG di kolom "Status Resmi", serta sorotan *Region Pack* DIY).
- **Katakan:**
  > "Assalamu'alaikum warahmatullahi wabarakatuh. Yang Bapak/Ibu lihat saat ini adalah **MDIS — MDMC Disaster Intelligence System**. Di halaman depan, sistem berjalan dalam **Mode Pantau Live** yang menarik data resmi publik BMKG untuk seluruh Indonesia. Kami merancang arsitekturnya secara modular per wilayah (*Region Pack*): DIY kami siapkan sebagai percontohan pertama yang kelak bisa direplikasi ke 38 PWM.
  >
  > Sekarang, saya akan beralih ke **Mode Simulasi** untuk menjalankan satu hari penuh respons MDMC di DIY—dari hujan pagi di lereng Merapi, lahar dingin, banjir Opak, sampai gempa malam hari. Seluruh angka di simulasi ini adalah data **SIMULASI**, tetapi seluruh alur keputusan mengikuti **Pedoman Penanganan Darurat Bencana 2019** dan **aturan persyarikatan**. Prinsip utama kami: sistem tidak mengambil keputusan; sistem menyiapkan angka, rute tercepat, dan dasar aturannya—pimpinan yang memutuskan."

- **Aksi:** Klik sakelar **Mode Simulasi DIY** → buka `/tur` → tekan **Mulai dari Awal**.

---

## Naskah Per Bab (20 Bab + Ringkasan)

Format setiap bab: **Katakan** (naskah lisan), **Tunjukkan** (elemen yang disorot), **Pesan Kunci** (poin yang harus ditangkap Pimpinan MDMC PP).

### Bab 1 · 05.30 — Hujan lebat di lereng Merapi
- **Peran:** `operator_diy` · **Layar:** Peta DIY + Siaga
- **Katakan:** "Pukul setengah enam pagi, hujan di lereng selatan Merapi mulai naik. MDIS memantau wilayah DIY sampai tingkat kalurahan dengan geometri sungai nyata, termasuk Kali Gendol dan Kali Boyong."
- **Tunjukkan:** Peta poligon wilayah DIY, alur Kali Gendol & Kali Boyong, serta lencana `SIMULASI`.
- **Pesan Kunci:** Wilayah dan sungainya nyata, sedangkan angka sensor diberi label `SIMULASI` secara jujur.

### Bab 2 · 05.50 — Tingkat Siaga MDMC naik
- **Peran:** `ketua_mdmc_diy` · **Layar:** `/siaga`
- **Katakan:** "Pola tingkat kewaspadaannya mengadopsi standar warna Perban BMKG No. 9/2022: Waspada kuning, Siaga oranye, Awas merah—lengkap dengan rekomendasi aksi siaga dari Pedoman halaman 4. Namun perhatikan: ini adalah **Tingkat Siaga Internal MDMC**. Kolom **Status Resmi BMKG/BPBD** terpisah dan tetap kosong sampai pemerintah mengumumkan."
- **Tunjukkan:** Sleman berwarna oranye (Siaga), Bantul kuning (Waspada), panel *"Mengapa?"*, dan kolom *Status Resmi* yang terpisah.
- **Pesan Kunci:** MDIS tidak pernah mencampur atau mengklaim diri sebagai status resmi pemerintah.

### Bab 3 · 06.05 — Aturan disahkan, Pusat mengabari Wilayah
- **Peran:** `admin_pusat` → `operator_pusat` · **Layar:** `/aturan` → `/jalur`
- **Katakan:** "Di Pustaka Aturan, sistem memuat aturan dari Pedoman 2019, AD/ART, Qaidah UPP, dan SK PP 264/2012—semuanya berstatus **USULAN** dan wajib lolos verifikasi kutipan sebelum bisa disahkan pimpinan. Setelah disahkan secara demo di panggung, Meja Tanggap Darurat MDMC PP mengirim **koordinasi peringatan** ke MDMC PWM DIY."
- **Tunjukkan:** Halaman `/aturan` (kutipan pasal & tombol *"Sahkan (demo)"*), lalu halaman `/jalur` kolom kiri (*Koordinasi MDMC*).
- **Pesan Kunci:** AI/sistem tidak mengarang kewenangan; kiriman MDMC PP ke MDMC PWM adalah koordinasi, bukan perintah.

### Bab 4 · 06.20 — Instruksi siaga lewat jalur pimpinan
- **Peran:** `pimpinan_pwm` · **Layar:** `/jalur`
- **Katakan:** "Sesuai Qaidah UPP Pasal 7 dan SK PP 264/2012, lembaga tidak menerbitkan instruksi. Jika ada yang mencoba menerbitkan instruksi atas nama MDMC, sistem otomatis menolaknya. Karena itu instruksi siaga ke cabang dan ranting diterbitkan oleh **PWM**, diteruskan **PDM**, lalu **PCM**, sampai **PRM**."
- **Tunjukkan:** Kolom kanan (*Instruksi Pimpinan*) dan rincian jumlah penerima PDM → PCM → PRM.
- **Pesan Kunci:** Sistem menjaga disiplin garis persyarikatan, bukan mengambil jalan pintas.

### Bab 5 · 06.51 — Ranting bersiap, satu belum menjawab
- **Peran:** `prm_glagaharjo` · **Layar:** `/jalur`
- **Katakan:** "Ranting mulai menyiapkan sekolah dan masjid Muhammadiyah sebagai titik evakuasi. Setelah melewati tenggat 30 menit, ada satu ranting yang belum memberi tanda terima—sistem otomatis menandainya merah dan mengirimkan eskalasi ke PCM induknya."
- **Tunjukkan:** Status tanda terima per unit dan penanda merah eskalasi.
- **Pesan Kunci:** Tidak ada cabang atau ranting yang terlewat diam-diam di masa kritis.

### Bab 6 · 08.10 — Lahar dingin menerjang
- **Peran:** `relawan_sleman` → `koordinator_sleman` · **Layar:** `/field`
- **Katakan:** "Lahar dingin turun di Kali Gendol dan Kali Boyong. Laporan pertama masuk dari relawan PRM Glagaharjo melalui antarmuka lapangan yang bisa bekerja luring. Begitu diverifikasi koordinator, laporan ini resmi menjadi kejadian dan memicu perhitungan dampak."
- **Tunjukkan:** Formulir laporan lapangan dan tombol *Verifikasi*.
- **Pesan Kunci:** Alur verifikasi berjenjang mencegah data mentah langsung memicu pengerahan salah sasaran.

### Bab 7 · 08.30 — Kaji cepat 3–12 jam
- **Peran:** `operator_sleman` · **Layar:** `/asesmen`
- **Katakan:** "Dalam jendela 3 sampai 12 jam, MDMC PDM Sleman mengisi **Formulir Asesmen MDMC bagian I sampai X**—termasuk bagian VIII tentang kondisi AUM dan warga Muhammadiyah. Begitu dikirim, laporan naik otomatis dari PDM ke PWM hingga MDMC PP sesuai Pedoman halaman 5."
- **Tunjukkan:** Bagian VIII (AUM terdampak) dan jejak *Lapor Naik* (`ReportUp`) hingga tingkat Pusat.
- **Pesan Kunci:** Pimpinan Pusat mendapat visibilitas kaji cepat secara berjenjang dan terstruktur.

### Bab 8 · 09.00 — Berapa yang terdampak
- **Peran:** `operator_sleman` · **Layar:** Dampak
- **Katakan:** "Dari interseksi zona lahar dengan peta penduduk simulasi, sistem memperkirakan luas terdampak, jumlah jiwa, pengungsi, serta kelompok rentan—selalu dalam bentuk rentang ketidakpastian, bukan angka tunggal yang seolah pasti."
- **Tunjukkan:** Kartu angka luas, terdampak, pengungsi, kelompok rentan, dan rentang `±%`.
- **Pesan Kunci:** Transparansi ketidakpastian data untuk mendukung keputusan pimpinan.

### Bab 9 · 09.15 — Kebutuhan: dari angka ke orang
- **Peran:** `operator_sleman` · **Layar:** Kebutuhan (3 tab)
- **Katakan:** "Angka dampak langsung diterjemahkan ke kebutuhan untuk **7 jenis bencana berbeda**. Lahar dingin membutuhkan SAR dan alat berat, sedangkan banjir membutuhkan perahu karet. Semuanya dipetakan ke **10 kompetensi relawan**, **4 SPM**, dan **Fasilitas**—dan unit yang kapasitasnya belum diketahui tidak pernah dihitung sebagai tersedia."
- **Tunjukkan:** Tiga tab (*Kompetensi*, *SPM*, *Fasilitas*), tombol *"Rumus"*, dan catatan kapasitas *unknown*.
- **Pesan Kunci:** Setiap angka kebutuhan dapat diaudit rumusnya dan jujur terhadap kekosongan data.

### Bab 10 · 09.30 — Kelas Respons C, Poskorda dibentuk
- **Peran:** `pimpinan_pdm_sleman` · **Layar:** Kelas Respons
- **Katakan:** "Pedoman membagi skala bencana menjadi Daerah, Wilayah, dan Nasional berdasarkan perbandingan dampak terhadap kemampuan setempat. Di MDIS, skala itu disebut **Kelas C, B, dan A** dengan gaya visual berbeda dari warna Siaga. Karena kapasitas Sleman masih mencukupi, usulannya **Kelas C**—disetujui **PDM Sleman** dengan dasar aturan terlampir, dan draf SK Poskorda otomatis tersusun."
- **Tunjukkan:** Tabel kriteria, rasio kecukupan daerah, `<DasarAturan />`, dan draf SK Poskorda berwatermark `DRAF · SIMULASI`.
- **Pesan Kunci:** Penentuan skala objektif dan langsung menghasilkan dokumen administratif siap tanda tangan.

### Bab 11 · 10.00 — Unit terdekat bergerak
- **Peran:** `operator_sleman` · **Layar:** QRD
- **Katakan:** "Mesin **Quick Response Dispatch** menghitung unit Muhammadiyah terdekat—MDMC, RS PKU, AUM, dan ortom—berdasarkan jarak dan estimasi waktu tempuh dalam hitungan detik. Panel *Mengapa unit ini?* menjelaskan alasannya, lalu draf **Surat Tugas** relawan langsung terbit."
- **Tunjukkan:** Daftar unit terurut waktu tempuh, panel *"Mengapa unit ini?"*, dan draf Surat Tugas.
- **Pesan Kunci:** Bantuan diterjunkan paling cepat dan efisien dengan rekam jejak tugas yang jelas.

### Bab 12 · 10.40 — Hoaks "Merapi erupsi besar"
- **Peran:** `operator_sleman` · **Layar:** Data-Informasi
- **Katakan:** "Pesan berantai hoaks *Merapi erupsi besar* masuk ke grup relawan. Bagian Data-Informasi Poskor mencocokkannya dengan data status gunung simulasi, lalu menerbitkan draf klarifikasi cepat agar kepanikan tidak mengganggu operasi."
- **Tunjukkan:** Panel Data-Informasi dan draf klarifikasi terbit.
- **Pesan Kunci:** Pengendalian informasi di lapangan menjadi bagian dari sistem komando.

### Bab 13 · 11.30 — Posyan dibuka di amal usaha
- **Peran:** `operator_sleman` · **Layar:** `/posko`
- **Katakan:** "Posyan dibuka di amal usaha Muhammadiyah yang terverifikasi berada di luar zona bahaya. Sistem menegakkan dua batas dari Pedoman: satu Posyan maksimal melayani **2 kalurahan**—lebih dari itu ditolak sistem—dan tim psikososial berada di rentang **8 sampai 20 relawan**."
- **Tunjukkan:** Lokasi Posyan di luar poligon bahaya, batas 2 kalurahan, dan ukuran tim psikososial.
- **Pesan Kunci:** Standar layanan Pedoman dijaga langsung oleh validasi sistem.

### Bab 14 · 13.00 — Banjir Opak meluas ke Bantul
- **Peran:** `operator_bantul` · **Layar:** Peta & Dampak
- **Katakan:** "Siang hari, hujan di hulu memicu banjir Kali Opak dan Oyo di Bantul. Kini **dua kabupaten** terdampak secara bersamaan. Sistem otomatis mengevaluasi ulang skala dan mengusulkan kenaikan ke **Kelas B (Skala Wilayah)**."
- **Tunjukkan:** Poligon tambahan di Bantul dan notifikasi usulan kenaikan Kelas B.
- **Pesan Kunci:** Eskalasi skala berjalan dinamis saat situasi lapangan memburuk.

### Bab 15 · 13.20 — Kelas B disahkan PWM, Poskorwil
- **Peran:** `pimpinan_pwm` · **Layar:** Kelas Respons & `/jalur`
- **Katakan:** "Skala Wilayah disetujui oleh **PWM DIY**, dan Poskorwil dibentuk. Pada saat yang sama, sistem mengirim **koordinasi tawaran asistensi ke MDMC PP**—tetap dalam kerangka asistensi, bukan pengambilalihan sepihak."
- **Tunjukkan:** Persetujuan PWM, struktur Poskorwil, dan kiriman koordinasi ke MDMC PP.
- **Pesan Kunci:** Kenaikan kewenangan dari Daerah ke Wilayah hingga koordinasi ke Pusat berjalan mulus.

### Bab 16 · 14.00 — Relawan lintas daerah dan ortom
- **Peran:** `ketua_mdmc_diy` · **Layar:** Relawan
- **Katakan:** "Relawan lintas PDM dan 8 ortom—'Aisyiyah, Pemuda Muhammadiyah/KOKAM, NA, IPM, IMM, HW, dan Tapak Suci—dikerahkan. Sesuai Pedoman halaman 37, sistem menahan status *bertugas* sampai relawan memenuhi tiga syarat: **Surat Tugas**, **cek kesehatan**, dan **orientasi**."
- **Tunjukkan:** Daftar relawan lintas daerah/ortom dan 3 centang syarat bertugas.
- **Pesan Kunci:** Keselamatan dan kesiapan relawan terlindungi sebelum masuk zona bencana.

### Bab 17 · 15.00 — Lazismu dan logistik
- **Peran:** `lazismu_diy` → `logistik_bantul` · **Layar:** `/lazismu`
- **Katakan:** "Sesuai Edaran PP 2013, penghimpunan dana bencana mengalir lewat rekening **Lazismu** (di sini fiktif). Setiap donasi uang dan natura serta distribusinya ke Posyan langsung masuk ke **laporan publik harian** siap cetak, dengan jalur pertanggungjawaban ke pimpinan di atasnya, tembusan LPB dan Lazismu Pusat, serta status audit LPPK."
- **Tunjukkan:** Buku donasi, distribusi ke Posyan, laporan publik harian, dan penanda *"Diaudit LPPK: Belum"*.
- **Pesan Kunci:** Transparansi keuangan *One Muhammadiyah One Response* (OMOR) terjaga sejak hari pertama.

### Bab 18 · 16.30 — Suara warga dan kelompok rentan
- **Peran:** `koordinator_sleman` · **Layar:** `/meal`
- **Katakan:** "Akuntabilitas respons berarti mendengar penyintas. Keluhan warga soal air bersih masuk antrean tindak lanjut MEAL, dan kelompok rentan diprioritaskan dengan rujukan langsung dari **Fikih Kebencanaan**."
- **Tunjukkan:** Antrean umpan balik warga, status tindak lanjut, dan kutipan Fikih Kebencanaan.
- **Pesan Kunci:** Respons berorientasi pada martabat penyintas, bukan sekadar distribusi barang.

### Bab 19 · 19.00 — Rapat harian dan SITREP #1
- **Peran:** `ketua_mdmc_diy` → `pimpinan_pwm` · **Layar:** `/sitrep`
- **Katakan:** "Pedoman mewajibkan rapat koordinasi minimal sekali sehari. Begitu rapat ditutup, sistem otomatis menyusun **SITREP format MDMC bagian A sampai L** beserta **versi WhatsApp ringkas di bawah 1.500 karakter**—seluruh angkanya identik dengan layar—lalu melaporkannya naik ke PWM dan MDMC PP."
- **Tunjukkan:** Pratinjau SITREP A–L, versi WA, dan tombol ekspor DOCX/PDF.
- **Pesan Kunci:** Menghemat jam kerja relawan data-informasi tanpa mengorbankan konsistensi angka.

### Bab 20 · 21.30 — Malam: gempa M5,9 dan sinyal putus
- **Peran:** `operator_diy` · **Layar:** QRD + Mode Sinyal Putus
- **Katakan:** "Malam hari terjadi gempa M5,9 di Bantul. Dalam waktu kurang dari 5 detik, QRD memilih unit terdekat. Ketika jaringan seluler diasumsikan putus, sistem otomatis mengaktifkan **Mode Sinyal Putus** dan menyiapkan naskah siaran radio amatir siap baca."
- **Tunjukkan:** Hasil QRD cepat ($\le 5$ detik) dan panel naskah radio.
- **Pesan Kunci:** Sistem tetap berguna di kondisi darurat paling ekstrem saat internet padam.

### Ringkasan · 22.00 — "Hari ini di MDMC DIY"
- **Layar:** `Summary.tsx`
- **Katakan:** "Ini adalah rekap lengkap satu hari penuh. Enam angka ini—laporan lapangan, warga terdampak, warga mengungsi, koordinasi terkirim, hoaks yang diklarifikasi, dan dana Lazismu—dihitung dari satu dunia simulasi yang sama dengan layar modul, SITREP, dan PDF, berikut sidik jejak (*fingerprint*) yang bisa diverifikasi. Semuanya berlabel simulasi; Kelas Respons yang tampil adalah usulan internal MDMC, bukan status resmi. Silakan coba sendiri modul mana pun, atau bawa pulang ringkasannya sebagai laporan dua halaman."
- **Tunjukkan:** Enam angka hitung-naik, konstelasi 14 modul yang menyala semua, tombol **Bawa pulang ringkasan** (dialog cetak dua halaman) dan **Unduh PDF (2 halaman)** berwatermark DRAF · SIMULASI, daftar **Coba sendiri** (tiap modul terbuka pada keadaan hari tur dengan tombol *Kembali ke Ringkasan*), **Ulangi tur**, dan tautan **Kesiapan Pilot** untuk penutup.

---

## Demonstrasi Opsional: Panel "Bagaimana Jika" (Kelas A — Skala Nasional)

Jika Pimpinan MDMC PP menanyakan bagaimana sistem menangani bencana skala Nasional:
1. Buka panel **Bagaimana Jika (What-If)** pada layar Kelas Respons.
2. Naikkan *faktor dampak* ke `×3` atau centang **Tambah Provinsi Terdampak** (misalnya meluas ke Jawa Tengah).
3. **Katakan:** "Begitu lintas provinsi atau kapasitas wilayah turun di bawah 50%, sistem mengusulkan **Kelas A (Skala Nasional / Poskornas)** dengan penyetuju **PP Muhammadiyah** atas usul **MDMC PP**. Simulasi *what-if* ini berjalan di sandbox memori sehingga tidak mengubah data dunia utama."

---

## Demonstrasi Tambahan: Pascabencana, Latihan, & Uji Pengguna (Fase N22)

Gunakan bila waktu tersisa setelah Tur 20 Bab; semuanya berjalan di Mode Simulasi dan tidak mengubah dunia simulasi utama.
1. **Arsip Pascabencana (`/arsip`):** tutup satu insiden simulasi, isi *After Action Review* (direncanakan, terjadi, kesenjangan, penyebab), tambahkan tindak lanjut dengan penanggung jawab berupa **jabatan** (nama orang ditolak), lalu tambah butir rehabilitasi-rekonstruksi. **Katakan:** "Biaya yang belum diperkirakan tampil *Belum diperkirakan*, bukan nol; semua angka pada mode ini berlabel SIMULASI, dan dasar aturannya jujur menyatakan belum ada aturan yang disahkan." Unduh laporan DOCX/PDF berwatermark draf.
2. **Mode Latihan (`/latihan`):** mulai skenario, rilis inject bertahap, lalu sengaja pilih "Terbitkan Instruksi atas nama MDMC". **Katakan:** "Sistem menolak dengan pesan baku *Lembaga tidak menerbitkan instruksi*, mencatatnya sebagai kesalahan, dan lembar penilaian akhir menunjukkan kepatuhan yang turun. Skrip inject deterministik: seed dan skenario sama menghasilkan latihan yang sama."
3. **Uji Pengguna (`/uji-pengguna`):** tunjukkan tugas berwaktu dan kuesioner SUS. **Katakan:** "Jawaban anonim; ringkasannya tampil di Kesiapan Pilot, dan hasil dari data simulasi bukan bukti kesiapan operasional."
4. **Pemantauan Dini (Mode Live):** hujan dan debit sungai adalah keluaran model, bukan pos pengamatan; sumber yang tidak dapat dibuktikan (pos duga air BBWS, BPPTKG) ditampilkan jujur sebagai *Data tidak tersedia*.

---
## Demonstrasi Tambahan: Satu Daerah, Berita Akurat, & Kesiapan Produksi (Fase N20-N24)

> Angka pada bagian ini dibacakan dari layar (bersumber `facts.ts`/ringkasan modul), bukan dihafal; naskah ini sengaja tidak memuat angka tetap.

- **Briefing Pagi (`/briefing`):** buka Briefing, tunjukkan butir bersumber dan bahwa setiap butir menyebut sumbernya. "Tanya Data" hanya menjawab dari data yang tampil; bila tidak ada datanya, ia berkata tidak tahu. Tidak ada AI karangan.
- **Rapat Harian (`/rapat`):** tempel/ucapkan catatan rapat -> notulen -> butir tindak lanjut lahir `USULAN`. Sahkan satu butir dengan peran berwenang (spanduk "Pengesahan demo, bukan pengesahan resmi MDMC"), lalu tunjukkan ia muncul di Briefing dan SITREP bagian L. Tegaskan: Koordinasi saja, tidak ada Instruksi atas nama Lembaga.
- **Laporan Warga (`/laporan-warga`):** laporan suara/foto menjadi tiket; beberapa perangkat pada lokasi yang sama membentuk klaster; klaster menjadi penugasan *ground check* ke unit MDMC (bukan ke PCM/PRM langsung). Identitas warga fiktif dan berlabel SIMULASI.
- **Berita & Sumber (`/sumber-data`, `/kejadian`):** saringan berlapis (bencana alam saja, usia berita, deduplikasi lintas media); tombol "Bukan Bencana Alam" mengirim umpan balik, kandidat kamus lahir `USULAN` dan baru aktif setelah klik pengesahan manusia. Sumber yang tidak tersedia ditampilkan jujur beserta alasannya.
- **Bantuan (`/bantuan`):** `Ctrl+K` membuka Palet Perintah, Misi Terpandu memberi jalur latihan, dan Cerita Modul menyorot modul tanpa mengubah keadaan dunia.
- **Kesiapan produksi:** login nyata untuk aksi tulis Mode Live, log audit berantai (dapat diverifikasi), notifikasi relawan hanya DRY_RUN kecuali diaktifkan, serta audit keamanan/privasi/aksesibilitas/luring (`docs/PERF-MASTER.md`, `docs/LIMITATIONS.md` §21).

## Tabel Pertanyaan Kritis Pimpinan MDMC PP & Jawabannya

| Pertanyaan Pimpinan | Jawaban Singkat & Tegas |
|---|---|
| **"Apakah AI yang mengambil keputusan di sistem ini?"** | "Tidak. Inti perhitungan dampak, kebutuhan, kelas, dan rute 100% deterministik dan bisa diaudit rumusnya di panel *Mengapa?*. AI bersifat opsional hanya sebagai asisten perangkum teks atau pengekstrak usulan aturan baru—semua keputusan tetap di tangan pimpinan." |
| **"Apakah ini sudah terhubung real-time ke BMKG / BNPB untuk seluruh Indonesia?"** | "Di Mode Pantau Live, feed gempa publik BMKG sudah tersambung untuk seluruh Indonesia. Untuk data lanjutan (InaRISK, MAGMA, SICARA, dan data kapasitas PDM), itulah fokus tahap pilot dan pengembangan lanjutan setelah konsep ini disetujui." |
| **"Kenapa MDMC tidak bisa langsung memberi instruksi ke PCM/PRM?"** | "Karena Qaidah UPP Pasal 7 dan SK PP 264/2012 menetapkan lembaga bersifat koordinatif dan tidak menerbitkan instruksi. Sistem mengunci aturan ini di backend (menolak dengan kode 422) agar perangkat lunak tidak menabrak tata kelola persyarikatan." |
| **"Bagaimana jika nanti Pedoman LRB terbaru terbit menggantikan Pedoman 2019?"** | "Pedoman baru tinggal diunggah ke Pustaka Aturan. Sistem akan mengekstrak usulan aturan barunya, memeriksa kutipan dan potensi konflik terhadap AD/ART/Qaidah, lalu menunggu pengesahan pimpinan—tanpa perlu menulis ulang kode aplikasi." |
| **"Kelas A/B/C ini apakah menyaingi status resmi BNPB/BMKG?"** | "Tidak. Kelas C/B/A adalah padanan internal MDMC untuk skala Daerah, Wilayah, dan Nasional di Pedoman 2019. Status resmi BMKG/BNPB/BPBD selalu tampil di kolom terpisah dan tidak pernah diisi otomatis oleh mesin." |
| **"Bagaimana jika internet mati saat bencana besar terjadi?"** | "Seluruh mesin perhitungan, formulir asesmen lapangan, QRD, dan Mode Sinyal Putus (naskah radio) berjalan 100% luring di perangkat lokal." |
| **"Bagaimana rencana skalanya ke seluruh Indonesia (38 PWM)?"** | "Arsitekturnya memakai konsep *Region Pack* dan skema database yang siap dimigrasi ke PostgreSQL/PostGIS. Begitu pilot DIY 3 bulan tervalidasi, PWM lain cukup memasukkan paket wilayah dan templat data aset PDM-nya." |

---

## Penutup & Permintaan Keputusan (5 Menit)

- **Aksi:** Buka halaman **`/kesiapan-pilot`** (menampilkan skor kesiapan data 5 PDM DIY, 3 kebutuhan pilot, dan Peta Jalan Nasional 38 PWM).
- **Katakan:**
  > "Bapak/Ibu Pimpinan MDMC PP, yang kami mohonkan hari ini adalah **tiga persetujuan**:
  > 1. **Validasi konsep** arsitektur MDIS—khususnya pemisahan dua jalur persyarikatan, mesin kebutuhan 7 bencana, dan QRD.
  > 2. **Persetujuan pilot 3 bulan di MDMC Wilayah DIY**, yang mencakup: (a) ekspor data PCM/PRM dari SICARA, (b) impor data kapasitas nyata 5 PDM DIY, (c) penetapan parameter ambang Siaga dan Kelas melalui rapat pimpinan, serta (d) satu latihan gabungan.
  > 3. **Mandat peta jalan pengembangan lanjutan** agar hasil pilot DIY menjadi standar replikasi *Region Pack* untuk 38 PWM di seluruh Indonesia.
  >
  > Terima kasih. Wassalamu'alaikum warahmatullahi wabarakatuh."

**Rencana Cadangan Saat Presentasi:**
- Jika tur perlu diulang pada satu bab, tekan tombol **`R`**.
- Jika Pimpinan ingin mencoba halaman secara langsung, klik **Ambil Alih** (tur jeda), lalu **Penuh** untuk membuka modul asli pada jam dunia yang sama dengan entitas yang disorot sekilas; tombol **Kembali ke tur · Bab N** melanjutkan bab itu tanpa mengulang langkah dunia.
- Jika layar sentuh atau mouse di panggung tak sengaja tersentuh, tur otomatis jeda dan muncul chip **Lanjutkan tur**; satu ketukan melanjutkannya.
- Jika ingin melompat cepat ke bab tertentu (misalnya langsung ke Bab 10 Kelas C atau Bab 15 Kelas B), tekan **`L`** (laci bab) atau **`→`**.