/**
 * Parser murni berkas SQL data wilayah publik (N25-3, Track G) — dipakai skrip `region:gazetteer` dan tes.
 *
 * Sumber (lisensi MIT, atribusi di `docs/SUMBER-DATA-WILAYAH.md`): repositori publik `cahyadsn/wilayah`, berkas
 * `db/wilayah_level_1_2.sql` (provinsi + kabupaten/kota: kode, nama, ibu kota, titik pusat lat/lng, luas km², penduduk)
 * dan `db/wilayah.sql` (kode + nama seluruh tingkat sampai desa/kelurahan; tanpa koordinat). Modul ini TIDAK
 * mengakses jaringan dan TIDAK mengarang nilai: baris yang tidak dapat diurai dilewati dan dihitung.
 *
 * MODUL DAUN dan murni (tanpa `fs`/jaringan/jam) sehingga aman diimpor tes.
 */

export interface ParsedProvince {
  kode: string;
  nama: string;
  lat: number | null;
  lng: number | null;
}

export interface ParsedRegency {
  kode: string; // "35.03"
  nama: string; // "Kabupaten Trenggalek" (apa adanya di sumber)
  ibukota: string;
  lat: number;
  lng: number;
  luasKm2: number | null;
  penduduk: number | null;
  /** Benar bila titik pusat sumber di luar kotak Indonesia lalu dihitung ulang dari poligon sumber (tidak dikarang). */
  koordinatDikoreksi?: boolean;
}

export interface ParsedSubdistricts {
  /** kode kabupaten ("35.03") -> nama kecamatan unik (terurut). */
  kecamatan: Map<string, string[]>;
  /** kode kabupaten -> nama desa/kelurahan unik (terurut). */
  desa: Map<string, string[]>;
}

export interface RegionParseReport {
  provinces: number;
  regencies: number;
  skipped: number;
}

const SQL_STRING = String.raw`'((?:[^'\\]|\\.|'')*)'`;

function unescapeSql(raw: string): string {
  return raw.replace(/\\'/g, "'").replace(/''/g, "'").replace(/\\\\/g, "\\");
}

const PROVINCE_ROW = new RegExp(
  String.raw`^\('(\d{2})',${SQL_STRING},${SQL_STRING},\s*(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)`
);
const REGENCY_ROW = new RegExp(
  String.raw`^\('(\d{2}\.\d{2})',${SQL_STRING},${SQL_STRING},\s*(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?),\s*(?:-?\d+(?:\.\d+)?),\s*(?:-?\d+),\s*(-?\d+(?:\.\d+)?|NULL),\s*(-?\d+(?:\.\d+)?|NULL)`
);

/** Kotak kasar kepulauan Indonesia (lintang -12..7, bujur 94..142): titik di luarnya pasti salah ketik pada sumber. */
export function isInsideIndonesiaBox(lat: number, lng: number): boolean {
  return lat >= -12 && lat <= 7 && lng >= 94 && lng <= 142;
}

/** Titik tengah kotak-batas dari poligon `[[lat,lng],...]` pada sebuah baris sumber; `null` bila tak terbaca. */
function polygonBoundsCenter(line: string): [number, number] | null {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const m of line.matchAll(/\[(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)\]/g)) {
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (!isInsideIndonesiaBox(lat, lng)) continue;
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
  }
  if (!Number.isFinite(minLat)) return null;
  return [(minLat + maxLat) / 2, (minLng + maxLng) / 2];
}

