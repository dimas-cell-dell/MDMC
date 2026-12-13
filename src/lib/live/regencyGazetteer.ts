/**
 * Gazetteer kabupaten/kota (514) + kecamatan/desa untuk geocoder berita (N25-3, Track G).
 *
 * Data dibaca dari `data/gazetteer/regencies.json` (kecil; dibundel) dan `data/gazetteer/subdistricts.json` (±1 MB;
 * dimuat MALAS lewat `fs` hanya di sisi server saat pertama dibutuhkan). Keduanya dibangun skrip `npm run region:gazetteer`
 * dari data wilayah publik berlisensi MIT (lihat `docs/SUMBER-DATA-WILAYAH.md`). Tidak ada koordinat yang dikarang:
 * titik pusat kabupaten/kota adalah nilai berkas sumber.
 *
 * MODUL SISI-SERVER: dipakai `newsGeocoder.ts` (jalur berita). Jangan diimpor dari komponen klien.
 */
import fs from "node:fs";
import path from "node:path";
import regenciesJson from "../../../data/gazetteer/regencies.json";
import { INDONESIA_38_PROVINCES } from "@/lib/live/indonesiaGeocoder";

export interface RegencyRecord {
  /** Kode `NN.NN` (BPS/Kemendagri), mis. "35.03". */
  kode: string;
  /** Nama tampilan: "Trenggalek" (kabupaten), "Kota Bima" (kota), "Jakarta Selatan". */
  nama: string;
  /** Nama inti tanpa awalan: "Bima" untuk "Kota Bima" dan "Bima". */
  inti: string;
  jenis: "Kabupaten" | "Kota";
  namaSumber: string;
  /** Ejaan provinsi aplikasi (`INDONESIA_38_PROVINCES`). */
  provinsi: string;
  ibukota: string;
  lat: number;
  lng: number;
  luasKm2: number | null;
  penduduk: number | null;
}

export interface RegencyGazetteerFile {
  versi: number;
  sumber: {
    nama: string;
    repositori: string;
    lisensi: string;
    berkas: string[];
    catatanSumber: string | null;
    dihasilkan: string;
    catatan: string;
  };
  regencies: RegencyRecord[];
}

export const REGENCY_GAZETTEER = regenciesJson as unknown as RegencyGazetteerFile;

export interface SubdistrictEntry {
  kec: string[];
  desa: string[];
}

let subdistrictCache: Map<string, SubdistrictEntry> | null = null;

/** Muat malas daftar kecamatan/desa per kabupaten; berkas hilang ⇒ kosong (kemampuan menurun tanpa melempar). */
export function getSubdistricts(regencyKode: string): SubdistrictEntry {
  if (!subdistrictCache) {
    subdistrictCache = new Map();
    try {
      const raw = fs.readFileSync(path.join(process.cwd(), "data", "gazetteer", "subdistricts.json"), "utf8");
      const parsed = JSON.parse(raw) as { wilayah?: Record<string, SubdistrictEntry> };
      for (const [kode, entry] of Object.entries(parsed.wilayah ?? {})) subdistrictCache.set(kode, entry);
    } catch {
      /* berkas tidak tersedia: nama kecamatan/desa tidak divalidasi, pola berlabel tetap bekerja */
    }
  }
  return subdistrictCache.get(regencyKode) ?? { kec: [], desa: [] };
}

function ensureSubdistrictsLoaded(): Map<string, SubdistrictEntry> {
  getSubdistricts("00.00");
  return subdistrictCache ?? new Map();
}

