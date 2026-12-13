/**
 * N25-6 - kalibrasi empiris rasio dampak dari riwayat kejadian BNPB (ekspor DIBI yang diunduh pemilik; prompt N25 §3.8.3).
 * Modul murni (tanpa fs, tanpa jam): deterministik. Tidak ada isi ekspor yang dikarang; tes memakai fixture sintetis.
 *
 * Per jenis bahaya dihitung kuantil P10/P25/P50/P75/P90, jumlah sampel `n`, dan periode data. Rentang "tipikal" =
 * P25-P75; "batas lebar" = P10-P90. Kategori dengan n < 30 memakai kategori induk atau nonaktif. Back-test: 20% kejadian
 * disisihkan berdasarkan hash id (deterministik); cakupan interval P10-P90 target >= 70%.
 */
import { normalizeHeader, parseCsvNumber, parseCsvText } from "@/lib/live/exposure/csv";
import { quantile } from "@/lib/live/exposure/intervalMath";

export const MIN_SAMPLES_PER_CATEGORY = 30;
export const BACKTEST_TARGET_COVERAGE = 0.7;

export type RatioKey =
  | "mengungsiPerTerdampak"
  | "terendamPerKk"
  | "rusakPerTerendam"
  | "korbanPerTerdampak"
  | "fraksiTerdampakDesa";

export const RATIO_KEYS: readonly RatioKey[] = [
  "mengungsiPerTerdampak",
  "terendamPerKk",
  "rusakPerTerendam",
  "korbanPerTerdampak",
  "fraksiTerdampakDesa",
];

export interface DibiRow {
  /** Identitas deterministik berbasis isi baris (bukan nomor baris). */
  id: string;
  tanggal: string;
  kabupaten: string;
  hazard: string;
  meninggal: number;
  hilang: number;
  luka: number;
  terdampak: number;
  mengungsi: number;
  rusakBerat: number;
  rusakSedang: number;
  rusakRingan: number;
  terendam: number;
  fasilitas: number;
  kk: number | null;
  pendudukDesa: number | null;
}

export interface ParsedDibi {
  rows: DibiRow[];
  errors: string[];
  /** Baris dengan jenis bencana di luar cakupan (mis. konflik sosial). */
  diabaikan: number;
}

const HAZARD_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/banjir\s*bandang|galodo/, "banjir_bandang"],
  [/lahar/, "lahar_dingin"],
  [/banjir/, "banjir"],
  [/longsor|tanah\s*bergerak/, "longsor"],
  [/likuifaksi|pencairan\s*tanah/, "likuifaksi"],
  [/gempa/, "gempa"],
  [/tsunami/, "tsunami"],
  [/erupsi|gunung\s*api|letusan/, "erupsi"],
  [/cuaca\s*ekstrem|puting\s*beliung|angin\s*kencang/, "cuaca_ekstrem"],
  [/gelombang|abrasi|rob/, "gelombang_ekstrem"],
  [/kekeringan/, "kekeringan"],
  [/kebakaran\s*hutan|karhutla|kebakaran\s*lahan/, "karhutla"],
];

export function hazardFromDibi(jenis: string): string | null {
  const text = jenis.trim().toLowerCase();
  for (const [pattern, hazard] of HAZARD_PATTERNS) if (pattern.test(text)) return hazard;
  return null;
}

/** Kategori induk untuk jenis bahaya dengan sampel < 30. */
export const PARENT_CATEGORY: Readonly<Record<string, string | undefined>> = {
  banjir_bandang: "banjir",
  lahar_dingin: "banjir",
  likuifaksi: "longsor",
  tsunami: "gempa",
};

