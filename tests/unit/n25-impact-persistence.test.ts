/**
 * N25-7 - persistensi riwayat dampak (puncak-sekarang) dan koreksi manusia berjejak audit. Hermetik: `:memory:`/berkas
 * sementara, tanpa jaringan. Mode Simulasi (`world_events`) tidak boleh tersentuh (I-6).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createOpsDb, ensureOpsSchema, getReadyDb, getReadyOpsDb, getOpsTableNames, resetGlobalDbForTests } from "@/db";
import { liveCache } from "@/db/schema";
import { verifyOpsAuditChain } from "@/lib/audit/opsAudit";
import { aggregateLiveIncidents, clearLiveAggregatorCache } from "@/lib/live/aggregator";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import { buildImpactAssessment, type ImpactSourceInput } from "@/lib/live/impact/impactAssessment";
import { validateCorrectionRequest } from "@/lib/live/impact/impactCorrection";
import {
  isMeaningfulChange,
  loadImpactCorrections,
  loadImpactHistory,
  persistImpactSnapshots,
  snapshotHash,
  snapshotOf,
} from "@/lib/live/impact/impactStore";
import type { ImpactSnapshot, ImpactValue } from "@/lib/live/impact/impactTypes";
import { GET as impactGet } from "@/app/api/v1/live/incidents/[id]/impact/route";
import { POST as correctionPost } from "@/app/api/v1/live/incidents/[id]/impact/correction/route";
import { liveSessionHeaders } from "./helpers/liveSession";

/** Deretan angka panjang dirakit saat uji agar tidak ada nomor telepon literal di repositori (audit:privacy). */
const PHONE_LIKE = ["0812", "3456", "7890"].join("");
const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const NOW = Date.parse("2026-12-13T06:00:00.000Z");
const T1 = "2026-12-13T03:00:00.000Z";
const T2 = "2026-12-13T05:00:00.000Z";
const opts = (hazard = "banjir") => ({ incidentId: "live_x", hazard, nowMs: NOW, freshWindowHours: 72 });

function media(id: string, text: string, publishedAt = T1): ImpactSourceInput {
  return { sourceId: id, sourceName: `Media ${id}`, tier: "MEDIA", publishedAt, text };
}

function value(min: number, max = min, extra: Partial<ImpactValue> = {}): ImpactValue {
  return {
    min,
    max,
    unit: "jiwa",
    basis: "DILAPORKAN",
    confidence: 0.6,
    asOf: T1,
    phase: "TAK_DIKETAHUI",
    scope: null,
    evidence: [],
    ...extra,
  };
}

function snap(fields: ImpactSnapshot["fields"], phase: ImpactSnapshot["phase"] = "TAK_DIKETAHUI", asOf = T1): ImpactSnapshot {
  return { asOf, phase, fields };
}

const prevEnv = {
  db: process.env.MDIS_DB_URL,
  secret: process.env.MDIS_SESSION_SECRET,
  opsDb: process.env.MDIS_OPS_DB_URL,
};

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  process.env.MDIS_SESSION_SECRET = SECRET;
  await resetGlobalDbForTests();
  clearBmkgMemoryCache();
  clearLiveAggregatorCache();
});

afterAll(async () => {
  await resetGlobalDbForTests();
  for (const [key, val] of [
    ["MDIS_DB_URL", prevEnv.db],
    ["MDIS_SESSION_SECRET", prevEnv.secret],
    ["MDIS_OPS_DB_URL", prevEnv.opsDb],
  ] as const) {
    if (val === undefined) delete process.env[key];
    else process.env[key] = val;
  }
});

