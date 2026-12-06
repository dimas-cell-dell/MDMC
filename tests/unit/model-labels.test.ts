import { describe, expect, it } from "vitest";
import { computeLaharZone, LAHAR_MODEL_ID } from "@/lib/engines/lahar";
import { computeOpakFloodZone, FLOOD_MODEL_ID } from "@/lib/engines/flood";
import {
  computeScenarioBantulImpact,
  computeScenarioSlemanImpact,
  TIMELINE,
} from "@/lib/world/scenario";
import { IMPACT_MODEL_ID } from "@/lib/engines/impact";

describe("S-03 Kejujuran Label Model Bahaya Konseptual (model-labels)", () => {
  it("model lahar membawa mdis-lahar-0.1, probability_validated=false, SIMULASI, dan officialStatus=null", () => {
    const lahar = computeLaharZone({ seed: 2026, rainfallMmPerHour: 44 });

    expect(LAHAR_MODEL_ID).toBe("mdis-lahar-0.1");
    expect(lahar.modelName).toBe("mdis-lahar-0.1");
    expect(lahar.conceptualModel).toBe(true);
    expect(lahar.probability_validated).toBe(false);
    expect(lahar.dataStatus).toBe("SIMULASI");
    expect(lahar.officialStatus).toBeNull();
    expect(lahar.modelDisclaimer.toLowerCase()).toContain("konseptual");
    expect(lahar.modelDisclaimer.toLowerCase()).toContain("bukan");
  });

  it("model banjir Opak membawa ID konseptual, probability_validated=false, SIMULASI, dan officialStatus=null", () => {
    const flood = computeOpakFloodZone({ seed: 2026, rainfallMmPerHour: 41 });

    expect(FLOOD_MODEL_ID).toBe("mdis-flood-opak-0.1");
    expect(flood.modelName).toBe("mdis-flood-opak-0.1");
    expect(flood.conceptualModel).toBe(true);
    expect(flood.probability_validated).toBe(false);
    expect(flood.dataStatus).toBe("SIMULASI");
    expect(flood.officialStatus).toBeNull();
    expect(flood.modelDisclaimer.toLowerCase()).toContain("konseptual");
  });

  it("keluaran mesin dampak Sleman & Bantul selalu berlabel SIMULASI, konseptual, dan tidak mengisi status resmi", () => {
    const sleman = computeScenarioSlemanImpact(2026);
    const bantul = computeScenarioBantulImpact(2026);

    for (const imp of [sleman, bantul]) {
      expect(imp.modelName).toBe(IMPACT_MODEL_ID);
      expect(imp.conceptualModel).toBe(true);
      expect(imp.probability_validated).toBe(false);
      expect(imp.dataStatus).toBe("SIMULASI");
      expect(imp.officialStatus).toBeNull();
      expect(imp.affectedRange.uncertaintyPct).toBeGreaterThan(0);
      for (const row of imp.kalurahanDetails) {
        expect(row.dataStatus).toBe("SIMULASI");
      }
    }
  });

  it("seluruh 17 beat pada TIMELINE menandai dataStatus=SIMULASI dan beat lahar menyertakan probability_validated=false", () => {
    for (const beat of TIMELINE) {
      const payload = beat.buildPayload(2026);
      expect(payload.dataStatus).toBe("SIMULASI");
      if ("officialStatus" in payload) {
        expect(payload.officialStatus).toBeNull();
      }
    }

    const laharBeat = TIMELINE.find((b) => b.beat === "lahar.flow");
    expect(laharBeat).toBeDefined();
    const laharPayload = laharBeat!.buildPayload(2026);
    expect(laharPayload.modelName).toBe("mdis-lahar-0.1");
    expect(laharPayload.probability_validated).toBe(false);
  });
});