const COLUMN_ALIASES: Readonly<Record<string, readonly string[]>> = {
  tanggal: ["tanggal", "tgl", "tanggal_kejadian"],
  kabupaten: ["kabupaten", "kabupaten_kota", "kab_kota", "kota_kabupaten"],
  jenis: ["jenis_bencana", "jenis", "kejadian", "jenis_kejadian"],
  meninggal: ["meninggal", "korban_meninggal"],
  hilang: ["hilang", "korban_hilang"],
  luka: ["luka", "luka_luka", "korban_luka"],
  terdampak: ["terdampak", "menderita", "menderita_dan_terdampak", "jiwa_terdampak", "terdampak_jiwa"],
  mengungsi: ["mengungsi", "pengungsi", "jiwa_mengungsi"],
  rusakBerat: ["rumah_rusak_berat", "rusak_berat"],
  rusakSedang: ["rumah_rusak_sedang", "rusak_sedang"],
  rusakRingan: ["rumah_rusak_ringan", "rusak_ringan"],
  terendam: ["rumah_terendam", "terendam"],
  fasilitas: ["fasilitas", "fasilitas_rusak"],
  kk: ["kk", "terdampak_kk", "kk_terdampak"],
  pendudukDesa: ["penduduk_desa", "penduduk_wilayah"],
};

const REQUIRED_KEYS = ["tanggal", "kabupaten", "jenis", "terdampak"] as const;

function normalizeDate(raw: string): string | null {
  const value = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  if (local) return `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`;
  return null;
}

export function parseDibiCsv(text: string): ParsedDibi {
  const table = parseCsvText(text);
  const out: ParsedDibi = { rows: [], errors: [], diabaikan: 0 };
  if (table.length === 0) return { ...out, errors: ["berkas kosong"] };
  const header = table[0].map(normalizeHeader);
  const position = (key: string): number => {
    for (const alias of COLUMN_ALIASES[key] ?? []) {
      const at = header.indexOf(alias);
      if (at >= 0) return at;
    }
    return -1;
  };
  const missing = REQUIRED_KEYS.filter((key) => position(key) < 0);
  if (missing.length > 0) return { ...out, errors: [`kolom wajib hilang: ${missing.join(", ")}`] };

  const seen = new Map<string, number>();
  for (let r = 1; r < table.length; r += 1) {
    const cells = table[r];
    const line = r + 1;
    const cell = (key: string): string => {
      const at = position(key);
      return at < 0 ? "" : (cells[at] ?? "");
    };
    const hazard = hazardFromDibi(cell("jenis"));
    if (!hazard) {
      out.diabaikan += 1;
      continue;
    }
    const tanggal = normalizeDate(cell("tanggal"));
    if (!tanggal) {
      out.errors.push(`baris ${line}: tanggal "${cell("tanggal")}" tidak dikenal (pakai YYYY-MM-DD atau DD/MM/YYYY)`);
      continue;
    }
    const num = (key: string): number | null | undefined => parseCsvNumber(cell(key));
    const counts = ["meninggal", "hilang", "luka", "terdampak", "mengungsi", "rusakBerat", "rusakSedang", "rusakRingan", "terendam", "fasilitas"] as const;
    const parsedCounts: Record<string, number> = {};
    let bad: string | null = null;
    for (const key of counts) {
      const value = num(key);
      if (value === undefined || (value !== null && value < 0)) bad = key;
      else parsedCounts[key] = value ?? 0;
    }
    const kk = num("kk");
    const pendudukDesa = num("pendudukDesa");
    if (kk === undefined || pendudukDesa === undefined) bad = bad ?? (kk === undefined ? "kk" : "penduduk_desa");
    if (bad) {
      out.errors.push(`baris ${line}: angka tidak valid pada kolom ${bad}`);
      continue;
    }
    const kabupaten = cell("kabupaten").trim();
    const base = `${tanggal}|${kabupaten}|${hazard}`;
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    out.rows.push({
      id: `${base}|${occurrence}`,
      tanggal,
      kabupaten,
      hazard,
      meninggal: parsedCounts.meninggal,
      hilang: parsedCounts.hilang,
      luka: parsedCounts.luka,
      terdampak: parsedCounts.terdampak,
      mengungsi: parsedCounts.mengungsi,
      rusakBerat: parsedCounts.rusakBerat,
      rusakSedang: parsedCounts.rusakSedang,
      rusakRingan: parsedCounts.rusakRingan,
      terendam: parsedCounts.terendam,
      fasilitas: parsedCounts.fasilitas,
      kk: kk ?? null,
      pendudukDesa: pendudukDesa ?? null,
    });
  }
  return out;
}