describe("N25-7 - kapan penilaian berubah bermakna (selisih > 10% atau fase berganti)", () => {
  it("tanpa snapshot sebelumnya => bermakna; identik atau selisih <= 10% => tidak", () => {
    const base = snap({ jiwaTerdampak: value(100) });
    expect(isMeaningfulChange(null, base)).toBe(true);
    expect(isMeaningfulChange(base, snap({ jiwaTerdampak: value(100) }))).toBe(false);
    expect(isMeaningfulChange(base, snap({ jiwaTerdampak: value(105) }))).toBe(false);
    expect(isMeaningfulChange(base, snap({ jiwaTerdampak: value(110) }))).toBe(false);
  });

  it("selisih > 10%, fase berganti, bidang baru/hilang, atau basis berganti => bermakna", () => {
    const base = snap({ jiwaTerdampak: value(100) });
    expect(isMeaningfulChange(base, snap({ jiwaTerdampak: value(120) }))).toBe(true);
    expect(isMeaningfulChange(base, snap({ jiwaTerdampak: value(100) }, "SURUT"))).toBe(true);
    expect(isMeaningfulChange(base, snap({ jiwaTerdampak: value(100), rtTerdampak: value(5, 5, { unit: "rt" }) }))).toBe(true);
    expect(isMeaningfulChange(base, snap({}))).toBe(true);
    expect(isMeaningfulChange(base, snap({ jiwaTerdampak: value(100, 100, { basis: "RESMI" }) }))).toBe(true);
  });

  it("hash isi stabil dan tidak terpengaruh derau (keyakinan, asOf); berubah bila angka berubah", () => {
    const a = snap({ jiwaTerdampak: value(100) });
    const b = snap({ jiwaTerdampak: value(100, 100, { confidence: 0.9, asOf: T2 }) }, "TAK_DIKETAHUI", T2);
    expect(snapshotHash(a)).toBe(snapshotHash(b));
    expect(snapshotHash(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(snapshotHash(a)).not.toBe(snapshotHash(snap({ jiwaTerdampak: value(101) })));
  });

  it("snapshotOf: penilaian tanpa angka => null; dengan angka => fase dari bidang terbaru", () => {
    expect(snapshotOf(buildImpactAssessment([media("a", "Banjir di Jakarta Selatan sejak pagi.")], opts()))).toBeNull();
    const a = buildImpactAssessment(
      [media("a", "Sempat 32 RT terendam di Jakarta Selatan pada puncak banjir.", T1), media("a", "Banjir Jakarta Selatan Mulai Surut, Tersisa 28 RT Tergenang", T2)],
      opts()
    );
    const s = snapshotOf(a);
    expect(s?.fields.rtTerdampak?.max).toBe(28);
    expect(s?.phase).toBe("SURUT");
    expect(s?.asOf).toBe(T2);
  });
});

describe("N25-7 - persistensi snapshot ke opsDb (live_incident_timeline + tabel snapshot)", () => {
  async function incidentWith(text: string, at = T1, id = "live_x") {
    return { id, mode: "live" as const, impactAssessment: buildImpactAssessment([media("a", text, at)], { ...opts(), incidentId: id }) };
  }

  it("menulis satu snapshot + satu baris linimasa; mengulang tanpa perubahan => idempoten", async () => {
    const { db, client } = await getReadyOpsDb();
    const inc = await incidentWith("Banjir di Jakarta Selatan, 140 warga terdampak.");
    const first = await persistImpactSnapshots(db, [inc], { nowIso: "2026-12-13T06:00:00.000Z" });
    expect(first).toEqual({ written: 1, skipped: 0 });
    const again = await persistImpactSnapshots(db, [inc], { nowIso: "2026-12-13T06:05:00.000Z" });
    expect(again).toEqual({ written: 0, skipped: 1 });
    const snaps = await client.execute("SELECT * FROM live_impact_snapshot");
    expect(snaps.rows).toHaveLength(1);
    const timeline = await client.execute("SELECT event_type, summary FROM live_incident_timeline WHERE event_type = 'IMPACT_SNAPSHOT'");
    expect(timeline.rows).toHaveLength(1);
    expect(String(timeline.rows[0].summary)).toMatch(/140/);
  });

  it("perubahan kecil (<= 10%) tidak menulis; perubahan besar menulis snapshot kedua; riwayat + puncak terbaca", async () => {
    const { db } = await getReadyOpsDb();
    await persistImpactSnapshots(db, [await incidentWith("Sempat 32 RT terendam di Jakarta Selatan.", T1)], { nowIso: T1 });
    const small = await incidentWith("Sempat 33 RT terendam di Jakarta Selatan.", T2);
    expect((await persistImpactSnapshots(db, [small], { nowIso: T2 })).written).toBe(0);
    const big = await incidentWith("Banjir Jakarta Selatan Mulai Surut, Tersisa 28 RT Tergenang", T2);
    expect((await persistImpactSnapshots(db, [big], { nowIso: T2 })).written).toBe(1);
    const history = await loadImpactHistory(db, "live_x");
    expect(history.snapshots.map((s) => s.fields.rtTerdampak?.max)).toEqual([32, 28]);
    expect(history.snapshots.map((s) => s.phase)).toEqual(["PUNCAK", "SURUT"]); // "sempat 32 RT" = puncak (N25-4), lalu "mulai surut"
    expect(history.peaks.rtTerdampak?.max).toBe(32); // puncak historis
    expect(history.snapshots[1].hash).toMatch(/^[0-9a-f]{64}$/);
    expect(history.snapshots[1].sources).toContain("Media a");
  });

  it("riwayat bertahan setelah restart opsDb (koneksi baru ke berkas yang sama)", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mdis-impact-"));
    const url = `file:${path.join(dir, "ops.db").replace(/\\/g, "/")}`;
    const first = createOpsDb(url);
    try {
      await ensureOpsSchema(first.client);
      await persistImpactSnapshots(first.db, [await incidentWith("Banjir di Padang Pariaman, 118 KK terdampak.")], { nowIso: T1 });
    } finally {
      first.client.close();
    }
    const second = createOpsDb(url);
    try {
      await ensureOpsSchema(second.client); // idempoten pada basis data yang sudah ada
      const history = await loadImpactHistory(second.db, "live_x");
      expect(history.snapshots).toHaveLength(1);
      expect(history.snapshots[0].fields.kkTerdampak?.max).toBe(118);
    } finally {
      second.client.close();
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      } catch {
        // Windows menahan kunci berkas sesaat; direktori sementara dibersihkan sistem operasi.
      }
    }
  });

  it("skema idempoten (dua kali) dan tabel baru terdaftar; Mode Simulasi (world_events) tidak berubah", async () => {
    const { client } = await getReadyOpsDb();
    await ensureOpsSchema(client);
    await ensureOpsSchema(client);
    expect(getOpsTableNames()).toEqual(expect.arrayContaining(["live_impact_snapshot", "live_impact_correction"]));
    const sim = await getReadyDb();
    const before = Number((await sim.client.execute("SELECT COUNT(*) AS n FROM world_events")).rows[0].n);
    const { db } = await getReadyOpsDb();
    await persistImpactSnapshots(db, [await incidentWith("Banjir di Jakarta Selatan, 140 warga terdampak.")], { nowIso: T1 });
    const after = Number((await sim.client.execute("SELECT COUNT(*) AS n FROM world_events")).rows[0].n);
    expect(after).toBe(before);
    const simTables = (await sim.client.execute("SELECT name FROM sqlite_master WHERE type='table'")).rows.map((r) => String(r.name));
    expect(simTables).not.toContain("live_impact_snapshot");
    expect(simTables).not.toContain("live_impact_correction");
  });
});

