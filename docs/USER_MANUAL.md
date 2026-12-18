# Panduan Pengguna & Presenter — MDIS (MDMC Disaster Intelligence System)

Dokumen ini memandu operator, pimpinan persyarikatan, dan presenter dalam mengoperasikan **MDIS** baik secara daring maupun **100% luring (tanpa internet)**, termasuk panduan menjalankan **Tur Otomatis 20 Bab ("Satu Hari di MDMC DIY")** di hadapan Pimpinan MDMC PP.

---

## 1. Persiapan Laptop Presentasi (Daring & Luring)

1. Pastikan proyek sudah terpasang dan terverifikasi sebelum presentasi:
   ```powershell
   npm.cmd run db:reset
   npm.cmd run build
   npm.cmd run start
   ```
2. Uji singkat dalam keadaan **Wi-Fi dimatikan (Mode Pesawat / Luring)**:
   - Buka `http://127.0.0.1:3000/`. Pada **Mode Pantau Live**, panel gempa BMKG otomatis menampilkan lencana **`Cache Luring`** tanpa galat HTTP 500.
   - Beralih ke **Mode Simulasi DIY** atau langsung buka `http://127.0.0.1:3000/tur`. Peta DIY, seluruh 14 modul, generator DOCX/PDF, dan ekstraksi aturan berjalan penuh secara lokal.
3. Untuk verifikasi menyeluruh sebelum acara, jalankan:
   ```powershell
   npm.cmd run verify
   ```

---

## 2. Bilah Atas: Sakelar Mode & Role Switcher (16 Peran RBAC)

### 2.1 Sakelar Mode Hybrid
- **`Mode Pantau Live`** (hijau): Menampilkan *feed* gempa resmi BMKG (TEWS) dan Peta Jalan Nasional 38 PWM. Data *live* terisolasi penuh dan tidak pernah tercampur dengan simulasi.
- **`Mode Simulasi DIY`** (kuning/amber): Mengaktifkan *sandbox* deterministik skenario Senin, 7 Desember 2026 (`05:30–22:00 WIB`, `seed=2026`). Spanduk **`SIMULASI · BUKAN KEJADIAN NYATA`** selalu tampil.

### 2.2 Role Switcher Instan (Penegakan RBAC Backend)
Pilih peran di kanan atas untuk berpindah sudut pandang dalam 1 klik. **Untuk Mode Simulasi**, setiap permintaan API mengirim header `x-mdis-role` dan divalidasi ketat di server (HTTP `403` untuk kewenangan tidak cocok, HTTP `422` untuk pelanggaran aturan tata kelola persyarikatan). **Untuk aksi tulis di Mode Live**, peran demo tidak berlaku — lihat §2.3 (Masuk):

| Role ID | Jabatan Tampil (Tanpa Nama Nyata) | Kewenangan Utama |
|---|---|---|
| `admin_pusat` | Administrator / Pengesah Demo MDMC PP | Pengesahan aturan demo (`rule:ratify`), koordinasi, QRD, posko, SITREP, Lazismu, MEAL |
| `operator_pusat` | Meja Tanggap Darurat MDMC PP | Koordinasi Pusat→Wilayah, QRD, posko, kontrol jam simulasi |
| `pimpinan_pwm` | Ketua PWM DIY (Demo) | Pengesahan aturan demo, **penerbitan Instruksi**, persetujuan **Kelas B**, persetujuan SITREP |
| `ketua_mdmc_diy` | Ketua MDMC PWM DIY | Koordinasi MDMC, QRD, posko, persetujuan SITREP, MEAL |
| `operator_diy` | Operator Pusdalops MDMC DIY | Koordinasi, QRD, posko, asesmen, MEAL, kontrol jam simulasi |
| `pimpinan_pdm_sleman` | Ketua PDM Sleman (Demo) | **Penerbitan Instruksi** ke PCM/PRM Sleman, persetujuan **Kelas C** |
| `pimpinan_pdm_bantul` | Ketua PDM Bantul (Demo) | **Penerbitan Instruksi** ke PCM/PRM Bantul, persetujuan **Kelas C** |
| `operator_sleman` | Operator MDMC PDM Sleman | Koordinasi, asesmen, QRD, posko, MEAL Sleman |
| `operator_bantul` | Operator MDMC PDM Bantul | Koordinasi, asesmen, QRD, posko, MEAL Bantul |
| `koordinator_sleman` | Koordinator Lapangan MDMC Sleman | Verifikasi laporan lapangan `/field`, MEAL, posko |
| `logistik_bantul` | Petugas Logistik MDMC Bantul | Distribusi bantuan posyan (Lazismu→MEAL) |
| `pcm_cangkringan` | Pengurus PCM Cangkringan | Penerbitan instruksi ke PRM anak langsung & penanganan eskalasi tanda terima |
| `prm_glagaharjo` | Pengurus PRM Glagaharjo | Tanda terima instruksi dari PCM induk & laporan lapangan |
| `relawan_sleman` | Relawan MDMC PDM Sleman | Kirim laporan lapangan luring `/field` |
| `lazismu_diy` | Pengurus Lazismu PWM DIY | Pencatatan donasi fiktif, distribusi posyan, laporan publik & tembusan Pusat |
| `medis_pku` | Tim DMC RS PKU Muhammadiyah Yogyakarta | Dukungan respons cepat medis & pos kesehatan |

> **Uji Pagar Tata Kelola Langsung:** Saat aktif sebagai peran unit MDMC (mis. `operator_diy`), mencoba menerbitkan **Instruksi** di `/jalur` akan langsung ditolak backend dengan **HTTP 422**: `"Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)"`.

