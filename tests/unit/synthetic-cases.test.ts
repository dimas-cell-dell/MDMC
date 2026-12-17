import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, resetGlobalDbForTests } from "@/db";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { resetWorld } from "@/lib/world/clock";
import { computeNeedsProfile } from "@/lib/engines/needsProfile";
import {
  SYNTHETIC_CASE_COUNT,
  buildAllSimulationIncidentsWithCases,
  buildSyntheticCaseIncidents,
} from "@/lib/engines/syntheticCases";
import { buildSyntheticExposure } from "@/lib/engines/syntheticExposure";
import { buildAllSimulationIncidents } from "@/lib/engines/hazardPresets";
import { GET as simIncidentsGet } from "@/app/api/v1/sim/incidents/route";
import type { IncidentRecord } from "@/lib/types/incident";

const WORLD = "2026-12-07T09:00:00+07:00";

describe("Kasus sintetis katalog kasus latihan sintetis DIY (SIMULASI, dihitung dari paparan sintetis)", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;
  const cases = buildSyntheticCaseIncidents(WORLD, 2026);
  const exposure = buildSyntheticExposure(2026);

  beforeAll(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) delete process.env.MDIS_DB_URL;
    else process.env.MDIS_DB_URL = prevDbUrl;
  });

  it("menghasilkan banyak kasus deterministik dengan id unik", () => {
    expect(SYNTHETIC_CASE_COUNT).toBeGreaterThanOrEqual(48);
    expect(cases).toHaveLength(SYNTHETIC_CASE_COUNT);
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    expect(cases.every((c) => c.id.startsWith("sim_kasus_"))).toBe(true);
    expect(JSON.stringify(buildSyntheticCaseIncidents(WORLD, 2026))).toBe(JSON.stringify(cases));
  });

  it("beragam: seluruh 5 kabupaten/kota dan minimal 9 jenis bencana", () => {
    const kabs = new Set(cases.flatMap((c) => c.kabupatenNames));
    for (const k of ["Kulon Progo", "Bantul", "Gunungkidul", "Sleman", "Kota Yogyakarta"]) {
      expect(kabs.has(k)).toBe(true);
    }
    expect(new Set(cases.map((c) => c.hazard)).size).toBeGreaterThanOrEqual(9);
    expect(new Set(cases.map((c) => c.affected)).size).toBeGreaterThanOrEqual(40);
  });

  it("mematuhi aturan domain: berlabel SIMULASI, bukan status resmi, rentang valid", () => {
    for (const c of cases) {
      expect(c.mode).toBe("simulation");
      expect(c.regionScope).toBe("DIY");
      expect(c.sourceType).toBe("SIMULASI");
      expect(c.verificationStatus).toBe("SIMULASI");
      expect(c.officialStatus).toBeNull();
      expect(c.estimationLabel ?? "").toContain("BUKAN KEJADIAN NYATA");
      expect(c.affected).toBeGreaterThan(0);
      expect(c.affectedLow).toBeLessThan(c.affected);
      expect(c.affectedHigh).toBeGreaterThan(c.affected);
      expect(c.displaced).toBeLessThanOrEqual(c.affected);
      expect(c.kalurahanNames).toHaveLength(c.kalurahanCount);
      expect(c.kalurahanCount).toBeGreaterThan(0);
      expect(c.areaKm2).toBeGreaterThan(0);
      expect(c.vulnerable.lansia).toBeGreaterThanOrEqual(0);
      const [lng, lat] = c.coordinates;
      expect(lng).toBeGreaterThan(109.7);
      expect(lng).toBeLessThan(110.9);
      expect(lat).toBeGreaterThan(-8.25);
      expect(lat).toBeLessThan(-7.45);
      expect(JSON.stringify(c)).not.toMatch(/NaN|undefined|null,null/);
    }
    for (const c of cases.filter((x) => x.hazard === "kekeringan")) {
      expect(c.displaced).toBe(0);
    }
  });

  it("angka dampak konsisten dengan paparan sintetis (tidak melebihi penduduk kalurahan terlibat)", () => {
    for (const c of cases) {
      const pop = exposure
        .filter((k) => c.kabupatenNames.includes(k.kabupaten) && c.kalurahanNames.includes(k.name))
        .reduce((s, k) => s + k.population, 0);
      expect(pop).toBeGreaterThan(0);
      expect(c.affected).toBeLessThanOrEqual(Math.ceil(pop * 1.04));
    }
  });

  it("skala dampak realistis per jenis bencana dan geografi masuk akal", () => {
    const by = (h: string) => cases.filter((c) => c.hazard === h);
    for (const c of by("longsor")) {
      expect(c.affected).toBeLessThanOrEqual(1500);
      expect(c.kabupatenNames).not.toContain("Kota Yogyakarta");
    }
    for (const c of by("cuaca_ekstrem")) expect(c.affected).toBeLessThanOrEqual(6000);
    for (const c of by("banjir_bandang")) expect(c.affected).toBeLessThanOrEqual(6000);
    for (const c of by("banjir")) expect(c.affected).toBeLessThanOrEqual(25_000);
    for (const c of [...by("tsunami"), ...by("gelombang_ekstrem")]) {
      expect(c.kabupatenNames.every((k) => ["Bantul", "Kulon Progo", "Gunungkidul"].includes(k))).toBe(true);
    }
    for (const c of [...by("lahar_dingin"), ...by("erupsi")]) {
      expect(c.kabupatenNames).toContain("Sleman");
    }
    for (const c of by("gempa")) {
      expect(c.mmi).toBeGreaterThanOrEqual(4);
      expect(c.mmi).toBeLessThanOrEqual(8);
      expect(c.damagedHouses ?? 0).toBeGreaterThanOrEqual(0);
    }
  });

  it("nama sungai pada kasus banjir sesuai geografi kabupaten (bukan Kali Gendol di Kota Yogyakarta)", () => {
    const kota = cases.filter(
      (c) => c.hazard === "banjir" && c.kabupatenNames[0] === "Kota Yogyakarta"
    );
    expect(kota.length).toBeGreaterThan(0);
    for (const c of kota) {
      expect(c.title).toMatch(/Kali (Code|Gajahwong|Winongo)/);
      expect(c.title).not.toContain("Gendol");
    }
  });

  it("kompatibel dengan profil kebutuhan (tanpa NaN) dan tampil di radar tanpa mengubah sidik jejak", async () => {
    for (const c of cases) {
      const profile = computeNeedsProfile({
        hazardType: c.hazard,
        affectedPeople: c.affected,
        kalurahanCount: c.kalurahanCount,
        kabupatenList: c.kabupatenNames,
        mmi: c.mmi,
        riverLengthKm: c.corridorKm,
      });
      expect(Number.isFinite(profile.totals.waterLitersPerDay)).toBe(true);
    }

    const { db } = await getReadyDb();
    await resetWorld(db, 2026);
    const before = await computeFingerprint(db);

    // hazardPresets diimpor komponen klien, jadi gabungan sisi server ada di syntheticCases.
    expect(buildAllSimulationIncidents(WORLD).some((i) => i.id.startsWith("sim_kasus_"))).toBe(false);
    const all = buildAllSimulationIncidentsWithCases(WORLD, 2026);
    expect(all.filter((i) => i.id.startsWith("sim_kasus_"))).toHaveLength(SYNTHETIC_CASE_COUNT);
    expect(all).toHaveLength(buildAllSimulationIncidents(WORLD).length + SYNTHETIC_CASE_COUNT);

    const resAll = await simIncidentsGet(new NextRequest("http://127.0.0.1:3000/api/v1/sim/incidents"));
    const bodyAll = (await resAll.json()) as { incidents: IncidentRecord[] };
    expect(bodyAll.incidents.filter((i) => i.id.startsWith("sim_kasus_")).length).toBe(SYNTHETIC_CASE_COUNT);

    const resDiy = await simIncidentsGet(new NextRequest("http://127.0.0.1:3000/api/v1/sim/incidents?region=diy"));
    const bodyDiy = (await resDiy.json()) as { incidents: IncidentRecord[] };
    expect(bodyDiy.incidents).toHaveLength(12);

    const resKasus = await simIncidentsGet(new NextRequest("http://127.0.0.1:3000/api/v1/sim/incidents?region=kasus"));
    const bodyKasus = (await resKasus.json()) as { incidents: IncidentRecord[] };
    expect(bodyKasus.incidents).toHaveLength(SYNTHETIC_CASE_COUNT);

    const after = await computeFingerprint(db);
    expect(after.fingerprint).toBe(before.fingerprint);
  });
});
