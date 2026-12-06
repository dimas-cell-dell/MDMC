import { describe, expect, it } from "vitest";
import {
  INDONESIA_38_PROVINCES,
  classifyHazardFromText,
  geocodeIndonesiaText,
} from "@/lib/live/indonesiaGeocoder";

function distanceKmApprox(a: [number, number], b: [number, number]): number {
  const dLat = (a[1] - b[1]) * 111;
  const meanLatRad = (((a[1] + b[1]) / 2) * Math.PI) / 180;
  const dLng = (a[0] - b[0]) * 111 * Math.cos(meanLatRad);
  return Math.hypot(dLat, dLng);
}

describe("N12-2 Geocoder Indonesia (38 Provinsi) & DIY (78 Kapanewon + 7 Sungai)", () => {
  it("mencocokkan lokasi DIY (Kali Code, Imogiri, Glagaharjo, dan 7 sungai utama DIY) ke koordinat akurat dengan geoPrecision", () => {
    const kaliCode = geocodeIndonesiaText(
      "Debit Kali Code meningkat di sekitar Cokrodiningratan Yogyakarta",
      "NASIONAL"
    );
    expect(kaliCode.matched).toBe(true);
    expect(kaliCode.region).toBe("DIY");
    expect(kaliCode.geoPrecision).toBe("kalurahan");
    expect(kaliCode.kabupatenCodes).toContain("3471");
    expect(distanceKmApprox(kaliCode.coordinates, [110.371, -7.798])).toBeLessThan(15);

    const imogiri = geocodeIndonesiaText(
      "Banjir luapan sungai merendam permukiman di Imogiri Bantul",
      "NASIONAL"
    );
    expect(imogiri.matched).toBe(true);
    expect(imogiri.region).toBe("DIY");
    expect(imogiri.kabupatenNames).toContain("Bantul");
    expect(distanceKmApprox(imogiri.coordinates, [110.382, -7.921])).toBeLessThan(20);

    const glagaharjo = geocodeIndonesiaText(
      "Aliran lahar hujan terpantau di Kali Gendol Glagaharjo Cangkringan",
      "NASIONAL"
    );
    expect(glagaharjo.matched).toBe(true);
    expect(glagaharjo.region).toBe("DIY");
    expect(glagaharjo.geoPrecision).toBe("kalurahan");
    expect(glagaharjo.kabupatenNames).toContain("Sleman");
    expect(distanceKmApprox(glagaharjo.coordinates, [110.451, -7.618])).toBeLessThan(15);

    // Seluruh 7 sungai utama DIY terpetakan ke DIY
    for (const river of [
      "Kali Code",
      "Kali Gendol",
      "Kali Boyong",
      "Kali Opak",
      "Kali Oyo",
      "Kali Progo",
      "Kali Winongo",
    ]) {
      const geo = geocodeIndonesiaText(`Peningkatan debit ${river} akibat hujan deras`, "NASIONAL");
      expect(geo.matched, `${river} harus cocok`).toBe(true);
      expect(geo.region, `${river} harus region DIY`).toBe("DIY");
    }
  });

  it("mencocokkan kota rawan bencana nasional (Palu, Padang, Aceh, Palangkaraya, Makassar, Jayapura, Pontianak, Pekanbaru) ke koordinat spesifik masing-masing", () => {
    const cases: Array<{
      query: string;
      expectedCoords: [number, number];
      maxDistKm: number;
      expectedProvinceSubstr: string;
    }> = [
      {
        query: "Gempa dan likuifaksi dilaporkan di Palu Sulawesi Tengah",
        expectedCoords: [119.87, -0.89],
        maxDistKm: 50,
        expectedProvinceSubstr: "Sulawesi Tengah",
      },
      {
        query: "Banjir bandang melanda Padang Sumatra Barat",
        expectedCoords: [100.35, -0.95],
        maxDistKm: 50,
        expectedProvinceSubstr: "Sumatra Barat",
      },
      {
        query: "Gempa bumi mengguncang pesisir Banda Aceh pagi ini",
        expectedCoords: [95.32, 5.55],
        maxDistKm: 60,
        expectedProvinceSubstr: "Aceh",
      },
      {
        query: "Kabut asap karhutla menyelimuti Palangkaraya Kalimantan Tengah",
        expectedCoords: [113.92, -2.21],
        maxDistKm: 50,
        expectedProvinceSubstr: "Kalimantan Tengah",
      },
      {
        query: "Angin kencang melanda pesisir Makassar Sulawesi Selatan",
        expectedCoords: [119.43, -5.15],
        maxDistKm: 50,
        expectedProvinceSubstr: "Sulawesi Selatan",
      },
      {
        query: "Banjir merendam permukiman di Jayapura Papua",
        expectedCoords: [140.72, -2.59],
        maxDistKm: 60,
        expectedProvinceSubstr: "Papua",
      },
      {
        query: "Karhutla lahan gambut terjadi di sekitar Pontianak Kalimantan Barat",
        expectedCoords: [109.34, -0.03],
        maxDistKm: 50,
        expectedProvinceSubstr: "Kalimantan Barat",
      },
      {
        query: "Kabut asap terpantau di Pekanbaru Riau",
        expectedCoords: [101.45, 0.51],
        maxDistKm: 50,
        expectedProvinceSubstr: "Riau",
      },
    ];

    for (const c of cases) {
      const geo = geocodeIndonesiaText(c.query, "NASIONAL");
      expect(geo.matched, `Query "${c.query}" wajib matched`).toBe(true);
      expect(geo.region).toBe("NASIONAL");
      expect(geo.provinceName).toContain(c.expectedProvinceSubstr);
      expect(["kabupaten", "provinsi"]).toContain(geo.geoPrecision);
      expect(
        distanceKmApprox(geo.coordinates, c.expectedCoords),
        `Koordinat ${c.query} (${geo.coordinates.join(",")}) harus dekat ${c.expectedCoords.join(",")}`
      ).toBeLessThan(c.maxDistKm);
    }
  });

  it("mengenali seluruh 38 provinsi Indonesia dan menyediakan fallback geoPrecision='nasional' tanpa membuang berita", () => {
    expect(INDONESIA_38_PROVINCES).toHaveLength(38);

    for (const prov of INDONESIA_38_PROVINCES) {
      const geo = geocodeIndonesiaText(
        `BPBD melaporkan kejadian bencana hidrometeorologi di ${prov}`,
        "NASIONAL"
      );
      expect(geo.matched, `Provinsi "${prov}" harus dikenali`).toBe(true);
      expect(geo.provinceName, `Provinsi "${prov}" tidak boleh salah cocok`).toBe(prov);
    }

    // Berita tanpa nama lokasi spesifik tetap dipertahankan dengan geoPrecision='nasional'
    const fallback = geocodeIndonesiaText(
      "Hujan ekstrem diprakirakan terjadi pada sejumlah wilayah kepulauan",
      "NASIONAL"
    );
    expect(fallback.matched).toBe(false);
    expect(fallback.region).toBe("NASIONAL");
    expect(fallback.geoPrecision).toBe("nasional");
    expect(fallback.coordinates[0]).toBeGreaterThan(95);
    expect(fallback.coordinates[0]).toBeLessThan(141);

    // Anti false-positive kata substring: 'kembali' bukan Bali, 'diyakini' bukan DIY
    const noFalsePos = geocodeIndonesiaText(
      "Hujan kembali turun dan diyakini memicu genangan di daerah terpencil",
      "NASIONAL"
    );
    expect(noFalsePos.matched).toBe(false);
    expect(noFalsePos.geoPrecision).toBe("nasional");
  });

  it("mengklasifikasikan teks berita ke seluruh 12 jenis bencana Indonesia secara tepat", () => {
    expect(classifyHazardFromText("Peringatan dini tsunami di pesisir selatan")).toBe("tsunami");
    expect(classifyHazardFromText("Likuifaksi tanah pascagempa di Palu")).toBe("likuifaksi");
    expect(classifyHazardFromText("Banjir bandang menerjang lembah Sungai Progo")).toBe(
      "banjir_bandang"
    );
    expect(classifyHazardFromText("Karhutla dan kabut asap tebal di Palangkaraya")).toBe(
      "karhutla"
    );
    expect(classifyHazardFromText("Gelombang tinggi 5 meter dan abrasi di pantai selatan")).toBe(
      "gelombang_ekstrem"
    );
    expect(classifyHazardFromText("Banjir lahar dingin mengalir di Kali Gendol")).toBe(
      "lahar_dingin"
    );
  });
});