### 2.3 Masuk (Login) untuk Aksi Tulis Mode Live (N21-2)
- **Yang butuh login:** hanya aksi yang **mengubah data Mode Live** — mencatat sinyal warga (OSINT), memverifikasi sinyal Tier 3, menugaskan relawan konfirmasi (Ground Check), laporan lapangan Live, umpan balik "bukan bencana alam" pada berita, mengaktifkan kembali sumber data yang dijeda, pengesahan kandidat kamus saringan, dan QRD untuk kejadian Live. **Membaca** data Live, **Mode Simulasi**, dan **Tur 20 Bab** tidak memerlukan login.
- **Cara masuk:** klik **`Masuk`** di bilah atas (muncul di Mode Live bila belum masuk) atau tautan **`Masuk`** pada pemberitahuan *"Masuk diperlukan untuk aksi Mode Live"* yang muncul saat sebuah aksi tulis ditolak server dengan HTTP `401`. Isi nama pengguna + kata sandi dari admin; setelah berhasil, bilah atas menampilkan **chip sesi** (nama + jabatan) dan tombol **`Keluar`** menggantikan sakelar peran demo. Sesi berakhir otomatis setelah 8 jam tanpa aktivitas atau 24 jam sejak masuk.
- **Kata sandi sekali pakai:** akun baru/hasil setel ulang admin wajib mengganti kata sandi pada masuk pertama (minimal 12 karakter, bukan nama pengguna, tidak sama dengan yang lama). Sebelum diganti, aksi tulis Live ditolak (`403`).
- **Kesalahan masuk:** pesan selalu seragam ("Nama pengguna atau kata sandi salah.") agar keberadaan akun tidak bisa ditebak; setelah 5 kali gagal akun terkunci sementara (15 menit), dan percobaan beruntun dari satu perangkat dibatasi.
- **Peran demo ≠ akses Live:** memilih peran lain di sakelar tidak memberi akses tulis ke data Live; peran yang berlaku adalah peran **akun yang masuk** dan dicatat di audit log Live.
- **Admin (`admin_pusat`):** membuat/menonaktifkan akun dan menyetel ulang kata sandi lewat `api/v1/auth/users` atau perintah `npm.cmd run auth:create-user` (lihat README). Tidak ada antarmuka manajemen akun pada fase ini.

### 2.4 Privasi, Audit, & Permintaan Data Pribadi (N21-3)
- **Siapa melihat nama/kontak petugas:** hanya unit MDMC dan Pimpinan PWM/PDM yang **sudah login**. Pengunjung anonim, peran demo, PCM/PRM, relawan, Lazismu, dan AUM melihat `(nama disembunyikan)` dan kartu Ground Check menampilkan catatan pelindungan data pribadi. Linimasa kejadian publik hanya menyebut **unit**, bukan nama petugas.
- **Halaman `/privasi`** (menu **Tata Kelola → Privasi Data**): daftar data pribadi yang diproses, tujuan, masa simpan, siapa yang melihat, hak subjek data, dan keterbatasan. Berstatus **draf**, belum ditinjau penasihat hukum.
- **Permintaan akses/hapus data (hanya Admin Pusat):** `POST /api/v1/privacy/export` dengan `{"kind":"relawan","name":"…"}` (atau `"kontak"`, atau `{"kind":"pengguna","userId":"usr_…"}`) mengembalikan data subjek. `POST /api/v1/privacy/erase` menganonimkan: pertama gunakan `"dryRun":true` untuk melihat cakupan, lalu `"confirm":true` untuk menjalankan. Akun `admin_pusat` aktif terakhir tidak dapat dihapus. Dua orang bernama sama sama-sama tercakup — baca hitungan dry-run dulu.
- **Memeriksa log audit:** `npm.cmd run audit:verify` (atau `GET /api/v1/audit/verify` sebagai Admin Pusat). `LULUS` berarti rantai hash utuh; bila gagal, baris pertama yang rusak dilaporkan. Catat `headHash` di luar aplikasi dan berikan sebagai `-- --expect-head=<hash>` pada pemeriksaan berikutnya agar penghapusan baris terakhir pun terdeteksi.
- **Retensi:** jadwalkan `npm.cmd run retention:run` (harian). Coba `-- --dry-run` dulu. Masa simpan diatur lewat variabel `MDIS_RETENTION_*` (lihat README).

