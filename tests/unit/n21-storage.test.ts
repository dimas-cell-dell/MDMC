/**
 * N21-1 — Penyimpanan persisten: `simDb` (deterministik, boleh dibuat ulang) dipisah dari `opsDb` (data operasional
 * Live & tata kelola yang harus selamat dari daur ulang instans).
 *
 * Hermetik (master I-5): tidak ada koneksi jaringan. URL `libsql://` hanya diuji lewat resolver; basis data yang
 * sungguh dibuka memakai `:memory:` atau berkas di direktori sementara OS.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { Client } from "@libsql/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  OPS_STORAGE_TEMPORARY_BANNER,
  createDb,
  createOpsDb,
  describeOpsStorage,
  ensureOpsSchema,
  ensureSchema,
  getOpsTableNames,
  getReadyLiveDbs,
  getReadyOpsDb,
  getSimTableNames,
  labelDbUrl,
  resetGlobalDbForTests,
  resolveOpsDbTarget,
  resolveOpsDbUrl,
  type DbConnection,
} from "@/db";
import {
  DEFAULT_OPS_BACKUP_POLICY,
  OPS_BACKUP_FORMAT,
  buildBackupFileName,
  exportOpsBackup,
  findLatestBackupFile,
  parseOpsBackup,
  readOpsBackupFile,
  restoreOpsBackup,
  serializeOpsBackup,
  writeOpsBackupFile,
} from "@/db/opsBackup";
import { migrateLegacyLiveTables } from "@/db/opsMigration";
import { LIVE_TABLE_STATEMENTS } from "@/db/opsSchema";
import { auditLogs, auditLogsOps, liveIncidents, newsFeedback, worldEvents } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { appendOpsAudit } from "@/lib/audit/opsAudit";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";

const ENV_KEYS = [
  "VERCEL",
  "MDIS_DB_URL",
  "MDIS_DB_AUTH_TOKEN",
  "MDIS_OPS_DB_URL",
  "MDIS_OPS_DB_AUTH_TOKEN",
] as const;

const originalEnv: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) originalEnv[key] = process.env[key];

function setEnv(values: Partial<Record<(typeof ENV_KEYS)[number], string>>): void {
  for (const key of ENV_KEYS) delete process.env[key];
  for (const [key, value] of Object.entries(values)) process.env[key] = value;
}

function restoreEnv(): void {
  for (const key of ENV_KEYS) {
    const previous = originalEnv[key];
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
}

async function tableNames(client: Client): Promise<string[]> {
  const res = await client.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );
  return res.rows.map((row) => String(row.name));
}

/* -------------------------------------------------------------------------------------------------
 * A. Resolver URL opsDb (tanpa jaringan)
 * ----------------------------------------------------------------------------------------------- */

