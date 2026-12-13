import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import {
  commandPosts,
  fieldReports,
  liveCache,
  osintSignals,
  worldEvents,
} from "@/db/schema";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import {
  aggregateLiveIncidents,
  clearLiveAggregatorCache,
} from "@/lib/live/aggregator";
import { GET as liveIncidentsGet } from "@/app/api/v1/live/incidents/route";
import { PATCH as patchIncidentStatus } from "@/app/api/v1/live/incidents/[id]/status/route";
import {
  filterLiveIncidentsForMap,
  getLifecycleVisualMeta,
} from "@/lib/radar/commandHelpers";
import type { IncidentRecord } from "@/lib/types/incident";
import { liveSessionHeaders } from "./helpers/liveSession";

const NOW_ISO = "2026-12-07T12:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);

function hoursAgoRfc2822(hours: number): string {
  return new Date(NOW_MS - hours * 3_600_000).toUTCString();
}

const MOCK_BMKG_AUTO_RECENT = {
  Infogempa: {
    gempa: {
      Tanggal: "07 Des 2026",
      Jam: "18:00:00 WIB",
      DateTime: "2026-12-07T11:00:00+00:00",
      Coordinates: "-8.42,110.31",
      Lintang: "8.42 LS",
      Bujur: "110.31 BT",
      Magnitude: "5.2",
      Kedalaman: "18 km",
      Wilayah: "Pusat gempa berada di laut 55 km BaratDaya Bantul",
      Potensi: "Tidak berpotensi tsunami",
      Dirasakan: "III Bantul, II Sleman",
    },
  },
};