### 2.5 Notifikasi Relawan (N21-4)
- **Halaman `/notifikasi`** (menu **Lapangan → Notifikasi Relawan**). Banner di atas menyebut mode: **DRY_RUN** (bawaan) berarti pesan hanya tersimpan di Kotak Keluar dan **tidak dikirim** ke perangkat/layanan mana pun; **LIVE** berarti dikirim hanya kepada penerima yang telah menyetujui dan lewat kanal yang terkonfigurasi di server.
- **Mengaktifkan kanal (perlu login):** pilih kanal (Web Push, Telegram, atau WhatsApp), isi alamat kanal (Web Push: tombol "Ambil langganan perangkat ini"; Telegram: chat id; WhatsApp: nomor), isi unit bertugas (mis. `TRC MDMC PDM Bantul`), **centang persetujuan**, lalu "Aktifkan notifikasi". Tanpa persetujuan tombol tidak aktif dan server menolak (422). Tarik kapan saja lewat "Tarik persetujuan & hapus" — alamat langsung dihapus.
- **Isi pesan:** selalu berjenis **Koordinasi** (informasi / peringatan / permintaan data / tawaran asistensi), bukan instruksi; pesan yang menyebut siaga atau kelas berlabel **Internal MDMC (usulan)** dan bukan status resmi BMKG/BNPB/BPBD. Pesan tidak memuat nama petugas atau data pribadi.
- **PCM/PRM:** boleh mendaftar, tetapi MDMC tidak mengirim pesan langsung kepada mereka — mereka dijangkau lewat jalur Pimpinan (PDM → PCM → PRM).
- **Kapan pesan dibuat:** saat tiket ground check ditugaskan ke unit penerima; saat kejadian **Awas** ≥ 30 menit belum ada konfirmasi lapangan/pengerahan; saat pengerahan QRD Live menyertakan usulan Kelas Respons. Pemicu yang sama tidak membuat pesan dua kali; ada batas pesan per jam per penerima dan **jam tenang** (22:00–05:00 WIB bawaan; peringatan mendesak tidak ditunda).
- **Kotak Keluar:** unit MDMC dan Pimpinan PWM/PDM melihat semua pesan; peran lain hanya pesannya sendiri. Status: Diantrikan, Terkirim, Gagal (setelah 3 percobaan), Ditahan — belum setuju. Operator/admin MDMC dapat menekan **Jalankan siklus** (atau menjadwalkan `npm.cmd run notify:run`) untuk memindai eskalasi dan mengirim.
### 2.6 Sumber Daya Unit (N21-5)
- **Halaman `/sumber-daya`** (menu **Lapangan -> Sumber Daya Unit**) berisi registri kapasitas **Mode Live** yang diisi sendiri oleh unit. Data ini bukan data Simulasi dan tidak mengubah dunia simulasi.
- **Memperbarui (perlu login):** pilih unit yang boleh Anda ubah (unit sendiri atau unit di bawah Pimpinan Anda), jenis sumber daya, jumlah, status, dan tingkat keyakinan, lalu **Simpan**. Relawan hanya dapat membaca; akun unit lain ditolak (403).
- **Konfirmasi masih benar:** satu ketukan per entri atau per unit menyegarkan cap waktu tanpa mengubah angka.
- **Kedaluwarsa:** entri yang tidak diperbarui lebih dari 72 jam (dapat diubah lewat `MDIS_RESOURCE_STALE_HOURS`) tampil **unknown (data basi)**; ia tidak dihitung tersedia dan tidak menurunkan Kelas Respons **Internal MDMC (usulan)**. Pengingat Koordinasi dikirim lewat notifikasi bila entri hampir basi.
### 2.7 Pemantauan Dini (hujan & debit sungai, Mode Live) (N22-1)
- **Membuka:** di Peta Radar Mode Live, tekan **Pemantauan Dini (hujan & debit DAS)** pada panel kiri atas (Esc menutup). Di `/dampak`, panel yang sama tampil di atas detail insiden Live.
- **Membaca kartu DAS:** tiap kartu (Kali Gendol, Boyong, Code, Opak, Oyo) menampilkan hujan kumulatif 1/3/6 jam, debit sungai model (bila ada), waktu pembacaan, dan **tren** (naik/stabil/turun; butuh minimal 3 pembacaan). Lencana **Internal MDMC (usulan)** adalah usulan dari ambang internal MDMC, bukan status resmi.
- **Status Resmi:** kotak terpisah berisi peringatan dini cuaca BMKG untuk DIY. Jika kosong, berarti tidak ada peringatan aktif pada pembaruan terakhir.
- **Keterbatasan:** angka adalah keluaran model global, bukan pos hujan atau pos duga air, dan tidak punya ambang resmi. Teks **Data tidak tersedia** berarti sumber tidak terjangkau dan belum ada pembacaan tersimpan — bukan berarti nilainya nol. Daftar sumber dan alasan sumber yang tidak tersedia ada di bagian "Sumber data".
### 2.8 Arsip Pascabencana (AAR & Rehabilitasi-Rekonstruksi) (N22-2)
- **Membuka:** menu **Lapangan -> Arsip Pascabencana** (`/arsip`). Pada **Mode Simulasi** semua insiden simulasi dapat ditutup; pada **Mode Live** hanya insiden yang sudah ditandai Selesai/Arsip oleh koordinator (jika belum, sistem menolak dengan pesan 409).
- **Menutup insiden:** tekan **Tutup insiden dan buka ruang kerja**, lalu buka ruang kerjanya. Isi 4 pertanyaan AAR, tambahkan **tindakan perbaikan** (uraian, penanggung jawab **berupa jabatan** seperti "Koordinator Logistik", tenggat), lalu **Simpan AAR**. Nama orang ditolak.
- **Rehabilitasi-rekonstruksi:** tambahkan butir per kategori dengan status rencana/berjalan/selesai. Kosongkan perkiraan biaya bila belum diketahui - ditampilkan "Belum diperkirakan", bukan 0. Biaya pada Mode Simulasi berlabel SIMULASI. Jangan isi nomor rekening pada rujukan Lazismu.
- **Arsip dan pencarian:** daftar ruang kerja dapat dicari dan disaring (teks, jenis bahaya, rentang tanggal). Panel kuning menampilkan **tindak lanjut lewat tenggat**. Arsip SITREP (Simulasi) mendaftar SITREP tersimpan dan tautan unduh yang terbaru.
- **Ekspor:** **Unduh DOCX/PDF** menghasilkan draf berwatermark (`DRAF · SIMULASI` atau `DRAF · LIVE`). Isi adalah catatan **Internal MDMC (usulan)**; belum ada aturan yang disahkan sehingga panel dasar aturan menyatakan keputusan bersifat demo.
- **Hak akses:** menulis butuh peran MDMC atau Pimpinan (Live: login nyata); relawan hanya membaca (403).
### 2.9 Mode Latihan (tabletop) (N22-3)
- **Membuka:** menu **Lapangan -> Mode Latihan** (`/latihan`). Hanya **Mode Simulasi**; di Mode Live halaman menampilkan pemberitahuan dan tombol **Beralih ke Mode Simulasi**. Latihan tidak mengubah data Live maupun dunia simulasi utama.
- **Menjalankan:** pilih skenario dan variasi, **Mulai latihan**. Jam latihan (T+menit) maju saat fasilitator menekan **Rilis inject berikutnya**. Pada tiap inject baca kejadian, pilih satu opsi, buka **Lihat dasar aturan** bila perlu, lalu **Putuskan**. Pilihan tidak dapat diubah.
- **Aturan yang diuji:** Lembaga MDMC hanya mengirim Koordinasi; Instruksi hanya dari Pimpinan Persyarikatan kepada anak langsungnya; PCM/PRM tidak dihubungi langsung. Memilih opsi yang melanggar akan ditolak (HTTP 422) dan dihitung sebagai kesalahan.
- **Selesai:** **Selesaikan latihan** menampilkan skor 0-100 per dimensi (ketepatan, komunikasi, kepatuhan, kecepatan, dasar aturan), menandai jawaban tepat, dan menyediakan **Laporan PDF/DOCX** berwatermark `DRAF · SIMULASI`. Hanya peran MDMC/Pimpinan yang dapat menjalankan latihan (relawan 403).
### 2.10 Uji Pengguna & Skor SUS (N22-4)
- **Membuka:** menu **Lapangan -> Uji Pengguna** (`/uji-pengguna`). Centang persetujuan, pilih kelompok (opsional), kerjakan tugas dengan **Mulai tugas** lalu **Berhasil/Tidak berhasil** (waktu dicatat otomatis), isi 10 butir SUS (1-5), dan **Kirim jawaban**. Skor SUS Anda (0-100) langsung tampil.
- **Anonim:** tidak ada nama, kontak, atau akun yang disimpan. Ringkasan (jumlah partisipan, rata-rata SUS, tugas tersulit) tampil di **Kesiapan Pilot -> Hasil Uji Pengguna**. Hasil dari data simulasi **bukan** bukti kesiapan operasional. Protokol fasilitator: `docs/PANDUAN-UJI-PENGGUNA.md`.
### 2.11 Briefing Pagi Ketua MDMC & Tanya Data (N23-1)
- **Membuka:** menu **Laporan & Dana -> Briefing Pagi** (`/briefing`). Mengikuti sakelar mode: **Simulasi** memakai angka dari fakta dunia yang sama dengan layar lain; **Live** membaca data tersimpan tanpa jaringan.
- **Isi:** (1) kejadian aktif & perubahan, (2) Tingkat Siaga/Kelas Respons **Internal MDMC (usulan)** berdampingan dengan kolom **Status Resmi** yang terpisah, (3) wilayah paling berisiko beserta dasar penilaian, (4) kapasitas berstatus unknown (tidak dihitung tersedia), (5) tindak lanjut jatuh tempo (AAR), (6) hoaks aktif, (7) cuaca/hidrologi dan sumber yang mati (Live). Setiap butir memiliki tautan **Sumber**. Bagian tanpa data **ditahan** dan alasannya ditampilkan.
- **Dengarkan:** membacakan butir lewat suara peramban (id-ID) dengan subtitel; bila suara tidak tersedia, subtitel tetap berjalan. **Hentikan** menghentikan.
- **Tanya Data:** ketik pertanyaan atau pilih contoh. Jawaban dihitung dari data briefing dan selalu menyertakan sumber. Pertanyaan di luar cakupan dijawab `Belum dapat dijawab dari data yang ada` beserta saran; pertanyaan tentang pasal/kewenangan tidak dijawab di sini (lihat **Pustaka Aturan**).
### 2.12 Rapat Harian: Notulen, Tindak Lanjut, & Koordinasi (N23-2)
- **Membuka:** menu **Laporan & Dana -> Rapat Harian** (`/rapat`). **Simulasi:** klik **Isi skrip contoh** (rapat fiktif, jabatan bukan nama). **Live:** tempel atau ketik hasil rapat; tombol **Dikte (id-ID)** memakai pengenalan suara peramban (audio tidak disimpan, hanya teksnya; dapat memerlukan internet).
- **Ekstrak butir:** aturan baku (bukan AI generatif) memilah kalimat menjadi **Keputusan**, **Tindak lanjut** (penanggung jawab ditulis jabatan; tenggat seperti "besok", "hari Jumat", "dalam 3 hari", "tanggal 15 Juni" dibaca relatif terhadap jam dunia/jam server), dan **Disposisi** (unit tujuan). Kalimat ambigu ("mungkin", "sebaiknya"), memuat dugaan nama orang, atau bukan butir **tidak** dijadikan butir dan ditampilkan alasannya. Teks yang sama menghasilkan rapat yang sama (idempoten); teks mentah tidak disimpan.
- **Pengesahan:** semua butir lahir **USULAN** dengan lencana **Internal MDMC (usulan)**. Hanya **Pimpinan PWM** atau **Admin Pusat** dapat menekan **Sahkan (demo)**; spanduk "Pengesahan demo, bukan pengesahan resmi MDMC" tampil dan aksi tercatat di audit. Butir USULAN tidak masuk Briefing, SITREP, maupun pengingat.
- **Koordinasi:** butir DISAHKAN berjenis tindak lanjut/disposisi dapat dikirim oleh unit MDMC sebagai **Koordinasi** (informasi, peringatan, permintaan data, tawaran asistensi) dengan dasar persetujuan. Kalimat yang memerintahkan unit lain atas nama MDMC ditandai dan ditolak dengan pesan "Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)". PCM/PRM tidak dihubungi langsung oleh MDMC.
- **Keluaran:** **Notulen DOCX/PDF** berwatermark `DRAF · SIMULASI` / `DRAF · LIVE`; tindak lanjut yang disahkan dan belum selesai tampil di **Briefing Pagi**, **SITREP bagian L**, dan (Live) pengingat kotak keluar saat lewat tenggat (hanya dengan persetujuan penerima; mode DRY_RUN tidak mengirim apa pun).
### 2.13 Laporan Warga: Suara & Foto menjadi Tiket & Klaster (N23-3)
- **Membuka:** menu **Laporan & Dana -> Laporan Warga** (`/laporan-warga`, publik, tanpa login). Cocok untuk ponsel; dapat dipakai **luring**: laporan disimpan di perangkat (antrean) dan dikirim otomatis saat tersambung kembali (penghitung "Antrean menunggu kirim").
- **Mengisi:** pilih jenis kejadian, tulis nama tempat (atau tekan **Pakai lokasi saya**), ketik uraian atau tekan **Ucapkan uraian** (Web Speech `id-ID`; hanya teks hasil dikte yang dikirim, rekaman tidak disimpan; tombol diganti keterangan bila peramban tidak mendukung). Foto bersifat opsional: diperkecil di perangkat, data lokasi/kamera dibuang. Centang **persetujuan** lalu **Kirim laporan**. Kontak bersifat opsional (di Simulasi gunakan nomor fiktif; akan diberi tanda SIMULASI).
- **Status:** setiap laporan menjadi tiket **Belum diverifikasi**. Laporan yang sama dari perangkat yang sama dalam 30 menit dianggap duplikat; batas 5 laporan per perangkat per jam.
- **Klaster & ground check:** laporan sejenis (jenis bahaya sama, <= 1,5 km, <= 3 jam) digabung menjadi klaster. Klaster dari **>= 3 perangkat berbeda** memicu **penugasan ground check N17** (Live; ditandai sebagai korroborasi pada linimasa insiden terkait) atau **usulan ground check** (Simulasi). Klaster **tidak pernah** mengubah insiden menjadi terkonfirmasi: konfirmasi hanya oleh relawan atau otoritas. Klarifikasi isu: tautan ke Panel Hoaks (**MEAL & Hoaks**).
- **Privasi:** peran tak berwenang hanya melihat data teragregasi (jenis, kabupaten, status). Uraian, koordinat, dan foto hanya terlihat oleh peran MDMC/Pimpinan. Laporan Live dianonimkan setelah masa simpan (`MDIS_RETENTION_FIELD_REPORT_DAYS`). Di Simulasi tersedia 5 laporan fiktif turunan yang muncul menurut jam dunia.

