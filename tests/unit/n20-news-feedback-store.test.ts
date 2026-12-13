/**
 * N20-3 · Umpan balik manusia pada berita Live — DB, rute API, dan integrasi gerbang/agregator.
 *
 * Seluruh tes memakai DB `:memory:` dan `fetchFn` tiruan (master I-5: tanpa jaringan). Tabel simulasi
 * `world_events` TIDAK boleh tersentuh (master I-6; sidik jari dunia tetap).
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { count, eq } from "drizzle-orm";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import {
  auditLogsOps,
  liveCache,
  newsDictionaryCandidates,
  newsFeedback,
  worldEvents,
} from "@/db/schema";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import { aggregateLiveIncidents, clearLiveAggregatorCache } from "@/lib/live/aggregator";
import { fetchNewsIncidents } from "@/lib/live/newsScraper";
import {
  buildFilterReview,
  listNewsFeedback,
  loadApprovedRejectPhrases,
  recordNewsFeedback,
  revokeNewsFeedback,
} from "@/lib/live/newsFeedbackStore";
import { ROLE_MAP, type RoleId } from "@/lib/auth/roles";
import {
  DELETE as feedbackDelete,
  GET as feedbackGet,
  POST as feedbackPost,
} from "@/app/api/v1/live/incidents/[id]/feedback/route";
import { GET as filterReviewGet } from "@/app/api/v1/live/filter-review/route";
import { PATCH as candidatePatch } from "@/app/api/v1/live/filter-review/candidates/[id]/route";
import { liveSessionHeaders } from "./helpers/liveSession";

const NOW_ISO = "2026-12-07T12:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);

function hoursAgoRfc2822(hours: number): string {
  return new Date(NOW_MS - hours * 3_600_000).toUTCString();
}

// Berita longsor nyata yang kebetulan memuat frasa tak-bahaya "kedai kopi". Frasa kamus yang disahkan manusia
// akan menolaknya — inilah sebabnya pengesahan wajib klik manusia dan frasa seluruhnya-kosakata-bencana
// (mis. "tebing setinggi") tidak pernah dijadikan kandidat.
const SAMIGALUH_TITLE = "Longsor Timpa Kedai Kopi di Samigaluh Kulon Progo, Dua Warga Mengungsi";

function samigaluhRss(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>ANTARA News Yogyakarta</title>
    <item>
      <title><![CDATA[${SAMIGALUH_TITLE} - ANTARA News Yogyakarta]]></title>
      <link>https://jogja.antaranews.com/berita/longsor-samigaluh-kulon-progo</link>
      <pubDate>${hoursAgoRfc2822(2)}</pubDate>
      <description><![CDATA[Tebing longsor menimpa kedai kopi dan rumah warga di Kapanewon Samigaluh, Kabupaten Kulon Progo.]]></description>
      <source url="https://jogja.antaranews.com">ANTARA News Yogyakarta</source>
    </item>
  </channel>
</rss>`;
}

function makeFetch(rssXml: string): typeof fetch {
  return vi.fn(async (input: string | URL | Request): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("jogja.antaranews.com/rss/terkini.xml")) {
      return new Response(rssXml, {
        status: 200,
        headers: { "content-type": "application/rss+xml; charset=utf-8" },
      });
    }
    return new Response("Not Found", { status: 404 });
  }) as unknown as typeof fetch;
}

/**
 * N21-2: `role` = peran dari SESI LOGIN nyata (cookie `mdis_session` dibuat lewat `liveSessionHeaders`); `demoRole` =
 * header peran DEMO saja, yang TIDAK memberi akses tulis ke data Live (dipakai untuk membuktikan penolakan 401).
 */
async function req(
  method: string,
  path: string,
  options: { role?: string; demoRole?: string; body?: unknown; rawBody?: string } = {}
): Promise<NextRequest> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.demoRole) headers["x-mdis-role"] = options.demoRole;
  if (options.role) Object.assign(headers, await liveSessionHeaders(options.role as RoleId));
  const body =
    options.rawBody !== undefined
      ? options.rawBody
      : options.body !== undefined
        ? JSON.stringify(options.body)
        : undefined;
  return new NextRequest(`http://127.0.0.1:3000${path}`, { method, headers, body });
}

const feedbackPath = (id: string): string => `/api/v1/live/incidents/${encodeURIComponent(id)}/feedback`;
const ctx = (id: string): { params: Promise<{ id: string }> } => ({ params: Promise.resolve({ id }) });

async function postFeedback(
  incidentId: string,
  reason: string,
  role: string | undefined,
  extra: Record<string, unknown> = {}
): Promise<Response> {
  return feedbackPost(await req("POST", feedbackPath(incidentId), { role, body: { reason, ...extra } }), ctx(incidentId));
}

