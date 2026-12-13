/**
 * Memperbaiki teks rusak ("mojibake": UTF-8 yang terbaca sebagai Windows-1252) pada seluruh berkas repositori yang
 * dipindai `check:static`. Pemakaian:
 *   npm.cmd run fix:encoding            -> memperbaiki berkas yang rusak (tulis ulang sebagai UTF-8 tanpa BOM baru)
 *   npm.cmd run fix:encoding -- --check -> hanya melaporkan; exit 1 bila ada yang rusak
 * Pemisah baris dan BOM yang sudah ada dipertahankan (teks dibaca dan ditulis apa adanya sebagai UTF-8).
 */
import fs from "node:fs";
import path from "node:path";
import { findMojibake, repairMojibake } from "../src/lib/security/mojibake";
import { collectScannableFiles } from "../src/lib/security/secretScanFiles";

function main(): void {
  const rootDir = process.cwd();
  const checkOnly = process.argv.includes("--check");
  let files = 0;
  let sequences = 0;

  for (const relativePath of collectScannableFiles(rootDir)) {
    const absolutePath = path.join(rootDir, relativePath);
    const original = fs.readFileSync(absolutePath, "utf8");
    const findings = findMojibake(original);
    if (findings.length === 0) continue;
    files += 1;
    sequences += findings.length;
    for (const hit of findings) {
      console.log(`  ${relativePath}:${hit.line}  U+${(hit.fixed.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`);
    }
    if (!checkOnly) {
      fs.writeFileSync(absolutePath, repairMojibake(original), "utf8");
    }
  }

  if (files === 0) {
    console.log("[fix:encoding] bersih - tidak ada teks rusak.");
    return;
  }
  if (checkOnly) {
    console.error(`[fix:encoding] ${sequences} urutan rusak di ${files} berkas. Jalankan: npm.cmd run fix:encoding`);
    process.exit(1);
  }
  console.log(`[fix:encoding] diperbaiki: ${sequences} urutan di ${files} berkas.`);
}

main();
