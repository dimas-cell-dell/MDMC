/**
 * N21-3 — log audit tak-dapat-diubah: rantai hash `hash = sha256(prevHash + canonicalJson(entry))`.
 *
 * A. Fungsi murni (`auditChain.ts`): JSON kanonik, hash sesuai spesifikasi L3, verifikator mendeteksi ubah/hapus/
 *    sisip/tukar/NULL di tengah rantai, baris lama tanpa hash di awal, jangkar `headHash` untuk pemotongan ujung.
 * B. Penulis tunggal `appendOpsAudit` pada basis data nyata (`:memory:` dan berkas): genesis, penautan, balapan
 *    (banyak penulis serentak, dua koneksi ke berkas yang sama), pemalsuan lewat SQL terdeteksi, tidak ada jalur
 *    ubah/hapus di kode aplikasi.
 * Hermetik: tanpa jaringan.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import {
  AUDIT_GENESIS_HASH,
  AuditChainVerifier,
  canonicalJson,
  computeAuditHash,
  verifyAuditRows,
  type AuditHashInput,
  type AuditStoredRow,
} from "@/lib/audit/auditChain";
import { appendOpsAudit, verifyOpsAuditChain } from "@/lib/audit/opsAudit";

/* -------------------------------------------------------------------------------------------------
 * A. Fungsi murni
 * ----------------------------------------------------------------------------------------------- */

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function entry(n: number, extra: Partial<AuditHashInput> = {}): AuditHashInput {
  return {
    at: `2026-12-13T08:${String(n).padStart(2, "0")}:00.000Z`,
    actorRole: "operator_diy",
    action: "uji.aksi",
    entityType: "uji",
    entityId: `e${n}`,
    mode: "live",
    detail: { n, nested: { b: 2, a: 1 } },
    ...extra,
  };
}

/** Rantai sah n baris dibangun langsung dari `computeAuditHash` (tanpa basis data). */
function makeChain(count: number): AuditStoredRow[] {
  const rows: AuditStoredRow[] = [];
  let prev = AUDIT_GENESIS_HASH;
  for (let i = 1; i <= count; i += 1) {
    const e = entry(i);
    const hash = computeAuditHash(prev, e);
    rows.push({
      id: i,
      occurredAt: e.at,
      actorRole: e.actorRole,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId,
      detailJson: canonicalJson(e.detail),
      mode: e.mode,
      prevHash: prev,
      hash,
    });
    prev = hash;
  }
  return rows;
}

describe("N21-3 · JSON kanonik dan hash rantai (murni)", () => {
  it("genesis = 64 nol heksa", () => {
    expect(AUDIT_GENESIS_HASH).toBe("0".repeat(64));
  });

  it("canonicalJson: kunci diurutkan rekursif, tanpa spasi, urutan larik dipertahankan", () => {
    expect(canonicalJson({ b: 1, a: { d: 4, c: [3, { z: 1, y: 2 }] } })).toBe('{"a":{"c":[3,{"y":2,"z":1}],"d":4},"b":1}');
  });

  it("canonicalJson: urutan kunci masukan tidak memengaruhi hasil", () => {
    expect(canonicalJson({ a: 1, b: { x: 1, y: 2 } })).toBe(canonicalJson({ b: { y: 2, x: 1 }, a: 1 }));
  });

  it("canonicalJson: undefined dibuang, NaN/Infinity → null, Date → ISO, bigint → teks, null tetap null", () => {
    expect(canonicalJson({ a: undefined, b: Number.NaN, c: Number.POSITIVE_INFINITY, d: null })).toBe('{"b":null,"c":null,"d":null}');
    expect(canonicalJson({ t: new Date("2026-12-13T01:02:03.000Z") })).toBe('{"t":"2026-12-13T01:02:03.000Z"}');
    expect(canonicalJson({ big: BigInt(12) })).toBe('{"big":"12"}');
    expect(canonicalJson(undefined)).toBe("null");
    expect(canonicalJson("aé\"\n")).toBe(JSON.stringify("aé\"\n"));
  });

  it("computeAuditHash = sha256(prevHash + canonicalJson(entri)) persis seperti L3", () => {
    const e = entry(1);
    const expected = sha256(AUDIT_GENESIS_HASH + canonicalJson(e));
    expect(computeAuditHash(AUDIT_GENESIS_HASH, e)).toBe(expected);
    expect(expected).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hash berubah bila satu bidang atau prevHash berubah (tiap bidang tercakup)", () => {
    const base = computeAuditHash(AUDIT_GENESIS_HASH, entry(1));
    const mutations: Array<Partial<AuditHashInput>> = [
      { at: "2026-12-13T09:00:00.000Z" },
      { actorRole: "admin_pusat" },
      { action: "uji.lain" },
      { entityType: "lain" },
      { entityId: "lain" },
      { mode: "simulasi" },
      { detail: { n: 2 } },
    ];
    for (const m of mutations) {
      expect(computeAuditHash(AUDIT_GENESIS_HASH, entry(1, m)), JSON.stringify(m)).not.toBe(base);
    }
    expect(computeAuditHash("a".repeat(64), entry(1))).not.toBe(base);
  });
});

