import fs from "node:fs";
import path from "node:path";
import {
  SECRET_SCAN_MAX_BYTES,
  collectScannableFiles,
  scanRepositoryForSecrets,
} from "../src/lib/security/secretScanFiles";
import { findMojibake } from "../src/lib/security/mojibake";

interface Violation {
  file: string;
  line: number;
  rule: string;
  snippet: string;
}

const FORBIDDEN_DETERMINISM_PATTERNS: ReadonlyArray<{
  name: string;
  regex: RegExp;
}> = [
  { name: "new Date() dilarang di world/ & engines/", regex: /\bnew\s+Date\s*\(/ },
  { name: "Date.now() dilarang di world/ & engines/", regex: /\bDate\.now\s*\(/ },
  {
    name: "Math.random() dilarang di world/ & engines/",
    regex: /\bMath\.random\s*\(/,
  },
];

function collectTsFiles(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) {
    return [];
  }
  const results: string[] = [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (
      entry.isFile() &&
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx"))
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

function stripCommentsPreserveLines(source: string): string {
  let result = "";
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inBlockComment = false;
  let inLineComment = false;

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        result += "\n";
      } else {
        result += " ";
      }
      i += 1;
      continue;
    }

    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        result += "  ";
        i += 2;
      } else {
        result += ch === "\n" ? "\n" : " ";
        i += 1;
      }
      continue;
    }

    if (inSingle) {
      result += ch;
      if (ch === "\\" && i + 1 < source.length) {
        result += next;
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i += 1;
      continue;
    }

    if (inDouble) {
      result += ch;
      if (ch === "\\" && i + 1 < source.length) {
        result += next;
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i += 1;
      continue;
    }

    if (inTemplate) {
      result += ch;
      if (ch === "\\" && i + 1 < source.length) {
        result += next;
        i += 2;
        continue;
      }
      if (ch === "`") inTemplate = false;
      i += 1;
      continue;
    }

    if (ch === "/" && next === "/") {
      inLineComment = true;
      result += "  ";
      i += 2;
      continue;
    }

    if (ch === "/" && next === "*") {
      inBlockComment = true;
      result += "  ";
      i += 2;
      continue;
    }

    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === "`") inTemplate = true;

    result += ch;
    i += 1;
  }

  return result;
}

function checkDeterminismDirs(rootDir: string): Violation[] {
  const violations: Violation[] = [];
  const targets = [
    path.join(rootDir, "src", "lib", "world"),
    path.join(rootDir, "src", "lib", "engines"),
  ];

  for (const dir of targets) {
    const files = collectTsFiles(dir);
    for (const filePath of files) {
      const raw = fs.readFileSync(filePath, "utf8");
      const stripped = stripCommentsPreserveLines(raw);
      const rawLines = raw.split(/\r?\n/);
      const strippedLines = stripped.split(/\r?\n/);

      for (let idx = 0; idx < strippedLines.length; idx += 1) {
        const lineText = strippedLines[idx] ?? "";
        for (const pattern of FORBIDDEN_DETERMINISM_PATTERNS) {
          if (pattern.regex.test(lineText)) {
            violations.push({
              file: path.relative(rootDir, filePath),
              line: idx + 1,
              rule: pattern.name,
              snippet: (rawLines[idx] ?? "").trim(),
            });
          }
        }
      }
    }
  }
  return violations;
}

function checkForbiddenNativePackages(rootDir: string): Violation[] {
  const violations: Violation[] = [];
  const pkgPath = path.join(rootDir, "package.json");
  if (!fs.existsSync(pkgPath)) {
    return violations;
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  const allDeps = {
    ...(pkg.dependencies ?? {}),
    ...(pkg.devDependencies ?? {}),
  };

  for (const banned of ["better-sqlite3", "sqlite3"]) {
    if (banned in allDeps) {
      violations.push({
        file: "package.json",
        line: 1,
        rule: `Pustaka native C++ '${banned}' dilarang (AGENTS.md §2.4)`,
        snippet: `"${banned}": "${allDeps[banned]}"`,
      });
    }
  }
  return violations;
}

/**
 * N21-2 (L3): menolak literal kunci/token berpola dikenal di kode, tes, skrip, dan dokumen. Pesan hanya memuat
 * pratinjau tersamar (4 karakter awal), tidak pernah nilai rahasia utuh. Pengecualian sadar: penanda
 * `secret-scan:allow` pada baris yang sama.
 */
function checkSecrets(rootDir: string): Violation[] {
  return scanRepositoryForSecrets(rootDir).map((finding) => ({
    file: finding.file,
    line: finding.line,
    rule: `Rahasia terdeteksi: ${finding.rule} (gunakan variabel lingkungan, bukan literal)`,
    snippet: finding.preview,
  }));
}

/**
 * Menolak teks rusak ("mojibake": UTF-8 terbaca sebagai Windows-1252, tampil sebagai simbol aneh di layar).
 * Perbaikan otomatis: `npm.cmd run fix:encoding`.
 */
function checkMojibake(rootDir: string): Violation[] {
  const violations: Violation[] = [];
  for (const relativePath of collectScannableFiles(rootDir)) {
    const absolutePath = path.join(rootDir, relativePath);
    let text: string;
    try {
      if (fs.statSync(absolutePath).size > SECRET_SCAN_MAX_BYTES) continue;
      text = fs.readFileSync(absolutePath, "utf8");
    } catch {
      continue;
    }
    for (const hit of findMojibake(text)) {
      violations.push({
        file: relativePath,
        line: hit.line,
        rule: "Teks rusak (UTF-8 terbaca sebagai Windows-1252); jalankan npm.cmd run fix:encoding",
        snippet: `U+${(hit.fixed.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`,
      });
    }
  }
  return violations;
}

function main(): void {
  const rootDir = process.cwd();
  const violations = [
    ...checkDeterminismDirs(rootDir),
    ...checkForbiddenNativePackages(rootDir),
    ...checkSecrets(rootDir),
    ...checkMojibake(rootDir),
  ];

  if (violations.length > 0) {
    console.error(`[check:static] GAGAL — ditemukan ${violations.length} pelanggaran:`);
    for (const v of violations) {
      console.error(`  - ${v.file}:${v.line} [${v.rule}] -> ${v.snippet}`);
    }
    process.exit(1);
  }

  console.log("[check:static] LULUS — 0 pelanggaran determinisme, pagar Windows & literal rahasia.");
}

main();