/** Hash FNV-1a 32-bit: pembagian latih/uji deterministik berdasarkan id (bukan urutan baris). */
export function isHoldout(id: string): boolean {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % 5 === 0;
}

export interface RatioStats {
  n: number;
  p10: number | null;
  p25: number | null;
  p50: number | null;
  p75: number | null;
  p90: number | null;
  /** Rentang yang dipakai turunan: P25-P75; bila back-test melebarkan => min-maks; null bila tak dapat dipakai. */
  rentang: [number, number] | null;
  aktif: boolean;
}

export interface BacktestResult {
  nTrain: number;
  nTest: number;
  medianRelError: number | null;
  /** Porsi nilai uji yang jatuh dalam P10-P90 latih (target >= 0,7). */
  coverage: number | null;
  status: "lulus" | "dilebarkan" | "nonaktif" | "tidak_cukup";
  widened?: { p10: number; p90: number };
}

export interface CategoryCalibration {
  n: number;
  aktif: boolean;
  dariKategori?: string;
  peringatan?: string;
  rasio: Record<RatioKey, RatioStats>;
  backtest: Record<string, BacktestResult | undefined>;
}

export interface CalibrationFile {
  versi: 1;
  minSampel: number;
  periode: { dari: string; sampai: string } | null;
  nTotal: number;
  kategori: Record<string, CategoryCalibration>;
}

export function coverageOf(range: { p10: number; p90: number }, test: readonly number[]): number {
  if (test.length === 0) return 0;
  return test.filter((value) => value >= range.p10 && value <= range.p90).length / test.length;
}

function median(values: readonly number[]): number {
  return quantile([...values].sort((a, b) => a - b), 0.5);
}

/** Back-test satu rasio: kuantil dari data latih, diuji pada data sisihan. */
export function applyBacktest(train: readonly number[], test: readonly number[]): BacktestResult {
  const sortedTrain = [...train].sort((a, b) => a - b);
  if (sortedTrain.length === 0 || test.length === 0) {
    return { nTrain: sortedTrain.length, nTest: test.length, medianRelError: null, coverage: null, status: "tidak_cukup" };
  }
  const p10 = quantile(sortedTrain, 0.1);
  const p90 = quantile(sortedTrain, 0.9);
  const coverage = coverageOf({ p10, p90 }, test);
  const predicted = quantile(sortedTrain, 0.5);
  const relErrors = test.filter((value) => value > 0).map((value) => Math.abs(predicted - value) / value);
  const medianRelError = relErrors.length > 0 ? median(relErrors) : null;
  const base = { nTrain: sortedTrain.length, nTest: test.length, medianRelError, coverage };
  if (coverage >= BACKTEST_TARGET_COVERAGE) return { ...base, status: "lulus" };
  const widened = { p10: sortedTrain[0], p90: sortedTrain[sortedTrain.length - 1] };
  if (coverageOf(widened, test) >= BACKTEST_TARGET_COVERAGE) return { ...base, status: "dilebarkan", widened };
  return { ...base, status: "nonaktif" };
}

function ratioValues(row: DibiRow, key: RatioKey): number | null {
  switch (key) {
    case "mengungsiPerTerdampak":
      return row.terdampak > 0 && row.mengungsi > 0 ? row.mengungsi / row.terdampak : null;
    case "terendamPerKk":
      return row.kk !== null && row.kk > 0 && row.terendam > 0 ? row.terendam / row.kk : null;
    case "rusakPerTerendam": {
      const rusak = row.rusakBerat + row.rusakSedang + row.rusakRingan;
      return row.terendam > 0 && rusak > 0 ? rusak / row.terendam : null;
    }
    case "korbanPerTerdampak": {
      const korban = row.meninggal + row.hilang + row.luka;
      return row.terdampak > 0 && korban > 0 ? korban / row.terdampak : null;
    }
    case "fraksiTerdampakDesa": {
      if (row.pendudukDesa === null || !(row.pendudukDesa > 0) || !(row.terdampak > 0)) return null;
      const fraction = row.terdampak / row.pendudukDesa;
      return fraction <= 1 ? fraction : null;
    }
    default:
      return null;
  }
}

