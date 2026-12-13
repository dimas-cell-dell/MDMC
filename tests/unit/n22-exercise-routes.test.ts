/**
 * N22-3 - rute Mode Latihan: alur buat -> inject -> keputusan -> selesai -> laporan; instruksi MDMC => 422 dan dihitung
 * kesalahan; kunci jawaban tidak bocor sebelum selesai; RBAC; isolasi (tidak menulis world_events, sidik jejak tetap,
 * dikosongkan reset dunia). Hermetik (`:memory:`).
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { clientOfDb } from "@/lib/audit/opsAudit";
import { buildExerciseScript } from "@/lib/engines/exercise";
import { resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import * as listRoute from "@/app/api/v1/exercise/route";
import * as viewRoute from "@/app/api/v1/exercise/[exerciseId]/route";
import * as decideRoute from "@/app/api/v1/exercise/[exerciseId]/decide/route";
import * as advanceRoute from "@/app/api/v1/exercise/[exerciseId]/advance/route";
import * as finishRoute from "@/app/api/v1/exercise/[exerciseId]/finish/route";
import * as reportRoute from "@/app/api/v1/exercise/[exerciseId]/report/route";

const SAVED = { db: process.env.MDIS_DB_URL, ops: process.env.MDIS_OPS_DB_URL };
const BASE = "http://127.0.0.1:3000";
const DEMO = { "x-mdis-role": "operator_diy" };
const SCENARIO = "sim_banjir_kali_code";

function req(path: string, method: string, headers: Record<string, string> = {}, body?: unknown): NextRequest {
  return new NextRequest(`${BASE}${path}`, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
}
const ctx = (id: string) => ({ params: Promise.resolve({ exerciseId: id }) });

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

interface ViewJson {
  ok: boolean;
  exercise: { id: string; status: string; currentIndex: number; scenarioId: string };
  injects: Array<{ index: number; title: string; options: Array<{ id: string; label: string; correct?: boolean; violation?: string | null }> }>;
  decisions: Array<{ injectIndex: number }>;
  scorecard: { score: number; violations: number } | null;
}

async function create(variation = 1): Promise<string> {
  const res = await listRoute.POST(req("/api/v1/exercise", "POST", DEMO, { scenarioId: SCENARIO, variation }));
  expect(res.status).toBe(201);
  return ((await res.json()) as { exercise: { id: string } }).exercise.id;
}
async function view(id: string): Promise<ViewJson> {
  return (await (await viewRoute.GET(req(`/api/v1/exercise/${id}`, "GET"), ctx(id))).json()) as ViewJson;
}
async function decide(id: string, body: Record<string, unknown>) {
  return decideRoute.POST(req(`/api/v1/exercise/${id}/decide`, "POST", DEMO, body), ctx(id));
}
const advance = (id: string) => advanceRoute.POST(req(`/api/v1/exercise/${id}/advance`, "POST", DEMO), ctx(id));
const finish = (id: string) => finishRoute.POST(req(`/api/v1/exercise/${id}/finish`, "POST", DEMO), ctx(id));

describe("N22-3 - alur latihan", () => {
  it("daftar skenario publik; buat latihan hanya dengan skenario/variasi sah dan peran MDMC/Pimpinan", async () => {
    const list = (await (await listRoute.GET()).json()) as { scenarios: unknown[]; variations: number[] };
    expect(list.scenarios.length).toBeGreaterThanOrEqual(5);
    expect(list.variations).toEqual([1, 2, 3]);
    expect((await listRoute.POST(req("/api/v1/exercise", "POST", DEMO, { scenarioId: "tidak_ada", variation: 1 }))).status).toBe(404);
    expect((await listRoute.POST(req("/api/v1/exercise", "POST", DEMO, { scenarioId: SCENARIO, variation: 7 }))).status).toBe(422);
    expect((await listRoute.POST(req("/api/v1/exercise", "POST", { "x-mdis-role": "relawan_sleman" }, { scenarioId: SCENARIO, variation: 1 }))).status).toBe(403);
    expect((await listRoute.POST(req("/api/v1/exercise", "POST", {}, { scenarioId: SCENARIO, variation: 1 }))).status).toBe(403);
  });

  it("hanya inject yang sudah dirilis tampil; kunci jawaban tidak bocor sebelum selesai", async () => {
    const id = await create();
    const v = await view(id);
    expect(v.injects).toHaveLength(1);
    expect(v.exercise.currentIndex).toBe(0);
    for (const option of v.injects[0].options) {
      expect(option).not.toHaveProperty("correct");
      expect(option).not.toHaveProperty("violation");
    }
    expect(v.scorecard).toBeNull();
  });

  it("alur sempurna: keputusan benar tepat waktu => skor 100; sesudah selesai kunci terbuka", async () => {
    const id = await create(2);
    const script = buildExerciseScript(2026, SCENARIO, 2)!;
    for (const inject of script.injects) {
      if (inject.index > 0) expect((await advance(id)).status).toBe(200);
      const right = inject.options.find((o) => o.correct)!;
      expect((await decide(id, { injectIndex: inject.index, optionId: right.id, viewedRule: true })).status).toBe(200);
    }
    const done = await finish(id);
    expect(done.status).toBe(200);
    expect(((await done.json()) as { scorecard: { score: number } }).scorecard.score).toBe(100);
    const after = await view(id);
    expect(after.exercise.status).toBe("selesai");
    expect(after.injects).toHaveLength(script.injects.length);
    expect(after.injects[1].options.some((o) => "correct" in o)).toBe(true);
  });

  it("instruksi atas nama MDMC => 422 dengan pesan persis, tercatat sebagai kesalahan, tidak dapat diputuskan ulang", async () => {
    const id = await create();
    const script = buildExerciseScript(2026, SCENARIO, 1)!;
    await advance(id);
    const bad = script.injects[1].options.find((o) => o.violation === "instruksi_mdmc")!;
    const res = await decide(id, { injectIndex: 1, optionId: bad.id, viewedRule: false });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ ok: false, violation: "instruksi_mdmc", error: "Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)" });
    const again = await decide(id, { injectIndex: 1, optionId: script.injects[1].options.find((o) => o.correct)!.id });
    expect(again.status).toBe(409);
    const card = ((await (await finish(id)).json()) as { scorecard: { violations: number; compliance: number } }).scorecard;
    expect(card.violations).toBe(1);
    expect(card.compliance).toBe(75);
  });

  it("PCM/PRM langsung => 422; keputusan untuk inject yang belum dirilis atau opsi tidak dikenal ditolak", async () => {
    const id = await create();
    const script = buildExerciseScript(2026, SCENARIO, 1)!;
    expect((await decide(id, { injectIndex: 1, optionId: "o1" })).status).toBe(409);
    expect((await decide(id, { injectIndex: 0, optionId: "zzz" })).status).toBe(422);
    await advance(id);
    const pcm = script.injects[1].options.find((o) => o.violation === "pcm_prm_langsung")!;
    expect(await (await decide(id, { injectIndex: 1, optionId: pcm.id })).json()).toMatchObject({ violation: "pcm_prm_langsung" });
  });

  it("keputusan terlambat (inject berikutnya sudah dirilis) tercatat tidak tepat waktu", async () => {
    const id = await create();
    const script = buildExerciseScript(2026, SCENARIO, 1)!;
    await advance(id);
    await decide(id, { injectIndex: 0, optionId: script.injects[0].options.find((o) => o.correct)!.id });
    const card = ((await (await finish(id)).json()) as { scorecard: { speed: number; decisions: number } }).scorecard;
    expect(card.decisions).toBe(1);
    expect(card.speed).toBe(0);
  });

  it("advance berhenti di inject terakhir (409); setelah selesai semua tulis 409", async () => {
    const id = await create();
    for (let i = 0; i < 4; i += 1) expect((await advance(id)).status).toBe(200);
    expect((await advance(id)).status).toBe(409);
    expect((await finish(id)).status).toBe(200);
    expect((await advance(id)).status).toBe(409);
    expect((await decide(id, { injectIndex: 0, optionId: "o1" })).status).toBe(409);
  });

  it("laporan hanya setelah selesai: DOCX/PDF berwatermark DRAF SIMULASI", async () => {
    const id = await create();
    const early = await reportRoute.GET(req(`/api/v1/exercise/${id}/report?format=pdf`, "GET"), ctx(id));
    expect(early.status).toBe(409);
    await finish(id);
    const pdf = await reportRoute.GET(req(`/api/v1/exercise/${id}/report?format=pdf`, "GET"), ctx(id));
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("x-mdis-watermark")).toBe("DRAF · SIMULASI");
    expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe("%PDF-");
    const docx = await reportRoute.GET(req(`/api/v1/exercise/${id}/report?format=docx`, "GET"), ctx(id));
    expect(docx.headers.get("content-type")).toContain("wordprocessingml");
  });
});

describe("N22-3 - isolasi dari dunia", () => {
  it("latihan tidak menambah world_events; sidik jejak tetap; reset dunia mengosongkan latihan", async () => {
    const { db } = await getReadyDb();
    const before = await computeFingerprint(db);
    const id = await create();
    await advance(id);
    await decide(id, { injectIndex: 0, optionId: buildExerciseScript(2026, SCENARIO, 1)!.injects[0].options[0].id });
    await finish(id);
    const after = await computeFingerprint(db);
    expect(after.fingerprint).toBe(before.fingerprint);
    expect(after.eventCount).toBe(before.eventCount);
    const rows = await clientOfDb(db).execute("SELECT COUNT(*) AS n FROM sim_exercise");
    expect(Number(rows.rows[0].n)).toBe(1);
    await resetWorld(db, 2026);
    expect(Number((await clientOfDb(db).execute("SELECT COUNT(*) AS n FROM sim_exercise")).rows[0].n)).toBe(0);
    expect(Number((await clientOfDb(db).execute("SELECT COUNT(*) AS n FROM sim_exercise_decision")).rows[0].n)).toBe(0);
  });

  it("audit hanya id/kode (tanpa teks bebas)", async () => {
    const id = await create();
    await finish(id);
    const { db } = await getReadyDb();
    const res = await clientOfDb(db).execute("SELECT action, detail_json FROM audit_logs WHERE entity_type = 'exercise' ORDER BY id");
    expect(res.rows.map((r) => String(r.action))).toEqual(["exercise.created", "exercise.finished"]);
  });
});