/**
 * N25-10 - parser MURNI tabel "Laporan Penanganan" BNPB/BPBD yang ditempel manusia (TSV/CSV/titik-koma/pipa/spasi ganda).
 *
 * Karena `bnpb.go.id` menolak klien otomatis (HTTP 403 - tidak dielakkan) dan umpan ArcGIS hanya memuat 30 baris, tabel
 * resmi masuk lewat tangan manusia berwenang. Parser ini TIDAK menyimpan apa pun dan tidak memanggil jaringan: ia hanya
 * mengubah teks menjadi baris terstruktur + peringatan. Semua baris yang dihasilkan baru berstatus USULAN di lapisan
 * penyimpanan; pengesahan per baris dilakukan manusia.
 *
 * Aturan angka: "-" (dan sejenisnya) = KOSONG, bukan 0; "0" tertulis = 0. Titik/koma ribuan dibaca utuh ("1.234" = 1234);
 * desimal pada hitungan orang/rumah ditolak dengan peringatan (tidak dibulatkan diam-diam). Satuan pada sel yang tidak sama
 * dengan kolomnya tidak ditebak. Baris total dikecualikan agar tidak terhitung ganda.
 *
 * Privasi (I-12): pola nomor HP/rekening disamarkan dan dihitung; baris berlabel kontak/narahubung dibuang seluruhnya.
 * Tidak memakai jam sistem, acak, atau jaringan.
 */
import type { ImpactField } from "@/lib/live/impact/impactTypes";
import type { HazardType } from "@/lib/types/incident";

export interface OfficialReportRow {
  /** Urutan baris data (1-based) pada tabel yang ditempel. */
  index: number;
  province: string | null;
  /** Kabupaten/kota (atau nama provinsi bila baris tingkat provinsi), seperti tertulis. */
  regency: string;
  /** Teks jenis kejadian asli ("Banjir & Longsor"). */
  hazardText: string;
  /** Hasil pemetaan; kosong bila tak dikenali. Elemen pertama = utama. */
  hazards: HazardType[];
  values: Partial<Record<ImpactField, number>>;
  /** Baris asli (sudah disamarkan) untuk pratinjau berdampingan. */
  rawLine: string;
  warnings: string[];
}

export interface OfficialReportMeta {
  title: string | null;
  publisher: string | null;
  /** YYYY-MM-DD. */
  documentDate: string | null;
  period: string | null;
}

export type SkippedReason = "total" | "kosong" | "kelompok" | "tak_terurai";

export interface ParsedOfficialReport {
  meta: OfficialReportMeta;
  rows: OfficialReportRow[];
  skipped: Array<{ line: number; text: string; reason: SkippedReason }>;
  warnings: string[];
  privacy: { masked: number; contactLinesDropped: number };
  delimiter: "tab" | "titik-koma" | "pipa" | "koma" | "spasi";
  /** Kolom terbaca: label kepala -> bidang (untuk ditampilkan kepada manusia). */
  columns: Array<{ label: string; target: string }>;
}

export interface OfficialReportOptions {
  title?: string;
  publisher?: string;
  documentDate?: string;
  period?: string;
}

// ---- privasi -----------------------------------------------------------------------------------------------------------

const MASK = "[disamarkan]";
const PHONE_PATTERN = /(?:\+62|\b62|\b0)[\s.-]?8\d{1,3}[\s.-]?\d{3,4}[\s.-]?\d{2,5}\b/g;
const GROUPED_ACCOUNT_PATTERN = /\b\d{4}[\s-]\d{4}[\s-]\d{4}(?:[\s-]\d{1,4})?\b/g;
const RAW_ACCOUNT_PATTERN = /(?<![\d.,])\d{9,19}(?![\d.,])/g;
const CONTACT_LINE_PATTERN = /^\s*(?:cp|c\.p\.|kontak|contact|narahubung|narahubung|hubungi|telp\.?|telepon|tel\.?|hp|wa|whatsapp|pic|penanggung\s+jawab)\b/i;

function maskPrivate(line: string): { text: string; masked: number } {
  let masked = 0;
  const swap = (pattern: RegExp, value: string): string =>
    value.replace(pattern, () => {
      masked += 1;
      return MASK;
    });
  let text = swap(PHONE_PATTERN, line);
  text = swap(GROUPED_ACCOUNT_PATTERN, text);
  text = swap(RAW_ACCOUNT_PATTERN, text);
  return { text, masked };
}

