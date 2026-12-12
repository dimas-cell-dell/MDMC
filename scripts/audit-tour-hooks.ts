/**
 * `npm.cmd run audit:tour` — audit kait Tur 20 Bab (G21, N19-1).
 *
 * Memeriksa bahwa setiap selector pada langkah DSL bab tur dideklarasikan di kode halaman
 * modul (`data-testid` / `data-tour`) dan mencetak yang hilang.
 * Mode default hanya MELAPORKAN (exit code 0). Dengan `--strict`, kait hilang membuat
 * proses keluar dengan kode 1 (dipakai mulai kartu N19-4 setelah kait diperbaiki).
 */
import fs from "node:fs";
import path from "node:path";
import { TOUR_CHAPTERS } from "../src/lib/tour/chapters";
import { auditTourHooks, collectChapterSelectors } from "../src/lib/tour/auditHooks";

function listSourceFiles(dir: string, skipDirs: readonly string[] = []): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skipDirs.some((skip) => path.resolve(skip) === path.resolve(full))) continue;
      out.push(...listSourceFiles(full, skipDirs));
    } else if (/\.(tsx|ts)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function main(): void {
  const root = process.cwd();
  const strict = process.argv.includes("--strict");

  // Kode halaman modul saja: rute `/tur` dan `components/tour` adalah "chrome" tur,
  // bukan modul yang disorot, jadi dikecualikan agar tidak menghitung rujukan selector.
  const skip = [path.join(root, "src", "app", "tur"), path.join(root, "src", "components", "tour")];
  const files = [
    ...listSourceFiles(path.join(root, "src", "app"), skip),
    ...listSourceFiles(path.join(root, "src", "components"), skip),
  ];
  const sources = files.map((file) => fs.readFileSync(file, "utf8"));
  const refs = collectChapterSelectors(TOUR_CHAPTERS);
  const result = auditTourHooks(refs, sources);

  console.log("AUDIT KAIT TUR 20 BAB (G21)");
  console.log(`  Berkas sumber dipindai : ${files.length}`);
  console.log(`  Selector pada DSL      : ${result.total}`);
  console.log(`  Dapat diaudit          : ${result.auditable}`);
  console.log(`  Ditemukan              : ${result.found}`);
  console.log(`  Hilang                 : ${result.missing.length}`);
  console.log(`  Tak dapat diaudit      : ${result.unauditable.length}`);

  if (result.missing.length > 0) {
    console.log("");
    console.log("Kait hilang (tambahkan atribut data-tour aditif atau perbaiki selector):");
    for (const m of result.missing) {
      console.log(`  - Bab ${m.bab} langkah ${m.stepIndex + 1} [${m.kind}] ${m.selector}`);
    }
  }
  if (result.unauditable.length > 0) {
    console.log("");
    console.log("Selector majemuk (tak dapat diaudit otomatis):");
    for (const u of result.unauditable) {
      console.log(`  - Bab ${u.bab} langkah ${u.stepIndex + 1} [${u.kind}] ${u.selector}`);
    }
  }

  if (strict && result.missing.length > 0) {
    console.error(`\nAUDIT GAGAL: ${result.missing.length} kait hilang (mode --strict).`);
    process.exit(1);
  }
  console.log(
    strict
      ? "\nAUDIT LULUS (--strict): 0 kait hilang."
      : "\nMode laporan (tanpa --strict): exit code 0."
  );
}

main();
