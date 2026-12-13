# Panduan Tinjauan Ambang Kartu Tindakan MDMC (N25-8)

Dokumen ini adalah **lembar tinjauan** untuk praktisi MDMC. Seluruh ambang pada `data/action-rules.json` berstatus
**USULAN (ambang demo)**: nilai dipilih agar mesin dapat diuji, **belum** divalidasi praktisi. Selama belum ditandatangani
di kolom "Keputusan", setiap kartu tindakan menampilkan penanda *"Ambang demo: belum ditinjau praktisi MDMC"*.

Cara memakai: untuk tiap baris isi kolom **Keputusan** (Setuju / Ubah menjadi ...) dan **Catatan**. Perubahan nilai dilakukan
dengan mengedit `data/action-rules.json` (dan menjalankan `npx.cmd vitest run tests/unit/n25-action-engine.test.ts`).
Kartu hanya menghasilkan **Koordinasi** (informasi, peringatan, permintaan_data, tawaran_asistensi) atau tugas internal;
MDMC tidak menerbitkan Instruksi (SK PP 264/2012; Qaidah UPP Ps. 7).

| Aturan | Aspek / prioritas | Ambang usulan | Alasan | Sumber | Keputusan | Catatan |
|---|---|---|---|---|---|---|
| A0 | VERIFIKASI / SEGERA (2 jam) | Muncul bila keputusan berisiko (A2/A3/A4/A10) bertumpu pada angka TURUNAN/MODEL | Keputusan berisiko tinggi tidak boleh bertumpu pada angka turunan tanpa konfirmasi | Prompt N25 §3.9.4 | Setuju / Ubah: ... | |
| A1 | VERIFIKASI / SEGERA (2 jam) | Angka hanya media atau Tier 3, ATAU kelengkapan < 0,4, ATAU ada konflik antar-sumber | Verifikasi dahulu sebelum angka dipakai | Prompt N25 §3.9.2 A1 | Setuju / Ubah: ... | |
| A2 | DAMPAK / HARI_INI (12 jam; mendesak 2 jam) | KK >= 50, jiwa >= 200, atau pengungsi > 0; mendesak: KK >= 250 atau jiwa >= 1000 | Skala cukup besar untuk kaji cepat (Asesmen I-X) | Asesmen Cepat I-X | Setuju / Ubah: ... | |
| A2S | DAMPAK / PANTAU (24 jam) | Angka > 0 tetapi di bawah ambang A2 (KK, jiwa, rumah, pengungsi) | Kejadian skala kecil: pantau risiko susulan lewat MDMC Daerah | Usulan MDMC | Setuju / Ubah: ... | |
| A3 | KEBUTUHAN / HARI_INI (6 jam) | Jiwa mengungsi > 0 dengan basis RESMI/DILAPORKAN (atau TURUNAN dari KK pengungsi yang dilaporkan, berstatus sementara) | Hitung kebutuhan dasar pengungsi | Sphere 2018 (air 15 L/orang/hari, hunian 3,5 m²/orang, 1 jamban per 20 orang = BERSUMBER); tenda 5 orang/tenda dan 3 porsi/orang/hari = ASUMSI | Setuju / Ubah: ... | |
| A4 | KEBUTUHAN / HARI_INI (12 jam) | Sama dengan A3; proporsi balita 0,08, lansia 0,12, ibu hamil 0,02, disabilitas 0,03, rentang +/-50% | Layanan kelompok rentan di pengungsian | Konstanta SIMULASI `src/lib/engines/impact.ts` (ASUMSI) | Setuju / Ubah: ... | |
| A5 | DAMPAK / SEGERA (2 jam) | Meninggal, hilang, atau luka-luka > 0 | Eskalasi internal; pencarian dan pertolongan bukan kewenangan MDMC | Prompt N25 §3.9.2 A5 | Setuju / Ubah: ... | |
| A6 | KOORDINASI / HARI_INI (6 jam) | Ringkasan menyebut akses putus/terisolir | Koordinasi rute logistik alternatif | Prompt N25 §3.9.2 A6 | Setuju / Ubah: ... | |
| A7 | PERINGATAN / SEGERA (2 jam) | Peringatan BMKG/hidrologi untuk wilayah yang sama atau hilirnya | Peringatan dini lewat jalur Pimpinan PDM | Prompt N25 §3.9.2 A7; N22-1 | Setuju / Ubah: ... | |
| A8 | PEMULIHAN / PANTAU (24 jam) | Ada bidang dampak berfase SURUT/PULIH | Transisi pemulihan; jangan tutup kejadian sebelum Gerbang G3 | Prompt N25 §3.9.2 A8 | Setuju / Ubah: ... | |
| A9 | SUMBER_DAYA / HARI_INI (6 jam) | Kebutuhan tenda (jiwa / 5) dibandingkan registri; unit kedaluwarsa = unknown, tidak dihitung | Perencanaan berbasis kapasitas segar | Registri N21-5 | Setuju / Ubah: ... | |
| A10 | KOORDINASI / HARI_INI (6 jam) | Kelas B: jiwa >= 500, pengungsi >= 200, atau korban (meninggal+hilang) >= 1. Kelas A: jiwa >= 5000, pengungsi >= 2000, atau korban >= 10. Selain itu Kelas C | Usulan Kelas Respons internal dari skala dampak; kapasitas unknown tidak pernah menurunkan kelas | Prompt N25 §3.9.2 A10 | Setuju / Ubah: ... | |
| A11 | DATA_KURANG / HARI_INI (6 jam) | Tidak ada angka dampak sama sekali | Cari data; jangan menampilkan nol | Prompt N25 §3.9.2 A11 | Setuju / Ubah: ... | |
| A12 | VERIFIKASI / PANTAU | Penolakan manusia "Bukan bencana alam" | Menutup seluruh kartu kejadian | N20-3 | Setuju / Ubah: ... | |
| R1 | SUMBER_DAYA / HARI_INI (12 jam) | Data unit lebih tua dari ambang kedaluwarsa registri (bawaan 72 jam) | Perbarui data unit sebelum dipakai merencanakan | Registri N21-5 | Setuju / Ubah: ... | |
| W1 | LAPORAN_WARGA / SEGERA (2 jam) | Klaster >= 2 laporan warga di wilayah yang sama | Prioritaskan ground check | N23-3 | Setuju / Ubah: ... | |
| M1 | RAPAT / HARI_INI (12 jam) | Tindak lanjut rapat melewati tenggat | Pengingat tindak lanjut | N23-2 | Setuju / Ubah: ... | |
| P1 | PEMULIHAN / PANTAU (48 jam) | Tindak lanjut AAR melewati tenggat | Pengingat evaluasi pascabencana | N22-2 | Setuju / Ubah: ... | |

## Hal yang sengaja belum diputuskan oleh mesin

- Mesin **tidak** menaikkan atau menurunkan status resmi apa pun dan **tidak** menyalin nilai internal ke kolom *Status Resmi*.
- Kapasitas unit berstatus `unknown` tidak pernah dihitung tersedia dan tidak pernah menurunkan Kelas Respons.
- Draf pesan hanya disalin atau dicatat ke kotak keluar `DRY_RUN`; tidak ada pesan yang terkirim dari mesin ini.
- Dasar aturan tiap kartu diambil dari mesin aturan: bila belum ada aturan `DISAHKAN` untuk jenis keputusannya,
  kartu menampilkan *"Belum ada aturan yang disahkan — keputusan ini bersifat demo"*.
