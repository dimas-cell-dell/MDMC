import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { fieldReports, liveCache, osintSignals, worldEvents } from "@/db/schema";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import {
  classifyHazardFromText,
  geocodeIndonesiaText,
} from "@/lib/live/diyGeocoder";
import { parseRssXml } from "@/lib/live/newsScraper";
import {
  aggregateLiveIncidents,
  clearLiveAggregatorCache,
} from "@/lib/live/aggregator";
import { GET as liveIncidentsGet } from "@/app/api/v1/live/incidents/route";
import { POST as liveOsintPost } from "@/app/api/v1/live/osint/route";
import type { IncidentRecord } from "@/lib/types/incident";
import { liveSessionHeaders } from "./helpers/liveSession";

const MOCK_BMKG_AUTO = {
  Infogempa: {
    gempa: {
      Tanggal: "07 Des 2026",
      Jam: "11:40:00 WIB",
      DateTime: "2026-12-07T04:40:00+00:00",
      Coordinates: "-8.42,110.31",
      Lintang: "8.42 LS",
      Bujur: "110.31 BT",
      Magnitude: "5.3",
      Kedalaman: "19 km",
      Wilayah: "Pusat gempa berada di laut 58 km BaratDaya Bantul",
      Potensi: "Tidak berpotensi tsunami",
      Dirasakan: "III Bantul, III Kota Yogyakarta, II Sleman",
    },
  },
};

const MOCK_BMKG_FELT = {
  Infogempa: {
    gempa: [MOCK_BMKG_AUTO.Infogempa.gempa],
  },
};

const MOCK_RSS_DIY = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Google News DIY Bencana</title>
    <item>
      <title><![CDATA[Banjir Meluap di Sekitar Kali Code Yogyakarta, Warga Cokrodiningratan Waspada - DetikJogja]]></title>
      <link>https://news.example.id/banjir-kali-code-yogya</link>
      <pubDate>Mon, 07 Dec 2026 04:30:00 GMT</pubDate>
      <description><![CDATA[Hujan deras di lereng Merapi memicu kenaikan debit Kali Code di Kota Yogyakarta dan Sleman.]]></description>
      <source url="https://detik.com">DetikJogja</source>
    </item>
    <item>
      <title><![CDATA[Banjir Meluap di Sekitar Kali Code Yogyakarta, Warga Cokrodiningratan Waspada - TribunJogja]]></title>
      <link>https://news.example.id/banjir-kali-code-dup</link>
      <pubDate>Mon, 07 Dec 2026 04:35:00 GMT</pubDate>
      <description><![CDATA[Duplikat berita banjir Kali Code untuk uji deduplikasi.]]></description>
      <source url="https://tribunnews.com">TribunJogja</source>
    </item>
    <item>
      <title><![CDATA[Tanah Longsor Tutup Jalan di Samigaluh Kulon Progo - Kompas.com]]></title>
      <link>https://news.example.id/longsor-samigaluh</link>
      <pubDate>Mon, 07 Dec 2026 03:15:00 GMT</pubDate>
      <description><![CDATA[Tebing setinggi 12 meter di Perbukitan Menoreh Samigaluh longsor akibat hujan deras.]]></description>
      <source url="https://kompas.com">Kompas.com</source>
    </item>
  </channel>
