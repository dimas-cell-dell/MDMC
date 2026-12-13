import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { fieldReports, liveCache, osintSignals, worldEvents } from "@/db/schema";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import {
  aggregateLiveIncidents,
  clearLiveAggregatorCache,
} from "@/lib/live/aggregator";
import { evaluateNewsRelevance } from "@/lib/live/newsFilterEngine";
import {
  geocodeCleanNewsText,
  geocodeIndonesiaText,
} from "@/lib/live/indonesiaGeocoder";
import {
  GOOGLE_NEWS_BANJIR_LONGSOR_RSS,
  GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS,
  GOOGLE_NEWS_NASIONAL_RSS,
} from "@/lib/live/newsScraper";
import { classifyTrustTier } from "@/lib/live/trustEngine";
import {
  formatWibTimestamp,
  parseBmkgNowcastXml,
} from "@/lib/live/bmkgNowcastSource";
import { formatIncidentTimeShort } from "@/lib/radar/commandHelpers";
import type { IncidentRecord } from "@/lib/types/incident";

const NOW_ISO = "2026-12-07T18:00:00+07:00";
const NOW_MS = Date.parse(NOW_ISO);

describe("N17-1 — Filter Morfologi, Geocoder Nasional, Fusi Eskalasi BMKG × Media, & Zona Waktu CAP WIB", () => {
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
    await db.delete(worldEvents);
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) {
      delete process.env.MDIS_DB_URL;
    } else {
      process.env.MDIS_DB_URL = prevDbUrl;
    }
  });

  it("1. Regresi Kasus Nyata Kompas Lampahan Aceh: lolos filter morfologi, terpetakan ke Bener Meriah Aceh, dan Fast-Track ke TIER_2_TERKONFIRMASI", async () => {
    const title =
      "Lampahan Aceh Kembali Diterjang Banjir Bandang, Kayu dan Lumpur Tutup Jalur Nasional";
    const description =
      "BENER MERIAH, KOMPAS.com — Banjir bandang kembali menerjang kawasan Lampahan, Kecamatan Timang Gajah, Kabupaten Bener Meriah, Aceh. Material kayu dan lumpur menutup jalur nasional Bireuen-Takengon.";
    const url =
      "https://regional.kompas.com/read/2026/12/06/lampahan-aceh-kembali-diterjang-banjir-bandang";

    // A. Evaluasi relevansi dengan stemming pasif ('diterjang') & pola akses ('tutup jalur nasional') & impact cue ('kayu dan lumpur')
    const rel = evaluateNewsRelevance({
      title,
      description,
      sourceUrl: url,
      publisher: "Kompas.com",
      sourceType: "BERITA",
    });

    expect(rel.accepted).toBe(true);
    expect(rel.rejectCode).toBeNull();
    expect(rel.score).toBeGreaterThanOrEqual(6);
    expect(rel.matchedHardRejects).toEqual([]);
    expect(rel.matchedSoftPenalties).toEqual([]);
    expect(rel.matchedEventVerbs.some((v) => /terjang|diterjang/i.test(v))).toBe(true);
    expect(rel.matchedEventVerbs.some((v) => /tutup\s+jalur/i.test(v))).toBe(true);
    expect(rel.matchedImpactCues).toEqual(
      expect.arrayContaining(["kayu dan lumpur", "jalur nasional"])
    );

    // B. Geocoding Lampahan -> Kabupaten Bener Meriah, Aceh (bahkan dari judul saja maupun dengan lead dateline)
    const geoTitleOnly = geocodeCleanNewsText(title, "", "Kompas.com");
    expect(geoTitleOnly).not.toBeNull();
    expect(geoTitleOnly?.region).toBe("NASIONAL");
    expect(geoTitleOnly?.provinceName).toBe("Aceh");
    expect(geoTitleOnly?.kabupatenNames).toContain("Bener Meriah");
    expect(geoTitleOnly?.geoPrecision).toBe("kabupaten");

    // Lokasi lokal belum terdaftar + nama provinsi valid -> tetap dipetakan provinsi dengan localMention & upgrade dari lead dateline bila ada
    const geoLeadUpgrade = geocodeCleanNewsText(
      "Desa Peunaron Aceh Kembali Dilanda Banjir Bandang, Lumpur Tutup Jalan Lintas",
      "BENER MERIAH, KOMPAS.com — Material lumpur dan kayu menghanyutkan jembatan warga.",
      "Kompas.com"
    );
    expect(geoLeadUpgrade).not.toBeNull();
    expect(geoLeadUpgrade?.provinceName).toBe("Aceh");
    expect(geoLeadUpgrade?.kabupatenNames).toContain("Bener Meriah");

    const geoProvinceWithLocal = geocodeCleanNewsText(
      "Kampung Uning Aceh Dilanda Banjir Bandang, Jalur Nasional Terputus",
      "Arus deras membawa material lumpur di Aceh.",
      "Kompas.com"
    );
    expect(geoProvinceWithLocal).not.toBeNull();
    expect(geoProvinceWithLocal?.provinceName).toBe("Aceh");
    expect(geoProvinceWithLocal?.localMention).toBeTruthy();

    // C. Jendela RSS Nasional diperluas ke when:3d & kueri terfokus tersedia
    expect(GOOGLE_NEWS_NASIONAL_RSS).toContain("when:3d");
    expect(GOOGLE_NEWS_BANJIR_LONGSOR_RSS).toContain("when:3d");
    expect(GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS).toContain("when:3d");
    expect(GOOGLE_NEWS_CREDIBLE_REGIONAL_RSS).toContain("kompas.com");

    // D. Melalui aggregateLiveIncidents (tanpa BMKG Nowcast): Fast-Track Media Whitelist -> TIER_2_TERKONFIRMASI
    const kompasRss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Kompas Regional</title>
  <item>
    <title><![CDATA[${title} - Kompas.com]]></title>
    <link>${url}</link>
    <pubDate>Sun, 06 Dec 2026 10:00:00 GMT</pubDate>
    <description><![CDATA[${description}]]></description>
    <source url="https://regional.kompas.com">Kompas.com</source>
  </item>
</channel></rss>`;

    const mockFetch = vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const reqUrl = typeof input === "string" ? input : input.toString();
      if (reqUrl.includes("news.google.com/rss") && reqUrl.includes("kompas.com")) {
        return new Response(kompasRss, {
          status: 200,
          headers: { "content-type": "application/rss+xml; charset=utf-8" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const agg = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => NOW_MS,
      forceRefresh: true,
    });

    const lampahan = agg.incidents.find((i) => /lampahan/i.test(i.title));
    expect(lampahan).toBeDefined();
    expect(lampahan!.hazard).toBe("banjir_bandang");
    expect(lampahan!.provinceName).toBe("Aceh");
    expect(lampahan!.kabupatenNames).toContain("Bener Meriah");
    expect(lampahan!.trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(lampahan!.trustBadgeLabel).toContain("Terkonfirmasi Media Kredibel");
    expect(lampahan!.confirmationState).toBe("CONFIRMED_BY_NEWS");
    expect(lampahan!.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(lampahan!.officialStatus).toBeNull();
    // N25-5: berita ini tidak menulis angka dampak; rumus kepadatan generik sudah dihapus,
    // sehingga angka tidak boleh dikarang (bukan lagi > 0).
    expect(lampahan!.affected).toBe(0);
    expect(lampahan!.impactAssessment?.headline.basis).toBe("TIDAK_ADA");
  });

  it("2. Fusi Eskalasi BMKG × Media: BMKG Nowcast Aceh + Kompas Lampahan Aceh tergabung menjadi 1 insiden banjir_bandang dengan 2 sumber konfirmasi", async () => {
    const nowcastXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>Hujan Lebat disertai Petir di Aceh</title>
    <link>https://www.bmkg.go.id/alerts/nowcast/id/NAD_20261207_01.xml</link>
    <web>https://nowcasting.bmkg.go.id/id/NAD_20261207_01</web>
    <pubDate>Mon, 07 Dec 2026 04:00:00 GMT</pubDate>
    <description>Berpotensi terjadi hujan sedang hingga lebat disertai kilat/petir di wilayah Aceh termasuk Bener Meriah dan Aceh Tengah.</description>
  </item>
</channel></rss>`;

    const kompasRss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title><![CDATA[Lampahan Aceh Kembali Diterjang Banjir Bandang, Kayu dan Lumpur Tutup Jalur Nasional - Kompas.com]]></title>
    <link>https://regional.kompas.com/read/2026/12/07/lampahan-aceh-banjir-bandang</link>
    <pubDate>Mon, 07 Dec 2026 07:30:00 GMT</pubDate>
    <description><![CDATA[BENER MERIAH, KOMPAS.com — Banjir bandang menerjang Lampahan, Bener Meriah, Aceh. Kayu dan lumpur tutup jalur nasional.]]></description>
    <source url="https://regional.kompas.com">Kompas.com</source>
  </item>
</channel></rss>`;

    // A. Uji unit langsung pada classifyTrustTier
    const parsedNowcast = parseBmkgNowcastXml(nowcastXml);
    expect(parsedNowcast).toHaveLength(1);
    const nowcastItem = parsedNowcast[0];
    expect(nowcastItem.hazard).toBe("cuaca_ekstrem");
    expect(nowcastItem.provinceName).toBe("Aceh");

    const lampahanGeo = geocodeIndonesiaText("Lampahan Aceh Bener Meriah", "NASIONAL");
    const kompasIncident: IncidentRecord = {
      id: "live_news_lampahan_test",
      mode: "live",
      regionScope: "NASIONAL",
      title:
        "Lampahan Aceh Kembali Diterjang Banjir Bandang, Kayu dan Lumpur Tutup Jalur Nasional",
      hazard: "banjir_bandang",
      severity: "awas",
      officialStatus: null,
      sourceType: "BERITA",
      authorityCode: "MEDIA",
      sourceName: "Kompas.com",
      sourceUrl:
        "https://regional.kompas.com/read/2026/12/07/lampahan-aceh-banjir-bandang",
      verificationStatus: "PERLU_VERIFIKASI",
      trustTier: "TIER_3_PERLU_VERIFIKASI",
      occurredAt: "2026-12-07T07:30:00.000Z",
      coordinates: lampahanGeo.coordinates,
      polygonGeoJson: nowcastItem.polygonGeoJson,
      kabupatenCodes: lampahanGeo.kabupatenCodes,
      kabupatenNames: lampahanGeo.kabupatenNames,
      kalurahanNames: lampahanGeo.kalurahanNames,
      kalurahanCount: 2,
      areaKm2: 0,
      corridorKm: 0,
      affected: 0,
      affectedLow: 0,
      affectedHigh: 0,
      displaced: 0,
      vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
      impactVerified: false,
      summary:
        "BENER MERIAH, KOMPAS.com — Banjir bandang menerjang Lampahan, Bener Meriah, Aceh. Kayu dan lumpur tutup jalur nasional.",
    };

    const fusedList = classifyTrustTier([nowcastItem, kompasIncident]);
    // WAJIB tergabung menjadi tepat 1 insiden (bukan 2 terpisah!)
    expect(fusedList).toHaveLength(1);
    const fused = fusedList[0];
    expect(fused.hazard).toBe("banjir_bandang");
    expect(fused.trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(fused.confirmationState).toBe("CONFIRMED_BY_NEWS");
    expect(fused.provinceName).toBe("Aceh");
    expect(fused.kabupatenNames).toContain("Bener Meriah");
    expect(fused.corroboratingSources).toHaveLength(2);
    expect(
      fused.corroboratingSources!.some((s) => /bmkg/i.test(s.sourceName))
    ).toBe(true);
    expect(
      fused.corroboratingSources!.some((s) => /kompas/i.test(s.sourceName))
    ).toBe(true);
    // Status Resmi tetap hanya memuat peringatan BMKG Nowcast, tidak pernah mengopi teks media
    expect(fused.officialStatus).toContain("BMKG Nowcast");
    expect(fused.officialStatus).not.toContain("Kompas");

    // B. Uji end-to-end via aggregateLiveIncidents
    const mockFetch = vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const reqUrl = typeof input === "string" ? input : input.toString();
      if (reqUrl.includes("alerts/nowcast")) {
        return new Response(nowcastXml, {
          status: 200,
          headers: { "content-type": "application/rss+xml; charset=utf-8" },
        });
      }
      if (reqUrl.includes("news.google.com/rss") && reqUrl.includes("kompas.com")) {
        return new Response(kompasRss, {
          status: 200,
          headers: { "content-type": "application/rss+xml; charset=utf-8" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const agg = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => NOW_MS,
      forceRefresh: true,
    });

    const acehIncidents = agg.incidents.filter((i) => i.provinceName === "Aceh");
    expect(acehIncidents).toHaveLength(1);
    expect(acehIncidents[0].hazard).toBe("banjir_bandang");
    expect(acehIncidents[0].trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(acehIncidents[0].confirmationState).toBe("CONFIRMED_BY_NEWS");
    expect(acehIncidents[0].corroboratingSources!.length).toBeGreaterThanOrEqual(2);
    expect(acehIncidents[0].lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
  });

  it("3. Zero Regression Anti-False Positive: tanam pohon, anggaran Rp100 Juta, dan banjir Nepal tetap 100% DITOLAK", () => {
    const tanamPohon = evaluateNewsRelevance({
      title: "Cegah Longsor, DLH Kulon Progo Tanam 6.260 Pohon",
      description:
        "DLH Kulon Progo menanam ribuan bibit pohon untuk mencegah tanah longsor.",
      sourceUrl: "https://regional.kompas.com/read/2026/12/06/cegah-longsor-tanam-pohon",
      publisher: "Kompas.com",
    });
    expect(tanamPohon.accepted).toBe(false);
    expect(tanamPohon.rejectCode).toBe("DITOLAK_MITIGASI_PENCEGAHAN");

    const anggaran = evaluateNewsRelevance({
      title: "BPBD Kulon Progo Gunakan Rp100 Juta",
      description:
        "Dari Media · BPBD Kabupaten Kulon Progo menyiapkan alokasi anggaran BTT untuk antisipasi kekeringan.",
      sourceUrl: "https://yogyakarta.bpk.go.id/bpbd-kulon-progo-gunakan-rp100-juta/",
      publisher: "BPK Perwakilan DIY",
    });
    expect(anggaran.accepted).toBe(false);
    expect(anggaran.rejectCode).toBe("DITOLAK_NON_KEJADIAN");

    const nepal = evaluateNewsRelevance({
      title: "Banjir Bandang Nepal - ANTARA News Yogyakarta",
      description:
        "ANTARA News Yogyakarta — Banjir bandang menerjang Nepal dan menutup jalur utama.",
      sourceUrl: "https://jogja.antaranews.com/berita/banjir-bandang-nepal",
      publisher: "ANTARA News Yogyakarta",
    });
    expect(nepal.accepted).toBe(false);
    expect(nepal.rejectCode).toBe("DITOLAK_LUAR_NEGERI");
    expect(nepal.geoMatched).toBeNull();
  });

  it("4. Perbaikan Zona Waktu CAP WIB & Metadata CAP (<web>, Effective, Expires, Urgency, Severity, Certainty)", () => {
    // WITA (+08:00) -> WIB (+07:00): mundur 1 jam dari 08/12 00:43 -> 07/12 23:43 WIB (BUKAN 16:43 WIB!)
    expect(formatWibTimestamp("2026-12-08T00:43:00+08:00")).toBe(
      "07/12/2026 23:43 WIB"
    );
    // WIT (+09:00) -> WIB (+07:00): mundur 2 jam
    expect(formatWibTimestamp("2026-12-08T01:43:00+09:00")).toBe(
      "07/12/2026 23:43 WIB"
    );
    // WIB (+07:00) tetap akurat
    expect(formatWibTimestamp("2026-12-07T23:43:00+07:00")).toBe(
      "07/12/2026 23:43 WIB"
    );
    // UTC (Z) dikonversi +7 jam ke WIB
    expect(formatWibTimestamp("2026-12-07T16:43:00.000Z")).toBe(
      "07/12/2026 23:43 WIB"
    );
    // Helper formatIncidentTimeShort di UI juga tidak boleh memotong ke UTC
    expect(formatIncidentTimeShort("2026-12-08T00:43:00+08:00")).toBe(
      "07/12/2026 23:43 WIB"
    );
    expect(formatIncidentTimeShort("2026-12-07T16:43:00.000Z")).toBe(
      "07/12/2026 23:43 WIB"
    );

    // Parsing dokumen CAP XML langsung dengan offset WITA (+08:00) & tag <web>
    const capXml = `<?xml version="1.0" encoding="UTF-8"?>
<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
  <identifier>BMKG-CAP-KALTIM-20261208-001</identifier>
  <sent>2026-12-08T00:43:00+08:00</sent>
  <info>
    <event>Hujan Lebat disertai Petir di Kalimantan Timur</event>
    <urgency>Immediate</urgency>
    <severity>Moderate</severity>
    <certainty>Observed</certainty>
    <effective>2026-12-08T00:45:00+08:00</effective>
    <expires>2026-12-08T03:45:00+08:00</expires>
    <headline>Hujan Lebat disertai Petir di Kalimantan Timur</headline>
    <description>Berpotensi terjadi hujan sedang hingga lebat disertai kilat/petir di Samarinda dan Kutai Kartanegara.</description>
    <web>https://nowcasting.bmkg.go.id/id/BMKG-CAP-KALTIM-20261208-001</web>
    <area>
      <areaDesc>Kalimantan Timur: Samarinda, Kutai Kartanegara</areaDesc>
    </area>
  </info>
</alert>`;

    const parsed = parseBmkgNowcastXml(capXml);
    expect(parsed).toHaveLength(1);
    const kaltim = parsed[0];

    expect(kaltim.provinceName).toBe("Kalimantan Timur");
    expect(kaltim.regionScope).toBe("NASIONAL");
    expect(kaltim.confirmationState).toBe("UNCONFIRMED_EARLY_WARNING");
    expect(formatWibTimestamp(kaltim.occurredAt)).toBe("07/12/2026 23:43 WIB");
    expect(formatIncidentTimeShort(kaltim.occurredAt)).toBe("07/12/2026 23:43 WIB");
    expect(kaltim.sourceUrl).toBe(
      "https://nowcasting.bmkg.go.id/id/BMKG-CAP-KALTIM-20261208-001"
    );
    expect(kaltim.capMeta).toBeDefined();
    expect(kaltim.capMeta?.isNowcast).toBe(true);
    expect(kaltim.capMeta?.webUrl).toBe(
      "https://nowcasting.bmkg.go.id/id/BMKG-CAP-KALTIM-20261208-001"
    );
    expect(kaltim.capMeta?.effectiveWib).toBe("07/12/2026 23:45 WIB");
    expect(kaltim.capMeta?.expiresWib).toBe("08/12/2026 02:45 WIB");
    expect(kaltim.capMeta?.urgency).toBe("Immediate");
    expect(kaltim.capMeta?.capSeverity).toBe("Moderate");
    expect(kaltim.capMeta?.certainty).toBe("Observed");
  });
});
