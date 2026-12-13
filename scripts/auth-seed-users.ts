import { runAuthSeed } from "./auth-seed-lib";

/**
 * N21-2 — `npm.cmd run auth:seed [-- --rotate]`: membuat akun uji fiktif (`@mdmc.test`) untuk 16 peran pada opsDb.
 * Idempoten; `--rotate` memutar kata sandi semua akun uji dan mencabut sesinya. Kata sandi dicetak SEKALI ke konsol.
 */
async function main(): Promise<void> {
  const rotate = process.argv.slice(2).includes("--rotate");
  await runAuthSeed("auth:seed", { rotate });
}

main().catch((err: unknown) => {
  console.error("[auth:seed] Gagal membuat akun uji:", err instanceof Error ? err.message : err);
  process.exit(1);
});