describe("N25-7 - aturan koreksi (validasi murni)", () => {
  const current = value(140);
  it("koreksi butuh nilai, alasan; setujui hanya angka DILAPORKAN; RESMI tidak dapat diubah dari sini", () => {
    const ok = { field: "jiwaTerdampak" as const, action: "koreksi" as const, min: 150, max: 150, reason: "Dikonfirmasi TRC di lokasi" };
    expect(validateCorrectionRequest(ok, current)).toEqual({ ok: true });
    expect(validateCorrectionRequest({ ...ok, min: undefined }, current)).toMatchObject({ ok: false });
    expect(validateCorrectionRequest({ ...ok, min: 200, max: 100 }, current)).toMatchObject({ ok: false });
    expect(validateCorrectionRequest({ ...ok, reason: "ok" }, current)).toMatchObject({ ok: false });
    expect(validateCorrectionRequest({ ...ok, reason: `Hubungi ${PHONE_LIKE} untuk info` }, current)).toMatchObject({ ok: false });
    expect(validateCorrectionRequest({ ...ok, action: "setujui" }, current)).toEqual({ ok: true });
    expect(validateCorrectionRequest({ ...ok, action: "setujui" }, value(140, 140, { basis: "TURUNAN" }))).toMatchObject({ ok: false });
    expect(validateCorrectionRequest({ ...ok, action: "setujui" }, undefined)).toMatchObject({ ok: false });
    expect(validateCorrectionRequest({ ...ok, action: "tolak" }, undefined)).toMatchObject({ ok: false });
    const resmi = value(140, 140, { basis: "RESMI" });
    for (const action of ["koreksi", "setujui", "tolak"] as const) {
      const verdict = validateCorrectionRequest({ ...ok, action }, resmi);
      expect(verdict).toMatchObject({ ok: false });
      if (!verdict.ok) expect(verdict.message).toMatch(/resmi/i);
    }
    // koreksi pada bidang yang belum ada (menambah angka) diperbolehkan
    expect(validateCorrectionRequest(ok, undefined)).toEqual({ ok: true });
  });
});

