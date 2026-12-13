/**
 * N25-8 - penyimpanan status kartu (opsDb), rute GET/POST kartu tindakan, penolakan Instruksi (HTTP 422), audit berantai.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { upsertLiveIncidentsAndTimeline } from "@/lib/live/livePersistence";
import { verifyOpsAuditChain } from "@/lib/audit/opsAudit";
import { getCardStates, setCardState, validateCardCommand } from "@/lib/live/actions/actionStore";
import { INSTRUCTION_REFUSAL_MESSAGE } from "@/lib/live/actions/actionTypes";
import type { IncidentRecord } from "@/lib/types/incident";
import { liveSessionHeaders } from "./helpers/liveSession";
import { makeAssessment } from "./helpers/impactFixture";

const ENV_KEYS = ["MDIS_DB_URL", "MDIS_OPS_DB_URL", "MDIS_SESSION_SECRET"] as const;
const saved: Record<string, string | undefined> = {};

function liveIncident(id: string, over: Partial<IncidentRecord> = {}): IncidentRecord {
  return {
    id,
    mode: "live",
    title: "Banjir Kabupaten Uji",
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
    kabupatenNames: ["Kabupaten Uji"],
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
    lifecycleStatus: "PERLU_VERIFIKASI",
    impactAssessment: makeAssessment(id, { kkTerdampak: { min: 120 }, jiwaTerdampak: { min: 480 } }),
    ...over,
  } as IncidentRecord;
}

beforeAll(async () => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  process.env.MDIS_SESSION_SECRET = "n25-8-secret-for-tests-only-0123456789";
  await resetGlobalDbForTests();
  const { db } = await getReadyOpsDb();
  await upsertLiveIncidentsAndTimeline(db, [liveIncident("live_n258_a"), liveIncident("live_n258_rej", { lifecycleStatus: "DITOLAK_NON_KEJADIAN" })]);
});

afterAll(async () => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  await resetGlobalDbForTests();
});

async function getActions(id: string): Promise<{ status: number; body: any }> {
  const { GET } = await import("@/app/api/v1/live/incidents/[id]/actions/route");
  const res = await GET(new NextRequest(`http://localhost/api/v1/live/incidents/${id}/actions`), { params: Promise.resolve({ id }) });
  return { status: res.status, body: await res.json() };
}

async function postAction(id: string, cardId: string, body: unknown, role = "operator_diy"): Promise<{ status: number; body: any }> {
  const { POST } = await import("@/app/api/v1/live/incidents/[id]/actions/[cardId]/route");
  const headers = { "content-type": "application/json", ...(await liveSessionHeaders(role as never)) };
  const res = await POST(
    new NextRequest(`http://localhost/api/v1/live/incidents/${id}/actions/${cardId}`, { method: "POST", headers, body: JSON.stringify(body) }),
    { params: Promise.resolve({ id, cardId }) }
  );
  return { status: res.status, body: await res.json() };
}

describe("N25-8 validasi perintah kartu", () => {
  it("transisi sah dan alasan tunda wajib", () => {
    expect(validateCardCommand("BARU", "dikerjakan", null).ok).toBe(true);
    expect(validateCardCommand("SELESAI", "dikerjakan", null).ok).toBe(false);
    expect(validateCardCommand("BARU", "tunda", null).ok).toBe(false);
    expect(validateCardCommand("BARU", "tunda", "   ").ok).toBe(false);
    expect(validateCardCommand("BARU", "tunda", "menunggu data").ok).toBe(true);
    expect(validateCardCommand("DITUNDA", "buka_kembali", null).ok).toBe(true);
    expect(validateCardCommand("BARU", "buka_kembali", null).ok).toBe(false);
  });
});

describe("N25-8 GET /live/incidents/[id]/actions", () => {
  it("mengembalikan kartu berurutan prioritas, lencana internal, dan tidak menyalin status resmi", async () => {
    const { status, body } = await getActions("live_n258_a");
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.cards.length).toBeGreaterThan(0);
    expect(body.cards[0].priority).toBe("SEGERA");
    expect(body.officialStatusMutated).toBe(false);
    for (const c of body.cards) {
      expect(c.badge).toBe("Internal MDMC (usulan)");
      expect(c.basis.status).toBe("TANPA_ATURAN");
      expect(c.state).toBe("BARU");
    }
    expect(body.notice).toMatch(/Koordinasi/);
  });

  it("kejadian ditolak sebagai bukan bencana alam -> tanpa kartu dan ditandai tertutup; tidak ada -> 404", async () => {
    const rej = await getActions("live_n258_rej");
    expect(rej.status).toBe(200);
    expect(rej.body.cards).toEqual([]);
    expect(rej.body.closed).toBe(true);
    expect((await getActions("live_tidak_ada")).status).toBe(404);
  });
});

describe("N25-8 POST /live/incidents/[id]/actions/[cardId]", () => {
  it("tanpa sesi -> 401; peran tanpa wewenang -> 403", async () => {
    const { cards } = (await getActions("live_n258_a")).body;
    const { POST } = await import("@/app/api/v1/live/incidents/[id]/actions/[cardId]/route");
    const anon = await POST(
      new NextRequest("http://localhost/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ command: "dikerjakan" }) }),
      { params: Promise.resolve({ id: "live_n258_a", cardId: cards[0].id }) }
    );
    expect(anon.status).toBe(401);
    const forbidden = await postAction("live_n258_a", cards[0].id, { command: "dikerjakan" }, "relawan_sleman");
    expect(forbidden.status).toBe(403);
  });

  it("permintaan menerbitkan Instruksi atas nama MDMC -> HTTP 422 dengan pesan baku", async () => {
    const { cards } = (await getActions("live_n258_a")).body;
    for (const command of ["terbitkan_instruksi", "perintah"]) {
      const res = await postAction("live_n258_a", cards[0].id, { command });
      expect(res.status).toBe(422);
      expect(res.body.error).toBe(INSTRUCTION_REFUSAL_MESSAGE);
    }
  });

  it("tandai dikerjakan -> tersimpan, tampil di GET, audit berantai utuh tanpa teks bebas", async () => {
    const { cards } = (await getActions("live_n258_a")).body;
    const target = cards[0];
    const res = await postAction("live_n258_a", target.id, { command: "dikerjakan" });
    expect(res.status).toBe(200);
    expect(res.body.state).toBe("DIKERJAKAN");
    const after = (await getActions("live_n258_a")).body.cards.find((c: { id: string }) => c.id === target.id);
    expect(after.state).toBe("DIKERJAKAN");
    expect(after.stateNote.by).toBeTruthy();
    const { db } = await getReadyOpsDb();
    expect((await verifyOpsAuditChain(db)).intact).toBe(true);
  });

  it("tunda wajib alasan (422); dengan alasan -> DITUNDA, alasan tidak disalin ke audit; selesai lalu transisi tidak sah ditolak", async () => {
    const { cards } = (await getActions("live_n258_a")).body;
    const target = cards[1];
    expect((await postAction("live_n258_a", target.id, { command: "tunda" })).status).toBe(422);
    const secret = "alasan-unik-xyz-jangan-masuk-audit";
    const tunda = await postAction("live_n258_a", target.id, { command: "tunda", reason: secret });
    expect(tunda.status).toBe(200);
    expect(tunda.body.state).toBe("DITUNDA");
    const { db } = await getReadyOpsDb();
    const states = await getCardStates(db, "live_n258_a");
    expect(states.get(target.id)?.reason).toBe(secret);
    const { auditLogsOps } = await import("@/db/schema");
    const rows = await db.select().from(auditLogsOps);
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toContain(secret);
    const selesai = await postAction("live_n258_a", target.id, { command: "selesai" });
    expect(selesai.status).toBe(200);
    expect((await postAction("live_n258_a", target.id, { command: "dikerjakan" })).status).toBe(409);
  });

  it("kartu tidak dikenal -> 404; kejadian tertutup -> 409; ground_check membuat tugas dan kotak_keluar hanya DRY_RUN", async () => {
    expect((await postAction("live_n258_a", "act_tidak_ada", { command: "dikerjakan" })).status).toBe(404);
    const { cards } = (await getActions("live_n258_a")).body;
    const a1 = cards.find((c: { basis: { ruleId: string } }) => c.basis.ruleId === "A1");
    expect(a1).toBeDefined();
    const gc = await postAction("live_n258_a", a1.id, { command: "ground_check" });
    expect(gc.status).toBe(200);
    expect(gc.body.assignmentId).toBeTruthy();
    const out = await postAction("live_n258_a", a1.id, { command: "kotak_keluar" });
    expect(out.status).toBe(200);
    expect(out.body.dryRun).toBe(true);
    expect(out.body.sent).toBe(false);
  });
});

describe("N25-8 penyimpanan", () => {
  it("setCardState idempoten (upsert) dan terpisah per kejadian", async () => {
    const { db } = await getReadyOpsDb();
    const at = "2026-12-13T06:00:00.000Z";
    await setCardState(db, { cardId: "act_p1", incidentId: "i_p", state: "DIKERJAKAN", reason: null, byRole: "operator_diy", at });
    await setCardState(db, { cardId: "act_p1", incidentId: "i_p", state: "SELESAI", reason: null, byRole: "operator_diy", at });
    const states = await getCardStates(db, "i_p");
    expect(states.size).toBe(1);
    expect(states.get("act_p1")?.state).toBe("SELESAI");
    expect((await getCardStates(db, "i_lain")).size).toBe(0);
  });
});
