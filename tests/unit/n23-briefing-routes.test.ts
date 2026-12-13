/**
 * N23-1 - pemuat & rute Briefing Pagi / Tanya Data: Simulasi memakai fakta dunia (angka sama dengan `facts.ts`), Live
 * membaca opsDb tanpa jaringan; sidik jejak tetap; Status Resmi manual tetap terpisah; bagian tanpa data ditahan jujur.
 * Hermetik (`:memory:`).
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { clientOfDb } from "@/lib/audit/opsAudit";
import { fmtNum } from "@/lib/briefing/compose";
import { saveHydroObservations } from "@/lib/hydro/store";
import { getAvailableSources } from "@/lib/live/sourceRegistry";
import { openWorkspace, saveAar } from "@/lib/postdisaster/store";
import { upsertResource } from "@/lib/resources/registry";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { getWorldOperationalFacts } from "@/lib/world/facts";
import { computeFingerprint } from "@/lib/world/fingerprint";
import * as briefingRoute from "@/app/api/v1/briefing/route";
import * as askRoute from "@/app/api/v1/briefing/ask/route";
import * as officialRoute from "@/app/api/v1/siaga/official-status/route";
import type { Briefing } from "@/lib/briefing/types";

const SAVED = { db: process.env.MDIS_DB_URL, ops: process.env.MDIS_OPS_DB_URL };
const BASE = "http://127.0.0.1:3000";
const DEMO = { "x-mdis-role": "operator_diy" };

function req(path: string, method = "GET", headers: Record<string, string> = {}, body?: unknown): NextRequest {
  return new NextRequest(`${BASE}${path}`, {
    method,
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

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

async function getBriefing(mode: "simulation" | "live"): Promise<{ status: number; json: { ok: boolean; briefing: Briefing } }> {
  const res = await briefingRoute.GET(req(`/api/v1/briefing?mode=${mode}`));
  return { status: res.status, json: (await res.json()) as { ok: boolean; briefing: Briefing } };
}

async function ask(question: unknown, mode = "simulation") {
  const res = await askRoute.POST(req("/api/v1/briefing/ask", "POST", {}, { question, mode }));
  return { status: res.status, json: (await res.json()) as { ok: boolean; result: { ok: boolean; templateId: string | null; answer: string; sources: { href: string }[]; suggestions: string[] } } };
}

describe("N23-1 - Simulasi", () => {
  it("angka briefing sama dengan facts.ts; Siaga internal berlabel usulan; cuaca Live ditahan; sidik jejak tetap", async () => {
    const { db } = await getReadyDb();
    await resetWorld(db, 2026);
    await advanceTo(db, "22:00");
    const before = await computeFingerprint(db);
    const facts = await getWorldOperationalFacts(db);

    const { status, json } = await getBriefing("simulation");
    expect(status).toBe(200);
    expect(json.briefing.dataLabel).toBe("SIMULASI");
    const text = json.briefing.sentences.join(" ");
    expect(facts.combinedImpact).not.toBeNull();
    expect(text).toContain(fmtNum(facts.combinedImpact!.affectedPeople));
    expect(text).toContain(fmtNum(facts.combinedImpact!.displacedPeople));
    expect(text).not.toMatch(/\bNaN\b|undefined|\[object|\bnull\b/);

    const siaga = json.briefing.items.find((item) => item.section === "siaga_resmi")!;
    expect(siaga.internal?.badge).toBe("Internal MDMC (usulan)");
    expect(siaga.official?.columnTitle).toBe("Status Resmi");
    expect(json.briefing.held.some((held) => held.section === "cuaca_hidrologi")).toBe(true);
    for (const item of json.briefing.items) expect(item.sources.length).toBeGreaterThanOrEqual(1);

    const again = await getBriefing("simulation");
    expect(JSON.stringify(again.json)).toBe(JSON.stringify(json));
    const after = await computeFingerprint(db);
    expect(after.fingerprint).toBe(before.fingerprint);
    expect(after.eventCount).toBe(before.eventCount);
  });

  it("awal hari (belum ada dampak): jujur 'belum ada kejadian aktif', tanpa NaN/0 sebagai placeholder", async () => {
    const { db } = await getReadyDb();
    await resetWorld(db, 2026);
    const { json } = await getBriefing("simulation");
    const kejadian = json.briefing.items.find((item) => item.id === "kejadian-aktif")!;
    expect(kejadian.text).toMatch(/Belum ada kejadian aktif/);
    expect(json.briefing.sentences.join(" ")).not.toMatch(/\bNaN\b|undefined|\[object|\bnull\b/);
  });

  it("Status Resmi yang dicatat manusia tampil di kolom resmi, bukan di kolom internal", async () => {
    const { db } = await getReadyDb();
    await resetWorld(db, 2026);
    await advanceTo(db, "10:00");
    const res = await officialRoute.POST(req("/api/v1/siaga/official-status", "POST", DEMO, { kabupaten: "Sleman", agency: "BMKG", statusText: "Hujan lebat berpotensi banjir" }));
    expect(res.status).toBe(200);
    const siaga = (await getBriefing("simulation")).json.briefing.items.find((item) => item.section === "siaga_resmi")!;
    expect(siaga.official?.text).toMatch(/BMKG/);
    expect(siaga.official?.text).toMatch(/Hujan lebat berpotensi banjir/);
    expect(siaga.internal?.text).not.toMatch(/Hujan lebat berpotensi banjir/);
  });

  it("tindak lanjut AAR yang lewat tenggat muncul bersama penanggung jawab berjabatan", async () => {
    const { db } = await getReadyDb();
    await resetWorld(db, 2026);
    await advanceTo(db, "22:00");
    const incident = "sim_banjir_kali_code";
    await openWorkspace(db, "simulation", { incidentId: incident, title: "Banjir Kali Code", hazard: "banjir" }, "operator_diy", "2026-12-07T22:00:00+07:00");
    const saved = await saveAar(db, "simulation", incident, { actions: [{ text: "Perbarui peta jalur evakuasi", ownerTitle: "Koordinator Logistik", dueDate: "2026-12-01" }] }, "operator_diy", "2026-12-07T22:00:00+07:00");
    expect(saved.ok).toBe(true);
    const item = (await getBriefing("simulation")).json.briefing.items.find((entry) => entry.section === "tindak_lanjut")!;
    expect(item.text).toMatch(/Perbarui peta jalur evakuasi/);
    expect(item.text).toMatch(/Koordinator Logistik/);
    expect(item.sources.some((source) => source.href === `/arsip/${incident}`)).toBe(true);
  });

  it("mode tidak dikenal => Simulasi (bawaan aman)", async () => {
    const res = await briefingRoute.GET(req("/api/v1/briefing?mode=apa-saja"));
    const json = (await res.json()) as { briefing: Briefing };
    expect(json.briefing.mode).toBe("simulation");
  });
});

describe("N23-1 - Live (tanpa jaringan)", () => {
  async function liveInsert(id: string, lifecycle: string, hoursAgo: number, title = "Banjir uji Live") {
    const { db } = await getReadyOpsDb();
    const stamp = new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
    await clientOfDb(db).execute({
      sql: `INSERT INTO live_incidents (id, title, hazard_type, province, regency, lat, lng, lifecycle_status, official_status, first_seen_at, last_seen_at, event_time)
            VALUES (?, ?, 'banjir', 'DI Yogyakarta', 'Sleman', -7.7, 110.4, ?, ?, ?, ?, ?)`,
      args: [id, title, lifecycle, id === "live_resmi" ? "BMKG: Waspada" : null, stamp, stamp, stamp],
    });
  }

  it("ops kosong: label LIVE, kalimat jujur, bagian tanpa data ditahan, tanpa angka tebakan", async () => {
    const { status, json } = await getBriefing("live");
    expect(status).toBe(200);
    expect(json.briefing.dataLabel).toBe("LIVE");
    expect(json.briefing.items.find((item) => item.id === "kejadian-aktif")?.text).toMatch(/Belum ada kejadian aktif/);
    const held = json.briefing.held.map((entry) => entry.section);
    expect(held).toEqual(expect.arrayContaining(["hoaks", "kapasitas", "cuaca_hidrologi"]));
    expect(json.briefing.sentences.join(" ")).not.toMatch(/\bNaN\b|undefined|\[object|\bnull\b/);
  });

  it("insiden aktif tampil; verifikasi tertunda dihitung terpisah; arsip tidak aktif; Status Resmi dari kolom resmi insiden", async () => {
    await liveInsert("live_a", "AKTIF_TERKONFIRMASI", 2, "Banjir di Kecamatan Uji");
    await liveInsert("live_resmi", "PEMANTAUAN_LANJUTAN", 30, "Hujan lebat Uji");
    await liveInsert("live_v", "PERLU_VERIFIKASI", 1, "Laporan belum terverifikasi");
    await liveInsert("live_x", "SELESAI_ARSIP", 3, "Kejadian selesai");
    const { json } = await getBriefing("live");
    const kejadian = json.briefing.items.filter((item) => item.section === "kejadian").map((item) => item.text).join(" ");
    expect(kejadian).toMatch(/Banjir di Kecamatan Uji/);
    expect(kejadian).toMatch(/Hujan lebat Uji/);
    expect(kejadian).not.toMatch(/Kejadian selesai/);
    expect(kejadian).not.toMatch(/Laporan belum terverifikasi/);
    expect(kejadian).toMatch(/menunggu verifikasi/);
    const siaga = json.briefing.items.find((item) => item.section === "siaga_resmi")!;
    expect(siaga.official?.text).toMatch(/BMKG/);
    expect(siaga.official?.text).toMatch(/Waspada/);
    expect(siaga.internal?.text).not.toMatch(/BMKG/);
  });

  it("hidrologi tersimpan, sumber mati, dan kapasitas unknown dibaca dari opsDb", async () => {
    const { db: ops } = await getReadyOpsDb();
    const now = new Date();
    await saveHydroObservations(
      ops,
      [{ stationId: "opak-hujan", river: "Kali Opak", metric: "hujan_1j", level: 18.5, unit: "mm", thresholdSiaga: null, thresholdAwas: null, observedAt: new Date(now.getTime() - 3_600_000).toISOString(), sourceName: "Open-Meteo", dataOrigin: "analisis_model" }],
      now
    );
    const source = getAvailableSources()[0];
    await clientOfDb(ops).execute({
      sql: "INSERT INTO source_health_state (source_id, first_tracked_ms, last_status, last_status_ms, updated_at_ms) VALUES (?, ?, 'offline', ?, ?)",
      args: [source.id, now.getTime() - 86_400_000, now.getTime() - 60_000, now.getTime() - 60_000],
    });
    await upsertResource(ops, { unitId: "pdm_sleman", kind: "perahu", qty: 3, status: "tersedia" }, { userId: "usr_uji", roleId: "operator_diy" }, new Date(now.getTime() - 200 * 3_600_000));
    await upsertResource(ops, { unitId: "pdm_bantul", kind: "perahu", qty: 2, status: "tersedia" }, { userId: "usr_uji", roleId: "operator_diy" }, now);

    const { json } = await getBriefing("live");
    const cuaca = json.briefing.items.filter((item) => item.section === "cuaca_hidrologi").map((item) => item.text).join(" ");
    expect(cuaca).toMatch(/Kali Opak/);
    expect(cuaca).toMatch(/18,5/);
    expect(cuaca).toMatch(/analisis model/);
    expect(cuaca).toContain(source.name);
    const kapasitas = json.briefing.items.find((item) => item.section === "kapasitas")!;
    expect(kapasitas.text).toMatch(/1 dari 2/);
    expect(kapasitas.text).toMatch(/tidak dihitung tersedia/);
  });

  it("Live tidak menyentuh dunia simulasi (sidik jejak tetap)", async () => {
    const { db } = await getReadyDb();
    await resetWorld(db, 2026);
    await advanceTo(db, "22:00");
    const before = await computeFingerprint(db);
    await getBriefing("live");
    expect((await computeFingerprint(db)).fingerprint).toBe(before.fingerprint);
  });
});

describe("N23-1 - rute Tanya Data", () => {
  it("menjawab dengan sumber; di luar cakupan => jawaban jujur + saran; masukan tidak sah => 400/422", async () => {
    const { db } = await getReadyDb();
    await resetWorld(db, 2026);
    await advanceTo(db, "22:00");
    const facts = await getWorldOperationalFacts(db);

    const answered = await ask("Berapa orang terdampak?");
    expect(answered.status).toBe(200);
    expect(answered.json.result.ok).toBe(true);
    expect(answered.json.result.templateId).toBe("jumlah_terdampak");
    expect(answered.json.result.answer).toContain(fmtNum(facts.combinedImpact!.affectedPeople));
    expect(answered.json.result.sources.length).toBeGreaterThanOrEqual(1);

    const out = await ask("Siapa pemenang piala dunia 1990?");
    expect(out.status).toBe(200);
    expect(out.json.result.ok).toBe(false);
    expect(out.json.result.answer).toBe("Belum dapat dijawab dari data yang ada");
    expect(out.json.result.suggestions.length).toBeGreaterThanOrEqual(3);

    expect((await ask(42 as unknown)).status).toBe(422);
    expect((await ask("")).status).toBe(422);
    const bad = await askRoute.POST(new NextRequest(`${BASE}/api/v1/briefing/ask`, { method: "POST", headers: { "content-type": "application/json" }, body: "{rusak" }));
    expect(bad.status).toBe(400);
  });

  it("pertanyaan kewenangan/pasal tidak dijawab dan diarahkan ke Pustaka Aturan", async () => {
    const out = await ask("Pasal berapa yang membolehkan MDMC menginstruksikan PCM?");
    expect(out.json.result.ok).toBe(false);
    expect(JSON.stringify(out.json)).toMatch(/Pustaka Aturan/);
    expect(out.json.result.answer).not.toMatch(/Pasal \d/);
  });
});
