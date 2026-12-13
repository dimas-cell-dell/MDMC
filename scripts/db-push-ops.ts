import { createOpsDb, ensureOpsSchema, getOpsTableNames, labelDbUrl } from "../src/db";

/**
 * N21-1 — membuat/menyelaraskan skema opsDb (penyimpanan operasional persisten). Idempoten.
 * Sasaran: `MDIS_OPS_DB_URL` (libsql:// ⇒ jarak jauh, mis. Turso; token `MDIS_OPS_DB_AUTH_TOKEN`) atau,
 * bila tidak diatur, berkas saudara simDb (`data/mdis.db` ⇒ `data/mdis-ops.db`).
 */
async function main(): Promise<void> {
  const { client, url } = createOpsDb();
  try {
    await ensureOpsSchema(client);
    console.log(`[db:push:ops] Skema opsDb siap (${getOpsTableNames().length} tabel) pada ${labelDbUrl(url)}`);
  } finally {
    client.close();
  }
}

main().catch((err: unknown) => {
  console.error("[db:push:ops] Gagal menerapkan skema opsDb:", err instanceof Error ? err.message : err);
  process.exit(1);
});
