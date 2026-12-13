import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { fieldReports, liveCache, osintSignals } from "@/db/schema";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import { classifyTrustTier } from "@/lib/live/trustEngine";
import { parseBmkgNowcastXml } from "@/lib/live/bmkgNowcastSource";
import { parseUsgsGeoJson } from "@/lib/live/usgsSource";
import { parseGdacsRssXml, parseReliefWebPayload } from "@/lib/live/humanitarianSource";
import {
  aggregateLiveIncidents,
  clearLiveAggregatorCache,
} from "@/lib/live/aggregator";
import type { IncidentRecord } from "@/lib/types/incident";

function makeBaseIncident(overrides: Partial<IncidentRecord>): IncidentRecord {
  return {
    id: overrides.id ?? "inc_base",
    mode: "live",
    regionScope: "DIY",
    title: "Kejadian Bencana",
    hazard: "banjir",
    severity: "siaga",
    officialStatus: null,
    sourceType: "BERITA",
    sourceName: "ANTARA News",
    sourceUrl: "https://example.id/berita-1",
    verificationStatus: "PERLU_VERIFIKASI",
    occurredAt: "2026-12-07T08:00:00.000Z",
    coordinates: [110.365, -7.945],
    polygonGeoJson: {
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [110.35, -7.96],
            [110.38, -7.96],
            [110.38, -7.93],
            [110.35, -7.93],
            [110.35, -7.96],
          ],
        ],
      },
    },
    kabupatenCodes: ["3402"],
    kabupatenNames: ["Bantul"],
    kalurahanNames: ["Imogiri"],
    kalurahanCount: 1,
    areaKm2: 2.5,
    corridorKm: 4.0,
    affected: 800,
    affectedLow: 680,
    affectedHigh: 920,
    displaced: 114,
    vulnerable: { lansia: 14, balita: 9, ibuHamil: 2, disabilitas: 3 },
    summary: "Ringkasan kejadian banjir Bantul.",
    ...overrides,
  };
}

