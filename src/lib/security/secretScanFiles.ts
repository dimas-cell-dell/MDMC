/**
 * N21-2 — penelusur berkas untuk pemindai rahasia (sisi disk). Memakai `node:path` untuk seluruh jalur
 * (AGENTS.md §2.3). Dipanggil oleh `scripts/check-static.ts` dan oleh tes repositori bersih.
 */
import fs from "node:fs";
import path from "node:path";
import { isExcludedDirectory, scanTextForSecrets, shouldScanFile, type SecretFinding } from "./secretScan";

export interface RepoSecretFinding extends SecretFinding {
  /** Jalur relatif terhadap akar repositori (pemisah OS). */
  file: string;
}

/** Berkas teks lebih besar dari ini dilewati (bukan sumber kode; menjaga `check:static` tetap cepat). */
export const SECRET_SCAN_MAX_BYTES = 2 * 1024 * 1024;

/** Mengumpulkan jalur relatif berkas yang dipindai di bawah `rootDir`, terurut agar keluaran deterministik. */
export function collectScannableFiles(rootDir: string): string[] {
  const results: string[] = [];
  const walk = (relativeDir: string): void => {
    const absoluteDir = relativeDir === "" ? rootDir : path.join(rootDir, relativeDir);
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absoluteDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const relativePath = relativeDir === "" ? entry.name : path.join(relativeDir, entry.name);
      if (entry.isDirectory()) {
        if (!isExcludedDirectory(relativePath)) walk(relativePath);
      } else if (entry.isFile() && shouldScanFile(relativePath)) {
        results.push(relativePath);
      }
    }
  };
  walk("");
  return results.sort();
}

/** Memindai seluruh berkas yang layak; berkas tak terbaca atau terlalu besar dilewati diam-diam. */
export function scanRepositoryForSecrets(rootDir: string): RepoSecretFinding[] {
  const findings: RepoSecretFinding[] = [];
  for (const relativePath of collectScannableFiles(rootDir)) {
    const absolutePath = path.join(rootDir, relativePath);
    let text: string;
    try {
      if (fs.statSync(absolutePath).size > SECRET_SCAN_MAX_BYTES) continue;
      text = fs.readFileSync(absolutePath, "utf8");
    } catch {
      continue;
    }
    for (const finding of scanTextForSecrets(text)) {
      findings.push({ ...finding, file: relativePath });
    }
  }
  return findings;
}
