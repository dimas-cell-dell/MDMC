import { describe, expect, it, vi } from "vitest";
import {
  BLOCKED_DOMAINS,
  EVENT_VERBS,
  HARD_REJECT_ARCHIVE,
  HARD_REJECT_CEREMONIAL,
  HARD_REJECT_METAPHOR,
  HAZARD_SPECIFIC_CUES,
  IMPACT_CUES_CASUALTY,
  IMPACT_CUES_DAMAGE,
  IMPACT_CUES_EMERGENCY_OPS,
  RESOLUTION_CUES,
  SOFT_PENALTY_BUDGET,
  SOFT_PENALTY_POLICY,
  SOFT_PENALTY_POLITICS,
  isBlockedDomain,
  normalizeLexiconText,
} from "@/lib/live/newsFilterLexicon";
import {
  classifyAmbiguousNewsWithAI,
  evaluateNewsRelevance,
} from "@/lib/live/newsFilterEngine";
import { classifyHazardFromText } from "@/lib/live/indonesiaGeocoder";
import { parseGdacsRssXml } from "@/lib/live/humanitarianSource";

describe("N13-1 Kamus Saringan 2-Tingkat & Mesin Evaluasi Relevansi Berita", () => {
  it("memuat seluruh kategori kamus §2.1–§2.6 dengan normalisasi batas kata dan deteksi domain terblokir", () => {
    expect(HARD_REJECT_METAPHOR.length).toBeGreaterThanOrEqual(22);
    expect(HARD_REJECT_CEREMONIAL.length).toBeGreaterThanOrEqual(18);
    expect(HARD_REJECT_ARCHIVE.length).toBeGreaterThanOrEqual(15);
    expect(BLOCKED_DOMAINS).toEqual(
      expect.arrayContaining([
        "bpk.go.id",
        "ppid.",
        "tokopedia.com",
        "shopee.co.id",
        "blibli.com",
        "bolasport.com",
        "bola.net",
        "detik.com/sport",
        "kompas.com/bola",
      ])
    );
    expect(SOFT_PENALTY_BUDGET.length).toBeGreaterThanOrEqual(21);
    expect(SOFT_PENALTY_POLICY.length).toBeGreaterThanOrEqual(21);
    expect(SOFT_PENALTY_POLITICS.length).toBeGreaterThanOrEqual(13);
    expect(EVENT_VERBS.length).toBeGreaterThanOrEqual(35);
    expect(IMPACT_CUES_CASUALTY.length).toBeGreaterThanOrEqual(25);
    expect(IMPACT_CUES_DAMAGE.length).toBeGreaterThanOrEqual(22);
    expect(IMPACT_CUES_EMERGENCY_OPS.length).toBeGreaterThanOrEqual(9);
    expect(HAZARD_SPECIFIC_CUES.length).toBeGreaterThanOrEqual(50);
    expect(RESOLUTION_CUES.length).toBeGreaterThanOrEqual(15);

    expect(normalizeLexiconText("Gunakan Rp100 Juta!")).toBe("gunakan rp 100 juta");
    expect(isBlockedDomain("https://yogyakarta.bpk.go.id/atasi-kekeringan/")).toBe(
      "bpk.go.id"
    );
    expect(isBlockedDomain("https://ppid.jogjaprov.go.id/berita/123")).toBe("ppid.");
    expect(isBlockedDomain("https://sport.detik.com/sepakbola/1")).toBeNull();
    expect(isBlockedDomain("https://www.detik.com/sport/sepakbola/1")).toBe(
      "detik.com/sport"
    );
    expect(isBlockedDomain("https://www.kompas.com/bola/read/1")).toBe(
      "kompas.com/bola"
    );
    expect(isBlockedDomain("https://jogja.antaranews.com/berita/banjir")).toBeNull();
  });

  it("REGREKSI NYATA BPK Kulon Progo: menolak artikel kliping anggaran Rp100 juta dari bpk.go.id", () => {
    const res = evaluateNewsRelevance({
      title: "Atasi Kekeringan dan Karhutla, BPBD Kulon Progo Gunakan Rp100 Juta",
      description:
        "Dari Media · 11 November 2026 — BPBD Kabupaten Kulon Progo menyiapkan alokasi anggaran untuk antisipasi kekeringan dan karhutla.",
      sourceUrl:
        "https://yogyakarta.bpk.go.id/atasi-kekeringan-dan-karhutla-bpbd-kulon-progo-gunakan-rp100-juta/",
      publisher: "BPK Perwakilan DIY",
    });

    expect(res.accepted).toBe(false);
    expect(res.lifecycleSuggestion).toBe("DITOLAK_NON_KEJADIAN");
    expect(res.matchedBlockedDomains).toContain("bpk.go.id");
    expect(res.matchedHardRejects).toContain("dari media");
    expect(res.matchedSoftPenalties).toEqual(
      expect.arrayContaining(["gunakan rp", "rp", "juta"])
    );

    // Bahkan tanpa domain bpk.go.id atau rubrik Dari Media, berita anggaran tanpa event verb/impact cue tetap ditolak
    const resNoDomain = evaluateNewsRelevance({
      title: "Atasi Kekeringan dan Karhutla, BPBD Kulon Progo Gunakan Rp100 Juta",
      description:
        "Pemkab memperkirakan kebutuhan anggaran BTT APBD sebesar Rp100 juta.",
      sourceUrl: "https://media-lokal.example.id/berita/kulon-progo-anggaran",
      publisher: "Media Lokal",
    });
    expect(resNoDomain.accepted).toBe(false);
    expect(resNoDomain.lifecycleSuggestion).toBe("DITOLAK_NON_KEJADIAN");
    expect(resNoDomain.score).toBeLessThan(0);
  });

  it("menolak berita metafora non-bencana serta kegiatan simulasi, latihan, dan seremonial", () => {
    const promo = evaluateNewsRelevance({
      title: "Banjir promo 12.12 di Yogyakarta, pusat belanja ramai pengunjung",
      sourceUrl: "https://media.example.id/ekonomi/banjir-promo",
      publisher: "Media Ekonomi",
    });
    expect(promo.accepted).toBe(false);
    expect(promo.lifecycleSuggestion).toBe("DITOLAK_NON_KEJADIAN");
    expect(promo.matchedHardRejects).toContain("banjir promo");

    const politik = evaluateNewsRelevance({
      title: "Gempa politik jelang pilkada mengguncang koalisi partai di daerah",
      sourceUrl: "https://media.example.id/politik/gempa-politik",
      publisher: "Media Politik",
    });
    expect(politik.accepted).toBe(false);
    expect(politik.lifecycleSuggestion).toBe("DITOLAK_NON_KEJADIAN");
    expect(politik.matchedHardRejects).toContain("gempa politik");

    const seremonial = evaluateNewsRelevance({
      title: "BPBD Sleman gelar apel siaga dan simulasi bencana Merapi",
      description:
        "Ratusan peserta mengikuti gladi lapang dan pelatihan relawan menghadapi erupsi.",
      sourceUrl: "https://jogja.antaranews.com/berita/apel-siaga-merapi",
      publisher: "ANTARA Yogyakarta",
    });
    expect(seremonial.accepted).toBe(false);
    expect(seremonial.lifecycleSuggestion).toBe("DITOLAK_NON_KEJADIAN");
    expect(seremonial.matchedHardRejects).toEqual(
      expect.arrayContaining(["apel siaga", "simulasi bencana", "gladi lapang"])
    );

    // Aturan khusus 'destana': ditolak jika tidak ada Event Verb / Impact Cue, lolos jika ada aksi evakuasi nyata
    const destanaSeremonial = evaluateNewsRelevance({
      title: "Pemkab Sleman kukuhkan pengurus Destana Kalurahan Hargobinangun",
      sourceUrl: "https://jogja.antaranews.com/berita/destana-sleman",
      publisher: "ANTARA Yogyakarta",
    });
    expect(destanaSeremonial.accepted).toBe(false);
    expect(destanaSeremonial.matchedHardRejects).toContain("destana");

    const destanaOperasional = evaluateNewsRelevance({
      title:
        "Relawan Destana Glagaharjo evakuasi warga saat banjir lahar dingin meluncur di Kali Gendol",
      sourceUrl: "https://jogja.antaranews.com/berita/destana-evakuasi",
      publisher: "ANTARA Yogyakarta",
    });
    expect(destanaOperasional.accepted).toBe(true);
    expect(destanaOperasional.matchedHardRejects).not.toContain("destana");
  });

  it("meloloskan berita bencana nyata dengan skor tinggi dan tetap meloloskan bencana nyata yang menyebut nominal dana bantuan", () => {
    const banjirNyata = evaluateNewsRelevance({
      title:
        "Banjir melanda 5 kalurahan di Bantul, 420 warga mengungsi dan jembatan putus",
      description:
        "Luapan Kali Opak merendam permukiman setinggi pinggang; posko darurat telah didirikan.",
      sourceUrl: "https://jogja.antaranews.com/berita/banjir-bantul-nyata",
      publisher: "ANTARA Yogyakarta",
    });

    expect(banjirNyata.accepted).toBe(true);
    expect(banjirNyata.lifecycleSuggestion).toBe("AKTIF_TERKONFIRMASI");
    expect(banjirNyata.score).toBeGreaterThanOrEqual(9);
    expect(banjirNyata.matchedEventVerbs).toEqual(
      expect.arrayContaining(["melanda", "merendam"])
    );
    expect(banjirNyata.matchedImpactCues).toEqual(
      expect.arrayContaining(["mengungsi", "jembatan putus"])
    );
    expect(banjirNyata.hasResolutionSignal).toBe(false);

    const longsorDenganDana = evaluateNewsRelevance({
      title:
        "Longsor menerjang Samigaluh, 12 rumah rusak berat; Pemkab salurkan dana Rp50 juta",
      sourceUrl: "https://www.cnnindonesia.com/nasional/longsor-samigaluh",
      publisher: "CNN Indonesia",
    });

    expect(longsorDenganDana.accepted).toBe(true);
    expect(longsorDenganDana.lifecycleSuggestion).toBe("AKTIF_TERKONFIRMASI");
    expect(longsorDenganDana.matchedSoftPenalties).toEqual(
      expect.arrayContaining(["rp", "juta"])
    );
    expect(longsorDenganDana.matchedEventVerbs).toEqual(
      expect.arrayContaining(["menerjang"])
    );
    expect(longsorDenganDana.matchedEventVerbs).not.toContain("longsor");
    expect(longsorDenganDana.matchedImpactCues).toEqual(
      expect.arrayContaining(["rumah rusak", "rusak berat"])
    );
    expect(longsorDenganDana.score).toBeGreaterThanOrEqual(2);

    // Pastikan batas kata tidak memicu false match 'rp' pada kata seperti 'terputus' atau 'terpantau'
    const batasKata = evaluateNewsRelevance({
      title: "Jalan terputus akibat tebing longsor terpantau di Kulon Progo",
      publisher: "ANTARA Yogyakarta",
    });
    expect(batasKata.accepted).toBe(true);
    expect(batasKata.matchedSoftPenalties).not.toContain("rp");
    expect(batasKata.matchedImpactCues).toContain("jalan terputus");

    // Hazard-Specific Cue + Operasi Darurat tanpa Event Verb tetap diterima
    const hazardDanDarurat = evaluateNewsRelevance({
      title: "Kolom abu Merapi terpantau 800 meter, status awas dan posko darurat aktif",
      publisher: "ANTARA Yogyakarta",
    });
    expect(hazardDanDarurat.accepted).toBe(true);
    expect(hazardDanDarurat.matchedHazardCues).toEqual(
      expect.arrayContaining(["kolom abu", "status awas"])
    );
    expect(hazardDanDarurat.matchedEmergencyOpsCues).toContain("posko darurat");
  });

  it("mendeteksi Resolution Cues pada berita penutupan dan menandai hasResolutionSignal === true", () => {
    const surut = evaluateNewsRelevance({
      title:
        "Banjir di Imogiri sudah surut, pengungsi kembali ke rumah masing-masing",
      description: "Akses jalan kembali normal dan kondisi kembali kondusif.",
      sourceUrl: "https://jogja.antaranews.com/berita/banjir-imogiri-surut",
      publisher: "ANTARA Yogyakarta",
    });

    expect(surut.hasResolutionSignal).toBe(true);
    expect(surut.matchedResolutionCues).toEqual(
      expect.arrayContaining([
        "sudah surut",
        "pengungsi kembali ke rumah",
        "kembali ke rumah masing-masing",
      ])
    );
    expect(surut.lifecycleSuggestion).toBe("SELESAI_ARSIP");

    // Jika ada sinyal eskalasi baru yang membatalkan surut, hasResolutionSignal tidak aktif
    const eskalasiUlang = evaluateNewsRelevance({
      title:
        "Sempat sudah surut, banjir susulan kembali meluap dan merendam 3 dusun di Imogiri",
      sourceUrl: "https://jogja.antaranews.com/berita/banjir-imogiri-meluap-lagi",
      publisher: "ANTARA Yogyakarta",
    });
    expect(eskalasiUlang.hasEscalationSignal).toBe(true);
    expect(eskalasiUlang.hasResolutionSignal).toBe(false);
    expect(eskalasiUlang.accepted).toBe(true);
  });

  it("mendukung pengecualian sensor resmi BMKG/USGS dan fallback deterministik penuh pada classifyAmbiguousNewsWithAI saat luring", async () => {
    const bmkgOfficial = evaluateNewsRelevance({
      title: "Gempa M5.1 BaratDaya Bantul",
      sourceType: "BMKG",
      publisher: "BMKG TEWS (Resmi)",
    });
    expect(bmkgOfficial.accepted).toBe(true);

    // Fallback deterministik luring ketika GEMINI_API_KEY tidak tersedia
    // (berita imbauan tanpa kejadian aktual ditolak fail-closed -> NON_KEJADIAN)
    const offlineWarning = await classifyAmbiguousNewsWithAI(
      {
        title: "Peringatan dini potensi banjir kiriman di Bantul, posko darurat siaga",
        description: "BPBD mengeluarkan imbauan kewaspadaan warga bantaran sungai.",
        publisher: "ANTARA Yogyakarta",
      },
      undefined,
      { apiKey: "" }
    );
    expect(offlineWarning.usedAi).toBe(false);
    expect(offlineWarning.mode).toBe("offline_deterministic_fallback");
    expect(offlineWarning.category).toBe("NON_KEJADIAN");

    // Zona abu-abu (score 1..3) dengan GEMINI_API_KEY mock: memanggil API lalu fallback aman saat jaringan gagal
    const ambiguousItem = {
      title: "Banjir kiriman meluap di sungai, pemda bahas anggaran tanggul",
      publisher: "Media Daerah",
    };
    const ambEval = evaluateNewsRelevance(ambiguousItem);
    expect(ambEval.score).toBe(2);
    expect(ambEval.isAmbiguousZone).toBe(true);

    const failingFetch = vi.fn(async () => {
      throw new Error("Network offline");
    });
    const fallbackOnError = await classifyAmbiguousNewsWithAI(
      ambiguousItem,
      ambEval,
      { apiKey: "fake-key-for-test", fetchFn: failingFetch }
    );
    expect(failingFetch).toHaveBeenCalledTimes(1);
    expect(fallbackOnError.usedAi).toBe(false);
    expect(fallbackOnError.mode).toBe("offline_deterministic_fallback");
    expect(fallbackOnError.category).toBe("KEJADIAN_AKTIF");

    // Jalur sukses Gemini mock pada zona abu-abu
    const okFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: "PERINGATAN_DINI" }] } },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const aiClassified = await classifyAmbiguousNewsWithAI(
      ambiguousItem,
      ambEval,
      { apiKey: "fake-key-for-test", fetchFn: okFetch }
    );
    expect(okFetch).toHaveBeenCalledTimes(1);
    expect(aiClassified.usedAi).toBe(true);
    expect(aiClassified.mode).toBe("gemini");
    expect(aiClassified.category).toBe("PERINGATAN_DINI");
  });

  it("REGREKSI NYATA: menolak berita pencegahan/penanaman pohon ('Cegah Longsor, Tanam 6.260 Pohon'), instruksi kesiapsiagaan, donasi, kerusuhan sosial, bencana luar negeri, serta negasi tsunami & GDACS negara tetangga", () => {
    // 1. Kasus nyata dari screenshot pengguna: DLH Kulon Progo Tanam 6.260 Pohon
    const tanamPohon = evaluateNewsRelevance({
      title:
        "Cegah Longsor, DLH Kulon Progo Tanam 6.260 Pohon di Dua Kalurahan sejak Awal November",
      description:
        "DLH Kulon Progo melakukan penanaman ribuan bibit pohon untuk mencegah tanah longsor di kawasan perbukitan.",
      sourceUrl: "https://radarjogja.jawapos.com/kulon-progo/cegah-longsor-tanam-pohon",
      publisher: "Radar Jogja",
    });
    expect(tanamPohon.accepted).toBe(false);
    expect(tanamPohon.lifecycleSuggestion).toBe("DITOLAK_NON_KEJADIAN");

    // 2. Instruksi kesiapsiagaan / imbauan siaga tanpa kejadian aktif
    const siagaBupati = evaluateNewsRelevance({
      title: "Bantul Siaga Banjir dan Longsor, Ini Enam Instruksi Bupati",
      publisher: "Harian Jogja",
    });
    expect(siagaBupati.accepted).toBe(false);
    expect(siagaBupati.lifecycleSuggestion).toBe("DITOLAK_NON_KEJADIAN");

    const mendagri = evaluateNewsRelevance({
      title: "Mendagri minta pemda siaga hadapi banjir dan longsor",
      publisher: "ANTARA Yogyakarta",
    });
    expect(mendagri.accepted).toBe(false);

    // 3. Penyerahan donasi / bantuan sosial pascabencana (bukan kejadian bencana baru)
    const donasiKarangTaruna = evaluateNewsRelevance({
      title:
        "Karang Taruna Kabupaten Sleman Serahkan Donasi untuk Korban Gempa Bumi Cianjur dan Tanah Longsor Gunungkidul",
      publisher: "ANTARA Yogyakarta",
    });
    expect(donasiKarangTaruna.accepted).toBe(false);

    const bantuanUpn = evaluateNewsRelevance({
      title:
        "UTU Salurkan Bantuan UPN Veteran Yogyakarta untuk Korban Banjir dan Longsor di Bener Meriah",
      publisher: "ANTARA Yogyakarta",
    });
    expect(bantuanUpn.accepted).toBe(false);

    // 4. Kerusuhan sosial (bukan 12 jenis bencana alam)
    const kerusuhanSorong = evaluateNewsRelevance({
      title: "Pemkot Sorong Tetapkan Status Tanggap Darurat Pascakerusuhan",
      description: "Pengungsi kerusuhan ditempatkan di beberapa titik aman.",
      publisher: "CNN Indonesia",
    });
    expect(kerusuhanSorong.accepted).toBe(false);

    const kerusuhanWamena = evaluateNewsRelevance({
      title: "Kerusuhan Papua, 8 Ribu Jiwa Terpaksa Mengungsi di Wamena",
      publisher: "CNN Indonesia",
    });
    expect(kerusuhanWamena.accepted).toBe(false);

    // 5. Bencana luar negeri (Nepal, Vietnam) di luar cakupan Indonesia/DIY
    const nepal = evaluateNewsRelevance({
      title: "3.915 orang dinyatakan tewas akibat banjir bandang Nepal",
      description: "ANTARA Yogyakarta — Banjir bandang di Nepal.",
      publisher: "ANTARA Yogyakarta",
    });
    expect(nepal.accepted).toBe(false);

    const vietnam = evaluateNewsRelevance({
      title: "Vietnam tetapkan status darurat bencana di Provinsi Quang Ngai",
      description: "Tanah longsor dan banjir di Vietnam tengah.",
      publisher: "ANTARA News",
    });
    expect(vietnam.accepted).toBe(false);

    // 6. Negasi "Tidak Berpotensi Tsunami" harus diklasifikasi sebagai "gempa", bukan "tsunami"
    expect(
      classifyHazardFromText(
        "Gempabumi Tektonik M=5.1 Guncang Samudra Hindia Selatan Yogyakarta Tidak Berpotensi Tsunami"
      )
    ).toBe("gempa");
    expect(
      classifyHazardFromText("Peringatan dini tsunami akibat gempa M7.8 selatan Jawa")
    ).toBe("tsunami");

    // 7. GDACS tidak boleh meloloskan Malaysia atau Papua New Guinea sebagai bencana Indonesia
    const gdacsXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:gdacs="http://www.gdacs.org" xmlns:georss="http://www.georss.org/georss">
  <channel>
    <item>
      <title>Green forest fire notification in Papua New Guinea</title>
      <gdacs:country>Papua New Guinea</gdacs:country>
      <georss:point>-5.5 143.5</georss:point>
    </item>
    <item>
      <title>Green flood alert in Malaysia</title>
      <gdacs:country>Malaysia</gdacs:country>
      <georss:point>3.1 101.7</georss:point>
    </item>
    <item>
      <title>Orange flood alert in Indonesia</title>
      <gdacs:country>Indonesia</gdacs:country>
      <georss:point>-7.8 110.36</georss:point>
    </item>
  </channel>
</rss>`;
    const parsedGdacs = parseGdacsRssXml(gdacsXml);
    expect(parsedGdacs).toHaveLength(1);
    expect(parsedGdacs[0].title).toContain("Indonesia");
  });
});
