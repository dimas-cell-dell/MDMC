---
description: Jalankan 1 sesi kerja berikutnya pada proyek MDIS sesuai AGENTS.md, PROGRESS.md, dan MASTER-PROMPT.md sampai gerbang berhenti berikutnya.
---

# Workflow `/lanjut` — Estafet Otomatis Proyek MDIS

Jalankan langkah-langkah berikut secara berurutan tanpa meminta konfirmasi ulang:

1. **Baca Konstitusi & Memori Estafet:**
   - Baca `AGENTS.md` secara penuh (patuhi pagar teknis Windows, disiplin TDD `obra/superpowers`, dan 10 aturan domain mutlak MDMC).
   - Baca `PROGRESS.md` untuk mengidentifikasi **Sesi Berikutnya (Aktif)** dan daftar kartu kerja yang belum selesai (`[ ]`).
   - Jalankan `git status` dan `git log -n 5` (jika repositori git sudah diinisialisasi) untuk memastikan kondisi kerja terakhir.

2. **Muat Spesifikasi Sesi Aktif:**
   - Buka `MASTER-PROMPT.md` dan baca bagian spesifikasi teknis serta daftar kartu kerja + tes wajib khusus untuk **1 Sesi aktif** tersebut.

3. **Eksekusi Sesi Aktif (TDD & Verifikasi Nyata):**
   - Kerjakan seluruh kartu kerja di dalam **1 Sesi aktif** secara berurutan (misalnya `S-01` lalu `S-02`).
   - Terapkan siklus **RED → GREEN → REFACTOR** pada setiap fungsi mesin domain, dunia simulasi, validasi, dan endpoint API.
   - Jalankan perintah verifikasi nyata (`npm run test:unit`, `npm run check:static`, `npm run build`, atau `npm run test:e2e` sesuai kartu) hingga **0 failed / exit code 0**.
   - Buat **1 `git commit`** untuk setiap kartu kerja yang selesai dengan format `feat(S-XX): <ringkasan singkat dalam Bahasa Indonesia>`.

4. **Perbarui `PROGRESS.md` & Berhenti di Gerbang (`⛔`):**
   - Centang (`[x]`) seluruh kartu yang lulus di `PROGRESS.md`, isi hash commit, catat metrik verifikasi nyata (termasuk `fingerprint` jika relevan), dan majukan kolom **Sesi Berikutnya (Aktif)**.
   - Commit pembaruan `PROGRESS.md`.
   - **BERHENTI TOTAL** di gerbang `⛔` sesi tersebut. Jangan melompat ke sesi berikutnya.

5. **Tutup Laporan:**
   - Laporkan ringkasan hasil verifikasi nyata (jumlah tes lulus, status build, metrik wajib) dan akhiri dengan kalimat:
     > *"Sesi [N] selesai dan `PROGRESS.md` sudah diperbarui. Silakan buka **Chat Baru** lalu ketik **`lanjut`** (atau **`/lanjut`**) untuk memulai Sesi [N+1]."*