describe("N25-7 - koreksi diterapkan pada penilaian (tidak menghapus nilai sumber; tidak pernah RESMI)", () => {
  const text = "Banjir di Jakarta Selatan, 140 warga terdampak.";
  const base = (corrections: Parameters<typeof buildImpactAssessment>[1]["corrections"]) =>
    buildImpactAssessment([media("a", text)], { ...opts(), corrections });
  const correction = (action: "setujui" | "koreksi" | "tolak", extra: Record<string, unknown> = {}) => ({
    id: "c1",
    incidentId: "live_x",
    field: "jiwaTerdampak" as const,
    action,
    min: null,
    max: null,
    reason: "Dikonfirmasi TRC di lokasi",
    actorRole: "operator_diy",
    at: "2026-12-13T05:30:00.000Z",
    original: { min: 140, max: 140, basis: "DILAPORKAN" as const, phase: "TAK_DIKETAHUI" as const, sourceName: "Media a" },
    ...extra,
  });

  it("koreksi: nilai koordinator menang, nilai sumber tetap sebagai pembanding, label Internal MDMC (usulan)", () => {
    const a = base([correction("koreksi", { min: 150, max: 150 })]);
    const jiwa = a.fields.jiwaTerdampak;
    expect(jiwa?.min).toBe(150);
    expect(jiwa?.basis).toBe("DILAPORKAN");
    expect(jiwa?.verification).toMatchObject({ status: "DIKOREKSI", byRole: "operator_diy", original: { min: 140, max: 140 } });
    expect(jiwa?.confidence).toBeGreaterThanOrEqual(0.85);
    expect(a.headline.affectedBest).toBe(150);
    expect(a.headline.label).toMatch(/Internal MDMC \(usulan\)/);
    expect(a.headline.basis).not.toBe("RESMI");
    expect(a.candidates?.some((c) => c.min === 140 && c.sourceTier === "MEDIA")).toBe(true);
    expect(a.corrections?.[0]).toMatchObject({ field: "jiwaTerdampak", action: "koreksi" });
  });

  it("setujui: nilai sama, ditandai DISETUJUI dengan keyakinan naik", () => {
    const a = base([correction("setujui")]);
    const jiwa = a.fields.jiwaTerdampak;
    expect(jiwa?.min).toBe(140);
    expect(jiwa?.verification?.status).toBe("DISETUJUI");
    expect(jiwa?.confidence).toBeGreaterThanOrEqual(0.85);
    expect(a.headline.label).toMatch(/Internal MDMC \(usulan\)/);
  });

  it("tolak: angka itu disingkirkan dari penilaian, tetapi angka BARU berbeda dari sumber lain tetap muncul", () => {
    const rejected = base([correction("tolak")]);
    expect(rejected.fields.jiwaTerdampak).toBeUndefined();
    expect(rejected.headline.basis).toBe("TIDAK_ADA");
    expect(rejected.corrections?.[0].action).toBe("tolak");
    const later = buildImpactAssessment([media("a", text), media("b", "Banjir di Jakarta Selatan, 160 warga terdampak.", T2)], {
      ...opts(),
      corrections: [correction("tolak")],
    });
    expect(later.fields.jiwaTerdampak?.min).toBe(160);
  });

  it("koreksi terbaru per bidang yang berlaku; koreksi tidak berlaku bila data RESMI kemudian masuk", () => {
    const sequence = [correction("koreksi", { min: 150, max: 150, at: "2026-12-13T05:00:00.000Z" }), correction("tolak", { id: "c2", at: "2026-12-13T05:40:00.000Z" })];
    expect(base(sequence).fields.jiwaTerdampak).toBeUndefined();
    const official = buildImpactAssessment(
      [{ sourceId: "bnpb", sourceName: "BNPB", tier: "RESMI", publishedAt: T2, structured: [{ field: "jiwaTerdampak", min: 175, max: 175 }] }, media("a", text)],
      { ...opts(), corrections: [correction("koreksi", { min: 150, max: 150 })] }
    );
    expect(official.fields.jiwaTerdampak?.basis).toBe("RESMI");
    expect(official.fields.jiwaTerdampak?.min).toBe(175);
    expect(official.fields.jiwaTerdampak?.verification).toBeUndefined();
  });
});