### 2.14 Bantuan: Palet Perintah, Misi Terpandu, & Cerita Modul (N23-4)
- **Palet Perintah:** tekan **Ctrl+K** (atau tombol kaca pembesar di bilah navigasi) di halaman mana pun. Ketik sebagian nama halaman atau aksi ("buka peta radar", "buat laporan lapangan", "ekspor sitrep"); panah atas/bawah memilih, **Enter** membuka, **Esc** menutup dan mengembalikan fokus ke tempat semula. Aksi yang memerlukan izin (mis. Sahkan Aturan, Kirim Koordinasi) **hanya tampil bagi peran yang memilikinya**; perintah hanya membuka halaman, aksi tulis tetap dilakukan di halaman dengan guard aslinya. Ketik pertanyaan (3 huruf atau lebih) lalu pilih **Tanya Data** untuk jawaban baca-saja bersumber (sama dengan Briefing Pagi).
- **Misi Terpandu:** menu **Bantuan & Cerita Modul** (`/bantuan`). Tiap modul punya 3-5 misi. Misi selesai **otomatis** bila halamannya sudah Anda buka di perangkat ini atau keadaan nyatanya terdeteksi (mis. rapat sudah diekstrak, laporan warga sudah dikirim). Tombol **Periksa ulang** memuat ulang deteksi; **Tandai selesai** menandai manual (menetap di perangkat). Misi tidak pernah memblokir pemakaian.
- **Cerita Modul:** pilih modul lalu **Putar cerita** (60-90 detik pada kecepatan 1x; tersedia 2x, 4x, 16x). Cerita dimainkan oleh mesin yang sama dengan Tur 20 Bab pada layar modul asli (data simulasi), lengkap dengan **Jeda**, **Ambil Alih Layar**, dan tautan **Penuh**. Pada Mode Live cerita diblokir sampai Anda mengaktifkan Mode Simulasi.
---

