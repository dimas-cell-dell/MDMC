/**
 * N25-9 - Briefing Pagi & Tanya Data Live memakai penilaian dampak tunggal: tiap angka dikutip dengan bidang + dasar +
 * sumber; tanpa angka => penolakan jujur (bukan nol); "Tiga hal yang perlu diputuskan hari ini" dari Kartu Tindakan.
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { clientOfDb } from "@/lib/audit/opsAudit";
import { answerQuestion } from "@/lib/briefing/ask";
import { composeBriefing } from "@/lib/briefing/compose";
import type { BriefingInput } from "@/lib/briefing/types";
import { impactCitations } from "@/lib/live/impact/impactView";
import * as briefingRoute from "@/app/api/v1/briefing/route";
import type { Briefing } from "@/lib/briefing/types";
import { makeAssessment } from "./helpers/impactFixture";

const SAVED = { db: process.env.MDIS_DB_URL, ops: process.env.MDIS_OPS_DB_URL };

function baseInput(): BriefingInput {
  return {
    mode: "live",
    nowIso: "2026-12-13T06:00:00.000Z",
    worldHhmm: null,
    incidents: [],
    unverifiedCount: 0,
    overnight: null,
    siaga: [],
    official: { entries: [], note: "x" },
    responseClass: { value: null, rasioDaerahPct: null, rasioWilayahPct: null },
    capacity: { unknownCount: null, totalCount: null },
    followUps: [],
    hoaxes: null,
    hydro: null,
    deadSources: null,
    impact: null,
    needs: null,
    donation: null,
    units: [],
  };
}

describe("N25-9 - kutipan dampak", () => {
  it("mengutip bidang dengan dasar, keyakinan, sumber, dan waktu; TIDAK_ADA tidak dikutip", () => {
    const a = makeAssessment("live_x", { jiwaTerdampak: { min: 1200, max: 1800, basis: "DILAPORKAN", sourceName: "Antara (fixture)" }, mengungsiJiwa: { min: 0, basis: "TIDAK_ADA" } });
    const cites = impactCitations(a);
    expect(cites).toHaveLength(1);
    expect(cites[0]!.line).toContain("Jiwa terdampak");
    expect(cites[0]!.line).toContain("DILAPORKAN");
    expect(cites[0]!.line).toContain("Antara (fixture)");
    expect(cites[0]!.line).toMatch(/keyakinan \d+%/);
    expect(impactCitations(undefined)).toEqual([]);
  });
});

describe("N25-9 - komposer Briefing Live", () => {
  it("bagian keputusan hari ini bertanda Internal MDMC (usulan), memuat prioritas, dan tidak ada pada Simulasi", () => {
    const input = baseInput();
    input.decisions = {
      items: [{ rank: 1, priority: "SEGERA", headline: "Konfirmasi tinggi air lewat ground check", why: "Angka tinggi air berbasis laporan media.", dueBy: "2026-12-13T08:00:00.000Z", numbersUnconfirmed: true, incidentId: "live_a" }],
      emptyNote: null,
    };
    const live = composeBriefing(input);
    const item = live.items.find((i) => i.section === "keputusan_hari_ini");
    expect(item).toBeDefined();
    expect(item!.text).toContain("Internal MDMC (usulan)");
    expect(item!.text).toContain("SEGERA");
    expect(item!.text).toContain("angka belum terverifikasi");
    const sim = composeBriefing({ ...baseInput(), mode: "simulation" });
    expect(sim.items.some((i) => i.section === "keputusan_hari_ini")).toBe(false);
  });

  it("tanpa keputusan: catatan kosong yang jujur, bukan angka nol", () => {
    const input = baseInput();
    input.decisions = { items: [], emptyNote: "Belum ada hal yang perlu diputuskan dari kartu tindakan Mode Live." };
    const item = composeBriefing(input).items.find((i) => i.section === "keputusan_hari_ini");
    expect(item!.text).toContain("Belum ada hal yang perlu diputuskan");
    expect(item!.text).not.toMatch(/\b0\b|NaN|undefined/);
  });

  it("butir dampak Live: dengan angka => kutipan sumber; tanpa angka => 'Belum ada angka dampak'", () => {
    const input = baseInput();
    const a = makeAssessment("live_a", { jiwaTerdampak: { min: 1200, max: 1800, sourceName: "Antara (fixture)" } });
    input.incidents = [
      { id: "live_a", title: "Banjir A", hazardLabel: "banjir", lifecycle: "AKTIF_TERKONFIRMASI", affected: null, displaced: null, href: "/kejadian", impact: { headlineText: "1.200–1.800 jiwa", hasNumber: true, citations: impactCitations(a) } },
      { id: "live_b", title: "Longsor B", hazardLabel: "longsor", lifecycle: "AKTIF_TERKONFIRMASI", affected: null, displaced: null, href: "/kejadian", impact: { headlineText: "Belum ada angka dampak", hasNumber: false, citations: [] } },
    ];
    const items = composeBriefing(input).items.filter((i) => i.id.startsWith("kejadian-dampak-live-"));
    expect(items).toHaveLength(2);
    expect(items[0]!.text).toContain("Antara (fixture)");
    expect(items[1]!.text).toContain("Belum ada angka dampak");
    expect(items[1]!.text).not.toMatch(/\b0 (jiwa|orang)/);
  });
});

describe("N25-9 - Tanya Data Live", () => {
  it("menjawab jumlah terdampak dengan bidang + sumber; tanpa angka menolak jujur", () => {
    const input = baseInput();
    const a = makeAssessment("live_a", { jiwaTerdampak: { min: 1200, max: 1800, sourceName: "Antara (fixture)" } });
    input.incidents = [{ id: "live_a", title: "Banjir A", hazardLabel: "banjir", lifecycle: "AKTIF_TERKONFIRMASI", affected: null, displaced: null, href: "/kejadian", impact: { headlineText: "x", hasNumber: true, citations: impactCitations(a) } }];
    const ok = answerQuestion("Berapa orang terdampak?", input);
    expect(ok.answer).toContain("Jiwa terdampak");
    expect(ok.answer).toContain("Antara (fixture)");
    expect(ok.sources.length).toBeGreaterThan(0);

    const none = answerQuestion("Berapa jumlah pengungsi?", input);
    expect(none.answer).toContain("Belum ada angka dampak");
    expect(none.answer).not.toMatch(/\b0 (jiwa|orang)/);
  });
});

describe("N25-9 - rute Briefing Live", () => {
  beforeEach(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    delete process.env.MDIS_OPS_DB_URL;
    await resetGlobalDbForTests();
    const { db } = await getReadyDb();
    await seedDatabase(db);
  });
  afterAll(async () => {
    await resetGlobalDbForTests();
    for (const [key, value] of [["MDIS_DB_URL", SAVED.db], ["MDIS_OPS_DB_URL", SAVED.ops]] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("kejadian aktif tanpa angka: bagian keputusan ada, dampak 'Belum ada angka dampak', tanpa angka tebakan", async () => {
    const { db } = await getReadyOpsDb();
    const stamp = new Date(Date.now() - 2 * 3_600_000).toISOString();
    await clientOfDb(db).execute({
      sql: `INSERT INTO live_incidents (id, title, hazard_type, province, regency, lat, lng, lifecycle_status, official_status, first_seen_at, last_seen_at, event_time, affected_estimate, displaced_estimate)
            VALUES ('live_n25', 'Banjir uji N25', 'banjir', 'DI Yogyakarta', 'Sleman', -7.7, 110.4, 'AKTIF_TERKONFIRMASI', NULL, ?, ?, ?, 9999, 8888)`,
      args: [stamp, stamp, stamp],
    });
    const res = await briefingRoute.GET(new NextRequest("http://127.0.0.1:3000/api/v1/briefing?mode=live"));
    const json = (await res.json()) as { ok: boolean; briefing: Briefing };
    expect(res.status).toBe(200);
    const text = json.briefing.sentences.join(" ");
    expect(text).not.toContain("9.999");
    expect(text).not.toContain("8.888");
    expect(json.briefing.items.some((i) => i.section === "keputusan_hari_ini")).toBe(true);
    expect(text).toContain("Belum ada angka dampak");
  });
});
