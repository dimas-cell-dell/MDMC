/**
 * N21-4 — alamat kanal notifikasi adalah data pribadi: terklasifikasi, tidak ikut cadangan, dan ikut dihapus saat akun
 * dianonimkan. Hermetik: `:memory:`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDb, createOpsDb, ensureOpsSchema, ensureSchema, type DbConnection } from "@/db";
import { DEFAULT_OPS_BACKUP_POLICY, exportOpsBackup } from "@/db/opsBackup";
import { resolveNotifyConfig } from "@/lib/notify/config";
import { registerEndpoint } from "@/lib/notify/endpoints";
import { enqueueNotification } from "@/lib/notify/outbox";
import { anonymizeUserById } from "@/lib/privacy/anonymize";
import { findPersonalDataField } from "@/lib/privacy/classification";
import { grantConsent } from "@/lib/privacy/consent";
import { runRetention } from "@/lib/privacy/retention";
import { DEFAULT_RETENTION_POLICY } from "@/lib/privacy/retentionPolicy";

let ops: DbConnection;
const NOW = new Date("2026-12-13T05:00:00.000Z");
const USER = "usr_6f1c2d3e-0a1b-4c5d-8e9f-5550001110ab";

beforeEach(async () => {
  ops = createOpsDb(":memory:");
  await ensureOpsSchema(ops.client);
  await ops.client.execute({
    sql: `INSERT INTO users (id, username, display_name, role_id, org_unit_id, status, created_at, created_by, updated_at)
          VALUES (?, 'uji.relawan@mdmc.test', 'Akun Uji', 'relawan_sleman', 'pdm_sleman', 'aktif', ?, 'sistem_uji', ?)`,
    args: [USER, NOW.toISOString(), NOW.toISOString()],
  });
  await registerEndpoint(
    ops.db,
    { recipientId: USER, channel: "telegram", address: "778899112", unitLabel: "TRC MDMC PDM Sleman", unitLevel: "daerah" },
    NOW
  );
  await grantConsent(ops.db, { subjectRef: USER, purpose: "notifikasi_relawan", channel: "telegram", grantedVia: "antarmuka", actorRole: "relawan_sleman" }, NOW);
  await enqueueNotification(
    ops.db,
    {
      recipientId: USER,
      channel: "telegram",
      templateId: "ground_check_ditugaskan",
      params: { regionName: "Kabupaten Sleman", hazardLabel: "banjir", deadlineMinutes: 45 },
      idempotencyKey: "k1",
    },
    NOW,
    resolveNotifyConfig({})
  );
});
afterEach(() => ops.client.close());

describe("N21-4 · privasi notifikasi", () => {
  it("alamat kanal terklasifikasi sebagai data pribadi (kontak, internal sistem)", () => {
    const field = findPersonalDataField("ops", "notification_endpoints", "address");
    expect(field).toBeDefined();
    expect(field).toMatchObject({ category: "kontak", handling: "hapus", visibility: "internal_sistem" });
  });

  it("cadangan TIDAK memuat alamat kanal (tabel dikecualikan), tetapi tabel kotak keluar tetap ikut", async () => {
    expect(DEFAULT_OPS_BACKUP_POLICY.excludeTables).toContain("notification_endpoints");
    const backup = await exportOpsBackup(ops.client, NOW.toISOString());
    expect(Object.keys(backup.tables)).not.toContain("notification_endpoints");
    expect(JSON.stringify(backup)).not.toContain("778899112");
    expect(backup.tables.notification_outbox.rows.length).toBe(1);
  });

  it("menganonimkan akun menghapus titik akhir dan riwayat kotak keluar penerima", async () => {
    const dry = await anonymizeUserById(ops.client, USER, NOW.toISOString(), true);
    expect(dry.changed).toBe(true);
    expect(Number((await ops.client.execute("SELECT COUNT(*) AS n FROM notification_endpoints")).rows[0].n)).toBe(1); // dry-run tidak mengubah
    await anonymizeUserById(ops.client, USER, NOW.toISOString(), false);
    expect(Number((await ops.client.execute("SELECT COUNT(*) AS n FROM notification_endpoints")).rows[0].n)).toBe(0);
    expect(Number((await ops.client.execute("SELECT COUNT(*) AS n FROM notification_outbox")).rows[0].n)).toBe(0);
    expect(Number((await ops.client.execute("SELECT COUNT(*) AS n FROM consent_records")).rows[0].n)).toBe(0);
  });
});

describe("N21-4 · retensi alamat kanal yatim", () => {
  it("retention:run menghapus alamat tanpa persetujuan aktif dan membiarkan yang berpersetujuan (dry-run tidak mengubah)", async () => {
    const other = "usr_9b8a7c6d-5e4f-4a3b-8c2d-0f1e2d3c4b5a";
    await registerEndpoint(
      ops.db,
      { recipientId: other, channel: "telegram", address: "445566778", unitLabel: "TRC MDMC PDM Sleman", unitLevel: "daerah" },
      NOW
    ); // tanpa persetujuan ⇒ yatim
    const sim = createDb(":memory:");
    await ensureSchema(sim.client);
    const dbs = { sim: sim.db, ops: ops.db };
    const dry = await runRetention(dbs, { now: NOW, policy: DEFAULT_RETENTION_POLICY, dryRun: true });
    expect(dry.notificationEndpointsDeleted).toBe(1);
    expect(Number((await ops.client.execute("SELECT COUNT(*) AS n FROM notification_endpoints")).rows[0].n)).toBe(2);
    const real = await runRetention(dbs, { now: NOW, policy: DEFAULT_RETENTION_POLICY, dryRun: false });
    expect(real.notificationEndpointsDeleted).toBe(1);
    const left = await ops.client.execute("SELECT recipient_id FROM notification_endpoints");
    expect(left.rows.map((r) => String(r.recipient_id))).toEqual([USER]);
    sim.client.close();
  });
});

describe("N21-4 · berkas statis", () => {
  const root = process.cwd();

  it("service worker hanya menangani push/klik: tanpa cache, tanpa fetch, tautan hanya dalam-aplikasi", () => {
    const sw = readFileSync(path.join(root, "public", "field-sw.js"), "utf8");
    expect(sw).toContain('addEventListener("push"');
    expect(sw).toContain('addEventListener("notificationclick"');
    expect(sw).not.toMatch(/caches\.|\bfetch\(|importScripts|XMLHttpRequest/);
    expect(sw).toContain('startsWith("/")');
  });

  it("modul notifikasi tidak memakai Date.now/new Date/Math.random di tempat yang diatur determinisme (hanya lib/notify, bebas) dan tidak menyimpan rahasia", () => {
    for (const file of ["config.ts", "adapters.ts", "dispatch.ts", "outbox.ts", "templates.ts", "triggers.ts", "endpoints.ts"]) {
      const source = readFileSync(path.join(root, "src", "lib", "notify", file), "utf8");
      expect(source, file).not.toMatch(/AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{20,}|\bBearer [A-Za-z0-9._-]{20,}/);
    }
  });
});