describe("N25-7 - rute POST /impact/correction (sesi nyata, zod, audit berantai)", () => {
  const INCIDENT = "live_x";
  const url = `http://127.0.0.1:3000/api/v1/live/incidents/${INCIDENT}/impact/correction`;
  const params = { params: Promise.resolve({ id: INCIDENT }) };

  function post(body: unknown, headers: Record<string, string> = {}): NextRequest {
    return new NextRequest(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  }

  async function seedSnapshot(text = "Banjir di Jakarta Selatan, 140 warga terdampak."): Promise<void> {
    const { db } = await getReadyOpsDb();
    await persistImpactSnapshots(
      db,
      [{ id: INCIDENT, mode: "live", impactAssessment: buildImpactAssessment([media("a", text)], opts()) }],
      { nowIso: T1 }
    );
  }

  const valid = { field: "jiwaTerdampak", action: "koreksi", min: 150, max: 150, reason: "Dikonfirmasi TRC di lokasi" };

  it("anonim => 401; peran tanpa wewenang (relawan_sleman) => 403", async () => {
    await seedSnapshot();
    expect((await correctionPost(post(valid), params)).status).toBe(401);
    const forbidden = await correctionPost(post(valid, await liveSessionHeaders("relawan_sleman")), params);
    expect(forbidden.status).toBe(403);
  });

  it("validasi zod/aturan => 422 (alasan wajib, rentang, bidang tidak dikenal, nomor telepon, RESMI, belum ada penilaian)", async () => {
    const headers = await liveSessionHeaders("operator_diy");
    // belum ada snapshot: setujui/tolak tidak punya nilai asal
    expect((await correctionPost(post({ ...valid, action: "setujui" }, headers), params)).status).toBe(422);
    await seedSnapshot();
    for (const bad of [
      { ...valid, reason: "" },
      { ...valid, reason: "x" },
      { ...valid, min: undefined },
      { ...valid, min: 300, max: 100 },
      { ...valid, field: "bukanBidang" },
      { ...valid, action: "hapus" },
      { ...valid, reason: `Telepon ${PHONE_LIKE} saja` },
    ]) {
      const res = await correctionPost(post(bad, headers), params);
      expect(res.status, JSON.stringify(bad)).toBe(422);
    }
    expect((await correctionPost(post("{bukan json", headers), params)).status).toBe(400);
  });

  it("koreksi sah => 200; nilai sumber tersimpan sebagai pembanding; tidak pernah RESMI; audit berantai utuh tanpa teks alasan", async () => {
    await seedSnapshot();
    const headers = await liveSessionHeaders("operator_diy");
    const sim = await getReadyDb();
    const worldBefore = Number((await sim.client.execute("SELECT COUNT(*) AS n FROM world_events")).rows[0].n);
    const res = await correctionPost(post(valid, headers), params);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, officialStatusMutated: false });
    expect(body.label).toMatch(/Internal MDMC \(usulan\)/);
    expect(JSON.stringify(body)).not.toMatch(/instruksikan|perintahkan|wajib dilaksanakan/i);

    const { db, client } = await getReadyOpsDb();
    const stored = await loadImpactCorrections(db, [INCIDENT]);
    const rows = stored.get(INCIDENT) ?? [];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ field: "jiwaTerdampak", action: "koreksi", min: 150, max: 150, actorRole: "operator_diy" });
    expect(rows[0].original).toMatchObject({ min: 140, max: 140, basis: "DILAPORKAN" }); // nilai sumber TIDAK dihapus

    const audit = await client.execute("SELECT action, detail_json FROM audit_logs_ops WHERE action = 'live.impact_correction'");
    expect(audit.rows).toHaveLength(1);
    expect(String(audit.rows[0].detail_json)).not.toContain("TRC");
    expect(JSON.parse(String(audit.rows[0].detail_json))).toMatchObject({ field: "jiwaTerdampak", impactAction: "koreksi", hasReason: true });
    const chain = await verifyOpsAuditChain(db);
    expect(chain.intact).toBe(true);

    const timeline = await client.execute("SELECT event_type FROM live_incident_timeline WHERE event_type = 'IMPACT_CORRECTION'");
    expect(timeline.rows).toHaveLength(1);
    const worldAfter = Number((await sim.client.execute("SELECT COUNT(*) AS n FROM world_events")).rows[0].n);
    expect(worldAfter).toBe(worldBefore);
  });

  it("GET /impact: publik, memuat riwayat + koreksi tanpa teks alasan/peran pelaku", async () => {
    await seedSnapshot();
    const headers = await liveSessionHeaders("operator_diy");
    await correctionPost(post(valid, headers), params);
    const res = await impactGet(new NextRequest(`http://127.0.0.1:3000/api/v1/live/incidents/${INCIDENT}/impact`), params);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.snapshots).toHaveLength(1);
    expect(body.corrections).toHaveLength(1);
    expect(body.corrections[0]).toMatchObject({ field: "jiwaTerdampak", action: "koreksi" });
    expect(JSON.stringify(body.corrections)).not.toContain("TRC");
    expect(body.corrections[0].reason).toBeUndefined();
    expect(body.notice).toMatch(/Internal MDMC \(usulan\)/);
  });
});