describe("N21-1 · resolver opsDb", () => {
  afterEach(restoreEnv);

  it("tanpa MDIS_OPS_DB_URL ⇒ fallback file lokal data/mdis-ops.db di samping data/mdis.db", () => {
    setEnv({});
    const expected = pathToFileURL(path.resolve(process.cwd(), "data", "mdis-ops.db")).href;
    expect(resolveOpsDbUrl()).toBe(expected);
    const target = resolveOpsDbTarget();
    expect(target.kind).toBe("file");
    expect(target.url).toBe(expected);
    expect(target.authToken).toBeUndefined();
  });

  it("fallback mengikuti nama berkas simDb: file:./data/verify.db ⇒ data/verify-ops.db", () => {
    setEnv({ MDIS_DB_URL: "file:./data/verify.db" });
    expect(resolveOpsDbUrl()).toBe(
      pathToFileURL(path.resolve(process.cwd(), "data", "verify-ops.db")).href
    );
  });

  it("simDb :memory: ⇒ opsDb juga memori (basis data tersendiri, bukan berbagi)", () => {
    setEnv({ MDIS_DB_URL: ":memory:" });
    expect(resolveOpsDbUrl()).toBe(":memory:");
    expect(resolveOpsDbTarget().kind).toBe("memory");
  });

  it("MDIS_OPS_DB_URL bertipe libsql:// dipilih apa adanya (+ token MDIS_OPS_DB_AUTH_TOKEN) tanpa membuka koneksi", () => {
    setEnv({
      MDIS_DB_URL: "file:./data/mdis.db",
      MDIS_OPS_DB_URL: "libsql://mdis-ops-contoh.turso.io",
      MDIS_OPS_DB_AUTH_TOKEN: "token-uji-bukan-rahasia",
    });
    const target = resolveOpsDbTarget();
    expect(target.kind).toBe("remote");
    expect(target.url).toBe("libsql://mdis-ops-contoh.turso.io");
    expect(target.authToken).toBe("token-uji-bukan-rahasia");
    expect(resolveOpsDbUrl()).toBe("libsql://mdis-ops-contoh.turso.io");
  });

  it("MDIS_OPS_DB_URL berkas relatif diubah ke URL absolut; argumen eksplisit menang atas env", () => {
    setEnv({ MDIS_OPS_DB_URL: "file:./data/ops-khusus.db" });
    expect(resolveOpsDbUrl()).toBe(
      pathToFileURL(path.resolve(process.cwd(), "data", "ops-khusus.db")).href
    );
    expect(resolveOpsDbUrl(":memory:")).toBe(":memory:");
  });

  it("simDb jarak jauh tanpa MDIS_OPS_DB_URL ⇒ opsDb ikut basis data yang sama (kompatibel mundur) dengan token simDb", () => {
    setEnv({ MDIS_DB_URL: "libsql://mdis-lama.turso.io", MDIS_DB_AUTH_TOKEN: "token-sim-uji" });
    const target = resolveOpsDbTarget();
    expect(target.kind).toBe("remote");
    expect(target.url).toBe("libsql://mdis-lama.turso.io");
    expect(target.authToken).toBe("token-sim-uji");
  });

  it("token simDb TIDAK dipakai untuk basis data ops yang berbeda", () => {
    setEnv({
      MDIS_DB_URL: "libsql://mdis-sim.turso.io",
      MDIS_DB_AUTH_TOKEN: "token-sim-uji",
      MDIS_OPS_DB_URL: "libsql://mdis-ops.turso.io",
    });
    expect(resolveOpsDbTarget().authToken).toBeUndefined();
  });

  it("di Vercel tanpa MDIS_OPS_DB_URL ⇒ os.tmpdir()/mdis-ops.db", () => {
    setEnv({ VERCEL: "1" });
    expect(resolveOpsDbUrl()).toBe(pathToFileURL(path.join(os.tmpdir(), "mdis-ops.db")).href);
  });
});

/* -------------------------------------------------------------------------------------------------
 * B. Spanduk jujur "Penyimpanan sementara"
 * ----------------------------------------------------------------------------------------------- */

