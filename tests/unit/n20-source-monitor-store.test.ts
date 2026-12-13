/**
 * N20-5 · Pemantau kesehatan & mutu sumber — penyimpanan (DB `:memory:`), integrasi agregator, dan rute API.
 *
 * Tanpa jaringan (master I-5): `fetchFn` tiruan dan jam disuntikkan. Tabel simulasi `world_events` TIDAK boleh
 * tersentuh (master I-6; sidik jari dunia tetap). Peringatan/jeda otomatis ditulis ke `audit_logs_ops` pada opsDb (mode
 * "live", N21-1) dan hanya sekali per perubahan keadaan; Status Resmi tidak pernah diubah.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { count, eq, sql } from "drizzle-orm";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests, type MdisDb } from "@/db";
import {
  auditLogsOps,
  liveCache,
  newsFeedback,
  sourceHealthState,
  sourceItemLog,
  worldEvents,
} from "@/db/schema";
import { ROLE_MAP, type RoleId } from "@/lib/auth/roles";
import { aggregateLiveIncidents, clearLiveAggregatorCache } from "@/lib/live/aggregator";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import { clearConditionalSourceCache, type LiveSourceStatusEntry } from "@/lib/live/singleFlight";
import type { NewsItemOutcome, NewsSourceCycle } from "@/lib/live/sourceMonitor";
import {
  MONITOR_ACTOR_ROLE,
  buildMonitorReport,
  loadPausedSourceIds,
  recordSourceCycle,
  recordSourceCycleSafe,
  resetSourceMonitorMemoryForTests,
  resumeSource,
} from "@/lib/live/sourceMonitorStore";
import { getAvailableSources, getEnabledFeedSources, getRegistrySource } from "@/lib/live/sourceRegistry";
import { GET as sourcesGet } from "@/app/api/v1/live/sources/route";
import { POST as resumePost } from "@/app/api/v1/live/sources/[id]/resume/route";
import { liveSessionHeaders } from "./helpers/liveSession";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const T0 = Date.parse("2026-12-13T03:00:00.000Z");
const FIXTURE_DIR = path.join(process.cwd(), "data", "fixtures", "feeds");

const iso = (ms: number): string => new Date(ms).toISOString();

function snap(
  status: LiveSourceStatusEntry["status"],
  opts: { lastSuccessMs?: number | null; retryMs?: number | null } = {}
): LiveSourceStatusEntry {
  return {
    status,
    lastSuccessAt: opts.lastSuccessMs == null ? null : iso(opts.lastSuccessMs),
    nextRetryAt: opts.retryMs == null ? null : iso(opts.retryMs),
  };
}

function cycle(
  sourceId: string,
  items: ReadonlyArray<{ key: string; outcome: NewsItemOutcome; incidentId?: string }>,
  newestPubMs: number | null = null
): NewsSourceCycle {
  return {
    sourceId,
    itemCount: items.length,
    newestPubMs,
    items: items.map((i) => ({ itemKey: i.key, outcome: i.outcome, incidentId: i.incidentId })),
  };
}

async function auditRows(opsDb: MdisDb, action?: string) {
  const rows = await opsDb.select().from(auditLogsOps);
  return action ? rows.filter((r) => r.action === action) : rows;
}

async function worldEventCount(db: MdisDb): Promise<number> {
  const [row] = await db.select({ n: count() }).from(worldEvents);
  return row?.n ?? 0;
}

/** Permintaan tanpa sesi login; `demoRole` (opsional) = header peran DEMO, yang TIDAK memberi akses tulis Live (N21-2). */
function req(method: string, url: string, demoRole?: string): NextRequest {
  const headers: Record<string, string> = {};
  if (demoRole) headers["x-mdis-role"] = demoRole;
  return new NextRequest(`http://127.0.0.1:3000${url}`, { method, headers });
}

/** Permintaan dengan sesi login nyata untuk `role` (N21-2). */
async function liveReq(method: string, url: string, role: RoleId): Promise<NextRequest> {
  return new NextRequest(`http://127.0.0.1:3000${url}`, { method, headers: await liveSessionHeaders(role) });
}

const ctx = (id: string): { params: Promise<{ id: string }> } => ({ params: Promise.resolve({ id }) });

