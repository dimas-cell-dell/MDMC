import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { fieldReports, liveCache, osintSignals } from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import {
  aggregateLiveIncidents,
  clearLiveAggregatorCache,
} from "@/lib/live/aggregator";
import { POST as liveOsintPost } from "@/app/api/v1/live/osint/route";
import { POST as liveVerifyPost } from "@/app/api/v1/live/verify/route";
import { HAZARD_PROFILE_META } from "@/lib/engines/needsProfile";
import {
  HAZARD_CATEGORY_OPTIONS,
  TRUST_TIER_VISUALS,
  extractSpecialEquipmentHighlights,
  filterHazardProfilesByCategory,
  filterLiveIncidentsByTier,
  getTrustTierVisualMeta,
} from "@/lib/radar/commandHelpers";
import { computeNeedsProfile } from "@/lib/engines/needsProfile";
import type { IncidentRecord } from "@/lib/types/incident";
import { liveSessionHeaders } from "./helpers/liveSession";

describe("N12-3 Helper UI 3-Tier, 12 Kategori Bencana, & Verifikasi Koordinator Tier 3", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    clearBmkgMemoryCache();
    clearLiveAggregatorCache();
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    await seedDatabase(db);
    await resetWorld(db, 2026);
    await opsDb.delete(liveCache);
    await db.delete(fieldReports);
    await opsDb.delete(osintSignals);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("menyediakan gaya visual berbeda untuk 3 Trust Tier dan memfilter daftar insiden per Tier secara deterministik", () => {
    const t1 = getTrustTierVisualMeta("TIER_1_OTORITAS");
    const t2 = getTrustTierVisualMeta("TIER_2_TERKONFIRMASI");
    const t3 = getTrustTierVisualMeta("TIER_3_PERLU_VERIFIKASI");

    expect(Object.keys(TRUST_TIER_VISUALS)).toHaveLength(3);
    expect(t1.pinStyle).toBe("solid_pulse");
    expect(t2.pinStyle).toBe("amber_count");
    expect(t3.pinStyle).toBe("dashed_ring");
    expect(new Set([t1.pinColor, t2.pinColor, t3.pinColor]).size).toBe(3);
    expect(t1.shortLabel).toContain("Tier 1");
    expect(t2.shortLabel).toContain("Tier 2");
    expect(t3.shortLabel).toContain("Tier 3");

    const sample = [
      { id: "a", trustTier: "TIER_1_OTORITAS" },
      { id: "b", trustTier: "TIER_2_TERKONFIRMASI" },
      { id: "c", trustTier: "TIER_3_PERLU_VERIFIKASI" },
      { id: "d", trustTier: undefined },
    ] as unknown as IncidentRecord[];

    expect(filterLiveIncidentsByTier(sample, "ALL")).toHaveLength(4);
    expect(filterLiveIncidentsByTier(sample, "TIER_1_OTORITAS").map((i) => i.id)).toEqual([
      "a",
    ]);
    expect(
      filterLiveIncidentsByTier(sample, "TIER_2_TERKONFIRMASI").map((i) => i.id)
    ).toEqual(["b"]);
    expect(
      filterLiveIncidentsByTier(sample, "TIER_3_PERLU_VERIFIKASI").map((i) => i.id)
    ).toEqual(["c", "d"]);
  });

  it("memfilter 12 profil bencana menurut 3 kategori (Geologi, Hidrometeorologi Basah, Kering) dan mengekstrak peralatan khusus tiap bencana", () => {
    const allProfiles = Object.values(HAZARD_PROFILE_META);
    expect(allProfiles).toHaveLength(12);
    expect(HAZARD_CATEGORY_OPTIONS.map((c) => c.key)).toEqual([
      "all",
      "geologi",
      "hidrometeorologi_basah",
      "hidrometeorologi_kering",
    ]);

    const all = filterHazardProfilesByCategory(allProfiles, "all");
    const geo = filterHazardProfilesByCategory(allProfiles, "geologi");
    const basah = filterHazardProfilesByCategory(allProfiles, "hidrometeorologi_basah");
    const kering = filterHazardProfilesByCategory(allProfiles, "hidrometeorologi_kering");

    expect(all).toHaveLength(12);
    expect(geo.map((p) => p.hazardType).sort()).toEqual([
      "erupsi",
      "gempa",
      "likuifaksi",
      "tsunami",
    ]);
    expect(basah.map((p) => p.hazardType).sort()).toEqual([
      "banjir",
      "banjir_bandang",
      "cuaca_ekstrem",
      "gelombang_ekstrem",
      "lahar_dingin",
      "longsor",
    ]);
    expect(kering.map((p) => p.hazardType).sort()).toEqual([
      "karhutla",
      "kekeringan",
    ]);

    const karhutlaProfile = computeNeedsProfile({
      hazardType: "karhutla",
      affectedPeople: 18000,
      kalurahanCount: 10,
      kabupatenList: ["Kota Palangkaraya"],
    });
    const karhutlaEquip = extractSpecialEquipmentHighlights(karhutlaProfile);
    expect(karhutlaEquip.some((r) => r.key === "peralatan_masker_n95")).toBe(true);
    expect(karhutlaEquip.some((r) => r.key === "peralatan_pompa_karhutla")).toBe(true);
    expect(karhutlaEquip.some((r) => r.key === "peralatan_oxygen_ispa")).toBe(true);

    const kekeringanProfile = computeNeedsProfile({
      hazardType: "kekeringan",
      affectedPeople: 14500,
      kalurahanCount: 12,
      kabupatenList: ["Gunungkidul"],
    });
    const kekeringanEquip = extractSpecialEquipmentHighlights(kekeringanProfile);
    expect(kekeringanEquip.some((r) => r.key === "peralatan_truk_tangki_air")).toBe(true);
  });

  it("POST /api/v1/live/verify menolak peran non-koordinator (HTTP 403), menaikkan OSINT & berita Tier 3 menjadi TIER_2_TERKONFIRMASI tanpa mengubah officialStatus atau fingerprint", async () => {
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const fpBefore = await computeFingerprint(db);

    // 1. Buat sinyal OSINT Tier 3
    const osintRes = await liveOsintPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/live/osint", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(await liveSessionHeaders("operator_diy")), // N21-2: aksi tulis Live memakai sesi login nyata
        },
        body: JSON.stringify({
          platform: "X/Twitter",
          title: "Genangan deras di jembatan Kali Code Kota Yogyakarta",
          summary: "Warga melaporkan air naik mendekati talud jembatan.",
          locationText: "Kali Code, Kota Yogyakarta",
          hazardType: "banjir",
          osintStatus: "BELUM_DIVERIFIKASI",
        }),
      })
    );
    expect(osintRes.status).toBe(201);
    const createdOsint = ((await osintRes.json()) as { incident: IncidentRecord })
      .incident;

    // 2. Relawan biasa dilarang memverifikasi (HTTP 403)
    const deniedRes = await liveVerifyPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/live/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(await liveSessionHeaders("relawan_sleman")),
        },
        body: JSON.stringify({
          incidentId: createdOsint.id,
          sourceType: "OSINT",
        }),
      })
    );
    expect(deniedRes.status).toBe(403);

    // 3. Koordinator MDMC memverifikasi sinyal OSINT -> naik ke TIER_2_TERKONFIRMASI & officialStatus tetap null
    const okOsintRes = await liveVerifyPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/live/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(await liveSessionHeaders("koordinator_sleman")),
        },
        body: JSON.stringify({
          incidentId: createdOsint.id,
          sourceType: "OSINT",
          note: "Dikonfirmasi langsung oleh tim pantau lapangan.",
        }),
      })
    );
    expect(okOsintRes.status).toBe(200);
    const okOsintBody = (await okOsintRes.json()) as {
      ok: boolean;
      trustTier: string;
      officialStatus: null;
      verifiedByJabatan: string;
    };
    expect(okOsintBody.ok).toBe(true);
    expect(okOsintBody.trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(okOsintBody.officialStatus).toBeNull();
    expect(okOsintBody.verifiedByJabatan).toContain("Koordinator");

    // 4. Verifikasi berita tunggal RSS Tier 3 juga bertahan di aggregator dan naik ke TIER_2_TERKONFIRMASI
    // Hermetik (N20-2): fixture RSS bertanggal tetap (7 Des 2026) dan gerbang usia berita kini menolak berita
    // melewati horizon pemantauan; jam (hanya `Date`) dikunci tepat setelah fixture. Ekspektasi tidak diubah.
    vi.useFakeTimers({ now: new Date("2026-12-07T08:00:00Z"), toFake: ["Date"] });
    const singleRssFetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("jogja.antaranews.com")) {
        return new Response(
          `<?xml version="1.0"?><rss version="2.0"><channel><item><title>Angin Kencang Tumbangkan Pohon di Sleman</title><link>https://jogja.antaranews.com/angin-sleman</link><pubDate>Mon, 07 Dec 2026 07:00:00 GMT</pubDate><description>Cuaca ekstrem landa Sleman.</description></item></channel></rss>`,
          { status: 200, headers: { "content-type": "application/rss+xml" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const beforeAgg = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: singleRssFetch,
      forceRefresh: true,
    });
    const soloNews = beforeAgg.incidents.find(
      (i) => i.sourceType === "BERITA" && i.title.includes("Pohon di Sleman")
    );
    expect(soloNews).toBeDefined();
    expect(soloNews!.trustTier).toBe("TIER_3_PERLU_VERIFIKASI");

    const okNewsRes = await liveVerifyPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/live/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(await liveSessionHeaders("operator_diy")),
        },
        body: JSON.stringify({
          incidentId: soloNews!.id,
          sourceType: "BERITA",
          note: "Dikonfirmasi Pusdalops DIY.",
        }),
      })
    );
    expect(okNewsRes.status).toBe(200);

    const afterAgg = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: singleRssFetch,
      forceRefresh: true,
    });
    const verifiedOsint = afterAgg.incidents.find((i) => i.id === createdOsint.id);
    const verifiedNews = afterAgg.incidents.find((i) => i.id === soloNews!.id);

    expect(verifiedOsint?.trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(verifiedOsint?.officialStatus).toBeNull();
    expect(verifiedNews?.trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(verifiedNews?.officialStatus).toBeNull();
    expect(verifiedNews?.corroboratingSources?.length ?? 0).toBeGreaterThanOrEqual(2);

    // Pastikan fingerprint simulasi TIDAK berubah sama sekali
    const fpAfter = await computeFingerprint(db);
    expect(fpAfter.fingerprint).toBe(fpBefore.fingerprint);
  });
});
