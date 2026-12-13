/**
 * N25-10 - baris laporan resmi yang DISAHKAN tampil sebagai bidang RESMI pada pembacaan tersimpan (detail, kartu tindakan,
 * briefing) dan pada agregasi siklus Live (insiden yang dibuat impor ikut tampil walau tidak ada pada umpan). USULAN tidak.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { liveIncidents } from "@/db/schema";
import { buildImpactAssessment } from "@/lib/live/impact/impactAssessment";
import { applyImpactAssessment } from "@/lib/live/impact/impactIncident";
import { withStoredCorrections } from "@/lib/live/impact/impactRead";
import { loadLatestSnapshot, persistImpactSnapshots } from "@/lib/live/impact/impactStore";
import { liveIncidentRowToRecord, upsertLiveIncidentsAndTimeline } from "@/lib/live/livePersistence";
import { overlayOfficialImports } from "@/lib/live/officialImport/officialImportRead";
import { decideOfficialRow, importOfficialReport } from "@/lib/live/officialImport/officialImportStore";
import { parseOfficialReportTable } from "@/lib/live/officialImport/officialReportParser";
import type { IncidentRecord } from "@/lib/types/incident";

const ENV_KEYS = ["MDIS_DB_URL", "MDIS_OPS_DB_URL"] as const;
const saved: Record<string, string | undefined> = {};
const NOW_ISO = "2026-12-13T08:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);
const T = "\t";

function liveIncident(id: string, regency: string, province: string): IncidentRecord {
  return {
    id,
    mode: "live",
    regionScope: "NASIONAL",
    title: `Banjir ${regency}`,
    hazard: "banjir",
    severity: "waspada",
    officialStatus: null,
    sourceType: "BERITA",
    authorityCode: "MEDIA",
    sourceName: "Media nasional (fixture)",
    verificationStatus: "PERLU_VERIFIKASI",
    trustTier: "TIER_3_PERLU_VERIFIKASI",
    geoPrecision: "kabupaten",
    provinceName: province,
    occurredAt: "2026-12-12T05:00:00.000Z",
    coordinates: [106.81, -6.26],
    polygonGeoJson: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[106.8, -6.27], [106.82, -6.27], [106.82, -6.25], [106.8, -6.27]]] } },
    kabupatenCodes: [],
    kabupatenNames: [regency],
    kalurahanNames: [],
    kalurahanCount: 0,
    areaKm2: 1,
    corridorKm: 0,
    affected: 0,
    affectedLow: 0,
    affectedHigh: 0,
    displaced: 0,
    vulnerable: { lansia: 0, balita: 0, ibuHamil: 0, disabilitas: 0 },
    summary: "Insiden fiktif uji N25-10.",
    lifecycleStatus: "AKTIF_TERKONFIRMASI",
  } as IncidentRecord;
}

const REPORT = [
  "Laporan Penanganan - BNPB",
  "Tanggal laporan: 13 Desember 2026",
  ["Provinsi", "Kabupaten/Kota", "Kejadian", "KK", "Jiwa"].join(T),
  ["DKI Jakarta", "Jakarta Selatan", "Banjir", "-", "140"].join(T),
  ["Nusa Tenggara Barat", "Kab. Dompu", "Banjir", "23", "-"].join(T),
].join("\n");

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

describe("lapisan impor resmi pada pembacaan dan agregasi", () => {
  it("USULAN tidak mengubah apa pun; setelah DISAHKAN, pembacaan tersimpan memuat bidang RESMI berlabel diinput manual", async () => {
    const { db } = await getReadyOpsDb();
    await upsertLiveIncidentsAndTimeline(db, [liveIncident("live_n2510_read", "Jakarta Selatan", "DKI Jakarta")], { nowIso: NOW_ISO });
    const imported = await importOfficialReport(db, parseOfficialReportTable(REPORT), { nowIso: NOW_ISO });
    const jaksel = imported.rows.find((r) => r.regency === "Jakarta Selatan");
    expect(jaksel).toBeDefined();

    const [rowBefore] = await db.select().from(liveIncidents).where(eq(liveIncidents.id, "live_n2510_read"));
    const before = await withStoredCorrections(db, liveIncidentRowToRecord(rowBefore), NOW_MS);
    expect(before.impactAssessment?.fields.jiwaTerdampak).toBeUndefined();

    const decided = await decideOfficialRow(db, (jaksel as { id: string }).id, "DISAHKAN", { role: "admin_pusat", userId: null, nowIso: NOW_ISO });
    expect(decided.ok).toBe(true);
    const [rowAfter] = await db.select().from(liveIncidents).where(eq(liveIncidents.id, "live_n2510_read"));
    const after = await withStoredCorrections(db, liveIncidentRowToRecord(rowAfter), NOW_MS);
    const jiwa = after.impactAssessment?.fields.jiwaTerdampak;
    expect(jiwa?.basis).toBe("RESMI");
    expect(jiwa?.min).toBe(140);
    expect(jiwa?.evidence[0]?.sourceName).toBe("BNPB (diinput manual)");
    expect(after.officialStatus).toBeNull();

    // Siklus agregator berikutnya menulis snapshot BARU berisi angka media saja: bidang RESMI tidak boleh hilang dari bacaan.
    const laterAt = "2026-12-13T15:00:00.000Z";
    const mediaOnly = applyImpactAssessment(
      liveIncidentRowToRecord(rowAfter),
      buildImpactAssessment(
        [{ sourceId: "media-1", sourceName: "Media nasional (fixture)", tier: "MEDIA", publishedAt: laterAt, text: "Sebanyak 32 RT terendam akibat banjir." }],
        { incidentId: "live_n2510_read", hazard: "banjir", nowMs: Date.parse(laterAt) + 60_000, freshWindowHours: 72 }
      )
    );
    await persistImpactSnapshots(db, [mediaOnly], { nowIso: laterAt });
    const latest = await loadLatestSnapshot(db, "live_n2510_read");
    expect(latest?.fields.jiwaTerdampak).toBeUndefined();
    const stillOfficial = await withStoredCorrections(db, liveIncidentRowToRecord(rowAfter), Date.parse(laterAt) + 120_000);
    expect(stillOfficial.impactAssessment?.fields.jiwaTerdampak?.basis).toBe("RESMI");
    expect(stillOfficial.impactAssessment?.fields.rtTerdampak?.min).toBe(32);
  });

  it("agregasi: menempelkan baris DISAHKAN pada insiden siklus dan menyertakan insiden buatan impor yang tidak ada di umpan", async () => {
    const { db } = await getReadyOpsDb();
    const imported = await importOfficialReport(db, parseOfficialReportTable(REPORT), { nowIso: NOW_ISO });
    const dompu = imported.rows.find((r) => r.regency === "Kab. Dompu");
    const decided = await decideOfficialRow(db, (dompu as { id: string }).id, "DISAHKAN", { role: "admin_pusat", userId: null, nowIso: NOW_ISO });
    expect(decided.ok).toBe(true);
    if (!decided.ok) return;
    expect(decided.created).toBe(true);

    const feedIncident = liveIncident("live_n2510_read", "Jakarta Selatan", "DKI Jakarta");
    const overlaid = await overlayOfficialImports(db, [feedIncident], NOW_MS);
    const ids = overlaid.map((i) => i.id);
    expect(ids).toContain("live_n2510_read");
    expect(ids).toContain(decided.incidentId);
    const merged = overlaid.find((i) => i.id === "live_n2510_read");
    expect(merged?.impactAssessment?.fields.jiwaTerdampak?.basis).toBe("RESMI");
    const created = overlaid.find((i) => i.id === decided.incidentId);
    expect(created?.sourceName).toBe("BNPB (diinput manual)");
    expect(created?.impactAssessment?.fields.kkTerdampak?.basis).toBe("RESMI");
    // Idempoten: insiden buatan impor yang sudah ada pada umpan tidak digandakan.
    const again = await overlayOfficialImports(db, overlaid, NOW_MS);
    expect(again.map((i) => i.id).sort()).toEqual([...ids].sort());
  });

  it("tanpa baris impor, daftar insiden dikembalikan apa adanya (objek sama)", async () => {
    const { db } = await getReadyOpsDb();
    const none = [liveIncident("live_tanpa_impor", "Kota Bandung", "Jawa Barat")];
    const result = await overlayOfficialImports(db, none, NOW_MS);
    // Insiden tanpa baris terkait tidak disentuh (objek sama); hanya insiden buatan impor yang boleh ditambahkan.
    expect(result.find((incident) => incident.id === "live_tanpa_impor")).toBe(none[0]);
  });
});
