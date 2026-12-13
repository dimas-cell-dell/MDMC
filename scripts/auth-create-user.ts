import { createOpsDb, ensureOpsSchema, labelDbUrl } from "../src/db";
import { generatePassword } from "../src/lib/auth/password";
import { ROLE_DEFAULT_ORG_UNIT } from "../src/lib/auth/orgBinding";
import { ALL_ROLES, isValidRoleId } from "../src/lib/auth/roles";
import { createUser } from "../src/lib/auth/userStore";

/**
 * N21-2 — `npm.cmd run auth:create-user -- --username=<nama@domain> --role=<peran> --name="<nama tampilan>" [--unit=<id unit>]`.
 * Membuat akun (mis. admin_pusat pertama pada server baru). Kata sandi acak SEKALI PAKAI dicetak ke konsol, hanya
 * hash-nya yang tersimpan, dan pemilik wajib menggantinya saat masuk pertama. Gunakan jabatan, bukan nama orang nyata,
 * pada data demo (AGENTS.md §4.8).
 */
function readArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return hit === undefined ? undefined : hit.slice(prefix.length);
}

function usage(): void {
  console.error(
    [
      '[auth:create-user] Pemakaian: npm.cmd run auth:create-user -- --username=<nama@domain> --role=<peran> --name="<nama tampilan>" [--unit=<id unit>]',
      `[auth:create-user] Peran yang dikenal: ${ALL_ROLES.map((r) => r.id).join(", ")}`,
    ].join("\n")
  );
}

async function main(): Promise<void> {
  const username = readArg("username");
  const role = readArg("role");
  const name = readArg("name");
  const unit = readArg("unit");
  if (!username || !role || !name) {
    usage();
    process.exit(2);
  }
  if (!isValidRoleId(role)) {
    console.error(`[auth:create-user] Peran "${role}" tidak dikenal.`);
    usage();
    process.exit(2);
  }

  const { client, db, url } = createOpsDb();
  try {
    await ensureOpsSchema(client);
    const oneTimePassword = generatePassword();
    const result = await createUser(
      db,
      {
        username,
        displayName: name,
        roleId: role,
        orgUnitId: unit ?? ROLE_DEFAULT_ORG_UNIT[role],
        password: oneTimePassword,
        mustChangePassword: true,
        createdBy: "skrip_lokal",
      },
      new Date()
    );
    if (!result.ok) {
      console.error(`[auth:create-user] Gagal: ${result.error}`);
      process.exit(1);
    }
    console.log(`[auth:create-user] Akun dibuat pada ${labelDbUrl(url)}: ${result.user.username} (${result.user.roleId}, unit ${result.user.orgUnitId}).`);
    console.log(`[auth:create-user] Kata sandi sekali pakai (TAMPIL SEKALI, wajib diganti saat masuk pertama): ${oneTimePassword}`);
  } finally {
    client.close();
  }
}

main().catch((err: unknown) => {
  console.error("[auth:create-user] Gagal:", err instanceof Error ? err.message : err);
  process.exit(1);
});