describe("N12-2 Trust Tier Engine & Agregator Multi-Sumber 3-Tier", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    clearBmkgMemoryCache();
    clearLiveAggregatorCache();
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    await opsDb.delete(liveCache);
    await db.delete(fieldReports);
    await opsDb.delete(osintSignals);
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("mengklasifikasikan BMKG & USGS ke TIER_1_OTORITAS, GDACS/ReliefWeb ke TIER_2_TERKONFIRMASI, serta berita tunggal & OSINT ke TIER_3_PERLU_VERIFIKASI", () => {
    const bmkg = makeBaseIncident({
      id: "live_bmkg_1",
      hazard: "gempa",
      sourceType: "BMKG",
      authorityCode: "BMKG",
      sourceName: "BMKG TEWS (Resmi)",
      officialStatus: "BMKG TEWS: Gempa M5.4 BaratDaya Bantul",
      verificationStatus: "TERVERIFIKASI",
    });

    const usgs = makeBaseIncident({
      id: "live_usgs_1",
      hazard: "gempa",
      sourceType: "USGS",
      authorityCode: "USGS",
      sourceName: "USGS Earthquake Hazards",
      officialStatus: "USGS ComCat: M5.2 - 60 km S of Bantul, Indonesia",
      verificationStatus: "TERVERIFIKASI",
    });

    const gdacs = makeBaseIncident({
      id: "live_gdacs_1",
      regionScope: "NASIONAL",
      hazard: "erupsi",
      sourceType: "KEMANUSIAAN",
      authorityCode: "GDACS",
      sourceName: "GDACS (UN/EC)",
      officialStatus: null,
      verificationStatus: "TERVERIFIKASI",
      kabupatenNames: ["Jawa Timur"],
    });

    const singleNews = makeBaseIncident({
      id: "live_news_solo",
      hazard: "longsor",
      sourceType: "BERITA",
      sourceName: "ANTARA Yogyakarta",
      kabupatenCodes: ["3401"],
      kabupatenNames: ["Kulon Progo"],
      officialStatus: null,
    });

    const osint = makeBaseIncident({
      id: "live_osint_1",
      hazard: "cuaca_ekstrem",
      sourceType: "OSINT",
      sourceName: "OSINT · X/Twitter",
      officialStatus: null,
      verificationStatus: "PERLU_VERIFIKASI",
    });

    const out = classifyTrustTier([osint, singleNews, gdacs, usgs, bmkg]);

    const outBmkg = out.find((i) => i.id === "live_bmkg_1")!;
    const outUsgs = out.find((i) => i.id === "live_usgs_1")!;
    const outGdacs = out.find((i) => i.id === "live_gdacs_1")!;
    const outSolo = out.find((i) => i.id === "live_news_solo")!;
    const outOsint = out.find((i) => i.id === "live_osint_1")!;

    expect(outBmkg.trustTier).toBe("TIER_1_OTORITAS");
    expect(outBmkg.officialStatus).toContain("BMKG");
    expect(outUsgs.trustTier).toBe("TIER_1_OTORITAS");
    expect(outUsgs.officialStatus).toContain("USGS");
    expect(outGdacs.trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(outGdacs.officialStatus).toBeNull();
    expect(outSolo.trustTier).toBe("TIER_3_PERLU_VERIFIKASI");
    expect(outSolo.corroboratingSources).toHaveLength(1);
    expect(outSolo.officialStatus).toBeNull();
    expect(outOsint.trustTier).toBe("TIER_3_PERLU_VERIFIKASI");
    expect(outOsint.officialStatus).toBeNull();
  });

  it("menggabungkan 2 berita dari media berbeda (ANTARA + CNN Indonesia) untuk banjir di Bantul dalam <= 24 jam menjadi 1 insiden TIER_2_TERKONFIRMASI dengan corroboratingSources.length === 2", () => {
    const antaraBantul = makeBaseIncident({
      id: "news_antara_bantul",
      title: "Hujan Deras Picu Banjir Luapan Kali Opak di Imogiri Bantul",
      hazard: "banjir",
      severity: "siaga",
      sourceType: "BERITA",
      sourceName: "ANTARA Yogyakarta",
      sourceUrl: "https://jogja.antaranews.com/berita/banjir-imogiri-bantul",
      occurredAt: "2026-12-07T07:00:00.000Z",
      kabupatenCodes: ["3402"],
      kabupatenNames: ["Bantul"],
    });

    const cnnBantul = makeBaseIncident({
      id: "news_cnn_bantul",
      title: "Banjir Rendam Permukiman Warga Bantul, BPBD Siapkan Perahu Karet",
      hazard: "banjir",
      severity: "awas",
      sourceType: "BERITA",
      sourceName: "CNN Indonesia",
      sourceUrl: "https://www.cnnindonesia.com/nasional/banjir-bantul-perahu",
      occurredAt: "2026-12-07T11:30:00.000Z",
      kabupatenCodes: ["3402"],
      kabupatenNames: ["Bantul"],
    });

    const result = classifyTrustTier([antaraBantul, cnnBantul]);
    expect(result).toHaveLength(1);

    const merged = result[0];
    expect(merged.trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(merged.corroboratingSources).toHaveLength(2);
    expect(merged.corroboratingSources!.map((s) => s.sourceName)).toEqual(
      expect.arrayContaining(["ANTARA Yogyakarta", "CNN Indonesia"])
    );
    expect(merged.severity).toBe("awas");
    // Berita multi-media tetap tidak boleh menyalin diri ke Status Resmi pemerintah
    expect(merged.officialStatus).toBeNull();
  });

  it("tidak menaikkan ke TIER_2 jika 2 berita dari media sama ATAU terpaut > 24 jam", () => {
    const sameMedia1 = makeBaseIncident({
      id: "news_same_1",
      title: "Banjir Genangi Jalan Imogiri Pagi Ini",
      sourceName: "ANTARA News",
      occurredAt: "2026-12-07T06:00:00.000Z",
      kabupatenNames: ["Bantul"],
    });
    const sameMedia2 = makeBaseIncident({
      id: "news_same_2",
      title: "BPBD Bantul Pantau Banjir Imogiri Siang Ini",
      sourceName: "ANTARA News",
      occurredAt: "2026-12-07T09:00:00.000Z",
      kabupatenNames: ["Bantul"],
    });

    const sameMediaOut = classifyTrustTier([sameMedia1, sameMedia2]);
    expect(sameMediaOut.every((i) => i.trustTier === "TIER_3_PERLU_VERIFIKASI")).toBe(
      true
    );

    const oldNews = makeBaseIncident({
      id: "news_old",
      title: "Banjir Bantul Pekan Lalu",
      sourceName: "ANTARA News",
      occurredAt: "2026-12-04T06:00:00.000Z",
      kabupatenNames: ["Bantul"],
    });
    const recentNews = makeBaseIncident({
      id: "news_recent",
      title: "Banjir Baru di Bantul Hari Ini",
      sourceName: "CNN Indonesia",
      occurredAt: "2026-12-07T10:00:00.000Z",
      kabupatenNames: ["Bantul"],
    });

    const staleOut = classifyTrustTier([oldNews, recentNews]);
    expect(staleOut).toHaveLength(2);
    expect(staleOut.every((i) => i.trustTier === "TIER_3_PERLU_VERIFIKASI")).toBe(true);
  });

  it("mem-parse BMKG Nowcast CAP, USGS GeoJSON, GDACS RSS (filter Indonesia), dan ReliefWeb JSON dengan akurat", () => {
    const nowcastXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>Peringatan Dini Cuaca DIY — Hujan Lebat dan Angin Kencang di Sleman &amp; Bantul</title>
    <link>https://www.bmkg.go.id/alerts/nowcast/id/diy-001</link>
    <pubDate>Mon, 07 Dec 2026 06:15:00 GMT</pubDate>
    <description>Berpotensi terjadi hujan sedang hingga lebat disertai petir dan angin kencang di Sleman dan Bantul.</description>
  </item>
</channel></rss>`;
    const nowcastItems = parseBmkgNowcastXml(nowcastXml);
    expect(nowcastItems).toHaveLength(1);
    expect(nowcastItems[0].sourceType).toBe("BMKG");
    expect(nowcastItems[0].trustTier).toBe("TIER_1_OTORITAS");
    expect(nowcastItems[0].officialStatus).toContain("BMKG Nowcast");
    expect(nowcastItems[0].regionScope).toBe("DIY");

    const usgsItems = parseUsgsGeoJson({
      type: "FeatureCollection",
      features: [
        {
          id: "us7000test1",
          properties: {
            mag: 5.6,
            place: "48 km SW of Padang, Indonesia",
            time: Date.parse("2026-12-07T07:30:00Z"),
            url: "https://earthquake.usgs.gov/earthquakes/eventpage/us7000test1",
            tsunami: 0,
          },
          geometry: { type: "Point", coordinates: [100.12, -1.24, 24.5] },
        },
      ],
    });
    expect(usgsItems).toHaveLength(1);
    expect(usgsItems[0].sourceType).toBe("USGS");
    expect(usgsItems[0].trustTier).toBe("TIER_1_OTORITAS");
    expect(usgsItems[0].officialStatus).toContain("USGS");
    expect(usgsItems[0].hazard).toBe("gempa");

    const gdacsXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:georss="http://www.georss.org/georss"><channel>
  <item>
    <title>Orange flood alert in Indonesia (Sumatra Barat)</title>
    <link>https://www.gdacs.org/report.aspx?eventid=1001</link>
    <pubDate>Mon, 07 Dec 2026 05:00:00 GMT</pubDate>
    <description>Flash flood impacting Padang, Indonesia.</description>
    <georss:point>-0.95 100.35</georss:point>
  </item>
  <item>
    <title>Green earthquake alert in Chile</title>
    <link>https://www.gdacs.org/report.aspx?eventid=9999</link>
    <pubDate>Mon, 07 Dec 2026 05:00:00 GMT</pubDate>
    <description>Magnitude 5.0 earthquake in northern Chile.</description>
    <georss:point>-20.5 -70.1</georss:point>
  </item>
</channel></rss>`;
    const gdacsItems = parseGdacsRssXml(gdacsXml);
    expect(gdacsItems).toHaveLength(1);
    expect(gdacsItems[0].authorityCode).toBe("GDACS");
    expect(gdacsItems[0].trustTier).toBe("TIER_2_TERKONFIRMASI");

    const rwItems = parseReliefWebPayload({
      data: [
        {
          id: "rw-501",
          fields: {
            name: "Indonesia: Floods and Landslides in Sulawesi Tengah - Dec 2026",
            url: "https://reliefweb.int/disaster/fl-2026-000501-idn",
            date: { created: "2026-12-07T04:00:00+00:00" },
            type: [{ name: "Flood" }],
            description: "Heavy rains triggered floods in Palu, Central Sulawesi.",
          },
        },
      ],
    });
    expect(rwItems).toHaveLength(1);
    expect(rwItems[0].authorityCode).toBe("RELIEFWEB");
    expect(rwItems[0].trustTier).toBe("TIER_2_TERKONFIRMASI");
  });

  it("aggregateLiveIncidents menggabungkan seluruh sumber 3-tier secara paralel, menerapkan corroboration otomatis, dan tetap fallback aman saat luring", async () => {
    const mockFetch = vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("autogempa.json")) {
        return new Response(
          JSON.stringify({
            Infogempa: {
              gempa: {
                Tanggal: "07 Des 2026",
                Jam: "11:00:00 WIB",
                DateTime: "2026-12-07T04:00:00+00:00",
                Coordinates: "-8.45,110.28",
                Lintang: "8.45 LS",
                Bujur: "110.28 BT",
                Magnitude: "5.2",
                Kedalaman: "18 km",
                Wilayah: "Pusat gempa berada di laut 55 km BaratDaya Bantul",
                Potensi: "Tidak berpotensi tsunami",
                Dirasakan: "III Bantul",
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("gempadirasakan.json")) {
        return new Response(JSON.stringify({ Infogempa: { gempa: [] } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("alerts/nowcast")) {
        return new Response(
          `<?xml version="1.0"?><rss version="2.0"><channel><item><title>Peringatan Dini Cuaca DIY - Sleman</title><link>https://www.bmkg.go.id/alerts/nowcast/id/1</link><pubDate>Mon, 07 Dec 2026 05:00:00 GMT</pubDate><description>Hujan lebat disertai angin kencang di Sleman.</description></item></channel></rss>`,
          { status: 200, headers: { "content-type": "application/rss+xml" } }
        );
      }
      if (url.includes("earthquake.usgs.gov")) {
        return new Response(
          JSON.stringify({
            type: "FeatureCollection",
            features: [
              {
                id: "us7000agg",
                properties: {
                  mag: 5.1,
                  place: "32 km W of Palu, Indonesia",
                  time: Date.parse("2026-12-07T06:00:00Z"),
                  url: "https://earthquake.usgs.gov/earthquakes/eventpage/us7000agg",
                  tsunami: 0,
                },
                geometry: { type: "Point", coordinates: [119.62, -0.91, 15] },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("jogja.antaranews.com")) {
        return new Response(
          `<?xml version="1.0"?><rss version="2.0"><channel><item><title>Banjir Meluap di Imogiri Bantul Akibat Hujan Deras</title><link>https://jogja.antaranews.com/1</link><pubDate>Mon, 07 Dec 2026 07:00:00 GMT</pubDate><description>BPBD Bantul mencatat banjir di kawasan Imogiri.</description></item></channel></rss>`,
          { status: 200, headers: { "content-type": "application/rss+xml" } }
        );
      }
      if (url.includes("cnnindonesia.com")) {
        return new Response(
          `<?xml version="1.0"?><rss version="2.0"><channel><item><title>Permukiman Bantul Terendam Banjir, Relawan Siagakan Perahu</title><link>https://www.cnnindonesia.com/nasional/1</link><pubDate>Mon, 07 Dec 2026 09:00:00 GMT</pubDate><description>Genangan banjir meluas di wilayah Bantul DIY.</description></item></channel></rss>`,
          { status: 200, headers: { "content-type": "application/rss+xml" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const res = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      // Jam tetap sesuai tanggal fixture (7 Des 2026) agar tes tidak kedaluwarsa oleh jam nyata (jendela segar berita banjir 144 jam).
      nowMs: () => Date.parse("2026-12-07T12:00:00Z"),
      forceRefresh: true,
    });

    expect(res.ok).toBe(true);
    expect(res.tierCounts.tier1).toBeGreaterThanOrEqual(3); // BMKG quake + BMKG nowcast + USGS
    expect(res.tierCounts.tier2).toBeGreaterThanOrEqual(1); // ANTARA Jogja + CNN Bantul corroborated!

    const bantulCorroborated = res.incidents.find(
      (i) =>
        i.hazard === "banjir" &&
        i.kabupatenNames.includes("Bantul") &&
        i.trustTier === "TIER_2_TERKONFIRMASI"
    );
    expect(bantulCorroborated).toBeDefined();
    expect(bantulCorroborated!.corroboratingSources!.length).toBeGreaterThanOrEqual(2);
    expect(bantulCorroborated!.officialStatus).toBeNull();

    // Filter ?tier=TIER_1_OTORITAS bekerja
    const tier1Only = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      // Jam tetap sesuai tanggal fixture (7 Des 2026) agar tes tidak kedaluwarsa oleh jam nyata (jendela segar berita banjir 144 jam).
      nowMs: () => Date.parse("2026-12-07T12:00:00Z"),
      tierFilter: "TIER_1_OTORITAS",
    });
    expect(tier1Only.incidents.length).toBeGreaterThanOrEqual(3);
    expect(tier1Only.incidents.every((i) => i.trustTier === "TIER_1_OTORITAS")).toBe(true);
  });
});
