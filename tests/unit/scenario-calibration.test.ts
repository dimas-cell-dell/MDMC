import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbConnection } from "@/db";
import { seedDatabase } from "@/db/seed";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { getChapterFacts } from "@/lib/world/facts";
import { computeFingerprint } from "@/lib/world/fingerprint";
import {
  TIMELINE,
  computeScenarioBantulImpact,
  computeScenarioSlemanImpact,
  getRainfallStateAt,
} from "@/lib/world/scenario";
import { computeLaharZone } from "@/lib/engines/lahar";
import { computeOpakFloodZone } from "@/lib/engines/flood";
import { combineImpacts, estimatePolygonImpact } from "@/lib/engines/impact";

describe("S-03 Kalibrasi Skenario 7 Desember 2026 (17 Beat, Lahar Sleman 09:00, Banjir Opak Bantul 13:30)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("TIMELINE memuat tepat 17 beat terurut kronologis dari 05:30 hingga 21:30", () => {
    expect(TIMELINE).toHaveLength(17);
    const beatNames = TIMELINE.map((b) => b.beat);
    expect(beatNames).toEqual([
      "rain.cell",
      "siaga.recompute",
      "coord.prompt",
      "instruksi.prompt",
      "ack.check",
      "lahar.flow",
      "field.report",
      "asesmen.ready",
      "impact.sleman",
      "kelas.c.eval",
      "hoax.detected",
      "flood.opak",
      "kelas.b.eval",
      "donasi.received",
      "umpanbalik.received",
      "rapat.daily",
      "quake.m59",
    ]);

    // Kurva hujan Merapi memuncak 44 mm/jam pada 07:30 dan meluas ke DAS Opak 10:00-14:00
    const merapiPeak = getRainfallStateAt("07:30", 2026);
    expect(merapiPeak.merapiMmPerHour).toBe(44);
    const opakMidday = getRainfallStateAt("12:30", 2026);
    expect(opakMidday.opakMmPerHour).toBeGreaterThanOrEqual(35);
  });

  it("kalibrasi Sleman 09:00 (Lahar Kali Gendol & Kali Boyong) masuk seluruh rentang target MASTER-PROMPT §3.3", () => {
    const lahar = computeLaharZone({ seed: 2026, rainfallMmPerHour: 44 });
    expect(lahar.rivers).toEqual(["Kali Gendol", "Kali Boyong"]);
    expect(lahar.bufferUpstreamMeters).toBe(150);
    expect(lahar.bufferDownstreamMeters).toBe(300);
    expect(lahar.polygon.geometry.type === "Polygon" || lahar.polygon.geometry.type === "MultiPolygon").toBe(true);

    const impact = computeScenarioSlemanImpact(2026);
    expect(impact.kabupatenList).toEqual(["Sleman"]);
    expect(impact.hazardType).toBe("lahar_dingin");

    // Target Sleman 09:00: 3-6 kalurahan, 1.500-4.000 terdampak, 400-1.200 pengungsi, 1,5-5 km2
    expect(impact.kalurahanCount).toBeGreaterThanOrEqual(3);
    expect(impact.kalurahanCount).toBeLessThanOrEqual(6);
    expect(impact.affectedPeople).toBeGreaterThanOrEqual(1500);
    expect(impact.affectedPeople).toBeLessThanOrEqual(4000);
    expect(impact.displacedPeople).toBeGreaterThanOrEqual(400);
    expect(impact.displacedPeople).toBeLessThanOrEqual(1200);
    expect(impact.areaKm2).toBeGreaterThanOrEqual(1.5);
    expect(impact.areaKm2).toBeLessThanOrEqual(5.0);

    // Rentang ketidakpastian valid (low < estimate < high)
    expect(impact.affectedRange.low).toBeLessThan(impact.affectedRange.estimate);
    expect(impact.affectedRange.high).toBeGreaterThan(impact.affectedRange.estimate);
    expect(impact.displacedRange.low).toBeLessThan(impact.displacedRange.estimate);
    expect(impact.displacedRange.high).toBeGreaterThan(impact.displacedRange.estimate);
    expect(impact.vulnerable.totalRentan).toBeGreaterThan(0);
  });

  it("kalibrasi tambahan Bantul 13:30 (Banjir Kali Opak & Oyo) masuk seluruh rentang target MASTER-PROMPT §3.3", () => {
    const flood = computeOpakFloodZone({ seed: 2026, rainfallMmPerHour: 41 });
    expect(flood.rivers).toEqual(["Kali Opak", "Kali Oyo"]);
    expect(flood.targetKapanewon).toEqual(
      expect.arrayContaining(["Pundong", "Imogiri", "Kretek"])
    );

    const bantulImpact = computeScenarioBantulImpact(2026);
    expect(bantulImpact.kabupatenList).toEqual(["Bantul"]);
    expect(bantulImpact.hazardType).toBe("banjir");

    // Target tambahan Bantul 13:30: 4-8 kalurahan, 5.000-9.000 terdampak, 800-1.600 pengungsi
    expect(bantulImpact.kalurahanCount).toBeGreaterThanOrEqual(4);
    expect(bantulImpact.kalurahanCount).toBeLessThanOrEqual(8);
    expect(bantulImpact.affectedPeople).toBeGreaterThanOrEqual(5000);
    expect(bantulImpact.affectedPeople).toBeLessThanOrEqual(9000);
    expect(bantulImpact.displacedPeople).toBeGreaterThanOrEqual(800);
    expect(bantulImpact.displacedPeople).toBeLessThanOrEqual(1600);

    // Gabungan Sleman + Bantul mencakup 2 kabupaten
    const slemanImpact = computeScenarioSlemanImpact(2026);
    const combined = combineImpacts([slemanImpact, bantulImpact]);
    expect(combined.kabupatenList).toEqual(["Sleman", "Bantul"]);
    expect(combined.affectedPeople).toBe(
      slemanImpact.affectedPeople + bantulImpact.affectedPeople
    );
    expect(combined.displacedPeople).toBe(
      slemanImpact.displacedPeople + bantulImpact.displacedPeople
    );
  });

  it("angka dunia simulasi pada 09:00 dan 13:30 identik dengan keluaran mesin dampak (Single Source of Truth)", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "09:00");
    const bab8 = await getChapterFacts(conn.db, 8);
    const expectedSleman = computeScenarioSlemanImpact(2026);

    expect(bab8.done).toBe(true);
    expect(bab8.facts["impact.computed.kalurahanCount"]).toBe(expectedSleman.kalurahanCount);
    expect(bab8.facts["impact.computed.affectedPeople"]).toBe(expectedSleman.affectedPeople);
    expect(bab8.facts["impact.computed.displacedPeople"]).toBe(expectedSleman.displacedPeople);
    expect(bab8.facts["impact.computed.areaKm2"]).toBe(expectedSleman.areaKm2);

    await advanceTo(conn.db, "13:30");
    const bab14 = await getChapterFacts(conn.db, 14);
    const expectedBantul = computeScenarioBantulImpact(2026);

    expect(bab14.done).toBe(true);
    expect(bab14.facts["impact.area_added.kalurahanCount"]).toBe(expectedBantul.kalurahanCount);
    expect(bab14.facts["impact.area_added.affectedPeople"]).toBe(expectedBantul.affectedPeople);
    expect(bab14.facts["impact.area_added.displacedPeople"]).toBe(expectedBantul.displacedPeople);

    // Putaran ulang dengan seed sama menghasilkan fingerprint identik
    await advanceTo(conn.db, "22:00");
    const fp1 = await computeFingerprint(conn.db);
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const fp2 = await computeFingerprint(conn.db);
    expect(fp2.fingerprint).toBe(fp1.fingerprint);
  });

  it("estimatePolygonImpact bersifat deterministik penuh pada seed yang sama", () => {
    const laharA = computeLaharZone({ seed: 2026, rainfallMmPerHour: 44 });
    const laharB = computeLaharZone({ seed: 2026, rainfallMmPerHour: 44 });
    const impA = estimatePolygonImpact({
      hazardPolygon: laharA.polygon,
      hazardType: "lahar_dingin",
      sourceHazardModel: laharA.modelName,
      scope: "sleman",
      kabupatenFilter: ["Sleman"],
      seed: 2026,
    });
    const impB = estimatePolygonImpact({
      hazardPolygon: laharB.polygon,
      hazardType: "lahar_dingin",
      sourceHazardModel: laharB.modelName,
      scope: "sleman",
      kabupatenFilter: ["Sleman"],
      seed: 2026,
    });
    expect(impA.affectedPeople).toBe(impB.affectedPeople);
    expect(impA.displacedPeople).toBe(impB.displacedPeople);
    expect(impA.areaKm2).toBe(impB.areaKm2);
    expect(impA.kalurahanList).toEqual(impB.kalurahanList);
  });
});