describe("N20-5 · pemantau sumber (DB)", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;
  let db: MdisDb; // simDb (hanya untuk memastikan world_events tak tersentuh)
  let opsDb: MdisDb; // opsDb (N21-1): tabel pemantau, umpan balik, cache, dan audit ops

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    clearBmkgMemoryCache();
    clearLiveAggregatorCache();
    clearConditionalSourceCache();
    resetSourceMonitorMemoryForTests();
    vi.stubEnv("GEMINI_API_KEY", "");
    ({ db } = await getReadyDb());
    ({ db: opsDb } = await getReadyOpsDb());
    await opsDb.delete(liveCache);
    await opsDb.delete(newsFeedback);
    await opsDb.delete(sourceHealthState);
    await opsDb.delete(sourceItemLog);
    await opsDb.delete(auditLogsOps);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) delete process.env.MDIS_DB_URL;
    else process.env.MDIS_DB_URL = prevDbUrl;
  });

  /* =============================================================================================
   * A. Ledger 7 hari
   * =========================================================================================== */

  describe("A. ledger butir 7 hari", () => {
    const items = [
      { key: "k1", outcome: "lolos" as const, incidentId: "live_news_aaaaaaaaaa" },
      { key: "k2", outcome: "ditolak" as const },
      { key: "k3", outcome: "prasaring" as const },
    ];

    it("mencatat butir per sumber; siklus ulang dengan butir sama idempoten; butir baru menambah", async () => {
      const status = { harian_jogja: snap("ok", { lastSuccessMs: T0 }) };
      await recordSourceCycle(opsDb, { nowMs: T0, sourcesStatus: status, perSource: [cycle("harian_jogja", items, T0 - HOUR)] });
      await recordSourceCycle(opsDb, {
        nowMs: T0 + 60_000,
        sourcesStatus: status,
        perSource: [cycle("harian_jogja", items, T0 - HOUR)],
      });
      let report = await buildMonitorReport(opsDb, { nowMs: T0 + 60_000, sourcesStatus: status });
      const w1 = report.sources.harian_jogja.window;
      expect(w1).toMatchObject({ days: 7, fetched: 3, passed: 1, rejected: 1, filteredEarly: 1 });
      expect(w1.byOutcome).toEqual({ lolos: 1, ditolak: 1, prasaring: 1, usang: 0, duplikat: 0 });

      await recordSourceCycle(opsDb, {
        nowMs: T0 + 120_000,
        sourcesStatus: status,
        perSource: [cycle("harian_jogja", [...items, { key: "k4", outcome: "usang" }], T0 - HOUR)],
      });
      report = await buildMonitorReport(opsDb, { nowMs: T0 + 120_000, sourcesStatus: status });
      expect(report.sources.harian_jogja.window.fetched).toBe(4);
      expect(report.sources.harian_jogja.window.byOutcome.usang).toBe(1);
    });

    it("kunci butir yang sama pada sumber BERBEDA dihitung terpisah (kunci ledger = sumber + butir)", async () => {
      await recordSourceCycle(opsDb, {
        nowMs: T0,
        sourcesStatus: {},
        perSource: [cycle("harian_jogja", [{ key: "same", outcome: "lolos" }]), cycle("radar_jogja", [{ key: "same", outcome: "duplikat" }])],
      });
      const report = await buildMonitorReport(opsDb, { nowMs: T0, sourcesStatus: {} });
      expect(report.sources.harian_jogja.window.byOutcome.lolos).toBe(1);
      expect(report.sources.radar_jogja.window.byOutcome.duplikat).toBe(1);
    });

    it("butir yang pertama terlihat > 7 hari lalu tidak masuk jendela; ≥ retensi dipangkas", async () => {
      const longAgo = T0 - 8 * DAY;
      await recordSourceCycle(opsDb, {
        nowMs: longAgo,
        sourcesStatus: {},
        perSource: [cycle("harian_jogja", [{ key: "lama", outcome: "lolos" }])],
      });
      await recordSourceCycle(opsDb, {
        nowMs: T0,
        sourcesStatus: {},
        perSource: [cycle("harian_jogja", [{ key: "baru", outcome: "ditolak" }])],
      });
      const report = await buildMonitorReport(opsDb, { nowMs: T0, sourcesStatus: {} });
      expect(report.sources.harian_jogja.window.fetched).toBe(1);
      expect(report.sources.harian_jogja.window.byOutcome.ditolak).toBe(1);

      // Pemangkasan: baris tertua dari retensi hilang pada siklus berikutnya yang sempat memangkas.
      resetSourceMonitorMemoryForTests();
      const veryOld = T0 - 40 * DAY;
      await opsDb.insert(sourceItemLog).values({
        sourceId: "harian_jogja",
        itemKey: "kuno",
        firstSeenMs: veryOld,
        outcome: "lolos",
        incidentId: null,
      });
      await recordSourceCycle(opsDb, { nowMs: T0 + HOUR, sourcesStatus: {}, perSource: [] });
      const keys = (await opsDb.select().from(sourceItemLog)).map((r) => r.itemKey);
      expect(keys).not.toContain("kuno");
      expect(keys).toContain("baru");
    });
  });

  /* =============================================================================================
   * B. Keadaan sumber & kegagalan beruntun
   * =========================================================================================== */

  describe("B. keadaan sumber", () => {
    it("sukses mencatat sukses terakhir dan item terbaru; tabel simulasi tidak tersentuh", async () => {
      const before = await worldEventCount(db);
      await recordSourceCycle(opsDb, {
        nowMs: T0,
        sourcesStatus: { bpbd_diy: snap("ok", { lastSuccessMs: T0 - 5_000 }) },
        perSource: [cycle("bpbd_diy", [{ key: "a", outcome: "lolos" }], T0 - 2 * DAY)],
      });
      const report = await buildMonitorReport(opsDb, {
        nowMs: T0,
        sourcesStatus: { bpbd_diy: snap("ok", { lastSuccessMs: T0 - 5_000 }) },
      });
      const m = report.sources.bpbd_diy;
      expect(m.status).toBe("ok");
      expect(m.statusOrigin).toBe("langsung");
      expect(m.lastSuccessAt).toBe(iso(T0 - 5_000));
      expect(m.newestItemAt).toBe(iso(T0 - 2 * DAY));
      expect(m.consecutiveFailures).toBe(0);
      expect(m.quietThresholdHours).toBe(3 * 24);
      expect(await worldEventCount(db)).toBe(before);
    });

    it("kegagalan dihitung per PERCOBAAN (penanda coba-ulang berganti), bukan per siklus; sukses mereset", async () => {
      const fail = (retryMs: number) => ({ harian_jogja: snap("backoff", { lastSuccessMs: T0 - HOUR, retryMs }) });
      await recordSourceCycle(opsDb, { nowMs: T0, sourcesStatus: fail(T0 + 120_000) });
      // Siklus 60 detik berikut masih di jendela backoff: penanda sama ⇒ bukan percobaan baru.
      await recordSourceCycle(opsDb, { nowMs: T0 + 60_000, sourcesStatus: fail(T0 + 120_000) });
      let m = (await buildMonitorReport(opsDb, { nowMs: T0 + 60_000, sourcesStatus: fail(T0 + 120_000) })).sources.harian_jogja;
      expect(m.consecutiveFailures).toBe(1);

      await recordSourceCycle(opsDb, { nowMs: T0 + 180_000, sourcesStatus: fail(T0 + 480_000) });
      m = (await buildMonitorReport(opsDb, { nowMs: T0 + 180_000, sourcesStatus: fail(T0 + 480_000) })).sources.harian_jogja;
      expect(m.consecutiveFailures).toBe(2);
      expect(m.status).toBe("backoff");

      const ok = { harian_jogja: snap("ok", { lastSuccessMs: T0 + 500_000 }) };
      await recordSourceCycle(opsDb, { nowMs: T0 + 500_000, sourcesStatus: ok });
      m = (await buildMonitorReport(opsDb, { nowMs: T0 + 500_000, sourcesStatus: ok })).sources.harian_jogja;
      expect(m.consecutiveFailures).toBe(0);
    });

    it("tanpa catatan langsung, laporan memakai keadaan TERSIMPAN (luring/restart): sukses terakhir tetap tampil", async () => {
      await recordSourceCycle(opsDb, {
        nowMs: T0,
        sourcesStatus: { bnpb_geoportal: snap("ok", { lastSuccessMs: T0 - 30_000 }) },
      });
      // Server dimulai ulang & jaringan putus: tidak ada snapshot langsung.
      const report = await buildMonitorReport(opsDb, { nowMs: T0 + 2 * HOUR, sourcesStatus: {} });
      const m = report.sources.bnpb_geoportal;
      expect(m.statusOrigin).toBe("tersimpan");
      expect(m.lastSuccessAt).toBe(iso(T0 - 30_000));
      expect(["ok", "cached_304", "backoff", "offline"]).toContain(m.status);
      // Sumber yang tidak pernah tercatat tetap muncul tanpa sukses terakhir (bukan error).
      expect(report.sources.pvmbg_magma.lastSuccessAt).toBeNull();
      expect(report.sources.pvmbg_magma.statusOrigin).toBe("tersimpan");
    });

    it("laporan memuat tepat seluruh sumber tersedia di registri (sumber tidak tersedia tidak ikut)", async () => {
      const report = await buildMonitorReport(opsDb, { nowMs: T0, sourcesStatus: {} });
      expect(Object.keys(report.sources).sort()).toEqual(getAvailableSources().map((s) => s.id).sort());
      expect(Object.keys(report.sources)).not.toContain("tribun_jogja");
      expect(report.windowDays).toBe(7);
    });
  });

  /* =============================================================================================
   * C. Auto-pause
   * =========================================================================================== */

  describe("C. auto-pause", () => {
    /** Siklus tiap 10 menit: `harian_jogja` gagal terus; `antara_terkini` (sumber lain) sehat bila `healthyOther`. */
    async function runDeadSource(opts: { cycles: number; healthyOther: boolean; sourceId?: string }) {
      const target = opts.sourceId ?? "harian_jogja";
      const pausedAt: number[] = [];
      for (let k = 0; k <= opts.cycles; k += 1) {
        const now = T0 + k * 10 * 60_000;
        const sourcesStatus: Record<string, LiveSourceStatusEntry> = {
          [target]: snap("backoff", { lastSuccessMs: T0 - HOUR, retryMs: now + 10 * 60_000 }),
        };
        if (opts.healthyOther) sourcesStatus.antara_terkini = snap("ok", { lastSuccessMs: now });
        const res = await recordSourceCycle(opsDb, { nowMs: now, sourcesStatus });
        if (res.newlyPaused.includes(target)) pausedAt.push(now);
      }
      return pausedAt;
    }

    it("sumber mati ≥ 6 jam dengan ≥ 10 kegagalan sementara sumber lain sehat ⇒ dijeda tepat sekali + audit", async () => {
      const pausedAt = await runDeadSource({ cycles: 44, healthyOther: true });
      expect(pausedAt).toEqual([T0 + 36 * 10 * 60_000]); // tepat 6 jam sejak kegagalan pertama
      expect(await loadPausedSourceIds(opsDb)).toEqual(["harian_jogja"]);

      const audits = await auditRows(opsDb, "source_health.auto_paused");
      expect(audits).toHaveLength(1);
      expect(audits[0].entityId).toBe("harian_jogja");
      expect(audits[0].actorRole).toBe(MONITOR_ACTOR_ROLE);
      expect(audits[0].mode).toBe("live");
      const detail = JSON.parse(audits[0].detailJson) as Record<string, unknown>;
      expect(detail.officialStatusMutated).toBe(false);
      expect(String(detail.reason)).toMatch(/berturut-turut/);

      const report = await buildMonitorReport(opsDb, { nowMs: T0 + 44 * 10 * 60_000, sourcesStatus: {} });
      expect(report.sources.harian_jogja.paused.paused).toBe(true);
      expect(report.sources.harian_jogja.alerts.map((a) => a.code)).toContain("DIJEDA_OTOMATIS");
    });

    it("sebelum 6 jam tidak dijeda", async () => {
      const pausedAt = await runDeadSource({ cycles: 30, healthyOther: true }); // 5 jam
      expect(pausedAt).toEqual([]);
      expect(await loadPausedSourceIds(opsDb)).toEqual([]);
    });

    it("jaringan lokal mati (tak ada sumber lain yang berhasil) ⇒ TIDAK dijeda meski mati 7 jam", async () => {
      const pausedAt = await runDeadSource({ cycles: 44, healthyOther: false });
      expect(pausedAt).toEqual([]);
      expect(await loadPausedSourceIds(opsDb)).toEqual([]);
      expect(await auditRows(opsDb, "source_health.auto_paused")).toHaveLength(0);
    });

    it("adaptor khusus otoritas (BMKG autogempa) tidak pernah dijeda otomatis", async () => {
      const pausedAt = await runDeadSource({ cycles: 44, healthyOther: true, sourceId: "bmkg_autogempa" });
      expect(pausedAt).toEqual([]);
      expect(await loadPausedSourceIds(opsDb)).toEqual([]);
    });

    it("sumber dijeda tidak lagi menaikkan hitungan kegagalan (tidak ada percobaan)", async () => {
      await runDeadSource({ cycles: 40, healthyOther: true });
      const before = await buildMonitorReport(opsDb, { nowMs: T0 + 40 * 10 * 60_000, sourcesStatus: {} });
      const failures = before.sources.harian_jogja.consecutiveFailures;
      await recordSourceCycle(opsDb, {
        nowMs: T0 + 41 * 10 * 60_000,
        sourcesStatus: {
          harian_jogja: snap("backoff", { lastSuccessMs: T0 - HOUR, retryMs: T0 + 99 * HOUR }),
          antara_terkini: snap("ok", { lastSuccessMs: T0 + 41 * 10 * 60_000 }),
        },
      });
      const after = await buildMonitorReport(opsDb, { nowMs: T0 + 41 * 10 * 60_000, sourcesStatus: {} });
      expect(after.sources.harian_jogja.consecutiveFailures).toBe(failures);
    });
  });

  /* =============================================================================================
   * D. Aktifkan kembali (manual, admin_pusat)
   * =========================================================================================== */

  describe("D. mengaktifkan kembali sumber yang dijeda", () => {
    async function seedPaused(): Promise<void> {
      for (let k = 0; k <= 40; k += 1) {
        const now = T0 + k * 10 * 60_000;
        await recordSourceCycle(opsDb, {
          nowMs: now,
          sourcesStatus: {
            harian_jogja: snap("backoff", { lastSuccessMs: T0 - HOUR, retryMs: now + 10 * 60_000 }),
            antara_terkini: snap("ok", { lastSuccessMs: now }),
          },
        });
      }
    }

    it("admin_pusat mengaktifkan kembali ⇒ tidak lagi dijeda, hitungan kegagalan mereset, audit tercatat dengan perannya", async () => {
      await seedPaused();
      expect(await loadPausedSourceIds(opsDb)).toEqual(["harian_jogja"]);
      const nowMs = T0 + 41 * 10 * 60_000;
      const result = await resumeSource(opsDb, { sourceId: "harian_jogja", role: ROLE_MAP.admin_pusat, nowMs });
      expect(result.ok).toBe(true);
      expect(await loadPausedSourceIds(opsDb)).toEqual([]);

      const m = (await buildMonitorReport(opsDb, { nowMs, sourcesStatus: {} })).sources.harian_jogja;
      expect(m.paused.paused).toBe(false);
      expect(m.paused.resumedByRole).toBe("admin_pusat");
      expect(m.paused.resumedAt).toBe(iso(nowMs));
      expect(m.consecutiveFailures).toBe(0);

      const audits = await auditRows(opsDb, "source_health.resumed");
      expect(audits).toHaveLength(1);
      expect(audits[0].actorRole).toBe("admin_pusat");
      expect(audits[0].entityId).toBe("harian_jogja");
      expect(audits[0].mode).toBe("live");
    });

    it("sumber tidak dikenal ⇒ 404; sumber yang tidak sedang dijeda ⇒ 409; keduanya tanpa audit", async () => {
      const unknown = await resumeSource(opsDb, { sourceId: "tidak_ada", role: ROLE_MAP.admin_pusat, nowMs: T0 });
      expect(unknown).toMatchObject({ ok: false, status: 404 });
      const unavailable = await resumeSource(opsDb, { sourceId: "tribun_jogja", role: ROLE_MAP.admin_pusat, nowMs: T0 });
      expect(unavailable).toMatchObject({ ok: false, status: 404 });
      const notPaused = await resumeSource(opsDb, { sourceId: "harian_jogja", role: ROLE_MAP.admin_pusat, nowMs: T0 });
      expect(notPaused).toMatchObject({ ok: false, status: 409 });
      expect(await auditRows(opsDb, "source_health.resumed")).toHaveLength(0);
    });

    it("setelah diaktifkan kembali, sumber dapat dijeda lagi hanya jika kembali memenuhi seluruh syarat dari nol", async () => {
      await seedPaused();
      await resumeSource(opsDb, { sourceId: "harian_jogja", role: ROLE_MAP.admin_pusat, nowMs: T0 + 41 * 10 * 60_000 });
      // Satu kegagalan baru tepat sesudah diaktifkan: hitungan mulai dari 1, bukan melanjutkan yang lama.
      const now = T0 + 42 * 10 * 60_000;
      const res = await recordSourceCycle(opsDb, {
        nowMs: now,
        sourcesStatus: {
          harian_jogja: snap("backoff", { lastSuccessMs: T0 - HOUR, retryMs: now + 600_000 }),
          antara_terkini: snap("ok", { lastSuccessMs: now }),
        },
      });
      expect(res.newlyPaused).toEqual([]);
      expect((await buildMonitorReport(opsDb, { nowMs: now, sourcesStatus: {} })).sources.harian_jogja.consecutiveFailures).toBe(1);
    });
  });

  /* =============================================================================================
   * E. Peringatan + audit log
   * =========================================================================================== */

  describe("E. peringatan otomatis", () => {
    it("item terbaru lebih tua dari ambang sumber ⇒ peringatan muncul SEKALI di audit meski banyak siklus; padam ⇒ tercatat sekali", async () => {
      const statusOk = { harian_jogja: snap("ok", { lastSuccessMs: T0 }) };
      for (let k = 0; k < 5; k += 1) {
        const res = await recordSourceCycle(opsDb, {
          nowMs: T0 + k * 60_000,
          sourcesStatus: statusOk,
          perSource: [cycle("harian_jogja", [{ key: "x", outcome: "lolos" }], T0 - 30 * HOUR)],
        });
        expect(res.raised.map((a) => a.code)).toEqual(k === 0 ? ["TANPA_DATA_BARU"] : []);
      }
      const raised = await auditRows(opsDb, "source_health.alert_raised");
      expect(raised).toHaveLength(1);
      expect(raised[0].entityId).toBe("harian_jogja");
      expect(raised[0].actorRole).toBe(MONITOR_ACTOR_ROLE);
      const detail = JSON.parse(raised[0].detailJson) as Record<string, unknown>;
      expect(detail.code).toBe("TANPA_DATA_BARU");
      expect(detail.officialStatusMutated).toBe(false);

      const report = await buildMonitorReport(opsDb, { nowMs: T0 + 4 * 60_000, sourcesStatus: statusOk });
      expect(report.alerts.map((a) => `${a.sourceId}:${a.code}`)).toContain("harian_jogja:TANPA_DATA_BARU");

      // Berita baru terbit ⇒ peringatan padam, tercatat sekali.
      const cleared = await recordSourceCycle(opsDb, {
        nowMs: T0 + 10 * 60_000,
        sourcesStatus: statusOk,
        perSource: [cycle("harian_jogja", [{ key: "y", outcome: "lolos" }], T0 + 5 * 60_000)],
      });
      expect(cleared.cleared).toEqual([{ sourceId: "harian_jogja", code: "TANPA_DATA_BARU" }]);
      expect(await auditRows(opsDb, "source_health.alert_cleared")).toHaveLength(1);
      expect((await auditRows(opsDb, "source_health.alert_raised"))).toHaveLength(1);
    });

    it("ambang per sumber dihormati: BPBD Bantul sepi 10 hari wajar; 40 hari memicu", async () => {
      const ok = { bpbd_bantul: snap("ok", { lastSuccessMs: T0 }) };
      const quiet = await recordSourceCycle(opsDb, {
        nowMs: T0,
        sourcesStatus: ok,
        perSource: [cycle("bpbd_bantul", [{ key: "a", outcome: "lolos" }], T0 - 10 * DAY)],
      });
      expect(quiet.raised).toEqual([]);
      const late = await recordSourceCycle(opsDb, {
        nowMs: T0 + 1000,
        sourcesStatus: ok,
        perSource: [cycle("bpbd_bantul", [{ key: "b", outcome: "ditolak" }], T0 - 10 * DAY)],
      });
      expect(late.raised).toEqual([]);

      const stale = await recordSourceCycle(opsDb, {
        nowMs: T0 + 40 * DAY,
        sourcesStatus: { bpbd_bantul: snap("ok", { lastSuccessMs: T0 + 40 * DAY }) },
        perSource: [cycle("bpbd_bantul", [{ key: "b", outcome: "ditolak" }], T0 - 10 * DAY)],
      });
      expect(stale.raised.map((a) => `${a.sourceId}:${a.code}`)).toEqual(["bpbd_bantul:TANPA_DATA_BARU"]);
    });

    it("peringatan tidak muncul untuk sumber yang gagal diambil < 24 jam, dan tidak ada peringatan palsu saat jaringan lokal mati", async () => {
      // Seluruh sumber gagal selama 30 jam, tak satu pun sehat ⇒ jaringan lokal mati ⇒ nol peringatan per sumber.
      for (let k = 0; k <= 6; k += 1) {
        const now = T0 + k * 5 * HOUR;
        const res = await recordSourceCycle(opsDb, {
          nowMs: now,
          sourcesStatus: {
            harian_jogja: snap("offline", { lastSuccessMs: T0 - 2 * HOUR, retryMs: now + 600_000 }),
            radar_jogja: snap("offline", { lastSuccessMs: T0 - 2 * HOUR, retryMs: now + 600_000 }),
          },
        });
        expect(res.raised, `siklus ${k}`).toEqual([]);
      }
      expect(await auditRows(opsDb, "source_health.alert_raised")).toHaveLength(0);
      const report = await buildMonitorReport(opsDb, { nowMs: T0 + 30 * HOUR, sourcesStatus: {} });
      expect(report.networkUp).toBe(false);
      expect(report.alerts).toEqual([]);
    });

    it("sumber gagal ≥ 24 jam sementara sumber lain sehat ⇒ TIDAK_TERJANGKAU (satu kali di audit)", async () => {
      for (let k = 0; k <= 5; k += 1) {
        const now = T0 + k * 6 * HOUR; // 0..30 jam
        await recordSourceCycle(opsDb, {
          nowMs: now,
          sourcesStatus: {
            okezone_news: snap("offline", { lastSuccessMs: T0 - HOUR, retryMs: now + 600_000 }),
            antara_terkini: snap("ok", { lastSuccessMs: now }),
          },
        });
      }
      const raised = (await auditRows(opsDb, "source_health.alert_raised")).filter((r) => r.entityId === "okezone_news");
      expect(raised).toHaveLength(1);
      expect(JSON.parse(raised[0].detailJson).code).toBe("TIDAK_TERJANGKAU");
    });
  });

  /* =============================================================================================
   * F. Presisi dari umpan balik manusia
   * =========================================================================================== */

  describe("F. presisi terukur dari umpan balik", () => {
    async function giveFeedback(
      incidentId: string,
      reason: string,
      createdAtMs: number,
      role = "operator_diy"
    ): Promise<void> {
      await opsDb.insert(newsFeedback).values({
        id: `fb_${incidentId}_${role}`,
        incidentId,
        incidentTitle: `Judul fiktif ${incidentId}`,
        hazardType: "banjir",
        sourceName: "Antara",
        incidentOccurredAt: iso(createdAtMs),
        reason,
        reportedByRole: role,
        createdAt: iso(createdAtMs),
      });
    }

    async function seedSource(sourceId: string, ids: readonly string[]): Promise<void> {
      await recordSourceCycle(opsDb, {
        nowMs: T0 - 2 * DAY,
        sourcesStatus: { [sourceId]: snap("ok", { lastSuccessMs: T0 - 2 * DAY }) },
        perSource: [
          cycle(
            sourceId,
            ids.map((id) => ({ key: `item_${id}`, outcome: "lolos" as const, incidentId: id })),
            T0 - 2 * DAY
          ),
        ],
      });
    }

    it("presisi = benar/(benar+salah) per sumber dengan atribusi lewat ledger; ≥ 10 dan < 0,8 ⇒ PRESISI_RENDAH (sekali di audit)", async () => {
      const ids = Array.from({ length: 12 }, (_, i) => `live_news_${String(i).padStart(10, "0")}`);
      await seedSource("antara_terkini", ids);
      for (let i = 0; i < 12; i += 1) {
        await giveFeedback(ids[i], i < 5 ? "SUDAH_BENAR" : "BUKAN_BENCANA_ALAM", T0 - DAY);
      }
      const nowMs = T0;
      const res = await recordSourceCycle(opsDb, {
        nowMs,
        sourcesStatus: { antara_terkini: snap("ok", { lastSuccessMs: nowMs }) },
        perSource: [cycle("antara_terkini", [], T0 - HOUR)],
      });
      expect(res.raised.map((a) => `${a.sourceId}:${a.code}`)).toEqual(["antara_terkini:PRESISI_RENDAH"]);

      const report = await buildMonitorReport(opsDb, {
        nowMs,
        sourcesStatus: { antara_terkini: snap("ok", { lastSuccessMs: nowMs }) },
      });
      const p = report.sources.antara_terkini.precision;
      expect(p).toMatchObject({ judged: 12, correct: 5, wrong: 7, threshold: 0.8, minJudged: 10, belowThreshold: true });
      expect(p.value).toBeCloseTo(5 / 12, 10);
      expect((await auditRows(opsDb, "source_health.alert_raised")).filter((r) => r.entityId === "antara_terkini")).toHaveLength(1);
    });

    it("kurang dari 10 penilaian ⇒ presisi tampil tetapi tanpa peringatan; satu insiden dengan beberapa peran dihitung sekali", async () => {
      const ids = ["live_news_aaaaaaaaaa", "live_news_bbbbbbbbbb"];
      await seedSource("cnn_indonesia", ids);
      await giveFeedback(ids[0], "SUDAH_BENAR", T0 - DAY, "operator_diy");
      await giveFeedback(ids[0], "SEREMONIAL", T0 - DAY, "ketua_mdmc_diy"); // peran lain menolak ⇒ insiden 'salah'
      await giveFeedback(ids[1], "METAFORA", T0 - DAY, "operator_diy");
      const report = await buildMonitorReport(opsDb, {
        nowMs: T0,
        sourcesStatus: { cnn_indonesia: snap("ok", { lastSuccessMs: T0 }) },
      });
      const p = report.sources.cnn_indonesia.precision;
      expect(p).toMatchObject({ judged: 2, correct: 0, wrong: 2, belowThreshold: false });
      expect(p.value).toBe(0);
      expect(report.alerts.some((a) => a.sourceId === "cnn_indonesia" && a.code === "PRESISI_RENDAH")).toBe(false);
    });

    it("umpan balik lebih tua dari 30 hari dan untuk insiden tanpa atribusi (tak ada di ledger) diabaikan", async () => {
      const ids = ["live_news_cccccccccc", "live_news_dddddddddd"];
      await seedSource("antara_terkini", ids);
      await giveFeedback(ids[0], "BUKAN_BENCANA_ALAM", T0 - 31 * DAY);
      await giveFeedback(ids[1], "SUDAH_BENAR", T0 - DAY);
      await giveFeedback("live_news_tanpa_atribusi", "BUKAN_BENCANA_ALAM", T0 - DAY);
      const p = (
        await buildMonitorReport(opsDb, {
          nowMs: T0,
          sourcesStatus: { antara_terkini: snap("ok", { lastSuccessMs: T0 }) },
        })
      ).sources.antara_terkini.precision;
      expect(p).toMatchObject({ judged: 1, correct: 1, wrong: 0 });
      expect(p.value).toBe(1);
    });

    it("sumber tanpa penilaian: value null dan tidak ada peringatan", async () => {
      const m = (await buildMonitorReport(opsDb, { nowMs: T0, sourcesStatus: {} })).sources.bpbd_diy;
      expect(m.precision).toMatchObject({ judged: 0, value: null, belowThreshold: false });
    });
  });

  /* =============================================================================================
   * G. Ketahanan: fail-open
   * =========================================================================================== */

  describe("G. fail-open", () => {
    it("recordSourceCycleSafe tidak pernah melempar; mengembalikan null bila DB bermasalah", async () => {
      const broken = new Proxy(
        {},
        {
          get() {
            throw new Error("DB rusak (uji)");
          },
        }
      ) as unknown as MdisDb;
      await expect(recordSourceCycleSafe(broken, { nowMs: T0, sourcesStatus: {} })).resolves.toBeNull();
      const ok = await recordSourceCycleSafe(opsDb, { nowMs: T0, sourcesStatus: {} });
      expect(ok).not.toBeNull();
    });
  });

  /* =============================================================================================
   * H. Integrasi agregator (siklus Live nyata dengan fetch tiruan)
   * =========================================================================================== */

  describe("H. integrasi agregator", () => {
    const EMPTY_FEED = "<?xml version='1.0'?><rss version='2.0'><channel><title>Kosong</title></channel></rss>";
    const NEW_IDS = ["harian_jogja", "radar_jogja"] as const;

    function stub(): { fetchFn: typeof fetch; requests: string[] } {
      const requests: string[] = [];
      const byUrl = new Map<string, string>();
      for (const def of getEnabledFeedSources()) {
        byUrl.set(
          def.url,
          (NEW_IDS as readonly string[]).includes(def.id)
            ? fs.readFileSync(path.join(FIXTURE_DIR, `${def.id}.xml`), "utf8")
            : EMPTY_FEED
        );
      }
      const fetchFn = (async (input: string | URL | Request) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        requests.push(url);
        const xml = byUrl.get(url);
        if (xml === undefined) return new Response("Not Found", { status: 404 });
        return new Response(xml, { status: 200, headers: { "content-type": "application/rss+xml; charset=utf-8" } });
      }) as typeof fetch;
      return { fetchFn, requests };
    }

    it("satu siklus Live mengisi keadaan sumber dan ledger; siklus ulang tidak menggandakan butir", async () => {
      const first = stub();
      await aggregateLiveIncidents({ sim: db, ops: opsDb }, { fetchFn: first.fetchFn, nowMs: () => T0 });
      const state = await opsDb.select().from(sourceHealthState).where(eq(sourceHealthState.sourceId, "harian_jogja"));
      expect(state).toHaveLength(1);
      expect(state[0].lastStatus).toBe("ok");
      const ledgerRows = await opsDb.select().from(sourceItemLog).where(eq(sourceItemLog.sourceId, "harian_jogja"));
      expect(ledgerRows).toHaveLength(3);
      expect(ledgerRows.filter((r) => r.outcome === "lolos")).toHaveLength(1);

      clearLiveAggregatorCache();
      clearConditionalSourceCache();
      const second = stub();
      await aggregateLiveIncidents({ sim: db, ops: opsDb }, { fetchFn: second.fetchFn, nowMs: () => T0 + 61_000 });
      expect(await opsDb.select().from(sourceItemLog).where(eq(sourceItemLog.sourceId, "harian_jogja"))).toHaveLength(3);
    });

    it("sumber yang dijeda tidak diambil pada siklus berikutnya; setelah diaktifkan kembali diambil lagi", async () => {
      const urlOf = (id: string): string => getRegistrySource(id)!.url;
      await opsDb.insert(sourceHealthState).values({
        sourceId: "harian_jogja",
        firstTrackedMs: T0 - DAY,
        lastStatus: "offline",
        lastStatusMs: T0 - HOUR,
        paused: 1,
        pausedAtMs: T0 - HOUR,
        pausedReason: "Gagal 12 kali berturut-turut selama 7 jam.",
        updatedAtMs: T0 - HOUR,
      });

      const paused = stub();
      await aggregateLiveIncidents({ sim: db, ops: opsDb }, { fetchFn: paused.fetchFn, nowMs: () => T0 });
      expect(paused.requests).not.toContain(urlOf("harian_jogja"));
      expect(paused.requests).toContain(urlOf("radar_jogja"));

      const resumed = await resumeSource(opsDb, { sourceId: "harian_jogja", role: ROLE_MAP.admin_pusat, nowMs: T0 + 1000 });
      expect(resumed.ok).toBe(true);
      clearLiveAggregatorCache();
      clearConditionalSourceCache();
      const again = stub();
      await aggregateLiveIncidents({ sim: db, ops: opsDb }, { fetchFn: again.fetchFn, nowMs: () => T0 + 120_000 });
      expect(again.requests).toContain(urlOf("harian_jogja"));
    });

    it("kegagalan DB pada pemantau tidak mengganggu siklus Live (fail-open): insiden tetap dihasilkan", async () => {
      const { fetchFn } = stub();
      // Hilangkan tabel pemantau: pencatatan gagal, tetapi agregator tetap mengembalikan hasil.
      await opsDb.run(sql`DROP TABLE source_item_log`);
      const res = await aggregateLiveIncidents({ sim: db, ops: opsDb }, { fetchFn, nowMs: () => T0 });
      expect(res.ok).toBe(true);
      expect(res.incidents.length).toBeGreaterThan(0);
    });

    it("Mode Simulasi tidak tersentuh: jumlah world_events sama sebelum dan sesudah siklus", async () => {
      const before = await worldEventCount(db);
      await aggregateLiveIncidents({ sim: db, ops: opsDb }, { fetchFn: stub().fetchFn, nowMs: () => T0 });
      expect(await worldEventCount(db)).toBe(before);
    });
  });

  /* =============================================================================================
   * I. Rute API
   * =========================================================================================== */

  describe("I. rute API", () => {
    it("GET /api/v1/live/sources?probe=0 memuat blok `monitor` (laporan, peringatan, canResume sesuai peran)", async () => {
      const anon = await sourcesGet(req("GET", "/api/v1/live/sources?probe=0"));
      expect(anon.status).toBe(200);
      const body = (await anon.json()) as {
        monitor: {
          generatedAt: string;
          windowDays: number;
          canResume: boolean;
          networkUp: boolean;
          alerts: unknown[];
          sources: Record<string, { sourceId: string; window: { fetched: number } }>;
        } | null;
        sources: Array<{ key: string }>;
      };
      expect(body.monitor).not.toBeNull();
      expect(body.monitor?.windowDays).toBe(7);
      expect(body.monitor?.canResume).toBe(false);
      expect(Array.isArray(body.monitor?.alerts)).toBe(true);
      for (const s of body.sources) {
        expect(body.monitor?.sources[s.key], s.key).toBeDefined();
      }

      // N21-2: `canResume` mengikuti SESI LOGIN; header peran demo admin_pusat tidak dihitung.
      const demoAdmin = await sourcesGet(req("GET", "/api/v1/live/sources?probe=0", "admin_pusat"));
      expect(((await demoAdmin.json()) as { monitor: { canResume: boolean } }).monitor.canResume).toBe(false);
      const admin = await sourcesGet(await liveReq("GET", "/api/v1/live/sources?probe=0", "admin_pusat"));
      const adminBody = (await admin.json()) as { monitor: { canResume: boolean } };
      expect(adminBody.monitor.canResume).toBe(true);
      const operator = await sourcesGet(await liveReq("GET", "/api/v1/live/sources?probe=0", "operator_diy"));
      expect(((await operator.json()) as { monitor: { canResume: boolean } }).monitor.canResume).toBe(false);
    });

    it("POST …/resume: tanpa sesi login 401 SESSION_REQUIRED (peran demo pun 401); peran lain (termasuk pimpinan_pwm) 403 FORBIDDEN; admin_pusat berhasil", async () => {
      await opsDb.insert(sourceHealthState).values({
        sourceId: "radar_jogja",
        firstTrackedMs: T0 - DAY,
        lastStatus: "offline",
        lastStatusMs: T0 - HOUR,
        paused: 1,
        pausedAtMs: T0 - HOUR,
        pausedReason: "Gagal 12 kali berturut-turut selama 7 jam.",
        updatedAtMs: T0 - HOUR,
      });

      const noRole = await resumePost(req("POST", "/api/v1/live/sources/radar_jogja/resume"), ctx("radar_jogja"));
      expect(noRole.status).toBe(401);
      expect(((await noRole.json()) as { code: string }).code).toBe("SESSION_REQUIRED");
      const demoAdmin = await resumePost(
        req("POST", "/api/v1/live/sources/radar_jogja/resume", "admin_pusat"),
        ctx("radar_jogja")
      );
      expect(demoAdmin.status).toBe(401);

      for (const role of ["operator_diy", "pimpinan_pwm", "ketua_mdmc_diy"] as const) {
        const res = await resumePost(await liveReq("POST", "/api/v1/live/sources/radar_jogja/resume", role), ctx("radar_jogja"));
        expect(res.status, role).toBe(403);
        expect(((await res.json()) as { code: string }).code, role).toBe("FORBIDDEN");
      }
      expect(await loadPausedSourceIds(opsDb)).toEqual(["radar_jogja"]);

      const ok = await resumePost(await liveReq("POST", "/api/v1/live/sources/radar_jogja/resume", "admin_pusat"), ctx("radar_jogja"));
      expect(ok.status).toBe(200);
      const okBody = (await ok.json()) as { ok: boolean; sourceId: string; officialStatusMutated: boolean };
      expect(okBody).toMatchObject({ ok: true, sourceId: "radar_jogja", officialStatusMutated: false });
      expect(await loadPausedSourceIds(opsDb)).toEqual([]);
    });

    it("POST …/resume: tidak dijeda ⇒ 409; tidak dikenal ⇒ 404; id janggal ⇒ 422", async () => {
      const notPaused = await resumePost(await liveReq("POST", "/api/v1/live/sources/radar_jogja/resume", "admin_pusat"), ctx("radar_jogja"));
      expect(notPaused.status).toBe(409);
      const unknown = await resumePost(await liveReq("POST", "/api/v1/live/sources/tidak_ada/resume", "admin_pusat"), ctx("tidak_ada"));
      expect(unknown.status).toBe(404);
      const weird = await resumePost(await liveReq("POST", "/api/v1/live/sources/x/resume", "admin_pusat"), ctx("../../etc/passwd"));
      expect(weird.status).toBe(422);
    });
  });
});
