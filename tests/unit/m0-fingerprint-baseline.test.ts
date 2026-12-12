import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbConnection } from "@/db";
import { seedDatabase } from "@/db/seed";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";

/**
 * Penjaga invarian I-6 Master Run N19–N24: sidik jejak dunia simulasi
 * (`seed=2026`, `22:00`) harus identik byte setelah SETIAP kartu.
 * Nilai di bawah adalah baseline hasil Fase N18 (dicatat di `docs/MASTER-LEDGER.md`).
 * JANGAN mengubah konstanta ini agar tes hijau; bila gagal, cari akar penyebab
 * (fitur baru menulis ke `world_events` atau memakai waktu/acak non-deterministik).
 */
const BASELINE_FINGERPRINT =
  "95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920";
const BASELINE_EVENT_COUNT = 39;

describe("M-0 Penjaga Sidik Jejak Baseline Master Run (I-6)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("seed=2026 sampai 22:00 menghasilkan sidik jejak baseline dengan 39 event", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const fp = await computeFingerprint(conn.db);

    expect(fp.seed).toBe(2026);
    expect(fp.eventCount).toBe(BASELINE_EVENT_COUNT);
    expect(fp.fingerprint).toBe(BASELINE_FINGERPRINT);
  });

  it("putaran ulang dari awal menghasilkan sidik jejak yang sama secara byte", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const again = await computeFingerprint(conn.db);

    expect(again.fingerprint).toBe(BASELINE_FINGERPRINT);
  });
});