### 2.15 Audit Mutu: Keamanan, Privasi, Aksesibilitas, Luring (N24-2)

- **Batas laju:** formulir publik (laporan warga, uji pengguna, Tanya Data) menolak lonjakan permintaan dari satu alamat dengan pesan `RATE_LIMITED` dan `Retry-After`; tunggu sebentar lalu ulangi. Batas hanya hidup selama server berjalan.
- **Pemeriksaan privasi sebelum menyerahkan repo/laptop:** `npm.cmd run audit:privacy` (tambahkan `-- --history` untuk riwayat git) harus berakhir "LULUS - 0 temuan".
- **Papan ketik:** semua rute baru dapat dijelajahi dengan `Tab` (penanda fokus terlihat), `Esc` menutup dialog; peta globe PWM dapat dipilih dengan `Enter`/`Spasi`.
- **Ponsel sempit (<= 430 px):** bilah atas membungkus ke beberapa baris, bukan meluap ke samping.
- **Luring:** dengan internet mati, Mode Simulasi berjalan penuh, Mode Live menampilkan data tersimpan terakhir dengan label LIVE tanpa galat, dan Tur 20 Bab berjalan 20/20.

### 2.16 Penilaian Dampak & "Yang perlu dilakukan" pada Detail Kejadian Live (N25-9)

Buka `/kejadian/<id>` untuk kejadian Mode Live. Dua panel tampil di bawah ringkasan kejadian:

- **Yang perlu dilakukan** (di atas): ringkasan tiga kalimat (apa yang terjadi, seberapa yakin, langkah pertama), lalu kartu tindakan berurut prioritas (`SEGERA`, `HARI INI`, `PANTAU`). Tiap kartu menyebut apa, siapa, kepada siapa, lewat jalur apa, kapan, mengapa (angka + dasar + waktu), data yang kurang, dan dasar aturan (atau pesan "Belum ada aturan yang disahkan — keputusan ini bersifat demo"). Lencana `Internal MDMC (usulan)` ada di setiap kartu; kartu hanya berupa Koordinasi atau tugas internal, bukan Instruksi. Tombol: *Tandai dikerjakan*, *Tandai selesai*, *Tunda + alasan*, *Salin draf pesan*, *Buat tugas ground check*, *Masukkan ke kotak keluar (DRY_RUN)* (tidak ada pesan terkirim). Tombol perubahan butuh akun berwenang; tanpa itu tombol nonaktif dan alasannya tertulis.
- **Penilaian Dampak**: tabel per bidang (nilai/rentang, chip dasar `RESMI`/`DILAPORKAN`/`TURUNAN`/`MODEL`, bar keyakinan, sumber, waktu "per 13 Des 14.20 WIB", fase) dengan kolom **Status Resmi** terpisah. Angka puncak dan sekarang ditulis "32 RT → 28 RT". Tanpa angka: "Belum ada angka dampak" (bukan 0). Tombol *Koreksi* (peran berwenang, alasan wajib) menyetujui, mengganti, atau menolak satu bidang; nilai sumber tidak dihapus dan koreksi tercatat di audit.

Angka yang sama dipakai di peta, daftar `/kejadian`, laci insiden, Kelas Respons dan kebutuhan Live (hanya dari angka berbasis laporan/resmi; selain itu "belum dapat dihitung"), Briefing Pagi (bagian "Tiga hal yang perlu diputuskan hari ini"), Tanya Data (menyebut bidang dan sumber, atau menolak dengan jujur), dan blok "Rekomendasi tindak lanjut" di `/sitrep`. Seluruh ambang kartu masih "demo" sampai ditinjau praktisi (`docs/PANDUAN-TINJAUAN-AMBANG.md`).

### 2.17 Impor Laporan Resmi BNPB/BPBD (N25-10)

Buka `/sumber-data` lalu tab **Impor Laporan Resmi** (`#impor-laporan-resmi`). Tab ini untuk tabel "Laporan Penanganan" per kabupaten/provinsi yang tidak dapat diambil otomatis; ini **input manual oleh manusia berwenang**, bukan umpan otomatis.

1. Masuk (login) sebagai Admin Pusat, Koordinator, Operator Pusdalops, atau Pimpinan MDMC. Tanpa login, tab dapat dilihat tetapi tombol aksi nonaktif beserta alasannya.
2. Salin tabel dari sumber (kepala tabel + baris) dan tempel pada kotak teks (tab, titik-koma, koma, atau pipa). Isi judul, penerbit, tanggal dokumen, dan periode bila tidak terbaca otomatis. Tekan **Urai & simpan sebagai USULAN**.
3. Pratinjau menampilkan tiap baris **berdampingan dengan teks aslinya**. Peringatan menyebut baris total yang dikecualikan, baris yang tak dapat diurai, satuan yang tidak cocok, dan angka desimal. Tanda "-" dibaca kosong (bukan 0). Nomor telepon/rekening disamarkan dan baris kontak/narahubung dibuang sebelum apa pun disimpan.
4. Koreksi jenis bahaya atau angka pada baris (**Simpan koreksi**), lalu **Sahkan baris ini** atau **Tolak**. Spanduk: "Pengesahan demo, bukan pengesahan resmi MDMC". Keputusan bersifat final dan tercatat di audit.
5. Baris yang disahkan menjadi bidang berbasis `RESMI` (sumber "BNPB (diinput manual)") pada insiden Live yang cocok (kabupaten/kota sama, bahaya sama, selisih <= 7 hari) atau membuat insiden baru. Ini bukan Status Resmi: kolom Status Resmi dan Tingkat Siaga tidak berubah. Panel dampak insiden menunjukkan angkanya pada `/kejadian/<id>`.
### 2.18 Cara membaca angka dampak dan ukuran mutunya (N25-11)

