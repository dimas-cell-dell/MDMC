/**
 * `npm run region:gazetteer` — membangun gazetteer kabupaten/kota + kecamatan/desa (N25-3, Track G).
 *
 * DIJALANKAN MANUAL OLEH PEMILIK/AGEN (butuh jaringan; sekali, hasilnya di-commit). Tes dan aplikasi TIDAK memanggil
 * jaringan: mereka hanya membaca `data/gazetteer/*.json`. Sumber: repositori publik `cahyadsn/wilayah` (lisensi MIT;
 * lihat `docs/SUMBER-DATA-WILAYAH.md`). Tidak ada koordinat yang dikarang: titik pusat kabupaten/kota berasal dari berkas
 * sumber apa adanya.
 *
 * Opsi:
 *   --regencies-file=<jalur>   berkas lokal `wilayah_level_1_2.sql` (tanpa unduh)
 *   --wilayah-file=<jalur>     berkas lokal `wilayah.sql` (tanpa unduh)
 *   --date=YYYY-MM-DD          tanggal pembuatan yang dicatat (bawaan: hari ini)
 *   --check                    hanya periksa & cetak ringkasan; tidak menulis berkas
 */
import fs from "node:fs";
import path from "node:path";
import { INDONESIA_38_PROVINCES } from "../src/lib/live/indonesiaGeocoder";
import {
  canonicalProvinceName,
  describeRegencyName,
  parseRegencySql,
  parseSubdistrictSql,
} from "../src/lib/live/regionGazetteerParse";

const SOURCE_REPO = "https://github.com/cahyadsn/wilayah";
const URL_REGENCIES = "https://raw.githubusercontent.com/cahyadsn/wilayah/master/db/wilayah_level_1_2.sql";
const URL_WILAYAH = "https://raw.githubusercontent.com/cahyadsn/wilayah/master/db/wilayah.sql";
const OUT_DIR = path.join(process.cwd(), "data", "gazetteer");

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

async function load(localPath: string | undefined, url: string): Promise<string> {
  if (localPath) return fs.readFileSync(path.resolve(localPath), "utf8");
  const response = await fetch(url, { headers: { "user-agent": "MDIS-RegionGazetteer/1.0 (one-off data build)" } });
  if (!response.ok) throw new Error(`Gagal mengunduh ${url}: HTTP ${response.status}`);
  return response.text();
}

function sourceNote(sql: string): string | null {
  return /note\s*:\s*(.+)/.exec(sql)?.[1]?.trim() ?? null;
}

async function main(): Promise<void> {
  const check = process.argv.includes("--check");
  const date = argValue("date") ?? new Date().toISOString().slice(0, 10);
  const regencySql = await load(argValue("regencies-file"), URL_REGENCIES);
  const wilayahSql = await load(argValue("wilayah-file"), URL_WILAYAH);

  const { provinces, regencies, report } = parseRegencySql(regencySql);
  const provinceByCode = new Map<string, string>();
  const unmapped: string[] = [];
  for (const province of provinces) {
    const canonical = canonicalProvinceName(province.nama, INDONESIA_38_PROVINCES);
    if (canonical) provinceByCode.set(province.kode, canonical);
    else unmapped.push(`${province.kode} ${province.nama}`);
  }
  const mappedApp = new Set(provinceByCode.values());
  const missing = INDONESIA_38_PROVINCES.filter((name) => !mappedApp.has(name));
  if (unmapped.length > 0 || missing.length > 0) {
    throw new Error(`Pemetaan provinsi tidak lengkap. Tak terpetakan: [${unmapped.join("; ")}]; tak ditemukan di sumber: [${missing.join("; ")}]`);
  }

  const sub = parseSubdistrictSql(wilayahSql);
  const regencyRows = regencies.map((r) => {
    const described = describeRegencyName(r.nama);
    const provinsi = provinceByCode.get(r.kode.slice(0, 2));
    if (!provinsi) throw new Error(`Kabupaten ${r.kode} ${r.nama} tanpa provinsi terpetakan`);
    return {
      kode: r.kode,
      nama: described.display,
      inti: described.core,
      jenis: described.kind,
      namaSumber: r.nama,
      provinsi,
      ibukota: r.ibukota,
      lat: r.lat,
      lng: r.lng,
      luasKm2: r.luasKm2,
      penduduk: r.penduduk,
      ...(r.koordinatDikoreksi ? { koordinatDikoreksi: true } : {}),
    };
  });
  const corrected = regencyRows.filter((r) => r.koordinatDikoreksi).map((r) => `${r.kode} ${r.namaSumber}`);

  const subdistricts: Record<string, { kec: string[]; desa: string[] }> = {};
  for (const r of regencies) {
    subdistricts[r.kode] = { kec: sub.kecamatan.get(r.kode) ?? [], desa: sub.desa.get(r.kode) ?? [] };
  }
  const totalKec = Object.values(subdistricts).reduce((n, v) => n + v.kec.length, 0);
  const totalDesa = Object.values(subdistricts).reduce((n, v) => n + v.desa.length, 0);

  const sumber = {
    nama: "Kode dan Data Wilayah Administrasi Indonesia (cahyadsn/wilayah)",
    repositori: SOURCE_REPO,
    lisensi: "MIT",
    berkas: ["db/wilayah_level_1_2.sql", "db/wilayah.sql"],
    catatanSumber: sourceNote(regencySql),
    dihasilkan: date,
    catatan:
      "Koordinat = titik pusat wilayah menurut berkas sumber (BUKAN lokasi kejadian). Dihasilkan skrip `npm run region:gazetteer`; tidak ada nilai yang dikarang. Titik pusat sumber yang berada di luar kotak Indonesia (salah ketik pada sumber) dihitung ulang dari poligon sumber dan ditandai `koordinatDikoreksi`.",
    koordinatDikoreksi: corrected,
  };

  if (corrected.length > 0) console.log(`[region:gazetteer] titik pusat dihitung ulang dari poligon sumber: ${corrected.join("; ")}`);
  console.log(
    `[region:gazetteer] provinsi=${report.provinces} kabupaten/kota=${report.regencies} dilewati=${report.skipped} kecamatan=${totalKec} desa/kelurahan=${totalDesa}`
  );
  if (check) return;

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(OUT_DIR, "regencies.json"),
    `${JSON.stringify({ versi: 1, sumber, regencies: regencyRows }, null, 1)}\n`,
    "utf8"
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "subdistricts.json"),
    `${JSON.stringify({ versi: 1, sumber, wilayah: subdistricts })}\n`,
    "utf8"
  );
  console.log(`[region:gazetteer] tertulis: ${path.join("data", "gazetteer", "regencies.json")} dan subdistricts.json`);
}

main().catch((error: unknown) => {
  console.error("[region:gazetteer] GAGAL:", error instanceof Error ? error.message : error);
  process.exit(1);
});
