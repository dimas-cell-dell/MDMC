# Sumber & Lisensi Paket Wilayah DIY (`data/region/diy/`)

> **Status Data:** `SIMULASI — Koordinat Pendekatan` (siap 100% luring untuk prototipe presentasi MDIS Pilot DIY).

## Sumber Referensi & Lisensi Terbuka
1. **Batas Administratif (5 Kabupaten/Kota & 78 Kapanewon/Kemantren):** Mengacu pada klasifikasi wilayah resmi Daerah Istimewa Yogyakarta dan kerangka **HDX COD-AB Indonesia** (Lisensi: **CC BY-IGO**).
2. **Geometri 5 Sungai Utama DIY (Kali Gendol, Kali Boyong, Kali Code, Kali Opak, Kali Oyo):** Mengacu pada jaringan hidrologi **OpenStreetMap** (Lisensi: **ODbL**).
3. **Populasi & Rumah Tangga Wilayah:** Seluruh angka penduduk di `pack.json` dan `admin.geojson` berlabel **`SIMULASI`** untuk keperluan kalibrasi skenario latihan *"Satu Hari di MDMC DIY"* dan tidak dimaksudkan sebagai data sensus resmi BPS/Dukcapil.

## Cakupan Paket Wilayah DIY
- **5 Kabupaten/Kota:** Sleman (17 kapanewon), Bantul (17 kapanewon), Kota Yogyakarta (14 kemantren), Kulon Progo (12 kapanewon), Gunungkidul (18 kapanewon) — total **78 kapanewon/kemantren**.
- **18 Kalurahan Koridor Merapi & DAS Opak–Oyo:** Glagaharjo, Kepuharjo, Umbulharjo, Argomulyo, Wukirsari, Hargobinangun, Pakembinangun, Purwobinangun (Sleman); Trimulyo, Kebonagung, Imogiri, Sriharjo, Selopamioro, Srihardono, Panjangrejo, Seloharjo, Parangtritis, Tirtohargo (Bantul).
- **5 Sungai Utama:** Kali Gendol, Kali Boyong, Kali Code, Kali Opak, Kali Oyo.

## Replikasi Nasional (38 PWM)
Format `RegionPack` ini dirancang agar 37 PWM lain di Indonesia cukup menukar paket `data/region/<provinsi>/` tanpa mengubah mesin domain maupun antarmuka MDIS.