/** Dua insiden "bukan bencana alam" fiktif yang berbagi frasa "kedai kopi" ⇒ satu kandidat kamus berstatus USULAN. */
async function seedKopiCandidate(): Promise<void> {
  const a = await postFeedback("fiktif_kopi_a", "BUKAN_BENCANA_ALAM", "operator_diy", {
    incidentTitle: "Kedai Kopi Baru Dibuka di Kawasan Wisata Pantai",
    hazardType: "banjir",
    sourceName: "Media Uji",
    occurredAt: "2026-12-07T08:00:00.000Z",
  });
  const b = await postFeedback("fiktif_kopi_b", "BUKAN_BENCANA_ALAM", "operator_diy", {
    incidentTitle: "Promo Akhir Tahun Kedai Kopi Ramai Pengunjung",
    hazardType: "banjir",
    sourceName: "Media Uji",
    occurredAt: "2026-12-07T09:00:00.000Z",
  });
  expect(a.status).toBe(200);
  expect(b.status).toBe(200);
}

describe("N20-3 · umpan balik manusia (DB, rute, gerbang, agregator)", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    clearBmkgMemoryCache();
    clearLiveAggregatorCache();
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    await opsDb.delete(liveCache);
    await opsDb.delete(newsFeedback);
    await opsDb.delete(newsDictionaryCandidates);
    await opsDb.delete(auditLogsOps);
    await db.delete(worldEvents);
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) delete process.env.MDIS_DB_URL;
    else process.env.MDIS_DB_URL = prevDbUrl;
  });

  /* =============================================================================================
   * A. POST /api/v1/live/incidents/[id]/feedback
   * =========================================================================================== */

  describe("A. POST umpan balik", () => {
    it("tanpa sesi login ⇒ 401 SESSION_REQUIRED (header peran demo pun 401) dan tidak ada yang tersimpan", async () => {
      const res = await postFeedback("inc_x", "METAFORA", undefined);
      expect(res.status).toBe(401);
      expect((await res.json()).code).toBe("SESSION_REQUIRED");
      const demoOnly = await feedbackPost(
        await req("POST", feedbackPath("inc_x"), { demoRole: "operator_diy", body: { reason: "METAFORA" } }),
        ctx("inc_x")
      );
      expect(demoOnly.status).toBe(401);
      const { db: opsDb } = await getReadyOpsDb();
      expect(await listNewsFeedback(opsDb)).toEqual([]);
    });

    it.each(["relawan_sleman", "pcm_cangkringan", "prm_glagaharjo", "lazismu_diy", "medis_pku"])(
      "peran %s tanpa kewenangan koordinasi ⇒ 403 FORBIDDEN_NEWS_FEEDBACK",
      async (role) => {
        const res = await postFeedback("inc_x", "METAFORA", role);
        expect(res.status).toBe(403);
        expect((await res.json()).code).toBe("FORBIDDEN_NEWS_FEEDBACK");
        const { db: opsDb } = await getReadyOpsDb();
        expect(await listNewsFeedback(opsDb)).toEqual([]);
        expect(await opsDb.select().from(liveCache)).toEqual([]);
      }
    );

    it("alasan di luar enum ⇒ 422; id kosong atau terlalu panjang ⇒ 422; JSON rusak ⇒ 400", async () => {
      expect((await postFeedback("inc_x", "LAINNYA", "operator_diy")).status).toBe(422);
      expect((await postFeedback("   ", "METAFORA", "operator_diy")).status).toBe(422);
      expect((await postFeedback("x".repeat(181), "METAFORA", "operator_diy")).status).toBe(422);
      const broken = await feedbackPost(
        await req("POST", feedbackPath("inc_x"), { role: "operator_diy", rawBody: "{bukan json" }),
        ctx("inc_x")
      );
      expect(broken.status).toBe(400);
      const { db: opsDb } = await getReadyOpsDb();
      expect(await listNewsFeedback(opsDb)).toEqual([]);
    });

    it("alasan menolak ⇒ 200, insiden DITOLAK_NON_KEJADIAN, tersimpan, teraudit (mode live), world_events tak tersentuh", async () => {
      const res = await postFeedback("live_news_abc", "METAFORA", "operator_diy", {
        incidentTitle: "Tsunami PHK Hantam Industri Tekstil",
        hazardType: "banjir",
        sourceName: "Media Uji",
        occurredAt: "2026-12-07T08:00:00.000Z",
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({
        ok: true,
        incidentId: "live_news_abc",
        reason: "METAFORA",
        lifecycleStatus: "DITOLAK_NON_KEJADIAN",
        duplicate: false,
        officialStatusMutated: false,
      });
      expect(body.notice).toMatch(/tidak mengubah Status Resmi/i);
      expect(typeof body.feedbackId).toBe("string");

      const { db } = await getReadyDb();
      const { db: opsDb } = await getReadyOpsDb();
      const rows = await opsDb.select().from(newsFeedback);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        incidentId: "live_news_abc",
        incidentTitle: "Tsunami PHK Hantam Industri Tekstil",
        reason: "METAFORA",
        reportedByRole: "operator_diy",
      });

      // Penolakan memakai mekanisme override siklus hidup yang sama dengan tombol "Tolak" lama.
      const override = await opsDb.select().from(liveCache).where(eq(liveCache.key, "live_lifecycle:live_news_abc"));
      expect(override).toHaveLength(1);
      expect(JSON.parse(override[0].payloadJson)).toMatchObject({
        incidentId: "live_news_abc",
        lifecycleStatus: "DITOLAK_NON_KEJADIAN",
        updatedByRole: "operator_diy",
      });

      const logs = await opsDb.select().from(auditLogsOps).where(eq(auditLogsOps.action, "news_feedback.submitted"));
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        actorRole: "operator_diy",
        entityType: "live_incident",
        entityId: "live_news_abc",
        mode: "live",
      });
      expect(JSON.parse(logs[0].detailJson)).toMatchObject({ reason: "METAFORA", lifecycleStatus: "DITOLAK_NON_KEJADIAN" });

      const [{ n }] = await db.select({ n: count() }).from(worldEvents);
      expect(n).toBe(0);
    });

    it("SUDAH_BENAR ⇒ 200, tersimpan dan teraudit, TANPA mengubah siklus hidup insiden", async () => {
      const res = await postFeedback("live_news_ok", "SUDAH_BENAR", "pimpinan_pwm", {
        incidentTitle: "Banjir Rendam Pasar di Demak",
        hazardType: "banjir",
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.lifecycleStatus).toBeNull();
      expect(body.officialStatusMutated).toBe(false);

      const { db: opsDb } = await getReadyOpsDb();
      expect(await opsDb.select().from(liveCache)).toEqual([]);
      expect((await listNewsFeedback(opsDb)).map((e) => e.reason)).toEqual(["SUDAH_BENAR"]);
      const logs = await opsDb.select().from(auditLogsOps).where(eq(auditLogsOps.action, "news_feedback.submitted"));
      expect(logs).toHaveLength(1);
    });

    it("idempoten per (insiden, peran): kiriman sama dua kali ⇒ satu baris, duplicate=true; alasan berubah ⇒ baris diperbarui", async () => {
      const first = await (await postFeedback("inc_1", "METAFORA", "operator_diy", { incidentTitle: "Judul Satu" })).json();
      const again = await (await postFeedback("inc_1", "METAFORA", "operator_diy", { incidentTitle: "Judul Satu" })).json();
      expect(first.duplicate).toBe(false);
      expect(again.duplicate).toBe(true);
      expect(again.feedbackId).toBe(first.feedbackId);

      const { db: opsDb } = await getReadyOpsDb();
      expect(await listNewsFeedback(opsDb)).toHaveLength(1);

      const changed = await (await postFeedback("inc_1", "SEREMONIAL", "operator_diy", { incidentTitle: "Judul Satu" })).json();
      expect(changed.duplicate).toBe(false);
      const rows = await listNewsFeedback(opsDb);
      expect(rows).toHaveLength(1);
      expect(rows[0].reason).toBe("SEREMONIAL");

      // Peran berbeda ⇒ baris tersendiri.
      await postFeedback("inc_1", "SEREMONIAL", "pimpinan_pwm", { incidentTitle: "Judul Satu" });
      expect(await listNewsFeedback(opsDb)).toHaveLength(2);
    });

    it("peran yang beralih dari penolakan ke SUDAH_BENAR memulihkan insiden bila tak ada penolakan lain", async () => {
      await postFeedback("inc_flip", "METAFORA", "operator_diy", { incidentTitle: "Judul Flip" });
      const { db: opsDb } = await getReadyOpsDb();
      expect(await opsDb.select().from(liveCache)).toHaveLength(1);

      const flipped = await (await postFeedback("inc_flip", "SUDAH_BENAR", "operator_diy", { incidentTitle: "Judul Flip" })).json();
      expect(flipped.lifecycleStatus).toBeNull();
      expect(await opsDb.select().from(liveCache)).toEqual([]);
    });

    it("potret judul disanitasi: markup dibuang, panjang dibatasi, dan judul kosong diganti penanda", async () => {
      await postFeedback("inc_dirty", "METAFORA", "operator_diy", {
        incidentTitle: `  <b>Judul</b>   Kotor ${"x".repeat(600)}`,
        sourceName: "<i>Media</i> Uji",
      });
      await postFeedback("inc_blank", "METAFORA", "operator_diy", {});
      const { db: opsDb } = await getReadyOpsDb();
      const rows = await listNewsFeedback(opsDb);
      const dirty = rows.find((r) => r.incidentId === "inc_dirty")!;
      expect(dirty.incidentTitle.startsWith("Judul Kotor")).toBe(true);
      expect(dirty.incidentTitle).not.toMatch(/[<>]/);
      expect(dirty.incidentTitle.length).toBeLessThanOrEqual(300);
      expect(dirty.sourceName).toBe("Media Uji");
      const blank = rows.find((r) => r.incidentId === "inc_blank")!;
      expect(blank.incidentTitle).toBe("(judul tidak tercatat)");
    });
  });

  /* =============================================================================================
   * B. GET & DELETE umpan balik per insiden
   * =========================================================================================== */

  describe("B. GET dan DELETE umpan balik per insiden", () => {
    it("GET menampilkan umpan balik insiden itu saja dan terbuka untuk peran apa pun (baca saja)", async () => {
      await postFeedback("inc_1", "METAFORA", "operator_diy", { incidentTitle: "Judul Satu" });
      await postFeedback("inc_2", "SEREMONIAL", "operator_diy", { incidentTitle: "Judul Dua" });
      const res = await feedbackGet(await req("GET", feedbackPath("inc_1")), ctx("inc_1"));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.feedback).toHaveLength(1);
      expect(body.feedback[0]).toMatchObject({ incidentId: "inc_1", reason: "METAFORA", reportedByRole: "operator_diy" });
    });

    it("DELETE: tanpa sesi login 401 (peran demo pun 401); peran tanpa kewenangan 403; tanpa umpan balik 404", async () => {
      await postFeedback("inc_1", "METAFORA", "operator_diy", { incidentTitle: "Judul Satu" });
      const noRole = await feedbackDelete(await req("DELETE", feedbackPath("inc_1")), ctx("inc_1"));
      expect(noRole.status).toBe(401);
      const demoOnly = await feedbackDelete(
        await req("DELETE", feedbackPath("inc_1"), { demoRole: "operator_diy" }),
        ctx("inc_1")
      );
      expect(demoOnly.status).toBe(401);
      const forbidden = await feedbackDelete(await req("DELETE", feedbackPath("inc_1"), { role: "relawan_sleman" }), ctx("inc_1"));
      expect(forbidden.status).toBe(403);
      const missing = await feedbackDelete(await req("DELETE", feedbackPath("inc_none"), { role: "operator_diy" }), ctx("inc_none"));
      expect(missing.status).toBe(404);
      const { db: opsDb } = await getReadyOpsDb();
      expect(await listNewsFeedback(opsDb)).toHaveLength(1);
    });

    it("DELETE mencabut umpan balik + penolakan, memangkas kandidat USULAN yatim, dan mencatat audit; keputusan manusia tetap", async () => {
      await seedKopiCandidate();
      const { db: opsDb } = await getReadyOpsDb();
      let review = await buildFilterReview(opsDb, ROLE_MAP.pimpinan_pwm);
      expect(review.candidates.map((c) => c.phrase)).toEqual(["kedai kopi"]);

      const res = await feedbackDelete(await req("DELETE", feedbackPath("fiktif_kopi_a"), { role: "operator_diy" }), ctx("fiktif_kopi_a"));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({ ok: true, incidentId: "fiktif_kopi_a", removed: 1 });
      expect(body.lifecycleRestored).toBe(true);

      const overrides = await opsDb.select().from(liveCache).where(eq(liveCache.key, "live_lifecycle:fiktif_kopi_a"));
      expect(overrides).toEqual([]);
      review = await buildFilterReview(opsDb, ROLE_MAP.pimpinan_pwm);
      expect(review.candidates).toEqual([]);
      const logs = await opsDb.select().from(auditLogsOps).where(eq(auditLogsOps.action, "news_feedback.revoked"));
      expect(logs).toHaveLength(1);
      expect(logs[0].mode).toBe("live");
    });

    it("DELETE tidak menghapus penolakan koordinator yang dibuat di luar umpan balik (hanya override ber-umpan-balik)", async () => {
      const { db: opsDb } = await getReadyOpsDb();
      // Koordinator menolak lewat PATCH status lama (catatan bebas), lalu ada umpan balik SUDAH_BENAR dari peran lain.
      const { persistCoordinatorLifecycleOverride } = await import("@/lib/live/lifecycleOverride");
      await persistCoordinatorLifecycleOverride(opsDb, {
        incidentId: "inc_manual",
        lifecycleStatus: "DITOLAK_NON_KEJADIAN",
        role: ROLE_MAP.operator_diy,
        note: "Ditolak manual setelah cek lapangan.",
      });
      await postFeedback("inc_manual", "SUDAH_BENAR", "pimpinan_pwm", { incidentTitle: "Judul Manual" });
      const res = await feedbackDelete(await req("DELETE", feedbackPath("inc_manual"), { role: "pimpinan_pwm" }), ctx("inc_manual"));
      expect(res.status).toBe(200);
      expect((await res.json()).lifecycleRestored).toBe(false);
      const overrides = await opsDb.select().from(liveCache).where(eq(liveCache.key, "live_lifecycle:inc_manual"));
      expect(overrides).toHaveLength(1);
    });
  });

  /* =============================================================================================
   * C. Antrean tinjauan & kandidat kamus
   * =========================================================================================== */

  describe("C. antrean tinjauan dan kandidat kamus", () => {
    it("GET /filter-review: ringkasan, enam kelompok, kandidat berstatus USULAN, banner pengesahan; terbuka untuk semua peran", async () => {
      await seedKopiCandidate();
      await postFeedback("inc_ok", "SUDAH_BENAR", "operator_diy", { incidentTitle: "Banjir Rendam Pasar di Demak" });

      const res = await filterReviewGet(await req("GET", "/api/v1/live/filter-review", { role: "relawan_sleman" }));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.summary).toMatchObject({ total: 3, rejecting: 2, confirmed: 1, distinctIncidents: 3 });
      expect(body.groups.map((g: { reason: string }) => g.reason)).toEqual([
        "BUKAN_BENCANA_ALAM",
        "METAFORA",
        "SEREMONIAL",
        "USANG",
        "LUAR_CAKUPAN",
        "SUDAH_BENAR",
      ]);
      expect(body.candidates).toHaveLength(1);
      expect(body.candidates[0]).toMatchObject({
        id: "nkc_non_alam_kedai_kopi",
        phrase: "kedai kopi",
        kind: "non_alam",
        supportCount: 2,
        status: "USULAN",
        decidedByRole: null,
      });
      expect(body.candidateCounts).toEqual({ USULAN: 1, DISAHKAN: 0, DITOLAK: 0 });
      expect(body.notice).toBe("Pengesahan demo, bukan pengesahan resmi MDMC");
      expect(body.canRatify).toBe(false);

      const asPwm = await (await filterReviewGet(await req("GET", "/api/v1/live/filter-review", { role: "pimpinan_pwm" }))).json();
      expect(asPwm.canRatify).toBe(true);
      const anonymous = await (await filterReviewGet(await req("GET", "/api/v1/live/filter-review"))).json();
      expect(anonymous.canRatify).toBe(false);
    });

    it("kandidat TIDAK lahir dari satu insiden, dari SUDAH_BENAR, maupun dari USANG", async () => {
      await postFeedback("inc_1", "METAFORA", "operator_diy", { incidentTitle: "Tsunami PHK Hantam Industri Tekstil" });
      await postFeedback("inc_2", "SUDAH_BENAR", "operator_diy", { incidentTitle: "Tsunami PHK Landa Pabrik Sepatu" });
      await postFeedback("inc_3", "USANG", "operator_diy", { incidentTitle: "Tsunami PHK Terjang Pabrik Garmen" });
      const { db: opsDb } = await getReadyOpsDb();
      expect((await buildFilterReview(opsDb, ROLE_MAP.pimpinan_pwm)).candidates).toEqual([]);
    });

    it("kandidat lahir USULAN: tidak ada frasa aktif di gerbang sebelum klik pengesahan", async () => {
      await seedKopiCandidate();
      const { db: opsDb } = await getReadyOpsDb();
      expect(await loadApprovedRejectPhrases(opsDb)).toEqual([]);
    });
  });

  /* =============================================================================================
   * D. PATCH kandidat (pengesahan manusia)
   * =========================================================================================== */

  describe("D. PATCH /filter-review/candidates/[id]", () => {
    const CANDIDATE_ID = "nkc_non_alam_kedai_kopi";
    const patchCandidate = async (id: string, role: string | undefined, body: unknown): Promise<Response> =>
      candidatePatch(await req("PATCH", `/api/v1/live/filter-review/candidates/${id}`, { role, body }), ctx(id));

    it("tanpa sesi login 401 SESSION_REQUIRED (peran demo pun 401); operator_diy dan peran lain tanpa rule:ratify 403 FORBIDDEN; status tetap USULAN", async () => {
      await seedKopiCandidate();
      const none = await patchCandidate(CANDIDATE_ID, undefined, { decision: "DISAHKAN" });
      expect(none.status).toBe(401);
      expect((await none.json()).code).toBe("SESSION_REQUIRED");
      const demoOnly = await candidatePatch(
        await req("PATCH", `/api/v1/live/filter-review/candidates/${CANDIDATE_ID}`, {
          demoRole: "admin_pusat",
          body: { decision: "DISAHKAN" },
        }),
        ctx(CANDIDATE_ID)
      );
      expect(demoOnly.status).toBe(401);
      for (const role of ["operator_diy", "ketua_mdmc_diy", "operator_pusat", "pimpinan_pdm_sleman", "relawan_sleman"]) {
        const res = await patchCandidate(CANDIDATE_ID, role, { decision: "DISAHKAN" });
        expect(res.status).toBe(403);
        const body = await res.json();
        expect(body.code).toBe("FORBIDDEN");
        expect(body.requiredPermission).toBe("rule:ratify");
      }
      const { db: opsDb } = await getReadyOpsDb();
      const [row] = await opsDb.select().from(newsDictionaryCandidates);
      expect(row.status).toBe("USULAN");
      expect(await loadApprovedRejectPhrases(opsDb)).toEqual([]);
    });

    it.each(["pimpinan_pwm", "admin_pusat"])("peran %s berwenang: DISAHKAN ⇒ 200, tercatat siapa/kapan, banner demo, teraudit", async (role) => {
      await seedKopiCandidate();
      const res = await patchCandidate(CANDIDATE_ID, role, { decision: "DISAHKAN" });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.notice).toBe("Pengesahan demo, bukan pengesahan resmi MDMC");
      expect(body.officialStatusMutated).toBe(false);
      expect(body.candidate).toMatchObject({
        id: CANDIDATE_ID,
        phrase: "kedai kopi",
        status: "DISAHKAN",
        decidedByRole: role,
      });
      expect(body.candidate.decidedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(body.candidate.decidedByJabatan).toBe(ROLE_MAP[role as "pimpinan_pwm"].jabatan);

      const { db: opsDb } = await getReadyOpsDb();
      expect(await loadApprovedRejectPhrases(opsDb)).toEqual(["kedai kopi"]);
      const logs = await opsDb.select().from(auditLogsOps).where(eq(auditLogsOps.action, "news_dictionary.ratified"));
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ actorRole: role, entityType: "news_dictionary_candidate", entityId: CANDIDATE_ID, mode: "live" });
      expect(JSON.parse(logs[0].detailJson)).toMatchObject({ phrase: "kedai kopi", fromStatus: "USULAN", toStatus: "DISAHKAN" });
    });

    it("DITOLAK ⇒ 200, teraudit sebagai news_dictionary.rejected, dan tidak pernah aktif", async () => {
      await seedKopiCandidate();
      const res = await patchCandidate(CANDIDATE_ID, "admin_pusat", { decision: "DITOLAK" });
      expect(res.status).toBe(200);
      expect((await res.json()).candidate.status).toBe("DITOLAK");
      const { db: opsDb } = await getReadyOpsDb();
      expect(await loadApprovedRejectPhrases(opsDb)).toEqual([]);
      expect(await opsDb.select().from(auditLogsOps).where(eq(auditLogsOps.action, "news_dictionary.rejected"))).toHaveLength(1);
    });

    it("peralihan: DISAHKAN→DITOLAK boleh (cabut persetujuan); DITOLAK→DISAHKAN langsung dan status sama ⇒ 409", async () => {
      await seedKopiCandidate();
      expect((await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "DISAHKAN" })).status).toBe(200);
      const again = await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "DISAHKAN" });
      expect(again.status).toBe(409);
      expect((await again.json()).code).toBe("INVALID_TRANSITION");
      const revoke = await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "DITOLAK" });
      expect(revoke.status).toBe(200);
      const { db: opsDb } = await getReadyOpsDb();
      expect(await loadApprovedRejectPhrases(opsDb)).toEqual([]);
      expect((await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "DISAHKAN" })).status).toBe(409);
    });

    it("buka kembali: DITOLAK→USULAN oleh peran berwenang ⇒ kembali ke antrean, tidak aktif, teraudit, dan dapat disahkan lagi", async () => {
      await seedKopiCandidate();
      expect((await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "DISAHKAN" })).status).toBe(200);
      expect((await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "DITOLAK" })).status).toBe(200);

      const res = await patchCandidate(CANDIDATE_ID, "admin_pusat", { decision: "USULAN" });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.ok).toBe(true);
      expect(body.removed).toBe(false);
      expect(body.officialStatusMutated).toBe(false);
      expect(body.candidate).toMatchObject({
        id: CANDIDATE_ID,
        status: "USULAN",
        decidedByRole: null,
        decidedByJabatan: null,
        decidedAt: null,
      });

      const { db: opsDb } = await getReadyOpsDb();
      expect(await loadApprovedRejectPhrases(opsDb)).toEqual([]);
      const logs = await opsDb.select().from(auditLogsOps).where(eq(auditLogsOps.action, "news_dictionary.reopened"));
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ actorRole: "admin_pusat", entityId: CANDIDATE_ID, mode: "live" });
      expect(JSON.parse(logs[0].detailJson)).toMatchObject({ fromStatus: "DITOLAK", toStatus: "USULAN" });

      // Setelah dibuka kembali, keputusan manusia baru tetap diperlukan sebelum frasa berlaku.
      expect((await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "DISAHKAN" })).status).toBe(200);
      expect(await loadApprovedRejectPhrases(opsDb)).toEqual(["kedai kopi"]);
    });

    it("buka kembali hanya dari DITOLAK: USULAN→USULAN dan DISAHKAN→USULAN ⇒ 409; tanpa rule:ratify ⇒ 403; tanpa sesi login ⇒ 401", async () => {
      await seedKopiCandidate();
      const fromUsulan = await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "USULAN" });
      expect(fromUsulan.status).toBe(409);
      expect((await fromUsulan.json()).code).toBe("INVALID_TRANSITION");

      expect((await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "DISAHKAN" })).status).toBe(200);
      expect((await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "USULAN" })).status).toBe(409);

      expect((await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "DITOLAK" })).status).toBe(200);
      expect((await patchCandidate(CANDIDATE_ID, "operator_diy", { decision: "USULAN" })).status).toBe(403);
      expect((await patchCandidate(CANDIDATE_ID, undefined, { decision: "USULAN" })).status).toBe(401); // N21-2: dahulu 403
      const { db: opsDb } = await getReadyOpsDb();
      const [row] = await opsDb.select().from(newsDictionaryCandidates);
      expect(row.status).toBe("DITOLAK");
    });

    it("buka kembali tanpa umpan balik pendukung ⇒ kandidat langsung hilang dari antrean (removed: true)", async () => {
      await seedKopiCandidate();
      expect((await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "DITOLAK" })).status).toBe(200);
      // Keputusan manusia bertahan walau bukti dicabut; baru hilang bila dibuka kembali tanpa bukti.
      await feedbackDelete(await req("DELETE", feedbackPath("fiktif_kopi_a"), { role: "operator_diy" }), ctx("fiktif_kopi_a"));
      await feedbackDelete(await req("DELETE", feedbackPath("fiktif_kopi_b"), { role: "operator_diy" }), ctx("fiktif_kopi_b"));
      const { db: opsDb } = await getReadyOpsDb();
      expect((await opsDb.select().from(newsDictionaryCandidates)).map((row) => row.status)).toEqual(["DITOLAK"]);

      const res = await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "USULAN" });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.removed).toBe(true);
      expect(body.candidate).toMatchObject({ id: CANDIDATE_ID, status: "USULAN" });
      expect(await opsDb.select().from(newsDictionaryCandidates)).toEqual([]);
    });

    it("id tak dikenal ⇒ 404; keputusan di luar enum atau JSON rusak ⇒ 422/400", async () => {
      await seedKopiCandidate();
      expect((await patchCandidate("nkc_tidak_ada", "pimpinan_pwm", { decision: "DISAHKAN" })).status).toBe(404);
      expect((await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "TERBUKA" })).status).toBe(422);
      expect((await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", {})).status).toBe(422);
      const broken = await candidatePatch(
        await req("PATCH", `/api/v1/live/filter-review/candidates/${CANDIDATE_ID}`, { role: "pimpinan_pwm", rawBody: "{rusak" }),
        ctx(CANDIDATE_ID)
      );
      expect(broken.status).toBe(400);
    });

    it("frasa tersimpan yang tak lolos validasi (mis. terlalu umum) DITOLAK saat disahkan ⇒ 422 INVALID_PHRASE", async () => {
      const { db: opsDb } = await getReadyOpsDb();
      await opsDb.insert(newsDictionaryCandidates).values({
        id: "nkc_non_alam_banjir_bandang",
        phrase: "banjir bandang",
        kind: "non_alam",
        supportCount: 5,
        exampleTitlesJson: "[]",
        status: "USULAN",
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      });
      const res = await patchCandidate("nkc_non_alam_banjir_bandang", "pimpinan_pwm", { decision: "DISAHKAN" });
      expect(res.status).toBe(422);
      expect((await res.json()).code).toBe("INVALID_PHRASE");
      const [row] = await opsDb.select().from(newsDictionaryCandidates);
      expect(row.status).toBe("USULAN");
      expect(await loadApprovedRejectPhrases(opsDb)).toEqual([]);
    });

    it("keputusan manusia bertahan setelah umpan balik berubah (kandidat DISAHKAN tidak dipangkas)", async () => {
      await seedKopiCandidate();
      await patchCandidate(CANDIDATE_ID, "pimpinan_pwm", { decision: "DISAHKAN" });
      // Pencabutan salah satu umpan balik memangkas kandidat USULAN, tetapi bukan yang sudah diputuskan manusia.
      await feedbackDelete(await req("DELETE", feedbackPath("fiktif_kopi_a"), { role: "operator_diy" }), ctx("fiktif_kopi_a"));
      const { db: opsDb } = await getReadyOpsDb();
      expect(await loadApprovedRejectPhrases(opsDb)).toEqual(["kedai kopi"]);
      const review = await buildFilterReview(opsDb, ROLE_MAP.pimpinan_pwm);
      expect(review.candidates.map((c) => [c.phrase, c.status])).toEqual([["kedai kopi", "DISAHKAN"]]);
    });
  });

  /* =============================================================================================
   * E. Integrasi gerbang produksi dan agregator
   * =========================================================================================== */

  describe("E. integrasi gerbang produksi dan agregator Live", () => {
    it("fetchNewsIncidents: tanpa frasa ⇒ berita lolos; dengan approvedRejectPhrases ⇒ ditolak dan tercatat di rejectedItems", async () => {
      const fetchFn = makeFetch(samigaluhRss());
      const plain = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW_MS });
      expect(plain.incidents.some((i) => /Samigaluh/i.test(i.title))).toBe(true);

      const blocked = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW_MS, approvedRejectPhrases: ["kedai kopi"] });
      expect(blocked.incidents.some((i) => /Samigaluh/i.test(i.title))).toBe(false);
      const rejected = blocked.rejectedItems.find((r) => /Samigaluh/i.test(r.title));
      expect(rejected).toBeDefined();
      expect(rejected!.lifecycleStatus).toBe("DITOLAK_NON_KEJADIAN");
      expect(rejected!.filterAudit.accepted).toBe(false);
      expect(rejected!.filterAudit.rejectCode).toBe("DITOLAK_NON_KEJADIAN");
      expect(rejected!.filterAudit.reason).toContain("kedai kopi");
      expect(rejected!.filterAudit.reason).toMatch(/DISAHKAN/);

      const emptyList = await fetchNewsIncidents({ fetchFn, nowMs: () => NOW_MS, approvedRejectPhrases: [] });
      expect(emptyList.incidents.some((i) => /Samigaluh/i.test(i.title))).toBe(true);
    });

    it("umpan balik 'bukan bencana alam' ⇒ insiden langsung hilang dari peta Live (masuk rejectedAudit); mencabutnya mengembalikannya", async () => {
      const { db } = await getReadyDb();
      const { db: opsDb } = await getReadyOpsDb();
      const fetchFn = makeFetch(samigaluhRss());
      const opts = { fetchFn, nowMs: () => NOW_MS, forceRefresh: true, includeAudit: true } as const;

      const before = await aggregateLiveIncidents({ sim: db, ops: opsDb }, opts);
      const samigaluh = before.incidents.find((i) => /Samigaluh Kulon Progo/i.test(i.title));
      expect(samigaluh).toBeDefined();

      const res = await postFeedback(samigaluh!.id, "BUKAN_BENCANA_ALAM", "operator_diy", {
        incidentTitle: samigaluh!.title,
        hazardType: samigaluh!.hazard,
        sourceName: "ANTARA News Yogyakarta",
        occurredAt: samigaluh!.occurredAt,
      });
      expect(res.status).toBe(200);

      const after = await aggregateLiveIncidents({ sim: db, ops: opsDb }, opts);
      expect(after.incidents.some((i) => i.id === samigaluh!.id)).toBe(false);
      expect(after.rejectedAudit?.some((r) => r.id === samigaluh!.id || /Samigaluh/i.test(r.title))).toBe(true);

      const revoked = await feedbackDelete(await req("DELETE", feedbackPath(samigaluh!.id), { role: "operator_diy" }), ctx(samigaluh!.id));
      expect(revoked.status).toBe(200);
      const restored = await aggregateLiveIncidents({ sim: db, ops: opsDb }, opts);
      expect(restored.incidents.some((i) => i.id === samigaluh!.id)).toBe(true);
    });

    it("kamus: USULAN tidak memengaruhi agregator; setelah DISAHKAN berita berfrasa itu ditolak; DITOLAK (cabut) memulihkannya", async () => {
      const { db } = await getReadyDb();
      const { db: opsDb } = await getReadyOpsDb();
      const fetchFn = makeFetch(samigaluhRss());
      const opts = { fetchFn, nowMs: () => NOW_MS, forceRefresh: true, includeAudit: true } as const;
      const present = (agg: Awaited<ReturnType<typeof aggregateLiveIncidents>>): boolean =>
        agg.incidents.some((i) => /Samigaluh Kulon Progo/i.test(i.title));

      await seedKopiCandidate();
      expect(present(await aggregateLiveIncidents({ sim: db, ops: opsDb }, opts))).toBe(true); // USULAN: tidak berlaku

      const patch = async (decision: string, role: string): Promise<Response> =>
        candidatePatch(
          await req("PATCH", "/api/v1/live/filter-review/candidates/nkc_non_alam_kedai_kopi", { role, body: { decision } }),
          ctx("nkc_non_alam_kedai_kopi")
        );

      expect((await patch("DISAHKAN", "operator_diy")).status).toBe(403);
      expect(present(await aggregateLiveIncidents({ sim: db, ops: opsDb }, opts))).toBe(true); // ditolak ⇒ tetap tak berlaku

      expect((await patch("DISAHKAN", "pimpinan_pwm")).status).toBe(200);
      const blocked = await aggregateLiveIncidents({ sim: db, ops: opsDb }, opts);
      expect(present(blocked)).toBe(false);
      const audit = blocked.rejectedAudit?.find((r) => /Samigaluh/i.test(r.title));
      expect(audit?.filterAudit.rejectCode).toBe("DITOLAK_NON_KEJADIAN");
      expect(audit?.filterAudit.reason).toContain("kedai kopi");

      expect((await patch("DITOLAK", "admin_pusat")).status).toBe(200);
      expect(present(await aggregateLiveIncidents({ sim: db, ops: opsDb }, opts))).toBe(true);
    });

    it("recordNewsFeedback & revokeNewsFeedback dapat dipakai langsung (tanpa HTTP) dan konsisten dengan rute", async () => {
      const { db: opsDb } = await getReadyOpsDb();
      const recorded = await recordNewsFeedback(opsDb, {
        incidentId: "inc_direct",
        reason: "LUAR_CAKUPAN",
        role: ROLE_MAP.operator_pusat,
        incidentTitle: "Banjir Bandang Nepal Tewaskan Ratusan",
        nowIso: NOW_ISO,
      });
      expect(recorded.duplicate).toBe(false);
      expect(recorded.lifecycleStatus).toBe("DITOLAK_NON_KEJADIAN");
      expect(recorded.entry.createdAt).toBe(NOW_ISO);
      const revoked = await revokeNewsFeedback(opsDb, { incidentId: "inc_direct", role: ROLE_MAP.operator_pusat, nowIso: NOW_ISO });
      expect(revoked).toMatchObject({ removed: 1, lifecycleRestored: true });
      expect(await listNewsFeedback(opsDb)).toEqual([]);
    });
  });

  /* =============================================================================================
   * F. Pemisahan Live vs Simulasi
   * =========================================================================================== */

  it("F. seluruh alur umpan balik tidak menyentuh world_events (sidik jari dunia simulasi tetap)", async () => {
    await seedKopiCandidate();
    await candidatePatch(
      await req("PATCH", "/api/v1/live/filter-review/candidates/nkc_non_alam_kedai_kopi", {
        role: "pimpinan_pwm",
        body: { decision: "DISAHKAN" },
      }),
      ctx("nkc_non_alam_kedai_kopi")
    );
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const [{ n }] = await db.select({ n: count() }).from(worldEvents);
    expect(n).toBe(0);
    const modes = new Set((await opsDb.select().from(auditLogsOps)).map((l) => l.mode));
    expect([...modes]).toEqual(["live"]);
  });
});
