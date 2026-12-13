/**
 * N25-9 - pembacaan kejadian Live tersimpan memulihkan penilaian dampak dari snapshot terbaru (baris `live_incidents`
 * tidak menyimpan `ImpactAssessment`), memuat puncak riwayat ("32 RT -> 28 RT"), dan menerapkan koreksi koordinator.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { getLiveIncidentWithTimeline, upsertLiveIncidentsAndTimeline } from "@/lib/live/livePersistence";
import { withStoredCorrections } from "@/lib/live/impact/impactRead";
import { persistImpactSnapshots, recordImpactCorrection } from "@/lib/live/impact/impactStore";
import { applyImpactAssessment } from "@/lib/live/impact/impactIncident";
import { buildImpactAssessment } from "@/lib/live/impact/impactAssessment";
import { buildImpactRows } from "@/lib/live/impact/impactView";
import type { IncidentRecord } from "@/lib/types/incident";

const ENV_KEYS = ["MDIS_DB_URL", "MDIS_OPS_DB_URL"] as const;
const saved: Record<string, string | undefined> = {};
const NOW = Date.parse("2026-12-13T07:00:00.000Z");

function base(id: string): IncidentRecord {
  return {
    id,
    mode: "live",
    title: "Banjir Kota Uji",
    hazard: "banjir",
    severity: "waspada",
    officialStatus: null,
    sourceType: "BERITA",
    sourceName: "Media (fixture)",
    verificationStatus: "PERLU_VERIFIKASI",
    occurredAt: "2026-12-13T05:00:00.000Z",
    coordinates: [110, -7],
    polygonGeoJson: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[110, -7], [110.1, -7], [110.1, -7.1], [110, -7]]] } },
    kabupatenCodes: [],
    kabupatenNames: ["Kota Uji"],
    kalurahanNames: [],
    kalurahanCount: 0,
    areaKm2: 1,
    corridorKm: 0,
    affected: 0,
    affectedLow: 0,
    affectedHigh: 0,
    displaced: 0,
    vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
    summary: "uji",
    provinceName: "Provinsi Uji",
    trustTier: "TIER_3_PERLU_VERIFIKASI",
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
  } as IncidentRecord;
}

function withText(inc: IncidentRecord, text: string, at: string): IncidentRecord {
  const assessment = buildImpactAssessment(
    [{ sourceId: inc.id, sourceName: "Media (fixture)", tier: "MEDIA", publishedAt: at, text }],
    { incidentId: inc.id, hazard: "banjir", nowMs: Date.parse(at) + 60_000, freshWindowHours: 72 }
  );
  return applyImpactAssessment(inc, assessment);
}

beforeAll(async () => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  await resetGlobalDbForTests();
});

afterAll(async () => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  await resetGlobalDbForTests();
});

describe("N25-9 - pemulihan penilaian dari snapshot", () => {
  it("kejadian tersimpan tanpa penilaian dipulihkan dari snapshot; puncak tampil; kolom lama terisi dari headline", async () => {
    const { db } = await getReadyOpsDb();
    const inc = base("live_n259_read");
    await upsertLiveIncidentsAndTimeline(db, [inc]);
    const first = withText(inc, "Banjir merendam 32 RT di Kota Uji, tinggi air 108 cm.", "2026-12-13T05:00:00.000Z");
    await persistImpactSnapshots(db, [first], { nowIso: "2026-12-13T05:01:00.000Z" });
    const second = withText(inc, "Banjir surut, 28 RT masih terendam di Kota Uji, tinggi air 108 cm.", "2026-12-13T06:30:00.000Z");
    await persistImpactSnapshots(db, [second], { nowIso: "2026-12-13T06:31:00.000Z" });

    const detail = await getLiveIncidentWithTimeline(db, inc.id);
    expect(detail?.incident.impactAssessment).toBeUndefined();

    const hydrated = await withStoredCorrections(db, detail!.incident, NOW);
    expect(hydrated.impactAssessment).toBeDefined();
    const rows = buildImpactRows(hydrated.impactAssessment!);
    const water = rows.find((r) => r.field === "tinggiAirCm");
    expect(water?.valueText).toContain("108");
    expect(water?.basis).toBe("DILAPORKAN");
    const rt = rows.find((r) => r.field === "rtTerdampak");
    expect(rt?.peakText).toMatch(/32.*→.*28/);
  });

  it("tanpa snapshot: kejadian dikembalikan apa adanya (tanpa angka tebakan)", async () => {
    const { db } = await getReadyOpsDb();
    const inc = base("live_n259_nosnap");
    await upsertLiveIncidentsAndTimeline(db, [inc]);
    const detail = await getLiveIncidentWithTimeline(db, inc.id);
    const out = await withStoredCorrections(db, detail!.incident, NOW);
    expect(out.impactAssessment).toBeUndefined();
    expect(out.affected).toBe(0);
  });

  it("koreksi koordinator diterapkan pada penilaian yang dipulihkan dan diberi tanda Internal MDMC", async () => {
    const { db } = await getReadyOpsDb();
    const inc = base("live_n259_corr");
    await upsertLiveIncidentsAndTimeline(db, [inc]);
    await persistImpactSnapshots(db, [withText(inc, "Banjir merendam 32 RT di Kota Uji.", "2026-12-13T05:00:00.000Z")], { nowIso: "2026-12-13T05:01:00.000Z" });
    await recordImpactCorrection(db, {
      incidentId: inc.id,
      field: "rtTerdampak",
      action: "koreksi",
      min: 30,
      max: 30,
      reason: "Hasil konfirmasi ground check",
      actorRole: "operator_diy",
      original: { min: 32, max: 32, basis: "DILAPORKAN", phase: "TAK_DIKETAHUI", sourceName: "Media (fixture)" },
      at: "2026-12-13T06:00:00.000Z",
    });
    const detail = await getLiveIncidentWithTimeline(db, inc.id);
    const out = await withStoredCorrections(db, detail!.incident, NOW);
    const row = buildImpactRows(out.impactAssessment!).find((r) => r.field === "rtTerdampak");
    expect(row?.valueText).toContain("30");
    expect(row?.verificationText).toMatch(/Dikoreksi/);
    expect(row?.verificationText).toMatch(/Internal MDMC \(usulan\)/);
  });
});
