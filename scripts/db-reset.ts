import fs from "node:fs";
import path from "node:path";
import { createDb, ensureSchema, getDefaultDbFilePath } from "../src/db";
import { seedDatabase } from "../src/db/seed";

function removeLocalDbFiles(dbFilePath: string): void {
  const candidates = [
    dbFilePath,
    `${dbFilePath}-wal`,
    `${dbFilePath}-shm`,
    `${dbFilePath}-journal`,
  ];
  for (const target of candidates) {
    if (fs.existsSync(target)) {
      fs.rmSync(target, { force: true });
    }
  }
}

async function main(): Promise<void> {
  const configured = process.env.MDIS_DB_URL;
  let dbFilePath = getDefaultDbFilePath();

  if (configured && configured.startsWith("file:") && !configured.startsWith("file://")) {
    dbFilePath = path.resolve(process.cwd(), configured.slice("file:".length));
  }

  fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
  removeLocalDbFiles(dbFilePath);

  const conn = createDb();
  try {
    await ensureSchema(conn.client);
    const res = await seedDatabase(conn.db);
    console.log(
      `[db:reset] Database direset dan diisi ulang (${res.orgUnitsCount} unit organisasi, ${res.aumAssetsCount} aset AUM, ${res.personnelCount} personil fiktif, ${res.rulesCount} aturan) pada ${conn.url}. opsDb (riwayat Live persisten) tidak disentuh.`
    );
  } finally {
    conn.client.close();
  }
}

main().catch((err: unknown) => {
  console.error("[db:reset] Gagal mereset database:", err);
  process.exit(1);
});