function norm(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Alias tunggal yang juga kata sehari-hari / nama bahaya: HANYA diterima dengan awalan eksplisit ("Kabupaten", "Kota",
 * "Kab.") atau bila provinsi cocok dengan petunjuk geocoder dasar ("Serang" di berita Banten).
 */
const AMBIGUOUS_BARE_ALIASES: ReadonlySet<string> = new Set(["serang", "batang", "malang", "pati", "banjar", "kota baru"]);

const PROVINCE_NORMALIZED: ReadonlySet<string> = new Set(INDONESIA_38_PROVINCES.map((name) => norm(name)));

interface AliasEntry {
  alias: string;
  regency: RegencyRecord;
  explicit: boolean;
  needsHint: boolean;
}

function buildAliases(): AliasEntry[] {
  const regencies = REGENCY_GAZETTEER.regencies;
  const kabupatenCores = new Set(regencies.filter((r) => r.jenis === "Kabupaten").map((r) => norm(r.inti)));
  const out: AliasEntry[] = [];
  const seen = new Set<string>();
  const push = (alias: string, regency: RegencyRecord, explicit: boolean, needsHint: boolean): void => {
    const key = `${alias}|${regency.kode}`;
    if (!alias || seen.has(key)) return;
    seen.add(key);
    out.push({ alias, regency, explicit, needsHint });
  };
  for (const regency of regencies) {
    const core = norm(regency.inti);
    const isJakarta = /^jakarta /.test(core);
    // Awalan eksplisit.
    if (regency.jenis === "Kabupaten") {
      push(`kabupaten ${core}`, regency, true, false);
      push(`kab ${core}`, regency, true, false);
    } else {
      push(`kota ${core}`, regency, true, false);
      if (isJakarta) push(`kota administrasi ${core}`, regency, true, false);
    }
    // Nama telanjang: kabupaten menang atas kota bernama sama; nama provinsi dan homonim hanya dengan awalan.
    const bareAllowed = regency.jenis === "Kabupaten" || !kabupatenCores.has(core);
    if (!bareAllowed) continue;
    if (PROVINCE_NORMALIZED.has(core)) continue;
    push(core, regency, false, AMBIGUOUS_BARE_ALIASES.has(core));
  }
  // Terpanjang dahulu agar "padang pariaman" / "kota tangerang selatan" menyerap bagian pendeknya.
  return out.sort((a, b) => b.alias.length - a.alias.length || a.alias.localeCompare(b.alias) || a.regency.kode.localeCompare(b.regency.kode));
}

const ALIASES: readonly AliasEntry[] = buildAliases();

export interface RegencyMention {
  regency: RegencyRecord;
  alias: string;
  /** Indeks kemunculan pada teks ternormalisasi (untuk urutan). */
  index: number;
  explicit: boolean;
}

/**
 * Menemukan sebutan kabupaten/kota pada teks (urut kemunculan). `provinceHint` (provinsi hasil geocoder dasar) membuka
 * alias homonim ("Serang", "Malang") hanya bila provinsinya sama. Murni dan deterministik.
 */
export function findRegencyMentions(text: string, provinceHint?: string): RegencyMention[] {
  let working = ` ${norm(text)} `;
  if (working.trim().length === 0) return [];
  const found: RegencyMention[] = [];
  for (const entry of ALIASES) {
    if (entry.needsHint && !entry.explicit && entry.regency.provinsi !== provinceHint) continue;
    const needle = ` ${entry.alias} `;
    let from = 0;
    for (;;) {
      const at = working.indexOf(needle, from);
      if (at < 0) break;
      found.push({ regency: entry.regency, alias: entry.alias, index: at, explicit: entry.explicit });
      // Tutup rentang yang sudah dipakai (spasi pembatas dipertahankan) agar alias lebih pendek tidak mencocokkannya lagi.
      working = `${working.slice(0, at + 1)}${"#".repeat(entry.alias.length)}${working.slice(at + 1 + entry.alias.length)}`;
      from = at + needle.length;
    }
  }
  return found.sort((a, b) => a.index - b.index || a.regency.kode.localeCompare(b.regency.kode));
}

/* -------------------------------------------------------------------------------------------------
 * Kecamatan/kelurahan/desa yang NAMANYA TUNGGAL di seluruh Indonesia
 * ----------------------------------------------------------------------------------------------- */

/** Kata umum yang kebetulan juga nama desa: tidak pernah dipakai untuk menurunkan kabupaten. */
const GENERIC_UNIT_WORDS: ReadonlySet<string> = new Set(
  (
    "bendungan pegunungan perumahan pelabuhan pasar kampung sungai jembatan terminal stasiun bandara hutan gunung pantai " +
    "banjir longsor genangan luapan tanggul kolam waduk permukiman pemukiman kompleks komplek sekolah masjid gereja"
  ).split(" ")
);

/** Kata penanda lokatif yang boleh mendahului nama kecamatan/kelurahan/desa tanpa label eksplisit. */
const LOCATIVE_CUES: ReadonlySet<string> = new Set([
  "di", "dari", "desa", "kelurahan", "kel", "kecamatan", "kec", "dusun", "dukuh", "kampung", "kalurahan", "kapanewon", "nagari",
  "wilayah", "kawasan", "sekitar", "daerah",
]);

let subunitIndex: Map<string, Set<string>> | null = null;

function getSubunitIndex(): Map<string, Set<string>> {
  if (subunitIndex) return subunitIndex;
  const index = new Map<string, Set<string>>();
  for (const [kode, entry] of ensureSubdistrictsLoaded()) {
    for (const name of [...entry.kec, ...entry.desa]) {
      const key = norm(name);
      if (key.replace(/ /g, "").length < 5 || GENERIC_UNIT_WORDS.has(key)) continue;
      const set = index.get(key) ?? new Set<string>();
      set.add(kode);
      index.set(key, set);
    }
  }
  subunitIndex = index;
  return index;
}

export interface SubunitMention {
  regency: RegencyRecord;
  /** Nama resmi (ejaan data wilayah) yang cocok. */
  unit: string;
}

const REGENCY_BY_KODE: ReadonlyMap<string, RegencyRecord> = new Map(REGENCY_GAZETTEER.regencies.map((r) => [r.kode, r]));

/**
 * Menurunkan kabupaten/kota dari nama kecamatan/kelurahan/desa yang hanya ada di SATU kabupaten/kota di Indonesia
 * ("Cipete Utara" -> Jakarta Selatan). Syarat: ditulis berhuruf kapital pada teks asli, bukan kata umum, dan (bila
 * `provinceHint` ada) provinsinya cocok. Nama yang ada di lebih dari satu kabupaten ("Gemaharjo") TIDAK menurunkan apa pun.
 */
export function findUniqueSubunitMention(originalText: string, provinceHint?: string): SubunitMention | undefined {
  const index = getSubunitIndex();
  if (index.size === 0) return undefined;
  const tokens = originalText.split(/\s+/).map((t) => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ""));
  const capitalized = (token: string): boolean => /^[A-Z][A-Za-z0-9'-]*$/.test(token);
  for (let start = 0; start < tokens.length; start += 1) {
    if (!capitalized(tokens[start])) continue;
    const before = start > 0 ? norm(tokens[start - 1]) : "";
    const hasCue = LOCATIVE_CUES.has(before);
    let end = start;
    while (end + 1 < tokens.length && end - start < 2 && capitalized(tokens[end + 1])) end += 1;
    for (let stop = end; stop >= start; stop -= 1) {
      const phrase = tokens.slice(start, stop + 1).join(" ");
      // Kata biasa kebetulan nama desa ("Puluhan", "Warga"): nama SATU kata hanya dipakai bila didahului penanda lokatif.
      if (!hasCue && stop === start) continue;
      const kodes = index.get(norm(phrase));
      if (!kodes || kodes.size !== 1) continue;
      const regency = REGENCY_BY_KODE.get([...kodes][0]);
      if (!regency) continue;
      if (provinceHint && regency.provinsi !== provinceHint) continue;
      return { regency, unit: phrase };
    }
  }
  return undefined;
}
