import { createDb, ensureSchema } from "../src/db";

async function main(): Promise<void> {
  const { client, url } = createDb();
  try {
    await ensureSchema(client);
    console.log(`[db:push] Skema MDIS siap pada ${url}`);
  } finally {
    client.close();
  }
}

main().catch((err: unknown) => {
  console.error("[db:push] Gagal menerapkan skema:", err);
  process.exit(1);
});