- **Membaca satu angka:** lihat chip dasarnya. `RESMI` = impor laporan BNPB/BPBD yang disahkan manusia; `DILAPORKAN` = tertulis di berita/laporan, belum terverifikasi MDMC; `TURUNAN` = hasil rumus dari angka lain (rentang lebar, keyakinan rendah, dengan label asumsi dan "BELUM TERKALIBRASI" bila data paparan/kalibrasi belum dipasang); `MODEL` = laju pengungsian model (asumsi). Semuanya penilaian Internal MDMC (usulan), bukan Status Resmi.
- **Rumus lengkap, contoh, dan batas validitas:** `docs/METODE-PENILAIAN-DAMPAK.md`.
- **Mengukur ekstraktor (terminal, opsional):** `npm.cmd run audit:impact` menjalankan golden set dampak sintetis dan menulis `docs/AUDIT-DAMPAK.md` (presisi/recall per bidang, kesalahan satuan harus 0, distribusi basis, contoh TURUNAN). Angkanya dalam-sampel; bukan akurasi pada berita nyata.
- **Potret cakupan umpan (terminal, opsional, butuh internet):** `npm.cmd run audit:coverage -- --label=<nama>` menambahkan potret baru ke `docs/AUDIT-COVERAGE-N25.md`. Itu potret satu waktu ambil, bukan jaminan.
- **Agar angka keluar dari "BELUM TERKALIBRASI":** pasang data paparan (`docs/DATA-PAPARAN.md`) dan ekspor riwayat DIBI (`docs/KALIBRASI-DAMPAK.md`); tinjau ambang kartu tindakan bersama praktisi (`docs/PANDUAN-TINJAUAN-AMBANG.md`).
### 2.19 Pengerahan QRD dan Kotak Masuk Unit

- **Siapa yang boleh mengerahkan:** hanya peran dengan izin `qrd:dispatch` (admin pusat, Meja Tanggap Darurat, dan unit MDMC wilayah/daerah). Untuk Pimpinan Persyarikatan (mis. Ketua PDM) tombol **Kerahkan Relawan (QRD)** nonaktif beserta alasannya; Pimpinan bertindak lewat **Jalur Pimpinan**, bukan QRD.
- **Yang terjadi saat tombol ditekan:** pengerahan dicatat, draf Surat Tugas relawan diterbitkan, dan **notifikasi masuk ke akun unit tujuan**: Koordinasi ke unit MDMC yang dikerahkan, serta tembusan ke Pimpinan induknya (sepengetahuan pimpinan setingkat). Ringkasan penerima tampil pada umpan balik di drawer.
- **Membaca notifikasi:** buka `/kotak-masuk` (menu Lapangan → Kotak Masuk Unit) dengan akun/peran unit tujuan. Setiap akun hanya melihat notifikasi untuk unitnya sendiri. Tombol *Tandai dibaca* dan *Konfirmasi siap* (untuk Koordinasi) tercatat di audit. Mode Simulasi memakai peran demo; Mode Live memerlukan login dan dipisah penuh dari Simulasi.
- **Cabang dan ranting (PCM/PRM):** MDMC tidak pernah menghubungi PCM/PRM secara langsung. Pimpinan PDM menekan *Teruskan lewat Jalur Pimpinan*, memilih PCM anak langsungnya; PCM dapat meneruskan lagi ke PRM-nya. Itu pemberitahuan Pimpinan, bukan Instruksi.

## 3. Panduan Operasional Modul Utama

1. **Tingkat Siaga BMKG (`/siaga`):**
   - Menampilkan status **Internal MDMC (usulan)** berbasis 4 warna RGB Perban BMKG No. 9/2022 (`Normal`, `Waspada`, `Siaga`, `Awas`) beserta panel `"Mengapa?"` dan rekomendasi `PDB2019` hlm. 4.
   - Kolom **`Status Resmi`** (BMKG/PVMBG/BNPB/BPBD) selalu terpisah dan pada Mode Simulasi hanya dapat diisi manual oleh manusia.
2. **Pustaka Aturan (`/aturan`):**
   - Menampilkan 20 aturan bawaan dari 8 dokumen korpus yang lahir dengan status `USULAN` dan terverifikasi `verifyCitation === "ok"`.
   - Klik **`Sahkan (demo)`** (membutuhkan peran `pimpinan_pwm` atau `admin_pusat`) untuk mengesahkan aturan menjadi `DISAHKAN` sehingga muncul pada komponen `<DasarAturan />` di modul keputusan.
   - Tab/panel ekstraksi dokumen mendukung LLM opsional maupun preset **`Mode Luring (Siap Pakai)`** (usulan yang konflik terhadap peringkat `SK PP 264/2012` otomatis ditandai `KONFLIK` dan ditolak bila dicoba disahkan).
3. **Dua Jalur Komunikasi & Lapor Naik (`/jalur`):**
   - **Kolom Kiri (Koordinasi MDMC):** Jalur PP ↔ PWM ↔ PDM dengan kolom wajib `dasarPersetujuan`. MDMC tidak pernah menghubungi PCM/PRM secara langsung.
   - **Kolom Kanan (Instruksi Pimpinan):** Jalur PP → PWM → PDM → PCM → PRM dengan tenggat tanda terima 30 menit. Unit yang melewati tenggat `>= 30 menit` ditandai **eskalasi merah** ke pimpinan induknya.
   - **Seksi Lapor Naik (`ReportUp`):** Memantau alur otomatis laporan kaji cepat & SITREP hingga PP, termasuk demo *fallback* PWM (`R-PDB-KAJICEPAT-ALT`) untuk PDM tanpa unit MDMC aktif.
4. **Laporan Lapangan Luring (`/field`) & Formulir Asesmen I–X (`/asesmen`):**
   - Gunakan sakelar simulasi luring untuk melihat antrean penyimpanan otomatis di `localStorage` dan sinkronisasi idempoten saat koneksi pulih.
   - `/asesmen` mencakup Bagian I s.d. X lengkap (termasuk Bagian VIII kondisi AUM dan peringatan bersyarat untuk sinyal putus, kelompok rentan, serta PDM tanpa MDMC).
5. **Estimasi Dampak (`/dampak`) & Mesin Kebutuhan (`/kebutuhan`):**
   - `/dampak` menampilkan peta poligon bahaya lahar (`mdis-lahar-0.1`, `probability_validated=false`) & banjir Opak–Oyo serta angka estimasi ±20%.
   - `/kebutuhan` menyediakan pemilih 7 jenis bencana, 3 tab (**10 Kompetensi Relawan**, **4 SPM** dengan 3 standar Sphere 2018 `BERSUMBER`, dan **Fasilitas**), tombol **`Rumus`** pada tiap baris untuk audit formula terisi, serta penanda jujur `"sebagian kapasitas tidak diketahui (n unit)"`.
6. **Kelas Respons C/B/A & Panel What-If Kelas A (`/kelas-respons`):**
   - Menampilkan rasio kecukupan daerah (`>= 80%` untuk C, `< 80%` atau `>= 2` kabupaten untuk B) dan wilayah (`< 50%` atau `>= 2` provinsi untuk A), larangan turun kelas otomatis, serta eskalasi pengingat jika tidak dijawab `> 60 menit`.
   - **Panel "Bagaimana Jika" (What-If Kelas A):** Geser faktor dampak (`1×–5×`) atau centang **`Tambah Provinsi Terdampak`** lalu klik **`Hitung Ulang What-If (Non-Mutatif)`**. Perhitungan berjalan 100% di memori dan **tidak mengubah `fingerprint`** dunia simulasi.
