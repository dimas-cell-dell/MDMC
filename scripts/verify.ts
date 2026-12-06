import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

function runNpmScript(script: string): void {
  console.log(`\n=== [verify] Menjalankan: npm run ${script} ===`);
  const isWin = process.platform === "win32";
  const command = isWin ? "cmd.exe" : "npm";
  const args = isWin ? ["/d", "/s", "/c", `npm.cmd run ${script}`] : ["run", script];

  const res = spawnSync(command, args, {
    cwd: process.cwd(),
    stdio: "inherit",
    env: process.env,
  });

  if (res.error) {
    console.error(`[verify] Error saat menjalankan ${script}:`, res.error);
    process.exit(1);
  }
  if (res.status !== 0) {
    console.error(`[verify] GAGAL pada langkah: ${script} (exit ${res.status ?? 1})`);
    process.exit(res.status ?? 1);
  }
}

function hasE2eTests(rootDir: string): boolean {
  const e2eDir = path.join(rootDir, "tests", "e2e");
  if (!fs.existsSync(e2eDir)) {
    return false;
  }
  const entries = fs.readdirSync(e2eDir);
  return entries.some((name) => name.endsWith(".spec.ts"));
}

function main(): void {
  const rootDir = process.cwd();
  runNpmScript("check:static");
  runNpmScript("test:unit");
  runNpmScript("build");

  if (hasE2eTests(rootDir)) {
    runNpmScript("test:e2e");
  } else {
    console.log("\n=== [verify] Belum ada berkas tests/e2e/*.spec.ts — melewati test:e2e ===");
  }

  console.log("\n=== [verify] SEMUA VERIFIKASI LULUS (exit 0) ===");
}

main();