describe("N21-3 · verifikator rantai (murni)", () => {
  it("rantai kosong: utuh, tanpa headHash", () => {
    expect(verifyAuditRows([])).toMatchObject({
      intact: true,
      totalRows: 0,
      chainedRows: 0,
      legacyUnchainedRows: 0,
      headHash: null,
      lastId: null,
      firstBroken: null,
    });
  });

  it("rantai sah 5 baris: utuh, headHash = hash baris terakhir", () => {
    const rows = makeChain(5);
    const report = verifyAuditRows(rows);
    expect(report).toMatchObject({ intact: true, totalRows: 5, chainedRows: 5, lastId: 5, firstBroken: null });
    expect(report.headHash).toBe(rows[4].hash);
  });

  it("isi baris 3 diubah ⇒ baris rusak pertama = 3 (HASH_TIDAK_COCOK)", () => {
    const rows = makeChain(5);
    rows[2] = { ...rows[2], action: "uji.dipalsukan" };
    const report = verifyAuditRows(rows);
    expect(report.intact).toBe(false);
    expect(report.firstBroken).toMatchObject({ id: 3, reason: "HASH_TIDAK_COCOK" });
  });

  it("detail baris 2 diubah ⇒ terdeteksi di baris 2", () => {
    const rows = makeChain(4);
    rows[1] = { ...rows[1], detailJson: canonicalJson({ n: 999 }) };
    expect(verifyAuditRows(rows).firstBroken).toMatchObject({ id: 2, reason: "HASH_TIDAK_COCOK" });
  });

  it("baris 3 dihapus ⇒ rantai terputus di baris 4 (RANTAI_TERPUTUS)", () => {
    const rows = makeChain(5);
    rows.splice(2, 1);
    const report = verifyAuditRows(rows);
    expect(report.intact).toBe(false);
    expect(report.firstBroken).toMatchObject({ id: 4, reason: "RANTAI_TERPUTUS" });
  });

  it("dua baris bertetangga ditukar tempatnya ⇒ terdeteksi", () => {
    const rows = makeChain(5);
    [rows[1], rows[2]] = [rows[2], rows[1]];
    expect(verifyAuditRows(rows).intact).toBe(false);
  });

  it("baris palsu disisipkan di tengah ⇒ terdeteksi", () => {
    const rows = makeChain(4);
    const forged: AuditStoredRow = {
      ...rows[1],
      id: 99,
      action: "uji.sisipan",
      hash: sha256("palsu"),
      prevHash: rows[1].hash,
    };
    rows.splice(2, 0, forged);
    expect(verifyAuditRows(rows).intact).toBe(false);
  });

  it("hash di tengah rantai dikosongkan (NULL) ⇒ HASH_HILANG", () => {
    const rows = makeChain(4);
    rows[2] = { ...rows[2], hash: null, prevHash: null };
    expect(verifyAuditRows(rows).firstBroken).toMatchObject({ id: 3, reason: "HASH_HILANG" });
  });

  it("hanya salah satu dari prev_hash/hash NULL ⇒ HASH_HILANG", () => {
    const rows = makeChain(3);
    rows[1] = { ...rows[1], prevHash: null };
    expect(verifyAuditRows(rows).firstBroken).toMatchObject({ id: 2, reason: "HASH_HILANG" });
  });

  it("baris lama tanpa hash di AWAL dilaporkan sebagai legacy, bukan kerusakan; rantai dimulai dari genesis", () => {
    const chain = makeChain(3);
    const legacy: AuditStoredRow[] = [
      { id: -2, occurredAt: "2026-12-01T00:00:00.000Z", actorRole: "x", action: "lama", entityType: "e", entityId: "1", detailJson: "{}", mode: "live", prevHash: null, hash: null },
      { id: -1, occurredAt: "2026-12-02T00:00:00.000Z", actorRole: "x", action: "lama", entityType: "e", entityId: "2", detailJson: "{}", mode: "live", prevHash: null, hash: null },
    ];
    const report = verifyAuditRows([...legacy, ...chain]);
    expect(report).toMatchObject({ intact: true, legacyUnchainedRows: 2, chainedRows: 3, totalRows: 5 });
  });

  it("baris tanpa hash yang muncul SESUDAH rantai dimulai ⇒ HASH_HILANG", () => {
    const rows = makeChain(2);
    rows.push({ ...rows[0], id: 3, hash: null, prevHash: null });
    expect(verifyAuditRows(rows).firstBroken).toMatchObject({ id: 3, reason: "HASH_HILANG" });
  });

  it("baris berhash pertama tidak berawal dari genesis ⇒ RANTAI_TERPUTUS (awal rantai dipangkas)", () => {
    const rows = makeChain(4).slice(1);
    expect(verifyAuditRows(rows).firstBroken).toMatchObject({ id: 2, reason: "RANTAI_TERPUTUS" });
  });

  it("detail_json bukan JSON ⇒ DETAIL_RUSAK", () => {
    const rows = makeChain(3);
    rows[1] = { ...rows[1], detailJson: "{bukan json" };
    expect(verifyAuditRows(rows).firstBroken).toMatchObject({ id: 2, reason: "DETAIL_RUSAK" });
  });

  it("jangkar headHash: ditemukan ⇒ utuh; ujung rantai dipotong ⇒ JANGKAR_TIDAK_DITEMUKAN", () => {
    const rows = makeChain(5);
    const head = rows[4].hash as string;
    expect(verifyAuditRows(rows, { expectedHeadHash: head })).toMatchObject({
      intact: true,
      anchor: { expectedHeadHash: head, found: true },
    });
    const truncated = rows.slice(0, 3);
    const report = verifyAuditRows(truncated, { expectedHeadHash: head });
    expect(report.intact).toBe(false);
    expect(report.anchor).toEqual({ expectedHeadHash: head, found: false });
    expect(report.firstBroken).toMatchObject({ reason: "JANGKAR_TIDAK_DITEMUKAN" });
  });

  it("pelaporan hanya kerusakan PERTAMA walau ada banyak; jumlah baris tetap dihitung", () => {
    const rows = makeChain(6);
    rows[1] = { ...rows[1], action: "palsu" };
    rows[4] = { ...rows[4], action: "palsu" };
    const report = verifyAuditRows(rows);
    expect(report.firstBroken?.id).toBe(2);
    expect(report.totalRows).toBe(6);
  });

  it("verifikator inkremental setara dengan verifyAuditRows", () => {
    const rows = makeChain(7);
    const verifier = new AuditChainVerifier();
    for (const row of rows) verifier.push(row);
    expect(verifier.finish()).toEqual(verifyAuditRows(rows));
  });

  it("laporan tidak memuat isi baris (tanpa detail/aktor) — hanya id, alasan, pesan", () => {
    const rows = makeChain(3);
    rows[1] = { ...rows[1], detailJson: canonicalJson({ rahasia: "isi-sensitif" }) };
    const dump = JSON.stringify(verifyAuditRows(rows));
    expect(dump).not.toContain("isi-sensitif");
  });
});

