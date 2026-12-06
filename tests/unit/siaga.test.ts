import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetGlobalDbForTests } from "@/db";
import {
  BMKG_SIAGA_COLORS,
  computeContrastRatio,
  evaluateDiySiagaAt,
  evaluateSiaga,
  type SiagaLevel,
} from "@/lib/engines/siaga";
import { GET as siagaGet, POST as siagaPost } from "@/app/api/v1/siaga/route";
import { POST as officialStatusPost } from "@/app/api/v1/siaga/official-status/route";

describe("S-05 Tingkat Siaga BMKG (siaga.ts)", () => {
  it("memuat tepat 4 kode warna RGB Perban BMKG No. 9/2022 Ps. 8-11 dengan kontras teks gelap >= 4.5:1 pada kuning dan oranye", () => {
    expect(BMKG_SIAGA_COLORS.normal.rgb).toBe("rgb(102, 255, 51)");
    expect(BMKG_SIAGA_COLORS.waspada.rgb).toBe("rgb(255, 255, 0)");
    expect(BMKG_SIAGA_COLORS.siaga.rgb).toBe("rgb(255, 192, 0)");
    expect(BMKG_SIAGA_COLORS.awas.rgb).toBe("rgb(255, 0, 0)");

    // Kontras teks di atas kuning (waspada) dan oranye (siaga) wajib gelap >= 4.5:1 (AGENTS.md §4.9)
    const yellowContrast = computeContrastRatio(
      BMKG_SIAGA_COLORS.waspada.rgb,
      BMKG_SIAGA_COLORS.waspada.textColor
    );
    const orangeContrast = computeContrastRatio(
      BMKG_SIAGA_COLORS.siaga.rgb,
      BMKG_SIAGA_COLORS.siaga.textColor
    );
    const greenContrast = computeContrastRatio(
      BMKG_SIAGA_COLORS.normal.rgb,
      BMKG_SIAGA_COLORS.normal.textColor
    );

    expect(yellowContrast).toBeGreaterThanOrEqual(4.5);
    expect(orangeContrast).toBeGreaterThanOrEqual(4.5);
    expect(greenContrast).toBeGreaterThanOrEqual(4.5);
  });

  it("mengklasifikasikan ambang hujan 44 mm/jam = siaga, >= 20 mm/jam = waspada, peluang >= 0.8 = awas, dan status gunung manual Level III = siaga", () => {
    // Hujan 44 mm/jam (puncak lereng Merapi 07:30) -> siaga (oranye)
    const rain44 = evaluateSiaga({
      kabupaten: "Sleman",
      rainfallMmPerHour: 44,
      probability6h: 0.2,
      isSlopeCorridor: true,
    });
    expect(rain44.level).toBe("siaga");
    expect(rain44.color.rgb).toBe("rgb(255, 192, 0)");
    expect(rain44.internalLabel).toBe("Internal MDMC (usulan)");
    expect(rain44.officialStatus).toBeNull();
    expect(rain44.recommendations.length).toBeGreaterThan(0);
    expect(rain44.sourceRefs.join(" ")).toContain("PDB2019");

    // Waspada via hujan >= 20 mm/jam
    const waspadaRain = evaluateSiaga({
      kabupaten: "Bantul",
      rainfallMmPerHour: 22,
      probability6h: 0.1,
    });
    expect(waspadaRain.level).toBe("waspada");
    expect(waspadaRain.color.rgb).toBe("rgb(255, 255, 0)");
    expect(waspadaRain.officialStatus).toBeNull();

    // Waspada via peluang 6 jam >= 0.3
    const waspadaProb = evaluateSiaga({
      kabupaten: "Bantul",
      rainfallMmPerHour: 5,
      probability6h: 0.3,
    });
    expect(waspadaProb.level).toBe("waspada");

    // Siaga via peluang >= 0.5
    const siagaProb = evaluateSiaga({
      kabupaten: "Sleman",
      rainfallMmPerHour: 10,
      probability6h: 0.5,
    });
    expect(siagaProb.level).toBe("siaga");

    // Siaga via status gunung input manusia >= Level III
    const siagaVolcano = evaluateSiaga({
      kabupaten: "Sleman",
      rainfallMmPerHour: 4,
      probability6h: 0.1,
      volcanoStatusManual: 3,
    });
    expect(siagaVolcano.level).toBe("siaga");
    expect(siagaVolcano.officialStatus).toBeNull();

    // Awas via peluang >= 0.8
    const awasProb = evaluateSiaga({
      kabupaten: "Sleman",
      rainfallMmPerHour: 15,
      probability6h: 0.8,
    });
    expect(awasProb.level).toBe("awas");
    expect(awasProb.color.rgb).toBe("rgb(255, 0, 0)");
    expect(awasProb.officialStatus).toBeNull();

    // Awas via ambang terlampaui
    const awasExceeded = evaluateSiaga({
      kabupaten: "Sleman",
      rainfallMmPerHour: 25,
      probability6h: 0.4,
      thresholdExceeded: true,
    });
    expect(awasExceeded.level).toBe("awas");
    expect(awasExceeded.officialStatus).toBeNull();

    // Normal ketika di bawah seluruh ambang
    const normal = evaluateSiaga({
      kabupaten: "Gunungkidul",
      rainfallMmPerHour: 6,
      probability6h: 0.1,
    });
    expect(normal.level).toBe("normal");
    expect(normal.color.rgb).toBe("rgb(102, 255, 51)");
    expect(normal.officialStatus).toBeNull();
  });

  it("menjamin officialStatus TIDAK PERNAH diisi oleh mesin pada seluruh tingkat Siaga & seluruh 5 kabupaten DIY", () => {
    const levels: SiagaLevel[] = ["normal", "waspada", "siaga", "awas"];
    const inputs = [
      { kabupaten: "Gunungkidul", rainfallMmPerHour: 5, probability6h: 0.1 },
      { kabupaten: "Bantul", rainfallMmPerHour: 25, probability6h: 0.35 },
      { kabupaten: "Sleman", rainfallMmPerHour: 44, probability6h: 0.68, volcanoStatusManual: 3 as const },
      { kabupaten: "Sleman", rainfallMmPerHour: 85, probability6h: 0.9, volcanoStatusManual: 4 as const, thresholdExceeded: true },
    ];

    inputs.forEach((inp, idx) => {
      const res = evaluateSiaga(inp);
      expect(res.level).toBe(levels[idx]);
      expect(res.officialStatus).toBeNull();
      expect(res.internalLabel).toBe("Internal MDMC (usulan)");
      expect(res.dataStatus).toBe("SIMULASI");
      expect(res.riskIndex).toBeGreaterThanOrEqual(0);
      expect(res.riskIndex).toBeLessThanOrEqual(100);
      expect(res.triggeredRules.length).toBeGreaterThan(0);
    });

    // Evaluasi 5 kabupaten DIY pada 05:45 (Bab 2): Sleman Siaga, Bantul Waspada, seluruh officialStatus === null
    const diy0545 = evaluateDiySiagaAt("05:45", 2026);
    expect(diy0545.items).toHaveLength(5);
    const sleman = diy0545.items.find((i) => i.kabupaten === "Sleman")!;
    const bantul = diy0545.items.find((i) => i.kabupaten === "Bantul")!;
    expect(sleman.level).toBe("siaga");
    expect(sleman.color.rgb).toBe("rgb(255, 192, 0)");
    expect(bantul.level).toBe("waspada");
    expect(bantul.color.rgb).toBe("rgb(255, 255, 0)");
    expect(diy0545.items.every((i) => i.officialStatus === null)).toBe(true);
    expect(diy0545.items.every((i) => i.internalLabel === "Internal MDMC (usulan)")).toBe(true);

    // Deterministik: 2x pemanggilan identik
    const diy0545Again = evaluateDiySiagaAt("05:45", 2026);
    expect(diy0545Again).toEqual(diy0545);
  });

  it("endpoint GET & POST /api/v1/siaga berjalan deterministik dan menjaga officialStatus terpisah", async () => {
    const prevDbUrl = process.env.MDIS_DB_URL;
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();

    try {
      const getRes = await siagaGet(
        new NextRequest("http://127.0.0.1:3000/api/v1/siaga?at=05:45")
      );
      expect(getRes.status).toBe(200);
      const getBody = (await getRes.json()) as {
        ok: boolean;
        internalLabel: string;
        items: Array<{
          kabupaten: string;
          level: string;
          officialStatus: null;
          color: { rgb: string };
        }>;
      };
      expect(getBody.ok).toBe(true);
      expect(getBody.internalLabel).toBe("Internal MDMC (usulan)");
      expect(getBody.items).toHaveLength(5);
      expect(getBody.items.every((i) => i.officialStatus === null)).toBe(true);

      const postRes = await siagaPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/siaga", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            kabupaten: "Sleman",
            rainfallMmPerHour: 44,
            probability6h: 0.4,
            isSlopeCorridor: true,
          }),
        })
      );
      expect(postRes.status).toBe(200);
      const postBody = (await postRes.json()) as {
        ok: boolean;
        assessment: {
          level: string;
          officialStatus: null;
          color: { rgb: string };
        };
      };
      expect(postBody.ok).toBe(true);
      expect(postBody.assessment.level).toBe("siaga");
      expect(postBody.assessment.color.rgb).toBe("rgb(255, 192, 0)");
      expect(postBody.assessment.officialStatus).toBeNull();

      // Input manual manusia untuk Status Resmi tersimpan di kolom terpisah,
      // sementara officialStatus pada hasil mesin tetap null
      const manualRes = await officialStatusPost(
        new NextRequest("http://127.0.0.1:3000/api/v1/siaga/official-status", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-mdis-role": "operator_diy",
          },
          body: JSON.stringify({
            kabupaten: "Sleman",
            agency: "PVMBG",
            statusText: "Level III (Siaga) Gunung Merapi — input manual operator",
          }),
        })
      );
      expect(manualRes.status).toBe(200);

      const afterManualGet = await siagaGet(
        new NextRequest("http://127.0.0.1:3000/api/v1/siaga?at=05:45")
      );
      const afterManualBody = (await afterManualGet.json()) as {
        items: Array<{ kabupaten: string; officialStatus: null }>;
        manualOfficialStatuses: Record<string, { agency: string; statusText: string }>;
      };
      // Mesin tetap tidak mengisi officialStatus; kolom manual terpisah memuat catatan manusia
      expect(afterManualBody.items.every((i) => i.officialStatus === null)).toBe(true);
      expect(afterManualBody.manualOfficialStatuses.Sleman?.agency).toBe("PVMBG");
    } finally {
      await resetGlobalDbForTests();
      if (prevDbUrl === undefined) {
        delete process.env.MDIS_DB_URL;
      } else {
        process.env.MDIS_DB_URL = prevDbUrl;
      }
    }
  });
});