// ---- pemisah ------------------------------------------------------------------------------------------------------------

type Delimiter = ParsedOfficialReport["delimiter"];

function splitDelimited(line: string, separator: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else quoted = !quoted;
    } else if (!quoted && ch === separator) {
      cells.push(current.trim());
      current = "";
    } else current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function splitLine(line: string, delimiter: Delimiter): string[] {
  switch (delimiter) {
    case "tab":
      return splitDelimited(line, "\t");
    case "titik-koma":
      return splitDelimited(line, ";");
    case "pipa":
      return splitDelimited(line, "|").filter((cell, index, all) => !(cell === "" && (index === 0 || index === all.length - 1)));
    case "koma":
      return splitDelimited(line, ",");
    default:
      return line.trim().split(/\s{2,}/).map((cell) => cell.trim());
  }
}

function detectDelimiter(lines: readonly string[]): Delimiter {
  const candidates: Delimiter[] = ["tab", "titik-koma", "pipa", "koma", "spasi"];
  let best: Delimiter = "tab";
  let bestScore = -1;
  for (const candidate of candidates) {
    const score = lines.filter((line) => splitLine(line, candidate).length >= 4).length;
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

// ---- kepala kolom ---------------------------------------------------------------------------------------------------------

type ColumnTarget =
  | { kind: "province" }
  | { kind: "regency" }
  | { kind: "hazard" }
  | { kind: "field"; field: ImpactField }
  | { kind: "kecDesa" };

function norm(value: string): string {
  return value
    .toLowerCase()
    .replace(/[()[\]{}.:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function classifyColumn(rawLabel: string): ColumnTarget | null {
  const label = norm(rawLabel);
  if (!label) return null;
  if (/\bmengungsi\b|\bpengungsi\b/.test(label)) {
    if (/\bkk\b|keluarga/.test(label)) return { kind: "field", field: "mengungsiKk" };
    if (/\bjiwa\b|orang/.test(label)) return { kind: "field", field: "mengungsiJiwa" };
    return null;
  }
  if (/\bmeninggal\b|\btewas\b|korban jiwa|\bmd\b/.test(label)) return { kind: "field", field: "meninggal" };
  if (/\bluka\b/.test(label)) return { kind: "field", field: "lukaLuka" };
  if (/\bhilang\b/.test(label)) return { kind: "field", field: "hilang" };
  if (/rumah|rusak|terendam|hanyut/.test(label)) {
    if (/berat|\brb\b/.test(label)) return { kind: "field", field: "rumahRusakBerat" };
    if (/sedang|\brs\b/.test(label)) return { kind: "field", field: "rumahRusakSedang" };
    if (/ringan|\brr\b/.test(label)) return { kind: "field", field: "rumahRusakRingan" };
    if (/hanyut/.test(label)) return { kind: "field", field: "rumahHanyut" };
    if (/terendam|tergenang/.test(label)) return { kind: "field", field: "rumahTerendam" };
    if (/rusak/.test(label)) return { kind: "field", field: "rumahRusak" };
    return { kind: "field", field: "rumahTerdampak" };
  }
  const hasKec = /kecamatan|\bkec\b/.test(label);
  const hasDesa = /\bdesa\b|kelurahan|\bkel\b/.test(label);
  if (hasKec && hasDesa) return { kind: "kecDesa" };
  if (hasKec) return { kind: "field", field: "kecamatanTerdampak" };
  if (hasDesa) return { kind: "field", field: "desaTerdampak" };
  if (/\bkk\b|kepala keluarga/.test(label)) return { kind: "field", field: "kkTerdampak" };
  if (/\bjiwa\b|\borang\b|penduduk/.test(label)) return { kind: "field", field: "jiwaTerdampak" };
  if (/kejadian|jenis bencana|bencana|peristiwa|jenis/.test(label)) return { kind: "hazard" };
  if (/provinsi|\bprov\b/.test(label)) return { kind: "province" };
  if (/kabupaten|\bkab\b|\bkota\b|wilayah|lokasi|daerah/.test(label)) return { kind: "regency" };
  return null;
}

function targetName(target: ColumnTarget | null): string {
  if (!target) return "(diabaikan)";
  if (target.kind === "field") return target.field;
  return target.kind;
}

const SUBHEADER_PATTERN = /^(kk|jiwa|orang|kepala keluarga|unit|rumah|desa|kecamatan)$/;

function isHeaderCandidate(cells: readonly string[]): boolean {
  const kinds = new Set(cells.map((cell) => classifyColumn(cell)).filter((t): t is ColumnTarget => t !== null).map((t) => (t.kind === "field" ? t.field : t.kind)));
  return kinds.size >= 3 && cells.filter((cell) => classifyColumn(cell)?.kind === "regency").length >= 1;
}

function isSubHeader(cells: readonly string[]): boolean {
  const filled = cells.filter((cell) => cell.trim() !== "");
  if (filled.length < 2) return false;
  return filled.every((cell) => SUBHEADER_PATTERN.test(norm(cell)));
}

// ---- angka --------------------------------------------------------------------------------------------------------------------

const EMPTY_CELL = /^(?:-+|–|—|\.+|n\/?a|tidak ada|nihil|\[disamarkan\])?$/i;

type CountUnit = "kk" | "jiwa" | "rumah" | "kecamatan" | "desa" | "rt" | "rw" | null;

function unitOf(token: string | undefined): CountUnit {
  if (!token) return null;
  const t = token.toLowerCase().replace(/\./g, "");
  if (t === "kk" || t.startsWith("kepala")) return "kk";
  if (t === "jiwa" || t === "orang") return "jiwa";
  if (t === "rumah" || t === "unit") return "rumah";
  if (t.startsWith("kec")) return "kecamatan";
  if (t === "desa" || t.startsWith("kel")) return "desa";
  if (t === "rt") return "rt";
  if (t === "rw") return "rw";
  return null;
}

interface NumberPair {
  value: number | null;
  unit: CountUnit;
  decimal: boolean;
  raw: string;
}

const NUMBER_WITH_UNIT = /(\d[\d.,]*)\s*(kepala keluarga|kk|jiwa|orang|rumah|unit|kecamatan|kec\.?|desa|kelurahan|kel\.?|rt|rw)?/gi;

function parseNumberToken(raw: string): { value: number | null; decimal: boolean } {
  const token = raw.replace(/[.,]+$/, "");
  if (/^\d+$/.test(token)) return { value: Number(token), decimal: false };
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(token)) return { value: Number(token.replace(/[.,]/g, "")), decimal: false };
  if (/^\d+[.,]\d{1,2}$/.test(token)) return { value: null, decimal: true };
  return { value: null, decimal: false };
}

function numberPairs(cell: string): NumberPair[] {
  const pairs: NumberPair[] = [];
  for (const match of cell.matchAll(NUMBER_WITH_UNIT)) {
    const parsed = parseNumberToken(match[1]);
    pairs.push({ value: parsed.value, decimal: parsed.decimal, unit: unitOf(match[2]), raw: match[0].trim() });
  }
  return pairs;
}

const FIELD_COUNT_UNIT: Partial<Record<ImpactField, CountUnit>> = {
  kkTerdampak: "kk",
  mengungsiKk: "kk",
  jiwaTerdampak: "jiwa",
  mengungsiJiwa: "jiwa",
  meninggal: "jiwa",
  lukaLuka: "jiwa",
  hilang: "jiwa",
  rumahTerdampak: "rumah",
  rumahRusak: "rumah",
  rumahRusakBerat: "rumah",
  rumahRusakSedang: "rumah",
  rumahRusakRingan: "rumah",
  rumahTerendam: "rumah",
  rumahHanyut: "rumah",
  kecamatanTerdampak: "kecamatan",
  desaTerdampak: "desa",
};

function readCount(cell: string, expected: CountUnit, label: string, warnings: string[]): number | undefined {
  const text = cell.trim();
  if (EMPTY_CELL.test(text)) return undefined;
  const pairs = numberPairs(text);
  if (pairs.length === 0) {
    warnings.push(`Sel "${text}" pada kolom ${label} bukan angka (diabaikan).`);
    return undefined;
  }
  const matching = pairs.filter((pair) => pair.unit === expected);
  const chosen = matching[0] ?? (pairs.length === 1 && pairs[0].unit === null ? pairs[0] : undefined);
  if (!chosen) {
    warnings.push(`Satuan sel "${text}" tidak sesuai kolom ${label} (diabaikan, tidak ditebak).`);
    return undefined;
  }
  if (chosen.decimal) {
    warnings.push(`Angka desimal "${chosen.raw}" pada kolom ${label} tidak dipakai (hitungan harus bilangan bulat).`);
    return undefined;
  }
  if (chosen.value === null) {
    warnings.push(`Angka "${chosen.raw}" pada kolom ${label} tidak terbaca (diabaikan).`);
    return undefined;
  }
  return chosen.value;
}

// ---- bahaya, tanggal, penerbit -------------------------------------------------------------------------------------------

const HAZARD_RULES: ReadonlyArray<readonly [RegExp, HazardType]> = [
  [/banjir bandang/, "banjir_bandang"],
  [/banjir|genangan|luapan/, "banjir"],
  [/longsor|tanah bergerak|pergerakan tanah|tanah gerak/, "longsor"],
  [/tsunami/, "tsunami"],
  [/likuifaksi/, "likuifaksi"],
  [/gempa/, "gempa"],
  [/erupsi|gunung api|letusan/, "erupsi"],
  [/puting beliung|angin kencang|cuaca ekstrem|angin topan/, "cuaca_ekstrem"],
  [/abrasi|gelombang/, "gelombang_ekstrem"],
  [/kekeringan/, "kekeringan"],
  [/karhutla|kebakaran hutan|kebakaran lahan/, "karhutla"],
];

export function mapHazardText(text: string): HazardType[] {
  const lower = norm(text);
  const hits: Array<{ at: number; hazard: HazardType }> = [];
  for (const [pattern, hazard] of HAZARD_RULES) {
    const match = pattern.exec(lower);
    if (match && !hits.some((hit) => hit.hazard === hazard)) hits.push({ at: match.index, hazard });
  }
  // "banjir bandang" juga cocok "banjir": pertahankan yang lebih spesifik.
  const filtered = hits.some((h) => h.hazard === "banjir_bandang") ? hits.filter((h) => h.hazard !== "banjir") : hits;
  return filtered.sort((a, b) => a.at - b.at).map((hit) => hit.hazard);
}

const MONTHS: Readonly<Record<string, number>> = {
  januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6, juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12,
};

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function parseIndonesianDate(text: string): string | null {
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const long = /\b(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\s+(\d{4})\b/i.exec(text);
  if (long) return `${long[3]}-${pad2(MONTHS[long[2].toLowerCase()])}-${pad2(Number(long[1]))}`;
  const slash = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(text);
  if (slash && Number(slash[2]) >= 1 && Number(slash[2]) <= 12) return `${slash[3]}-${pad2(Number(slash[2]))}-${pad2(Number(slash[1]))}`;
  return null;
}

function detectPublisher(text: string): string | null {
  const bpbd = /\bBPBD(?:\s+(?:Provinsi|Kabupaten|Kota|Kab\.?)?\s*[A-Za-z]+(?:\s+[A-Za-z]+)?)?/.exec(text);
  if (bpbd && /BPBD\s+\S/.test(bpbd[0])) return bpbd[0].trim();
  if (/\bBNPB\b/.test(text)) return "BNPB";
  if (/\bBPBD\b/.test(text)) return "BPBD";
  if (/\bPusdalops\b/i.test(text)) return "Pusdalops";
  return null;
}

const TOTAL_PATTERN = /^(?:jumlah|total|sub\s?total|jml|grand total|rekap(?:itulasi)?)\b/i;

function isTotalRow(cells: readonly string[]): boolean {
  return cells.some((cell, index) => index < 4 && TOTAL_PATTERN.test(norm(cell)));
}

// ---- parser utama ------------------------------------------------------------------------------------------------------------

export function parseOfficialReportTable(input: string, options: OfficialReportOptions = {}): ParsedOfficialReport {
  const warnings: string[] = [];
  const privacy = { masked: 0, contactLinesDropped: 0 };
  const skipped: ParsedOfficialReport["skipped"] = [];

  const sourceLines = input.replace(/\r\n?/g, "\n").split("\n");
  const lines: Array<{ no: number; text: string }> = [];
  sourceLines.forEach((raw, offset) => {
    if (raw.trim() === "") return;
    if (CONTACT_LINE_PATTERN.test(raw)) {
      privacy.contactLinesDropped += 1;
      return;
    }
    const masked = maskPrivate(raw);
    privacy.masked += masked.masked;
    lines.push({ no: offset + 1, text: masked.text });
  });
  if (privacy.masked > 0) {
    warnings.push(`${privacy.masked} pola yang menyerupai nomor telepon/rekening disamarkan dan tidak disimpan.`);
  }
  if (privacy.contactLinesDropped > 0) {
    warnings.push(`${privacy.contactLinesDropped} baris kontak/narahubung dibuang (nama dan nomor kontak tidak disimpan).`);
  }

  const delimiter = detectDelimiter(lines.map((line) => line.text));
  const split = lines.map((line) => ({ ...line, cells: splitLine(line.text, delimiter) }));

  const headerAt = split.findIndex((line, index) => index < 25 && isHeaderCandidate(line.cells));
  const meta: OfficialReportMeta = {
    title: options.title?.trim() || null,
    publisher: options.publisher?.trim() || null,
    documentDate: options.documentDate?.trim() || null,
    period: options.period?.trim() || null,
  };

  const preamble = headerAt >= 0 ? split.slice(0, headerAt) : split.slice(0, 5);
  for (const line of preamble) {
    const text = line.cells.filter((cell) => cell !== "").join(" ");
    if (!text) continue;
    if (!meta.title && !/^(?:tanggal|periode|per\s)/i.test(text)) meta.title = text.slice(0, 200);
    if (!meta.publisher) meta.publisher = detectPublisher(text);
    const period = /^(?:periode|per\s+tanggal)\s*[:-]?\s*(.+)$/i.exec(text);
    if (!options.period && period) meta.period = period[1].trim().slice(0, 120);
    if (!options.documentDate && !meta.documentDate) {
      const date = /^(?:tanggal(?:\s+laporan)?|per)\b/i.test(text) || /laporan/i.test(text) ? parseIndonesianDate(text) : null;
      if (date) meta.documentDate = date;
    }
  }
  if (!meta.documentDate) {
    const any = preamble.map((line) => parseIndonesianDate(line.cells.join(" "))).find((value) => value !== null);
    if (any) meta.documentDate = any;
  }
  if (!meta.publisher) {
    const anyPublisher = preamble.map((line) => detectPublisher(line.cells.join(" "))).find((value) => value !== null);
    if (anyPublisher) meta.publisher = anyPublisher;
  }

  if (headerAt < 0) {
    warnings.push("Kepala tabel tidak dikenali: pastikan baris kepala memuat kolom Kabupaten/Kota, Kejadian, KK/Jiwa, dst.");
    return { meta, rows: [], skipped, warnings, privacy, delimiter, columns: [] };
  }

  // Kepala bertingkat: sel kosong pada baris kepala atas = sel digabung -> label induk dibawa ke kanan.
  const headerCells = split[headerAt].cells;
  let dataStart = headerAt + 1;
  let labels = [...headerCells];
  const next = split[headerAt + 1];
  if (next && isSubHeader(next.cells)) {
    let group = "";
    labels = headerCells.map((cell, column) => {
      if (cell.trim() !== "") group = cell;
      const sub = (next.cells[column] ?? "").trim();
      return sub ? `${group} ${sub}`.trim() : cell;
    });
    // Kolom bersub-kepala yang induknya tidak menaungi sub lain tetap memakai induk saja.
    dataStart = headerAt + 2;
  }
  const targets = labels.map((label) => classifyColumn(label));
  const columns = labels.map((label, index) => ({ label: label.trim() || `(kolom ${index + 1})`, target: targetName(targets[index]) }));
  if (!targets.some((t) => t?.kind === "regency")) {
    warnings.push("Kolom Kabupaten/Kota tidak ditemukan pada kepala tabel.");
    return { meta, rows: [], skipped, warnings, privacy, delimiter, columns };
  }

  const rows: OfficialReportRow[] = [];
  let carryProvince: string | null = null;
  let carryRegency: string | null = null;
  let dataIndex = 0;

  for (const line of split.slice(dataStart)) {
    const cells = line.cells;
    if (cells.every((cell) => EMPTY_CELL.test(cell.trim()))) {
      skipped.push({ line: line.no, text: line.text, reason: "kosong" });
      continue;
    }
    if (isTotalRow(cells)) {
      skipped.push({ line: line.no, text: line.text, reason: "total" });
      continue;
    }
    dataIndex += 1;
    const rowWarnings: string[] = [];
    let province: string | null = null;
    let regency = "";
    let hazardText = "";
    const values: Partial<Record<ImpactField, number>> = {};

    targets.forEach((target, column) => {
      const cell = (cells[column] ?? "").trim();
      if (!target) return;
      const label = labels[column].trim() || `kolom ${column + 1}`;
      if (target.kind === "province") province = EMPTY_CELL.test(cell) ? null : cell;
      else if (target.kind === "regency") regency = EMPTY_CELL.test(cell) ? "" : cell;
      else if (target.kind === "hazard") hazardText = EMPTY_CELL.test(cell) ? "" : cell;
      else if (target.kind === "kecDesa") {
        if (EMPTY_CELL.test(cell)) return;
        const pairs = numberPairs(cell);
        for (const pair of pairs) {
          const field: ImpactField | null = pair.unit === "kecamatan" ? "kecamatanTerdampak" : pair.unit === "desa" ? "desaTerdampak" : null;
          if (!field || pair.value === null) {
            rowWarnings.push(`Bagian "${pair.raw}" pada kolom ${label} tidak punya satuan kecamatan/desa yang jelas (diabaikan).`);
          } else values[field] = pair.value;
        }
      } else {
        const count = readCount(cell, FIELD_COUNT_UNIT[target.field] ?? null, label, rowWarnings);
        if (count !== undefined) values[target.field] = count;
      }
    });

    const hasValues = Object.keys(values).length > 0;
    if (province) carryProvince = province;
    else province = carryProvince;

    // Baris pengelompokan: hanya provinsi terisi, tanpa kabupaten, jenis, maupun angka.
    if (!regency && province && !hazardText && !hasValues) {
      skipped.push({ line: line.no, text: line.text, reason: "kelompok" });
      dataIndex -= 1;
      continue;
    }
    if (regency) carryRegency = regency;
    else if (carryRegency && (hazardText || hasValues)) regency = carryRegency; // sel kabupaten digabung (beberapa kejadian)
    else if (province && hasValues) regency = province; // baris tingkat provinsi

    if (!regency || (!hasValues && !hazardText)) {
      skipped.push({ line: line.no, text: line.text, reason: "tak_terurai" });
      continue;
    }

    const people = values.jiwaTerdampak;
    if (people !== undefined && values.mengungsiJiwa !== undefined && values.mengungsiJiwa > people) {
      rowWarnings.push("Pengungsi (jiwa) lebih besar dari terdampak (jiwa): periksa kolom pada tabel asli.");
    }
    if (values.kkTerdampak !== undefined && people !== undefined && values.kkTerdampak > people) {
      rowWarnings.push("KK terdampak lebih besar dari jiwa terdampak: periksa kolom pada tabel asli.");
    }
    const hazards = mapHazardText(hazardText);
    if (hazards.length === 0) rowWarnings.push(hazardText ? `Jenis kejadian "${hazardText}" tidak dikenali.` : "Jenis kejadian tidak terbaca.");

    rows.push({
      index: dataIndex,
      province,
      regency,
      hazardText,
      hazards,
      values,
      rawLine: line.text,
      warnings: rowWarnings,
    });
  }

  const unparsable = skipped.filter((item) => item.reason === "tak_terurai").length;
  if (unparsable > 0) warnings.push(`${unparsable} baris tidak dapat diurai (kabupaten/kota tidak terbaca) dan tidak diimpor.`);
  if (rows.length === 0) warnings.push("Tidak ada baris data yang dapat diurai dari teks tempelan.");
  return { meta, rows, skipped, warnings, privacy, delimiter, columns };
}
