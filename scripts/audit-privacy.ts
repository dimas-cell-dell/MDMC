import { spawn } from "node:child_process";
import { scanRepositoryForPrivacy } from "../src/lib/security/privacyScan";
import { maskSecret, scanTextForSecrets } from "../src/lib/security/secretScan";

/**
 * N24-2 - audit privasi & rahasia dari terminal.
 *
 * Pakai:
 *   npm.cmd run audit:privacy                 (berkas repositori: nama berhonorifik, nomor HP, rekening, NIK, email; 0 temuan = lulus)
 *   npm.cmd run audit:privacy -- --history    (tambahan: pola rahasia dikenal pada SELURUH riwayat git, `git log --all -p`)
 *
 * Kode keluar: 0 = bersih Â· 1 = ada temuan Â· 2 = galat. Keluaran hanya memuat pratinjau tersamar, tidak pernah nilai utuh.
 * Hanya MEMBACA repositori; tidak menyentuh basis data.
 */
function scanHistory(): Promise<{ commitsLines: number; findings: Array<{ rule: string; preview: string }> }> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", ["log", "--all", "-p", "--no-color", "--text", "--no-textconv"], { cwd: process.cwd() });
    const findings: Array<{ rule: string; preview: string }> = [];
    const seen = new Set<string>();
    let lines = 0;
    let carry = "";
    let batch: string[] = [];
    const flush = (): void => {
      if (batch.length === 0) return;
      for (const finding of scanTextForSecrets(batch.join("\n"))) {
        const key = `${finding.rule}|${finding.preview}`;
        if (!seen.has(key)) {
          seen.add(key);
          findings.push({ rule: finding.rule, preview: finding.preview });
        }
      }
      batch = [];
    };
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      const parts = (carry + chunk).split("\n");
      carry = parts.pop() ?? "";
      for (const line of parts) {
        // Hanya baris yang DITAMBAHKAN (`+`) yang relevan; pita baris panjang (>2000) dilewati (berkas hasil/biner).
        if (line.startsWith("+") && !line.startsWith("+++") && line.length < 2000) batch.push(line.slice(1));
        lines += 1;
        if (batch.length >= 2000) flush();
      }
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (carry.startsWith("+")) batch.push(carry.slice(1));
      flush();
      if (code === 0) resolve({ commitsLines: lines, findings });
      else reject(new Error(`git log keluar dengan kode ${code}`));
    });
  });
}

async function main(): Promise<void> {
  const report = scanRepositoryForPrivacy(process.cwd());
  console.log(`[audit:privacy] berkas dipindai: ${report.scannedFiles}; temuan: ${report.findings.length}`);
  for (const finding of report.findings) {
    console.log(`  - [${finding.kind}] ${finding.file}:${finding.line} ${finding.preview}`);
  }
  let failed = report.findings.length > 0;

  if (process.argv.slice(2).includes("--history")) {
    const history = await scanHistory();
    console.log(`[audit:privacy] riwayat git: ${history.commitsLines} baris diff dipindai; pola rahasia dikenal: ${history.findings.length}`);
    for (const finding of history.findings) console.log(`  - riwayat: ${finding.rule} ${maskSecret(finding.preview)}`);
    if (history.findings.length > 0) failed = true;
  }

  if (failed) {
    console.error("[audit:privacy] GAGAL - tinjau temuan di atas (tambahkan penanda `privacy-scan:allow` hanya untuk contoh negatif yang disengaja).");
    process.exit(1);
  }
  console.log("[audit:privacy] LULUS - 0 temuan.");
}

main().catch((error: unknown) => {
  console.error(`[audit:privacy] galat: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(2);
});
