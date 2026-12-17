/**
 * N24-2 - pemindai privasi statis (murni + penelusur berkas). Menegakkan AGENTS.md §4.8 dan master L3: tidak ada nama
 * orang nyata, nomor HP nyata, rekening bank nyata, NIK, atau email nyata di repositori.
 *
 * Hanya POLA yang dikenal dicocokkan (bukan klaim bahwa seluruh data bebas PII). Temuan tidak pernah memuat nilai utuh:
 * pratinjau tersamar (awal nilai + "…"). Pengecualian sadar: tambahkan `privacy-scan:allow` pada baris yang sama
 * (mis. contoh nama negatif untuk menguji penolakan nama orang).
 */
import fs from "node:fs";
import path from "node:path";
import { collectScannableFiles, SECRET_SCAN_MAX_BYTES } from "./secretScanFiles";

export const PRIVACY_ALLOW_MARKER = "privacy-scan:allow";

export type PrivacyFindingKind = "telepon" | "rekening" | "nik" | "email" | "nama";

export interface PrivacyFinding {
  kind: PrivacyFindingKind;
  /** Nomor baris 1-based. */
  line: number;
  /** Pratinjau tersamar. */
  preview: string;
}

export interface PrivacyScanContext {
  /** Nama fiktif (huruf kecil): nama lengkap DAN setiap kata (`parseFictionalNames`). */
  fictionalNames: ReadonlySet<string>;
}

export interface RepoPrivacyFinding extends PrivacyFinding {
  file: string;
}

export interface PrivacyReport {
  scannedFiles: number;
  findings: RepoPrivacyFinding[];
}

/** Daftar nama fiktif dari `data/fiktif/nama.csv` (kolom `nama`): nama lengkap + tiap kata, huruf kecil. */
export function parseFictionalNames(csv: string): Set<string> {
  const result = new Set<string>();
  const lines = csv.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const header = (lines.shift() ?? "").split(",").map((cell) => cell.trim().toLowerCase());
  const column = header.indexOf("nama");
  if (column < 0) return result;
  for (const line of lines) {
    const name = (line.split(",")[column] ?? "").trim().toLowerCase();
    if (!name) continue;
    result.add(name);
    for (const part of name.split(/\s+/)) result.add(part);
  }
  return result;
}

function mask(value: string): string {
  return `${value.slice(0, 4)}…`;
}

const FICTIONAL_LINE = /SIMULASI|fiktif/i;
const PHONE = /(?<![0-9A-Za-z.])(?:\+62|62|0)\s?8[1-9][0-9][ -]?[0-9]{3,4}[ -]?[0-9]{2,5}(?![0-9])/g;
const NIK = /(?<![0-9A-Za-z.])[0-9]{16}(?![0-9A-Za-z])/g;
const ACCOUNT = /(?:rekening|no\.? ?rek|norek)[^\r\n]{0,40}?([0-9][0-9 -]{7,}[0-9])/gi;
const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;
const FICTIONAL_EMAIL_DOMAIN = /(?:(?:\.test|\.invalid|\.example|\.local|\.localhost|localhost)$|contoh|(?:^|\.)example\.(?:com|org|net)$)/i;
const HONORIFIC_NAME = /\b(?:Pak|Bapak|Bu|Dr\.|Prof\.|Ir\.|Drs\.|Hj\.|Ustadz|KH)\s+([A-Z][a-z]{2,})(?:\s+([A-Z][a-z]{2,}))?/g;

/** Kata umum yang kebetulan berkapital setelah honorifik (bukan nama orang). */
const NON_NAME_WORDS: ReadonlySet<string> = new Set([
  "hamil", "kota", "kabupaten", "rumah", "sakit", "pusat", "wilayah", "daerah", "cabang", "ranting", "ketua", "sekretaris",
  "bendahara", "koordinator", "operator", "pimpinan", "relawan", "warga", "desa", "dukuh", "kalurahan", "kecamatan",
]);

/** Awalan nama jalan: "Jl. KH Ahmad Dahlan" adalah nama JALAN, bukan orang pribadi. */
const STREET_PREFIX = /(?:\bJl\.?|\bJalan)\s*$/i;

/**
 * Nama resmi fasilitas publik yang memuat gelar tokoh (dipakai apa adanya oleh sumber resmi). Daftar sempit dan eksplisit:
 * hanya string persis ini yang dikecualikan, nama berhonorifik lain tetap terdeteksi.
 */
const KNOWN_FACILITY_NAMES: readonly string[] = ["RS Gigi Dan Mulut UGM Prof. Soedomo"];

