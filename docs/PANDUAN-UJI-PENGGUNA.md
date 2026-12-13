# Panduan Uji Pengguna MDIS (N22-4)

> **Penting:** hasil uji yang dilakukan pada data simulasi **bukan** bukti kesiapan operasional. Skor SUS menggambarkan kemudahan penggunaan antarmuka oleh partisipan tertentu pada waktu tertentu; ia tidak menggantikan uji lapangan, uji beban, atau pengesahan oleh pimpinan.

## 1. Tujuan

Mengukur kegunaan (usability) MDIS oleh pengurus dan relawan MDMC memakai dua instrumen: **tugas berwaktu** (keberhasilan dan lama pengerjaan) dan **kuesioner SUS** (System Usability Scale, 10 butir, skor 0-100).

## 2. Persiapan

1. Jalankan aplikasi (`npm.cmd run dev`) dan buka `/uji-pengguna` pada perangkat partisipan (laptop atau ponsel).
2. Untuk tugas yang membutuhkan Mode Live (menandai berita bukan bencana, memperbarui kapasitas unit), siapkan akun uji berdomain `.test` lewat skrip `auth:create-user` pada **basis data uji**, bukan basis data operasional. Jangan memakai akun atau nama orang nyata.
3. Pastikan dunia simulasi disetel awal (`/api/v1/world/reset`) bila tugas memakai Mode Simulasi.

## 3. Jumlah partisipan yang disarankan

- Uji kegunaan kualitatif: **5-8 partisipan per kelompok** (pengurus, relawan) sudah menemukan sebagian besar masalah utama.
- Skor SUS sebagai angka: **minimal 12-20 partisipan** agar rata-rata cukup stabil; di bawah itu perlakukan sebagai indikasi, bukan ukuran.

## 4. Protokol sesi (15-25 menit)

1. Jelaskan tujuan dan bahwa **sistem yang diuji, bukan partisipan**. Tidak ada jawaban salah.
2. Bacakan persetujuan: jawaban disimpan **anonim** (tanpa nama, kontak, alamat IP, atau akun); partisipan boleh berhenti kapan saja. Partisipan mencentang kotak persetujuan di halaman.
3. Partisipan mengerjakan tugas satu per satu: tekan **Mulai tugas**, kerjakan, lalu **Berhasil** atau **Tidak berhasil**. Fasilitator **tidak** membantu; catat kesulitan secara terpisah (tanpa identitas).
4. Partisipan mengisi 10 butir SUS dan menekan **Kirim jawaban**; skor ditampilkan.
5. Tanya singkat: apa yang paling membingungkan? Catat sebagai temuan umum (tanpa nama).

## 5. Tugas bawaan

| Kode | Tugas |
|---|---|
| `t1_cari_banjir` | Temukan insiden banjir terbaru |
| `t2_tandai_berita` | Tandai berita bukan bencana alam (Mode Live, butuh akun uji) |
| `t3_surat_tugas_qrd` | Buat draf Surat Tugas QRD |
| `t4_perbarui_kapasitas` | Perbarui kapasitas unit (Sumber Daya Unit, butuh akun uji) |
| `t5_cari_arsip` | Cari arsip pascabencana |

### 5.1 Skenario keterbacaan Kartu Tindakan (N25-9)

Tugas tambahan (tanpa kode tugas aplikasi; dicatat pewawancara): tunjukkan detail kejadian Live fiktif lalu tanyakan **"Dari laporan ini, apa langkah pertama Anda?"** Catat: (a) apakah partisipan menemukan kartu teratas dalam 10 detik tanpa petunjuk, (b) apakah ia dapat menyebut siapa, kepada siapa, dan kapan, (c) apakah ia memahami bahwa angka berlabel `DILAPORKAN`/`TURUNAN` belum terverifikasi, (d) apakah ada kata yang terasa seperti perintah (tidak boleh), (e) apakah tombol *Salin draf pesan* dan *Tunda + alasan* dipahami. Ubah ambang kartu hanya setelah ada catatan praktisi MDMC.

## 6. Membaca hasil

- Ringkasan agregat (jumlah partisipan, rata-rata dan median SUS, tugas tersulit, keberhasilan dan waktu median per tugas) tampil di `/kesiapan-pilot` bagian **Hasil Uji Pengguna (anonim)** dan lewat `GET /api/v1/usability`.
- **Tugas tersulit** = tingkat keberhasilan terendah; bila sama, waktu median terpanjang.
- Acuan umum SUS: skor rata-rata lintas sistem sekitar **68**; di bawah 51 menandakan masalah serius. Belum ada data pembanding untuk MDIS.
- Jika belum ada sesi, halaman menampilkan **Belum ada data uji pengguna** (bukan 0).

## 7. Privasi dan batas

- Tabel `usability_sessions` (opsDb) hanya memuat: id acak, waktu, kelompok kasar (pengurus/relawan/lainnya/tidak disebut), skor SUS, jawaban angka, dan hasil tugas. **Tidak ada** nama, kontak, IP, atau id akun. Kolom lain pada kiriman (mis. nama) dibuang server.
- Batas validitas: partisipan kecil, tugas berurutan tanpa pembanding, lingkungan simulasi, dan penilaian diri. Gunakan hasil untuk memperbaiki antarmuka, bukan untuk menyatakan kesiapan operasional.