function makeMixedN13Rss(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Mix Berita DIY N13</title>
    <item>
      <title><![CDATA[Atasi Kekeringan dan Karhutla, BPBD Kulon Progo Gunakan Rp100 Juta - BPK Perwakilan DIY]]></title>
      <link>https://yogyakarta.bpk.go.id/atasi-kekeringan-dan-karhutla-bpbd-kulon-progo-gunakan-rp100-juta/</link>
      <pubDate>${hoursAgoRfc2822(10)}</pubDate>
      <description><![CDATA[Dari Media · 11 November 2026 — BPBD Kabupaten Kulon Progo menyiapkan alokasi anggaran untuk antisipasi kekeringan dan karhutla.]]></description>
      <source url="https://yogyakarta.bpk.go.id">BPK Perwakilan DIY</source>
    </item>
    <item>
      <title><![CDATA[BPBD Sleman gelar apel siaga dan simulasi bencana Merapi - Media Lokal]]></title>
      <link>https://media-lokal.example.id/apel-siaga-merapi</link>
      <pubDate>${hoursAgoRfc2822(8)}</pubDate>
      <description><![CDATA[Ratusan peserta mengikuti gladi lapang dan pelatihan relawan menghadapi erupsi.]]></description>
      <source url="https://media-lokal.example.id">Media Lokal</source>
    </item>
    <item>
      <title><![CDATA[Banjir melanda 5 kalurahan di Bantul, 420 warga mengungsi dan jembatan putus - ANTARA Yogyakarta]]></title>
      <link>https://jogja.antaranews.com/berita/banjir-bantul-aktif</link>
      <pubDate>${hoursAgoRfc2822(6)}</pubDate>
      <description><![CDATA[Luapan Kali Opak merendam permukiman setinggi pinggang dan posko darurat didirikan.]]></description>
      <source url="https://jogja.antaranews.com">ANTARA Yogyakarta</source>
    </item>
    <item>
      <title><![CDATA[Longsor menerjang Samigaluh Kulon Progo, 12 rumah rusak berat; Pemkab salurkan dana Rp50 juta - CNN Indonesia]]></title>
      <link>https://www.cnnindonesia.com/nasional/longsor-samigaluh-dana</link>
      <pubDate>${hoursAgoRfc2822(12)}</pubDate>
      <description><![CDATA[Tebing longsor menutup akses jalan utama warga Samigaluh.]]></description>
      <source url="https://cnnindonesia.com">CNN Indonesia</source>
    </item>
    <item>
      <title><![CDATA[Banjir merendam permukiman Kali Code Kota Yogyakarta, puluhan warga mengungsi - DetikJogja]]></title>
      <link>https://detik.com/jogja/banjir-code-4hari</link>
      <pubDate>${hoursAgoRfc2822(96)}</pubDate>
      <description><![CDATA[Luapan Kali Code merendam permukiman warga Cokrodiningratan 4 hari lalu.]]></description>
      <source url="https://detik.com">DetikJogja</source>
    </item>
    <item>
      <title><![CDATA[Banjir di Imogiri sudah surut, pengungsi kembali ke rumah masing-masing - ANTARA Yogyakarta]]></title>
      <link>https://jogja.antaranews.com/berita/banjir-imogiri-surut</link>
      <pubDate>${hoursAgoRfc2822(3)}</pubDate>
      <description><![CDATA[Akses jalan kembali normal dan status tanggap darurat dicabut.]]></description>
      <source url="https://jogja.antaranews.com">ANTARA Yogyakarta</source>
    </item>
  </channel>
</rss>`;
}

function makeMockFetch(rssXml: string) {
  return vi.fn(async (input: string | URL | Request): Promise<Response> => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("autogempa.json")) {
      return new Response(JSON.stringify(MOCK_BMKG_AUTO_RECENT), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("gempadirasakan.json")) {
      return new Response(
        JSON.stringify({ Infogempa: { gempa: [MOCK_BMKG_AUTO_RECENT.Infogempa.gempa] } }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (url.includes("jogja.antaranews.com/rss/terkini.xml")) {
      return new Response(rssXml, {
        status: 200,
        headers: { "content-type": "application/rss+xml; charset=utf-8" },
      });
    }
    return new Response("Not Found", { status: 404 });
  });
}

describe("N13-3 Integrasi Filter Berita, Siklus Hidup Cross-Check, API Audit, & Override Koordinator", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    clearBmkgMemoryCache();
    clearLiveAggregatorCache();
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    await opsDb.delete(liveCache);
    await db.delete(worldEvents);
    await db.delete(fieldReports);
    await opsDb.delete(osintSignals);
    await db.delete(commandPosts);
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("menolak berita BPK Kulon Progo Rp100 Juta & seremonial ke rejectedAudit (?includeAudit=1), meloloskan bencana nyata, dan melampirkan lifecycleStatus + crossCheckMeta pada seluruh item", async () => {
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const mockFetch = makeMockFetch(makeMixedN13Rss());

    // 1. Tanpa includeAudit: tidak boleh ada BPK / seremonial di incidents, dan rejectedAudit tidak disertakan
    const withoutAudit = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => NOW_MS,
      forceRefresh: true,
      includeAudit: false,
    });

    expect(withoutAudit.ok).toBe(true);
    expect(withoutAudit.rejectedAudit).toBeUndefined();
    expect(withoutAudit.lifecycleCounts.ditolak).toBeGreaterThanOrEqual(2);
    expect(
      withoutAudit.incidents.some((i) => /rp100 juta|bpk|apel siaga/i.test(i.title))
    ).toBe(false);

    // Setiap item wajib memiliki lifecycleStatus dan crossCheckMeta lengkap
    for (const inc of withoutAudit.incidents) {
      expect(inc.lifecycleStatus).toBeDefined();
      expect([
        "AKTIF_TERKONFIRMASI",
        "PERLU_VERIFIKASI",
        "PEMANTAUAN_LANJUTAN",
        "SELESAI_ARSIP",
      ]).toContain(inc.lifecycleStatus);
      expect(inc.crossCheckMeta).toBeDefined();
      expect(inc.crossCheckMeta?.checkedAt).toBeTruthy();
      expect(Array.isArray(inc.crossCheckMeta?.checkedSources)).toBe(true);
      expect(inc.crossCheckMeta?.summary.length).toBeGreaterThan(5);
    }

    // Longsor Samigaluh (berita media tunggal CNN -> Tier 3) tetap lolos filter
    // dan WAJIB berstatus PERLU_VERIFIKASI (BUKAN AKTIF_TERKONFIRMASI) tanpa korban fiktif
    const samigaluh = withoutAudit.incidents.find((i) =>
      /samigaluh/i.test(i.title)
    );
    expect(samigaluh).toBeDefined();
    expect(samigaluh?.trustTier).toBe("TIER_3_PERLU_VERIFIKASI");
    expect(samigaluh?.lifecycleStatus).toBe("PERLU_VERIFIKASI");
    expect(samigaluh?.affected).toBe(0);
    expect(samigaluh?.officialStatus).toBeNull();

    // Sensor resmi BMKG (Tier 1) berstatus AKTIF_TERKONFIRMASI
    const bmkgItem = withoutAudit.incidents.find((i) => i.sourceType === "BMKG");
    expect(bmkgItem).toBeDefined();
    expect(bmkgItem?.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");

    // Banjir Kali Code berumur 4 hari tanpa sinyal lanjutan -> PEMANTAUAN_LANJUTAN
    const code4d = withoutAudit.incidents.find((i) =>
      /kali code/i.test(i.title)
    );
    expect(code4d).toBeDefined();
    expect(code4d?.lifecycleStatus).toBe("PEMANTAUAN_LANJUTAN");

    // Banjir Imogiri yang menerima Resolution Cues ("sudah surut" / "tanggap darurat dicabut") -> SELESAI_ARSIP
    const resolvedBantul = withoutAudit.incidents.filter(
      (i) => i.sourceType === "BERITA" && i.kabupatenNames.includes("Bantul")
    );
    expect(resolvedBantul.length).toBeGreaterThanOrEqual(1);
    expect(
      resolvedBantul.every((i) => i.lifecycleStatus === "SELESAI_ARSIP")
    ).toBe(true);

    // 2. Dengan includeAudit=1: berita BPK Kulon Progo & seremonial muncul di rejectedAudit lengkap dengan alasan skor
    const withAudit = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => NOW_MS,
      includeAudit: true,
    });

    expect(Array.isArray(withAudit.rejectedAudit)).toBe(true);
    const bpkAudit = withAudit.rejectedAudit?.find((r) =>
      /rp100 juta/i.test(r.title)
    );
    expect(bpkAudit).toBeDefined();
    expect(bpkAudit?.lifecycleStatus).toBe("DITOLAK_NON_KEJADIAN");
    expect(bpkAudit?.filterAudit.accepted).toBe(false);
    expect(bpkAudit?.filterAudit.matchedBlockedDomains).toContain("bpk.go.id");
    expect(bpkAudit?.filterAudit.matchedHardRejects).toContain("dari media");
    expect(bpkAudit?.filterAudit.matchedSoftPenalties).toEqual(
      expect.arrayContaining(["gunakan rp", "rp", "juta"])
    );

    const apelAudit = withAudit.rejectedAudit?.find((r) =>
      /apel siaga/i.test(r.title)
    );
    expect(apelAudit).toBeDefined();
    expect(apelAudit?.filterAudit.matchedHardRejects).toContain("apel siaga");
  });

  it("mempertahankan kejadian berumur 4 hari tetap AKTIF_TERKONFIRMASI jika ada Posko MDMC Mode LIVE aktif, dan mengisolasi Posko Mode SIMULASI", async () => {
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const mockFetch = makeMockFetch(makeMixedN13Rss());

    // 1. Masukkan Posko Mode SIMULASI di Kota Yogyakarta -> TIDAK BOLEH memengaruhi Mode Live!
    await db.insert(commandPosts).values({
      id: "posko_sim_yogya_should_not_leak",
      postType: "poskor",
      name: "Poskor Simulasi Kota Yogyakarta",
      kelas: "C",
      assetId: "aum_sim_01",
      assetName: "Gedung Dakwah Simulasi",
      kabupaten: "Kota Yogyakarta",
      kapanewon: "Gondomanan",
      kalurahan: "Prawirodirjan",
      lat: -7.8,
      lng: 110.37,
      structureJson: "{}",
      actorRole: "operator_diy",
      openedAtWorldTime: "2026-12-07T09:30:00+07:00",
      status: "aktif",
      source: "user",
      dataStatus: "SIMULASI",
    });

    const withSimPoskoOnly = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => NOW_MS,
      forceRefresh: true,
    });
    const codeStillMonitoring = withSimPoskoOnly.incidents.find((i) =>
      /kali code/i.test(i.title)
    );
    expect(codeStillMonitoring?.lifecycleStatus).toBe("PEMANTAUAN_LANJUTAN");

    // 2. Masukkan Posko Mode LIVE aktif di Kota Yogyakarta -> cross-check mengonfirmasi AKTIF_TERKONFIRMASI
    await db.insert(commandPosts).values({
      id: "posko_live_yogya_aktif",
      postType: "poskor",
      name: "Poskor Live MDMC Kota Yogyakarta",
      kelas: "C",
      assetId: "aum_live_01",
      assetName: "Gedung Dakwah Kota Yogyakarta",
      kabupaten: "Kota Yogyakarta",
      kapanewon: "Gondomanan",
      kalurahan: "Prawirodirjan",
      lat: -7.8,
      lng: 110.37,
      structureJson: "{}",
      actorRole: "operator_diy",
      openedAtWorldTime: NOW_ISO,
      status: "aktif",
      source: "live_user",
      dataStatus: "LIVE",
    });

    const withLivePosko = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => NOW_MS,
      forceRefresh: true,
    });
    const codeConfirmed = withLivePosko.incidents.find((i) =>
      /kali code/i.test(i.title)
    );
    expect(codeConfirmed?.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(codeConfirmed?.crossCheckMeta?.result).toBe("CONFIRMED_ACTIVE");
    expect(codeConfirmed?.crossCheckMeta?.summary).toMatch(
      /Poskor Live MDMC Kota Yogyakarta/i
    );
  });

  it("PATCH /api/v1/live/incidents/[id]/status menegakkan RBAC, menyimpan override di live_cache tanpa mutasi world_events/officialStatus, dan memengaruhi GET /api/v1/live/incidents", async () => {
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const mockFetch = makeMockFetch(makeMixedN13Rss());

    const initial = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => NOW_MS,
      forceRefresh: true,
    });
    const target = initial.incidents.find((i) => /kali code/i.test(i.title))!;
    expect(target.lifecycleStatus).toBe("PEMANTAUAN_LANJUTAN");

    // 1. Ditolak HTTP 403 untuk peran non-koordinator (relawan_sleman)
    const forbiddenReq = new NextRequest(
      `http://127.0.0.1:3000/api/v1/live/incidents/${encodeURIComponent(target.id)}/status`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          ...(await liveSessionHeaders("relawan_sleman")), // N21-2: sesi login nyata
        },
        body: JSON.stringify({ lifecycleStatus: "SELESAI_ARSIP" }),
      }
    );
    const forbiddenRes = await patchIncidentStatus(forbiddenReq, {
      params: Promise.resolve({ id: target.id }),
    });
    expect(forbiddenRes.status).toBe(403);

    // 2. Disetujui HTTP 200 oleh koordinator (operator_diy) -> konfirmasi masih aktif
    const confirmReq = new NextRequest(
      `http://127.0.0.1:3000/api/v1/live/incidents/${encodeURIComponent(target.id)}/status`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          ...(await liveSessionHeaders("operator_diy")),
        },
        body: JSON.stringify({
          lifecycleStatus: "AKTIF_TERKONFIRMASI",
          note: "Tim lapangan mengonfirmasi genangan Kali Code masih berlangsung.",
        }),
      }
    );
    const confirmRes = await patchIncidentStatus(confirmReq, {
      params: Promise.resolve({ id: target.id }),
    });
    expect(confirmRes.status).toBe(200);
    const confirmBody = (await confirmRes.json()) as {
      ok: boolean;
      lifecycleStatus: string;
      officialStatusMutated: boolean;
    };
    expect(confirmBody.ok).toBe(true);
    expect(confirmBody.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(confirmBody.officialStatusMutated).toBe(false);

    const afterConfirm = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => NOW_MS,
      forceRefresh: true,
    });
    const updatedActive = afterConfirm.incidents.find((i) => i.id === target.id)!;
    expect(updatedActive.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(updatedActive.crossCheckMeta?.result).toBe("CONFIRMED_ACTIVE");
    expect(updatedActive.officialStatus).toBeNull();

    // 3. Tandai Selesai / Surut -> berpindah ke SELESAI_ARSIP
    const resolveReq = new NextRequest(
      `http://127.0.0.1:3000/api/v1/live/incidents/${encodeURIComponent(target.id)}/status`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          ...(await liveSessionHeaders("koordinator_sleman")),
        },
        body: JSON.stringify({
          lifecycleStatus: "SELESAI_ARSIP",
          note: "Air Kali Code surut dan posko lapangan ditutup.",
        }),
      }
    );
    const resolveRes = await patchIncidentStatus(resolveReq, {
      params: Promise.resolve({ id: target.id }),
    });
    expect(resolveRes.status).toBe(200);

    const afterResolve = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => NOW_MS,
      forceRefresh: true,
    });
    const updatedResolved = afterResolve.incidents.find((i) => i.id === target.id)!;
    expect(updatedResolved.lifecycleStatus).toBe("SELESAI_ARSIP");
    expect(updatedResolved.crossCheckMeta?.result).toBe("RESOLVED");

    // 4. Route GET /api/v1/live/incidents?includeAudit=1 merespons 200 dan 0 mutasi pada world_events
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(mockFetch as unknown as typeof fetch);
    try {
      const apiRes = await liveIncidentsGet(
        new NextRequest(
          "http://127.0.0.1:3000/api/v1/live/incidents?includeAudit=1&refresh=1"
        )
      );
      expect(apiRes.status).toBe(200);
      const apiJson = (await apiRes.json()) as {
        ok: boolean;
        rejectedAudit?: unknown[];
        lifecycleCounts: { aktif: number; pemantauan: number; selesai: number; ditolak: number };
      };
      expect(apiJson.ok).toBe(true);
      expect(Array.isArray(apiJson.rejectedAudit)).toBe(true);
      expect(apiJson.lifecycleCounts.ditolak).toBeGreaterThanOrEqual(2);
    } finally {
      fetchSpy.mockRestore();
    }

    const simEvents = await db.select().from(worldEvents);
    expect(simEvents).toHaveLength(0);
  });

  it("helper UI filterLiveIncidentsForMap hanya memetakan AKTIF_TERKONFIRMASI secara default dan menyertakan PEMANTAUAN_LANJUTAN saat toggle diaktifkan", () => {
    const base = {
      mode: "live" as const,
      regionScope: "DIY" as const,
      title: "Sample",
      hazard: "banjir" as const,
      severity: "siaga" as const,
      officialStatus: null,
      sourceType: "BERITA" as const,
      sourceName: "ANTARA",
      verificationStatus: "PERLU_VERIFIKASI" as const,
      occurredAt: NOW_ISO,
      coordinates: [110.36, -7.8] as [number, number],
      polygonGeoJson: {
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "Polygon" as const,
          coordinates: [
            [
              [110.35, -7.81],
              [110.37, -7.81],
              [110.37, -7.79],
              [110.35, -7.79],
              [110.35, -7.81],
            ],
          ],
        },
      },
      kabupatenCodes: ["3471"],
      kabupatenNames: ["Kota Yogyakarta"],
      kalurahanNames: ["Gowongan"],
      kalurahanCount: 1,
      areaKm2: 1.5,
      corridorKm: 2,
      affected: 400,
      affectedLow: 320,
      affectedHigh: 480,
      displaced: 80,
      vulnerable: { lansia: 10, balita: 8, ibuHamil: 2, disabilitas: 2 },
      summary: "Sample",
    };

    const list: IncidentRecord[] = [
      {
        ...base,
        id: "a1",
        trustTier: "TIER_2_TERKONFIRMASI",
        verificationStatus: "TERVERIFIKASI",
        lifecycleStatus: "AKTIF_TERKONFIRMASI",
      },
      {
        ...base,
        id: "t3",
        trustTier: "TIER_3_PERLU_VERIFIKASI",
        verificationStatus: "PERLU_VERIFIKASI",
        lifecycleStatus: "PERLU_VERIFIKASI",
      },
      { ...base, id: "m1", lifecycleStatus: "PEMANTAUAN_LANJUTAN" },
      { ...base, id: "s1", lifecycleStatus: "SELESAI_ARSIP" },
      { ...base, id: "r1", lifecycleStatus: "DITOLAK_NON_KEJADIAN" },
    ];

    const defaultMap = filterLiveIncidentsForMap(list, { showMonitoring: false });
    expect(defaultMap.map((i) => i.id)).toEqual(["a1"]);

    const withMonitoring = filterLiveIncidentsForMap(list, { showMonitoring: true });
    expect(withMonitoring.map((i) => i.id)).toEqual(["a1", "m1"]);

    const withTier3 = filterLiveIncidentsForMap(list, {
      showMonitoring: false,
      showUnverifiedTier3: true,
    });
    expect(withTier3.map((i) => i.id)).toEqual(["a1", "t3"]);

    expect(getLifecycleVisualMeta("AKTIF_TERKONFIRMASI").label).toBe(
      "Aktif Terkonfirmasi"
    );
    expect(getLifecycleVisualMeta("PEMANTAUAN_LANJUTAN").label).toBe(
      "Pemantauan Lanjutan"
    );
    expect(getLifecycleVisualMeta("SELESAI_ARSIP").label).toBe("Selesai / Arsip");
  });
});