7. **Quick Response Dispatch & Mode Sinyal Putus (`/qrd`):**
   - Pilih preset skenario (`Lahar Sleman`, `Banjir Bantul`, `Gempa M5,9 Bantul`) untuk menghitung unit terdekat (MDMC, RS PKU, AUM, Ortom) dalam `< 5 detik` lengkap dengan panel `"Mengapa unit ini?"`.
   - Aktifkan sakelar **`Mode Sinyal Putus`** untuk menghasilkan naskah komunikasi radio amatir ORARI/RAPI siap baca.
8. **Poskor, Posyan, 3 Syarat Relawan, & Ekspor Draf (`/posko`):**
   - Pembentukan Poskor otomatis memilih aset AUM di luar poligon zona bahaya; Posyan menolak cakupan `> 2` kalurahan (HTTP 422) dan menetapkan tim psikososial `8–20` orang.
   - Relawan hanya dapat diubah ke status `bertugas` jika 3 syarat terpenuhi: **Surat Tugas terbit + cek kesehatan + orientasi**.
   - Unduh draf **SK Poskor**, **Surat Tugas (`000/TGS/III.0/H/2026`)**, dan **Rencana Operasi 36–72 jam** dalam format **DOCX** maupun **PDF** (seluruhnya berwatermark `"DRAF · SIMULASI"`).
9. **Lazismu (`/lazismu`), MEAL & Hoaks (`/meal`), SITREP (`/sitrep`), & Kesiapan Pilot (`/kesiapan-pilot`):**
   - `/lazismu`: Rekening fiktif berlabel `SIMULASI`, pencatatan donasi & penyaluran Posyan (tersinkron ke MEAL), laporan publik harian (`"Diaudit LPPK: Belum"`), dan pertanggungjawaban ke PWM + tembusan `mdmc_pp` & `lazismu_pp`.
   - `/meal`: Panel klarifikasi hoaks oleh seksi Data-Informasi (Bab 12) dan antrean umpan balik warga + prioritas kelompok rentan dengan kutipan `FIKIH-RENTAN`.
   - `/sitrep`: SITREP harian lengkap bagian A–L dan versi ringkas WhatsApp (`<= 1.500` karakter) + ekspor DOCX/PDF.
   - `/kesiapan-pilot`: Skor kesiapan data 5 PDM DIY, 3 kebutuhan pilot, daftar keterbatasan transparan, dan direktori/peta **National Overview 38 PWM**.
10. **Mode Pantau Live — Berita Bencana Alam, Umpan Balik "Bukan Bencana Alam", Tinjauan Filter, & Pemantau Sumber (`/sumber-data`):**
   - **Sumber & saringan:** Mode Live memantau sumber resmi (BMKG, BNPB, PVMBG/MAGMA, USGS, GDACS, dan lain-lain) serta feed media lokal/nasional, siaran pers BPBD DIY, dan kanal Persyarikatan dari **satu registri**. Berita hanya masuk bila lolos saringan berlapis: bencana alam saja (bukan kriminal, kecelakaan, metafora, seremonial, atau berita usang), usia berita sesuai jenis bahaya, dan duplikat lintas media digabung menjadi **satu pin**. Berita media paling tinggi berstatus **Tier 2** dan tidak pernah mengisi kolom **`Status Resmi`**. Sumber yang tidak dapat diambil (mis. situs yang memblokir akses otomatis) ditampilkan jujur di bagian **"Sumber Tidak Tersedia"** beserta alasannya.
   - **Tombol `Bukan bencana alam`:** tersedia di laci kejadian peta radar, daftar `/kejadian`, dan `/kejadian/[id]` — hanya untuk **berita media** pada Mode Live (sumber resmi tidak punya tombol ini). Pilih satu alasan (*bukan bencana alam*, *kiasan/metafora*, *seremonial/latihan*, *usang*, *di luar cakupan*) atau **`Sudah benar`**; `Esc` menutup dialog tanpa menyimpan. Berita yang ditolak langsung hilang dari peta, tercatat di audit log (mode `live`), dan **tidak mengubah Status Resmi**. Peran yang boleh mengirim umpan balik sama dengan yang boleh mengelola siklus hidup insiden Live (izin `koordinasi:send`, `posko:manage`, atau `meal:manage`); satu peran memberi satu penilaian per berita (penilaian baru menggantikan yang lama).
   - **Tab `Tinjauan Filter`:** alasan penolakan yang sama pada ≥ 2 berita berbeda menghasilkan **usulan frasa kamus** berstatus `USULAN` (tidak pernah aktif sendiri). Hanya `admin_pusat` atau `pimpinan_pwm` yang dapat menekan **`Sahkan (demo)`** (dengan spanduk `"Pengesahan demo, bukan pengesahan resmi MDMC"`) atau **`Tolak usulan`**; frasa baru memengaruhi saringan **hanya** setelah berstatus `DISAHKAN`. Usulan yang ditolak dapat **`Buka kembali`**. Peran lain hanya membaca antrean.
   - **Pemantau kesehatan & mutu sumber:** tiap sumber menampilkan status (`ok`, `cached_304`, `backoff`, `offline`), sukses terakhir, butir terbaru, **butir 7 hari** (diambil/lolos/ditolak), dan **presisi dari umpan balik manusia** (peringatan bila ≥ 10 penilaian dan presisi < 0,8). **Banner peringatan** menyala bila sebuah feed tidak mengirim data baru melebihi ambang "sepi yang wajar"-nya, sumber tidak terjangkau, presisi rendah, atau sumber **dijeda otomatis** setelah gagal berulang; semuanya tercatat di audit log. Sumber yang dijeda tidak diambil sampai peran **`admin_pusat`** menekan **`Aktifkan kembali`**. "Tidak ada berita baru" **bukan** berarti "tidak ada bencana" (lihat `docs/LIMITATIONS.md` §7). Saat **luring**, status terakhir tetap tampil dengan label "Terakhir diketahui (tersimpan)".
   - **Pengukuran saringan (terminal, opsional):** `npm.cmd run audit:news` mengukur presisi dan recall saringan pada himpunan uji berlabel (`data/fixtures/news-golden.json`; tanpa jaringan), dan `npm.cmd run audit:news -- --export-feedback` mencetak umpan balik manusia sebagai kandidat butir uji baru (ditulis ulang dengan kata sendiri sebelum dimasukkan ke himpunan uji).

---