describe("N21-1 · spanduk penyimpanan sementara", () => {
  afterEach(restoreEnv);

  it("teks spanduk persis sesuai spesifikasi", () => {
    expect(OPS_STORAGE_TEMPORARY_BANNER).toBe("Penyimpanan sementara — riwayat insiden dapat hilang");
  });

  it("Vercel tanpa MDIS_OPS_DB_URL persisten ⇒ sementara + spanduk", () => {
    setEnv({ VERCEL: "1" });
    const info = describeOpsStorage();
    expect(info).toMatchObject({ kind: "file", persistent: false, temporary: true });
    expect(info.banner).toBe(OPS_STORAGE_TEMPORARY_BANNER);
  });

  it("Vercel dengan MDIS_OPS_DB_URL libsql:// ⇒ persisten, tanpa spanduk", () => {
    setEnv({ VERCEL: "1", MDIS_OPS_DB_URL: "libsql://mdis-ops-contoh.turso.io" });
    const info = describeOpsStorage();
    expect(info).toMatchObject({ kind: "remote", persistent: true, temporary: false, banner: null });
  });

  it("Vercel dengan MDIS_DB_URL libsql:// lama (satu basis data jarak jauh) ⇒ tetap persisten, tanpa spanduk", () => {
    setEnv({ VERCEL: "1", MDIS_DB_URL: "libsql://mdis-lama.turso.io" });
    expect(describeOpsStorage()).toMatchObject({ persistent: true, banner: null });
  });

  it("lokal (bukan Vercel) memakai disk ⇒ persisten, tanpa spanduk", () => {
    setEnv({});
    expect(describeOpsStorage()).toMatchObject({ kind: "file", persistent: true, banner: null });
  });

  it("labelDbUrl hanya menampilkan skema+host untuk basis data jarak jauh (tanpa kredensial/query) dan path untuk berkas", () => {
    expect(labelDbUrl("libsql://pengguna:sandi-uji@mdis-ops-contoh.turso.io/?authToken=abc")).toBe(
      "libsql://mdis-ops-contoh.turso.io"
    );
    expect(labelDbUrl(":memory:")).toBe(":memory:");
    expect(labelDbUrl(pathToFileURL(path.join(os.tmpdir(), "x-ops.db")).href)).toBe(path.join(os.tmpdir(), "x-ops.db"));
    expect(labelDbUrl("bukan url")).not.toContain("bukan url");
  });

  it("informasi penyimpanan tidak membocorkan URL maupun token", () => {
    setEnv({
      VERCEL: "1",
      MDIS_OPS_DB_URL: "libsql://mdis-ops-rahasia.turso.io",
      MDIS_OPS_DB_AUTH_TOKEN: "token-rahasia-uji-123",
    });
    const serialized = JSON.stringify(describeOpsStorage());
    expect(serialized).not.toContain("token-rahasia-uji-123");
    expect(serialized).not.toContain("mdis-ops-rahasia");
  });
});

