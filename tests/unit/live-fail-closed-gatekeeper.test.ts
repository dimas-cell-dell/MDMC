import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { commandPosts, fieldReports, liveCache, osintSignals } from "@/db/schema";
import { clearBmkgMemoryCache } from "@/lib/live/bmkg";
import {
  aggregateLiveIncidents,
  clearLiveAggregatorCache,
} from "@/lib/live/aggregator";
import {
  EVENT_VERBS,
  FOREIGN_COUNTRY_TERMS,
  stripPublisherFromNewsText,
} from "@/lib/live/newsFilterLexicon";
import {
  clearAiNewsClassificationCache,
  evaluateNewsRelevance,
  verifyAmbiguousNewsWithAI,
} from "@/lib/live/newsFilterEngine";
import { geocodeCleanNewsText } from "@/lib/live/indonesiaGeocoder";
import { parseBmkgNowcastXml } from "@/lib/live/bmkgNowcastSource";
import { POST as liveVerifyPost } from "@/app/api/v1/live/verify/route";
import { PATCH as patchIncidentStatus } from "@/app/api/v1/live/incidents/[id]/status/route";
import {
  filterLiveIncidentsForMap,
  isUnverifiedTier3,
} from "@/lib/radar/commandHelpers";
import { liveSessionHeaders } from "./helpers/liveSession";

const NOW_ISO = "2026-12-07T12:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);

function hoursAgoRfc2822(hours: number): string {
  return new Date(NOW_MS - hours * 3_600_000).toUTCString();
}

