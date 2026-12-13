/**
 * N22-1 - pemantauan dini hidrologi & cuaca: parsing dari fixture luring (respons nyata Open-Meteo), kumulatif hujan,
 * tren (>= 3 pembacaan), kejujuran data (null != 0), pemisahan resmi vs internal, fallback tanpa jaringan, dan isolasi
 * dari dunia simulasi. Hermetik: tidak ada permintaan jaringan (fetch disuntik).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import { clearConditionalSourceCache } from "@/lib/live/singleFlight";
import { HYDRO_BASINS, getBasin } from "@/lib/hydro/basins";
import { buildEarlyWarningView } from "@/lib/hydro/earlyWarning";
import { parseOpenMeteoFlood, parseOpenMeteoPrecip } from "@/lib/hydro/parsers";
import { loadAllBasins, type BasinHydroResult } from "@/lib/hydro/service";
import { HYDRO_SOURCES } from "@/lib/hydro/sources";
import { countHydroObservations, recentObservations, saveHydroObservations } from "@/lib/hydro/store";
import { computeTrend } from "@/lib/hydro/trend";

const FIX = (name: string) => JSON.parse(readFileSync(path.join(process.cwd(), "data", "fixtures", "hydro", name), "utf8")) as unknown;
const PRECIP = FIX("open-meteo-precip.json");
const FLOOD = FIX("open-meteo-flood.json");
// Fixture direkam 2026-12-13 ~06:30 UTC: jam teramati 00:00-06:00, debit harian 2026-12-08..14.
const NOW_MS = Date.parse("2026-12-13T06:30:00Z");
const GENDOL = getBasin("gendol")!;
const CODE = getBasin("code")!;

let ops: DbConnection;
beforeEach(async () => {
  clearConditionalSourceCache();
  ops = createOpsDb(":memory:");
  await ensureOpsSchema(ops.client);
});
afterEach(() => ops.client.close());

function fixtureFetch(): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    const body = url.includes("flood-api") ? FLOOD : PRECIP;
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
}
const failingFetch = (async () => {
  throw new Error("jaringan mati");
}) as typeof fetch;

describe("N22-1 - parser hujan (fixture nyata)", () => {
  it("menghitung hujan kumulatif 1/3/6 jam dari jam yang sudah lewat", () => {
    const parsed = parseOpenMeteoPrecip(PRECIP, GENDOL, NOW_MS)!;
    const byMetric = Object.fromEntries(parsed.observations.map((o) => [o.metric, o.level]));
    // jam 06:00 = 11.0; 04:00-06:00 = 12+11+11 = 34.0; 01:00-06:00 = .2+.3+.2+12+11+11 = 34.7
    expect(byMetric).toEqual({ hujan_1j: 11, hujan_3j: 34, hujan_6j: 34.7 });
    expect(parsed.latestObservedAt).toBe("2026-12-13T06:00:00.000Z");
    for (const o of parsed.observations) {
      expect(o.dataOrigin).toBe("analisis_model");
      expect(o.thresholdSiaga).toBeNull();
      expect(o.thresholdAwas).toBeNull();
    }
  });

  it("jam prakiraan (> sekarang) tidak dihitung sebagai teramati", () => {
    const early = parseOpenMeteoPrecip(PRECIP, GENDOL, Date.parse("2026-12-13T03:30:00Z"))!;
    expect(early.latestObservedAt).toBe("2026-12-13T03:00:00.000Z");
    expect(early.observations.find((o) => o.metric === "hujan_1j")?.level).toBe(0.2);
    expect(early.observations.find((o) => o.metric === "hujan_6j")?.level).toBeNull(); // hanya 4 jam teramati
  });

  it("nilai hilang menjadi null, TIDAK 0", () => {
    const raw = { hourly: { time: ["2026-12-13T04:00", "2026-12-13T05:00", "2026-12-13T06:00"], precipitation: [1, null, 2] } };
    const parsed = parseOpenMeteoPrecip(raw, GENDOL, NOW_MS)!;
    expect(parsed.observations.find((o) => o.metric === "hujan_1j")?.level).toBe(2);
    expect(parsed.observations.find((o) => o.metric === "hujan_3j")?.level).toBeNull();
  });

  it("bentuk tak dikenal / kosong => null (bukan angka)", () => {
    expect(parseOpenMeteoPrecip({}, GENDOL, NOW_MS)).toBeNull();
    expect(parseOpenMeteoPrecip({ hourly: { time: [], precipitation: [] } }, GENDOL, NOW_MS)).toBeNull();
    expect(parseOpenMeteoPrecip(null, GENDOL, NOW_MS)).toBeNull();
  });
});

describe("N22-1 - parser debit model", () => {
  it("memakai hari ini sebagai pembacaan, hari berikutnya sebagai prakiraan, tanpa ambang resmi", () => {
    const parsed = parseOpenMeteoFlood(FLOOD, CODE, NOW_MS)!;
    expect(parsed.observation).toMatchObject({ metric: "debit_model", level: 2.77, unit: "m3/s", dataOrigin: "model_debit_global", thresholdSiaga: null, thresholdAwas: null });
    expect(parsed.observation.observedAt).toBe("2026-12-13T00:00:00.000Z");
    expect(parsed.nextDay).toBe(8.02);
    expect(parsed.series.slice(-3)).toEqual([3.43, 3.01, 2.77].slice(-3));
  });

  it("bentuk tak dikenal => null", () => {
    expect(parseOpenMeteoFlood({}, CODE, NOW_MS)).toBeNull();
  });
});

describe("N22-1 - tren", () => {
  it("naik / stabil / turun dari >= 3 pembacaan", () => {
    expect(computeTrend([1, 3, 8], { absTolerance: 1 })).toBe("naik");
    expect(computeTrend([5, 5.2, 5.3], { absTolerance: 1 })).toBe("stabil");
    expect(computeTrend([9, 6, 2], { absTolerance: 1 })).toBe("turun");
  });
  it("kurang dari 3 pembacaan atau ada nilai hilang => tidak_cukup_data (bukan stabil)", () => {
    expect(computeTrend([1, 9], { absTolerance: 1 })).toBe("tidak_cukup_data");
    expect(computeTrend([1, null, 9], { absTolerance: 1 })).toBe("tidak_cukup_data");
    expect(computeTrend([], { absTolerance: 1 })).toBe("tidak_cukup_data");
  });
  it("hanya 3 pembacaan terakhir yang menentukan", () => {
    expect(computeTrend([50, 40, 10, 10.1, 10.2], { absTolerance: 1 })).toBe("stabil");
  });
});

describe("N22-1 - layanan, penyimpanan, dan fallback luring", () => {
  it("memuat 5 DAS dari fixture dan menyimpan pembacaan idempoten", async () => {
    const options = { db: ops.db, fetchFn: fixtureFetch(), nowMs: () => NOW_MS };
    const results = await loadAllBasins(options);
    expect(results.map((r) => r.basin.id)).toEqual(HYDRO_BASINS.map((b) => b.id));
    const gendol = results.find((r) => r.basin.id === "gendol")!;
    expect(gendol.rainStatus).toBe("live");
    expect(gendol.rain).toMatchObject({ h1: 11, h3: 34, h6: 34.7, origin: "analisis_model" });
    expect(gendol.dischargeStatus).toBe("tidak_dipantau");
    expect(gendol.discharge).toBeNull();
    const code = results.find((r) => r.basin.id === "code")!;
    expect(code.discharge).toMatchObject({ level: 2.77, nextDay: 8.02, origin: "model_debit_global" });

    const before = await countHydroObservations(ops.db);
    expect(before).toBe(5 * 3 + 3); // 5 DAS x 3 hujan + 3 debit (Code, Opak, Oyo)
    clearConditionalSourceCache();
    await loadAllBasins(options);
    expect(await countHydroObservations(ops.db)).toBe(before);
  });

  it("tanpa jaringan dan tanpa riwayat => tidak_tersedia (bukan nol/NaN)", async () => {
    const results = await loadAllBasins({ db: ops.db, fetchFn: failingFetch, nowMs: () => NOW_MS });
    for (const r of results) {
      expect(r.rainStatus).toBe("tidak_tersedia");
      expect(r.rain).toBeNull();
      expect(r.discharge).toBeNull();
    }
  });

  it("tanpa jaringan tetapi ada riwayat tersimpan => status tersimpan dengan waktu aslinya", async () => {
    await loadAllBasins({ db: ops.db, fetchFn: fixtureFetch(), nowMs: () => NOW_MS });
    clearConditionalSourceCache();
    const later = NOW_MS + 5 * 3_600_000;
    const results = await loadAllBasins({ db: ops.db, fetchFn: failingFetch, nowMs: () => later });
    const gendol = results.find((r) => r.basin.id === "gendol")!;
    expect(gendol.rainStatus).toBe("tersimpan");
    expect(gendol.rain).toMatchObject({ h1: 11, observedAt: "2026-12-13T06:00:00.000Z" });
    const code = results.find((r) => r.basin.id === "code")!;
    expect(code.dischargeStatus).toBe("tersimpan");
    expect(code.discharge?.level).toBe(2.77);
  });

  it("satu sumber gagal tidak menjatuhkan yang lain", async () => {
    const mixed = (async (input: RequestInfo | URL) => {
      if (String(input).includes("flood-api")) throw new Error("flood mati");
      return new Response(JSON.stringify(PRECIP), { status: 200 });
    }) as typeof fetch;
    const results = await loadAllBasins({ db: ops.db, fetchFn: mixed, nowMs: () => NOW_MS });
    expect(results.every((r) => r.rainStatus === "live")).toBe(true);
    expect(results.find((r) => r.basin.id === "opak")?.dischargeStatus).toBe("tidak_tersedia");
  });

  it("penyimpanan: pembacaan sama tidak dobel; riwayat urut waktu naik", async () => {
    const obs = parseOpenMeteoPrecip(PRECIP, GENDOL, NOW_MS)!.observations;
    expect(await saveHydroObservations(ops.db, obs, new Date(NOW_MS))).toBe(3);
    expect(await saveHydroObservations(ops.db, obs, new Date(NOW_MS))).toBe(0);
    const later = parseOpenMeteoPrecip(PRECIP, GENDOL, Date.parse("2026-12-13T05:30:00Z"))!.observations;
    await saveHydroObservations(ops.db, later, new Date(NOW_MS));
    const history = await recentObservations(ops.db, "gendol-hujan", "hujan_1j", 6);
    expect(history.map((h) => h.observedAt)).toEqual(["2026-12-13T05:00:00.000Z", "2026-12-13T06:00:00.000Z"]);
  });
});

describe("N22-1 - pemisahan resmi vs internal dan kejujuran sumber", () => {
  function results(h1: number | null): BasinHydroResult[] {
    return [
      {
        basin: GENDOL,
        rainStatus: "live",
        rain: { h1, h3: null, h6: null, observedAt: "2026-12-13T06:00:00.000Z", trend3h: "naik", origin: "analisis_model", sourceName: "Open-Meteo" },
        dischargeStatus: "tidak_dipantau",
        discharge: null,
      },
    ];
  }
  const NO_ALERTS = { status: "live" as const, alerts: [] };

  it("usulan internal selalu berlabel Internal MDMC (usulan) dan warna BMKG baku; officialStatus tidak terisi mesin", () => {
    const view = buildEarlyWarningView(results(45), NO_ALERTS, new Date(NOW_MS));
    const internal = view.basins[0].internal!;
    expect(internal.label).toBe("Internal MDMC (usulan)");
    expect(internal.level).toBe("siaga");
    expect(internal.rgb).toBe("rgb(255, 192, 0)");
    expect(view.official.columnTitle).toBe("Status Resmi");
    expect(view.official.alerts).toEqual([]);
    expect(JSON.stringify(view.official)).not.toContain("Internal MDMC");
  });

  it("hujan 1 jam tak tersedia => tidak ada usulan (bukan 'normal')", () => {
    expect(buildEarlyWarningView(results(null), NO_ALERTS, new Date(NOW_MS)).basins[0].internal).toBeNull();
  });

  it("peringatan resmi hanya dari BMKG dan tidak mengubah usulan internal", () => {
    const official = { status: "live" as const, alerts: [{ title: "Hujan lebat Sleman", severity: "waspada", occurredAt: "2026-12-13T05:00:00+07:00", officialStatus: "Waspada", sourceName: "BMKG" }] };
    const view = buildEarlyWarningView(results(3), official, new Date(NOW_MS));
    expect(view.official.alerts).toHaveLength(1);
    expect(view.basins[0].internal?.level).toBe("normal");
  });

  it("sumber TMA/BPPTKG tercatat tidak_tersedia dengan alasan; semua tanpa API key; sumber tersedia punya tanggal probe", () => {
    const unavailable = HYDRO_SOURCES.filter((s) => s.availability === "tidak_tersedia");
    expect(unavailable.map((s) => s.id)).toEqual(expect.arrayContaining(["bbws_serayu_opak_tma", "bpptkg_merapi"]));
    for (const s of HYDRO_SOURCES) {
      expect(s.requiresKey).toBe(false);
      expect(s.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.note.length).toBeGreaterThan(20);
    }
  });

  it("tampilan memuat penafian model dan tidak pernah memuat NaN/undefined", () => {
    const view = buildEarlyWarningView(results(null), NO_ALERTS, new Date(NOW_MS));
    expect(view.disclaimer).toContain("model");
    expect(JSON.stringify(view)).not.toMatch(/NaN|undefined/);
  });
});