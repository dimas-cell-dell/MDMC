/**
 * N25-10 - impor laporan resmi: pencocokan ke insiden (klaster N25-2), penerapan baris DISAHKAN sebagai bidang RESMI,
 * penyimpanan USULAN -> DISAHKAN/DITOLAK (opsDb), rute dengan sesi login nyata + audit berantai, pagar privasi.
 * Semua data SINTETIS/fiktif.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { auditLogsOps, liveIncidents, officialImportRow } from "@/db/schema";
import { verifyOpsAuditChain } from "@/lib/audit/opsAudit";
import { upsertLiveIncidentsAndTimeline } from "@/lib/live/livePersistence";
import { parseOfficialReportTable } from "@/lib/live/officialImport/officialReportParser";
import {
  applyOfficialRowsToIncident,
  matchIncidentForOfficialRow,
  officialSourceLabel,
  type OfficialImportRow,
} from "@/lib/live/officialImport/officialImportCore";
import {
  decideOfficialRow,
  importOfficialReport,
  listOfficialRows,
  loadRatifiedRowsByIncident,
  updateOfficialRow,
} from "@/lib/live/officialImport/officialImportStore";
import type { IncidentRecord } from "@/lib/types/incident";
import { liveSessionHeaders } from "./helpers/liveSession";

const ENV_KEYS = ["MDIS_DB_URL", "MDIS_OPS_DB_URL", "MDIS_SESSION_SECRET"] as const;
const saved: Record<string, string | undefined> = {};
const NOW_ISO = "2026-12-13T08:00:00.000Z";
const T = "\t";

const REPORT = [
  "LAPORAN PENANGANAN BENCANA - BNPB",
  "Tanggal laporan: 13 Desember 2026",
  ["Provinsi", "Kabupaten/Kota", "Kejadian", "KK", "Jiwa", "Mengungsi KK"].join(T),
  ["DKI Jakarta", "Jakarta Selatan", "Banjir", "-", "140", "-"].join(T),
  ["Nusa Tenggara Barat", "Kab. Bima", "Banjir", "116", "422", "-"].join(T),
  ["Sumatera Barat", "Kab. Padang Pariaman", "Banjir & Longsor", "118", "472", "2"].join(T),
  ["Jawa Barat", "Kab. Antah Berantah", "Banjir", "5", "20", "-"].join(T),
  ["", "JUMLAH", "", "239", "1.054", "2"].join(T),
].join("\n");

function liveIncident(id: string, over: Partial<IncidentRecord> = {}): IncidentRecord {
  return {
    id,
    mode: "live",
    regionScope: "NASIONAL",
    title: "Banjir Jakarta Selatan",
    hazard: "banjir",
    severity: "waspada",
    officialStatus: null,
    sourceType: "BERITA",
    authorityCode: "MEDIA",
    sourceName: "Media nasional (fixture)",
    verificationStatus: "PERLU_VERIFIKASI",
    trustTier: "TIER_3_PERLU_VERIFIKASI",
    geoPrecision: "kabupaten",
    provinceName: "DKI Jakarta",
    occurredAt: "2026-12-12T05:00:00.000Z",
    coordinates: [106.81, -6.26],
    polygonGeoJson: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[106.8, -6.27], [106.82, -6.27], [106.82, -6.25], [106.8, -6.27]]] } },
    kabupatenCodes: [],
    kabupatenNames: ["Jakarta Selatan"],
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
    ...over,
  } as IncidentRecord;
}

function row(over: Partial<OfficialImportRow> = {}): OfficialImportRow {
  return {
    id: "oir_x",
    batchId: "b1",
    rowIndex: 1,
    status: "DISAHKAN",
    hazard: "banjir",
    hazards: ["banjir"],
    province: "DKI Jakarta",
    regency: "Jakarta Selatan",
    sourceLabel: "BNPB (diinput manual)",
    docTitle: "Laporan Penanganan",
    publisher: "BNPB",
    docDate: "2026-12-13",
    period: null,
    values: { jiwaTerdampak: 140 },
    rawLine: "DKI Jakarta\tJakarta Selatan\tBanjir\t-\t140",
    warnings: [],
    incidentId: null,
    createdIncident: false,
    decidedByRole: null,
    decidedAt: null,
    createdAt: NOW_ISO,
    ...over,
  };
}

beforeAll(async () => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  process.env.MDIS_SESSION_SECRET = "n25-10-secret-for-tests-only-0123456789";
  await resetGlobalDbForTests();
  const { db } = await getReadyOpsDb();
  await upsertLiveIncidentsAndTimeline(db, [liveIncident("live_n2510_jaksel")], { nowIso: NOW_ISO });
});

afterAll(async () => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  await resetGlobalDbForTests();
});

describe("pencocokan baris ke insiden (klaster N25-2)", () => {
  const candidates = [
    { id: "a", hazard: "banjir", regency: "Jakarta Selatan", province: "DKI Jakarta", eventTime: "2026-12-12T05:00:00.000Z" },
    { id: "b", hazard: "banjir", regency: "Jakarta Selatan", province: "DKI Jakarta", eventTime: "2026-12-13T01:00:00.000Z" },
    { id: "c", hazard: "longsor", regency: "Jakarta Selatan", province: "DKI Jakarta", eventTime: "2026-12-13T01:00:00.000Z" },
    { id: "d", hazard: "banjir", regency: "Kota Bima", province: "Nusa Tenggara Barat", eventTime: "2026-12-13T01:00:00.000Z" },
    { id: "e", hazard: "banjir", regency: "Jakarta Selatan", province: "DKI Jakarta", eventTime: "2026-11-01T01:00:00.000Z" },
  ];

  it("memilih insiden sewilayah, sebahaya, dan terdekat waktunya", () => {
    expect(matchIncidentForOfficialRow(row(), candidates)).toBe("b");
  });

  it("banjir bandang dipandang satu keluarga dengan banjir; bahaya lain tidak digabung", () => {
    expect(matchIncidentForOfficialRow(row({ hazard: "banjir_bandang", hazards: ["banjir_bandang"] }), candidates)).toBe("b");
    expect(matchIncidentForOfficialRow(row({ hazard: "longsor", hazards: ["longsor"] }), candidates)).toBe("c");
    expect(matchIncidentForOfficialRow(row({ hazard: "gempa", hazards: ["gempa"] }), candidates)).toBeNull();
  });

  it("kabupaten dan kota bernama sama (Kab. Bima vs Kota Bima) tidak dicampur; di luar jendela waktu tidak cocok", () => {
    expect(matchIncidentForOfficialRow(row({ regency: "Kab. Bima", province: "Nusa Tenggara Barat" }), candidates)).toBeNull();
    expect(matchIncidentForOfficialRow(row({ regency: "Kota Bima", province: "Nusa Tenggara Barat" }), candidates)).toBe("d");
    expect(matchIncidentForOfficialRow(row({ docDate: "2026-12-30" }), candidates)).toBeNull();
  });
});

describe("penerapan baris DISAHKAN pada penilaian dampak", () => {
  it("angka laporan resmi menjadi basis RESMI berlabel 'diinput manual' dan tidak menyentuh Status Resmi", () => {
    const base = liveIncident("live_apply", { officialStatus: null });
    const applied = applyOfficialRowsToIncident(base, [row({ values: { jiwaTerdampak: 472, kkTerdampak: 118, mengungsiKk: 2 } })], Date.parse(NOW_ISO));
    const jiwa = applied.impactAssessment?.fields.jiwaTerdampak;
    expect(jiwa?.basis).toBe("RESMI");
    expect(jiwa?.min).toBe(472);
    expect(jiwa?.evidence[0]?.sourceName).toBe("BNPB (diinput manual)");
    expect(applied.impactAssessment?.fields.mengungsiKk?.basis).toBe("RESMI");
    expect(applied.officialStatus).toBeNull();
    expect(applied.affected).toBe(472);
  });

  it("baris tanpa angka atau berstatus bukan DISAHKAN tidak mengubah insiden", () => {
    const base = liveIncident("live_apply2");
    expect(applyOfficialRowsToIncident(base, [row({ status: "USULAN" })], Date.parse(NOW_ISO))).toBe(base);
    expect(applyOfficialRowsToIncident(base, [row({ status: "DITOLAK" })], Date.parse(NOW_ISO))).toBe(base);
    expect(applyOfficialRowsToIncident(base, [row({ values: {} })], Date.parse(NOW_ISO))).toBe(base);
  });

  it("label sumber: BNPB bila penerbit kosong/BNPB, BPBD tetap menyebut BPBD", () => {
    expect(officialSourceLabel(null)).toBe("BNPB (diinput manual)");
    expect(officialSourceLabel("BNPB")).toBe("BNPB (diinput manual)");
    expect(officialSourceLabel("BPBD Kabupaten Bima")).toBe("BPBD Kabupaten Bima (diinput manual)");
  });
});

describe("penyimpanan: baris lahir USULAN, pengesahan manusia, tidak ada pengesahan ulang", () => {
  let jaksel: OfficialImportRow;
  let bima: OfficialImportRow;
  let padang: OfficialImportRow;
  let antah: OfficialImportRow;

  it("mengimpor baris sebagai USULAN dan idempoten saat ditempel ulang", async () => {
    const { db } = await getReadyOpsDb();
    const parsed = parseOfficialReportTable(REPORT);
    expect(parsed.rows).toHaveLength(4);
    const first = await importOfficialReport(db, parsed, { nowIso: NOW_ISO });
    expect(first.rows.every((r) => r.status === "USULAN")).toBe(true);
    expect(first.newCount).toBe(4);
    const again = await importOfficialReport(db, parsed, { nowIso: "2026-12-13T09:00:00.000Z" });
    expect(again.newCount).toBe(0);
    expect(again.existingCount).toBe(4);
    const all = await listOfficialRows(db);
    expect(all).toHaveLength(4);
    jaksel = all.find((r) => r.regency === "Jakarta Selatan") as OfficialImportRow;
    bima = all.find((r) => r.regency === "Kab. Bima") as OfficialImportRow;
    padang = all.find((r) => r.regency === "Kab. Padang Pariaman") as OfficialImportRow;
    antah = all.find((r) => r.regency === "Kab. Antah Berantah") as OfficialImportRow;
    expect(jaksel.sourceLabel).toBe("BNPB (diinput manual)");
    expect(jaksel.docDate).toBe("2026-12-13");
    // USULAN tidak pernah menjadi bidang RESMI.
    expect((await loadRatifiedRowsByIncident(db, ["live_n2510_jaksel"])).size).toBe(0);
  });

  it("koreksi nilai hanya pada USULAN; nilai tidak sah ditolak", async () => {
    const { db } = await getReadyOpsDb();
    const ok = await updateOfficialRow(db, padang.id, { values: { jiwaTerdampak: 470, mengungsiKk: null } });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.row.values.jiwaTerdampak).toBe(470);
      expect(ok.row.values.mengungsiKk).toBeUndefined();
    }
    const bad = await updateOfficialRow(db, padang.id, { values: { jiwaTerdampak: -3 } });
    expect(bad.ok).toBe(false);
    const decimal = await updateOfficialRow(db, padang.id, { values: { jiwaTerdampak: 12.5 } });
    expect(decimal.ok).toBe(false);
    const unknown = await updateOfficialRow(db, padang.id, { values: { bukanBidang: 1 } as never });
    expect(unknown.ok).toBe(false);
  });

  it("DISAHKAN pada baris yang cocok menautkan ke insiden yang ada (bukan membuat baru)", async () => {
    const { db } = await getReadyOpsDb();
    const result = await decideOfficialRow(db, jaksel.id, "DISAHKAN", { role: "koordinator_sleman", userId: null, nowIso: NOW_ISO });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.row.status).toBe("DISAHKAN");
    expect(result.row.incidentId).toBe("live_n2510_jaksel");
    expect(result.row.createdIncident).toBe(false);
    const ratified = await loadRatifiedRowsByIncident(db, ["live_n2510_jaksel"]);
    expect(ratified.get("live_n2510_jaksel")?.[0]?.values.jiwaTerdampak).toBe(140);
  });

  it("DISAHKAN tanpa insiden cocok membuat insiden baru bersumber 'BNPB (diinput manual)' tanpa Status Resmi", async () => {
    const { db } = await getReadyOpsDb();
    const result = await decideOfficialRow(db, bima.id, "DISAHKAN", { role: "admin_pusat", userId: null, nowIso: NOW_ISO });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.row.createdIncident).toBe(true);
    expect(result.row.incidentId).toMatch(/^live_impor_/);
    const [stored] = await db.select().from(liveIncidents).where(eq(liveIncidents.id, result.row.incidentId as string));
    expect(stored.hazardType).toBe("banjir");
    expect(stored.officialStatus).toBeNull();
    expect(stored.province).toBe("Nusa Tenggara Barat");
    expect(stored.metadataJson).toContain("BNPB (diinput manual)");
    expect(stored.affectedEstimate).toBe(422);
  });

  it("wilayah yang tidak dikenali gazetteer dan tanpa insiden cocok tidak bisa disahkan (tetap USULAN)", async () => {
    const { db } = await getReadyOpsDb();
    const result = await decideOfficialRow(db, antah.id, "DISAHKAN", { role: "admin_pusat", userId: null, nowIso: NOW_ISO });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("WILAYAH_TIDAK_DIKENALI");
    const [stored] = await db.select().from(officialImportRow).where(eq(officialImportRow.id, antah.id));
    expect(stored.status).toBe("USULAN");
  });

  it("DITOLAK tidak menjadi bidang RESMI; baris yang sudah diputuskan tidak dapat diputuskan ulang atau diedit", async () => {
    const { db } = await getReadyOpsDb();
    const rejected = await decideOfficialRow(db, antah.id, "DITOLAK", { role: "admin_pusat", userId: null, nowIso: NOW_ISO });
    expect(rejected.ok).toBe(true);
    const again = await decideOfficialRow(db, antah.id, "DISAHKAN", { role: "admin_pusat", userId: null, nowIso: NOW_ISO });
    expect(again.ok).toBe(false);
    const edit = await updateOfficialRow(db, jaksel.id, { values: { jiwaTerdampak: 1 } });
    expect(edit.ok).toBe(false);
  });
});

describe("pencabutan pengesahan (koreksi kesalahan manusia)", () => {
  it("DISAHKAN dapat dicabut: angka RESMI hilang dari pembacaan dan insiden buatan impor ikut dihapus; keputusan lain tetap final", async () => {
    const { db } = await getReadyOpsDb();
    const parsed = parseOfficialReportTable(
      ["Laporan - BNPB", ["Provinsi", "Kabupaten/Kota", "Kejadian", "KK", "Jiwa"].join(T), ["Nusa Tenggara Barat", "Kab. Dompu", "Banjir", "23", "90"].join(T)].join("\n")
    );
    const imported = await importOfficialReport(db, parsed, { nowIso: "2026-12-13T09:30:00.000Z", });
    const target = imported.rows[0];
    const ratified = await decideOfficialRow(db, target.id, "DISAHKAN", { role: "admin_pusat", userId: null, nowIso: NOW_ISO });
    expect(ratified.ok).toBe(true);
    if (!ratified.ok) return;
    expect(ratified.created).toBe(true);
    const incidentId = ratified.incidentId as string;
    expect((await loadRatifiedRowsByIncident(db, [incidentId])).size).toBe(1);

    const withdrawn = await decideOfficialRow(db, target.id, "DITOLAK", { role: "admin_pusat", userId: null, nowIso: "2026-12-13T10:00:00.000Z" });
    expect(withdrawn.ok).toBe(true);
    if (!withdrawn.ok) return;
    expect(withdrawn.row.status).toBe("DITOLAK");
    expect(withdrawn.withdrawn).toBe(true);
    expect((await loadRatifiedRowsByIncident(db, [incidentId])).size).toBe(0);
    const remaining = await db.select().from(liveIncidents).where(eq(liveIncidents.id, incidentId));
    expect(remaining).toHaveLength(0);

    const again = await decideOfficialRow(db, target.id, "DISAHKAN", { role: "admin_pusat", userId: null, nowIso: NOW_ISO });
    expect(again.ok).toBe(false);
  });

  it("mencabut baris yang ditautkan ke insiden umpan tidak menghapus insiden itu", async () => {
    const { db } = await getReadyOpsDb();
    const parsed = parseOfficialReportTable(
      ["Laporan - BNPB", "Tanggal laporan: 13 Desember 2026", ["Provinsi", "Kabupaten/Kota", "Kejadian", "KK", "Jiwa"].join(T), ["DKI Jakarta", "Jakarta Selatan", "Banjir", "12", "77"].join(T)].join("\n")
    );
    const imported = await importOfficialReport(db, parsed, { nowIso: "2026-12-13T09:45:00.000Z" });
    const ratified = await decideOfficialRow(db, imported.rows[0].id, "DISAHKAN", { role: "admin_pusat", userId: null, nowIso: NOW_ISO });
    expect(ratified.ok && ratified.created).toBe(false);
    const withdrawn = await decideOfficialRow(db, imported.rows[0].id, "DITOLAK", { role: "admin_pusat", userId: null, nowIso: NOW_ISO });
    expect(withdrawn.ok).toBe(true);
    const kept = await db.select().from(liveIncidents).where(eq(liveIncidents.id, "live_n2510_jaksel"));
    expect(kept).toHaveLength(1);
  });
});
describe("rute: sesi login nyata, peran berwenang, audit berantai, pagar privasi", () => {
  const fakePhone = ["0812", "3456", "7890"].join("");

  async function call(method: string, url: string, body: unknown, headers: Record<string, string>): Promise<{ status: number; body: any }> {
    const init: RequestInit = { method, headers: { "content-type": "application/json", ...headers } };
    if (body !== undefined) init.body = JSON.stringify(body);
    const request = new NextRequest(`http://localhost${url}`, init as ConstructorParameters<typeof NextRequest>[1]);
    if (url.includes("/api/v1/live/official-import/") && method === "PATCH") {
      const { PATCH } = await import("@/app/api/v1/live/official-import/[id]/route");
      const id = decodeURIComponent(url.split("/").pop() as string);
      const response = await PATCH(request, { params: Promise.resolve({ id }) });
      return { status: response.status, body: await response.json() };
    }
    const mod = await import("@/app/api/v1/live/official-import/route");
    const response = method === "POST" ? await mod.POST(request) : await mod.GET(request);
    return { status: response.status, body: await response.json() };
  }

  it("tanpa sesi login: 401; peran relawan (tanpa kewenangan): 403", async () => {
    const noSession = await call("POST", "/api/v1/live/official-import", { text: REPORT }, {});
    expect(noSession.status).toBe(401);
    const relawan = await call("POST", "/api/v1/live/official-import", { text: REPORT }, await liveSessionHeaders("relawan_sleman"));
    expect(relawan.status).toBe(403);
  });

  it("menempel teks berisi nomor telepon: disamarkan, tidak tersimpan, ada peringatan; baris tetap USULAN", async () => {
    const headers = await liveSessionHeaders("admin_pusat");
    const text = [
      "Laporan Penanganan - BPBD Provinsi Uji",
      `CP: Fulan ${fakePhone}`,
      ["Provinsi", "Kabupaten/Kota", "Kejadian", "KK", "Jiwa", "Catatan"].join(T),
      ["Jawa Timur", "Kab. Trenggalek", "Tanah Longsor", "11", "17", `hubungi ${fakePhone}`].join(T),
    ].join("\n");
    const res = await call("POST", "/api/v1/live/official-import", { text }, headers);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.privacy.masked).toBeGreaterThanOrEqual(1);
    expect(res.body.privacy.contactLinesDropped).toBe(1);
    expect(res.body.rows[0].status).toBe("USULAN");
    const { db } = await getReadyOpsDb();
    const stored = JSON.stringify(await db.select().from(officialImportRow));
    expect(stored).not.toContain(fakePhone);
    expect(stored).not.toContain("Fulan");
    expect(res.body.notice).toMatch(/input manual/i);
  });

  it("pengesahan lewat PATCH: butuh sesi berwenang, tercatat audit berantai tanpa teks bebas, rantai hash utuh", async () => {
    const headers = await liveSessionHeaders("koordinator_sleman");
    const list = await call("GET", "/api/v1/live/official-import", undefined, headers);
    expect(list.status).toBe(200);
    expect(list.body.canManage).toBe(true);
    const target = (list.body.rows as Array<{ id: string; regency: string; status: string }>).find((r) => r.regency === "Kab. Trenggalek" && r.status === "USULAN");
    expect(target).toBeDefined();
    const denied = await call("PATCH", `/api/v1/live/official-import/${target?.id}`, { decision: "DISAHKAN" }, await liveSessionHeaders("relawan_sleman"));
    expect(denied.status).toBe(403);
    const ok = await call("PATCH", `/api/v1/live/official-import/${target?.id}`, { decision: "DISAHKAN" }, headers);
    expect(ok.status).toBe(200);
    expect(ok.body.row.status).toBe("DISAHKAN");
    expect(ok.body.banner).toBe("Pengesahan demo, bukan pengesahan resmi MDMC");
    const { db } = await getReadyOpsDb();
    const audit = await verifyOpsAuditChain(db);
    expect(audit.intact).toBe(true);
    const logs = await db.select().from(auditLogsOps).where(eq(auditLogsOps.action, "official_import.ratified"));
    expect(logs).toHaveLength(1);
    expect(logs[0].entityType).toBe("official_import_row");
    expect(logs[0].detailJson).not.toMatch(/Trenggalek|Fulan/);
  });

  it("koreksi nilai lewat PATCH sebelum pengesahan", async () => {
    const headers = await liveSessionHeaders("admin_pusat");
    const list = await call("GET", "/api/v1/live/official-import?status=USULAN", undefined, headers);
    const target = (list.body.rows as Array<{ id: string }>)[0];
    expect(target).toBeDefined();
    const res = await call("PATCH", `/api/v1/live/official-import/${target.id}`, { values: { jiwaTerdampak: 99 } }, headers);
    expect(res.status).toBe(200);
    expect(res.body.row.values.jiwaTerdampak).toBe(99);
    expect(res.body.row.status).toBe("USULAN");
  });
});