/* -------------------------------------------------------------------------------------------------
 * B. Penulis tunggal pada basis data nyata
 * ----------------------------------------------------------------------------------------------- */

interface RawRow {
  id: number;
  prev_hash: string | null;
  hash: string | null;
  detail_json: string;
}

async function rawRows(client: Client): Promise<RawRow[]> {
  const res = await client.execute("SELECT id, prev_hash, hash, detail_json FROM audit_logs_ops ORDER BY id");
  return res.rows.map((r) => ({
    id: Number(r.id),
    prev_hash: r.prev_hash === null ? null : String(r.prev_hash),
    hash: r.hash === null ? null : String(r.hash),
    detail_json: String(r.detail_json),
  }));
}

function sample(n: number, detail: Record<string, unknown> = { n }) {
  return {
    at: `2026-12-13T09:${String(n % 60).padStart(2, "0")}:00.000Z`,
    actorRole: "operator_diy",
    action: "uji.aksi",
    entityType: "uji",
    entityId: `e${n}`,
    detail,
  };
}

describe("N21-3 · appendOpsAudit membentuk rantai hash", () => {
  let ops: DbConnection;

  beforeEach(async () => {
    ops = createOpsDb(":memory:");
    await ensureOpsSchema(ops.client);
  });
  afterEach(() => {
    ops.client.close();
  });

  it("baris pertama: prev_hash = genesis; hash sesuai rumus L3 dihitung ulang dari kolom tersimpan", async () => {
    await appendOpsAudit(ops.db, sample(1, { b: 2, a: 1 }));
    const [row] = await rawRows(ops.client);
    expect(row.prev_hash).toBe(AUDIT_GENESIS_HASH);
    const stored = await ops.client.execute("SELECT * FROM audit_logs_ops");
    const r = stored.rows[0];
    const recomputed = sha256(
      AUDIT_GENESIS_HASH +
        canonicalJson({
          at: String(r.occurred_at),
          actorRole: String(r.actor_role),
          action: String(r.action),
          entityType: String(r.entity_type),
          entityId: String(r.entity_id),
          mode: String(r.mode),
          detail: JSON.parse(String(r.detail_json)),
        })
    );
    expect(row.hash).toBe(recomputed);
  });

  it("detail disimpan dalam bentuk kanonik (kunci terurut)", async () => {
    await appendOpsAudit(ops.db, sample(1, { z: 1, a: { y: 2, x: 1 } }));
    const [row] = await rawRows(ops.client);
    expect(row.detail_json).toBe('{"a":{"x":1,"y":2},"z":1}');
  });

  it("baris berikutnya menaut ke hash sebelumnya; mode bawaan live", async () => {
    await appendOpsAudit(ops.db, sample(1));
    await appendOpsAudit(ops.db, sample(2));
    await appendOpsAudit(ops.db, sample(3));
    const rows = await rawRows(ops.client);
    expect(rows).toHaveLength(3);
    expect(rows[1].prev_hash).toBe(rows[0].hash);
    expect(rows[2].prev_hash).toBe(rows[1].hash);
    const mode = await ops.client.execute("SELECT DISTINCT mode FROM audit_logs_ops");
    expect(mode.rows.map((m) => String(m.mode))).toEqual(["live"]);
  });

  it("mengembalikan id, hash, prevHash baris yang ditulis", async () => {
    const first = await appendOpsAudit(ops.db, sample(1));
    const second = await appendOpsAudit(ops.db, sample(2));
    expect(first.prevHash).toBe(AUDIT_GENESIS_HASH);
    expect(second.prevHash).toBe(first.hash);
    expect(second.id).toBeGreaterThan(first.id);
  });

  it("verifyOpsAuditChain: utuh setelah banyak penulisan berurutan", async () => {
    for (let i = 1; i <= 12; i += 1) await appendOpsAudit(ops.db, sample(i));
    const report = await verifyOpsAuditChain(ops.db);
    expect(report).toMatchObject({ intact: true, totalRows: 12, chainedRows: 12, legacyUnchainedRows: 0, firstBroken: null });
    expect(report.headHash).toBe((await rawRows(ops.client))[11].hash);
  });

  it("verifyOpsAuditChain membaca per halaman (lebih dari satu halaman) dengan hasil sama", async () => {
    for (let i = 1; i <= 25; i += 1) await appendOpsAudit(ops.db, sample(i));
    const small = await verifyOpsAuditChain(ops.db, { pageSize: 4 });
    const big = await verifyOpsAuditChain(ops.db, { pageSize: 1000 });
    expect(small).toEqual(big);
    expect(small.intact).toBe(true);
    expect(small.totalRows).toBe(25);
  });

  it("40 penulis SERENTAK menghasilkan satu rantai lurus tanpa cabang (balapan ditangani CAS)", async () => {
    const results = await Promise.all(Array.from({ length: 40 }, (_, i) => appendOpsAudit(ops.db, sample(i + 1))));
    expect(new Set(results.map((r) => r.id)).size).toBe(40);
    const rows = await rawRows(ops.client);
    expect(rows).toHaveLength(40);
    expect(new Set(rows.map((r) => r.prev_hash)).size).toBe(40);
    const report = await verifyOpsAuditChain(ops.db);
    expect(report).toMatchObject({ intact: true, totalRows: 40, chainedRows: 40 });
  });

  it("pemalsuan isi lewat SQL terdeteksi dan baris pertama yang rusak dilaporkan", async () => {
    for (let i = 1; i <= 6; i += 1) await appendOpsAudit(ops.db, sample(i));
    const rows = await rawRows(ops.client);
    await ops.client.execute({ sql: "UPDATE audit_logs_ops SET action = ? WHERE id = ?", args: ["uji.dipalsukan", rows[3].id] });
    const report = await verifyOpsAuditChain(ops.db);
    expect(report.intact).toBe(false);
    expect(report.firstBroken).toMatchObject({ id: rows[3].id, reason: "HASH_TIDAK_COCOK" });
  });

  it("penghapusan baris di tengah lewat SQL terdeteksi", async () => {
    for (let i = 1; i <= 6; i += 1) await appendOpsAudit(ops.db, sample(i));
    const rows = await rawRows(ops.client);
    await ops.client.execute({ sql: "DELETE FROM audit_logs_ops WHERE id = ?", args: [rows[2].id] });
    const report = await verifyOpsAuditChain(ops.db);
    expect(report.intact).toBe(false);
    expect(report.firstBroken).toMatchObject({ id: rows[3].id, reason: "RANTAI_TERPUTUS" });
  });

  it("penghitungan ulang hash satu baris saja (penyerang cerdik) tetap memutus rantai di baris berikutnya", async () => {
    for (let i = 1; i <= 5; i += 1) await appendOpsAudit(ops.db, sample(i));
    const rows = await rawRows(ops.client);
    const target = rows[2];
    const forgedDetail = canonicalJson({ n: 777 });
    const forgedHash = computeAuditHash(target.prev_hash as string, {
      at: "2026-12-13T09:03:00.000Z",
      actorRole: "operator_diy",
      action: "uji.aksi",
      entityType: "uji",
      entityId: "e3",
      mode: "live",
      detail: JSON.parse(forgedDetail),
    });
    await ops.client.execute({
      sql: "UPDATE audit_logs_ops SET detail_json = ?, hash = ? WHERE id = ?",
      args: [forgedDetail, forgedHash, target.id],
    });
    const report = await verifyOpsAuditChain(ops.db);
    expect(report.intact).toBe(false);
    expect(report.firstBroken).toMatchObject({ id: rows[3].id, reason: "RANTAI_TERPUTUS" });
  });

  it("pemotongan ujung rantai terdeteksi hanya dengan jangkar headHash yang dicatat sebelumnya", async () => {
    for (let i = 1; i <= 5; i += 1) await appendOpsAudit(ops.db, sample(i));
    const before = await verifyOpsAuditChain(ops.db);
    const rows = await rawRows(ops.client);
    await ops.client.execute({ sql: "DELETE FROM audit_logs_ops WHERE id > ?", args: [rows[2].id] });

    const withoutAnchor = await verifyOpsAuditChain(ops.db);
    expect(withoutAnchor.intact).toBe(true); // keterbatasan rantai murni: ujung yang hilang tak terlihat
    const withAnchor = await verifyOpsAuditChain(ops.db, { expectedHeadHash: before.headHash });
    expect(withAnchor.intact).toBe(false);
    expect(withAnchor.firstBroken).toMatchObject({ reason: "JANGKAR_TIDAK_DITEMUKAN" });
  });

  it("baris lama tanpa hash (sebelum rantai) dibiarkan apa adanya; rantai baru dimulai dari genesis setelahnya", async () => {
    await ops.client.execute({
      sql: `INSERT INTO audit_logs_ops (occurred_at, actor_role, action, entity_type, entity_id, detail_json, mode)
            VALUES (?, ?, ?, ?, ?, ?, 'live')`,
      args: ["2026-12-01T00:00:00.000Z", "operator_diy", "lama.aksi", "uji", "lama1", '{"a":1}'],
    });
    await ops.client.execute({
      sql: `INSERT INTO audit_logs_ops (occurred_at, actor_role, action, entity_type, entity_id, detail_json, mode)
            VALUES (?, ?, ?, ?, ?, ?, 'live')`,
      args: ["2026-12-02T00:00:00.000Z", "operator_diy", "lama.aksi", "uji", "lama2", '{"a":2}'],
    });
    await appendOpsAudit(ops.db, sample(1));
    await appendOpsAudit(ops.db, sample(2));

    const rows = await rawRows(ops.client);
    expect(rows.map((r) => r.hash === null)).toEqual([true, true, false, false]);
    expect(rows[2].prev_hash).toBe(AUDIT_GENESIS_HASH);
    expect(rows[3].prev_hash).toBe(rows[2].hash);
    // Baris lama TIDAK diubah sama sekali (tidak ada UPDATE).
    expect(rows[0].detail_json).toBe('{"a":1}');

    const report = await verifyOpsAuditChain(ops.db);
    expect(report).toMatchObject({ intact: true, legacyUnchainedRows: 2, chainedRows: 2, totalRows: 4 });
  });

  it("baris tanpa hash yang disuntik SESUDAH rantai dimulai ⇒ terdeteksi (HASH_HILANG)", async () => {
    await appendOpsAudit(ops.db, sample(1));
    await appendOpsAudit(ops.db, sample(2));
    await ops.client.execute({
      sql: `INSERT INTO audit_logs_ops (occurred_at, actor_role, action, entity_type, entity_id, detail_json, mode)
            VALUES (?, ?, ?, ?, ?, ?, 'live')`,
      args: ["2026-12-13T10:00:00.000Z", "operator_diy", "uji.sisipan", "uji", "x", "{}"],
    });
    const report = await verifyOpsAuditChain(ops.db);
    expect(report.intact).toBe(false);
    expect(report.firstBroken).toMatchObject({ reason: "HASH_HILANG" });
  });

  it("penulisan gagal dengan galat jelas bila skema audit tidak ada (tidak diam-diam)", async () => {
    const bare = createOpsDb(":memory:"); // tanpa ensureOpsSchema
    await expect(appendOpsAudit(bare.db, sample(1))).rejects.toThrow();
    bare.client.close();
  });
});