function insideKnownFacilityName(line: string, start: number, end: number): boolean {
  for (const name of KNOWN_FACILITY_NAMES) {
    let from = line.indexOf(name);
    while (from >= 0) {
      if (start >= from && end <= from + name.length) return true;
      from = line.indexOf(name, from + 1);
    }
  }
  return false;
}

function isFictionalPhone(match: string): boolean {
  const digits = match.replace(/[^0-9]/g, "");
  return /^(?:0|62)812(?:-?)0000/.test(match.replace(/\s/g, "")) || digits.startsWith("08120000") || digits.startsWith("628120000");
}

/** Memindai satu teks; keluaran terurut menurut baris. */
export function scanTextForPrivacy(text: string, context: PrivacyScanContext): PrivacyFinding[] {
  const findings: PrivacyFinding[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (line.includes(PRIVACY_ALLOW_MARKER)) return;
    const lineNo = index + 1;
    const fictionalLine = FICTIONAL_LINE.test(line);

    for (const m of line.matchAll(PHONE)) {
      if (fictionalLine || isFictionalPhone(m[0])) continue;
      findings.push({ kind: "telepon", line: lineNo, preview: mask(m[0].replace(/[^0-9+]/g, "")) });
    }
    for (const m of line.matchAll(NIK)) {
      findings.push({ kind: "nik", line: lineNo, preview: mask(m[0]) });
    }
    for (const m of line.matchAll(ACCOUNT)) {
      if (fictionalLine || /0000/.test(m[1])) continue;
      findings.push({ kind: "rekening", line: lineNo, preview: mask(m[1].replace(/[^0-9]/g, "")) });
    }
    for (const m of line.matchAll(EMAIL)) {
      if (FICTIONAL_EMAIL_DOMAIN.test(m[1])) continue;
      findings.push({ kind: "email", line: lineNo, preview: mask(m[0]) });
    }
    for (const m of line.matchAll(HONORIFIC_NAME)) {
      const parts = [m[1], m[2]].filter((part): part is string => Boolean(part)).map((part) => part.toLowerCase());
      if (parts.every((part) => context.fictionalNames.has(part) || NON_NAME_WORDS.has(part))) continue;
      const start = m.index ?? 0;
      if (STREET_PREFIX.test(line.slice(0, start))) continue;
      if (insideKnownFacilityName(line, start, start + m[0].length)) continue;
      findings.push({ kind: "nama", line: lineNo, preview: mask(m[0]) });
    }
  });
  return findings;
}

/**
 * Data wilayah administratif publik (N25-3): nama desa/kelurahan resmi seperti "Bu Alam" atau "Pak Tegal" adalah nama
 * TEMPAT, bukan orang. Pola nama berhonorifik dilewati HANYA untuk berkas ini; telepon/NIK/rekening/email tetap dipindai.
 */
const PLACE_NAME_DATA_PREFIX = "data/gazetteer/";

const SELF_FILES: ReadonlySet<string> = new Set(["src/lib/security/privacyScan.ts", "tests/unit/n24-privacy-audit.test.ts"]);

/** Memindai seluruh berkas teks repositori (jalur dan batas ukuran sama dengan pemindai rahasia). */
export function scanRepositoryForPrivacy(rootDir: string): PrivacyReport {
  const csvPath = path.join(rootDir, "data", "fiktif", "nama.csv");
  const fictionalNames = fs.existsSync(csvPath) ? parseFictionalNames(fs.readFileSync(csvPath, "utf8")) : new Set<string>();
  // Pemindai dan tesnya sendiri memuat contoh positif/negatif secara sengaja.
  const files = collectScannableFiles(rootDir).filter((file) => !SELF_FILES.has(file.split(path.sep).join("/")));
  const findings: RepoPrivacyFinding[] = [];
  let scanned = 0;
  for (const relativePath of files) {
    const absolutePath = path.join(rootDir, relativePath);
    let text: string;
    try {
      if (fs.statSync(absolutePath).size > SECRET_SCAN_MAX_BYTES) continue;
      text = fs.readFileSync(absolutePath, "utf8");
    } catch {
      continue;
    }
    scanned += 1;
    const placeNameData = relativePath.split(path.sep).join("/").startsWith(PLACE_NAME_DATA_PREFIX);
    for (const finding of scanTextForPrivacy(text, { fictionalNames })) {
      if (placeNameData && finding.kind === "nama") continue;
      findings.push({ ...finding, file: relativePath });
    }
  }
  return { scannedFiles: scanned, findings };
}