describe("Audit & Perbaikan Fail-Closed Gatekeeper Pipeline Berita Live & Isolasi Tier 3", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;

  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    clearBmkgMemoryCache();
    clearLiveAggregatorCache();
    clearAiNewsClassificationCache();
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    await opsDb.delete(liveCache);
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

  it("1. Menghapus self-matching bug nama bencana di EVENT_VERBS dan menerapkan fail-closed DITOLAK_TANPA_BUKTI_KEJADIAN", () => {
    const forbiddenHazardNouns = [
      "banjir",
      "longsor",
      "gempa",
      "erupsi",
      "tsunami",
      "kekeringan",
      "karhutla",
      "badai",
      "angin kencang",
      "lahar",
    ];
    for (const noun of forbiddenHazardNouns) {
      expect(
        EVENT_VERBS.includes(noun),
        `Kata benda bencana "${noun}" TIDAK BOLEH berada di EVENT_VERBS`
      ).toBe(false);
    }

    const noEvidence = evaluateNewsRelevance({
      title: "Tanah Longsor dan Banjir di Kulon Progo Jadi Pembahasan Pemerintah Daerah",
      description: "Pemkab membahas pemetaan wilayah di Kulon Progo bersama dinas terkait.",
      publisher: "Radar Jogja",
    });
    expect(noEvidence.accepted).toBe(false);
    expect(noEvidence.rejectCode).toBe("DITOLAK_TANPA_BUKTI_KEJADIAN");
    expect(noEvidence.matchedEventVerbs).toEqual([]);
  });

  it("2. Kasus Nyata 1 & 4: Menolak tegas berita mitigasi/penanaman pohon dan imbauan kawasan rawan sebagai DITOLAK_MITIGASI_PENCEGAHAN", () => {
    const kasus1 = evaluateNewsRelevance({
      title:
        "Cegah Longsor, DLH Kulon Progo Tanam 6.260 Pohon di Dua Kalurahan sejak Awal November",
      description:
        "DLH Kulon Progo melakukan penanaman 6.260 bibit pohon di dua kalurahan untuk mencegah tanah longsor.",
      sourceUrl: "https://radarjogja.jawapos.com/kulon-progo/cegah-longsor-tanam-6260-pohon",
      publisher: "Radar Jogja",
    });
    expect(kasus1.accepted).toBe(false);
    expect(kasus1.rejectCode).toBe("DITOLAK_MITIGASI_PENCEGAHAN");

    const kasus4 = evaluateNewsRelevance({
      title:
        "BPBD Sleman Imbau Warga Waspadai Potensi Tanah Longsor di Kawasan Rawan",
      description:
        "BPBD Sleman mengingatkan masyarakat di zona merah untuk meningkatkan kewaspadaan saat musim hujan.",
      sourceUrl: "https://jogja.antaranews.com/berita/bpbd-sleman-imbau-warga",
      publisher: "ANTARA News Yogyakarta",
    });
    expect(kasus4.accepted).toBe(false);
    expect(kasus4.rejectCode).toBe("DITOLAK_MITIGASI_PENCEGAHAN");

    // Prefix awal judul pencegahan & infrastruktur preventif wajib ditolak DITOLAK_MITIGASI_PENCEGAHAN
    for (const title of [
      "Antisipasi Banjir, Pemkot Yogya Keruk Sungai dan Perbaikan Drainase",
      "Hadapi Musim Hujan, Relawan Kerja Bakti Bersih Sungai dan Bangun Talud",
      "Waspadai Potensi Longsor, BPBD Pasang EWS di Perbukitan Menoreh",
      "Mitigasi Bencana, Pemkab Bantul Siagakan Relawan di Titik Rawan",
    ]) {
      const res = evaluateNewsRelevance({ title, publisher: "ANTARA Yogyakarta" });
      expect(res.accepted, `Judul "${title}" wajib ditolak`).toBe(false);
      expect(res.rejectCode, `Judul "${title}" harus DITOLAK_MITIGASI_PENCEGAHAN`).toBe(
        "DITOLAK_MITIGASI_PENCEGAHAN"
      );
    }
  });

  it("3. Kasus Nyata 2: Menolak artikel kliping anggaran Rp100 Juta dari bpk.go.id", () => {
    const kasus2 = evaluateNewsRelevance({
      title: "Atasi Kekeringan dan Karhutla, BPBD Kulon Progo Gunakan Rp100 Juta",
      description:
        "Dari Media · BPBD Kabupaten Kulon Progo menyiapkan alokasi anggaran untuk antisipasi kekeringan.",
      sourceUrl:
        "https://yogyakarta.bpk.go.id/atasi-kekeringan-dan-karhutla-bpbd-kulon-progo-gunakan-rp100-juta/",
      publisher: "BPK Perwakilan DIY",
    });
    expect(kasus2.accepted).toBe(false);
    expect(kasus2.matchedBlockedDomains).toContain("bpk.go.id");
  });

  it("4. Kasus Nyata 3 & Pembersihan Nama Penerbit: Menolak berita banjir Nepal (- ANTARA News Yogyakarta) sebagai DITOLAK_LUAR_NEGERI dengan geoMatched === null, dan menolak berita tanpa lokasi Indonesia sebagai DITOLAK_LOKASI_TIDAK_DIKENAL", () => {
    expect(FOREIGN_COUNTRY_TERMS.length).toBeGreaterThanOrEqual(80);

    const rawNepalTitle =
      "3.915 orang dinyatakan tewas akibat banjir bandang Nepal - ANTARA News Yogyakarta";
    const cleanedNepal = stripPublisherFromNewsText(rawNepalTitle, "ANTARA News Yogyakarta");
    expect(cleanedNepal).not.toMatch(/ANTARA|Yogyakarta/i);

    const nepalGeo = geocodeCleanNewsText(
      rawNepalTitle,
      "ANTARA News Yogyakarta — Sebanyak 3.915 orang tewas akibat banjir bandang di Nepal.",
      "ANTARA News Yogyakarta"
    );
    expect(nepalGeo).toBeNull();

    const kasus3 = evaluateNewsRelevance({
      title: rawNepalTitle,
      description: "ANTARA News Yogyakarta — Banjir bandang melanda wilayah Nepal.",
      sourceUrl: "https://jogja.antaranews.com/berita/banjir-bandang-nepal",
      publisher: "ANTARA News Yogyakarta",
    });
    expect(kasus3.accepted).toBe(false);
    expect(kasus3.rejectCode).toBe("DITOLAK_LUAR_NEGERI");
    expect(kasus3.geoMatched).toBeNull();

    // Berita tanpa nama wilayah Indonesia sama sekali di teks bersih (hanya ada di nama media!)
    // TIDAK BOLEH jatuh ke fallback Yogyakarta/DIY -> geoMatched === null
    const unknownGeo = geocodeCleanNewsText(
      "Banjir Merendam 50 Rumah Warga, Puluhan Keluarga Mengungsi - ANTARA News Yogyakarta",
      "ANTARA News Yogyakarta — Hujan deras memicu luapan sungai.",
      "ANTARA News Yogyakarta"
    );
    expect(unknownGeo).toBeNull();
  });

  it("5. Kasus Nyata 5: Meloloskan berita kejadian aktual tebing longsor menimpa 3 rumah di Samigaluh Kulon Progo dan memetakannya ke Kulon Progo (DIY)", () => {
    const rawSamigaluhTitle =
      "Tebing Setinggi 10 Meter Longsor Menimpa 3 Rumah Warga di Samigaluh Kulon Progo, 12 Jiwa Mengungsi - ANTARA News Yogyakarta";

    const geo = geocodeCleanNewsText(
      rawSamigaluhTitle,
      "ANTARA News Yogyakarta — Tebing setinggi 10 meter menimpa 3 rumah warga di Samigaluh.",
      "ANTARA News Yogyakarta"
    );
    expect(geo).not.toBeNull();
    expect(geo?.region).toBe("DIY");
    expect(geo?.kabupatenNames).toContain("Kulon Progo");
    expect(geo?.kabupatenCodes).toContain("3401");

    const res = evaluateNewsRelevance({
      title: rawSamigaluhTitle,
      description:
        "ANTARA News Yogyakarta — Hujan deras mengakibatkan tebing longsor menimpa rumah warga Samigaluh.",
      sourceUrl: "https://jogja.antaranews.com/berita/longsor-samigaluh-kulon-progo",
      publisher: "ANTARA News Yogyakarta",
    });
    expect(res.accepted).toBe(true);
    expect(res.rejectCode).toBeNull();
    expect(res.matchedEventVerbs).toContain("menimpa");
    expect(res.matchedEventVerbs).not.toContain("longsor");
    expect(res.matchedImpactCues).toContain("mengungsi");
  });

  it("6. Kasus Nyata 6: Berita tunggal Tier 3 wajib berstatus PERLU_VERIFIKASI (BUKAN AKTIF_TERKONFIRMASI), 0 estimasi korban palsu, tersembunyi dari peta aktif default, serta mendukung Verifikasi & Tolak Koordinator", async () => {
    const { db } = await getReadyDb();
    const { db: opsDb } = await getReadyOpsDb();
    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>ANTARA News Yogyakarta</title>
    <item>
      <title><![CDATA[Cegah Longsor, DLH Kulon Progo Tanam 6.260 Pohon di Dua Kalurahan sejak Awal November - Radar Jogja]]></title>
      <link>https://radarjogja.jawapos.com/cegah-longsor-tanam-6260-pohon</link>
      <pubDate>${hoursAgoRfc2822(2)}</pubDate>
      <description><![CDATA[DLH Kulon Progo menanam ribuan bibit pohon untuk mencegah tanah longsor.]]></description>
      <source url="https://radarjogja.jawapos.com">Radar Jogja</source>
    </item>
    <item>
      <title><![CDATA[3.915 orang dinyatakan tewas akibat banjir bandang Nepal - ANTARA News Yogyakarta]]></title>
      <link>https://jogja.antaranews.com/berita/banjir-bandang-nepal</link>
      <pubDate>${hoursAgoRfc2822(3)}</pubDate>
      <description><![CDATA[ANTARA News Yogyakarta — Banjir bandang melanda wilayah Nepal.]]></description>
      <source url="https://jogja.antaranews.com">ANTARA News Yogyakarta</source>
    </item>
    <item>
      <title><![CDATA[Banjir Merendam 50 Rumah Warga, Puluhan Keluarga Mengungsi - ANTARA News Yogyakarta]]></title>
      <link>https://jogja.antaranews.com/berita/banjir-tanpa-lokasi</link>
      <pubDate>${hoursAgoRfc2822(3)}</pubDate>
      <description><![CDATA[ANTARA News Yogyakarta — Hujan deras memicu genangan tanpa lokasi spesifik.]]></description>
      <source url="https://jogja.antaranews.com">ANTARA News Yogyakarta</source>
    </item>
    <item>
      <title><![CDATA[Tebing Setinggi 10 Meter Longsor Menimpa 3 Rumah Warga di Samigaluh Kulon Progo, 12 Jiwa Mengungsi - ANTARA News Yogyakarta]]></title>
      <link>https://jogja.antaranews.com/berita/longsor-samigaluh-kulon-progo</link>
      <pubDate>${hoursAgoRfc2822(2)}</pubDate>
      <description><![CDATA[Tebing longsor menimpa rumah warga di Kapanewon Samigaluh, Kabupaten Kulon Progo.]]></description>
      <source url="https://jogja.antaranews.com">ANTARA News Yogyakarta</source>
    </item>
  </channel>
</rss>`;

    const mockFetch = vi.fn(async (input: string | URL | Request): Promise<Response> => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("jogja.antaranews.com/rss/terkini.xml")) {
        return new Response(rssXml, {
          status: 200,
          headers: { "content-type": "application/rss+xml; charset=utf-8" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const agg = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => NOW_MS,
      forceRefresh: true,
      includeAudit: true,
    });

    // 1) Berita tanam pohon, Nepal, dan tanpa lokasi Indonesia WAJIB ditolak ke rejectedAudit
    expect(agg.incidents.some((i) => /6\.260 Pohon|Nepal|50 Rumah Warga/i.test(i.title))).toBe(
      false
    );
    const rejTanam = agg.rejectedAudit?.find((r) => /6\.260 Pohon/i.test(r.title));
    const rejNepal = agg.rejectedAudit?.find((r) => /Nepal/i.test(r.title));
    const rejNoLoc = agg.rejectedAudit?.find((r) => /50 Rumah Warga/i.test(r.title));
    expect(rejTanam?.filterAudit.rejectCode).toBe("DITOLAK_MITIGASI_PENCEGAHAN");
    expect(rejNepal?.filterAudit.rejectCode).toBe("DITOLAK_LUAR_NEGERI");
    expect(rejNoLoc?.filterAudit.rejectCode).toBe("DITOLAK_LOKASI_TIDAK_DIKENAL");

    // 2) Berita tunggal Samigaluh lolos filter tetapi WAJIB berstatus PERLU_VERIFIKASI (BUKAN AKTIF_TERKONFIRMASI)
    const samigaluh = agg.incidents.find((i) => /Samigaluh Kulon Progo/i.test(i.title));
    expect(samigaluh).toBeDefined();
    expect(samigaluh!.regionScope).toBe("DIY");
    expect(samigaluh!.kabupatenNames).toContain("Kulon Progo");
    expect(samigaluh!.trustTier).toBe("TIER_3_PERLU_VERIFIKASI");
    expect(samigaluh!.lifecycleStatus).toBe("PERLU_VERIFIKASI");
    expect(samigaluh!.lifecycleStatus).not.toBe("AKTIF_TERKONFIRMASI");
    expect(samigaluh!.officialStatus).toBeNull();

    // 3) Dilarang mengarang korban / pengungsi / luasan fiktif untuk Tier 3 belum diverifikasi
    expect(isUnverifiedTier3(samigaluh!)).toBe(true);
    expect(samigaluh!.impactVerified).toBe(false);
    expect(samigaluh!.affected).toBe(0);
    // N25-5: angka pengungsi hanya boleh berasal dari angka yang TERTULIS di berita ("12 Jiwa
    // Mengungsi") dan berlabel DILAPORKAN; tidak ada estimasi model/kepadatan yang dikarang.
    expect(samigaluh!.displaced).toBe(12);
    expect(samigaluh!.impactAssessment?.fields.mengungsiJiwa?.basis).toBe("DILAPORKAN");
    expect(samigaluh!.areaKm2).toBe(0);
    expect(samigaluh!.estimationLabel).toMatch(/Belum diverifikasi/i);

    // 4) Default peta utama TIDAK menampilkan item Tier 3 (tersembunyi kecuali toggle dinyalakan)
    const mapDefault = filterLiveIncidentsForMap(agg.incidents, {
      showMonitoring: false,
      showUnverifiedTier3: false,
    });
    expect(mapDefault.some((i) => i.id === samigaluh!.id)).toBe(false);

    const mapWithTier3Toggle = filterLiveIncidentsForMap(agg.incidents, {
      showMonitoring: false,
      showUnverifiedTier3: true,
    });
    expect(mapWithTier3Toggle.some((i) => i.id === samigaluh!.id)).toBe(true);

    // 5) Koordinator memverifikasi -> naik ke TIER_2_TERKONFIRMASI & AKTIF_TERKONFIRMASI + estimasi aktif
    const verifyRes = await liveVerifyPost(
      new NextRequest("http://127.0.0.1:3000/api/v1/live/verify", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(await liveSessionHeaders("operator_diy")), // N21-2: aksi tulis Live memakai sesi login nyata
        },
        body: JSON.stringify({
          incidentId: samigaluh!.id,
          sourceType: "BERITA",
          note: "Dikonfirmasi TRC Kulon Progo di lapangan.",
        }),
      })
    );
    expect(verifyRes.status).toBe(200);

    const afterVerify = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => NOW_MS,
      forceRefresh: true,
    });
    const verifiedSamigaluh = afterVerify.incidents.find((i) => i.id === samigaluh!.id)!;
    expect(verifiedSamigaluh.trustTier).toBe("TIER_2_TERKONFIRMASI");
    expect(verifiedSamigaluh.lifecycleStatus).toBe("AKTIF_TERKONFIRMASI");
    expect(verifiedSamigaluh.impactVerified).toBe(true);
    // N25-5: verifikasi koordinator tidak lagi menimpa angka dengan rumus kepadatan; angka tetap
    // yang tertulis di berita (12 mengungsi, DILAPORKAN) dan "warga terdampak" tidak dikarang.
    expect(verifiedSamigaluh.displaced).toBe(12);
    expect(verifiedSamigaluh.impactAssessment?.fields.mengungsiJiwa?.basis).toBe("DILAPORKAN");
    expect(verifiedSamigaluh.affected).toBe(0);
    expect(verifiedSamigaluh.officialStatus).toBeNull();

    // 6) Koordinator menolak sebagai bukan bencana (DITOLAK_NON_KEJADIAN) -> hilang dari incidents & masuk rejectedAudit
    const rejectRes = await patchIncidentStatus(
      new NextRequest(
        `http://127.0.0.1:3000/api/v1/live/incidents/${encodeURIComponent(samigaluh!.id)}/status`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            ...(await liveSessionHeaders("operator_diy")),
          },
          body: JSON.stringify({
            lifecycleStatus: "DITOLAK_NON_KEJADIAN",
            note: "Ditandai bukan bencana setelah pengecekan lapangan.",
          }),
        }
      ),
      { params: Promise.resolve({ id: samigaluh!.id }) }
    );
    expect(rejectRes.status).toBe(200);

    const afterReject = await aggregateLiveIncidents({ sim: db, ops: opsDb }, {
      fetchFn: mockFetch,
      nowMs: () => NOW_MS,
      forceRefresh: true,
      includeAudit: true,
    });
    expect(afterReject.incidents.some((i) => i.id === samigaluh!.id)).toBe(false);
    expect(
      afterReject.rejectedAudit?.some((r) => r.id === samigaluh!.id || /Samigaluh/i.test(r.title))
    ).toBe(true);
  });

  it("8. Kata seremonial tunggal (simulasi/gladi/apel/pelatihan/sosialisasi/rakor) selalu ditolak, kata anggaran ditolak tegas tanpa bukti kejadian di judul, dan 'hilang' dihitung sebagai dampak aktual", () => {
    // Simulasi/latihan evakuasi bukan kejadian nyata meski memuat kata "evakuasi"
    const simulasi = evaluateNewsRelevance({
      title: "Simulasi Evakuasi Tsunami di Pantai Parangtritis Libatkan 500 Warga",
      description: "Ratusan warga dievakuasi ke titik kumpul dalam latihan bersama BPBD Bantul.",
      publisher: "Harian Jogja",
    });
    expect(simulasi.accepted).toBe(false);
    expect(simulasi.rejectCode).toBe("DITOLAK_NON_KEJADIAN");
    expect(simulasi.matchedHardRejects).toContain("simulasi");

    const rakor = evaluateNewsRelevance({
      title: "Rakor BPBD DIY Bahas Penanganan Warga Mengungsi Akibat Banjir",
      publisher: "ANTARA Yogyakarta",
    });
    expect(rakor.accepted).toBe(false);
    expect(rakor.matchedHardRejects).toContain("rakor");

    // Berita anggaran tanpa bukti kejadian di judul -> hard reject tegas
    const anggaran = evaluateNewsRelevance({
      title: "Pemkab Kulon Progo Gunakan Rp500 Juta untuk Penanganan Pascabencana",
      description: "Sebelumnya longsor menimpa 12 rumah dan 30 warga mengungsi.",
      publisher: "Media Lokal",
    });
    expect(anggaran.accepted).toBe(false);
    expect(anggaran.rejectCode).toBe("DITOLAK_NON_KEJADIAN");
    expect(anggaran.matchedHardRejects).toEqual(
      expect.arrayContaining(["gunakan rp", "juta"])
    );

    // Pengecualian: judul memuat bukti kejadian aktual -> nominal dana tidak menggugurkan berita
    const kejadianDenganDana = evaluateNewsRelevance({
      title: "Longsor Menerjang Samigaluh, 12 Rumah Rusak Berat; Pemkab Salurkan Dana Rp50 Juta",
      publisher: "CNN Indonesia",
    });
    expect(kejadianDenganDana.accepted).toBe(true);

    // "hilang" wajib dihitung sebagai Impact Cue aktual
    const hilang = evaluateNewsRelevance({
      title: "Dua Pendaki Hilang Saat Erupsi Gunung Merapi di Sleman",
      publisher: "ANTARA Yogyakarta",
    });
    expect(hilang.matchedImpactCues).toContain("hilang");
    expect(hilang.accepted).toBe(true);
  });

  it("7. Verifier AI opsional (GEMINI_API_KEY) mengembalikan JSON terstruktur dan menyimpan cache per URL/hash berita", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      isActiveIndonesiaDisaster: false,
                      reason: "Berita ini membahas rencana normalisasi drainase, bukan banjir aktif.",
                      province: "Daerah Istimewa Yogyakarta",
                      regency: "Sleman",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const sampleItem = {
      title: "Banjir kiriman meluap di sungai, pemda bahas anggaran tanggul Sleman",
      sourceUrl: "https://media.example.id/berita/ambigu-sleman-1",
      publisher: "Media Lokal",
    };

    const first = await verifyAmbiguousNewsWithAI(sampleItem, undefined, {
      apiKey: "test-gemini-key",
      fetchFn: fetchMock,
    });
    expect(first.usedAi).toBe(true);
    expect(first.cached).toBe(false);
    expect(first.isActiveIndonesiaDisaster).toBe(false);
    expect(first.province).toBe("Daerah Istimewa Yogyakarta");
    expect(first.regency).toBe("Sleman");

    // Panggilan kedua untuk URL sama wajib hit cache (fetchMock tetap 1 kali!)
    const second = await verifyAmbiguousNewsWithAI(sampleItem, undefined, {
      apiKey: "test-gemini-key",
      fetchFn: fetchMock,
    });
    expect(second.cached).toBe(true);
    expect(second.isActiveIndonesiaDisaster).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("9. Menolak berita luar negeri yang negara asingnya muncul di deskripsi sebagai DITOLAK_LUAR_NEGERI dan menolak berita seremonial (simulasi/apel/pelatihan/sosialisasi) meski deskripsi menyebut skenario evakuasi", () => {
    const foreignInDesc = evaluateNewsRelevance({
      title: "Banjir Bandang Terjang Wilayah Utara, 120 Orang Tewas - ANTARA News Yogyakarta",
      description:
        "ANTARA News Yogyakarta — Banjir bandang melanda Provinsi Quang Ngai, Vietnam sejak kemarin malam.",
      sourceUrl: "https://jogja.antaranews.com/berita/banjir-bandang-utara",
      publisher: "ANTARA News Yogyakarta",
    });
    expect(foreignInDesc.accepted).toBe(false);
    expect(foreignInDesc.rejectCode).toBe("DITOLAK_LUAR_NEGERI");
    expect(foreignInDesc.geoMatched).toBeNull();

    const simulasiDenganSkenario = evaluateNewsRelevance({
      title: "Pemkot Yogya Gelar Simulasi EWS Banjir di Kali Code",
      description:
        "Dalam skenario pelatihan tersebut, warga dievakuasi dan tanggul digambarkan jebol.",
      publisher: "Harian Jogja",
    });
    expect(simulasiDenganSkenario.accepted).toBe(false);

    const sosialisasiDenganDampak = evaluateNewsRelevance({
      title: "BPBD Sleman Gelar Sosialisasi dan Pelatihan Kebencanaan di Pakem",
      description:
        "Materi mencakup penanganan rumah rusak dan warga mengungsi saat banjir lahar.",
      publisher: "ANTARA Yogyakarta",
    });
    expect(sosialisasiDenganDampak.accepted).toBe(false);
  });

  it("10. Mencegah homonim nama kecamatan antarprovinsi pada BMKG Nowcast CAP dan berita (MERAPI TIMUR Sumsel / BARON-TURI Jatim tidak membajak provinsi menjadi DIY)", () => {
    const nowcastXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>BMKG Nowcast</title>
    <item>
      <title>Hujan Lebat disertai Petir di Sumatera Selatan</title>
      <link>https://www.bmkg.go.id/alerts/nowcast/id/sumsel-test</link>
      <pubDate>${hoursAgoRfc2822(1)}</pubDate>
      <description>Berpotensi terjadi hujan lebat di Kabupaten Lahat: MERAPI TIMUR, MERAPI BARAT, Kabupaten Muara Enim.</description>
    </item>
    <item>
      <title>Hujan Lebat disertai Petir di Jawa Timur</title>
      <link>https://www.bmkg.go.id/alerts/nowcast/id/jatim-test</link>
      <pubDate>${hoursAgoRfc2822(1)}</pubDate>
      <description>Berpotensi terjadi hujan lebat di Nganjuk (BARON), Lamongan (TURI), Pasuruan (PURWOSARI, KRATON), Gresik (SEDAYU).</description>
    </item>
    <item>
      <title>Hujan Lebat disertai Petir di D.I. Yogyakarta</title>
      <link>https://www.bmkg.go.id/alerts/nowcast/id/diy-test</link>
      <pubDate>${hoursAgoRfc2822(1)}</pubDate>
      <description>Berpotensi terjadi hujan lebat di Kabupaten Sleman: Pakem, Turi, Cangkringan, Kabupaten Bantul.</description>
    </item>
  </channel>
</rss>`;

    const items = parseBmkgNowcastXml(nowcastXml);
    expect(items).toHaveLength(3);

    const sumsel = items.find((i) => /Sumatera Selatan/i.test(i.title))!;
    expect(sumsel.regionScope).toBe("NASIONAL");
    expect(sumsel.provinceName).toBe("Sumatra Selatan");
    expect(sumsel.kabupatenNames).not.toContain("Sleman");

    const jatim = items.find((i) => /Jawa Timur/i.test(i.title))!;
    expect(jatim.regionScope).toBe("NASIONAL");
    expect(jatim.provinceName).toBe("Jawa Timur");
    expect(jatim.kabupatenNames).not.toContain("Gunungkidul");
    expect(jatim.kabupatenNames).not.toContain("Sleman");

    const diy = items.find((i) => /D\.I\. Yogyakarta/i.test(i.title))!;
    expect(diy.regionScope).toBe("DIY");
    expect(diy.provinceName).toBe("Daerah Istimewa Yogyakarta");
    expect(diy.kabupatenNames).toContain("Sleman");

    // Berita Kecamatan Merapi Timur di Lahat Sumsel TIDAK BOLEH dipetakan ke Sleman DIY
    const merapiTimurGeo = geocodeCleanNewsText(
      "Banjir Bandang Terjang Kecamatan Merapi Timur Lahat, 40 Rumah Terendam",
      "Hujan deras memicu luapan sungai di Merapi Timur, Kabupaten Lahat.",
      "Media Lokal"
    );
    expect(merapiTimurGeo).not.toBeNull();
    expect(merapiTimurGeo?.region).toBe("NASIONAL");
    expect(merapiTimurGeo?.provinceName).toBe("Sumatra Selatan");
  });
});