## 4. Panduan Menjalankan Tur 20 Bab (Tur Otomatis `/tur`)

Klik menu **`Tur 20 Bab`** di bilah navigasi utama atau buka langsung `http://127.0.0.1:3000/tur`.

### 4.1 Alur Presentasi 2 Layar (Proyektor + Laptop Presenter)
1. Buka `http://127.0.0.1:3000/tur` pada layar proyektor (tekan `F` untuk layar penuh).
2. Tekan **`P`** (atau klik tombol **`Presenter Notes`**) untuk membuka jendela terpisah **`/tur/notes`** di layar laptop presenter. Mode presenter juga menyempitkan kolom narasi menjadi ±30% (panggung ±70%), meminta layar penuh, dan menyembunyikan kursor setelah 2 detik diam (gerakkan mouse untuk memunculkannya lagi). Alamat `/tur?present=1` hanya memilih tata letak 30/70 dan perilaku kursor itu; jendela Catatan dan layar penuh hanya terbuka lewat tindakan Anda (**P**).
3. Kedua jendela tersinkronisasi 2 arah secara *real-time* melalui **`BroadcastChannel` (`mdis-tour-presenter-v1`)**—perpindahan bab di `/tur` otomatis menggulir naskah bicara dan Q&A pada `/tur/notes`, dan tombol kontrol di `/tur/notes` dapat mengendalikan `/tur`.

### 4.2 Pintasan Keyboard di `/tur`

| Tombol | Aksi |
|---|---|
| `Spasi` | Putar / Jeda (*Play/Pause*) tur otomatis |
| `←` / `→` | Pindah ke Bab sebelumnya / Bab berikutnya |
| `L` | Buka / Tutup daftar lompat 20 Bab (*Chapter Drawer*) |
| `P` | Buka jendela Catatan Presenter (`/tur/notes`) |
| `F` | Masuk / Keluar mode layar penuh (*Fullscreen*) |
| `B` | Layar hitam (*Blackout*) saat sesi tanya-jawab tanpa distraksi |
| `R` | Putar ulang bab aktif dari awal |
| `Esc` | Tutup layar hitam (*Blackout*) atau tutup laci daftar bab |

### 4.3 Mode "Ambil Alih" & Lompat Bab Deterministik
- **Ambil Alih:** Kapan saja saat Pimpinan ingin menguji halaman secara langsung (mis. menguji **What-If Kelas A** pada Bab 15), klik **`Ambil Alih`** di bilah atas panggung (`Stage`). Tur akan jeda, `Spotlight` dimatikan, dan Anda dapat berinteraksi penuh dengan halaman di dalam `Stage`. Klik **`Lanjutkan Tur`** untuk kembali ke alur otomatis. Menyentuh atau mengeklik panggung secara langsung juga menjeda tur dan memunculkan chip **`Lanjutkan tur`**.
- **Penuh ⇄ Kembali ke tur:** Tombol **`Penuh`** membuka modul asli di halaman penuh dengan peran dan jam dunia yang sama seperti di panggung (Mode Simulasi), dan entitas yang sedang dibahas disorot sekilas. Pil **`Kembali ke tur · Bab N`** di sudut kiri bawah melanjutkan bab itu tanpa mengulang langkah dunia (alamat `/tur/N?resume=1`; dunia tidak direset dan sidik jejak tidak berubah).
- **Lompat Langsung via URL:** Membuka `/tur/14` atau `/tur/ringkasan` secara langsung menjalankan `prepareThrough(n)` secara idempoten (reset + advance sampai jam bab target) sehingga angka dan sidik jejak tetap 100% identik dengan pemutaran urut dari Bab 1.
- **Ringkasan Akhir Hari (22:00):** Layar penutup menampilkan enam angka hitung-naik (laporan lapangan, warga terdampak, warga mengungsi, koordinasi terkirim, hoaks diklarifikasi, dana Lazismu) yang diambil dari satu sumber fakta yang sama dengan layar modul, SITREP, dan PDF; angka yang datanya belum ada tampil **"menunggu data"**, tidak pernah `0`. Konstelasi 14 modul menyala semua, dan lencana Kelas Respons aktif selalu bertanda **"Internal MDMC (usulan)"**.
- **Ekspor Akhir:** Di layar Ringkasan, klik **`Bawa pulang ringkasan`** (membuka dialog cetak: dua halaman A4 terang berwatermark `"DRAF · SIMULASI"`) atau **`Unduh PDF (2 halaman)`**, lalu klik **`Kesiapan Pilot`** (`/kesiapan-pilot`: skor 5 PDM DIY dan peta jalan 38 PWM) untuk penutupan presentasi.
- **Coba sendiri & Ulangi tur:** Daftar **Coba sendiri** membuka tiap modul pada keadaan hari tur (Mode Simulasi, jam dunia 22:00) dengan pil **`Kembali ke Ringkasan`**. Tombol **`Ulangi tur`** memulai lagi dari Bab 1.

---

## 5. Pemecahan Masalah Umum (Windows)

- **`npm` diblokir oleh PowerShell Execution Policy:** Gunakan `npm.cmd` (mis. `npm.cmd run start` atau `npm.cmd run verify`). Tidak perlu mengubah kebijakan keamanan Windows.
- **Database simulasi ingin dikembalikan bersih:** Jalankan `npm.cmd run db:reset`, atau klik tombol **Reset Dunia (`Seed 2026`)** di halaman Beranda (Mode Simulasi). Perintah ini hanya menyentuh dunia simulasi; **riwayat Mode Live** (kejadian, linimasa, umpan balik berita, penugasan verifikasi, log audit Live) disimpan terpisah di `data/mdis-ops.db` dan tidak ikut terhapus.
- **Spanduk "Penyimpanan sementara — riwayat insiden dapat hilang"** (di `/sumber-data` dan panel Live beranda): muncul bila server berjalan tanpa penyimpanan persisten, mis. di Vercel tanpa `MDIS_OPS_DB_URL` (lihat `README.md` → Konfigurasi Lingkungan). Di laptop sendiri spanduk ini tidak tampil. Cadangkan riwayat Live dengan `npm.cmd run db:backup` (berkas bertanda waktu di `data/backup/`), pulihkan dengan `npm.cmd run db:restore -- --latest`. Setelah memperbarui dari versi lama yang sudah punya riwayat Live, jalankan sekali `npm.cmd run db:migrate:ops` untuk menyalinnya ke penyimpanan baru.
- **Peta MapLibre tampak polos di perangkat tanpa WebGL:** `MapDIY.tsx` otomatis mendeteksi ketersediaan WebGL dan beralih secara halus tanpa memunculkan error konsol; seluruh panel data, tabel, dan fitur operasional tetap bekerja penuh.