function numberOrNull(raw: string): number | null {
  if (raw === "NULL") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/** Mengurai `wilayah_level_1_2.sql`: provinsi (kode 2 digit) dan kabupaten/kota (kode `NN.NN`). */
export function parseRegencySql(sql: string): { provinces: ParsedProvince[]; regencies: ParsedRegency[]; report: RegionParseReport } {
  const provinces: ParsedProvince[] = [];
  const regencies: ParsedRegency[] = [];
  let skipped = 0;
  for (const line of sql.split(/\r?\n/)) {
    if (!line.startsWith("('")) continue;
    const reg = REGENCY_ROW.exec(line);
    if (reg) {
      const lat = Number(reg[4]);
      const lng = Number(reg[5]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        skipped += 1;
        continue;
      }
      let finalLat = lat;
      let finalLng = lng;
      let corrected = false;
      if (!isInsideIndonesiaBox(lat, lng)) {
        const center = polygonBoundsCenter(line);
        if (!center) {
          skipped += 1;
          continue;
        }
        [finalLat, finalLng] = center;
        corrected = true;
      }
      regencies.push({
        kode: reg[1],
        nama: unescapeSql(reg[2]).trim(),
        ibukota: unescapeSql(reg[3]).trim(),
        lat: finalLat,
        lng: finalLng,
        luasKm2: numberOrNull(reg[6]),
        penduduk: numberOrNull(reg[7]),
        ...(corrected ? { koordinatDikoreksi: true } : {}),
      });
      continue;
    }
    const prov = PROVINCE_ROW.exec(line);
    if (prov) {
      provinces.push({
        kode: prov[1],
        nama: unescapeSql(prov[2]).trim(),
        lat: Number.isFinite(Number(prov[4])) ? Number(prov[4]) : null,
        lng: Number.isFinite(Number(prov[5])) ? Number(prov[5]) : null,
      });
      continue;
    }
    skipped += 1;
  }
  return { provinces, regencies, report: { provinces: provinces.length, regencies: regencies.length, skipped } };
}

const NAME_ROW = new RegExp(String.raw`^\('([\d.]+)',${SQL_STRING}\)`);

/** Mengurai `wilayah.sql`: kecamatan (kode `NN.NN.NN`) dan desa/kelurahan (kode `NN.NN.NN.NNNN`) per kabupaten. */
export function parseSubdistrictSql(sql: string): ParsedSubdistricts {
  const kec = new Map<string, Set<string>>();
  const desa = new Map<string, Set<string>>();
  for (const line of sql.split(/\r?\n/)) {
    if (!line.startsWith("('")) continue;
    const m = NAME_ROW.exec(line);
    if (!m) continue;
    const segments = m[1].split(".");
    if (segments.length !== 3 && segments.length !== 4) continue;
    const regencyKode = `${segments[0]}.${segments[1]}`;
    const name = unescapeSql(m[2]).trim();
    if (!name) continue;
    const target = segments.length === 3 ? kec : desa;
    const set = target.get(regencyKode) ?? new Set<string>();
    set.add(name);
    target.set(regencyKode, set);
  }
  const finish = (source: Map<string, Set<string>>): Map<string, string[]> =>
    new Map([...source.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, [...v].sort((a, b) => a.localeCompare(b))]));
  return { kecamatan: finish(kec), desa: finish(desa) };
}

/** Ejaan sumber -> ejaan aplikasi (`INDONESIA_38_PROVINCES`): "Sumatera" -> "Sumatra", "Daerah Khusus Ibukota Jakarta" -> "DKI Jakarta", "DI Yogyakarta". */
export function canonicalProvinceName(sourceName: string, appProvinces: readonly string[]): string | null {
  const norm = (value: string): string =>
    value
      .toLowerCase()
      .replace(/sumatera/g, "sumatra")
      .replace(/\bdi yogyakarta\b/g, "daerah istimewa yogyakarta")
      .replace(/\bdaerah khusus ibukota jakarta\b/g, "dki jakarta")
      .replace(/\s+/g, " ")
      .trim();
  const target = norm(sourceName);
  return appProvinces.find((name) => norm(name) === target) ?? null;
}

export type RegencyKind = "Kabupaten" | "Kota";

/**
 * Nama tampilan & nama inti: "Kabupaten Trenggalek" -> {display:"Trenggalek", core:"Trenggalek", kind:"Kabupaten"};
 * "Kota Bima" -> {display:"Kota Bima", core:"Bima", kind:"Kota"}; "Kota Administrasi Jakarta Selatan" ->
 * {display:"Jakarta Selatan", core:"Jakarta Selatan", kind:"Kota"}; "Kabupaten Administrasi Kepulauan Seribu" ->
 * {display:"Kepulauan Seribu", ...}.
 */
export function describeRegencyName(sourceName: string): { display: string; core: string; kind: RegencyKind } {
  const name = sourceName.trim().replace(/\s+/g, " ");
  const administrasi = /^(?:Kota|Kabupaten) Administrasi\s+(.+)$/i.exec(name);
  if (administrasi) {
    return { display: administrasi[1], core: administrasi[1], kind: /^kota/i.test(name) ? "Kota" : "Kabupaten" };
  }
  const kota = /^Kota\s+(.+)$/i.exec(name);
  if (kota) return { display: `Kota ${kota[1]}`, core: kota[1], kind: "Kota" };
  const kab = /^Kabupaten\s+(.+)$/i.exec(name);
  if (kab) return { display: kab[1], core: kab[1], kind: "Kabupaten" };
  return { display: name, core: name, kind: "Kabupaten" };
}