describe("N21-3 · dua koneksi ke berkas yang sama (proses terpisah) tetap satu rantai", () => {
  let dir: string;
  let url: string;
  let a: Client;
  let b: Client;

  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "mdis-audit-chain-"));
    url = `file:${path.join(dir, "ops.db").replace(/\\/g, "/")}`;
    a = createClient({ url });
    b = createClient({ url });
    await ensureOpsSchema(a);
    await ensureOpsSchema(b);
  });
  afterEach(() => {
    a.close();
    b.close();
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch {
      // Windows menahan kunci berkas SQLite sesaat setelah close(); direktori sementara dibersihkan sistem operasi.
    }
  });

  it("penulisan bergantian dan serentak dari dua koneksi ⇒ rantai utuh", async () => {
    const { drizzle } = await import("drizzle-orm/libsql");
    const schema = await import("@/db/schema");
    const dbA = drizzle(a, { schema });
    const dbB = drizzle(b, { schema });
    const jobs: Array<Promise<unknown>> = [];
    // Jumlah kecil: tiap penulisan berkas dikenai fsync (mahal di Windows); cukup untuk menguji penyelaan antar-koneksi.
    for (let i = 1; i <= 10; i += 1) {
      jobs.push(appendOpsAudit(i % 2 === 0 ? dbA : dbB, sample(i)));
    }
    await Promise.all(jobs);
    const rows = await rawRows(a);
    expect(rows).toHaveLength(10);
    expect(new Set(rows.map((r) => r.prev_hash)).size).toBe(10);
    const report = await verifyOpsAuditChain(dbA);
    expect(report).toMatchObject({ intact: true, totalRows: 10, chainedRows: 10 });
  }, 30_000);
});

