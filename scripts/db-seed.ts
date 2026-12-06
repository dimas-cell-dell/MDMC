import { createDb, ensureSchema } from "../src/db";
import { seedDatabase } from "../src/db/seed";

async function runSeed(): Promise<void> {
  const { client, db, url } = createDb();
  try {
    await ensureSchema(client);
    const result = await seedDatabase(db);
    console.log(
      `[db:seed] Seed idempoten selesai (${url}) — ${result.orgUnitsCount} unit organisasi, ${result.aumAssetsCount} aset AUM, ${result.personnelCount} personil fiktif, ${result.rulesCount} aturan USULAN.`
    );
  } finally {
    client.close();
  }
}

runSeed().catch((err: unknown) => {
  console.error("[db:seed] Gagal melakukan seed:", err);
  process.exit(1);
});
