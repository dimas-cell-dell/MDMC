/**
 * N21-2 — pemindai rahasia statis (murni, tanpa akses berkas).
 *
 * Tujuan: `npm run check:static` menolak literal kunci/token yang polanya dikenal berada di repositori
 * (L3 §larangan global: rahasia hanya lewat variabel lingkungan). Hanya FORMAT DIKENAL yang dicocokkan — tidak ada
 * heuristik "nama variabel + nilai acak" karena menghasilkan banyak alarm palsu pada kata sandi/token fiktif uji.
 *
 * Keamanan keluaran: temuan TIDAK PERNAH memuat nilai rahasia utuh — hanya 4 karakter awal + "…".
 * Pengecualian sadar (mis. contoh dokumentasi palsu): tambahkan penanda `secret-scan:allow` pada baris yang sama.
 */

export const SECRET_ALLOW_MARKER = "secret-scan:allow";

export interface SecretFinding {
  /** Nama aturan (Bahasa Indonesia) yang cocok. */
  rule: string;
  /** Nomor baris 1-based. */
  line: number;
  /** Pratinjau tersamar (awal nilai + "…"); bukan nilai rahasia utuh. */
  preview: string;
}

interface SecretRule {
  name: string;
  pattern: RegExp;
}

/**
 * Daftar aturan. Setiap pola linear (tanpa kuantifier bersarang) sehingga aman dari backtracking katastrofik.
 * `(?<![A-Za-z0-9])` mencegah kata biasa seperti "task-…", "risk-…", atau "desk-…" terbaca sebagai awalan `sk-`.
 */
const SECRET_RULES: readonly SecretRule[] = [
  { name: "Kunci API Google", pattern: /AIza[0-9A-Za-z_-]{35}/ },
  {
    name: "Kunci API OpenAI/Anthropic (sk-…)",
    pattern: /(?<![A-Za-z0-9])sk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/,
  },
  {
    name: "Token GitHub",
    pattern: /(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/,
  },
  { name: "Token Slack", pattern: /(?<![A-Za-z0-9])xox[abprs]-[A-Za-z0-9-]{10,}/ },
  { name: "Kunci akses AWS", pattern: /(?<![A-Za-z0-9])(?:AKIA|ASIA)[0-9A-Z]{16}(?![A-Za-z0-9])/ },
  {
    name: "Kunci privat PEM",
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/,
  },
  {
    name: "URL libsql dengan authToken",
    pattern: /libsql:\/\/[^\s"'`]*[?&]authToken=[A-Za-z0-9_.-]{8,}/i,
  },
  {
    name: "JWT",
    pattern: /(?<![A-Za-z0-9])eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
  },
  {
    name: "Token bot Telegram",
    pattern: /(?<![A-Za-z0-9])\d{8,10}:[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/,
  },
  {
    name: "MDIS_SESSION_SECRET heksa di-hardcode",
    pattern: /MDIS_SESSION_SECRET\s*[=:]\s*["']?[0-9a-fA-F]{32,}/,
  },
];

/** Menyamarkan nilai: hanya 4 karakter awal yang ditampilkan; nilai pendek disembunyikan seluruhnya. */
export function maskSecret(value: string): string {
  if (value.length <= 8) return "…";
  return `${value.slice(0, 4)}…`;
}

/** Memindai teks per baris; mengembalikan temuan terurut menurut baris lalu urutan aturan. */
export function scanTextForSecrets(text: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const lineText = lines[index] ?? "";
    if (lineText.includes(SECRET_ALLOW_MARKER)) continue;
    for (const rule of SECRET_RULES) {
      const match = rule.pattern.exec(lineText);
      if (match) {
        findings.push({ rule: rule.name, line: index + 1, preview: maskSecret(match[0]) });
      }
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------------------------------------------
// Kebijakan berkas (murni — dipakai pemindai repositori dan diuji tanpa sentuhan disk).
// ---------------------------------------------------------------------------------------------------------------

/** Nama direktori yang tidak pernah dipindai (dependensi, hasil build, data runtime, laporan uji). */
const EXCLUDED_DIRECTORIES: ReadonlySet<string> = new Set([
  "node_modules",
  ".git",
  "data/backup",
  "test-results",
  "playwright-report",
  "coverage",
  "dist",
  "out",
  "_ref",
]);

const SCANNABLE_EXTENSIONS: ReadonlySet<string> = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".md",
  ".yml",
  ".yaml",
  ".toml",
  ".txt",
  ".csv",
  ".css",
  ".html",
  ".sql",
  ".ps1",
  ".sh",
  ".xml",
  ".svg",
  ".geojson",
]);

/** Berkas konfigurasi lingkungan tanpa ekstensi biasa; hanya templat `.env.example` yang dipindai. */
const SCANNABLE_FILENAMES: ReadonlySet<string> = new Set([".env.example", ".gitignore", ".gitattributes"]);

function normalizeSeparators(relativePath: string): string {
  return relativePath.replace(/\\/g, "/");
}

/** True bila direktori ini (jalur relatif, pemisah apa pun) tidak perlu ditelusuri sama sekali. */
export function isExcludedDirectory(relativeDir: string): boolean {
  const normalized = normalizeSeparators(relativeDir).replace(/^\.\//, "");
  if (EXCLUDED_DIRECTORIES.has(normalized)) return true;
  const base = normalized.split("/").pop() ?? normalized;
  if (EXCLUDED_DIRECTORIES.has(base)) return true;
  // `.next`, `.next-verify`, dan varian hasil build lain.
  return base === ".next" || base.startsWith(".next-");
}

/** True bila berkas pada jalur relatif ini layak dipindai (teks kode/dokumen/konfigurasi). */
export function shouldScanFile(relativePath: string): boolean {
  const normalized = normalizeSeparators(relativePath).replace(/^\.\//, "");
  const segments = normalized.split("/");
  const fileName = segments[segments.length - 1] ?? "";
  for (let i = 0; i < segments.length - 1; i += 1) {
    if (isExcludedDirectory(segments.slice(0, i + 1).join("/"))) return false;
  }
  if (SCANNABLE_FILENAMES.has(fileName)) return true;
  // `.env`, `.env.local`, `.env.production`, … berisi rahasia asli pengembang dan tidak pernah dikomit.
  if (fileName === ".env" || fileName.startsWith(".env.")) return false;
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0) return false;
  return SCANNABLE_EXTENSIONS.has(fileName.slice(dot).toLowerCase());
}