</rss>`;

function makeMockMultiFetch(mode: "online" | "offline") {
  return vi.fn(async (input: string | URL | Request): Promise<Response> => {
    if (mode === "offline") {
      throw new Error("ENOTFOUND offline network");
    }
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("autogempa.json")) {
      return new Response(JSON.stringify(MOCK_BMKG_AUTO), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("gempadirasakan.json")) {
      return new Response(JSON.stringify(MOCK_BMKG_FELT), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("news.google.com/rss")) {
      return new Response(MOCK_RSS_DIY, {
        status: 200,
        headers: { "content-type": "application/rss+xml; charset=utf-8" },
      });
    }
    return new Response("Not Found", { status: 404 });
  });
}

describe("RUX-2 Multi-Sumber Live Aggregator (/api/v1/live/incidents & /api/v1/live/osint)", () => {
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

  it("melakukan geocoding mention 'Kali Code' ke koordinat Yogyakarta dan mengklasifikasi 7 jenis bencana", () => {
    const geo = geocodeIndonesiaText(
      "Banjir luapan Kali Code melanda bantaran Kota Yogyakarta sore ini"
    );
    expect(geo.matched).toBe(true);
    expect(geo.coordinates[0]).toBeGreaterThan(110.33);
    expect(geo.coordinates[0]).toBeLessThan(110.42);
    expect(geo.coordinates[1]).toBeGreaterThan(-7.86);
    expect(geo.coordinates[1]).toBeLessThan(-7.73);
    expect(geo.kabupatenCodes).toContain("3471");
    expect(geo.kabupatenNames).toContain("Kota Yogyakarta");

    expect(classifyHazardFromText("Lahar dingin mengalir deras di Kali Gendol")).toBe(
      "lahar_dingin"
    );
    expect(classifyHazardFromText("Banjir merendam permukiman Kali Code")).toBe("banjir");
    expect(classifyHazardFromText("Tanah longsor menutup akses Samigaluh")).toBe("longsor");
    expect(classifyHazardFromText("Gempa bumi M5.4 mengguncang Bantul")).toBe("gempa");
    expect(classifyHazardFromText("Erupsi Gunung Merapi memuntahkan awan panas")).toBe(
      "erupsi"
    );
    expect(classifyHazardFromText("Angin kencang puting beliung tumbangkan pohon")).toBe(
      "cuaca_ekstrem"
    );
    expect(classifyHazardFromText("Kekeringan dan krisis air bersih di Tepus")).toBe(
      "kekeringan"
    );

    const parsed = parseRssXml(MOCK_RSS_DIY);
    expect(parsed).toHaveLength(3);
    expect(parsed[0].publisher).toBe("DetikJogja");
  });

  it("menggabungkan 4 sumber nyata (BMKG + RSS Berita + Laporan Relawan Live + Sinyal OSINT) tanpa mencampur data Simulasi", async () => {
    // Hermetik: fixture RSS/BMKG bertanggal tetap (7 Des 2026), jadi jam dikunci tepat
    // setelah fixture agar jendela kesegaran siklus hidup tidak bergantung pada jam mesin.
    vi.useFakeTimers({ now: new Date("2026-12-07T06:00:00Z"), toFake: ["Date"] });
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();

    // 1. Masukkan 1 laporan relawan Mode LIVE dan 1 laporan Mode SIMULASI (harus terisolasi!)
    await db.insert(fieldReports).values([
      {
        id: "live_vol_001",
        clientTempId: "tmp_live_1",
        kalurahan: "Prawirodirjan",
        kapanewon: "Gondomanan",
        kabupaten: "Kota Yogyakarta",
        hazardType: "banjir",
        reporterName: "Relawan Fiktif MDMC Kota",
        reporterUnit: "MDMC PDM Kota Yogyakarta",
        summary: "Air Kali Code naik ke talud Prawirodirjan sekitar 70 cm.",
        severity: "tinggi",
        status: "menunggu_verifikasi",
        submittedByRole: "relawan_sleman",
        submittedAtWorldTime: "2026-12-07T11:45:00+07:00",
        source: "live_user",
        dataStatus: "LIVE",
      },
      {
        id: "sim_vol_should_not_leak",
        clientTempId: "tmp_sim_1",
        kalurahan: "Glagaharjo",
        kapanewon: "Cangkringan",
        kabupaten: "Sleman",
        hazardType: "lahar_dingin",
        reporterName: "Relawan Fiktif Simulasi",
        reporterUnit: "PRM Glagaharjo",
        summary: "Laporan simulasi fiktif yang tidak boleh bocor ke Mode Live.",
        severity: "tinggi",
        status: "terverifikasi",
        submittedByRole: "relawan_sleman",
        submittedAtWorldTime: "2026-12-07T08:10:00+07:00",
        source: "user",
        dataStatus: "SIMULASI",
      },
    ]);

    // 2. Catat 1 sinyal OSINT melalui POST /api/v1/live/osint
    const osintReq = new NextRequest("http://127.0.0.1:3000/api/v1/live/osint", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(await liveSessionHeaders("operator_diy")), // N21-2: aksi tulis Live memakai sesi login nyata
      },
      body: JSON.stringify({
        platform: "X/Twitter",
        postUrl: "https://x.com/contoh_komunitas/status/12345",
        title: "Laporan warga genangan deras di Jembatan Gondolayu Kali Code",
        summary: "Video warga menunjukkan debit Kali Code mendekati bibir jembatan.",
        locationText: "Kali Code, Kota Yogyakarta",
        osintStatus: "BELUM_DIVERIFIKASI",
      }),
    });
    const osintRes = await liveOsintPost(osintReq);
    expect(osintRes.status).toBe(201);
    const osintBody = (await osintRes.json()) as {
      ok: boolean;
      incident: IncidentRecord;
    };
    expect(osintBody.ok).toBe(true);
    expect(osintBody.incident.sourceType).toBe("OSINT");
    expect(osintBody.incident.coordinates[0]).toBeGreaterThan(110.33);
    expect(osintBody.incident.coordinates[0]).toBeLessThan(110.42);

    // 3. Jalankan agregator multi-sumber dengan mock BMKG + RSS
    const mockFetch = makeMockMultiFetch("online");
    const result = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      forceRefresh: true,
    });

    expect(result.ok).toBe(true);
    expect(result.mode).toBe("live");

    const sourceTypes = new Set(result.incidents.map((i) => i.sourceType));
    expect(sourceTypes.has("BMKG")).toBe(true);
    expect(sourceTypes.has("BERITA")).toBe(true);
    expect(sourceTypes.has("RELAWAN")).toBe(true);
    expect(sourceTypes.has("OSINT")).toBe(true);
    expect(sourceTypes.has("SIMULASI")).toBe(false);

    // Pastikan berita duplikat Kali Code terdeduplikasi menjadi 1 item & ter-geocode ke Yogyakarta
    const kaliCodeNews = result.incidents.filter(
      (i) => i.sourceType === "BERITA" && i.title.toLowerCase().includes("kali code")
    );
    expect(kaliCodeNews).toHaveLength(1);
    expect(kaliCodeNews[0].hazard).toBe("banjir");
    expect(kaliCodeNews[0].kabupatenNames).toContain("Kota Yogyakarta");
    expect(kaliCodeNews[0].officialStatus).toBeNull();
    expect(kaliCodeNews[0].verificationStatus).toBe("PERLU_VERIFIKASI");
    expect(kaliCodeNews[0].lifecycleStatus).toBe("PERLU_VERIFIKASI");
    expect(kaliCodeNews[0].affected).toBe(0);
    expect(kaliCodeNews[0].displaced).toBe(0);
    expect(kaliCodeNews[0].estimationLabel).toContain("Belum diverifikasi");

    // Pastikan BMKG memiliki officialStatus terisi
    const bmkgInc = result.incidents.find((i) => i.sourceType === "BMKG")!;
    expect(bmkgInc.officialStatus).toContain("BMKG");
    expect(bmkgInc.hazard).toBe("gempa");

    // Pastikan laporan simulasi TIDAK bocor ke daftar live
    expect(
      result.incidents.some((i) => i.id.includes("sim_vol_should_not_leak"))
    ).toBe(false);

    // Pastikan tidak menulis ke world_events simulasi
    const simEvents = await db.select().from(worldEvents);
    expect(simEvents).toHaveLength(0);
  });

  it("tetap mengembalikan HTTP 200 dengan fallback aman saat RSS dan BMKG sedang luring", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Network offline"));

    try {
      const req = new NextRequest(
        "http://127.0.0.1:3000/api/v1/live/incidents?refresh=1"
      );
      const res = await liveIncidentsGet(req);
      expect(res.status).toBe(200);

      const body = (await res.json()) as {
        ok: boolean;
        mode: string;
        sources: {
          bmkg: { status: string; count: number };
          berita: { status: string; count: number };
        };
        incidents: IncidentRecord[];
      };

      expect(body.ok).toBe(true);
      expect(body.mode).toBe("live");
      expect(body.sources.berita.status).toBe("offline");
      expect(Array.isArray(body.incidents)).toBe(true);
      // Fallback snapshot BMKG tetap tersedia sehingga daftar tidak meledak error
      expect(body.incidents.length).toBeGreaterThanOrEqual(1);
      expect(body.incidents.every((i) => i.mode === "live")).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("memisahkan cakupan wilayah Fokus DIY vs Nasional secara ketat pada berita RSS & gempa BMKG tanpa false positive kata substring", async () => {
    // Hermetik (N20-2): fixture RSS/BMKG bertanggal tetap (7 Des 2026) sedangkan gerbang usia berita kini
    // menolak berita melewati horizon pemantauan; jam dikunci tepat setelah fixture (sama dengan tes
    // "menggabungkan 4 sumber nyata") agar hasil tidak bergantung pada jam mesin. Ekspektasi tidak diubah.
    vi.useFakeTimers({ now: new Date("2026-12-07T06:00:00Z"), toFake: ["Date"] });

    // 1. Uji word-boundary geocoder: 'kembali' tidak boleh cocok ke 'bali', 'diyakini' tidak boleh cocok ke 'diy'
    const trickyGeo = geocodeIndonesiaText(
      "Banjir kembali melanda Maluku dan diyakini berdampak pada warga pesisir",
      "NASIONAL"
    );
    expect(trickyGeo.region).toBe("NASIONAL");
    expect(trickyGeo.kabupatenNames).toContain("Maluku & Papua");

    const unknownGeo = geocodeIndonesiaText(
      "Banjir bandang melanda daerah terpencil diyakini akibat hujan lebat",
      "NASIONAL"
    );
    expect(unknownGeo.matched).toBe(false);
    expect(unknownGeo.region).toBe("NASIONAL");

    // 2. Mock gabungan BMKG (1 gempa DIY + 1 gempa Maluku) dan RSS (berita DIY + berita Jakarta/Aceh)
    const mixedBmkgAuto = MOCK_BMKG_AUTO;
    const mixedBmkgFelt = {
      Infogempa: {
        gempa: [
          MOCK_BMKG_AUTO.Infogempa.gempa,
          {
            Tanggal: "07 Des 2026",
            Jam: "11:20:00 WIB",
            DateTime: "2026-12-07T04:20:00+00:00",
            Coordinates: "-3.65,128.18",
            Lintang: "3.65 LS",
            Bujur: "128.18 BT",
            Magnitude: "5.5",
            Kedalaman: "12 km",
            Wilayah: "Pusat gempa berada di laut 42 km Tenggara Ambon Maluku",
            Potensi: "Tidak berpotensi tsunami",
            Dirasakan: "III Ambon, II Seram",
          },
        ],
      },
    };
    const mockRssNasional = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Berita Bencana Nasional</title>
    <item>
      <title><![CDATA[Banjir Kembali Rendam Permukiman Jakarta Timur dan Bekasi - Antara]]></title>
      <link>https://news.example.id/banjir-jakarta-bekasi</link>
      <pubDate>Mon, 07 Dec 2026 04:10:00 GMT</pubDate>
      <description><![CDATA[BPBD DKI Jakarta melaporkan genangan di Kampung Melayu dan Bekasi.]]></description>
      <source url="https://antaranews.com">Antara</source>
    </item>
    <item>
      <title><![CDATA[Gempa Guncang Pesisir Aceh, BNPB Lakukan Kaji Cepat - Kompas.com]]></title>
      <link>https://news.example.id/gempa-aceh</link>
      <pubDate>Mon, 07 Dec 2026 04:05:00 GMT</pubDate>
      <description><![CDATA[Guncangan gempa dirasakan warga di Banda Aceh dan sekitarnya.]]></description>
      <source url="https://kompas.com">Kompas.com</source>
    </item>
  </channel>
</rss>`;

    const mixedFetch = vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("autogempa.json")) {
        return new Response(JSON.stringify(mixedBmkgAuto), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("gempadirasakan.json")) {
        return new Response(JSON.stringify(mixedBmkgFelt), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("Yogyakarta")) {
        return new Response(MOCK_RSS_DIY, {
          status: 200,
          headers: { "content-type": "application/rss+xml; charset=utf-8" },
        });
      }
      if (url.includes("Indonesia+BPBD") || url.includes("antaranews.com")) {
        return new Response(mockRssNasional, {
          status: 200,
          headers: { "content-type": "application/rss+xml; charset=utf-8" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const diyOnly = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mixedFetch,
      forceRefresh: true,
      regionFilter: "DIY",
    });
    expect(diyOnly.incidents.length).toBeGreaterThanOrEqual(2);
    expect(diyOnly.incidents.every((i) => i.regionScope === "DIY")).toBe(true);
    expect(
      diyOnly.incidents.some((i) => /jakarta|aceh|ambon|maluku/i.test(i.title))
    ).toBe(false);

    const nasionalOnly = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mixedFetch,
      regionFilter: "NASIONAL",
    });
    expect(nasionalOnly.incidents.length).toBeGreaterThanOrEqual(3);
    expect(nasionalOnly.incidents.every((i) => i.regionScope === "NASIONAL")).toBe(
      true
    );
    expect(
      nasionalOnly.incidents.some((i) => /kali code|samigaluh|bantul/i.test(i.title))
    ).toBe(false);
    expect(nasionalOnly.incidents.some((i) => /jakarta/i.test(i.title))).toBe(true);
    expect(nasionalOnly.incidents.some((i) => /ambon|maluku/i.test(i.title))).toBe(
      true
    );
  });
});
