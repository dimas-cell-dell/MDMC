import { createOpsDb, ensureOpsSchema, labelDbUrl } from "../src/db";
import { seedTestAccounts, shouldSeedTestAccounts, type SeededAccount } from "../src/lib/auth/seedAccounts";

/**
 * N21-2 — seed akun uji Mode Live (dipakai `db:seed` dan `auth:seed`). Kata sandi acak HANYA dicetak ke konsol, sekali;
 * tidak ditulis ke berkas mana pun.
 */
export async function runAuthSeed(tag: string, options: { rotate?: boolean } = {}): Promise<SeededAccount[] | null> {
  if (!shouldSeedTestAccounts(process.env)) {
    console.log(
      `[${tag}] Akun uji dilewati: NODE_ENV=production. Buat akun asli dengan "npm.cmd run auth:create-user -- --username=… --role=admin_pusat --name=…" (atau atur MDIS_ALLOW_TEST_ACCOUNTS=1 hanya untuk demo).`
    );
    return null;
  }
  const { client, db, url } = createOpsDb();
  try {
    await ensureOpsSchema(client);
    const accounts = await seedTestAccounts(db, new Date(), { rotate: options.rotate === true });
    printSeededAccounts(tag, labelDbUrl(url), accounts);
    return accounts;
  } finally {
    client.close();
  }
}

function printSeededAccounts(tag: string, label: string, accounts: readonly SeededAccount[]): void {
  const fresh = accounts.filter((a) => a.oneTimePassword !== undefined);
  const skipped = accounts.length - fresh.length;
  console.log(`[${tag}] Akun uji Mode Live (fiktif, domain .test) pada ${label}: ${fresh.length} baru/diputar, ${skipped} sudah ada.`);
  if (fresh.length > 0) {
    const roleWidth = Math.max(...fresh.map((a) => a.roleId.length));
    const nameWidth = Math.max(...fresh.map((a) => a.username.length));
    console.log(`[${tag}] ${"peran".padEnd(roleWidth)}  ${"nama pengguna".padEnd(nameWidth)}  kata sandi (SEKALI TAMPIL)`);
    for (const account of fresh) {
      console.log(
        `[${tag}] ${account.roleId.padEnd(roleWidth)}  ${account.username.padEnd(nameWidth)}  ${account.oneTimePassword}`
      );
    }
    console.log(
      `[${tag}] Catat kata sandi di atas SEKARANG: hanya hash-nya yang tersimpan dan tidak dapat ditampilkan lagi (putar ulang: npm.cmd run auth:seed -- --rotate).`
    );
  }
}