function emptyStats(): RatioStats {
  return { n: 0, p10: null, p25: null, p50: null, p75: null, p90: null, rentang: null, aktif: false };
}

function calibrateCategory(rows: readonly DibiRow[]): CategoryCalibration {
  const rasio = {} as Record<RatioKey, RatioStats>;
  const backtest: Record<string, BacktestResult | undefined> = {};
  for (const key of RATIO_KEYS) {
    const points = rows
      .map((row) => ({ id: row.id, value: ratioValues(row, key) }))
      .filter((point): point is { id: string; value: number } => point.value !== null);
    if (points.length === 0) {
      rasio[key] = emptyStats();
      continue;
    }
    const all = points.map((point) => point.value).sort((a, b) => a - b);
    const stats: RatioStats = {
      n: all.length,
      p10: quantile(all, 0.1),
      p25: quantile(all, 0.25),
      p50: quantile(all, 0.5),
      p75: quantile(all, 0.75),
      p90: quantile(all, 0.9),
      rentang: null,
      aktif: all.length >= MIN_SAMPLES_PER_CATEGORY,
    };
    stats.rentang = stats.aktif ? [stats.p25 as number, stats.p75 as number] : null;
    if (stats.aktif) {
      const train = points.filter((point) => !isHoldout(point.id)).map((point) => point.value);
      const test = points.filter((point) => isHoldout(point.id)).map((point) => point.value);
      const result = applyBacktest(train, test);
      backtest[key] = result;
      if (result.status === "nonaktif") {
        stats.aktif = false;
        stats.rentang = null;
      } else if (result.status === "dilebarkan") {
        stats.rentang = [all[0], all[all.length - 1]];
      }
    }
    rasio[key] = stats;
  }
  return { n: rows.length, aktif: true, rasio, backtest };
}

export function buildCalibration(rows: readonly DibiRow[]): CalibrationFile {
  const byHazard = new Map<string, DibiRow[]>();
  for (const row of rows) {
    const list = byHazard.get(row.hazard);
    if (list) list.push(row);
    else byHazard.set(row.hazard, [row]);
  }
  const kategori: Record<string, CategoryCalibration> = {};
  const hazards = [...byHazard.keys()].sort();
  for (const hazard of hazards) kategori[hazard] = calibrateCategory(byHazard.get(hazard) as DibiRow[]);

  // n < 30: induk bila induknya cukup sampel, selain itu nonaktif dengan peringatan.
  for (const hazard of hazards) {
    const own = kategori[hazard];
    if (own.n >= MIN_SAMPLES_PER_CATEGORY) continue;
    const parentKey = PARENT_CATEGORY[hazard];
    const parent = parentKey ? kategori[parentKey] : undefined;
    if (parent && parent.n >= MIN_SAMPLES_PER_CATEGORY) {
      kategori[hazard] = { ...own, aktif: true, dariKategori: parentKey, rasio: parent.rasio, backtest: parent.backtest };
    } else {
      kategori[hazard] = {
        ...own,
        aktif: false,
        peringatan: `n < ${MIN_SAMPLES_PER_CATEGORY} (n=${own.n}) dan tidak ada kategori induk yang cukup; turunan tetap memakai konstanta ASUMSI`,
      };
    }
  }

  const dates = rows.map((row) => row.tanggal).sort();
  return {
    versi: 1,
    minSampel: MIN_SAMPLES_PER_CATEGORY,
    periode: dates.length > 0 ? { dari: dates[0], sampai: dates[dates.length - 1] } : null,
    nTotal: rows.length,
    kategori,
  };
}