describe("N21-1 · API GET /api/v1/system/storage", () => {
  afterEach(restoreEnv);

  it("Vercel tanpa penyimpanan persisten ⇒ spanduk jujur tampil, tanpa URL maupun token", async () => {
    setEnv({
      VERCEL: "1",
      MDIS_OPS_DB_AUTH_TOKEN: "token-rahasia-uji-123",
    });
    const { GET } = await import("@/app/api/v1/system/storage/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const body = (await res.json()) as { ok: boolean; storage: Record<string, unknown> };
    expect(body.ok).toBe(true);
    expect(body.storage).toEqual({
      kind: "file",
      persistent: false,
      temporary: true,
      banner: OPS_STORAGE_TEMPORARY_BANNER,
    });
    expect(JSON.stringify(body)).not.toContain("token-rahasia-uji-123");
    expect(JSON.stringify(body)).not.toMatch(/mdis-ops\.db|file:/);
  });

  it("penyimpanan jarak jauh persisten ⇒ spanduk null dan host tidak bocor", async () => {
    setEnv({ VERCEL: "1", MDIS_OPS_DB_URL: "libsql://mdis-ops-rahasia.turso.io" });
    const { GET } = await import("@/app/api/v1/system/storage/route");
    const body = (await (await GET()).json()) as { ok: boolean; storage: Record<string, unknown> };
    expect(body.storage).toEqual({ kind: "remote", persistent: true, temporary: false, banner: null });
    expect(JSON.stringify(body)).not.toContain("mdis-ops-rahasia");
  });
});

/* -------------------------------------------------------------------------------------------------
 * C. Pemisahan skema: tabel operasional tidak pernah ada di simDb dan sebaliknya
 * ----------------------------------------------------------------------------------------------- */

describe("N21-1 · pemisahan skema simDb ⟂ opsDb", () => {
  let sim: DbConnection;
  let ops: DbConnection;

  beforeAll(async () => {
    sim = createDb(":memory:");
    await ensureSchema(sim.client);
    ops = createOpsDb(":memory:");
    await ensureOpsSchema(ops.client);
  });

  afterAll(() => {
    sim.client.close();
    ops.client.close();
  });

  it("opsDb memuat tabel wajib N21-1 dan tabel Live lainnya; simDb tidak memuat satu pun", async () => {
    const opsNames = getOpsTableNames();
    for (const required of [
      "live_incidents",
      "live_incident_timeline",
      "news_feedback",
      "audit_logs_ops",
    ]) {
      expect(opsNames).toContain(required);
    }
    const inSim = new Set(await tableNames(sim.client));
    const inOps = new Set(await tableNames(ops.client));
    for (const name of opsNames) {
      expect(inOps.has(name), `${name} harus ada di opsDb`).toBe(true);
      expect(inSim.has(name), `${name} tidak boleh ada di simDb`).toBe(false);
    }
  });

  it("opsDb tidak memuat tabel simulasi/tata kelola; daftar tabel sim & ops saling lepas", async () => {
    const simNames = getSimTableNames();
    const opsNames = getOpsTableNames();
    expect(simNames).toContain("world_events");
    expect(simNames).toContain("audit_logs");
    expect(simNames).toContain("field_reports");
    expect(simNames.filter((name) => opsNames.includes(name))).toEqual([]);

    const inOps = new Set(await tableNames(ops.client));
    for (const name of simNames) {
      expect(inOps.has(name), `${name} tidak boleh ada di opsDb`).toBe(false);
    }
    expect([...inOps].sort()).toEqual([...opsNames].sort());
  });

  it("menulis tabel operasional lewat handle simDb (dan sebaliknya) ditolak karena tabelnya tidak ada", async () => {
    await expect(
      sim.db.insert(newsFeedback).values({
        id: "x",
        incidentId: "i",
        incidentTitle: "t",
        reason: "r",
        reportedByRole: "operator_diy",
        createdAt: "2026-12-13T00:00:00.000Z",
      })
    ).rejects.toThrow();
    await expect(
      ops.db.insert(worldEvents).values({
        seq: 1,
        type: "x",
        actorRole: "system",
        payloadJson: "{}",
        worldTime: "2026-12-07T05:30:00+07:00",
      })
    ).rejects.toThrow();
    await expect(ops.db.select().from(auditLogs)).rejects.toThrow();
  });

  it("ensureOpsSchema idempoten (dua kali tidak gagal)", async () => {
    await ensureOpsSchema(ops.client);
    await ensureOpsSchema(ops.client);
    expect((await tableNames(ops.client)).sort()).toEqual([...getOpsTableNames()].sort());
  });

  it("appendOpsAudit menulis ke audit_logs_ops (mode live) dan tidak menyentuh simDb", async () => {
    await appendOpsAudit(ops.db, {
      at: "2026-12-13T08:00:00.000Z",
      actorRole: "operator_diy",
      action: "news_feedback.submitted",
      entityType: "live_incident",
      entityId: "live_news_abc",
      detail: { reason: "METAFORA" },
    });
    const rows = await ops.db.select().from(auditLogsOps);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorRole: "operator_diy",
      action: "news_feedback.submitted",
      entityType: "live_incident",
      entityId: "live_news_abc",
      mode: "live",
    });
    expect(JSON.parse(rows[0].detailJson)).toEqual({ reason: "METAFORA" });
    expect(await sim.db.select().from(auditLogs)).toEqual([]);
  });
});

/* -------------------------------------------------------------------------------------------------
 * D. Handle global: getReadyOpsDb / getReadyLiveDbs
 * ----------------------------------------------------------------------------------------------- */