describe("N25-7 - agregator: koreksi tersimpan diterapkan dan snapshot ditulis tiap siklus", () => {
  function kompasRss(title: string, description: string): string {
    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Kompas Regional</title>
  <item>
    <title><![CDATA[${title} - Kompas.com]]></title>
    <link>https://regional.kompas.com/read/2026/12/06/lampahan-aceh-banjir-bandang-n25-7</link>
    <pubDate>Sun, 06 Dec 2026 10:00:00 GMT</pubDate>
    <description><![CDATA[${description}]]></description>
    <source url="https://regional.kompas.com">Kompas.com</source>
  </item>
</channel></rss>`;
  }

  it("angka tertulis => snapshot tersimpan; koreksi koordinator pada siklus berikutnya mengubah headline tanpa menghapus sumber", async () => {
    const { db: opsDb } = await getReadyOpsDb();
    await opsDb.delete(liveCache);
    const rss = kompasRss(
      "Lampahan Aceh Kembali Diterjang Banjir Bandang, 140 Warga Terdampak",
      "BENER MERIAH, KOMPAS.com - Banjir bandang kembali menerjang kawasan Lampahan, Kecamatan Timang Gajah, Kabupaten Bener Meriah, Aceh. Sebanyak 140 warga terdampak dan material kayu dan lumpur menutup jalur nasional Bireuen-Takengon."
    );
    const mockFetch = async (input: string | URL | Request): Promise<Response> => {
      const reqUrl = typeof input === "string" ? input : input.toString();
      if (reqUrl.includes("news.google.com/rss") && reqUrl.includes("kompas.com")) {
        return new Response(rss, { status: 200, headers: { "content-type": "application/rss+xml; charset=utf-8" } });
      }
      return new Response("Not Found", { status: 404 });
    };
    const dbs = { sim: (await getReadyDb()).db, ops: opsDb };
    const run = async () =>
      aggregateLiveIncidents(dbs, { fetchFn: mockFetch, nowMs: () => Date.parse("2026-12-07T11:00:00.000Z"), forceRefresh: true });

    const first = await run();
    const target = first.incidents.find((i) => /lampahan/i.test(i.title));
    expect(target?.impactAssessment?.fields.jiwaTerdampak?.min).toBe(140);
    const history = await loadImpactHistory(opsDb, target!.id);
    expect(history.snapshots.length).toBeGreaterThanOrEqual(1);

    const headers = await liveSessionHeaders("operator_diy");
    const res = await correctionPost(
      new NextRequest(`http://127.0.0.1:3000/api/v1/live/incidents/${encodeURIComponent(target!.id)}/impact/correction`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({ field: "jiwaTerdampak", action: "koreksi", min: 190, max: 210, reason: "Pendataan posko menunjukkan angka lebih tinggi" }),
      }),
      { params: Promise.resolve({ id: target!.id }) }
    );
    expect(res.status).toBe(200);

    clearLiveAggregatorCache();
    const second = await run();
    const corrected = second.incidents.find((i) => i.id === target!.id);
    expect(corrected?.impactAssessment?.fields.jiwaTerdampak).toMatchObject({ min: 190, max: 210, basis: "DILAPORKAN" });
    expect(corrected?.impactAssessment?.fields.jiwaTerdampak?.verification?.status).toBe("DIKOREKSI");
    expect(corrected?.impactAssessment?.candidates?.some((c) => c.field === "jiwaTerdampak" && c.min === 140)).toBe(true);
    expect(corrected?.affectedLow).toBe(190);
    expect(corrected?.officialStatus).toBeNull();
    const after = await loadImpactHistory(opsDb, target!.id);
    expect(after.snapshots.length).toBeGreaterThan(history.snapshots.length);
  });
});

// Penjaga: modul klien libsql yang dipakai tes restart harus tersedia (bukan better-sqlite3).
describe("N25-7 - pagar driver", () => {
  it("memakai @libsql/client (bukan driver native)", () => {
    expect(typeof createClient).toBe("function");
  });
});