/* -------------------------------------------------------------------------------------------------
 * C. Tidak ada jalur ubah/hapus di kode aplikasi
 * ----------------------------------------------------------------------------------------------- */

function walk(dir: string, acc: string[] = []): string[] {
  for (const entryName of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entryName.name);
    if (entryName.isDirectory()) walk(full, acc);
    else if (/\.(ts|tsx)$/.test(entryName.name)) acc.push(full);
  }
  return acc;
}

describe("N21-3 · tidak ada jalur ubah/hapus audit_logs_ops di kode aplikasi", () => {
  const srcRoot = path.join(process.cwd(), "src");
  const files = walk(srcRoot);

  it("tidak ada UPDATE/DELETE SQL atau .update/.delete Drizzle atas audit_logs_ops", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const text = fs.readFileSync(file, "utf8");
      if (/(UPDATE|DELETE\s+FROM)\s+audit_logs_ops/i.test(text)) offenders.push(`${path.relative(srcRoot, file)} (SQL)`);
      if (/\.(update|delete)\(\s*auditLogsOps\s*\)/.test(text)) offenders.push(`${path.relative(srcRoot, file)} (Drizzle)`);
    }
    expect(offenders).toEqual([]);
  });

  it("INSERT atas audit_logs_ops hanya di penulis tunggal (auditChainStore.ts)", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const text = fs.readFileSync(file, "utf8");
      const rel = path.relative(srcRoot, file).replace(/\\/g, "/");
      const insertsSql = /INSERT\s+(OR\s+\w+\s+)?INTO\s+audit_logs_ops/i.test(text);
      const insertsDrizzle = /\.insert\(\s*auditLogsOps\s*\)/.test(text);
      if ((insertsSql || insertsDrizzle) && rel !== "lib/audit/auditChainStore.ts") offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });

  it("tidak ada rute API yang mengimpor tabel audit_logs_ops secara langsung", () => {
    const offenders: string[] = [];
    for (const file of files) {
      const rel = path.relative(srcRoot, file).replace(/\\/g, "/");
      if (!rel.startsWith("app/api/")) continue;
      const text = fs.readFileSync(file, "utf8");
      if (/auditLogsOps|audit_logs_ops/.test(text)) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });
});