describe("N21-1 · koneksi global opsDb", () => {
  beforeEach(async () => {
    setEnv({ MDIS_DB_URL: ":memory:" });
    await resetGlobalDbForTests();
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    restoreEnv();
  });

  it("getReadyOpsDb membuat skema ops pada basis data tersendiri dan memakai cache global", async () => {
    const first = await getReadyOpsDb();
    const second = await getReadyOpsDb();
    expect(second).toBe(first);
    expect((await tableNames(first.client)).sort()).toEqual([...getOpsTableNames()].sort());
  });

  it("getReadyLiveDbs mengembalikan dua handle berbeda: sim memuat tabel simulasi, ops memuat tabel Live", async () => {
    const dbs = await getReadyLiveDbs();
    expect(dbs.sim).not.toBe(dbs.ops);
    await expect(dbs.ops.select().from(liveIncidents)).resolves.toEqual([]);
    await expect(dbs.sim.select().from(liveIncidents)).rejects.toThrow();
    await expect(dbs.sim.select().from(worldEvents)).resolves.toBeDefined();
  });

  it("resetGlobalDbForTests menutup kedua koneksi: basis data memori baru kosong lagi", async () => {
    const before = await getReadyLiveDbs();
    await appendOpsAudit(before.ops, {
      at: "2026-12-13T08:00:00.000Z",
      actorRole: "operator_diy",
      action: "uji.reset",
      entityType: "uji",
      entityId: "u1",
      detail: {},
    });
    await resetGlobalDbForTests();
    const after = await getReadyLiveDbs();
    expect(await after.ops.select().from(auditLogsOps)).toEqual([]);
  });
});

/* -------------------------------------------------------------------------------------------------
 * E. Cadangan & pemulihan (db:backup → db:restore)
 * ----------------------------------------------------------------------------------------------- */

type SeedStatement = { sql: string; args: Array<string | number | null> };

/** Baris untuk tabel Live yang dahulu hidup di simDb (DDL identik dengan skema ops). */
const LIVE_TABLE_SEED: ReadonlyArray<SeedStatement> = [
  {
    sql: `INSERT INTO live_incidents (id, title, hazard_type, province, regency, local_mention, lat, lng, geo_precision,
            trust_tier, lifecycle_status, sources_json, metadata_json, first_seen_at, last_seen_at, event_time)
          VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 'kabupaten', 'TIER_1_OTORITAS', 'AKTIF_TERKONFIRMASI', '[]', '{"k":"v"}', ?, ?, ?)`,
    args: ["live_bmkg_1", "Gempa M5,1 Fiktif", "gempa_bumi", "DI Yogyakarta", "Bantul", -7.9, 110.37, "2026-12-13T01:00:00.000Z", "2026-12-13T01:05:00.000Z", "2026-12-13T01:00:00.000Z"],
  },
  {
    sql: `INSERT INTO live_incident_timeline (id, incident_id, event_type, source_name, summary, source_url, occurred_at)
          VALUES (?, ?, ?, ?, ?, NULL, ?)`,
    args: ["tl_1", "live_bmkg_1", "terdeteksi", "BMKG", "Terdeteksi pertama kali", "2026-12-13T01:00:00.000Z"],
  },
  {
    sql: `INSERT INTO news_feedback (id, incident_id, incident_title, hazard_type, source_name, incident_occurred_at, reason, reported_by_role, created_at)
          VALUES (?, ?, ?, '', '', '', ?, ?, ?)`,
    args: ["nfb_1", "live_news_1", "Judul berita uji", "METAFORA", "operator_diy", "2026-12-13T02:00:00.000Z"],
  },
  {
    sql: `INSERT INTO source_item_log (source_id, item_key, first_seen_ms, outcome, incident_id) VALUES (?, ?, ?, ?, NULL)`,
    args: ["harian_jogja", "k-1", 1_765_000_000_000, "lolos"],
  },
  {
    sql: `INSERT INTO live_cache (key, payload_json, fetched_at, source) VALUES (?, ?, ?, ?)`,
    args: ["live_lifecycle:live_news_1", '{"status":"DITOLAK_NON_KEJADIAN"}', 1_765_000_000_123, "coordinator_override"],
  },
  {
    sql: `INSERT INTO osint_signals (id, platform, post_url, title, summary, location_text, hazard_type, lat, lng, created_at)
          VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
    args: ["live_osint_1", "x", "Sinyal uji", "Ringkasan uji", "Sleman", "banjir", -7.7156, 110.3555, "2026-12-13T03:00:00.000Z"],
  },
];

const AUDIT_OPS_SEED: SeedStatement = {
  sql: `INSERT INTO audit_logs_ops (occurred_at, actor_role, action, entity_type, entity_id, detail_json, mode)
        VALUES (?, ?, ?, ?, ?, ?, 'live')`,
  args: ["2026-12-13T02:00:00.000Z", "operator_diy", "news_feedback.submitted", "live_incident", "live_news_1", '{"reason":"METAFORA"}'],
};

async function runSeed(client: Client, statements: ReadonlyArray<SeedStatement>): Promise<void> {
  for (const statement of statements) {
    await client.execute({ sql: statement.sql, args: statement.args });
  }
}

/** Mengisi opsDb: tabel Live + satu baris audit ops. */
async function seedOps(client: Client): Promise<void> {
  await runSeed(client, [...LIVE_TABLE_SEED, AUDIT_OPS_SEED]);
}

describe("N21-1 · cadangan dan pemulihan opsDb", () => {
  let source: DbConnection;
  let tmpDir: string;

  beforeAll(async () => {
    source = createOpsDb(":memory:");
    await ensureOpsSchema(source.client);
    await seedOps(source.client);
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mdis-n21-backup-"));
  });

  afterAll(() => {
    source.client.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("nama berkas cadangan bertanda waktu UTC dan dapat diurutkan", () => {
    expect(buildBackupFileName("2026-12-13T10:15:30.000Z")).toBe("ops-backup-20261213-101530.json");
  });

  it("cadangan → pemulihan ke basis data kosong menghasilkan isi identik di setiap tabel", async () => {
    const backup = await exportOpsBackup(source.client, "2026-12-13T10:15:30.000Z");
    expect(backup.format).toBe(OPS_BACKUP_FORMAT);
    // N21-2: kebijakan bawaan mengecualikan tabel sementara (sesi & percobaan masuk); selebihnya semua tabel ikut.
    const excluded = new Set<string>(DEFAULT_OPS_BACKUP_POLICY.excludeTables ?? []);
    const included = getOpsTableNames().filter((name) => !excluded.has(name));
    expect(Object.keys(backup.tables).sort()).toEqual([...included].sort());
    expect(backup.tables.live_incidents.rows).toHaveLength(1);

    const restored = createOpsDb(":memory:");
    try {
      await ensureOpsSchema(restored.client);
      const summary = await restoreOpsBackup(restored.client, parseOpsBackup(serializeOpsBackup(backup)));
      expect(summary.tables.live_incidents).toBe(1);

      const again = await exportOpsBackup(restored.client, "2026-12-13T10:15:30.000Z");
      expect(again).toEqual(backup);
    } finally {
      restored.client.close();
    }
  });

  it("cadangan ke berkas lalu baca ulang (alur skrip db:backup → db:restore) identik, dan berkas tidak memuat URL/token", async () => {
    process.env.MDIS_OPS_DB_AUTH_TOKEN = "token-rahasia-uji-456";
    try {
      const written = await writeOpsBackupFile(source.client, tmpDir, "2026-12-13T10:20:00.000Z");
      expect(path.basename(written.filePath)).toBe("ops-backup-20261213-102000.json");
      const text = fs.readFileSync(written.filePath, "utf8");
      expect(text).not.toContain("token-rahasia-uji-456");
      expect(text).not.toMatch(/authToken|libsql:\/\//);

      expect(findLatestBackupFile(tmpDir)).toBe(written.filePath);
      const fromFile = readOpsBackupFile(written.filePath);
      expect(fromFile).toEqual(await exportOpsBackup(source.client, "2026-12-13T10:20:00.000Z"));
    } finally {
      delete process.env.MDIS_OPS_DB_AUTH_TOKEN;
    }
  });

  it("kebijakan cadangan: tabel dapat dikecualikan dan kolom rahasia dikosongkan", async () => {
    const backup = await exportOpsBackup(source.client, "2026-12-13T10:15:30.000Z", {
      policy: { excludeTables: ["news_feedback"], redactColumns: { osint_signals: ["title"] } },
    });
    expect(backup.tables.news_feedback).toBeUndefined();
    expect(backup.tables.osint_signals.rows[0].title).toBeNull();
    expect(backup.tables.osint_signals.rows[0].summary).toBe("Ringkasan uji");
  });

  it("pemulihan menolak basis data yang sudah berisi kecuali replace=true (lalu menimpa seluruhnya)", async () => {
    const backup = await exportOpsBackup(source.client, "2026-12-13T10:15:30.000Z");
    const target = createOpsDb(":memory:");
    try {
      await ensureOpsSchema(target.client);
      await target.client.execute({
        sql: `INSERT INTO news_feedback (id, incident_id, incident_title, reason, reported_by_role, created_at)
              VALUES ('lama', 'i', 't', 'METAFORA', 'operator_diy', '2026-12-12T00:00:00.000Z')`,
        args: [],
      });
      await expect(restoreOpsBackup(target.client, backup)).rejects.toThrow(/tidak kosong/i);

      await restoreOpsBackup(target.client, backup, { replace: true });
      const rows = await target.db.select().from(newsFeedback);
      expect(rows.map((row) => row.id)).toEqual(["nfb_1"]);
    } finally {
      target.client.close();
    }
  });

  it("parseOpsBackup menolak berkas asing, versi tak dikenal, dan tabel/kolom yang tidak ada di skema", () => {
    expect(() => parseOpsBackup("bukan json")).toThrow();
    expect(() => parseOpsBackup(JSON.stringify({ format: "lain", version: 1, tables: {} }))).toThrow(/format/i);
    expect(() =>
      parseOpsBackup(JSON.stringify({ format: OPS_BACKUP_FORMAT, version: 99, createdAt: "x", tables: {} }))
    ).toThrow(/versi/i);
    expect(() =>
      parseOpsBackup(
        JSON.stringify({
          format: OPS_BACKUP_FORMAT,
          version: 1,
          createdAt: "x",
          tables: { world_events: { columns: ["id"], rows: [] } },
        })
      )
    ).toThrow(/world_events/);
    expect(() =>
      parseOpsBackup(
        JSON.stringify({
          format: OPS_BACKUP_FORMAT,
          version: 1,
          createdAt: "x",
          tables: { news_feedback: { columns: ["id; DROP TABLE x"], rows: [] } },
        })
      )
    ).toThrow(/kolom/i);
  });
});

/* -------------------------------------------------------------------------------------------------
 * F. Migrasi sekali jalan dari tabel Live lama di simDb (db:migrate:ops)
 * ----------------------------------------------------------------------------------------------- */

describe("N21-1 · migrasi tabel Live lama dari simDb ke opsDb", () => {
  let sim: DbConnection;
  let ops: DbConnection;

  beforeEach(async () => {
    sim = createDb(":memory:");
    await ensureSchema(sim.client);
    ops = createOpsDb(":memory:");
    await ensureOpsSchema(ops.client);
  });

  afterEach(() => {
    sim.client.close();
    ops.client.close();
  });

  it("tanpa tabel lama di simDb ⇒ tidak ada yang dipindahkan", async () => {
    const report = await migrateLegacyLiveTables(sim.client, ops.client);
    expect(report.totalCopied).toBe(0);
    expect(report.legacyTablesFound).toEqual([]);
  });

  it("menyalin baris tabel lama dan audit mode live; idempoten; tidak menghapus apa pun di simDb", async () => {
    // Meniru simDb pra-N21-1: tabel Live (DDL identik) hidup di basis data simulasi.
    for (const statement of LIVE_TABLE_STATEMENTS) {
      await sim.client.execute(statement);
    }
    await runSeed(sim.client, LIVE_TABLE_SEED);
    await sim.client.execute({
      sql: `INSERT INTO audit_logs (world_time, actor_role, action, entity_type, entity_id, detail_json, mode)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: ["2026-12-13T02:00:00.000Z", "operator_diy", "news_feedback.submitted", "live_incident", "live_news_1", '{"reason":"METAFORA"}', "live"],
    });
    await sim.client.execute({
      sql: `INSERT INTO audit_logs (world_time, actor_role, action, entity_type, entity_id, detail_json, mode)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: ["2026-12-07T05:30:00+07:00", "sistem", "world.tick", "world_event", "seq:1", "{}", "simulasi"],
    });

    const first = await migrateLegacyLiveTables(sim.client, ops.client);
    expect(first.legacyTablesFound).toContain("live_incidents");
    expect(first.tables.live_incidents).toMatchObject({ legacyRows: 1, copied: 1, verified: true });
    expect(first.tables.news_feedback).toMatchObject({ legacyRows: 1, copied: 1, verified: true });
    expect(first.tables.source_item_log).toMatchObject({ legacyRows: 1, copied: 1, verified: true });
    expect(first.auditLive).toMatchObject({ legacyRows: 1, copied: 1 });
    expect(first.ok).toBe(true);

    expect(await ops.db.select().from(liveIncidents)).toHaveLength(1);
    const opsAudit = await ops.db.select().from(auditLogsOps);
    expect(opsAudit).toHaveLength(1);
    expect(opsAudit[0]).toMatchObject({ action: "news_feedback.submitted", mode: "live" });

    const second = await migrateLegacyLiveTables(sim.client, ops.client);
    expect(second.totalCopied).toBe(0);
    expect(await ops.db.select().from(liveIncidents)).toHaveLength(1);
    expect(await ops.db.select().from(auditLogsOps)).toHaveLength(1);

    // Tidak ada yang dihapus dari simDb (migrasi tak merusak sumber).
    const simLive = await sim.client.execute("SELECT COUNT(*) AS n FROM live_incidents");
    expect(Number(simLive.rows[0].n)).toBe(1);
    expect(await sim.db.select().from(auditLogs)).toHaveLength(2);
  });
});

/* -------------------------------------------------------------------------------------------------
 * G. Sidik jejak simulasi tidak berubah (master I-6)
 * ----------------------------------------------------------------------------------------------- */

describe("N21-1 · sidik jejak simulasi tetap", () => {
  const BASELINE_FINGERPRINT = "95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920";

  it("seed=2026 sampai 22:00 tetap menghasilkan sidik jejak baseline walau opsDb aktif di sampingnya", async () => {
    const sim = createDb(":memory:");
    const ops = createOpsDb(":memory:");
    try {
      await ensureSchema(sim.client);
      await ensureOpsSchema(ops.client);
      await seedOps(ops.client); // data operasional ada, tetapi bukan bagian dunia simulasi
      await seedDatabase(sim.db);
      await resetWorld(sim.db, 2026);
      await advanceTo(sim.db, "22:00");
      const fp = await computeFingerprint(sim.db);
      expect(fp.eventCount).toBe(39);
      expect(fp.fingerprint).toBe(BASELINE_FINGERPRINT);
    } finally {
      sim.client.close();
      ops.client.close();
    }
  });
});
