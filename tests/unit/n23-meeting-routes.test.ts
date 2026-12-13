/**
 * N23-2 - rute Rapat Harian: RBAC (relawan 403, Live wajib sesi), butir lahir USULAN dan baru berlaku setelah disahkan
 * peran berwenang, Koordinasi (bukan instruksi; 422 pesan persis), ekspor berwatermark, idempoten, sidik jejak tetap.
 * Hermetik (`:memory:`).
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { clientOfDb } from "@/lib/audit/opsAudit";
import { generateSitrepDraft } from "@/lib/engines/sitrep";
import { computeFingerprint } from "@/lib/world/fingerprint";
import * as listRoute from "@/app/api/v1/meeting/route";
import * as oneRoute from "@/app/api/v1/meeting/[meetingId]/route";
import * as itemRoute from "@/app/api/v1/meeting/[meetingId]/items/[itemId]/route";
import * as exportRoute from "@/app/api/v1/meeting/[meetingId]/export/route";
import * as briefingRoute from "@/app/api/v1/briefing/route";
import { SAMPLE_MEETING_SCRIPT } from "@/lib/meeting/sample";
import { liveSessionHeaders } from "./helpers/liveSession";

const SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
const SAVED = { db: process.env.MDIS_DB_URL, secret: process.env.MDIS_SESSION_SECRET, ops: process.env.MDIS_OPS_DB_URL };
const BASE = "http://127.0.0.1:3000";
const OPERATOR = { "x-mdis-role": "operator_diy" };
const PIMPINAN = { "x-mdis-role": "pimpinan_pwm" };
const MESSAGE_422 = "Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)";

function req(path: string, method: string, headers: Record<string, string> = {}, body?: unknown): NextRequest {
  return new NextRequest(`${BASE}${path}`, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
}
const mctx = (meetingId: string) => ({ params: Promise.resolve({ meetingId }) });
const ictx = (meetingId: string, itemId: string) => ({ params: Promise.resolve({ meetingId, itemId }) });

interface Item { id: string; type: string; text: string; ownerTitle: string | null; ownerUnit: string | null; dueDate: string | null; flag: string | null; status: string; done: boolean; dispatchedAt: string | null }
interface MeetingDto { id: string; mode: string; items: Item[]; dataLabel: string; mainBadge: string }

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  process.env.MDIS_SESSION_SECRET = SECRET;
  await resetGlobalDbForTests();
  const { db } = await getReadyDb();
  await seedDatabase(db);
});

afterAll(async () => {
  await resetGlobalDbForTests();
  for (const [key, value] of [["MDIS_DB_URL", SAVED.db], ["MDIS_SESSION_SECRET", SAVED.secret], ["MDIS_OPS_DB_URL", SAVED.ops]] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function createSim(text = SAMPLE_MEETING_SCRIPT): Promise<{ status: number; meeting: MeetingDto; created: boolean }> {
  const res = await listRoute.POST(req("/api/v1/meeting?mode=simulation", "POST", OPERATOR, { text, source: "skrip" }));
  const json = (await res.json()) as { meeting: MeetingDto; created: boolean };
  return { status: res.status, meeting: json.meeting, created: json.created };
}

async function getSim(id: string): Promise<MeetingDto> {
  const res = await oneRoute.GET(req(`/api/v1/meeting/${id}?mode=simulation`, "GET"), mctx(id));
  return ((await res.json()) as { meeting: MeetingDto }).meeting;
}

async function act(id: string, itemId: string, headers: Record<string, string>, body: Record<string, unknown>, mode = "simulation") {
  return itemRoute.POST(req(`/api/v1/meeting/${id}/items/${itemId}?mode=${mode}`, "POST", headers, body), ictx(id, itemId));
}

describe("N23-2 - Simulasi", () => {
  it("daftar menyediakan skrip contoh; buat rapat dari skrip => butir USULAN, idempoten", async () => {
    const list = (await (await listRoute.GET(req("/api/v1/meeting?mode=simulation", "GET"))).json()) as { meetings: unknown[]; sampleScript: string | null; dataLabel: string };
    expect(list.sampleScript).toBe(SAMPLE_MEETING_SCRIPT);
    expect(list.meetings).toHaveLength(0);
    expect(list.dataLabel).toBe("SIMULASI");

    const first = await createSim();
    expect(first.status).toBe(201);
    expect(first.meeting.dataLabel).toBe("SIMULASI");
    expect(first.meeting.mainBadge).toBe("Internal MDMC (usulan)");
    expect(first.meeting.items.filter((i) => i.type !== "disposisi").length).toBeGreaterThanOrEqual(6);
    expect(first.meeting.items.every((i) => i.status === "USULAN" && !i.done)).toBe(true);

    const second = await createSim();
    expect(second.status).toBe(200);
    expect(second.created).toBe(false);
    expect(second.meeting.id).toBe(first.meeting.id);
    expect(second.meeting.items.map((i) => i.id)).toEqual(first.meeting.items.map((i) => i.id));
  });

  it("relawan dan tanpa peran => 403; teks kosong => 422; JSON rusak => 400", async () => {
    const rel = await listRoute.POST(req("/api/v1/meeting?mode=simulation", "POST", { "x-mdis-role": "relawan_sleman" }, { text: SAMPLE_MEETING_SCRIPT }));
    expect(rel.status).toBe(403);
    const none = await listRoute.POST(req("/api/v1/meeting?mode=simulation", "POST", {}, { text: SAMPLE_MEETING_SCRIPT }));
    expect(none.status).toBe(403);
    const empty = await listRoute.POST(req("/api/v1/meeting?mode=simulation", "POST", OPERATOR, { text: "  " }));
    expect(empty.status).toBe(422);
    const bad = await listRoute.POST(new NextRequest(`${BASE}/api/v1/meeting?mode=simulation`, { method: "POST", headers: { ...OPERATOR, "content-type": "application/json" }, body: "{rusak" }));
    expect(bad.status).toBe(400);
  });

  it("USULAN tidak berlaku sebelum disahkan; hanya peran berwenang yang dapat mengesahkan (banner + audit)", async () => {
    const { meeting } = await createSim();
    const action = meeting.items.find((i) => i.type === "tindak_lanjut" && i.flag === null) as Item;

    const before = JSON.stringify(await (await briefingRoute.GET(req("/api/v1/briefing?mode=simulation", "GET"))).json());
    expect(before).not.toContain(action.text);
    const { db: simDb } = await getReadyDb();
    const sitrepBefore = (await generateSitrepDraft(simDb)).sections.find((s) => s.code === "L")?.body ?? "";
    expect(sitrepBefore).not.toContain(action.text);

    const denied = await act(meeting.id, action.id, OPERATOR, { action: "ratify" });
    expect(denied.status).toBe(403);
    expect((await getSim(meeting.id)).items.find((i) => i.id === action.id)?.status).toBe("USULAN");

    const ok = await act(meeting.id, action.id, PIMPINAN, { action: "ratify" });
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { banner: string; item: Item };
    expect(body.banner).toBe("Pengesahan demo, bukan pengesahan resmi MDMC");
    expect(body.item.status).toBe("DISAHKAN");

    const { db } = await getReadyDb();
    const audit = await clientOfDb(db).execute("SELECT action FROM audit_logs WHERE action = 'meeting.item_ratified'");
    expect(audit.rows).toHaveLength(1);

    const after = JSON.stringify(await (await briefingRoute.GET(req("/api/v1/briefing?mode=simulation", "GET"))).json());
    expect(after).toContain(action.text);
    const sitrepAfter = (await generateSitrepDraft(simDb)).sections.find((s) => s.code === "L")?.body ?? "";
    expect(sitrepAfter).toContain(action.text);
    expect(sitrepAfter.startsWith(sitrepBefore.replace(/\.$/, ""))).toBe(true);
  });

  it("butir bertanda instruksi atas nama MDMC => 422 pesan persis saat disahkan dan saat dikirim", async () => {
    const { meeting } = await createSim("MDMC memerintahkan PDM Sleman menutup jalur evakuasi.");
    const item = meeting.items[0];
    expect(item.flag).toBe("instruksi_mdmc");
    const ratify = await act(meeting.id, item.id, PIMPINAN, { action: "ratify" });
    expect(ratify.status).toBe(422);
    expect(((await ratify.json()) as { error: string }).error).toBe(MESSAGE_422);
    const dispatch = await act(meeting.id, item.id, OPERATOR, { action: "dispatch", kind: "informasi", dasar: "Disetujui pimpinan setingkat" });
    expect(dispatch.status).toBe(422);
    expect(((await dispatch.json()) as { error: string }).error).toBe(MESSAGE_422);
  });

  it("koordinasi: jenis `instruksi` => 422 pesan persis; PCM/PRM tidak dihubungi langsung; butir USULAN => 409", async () => {
    const { meeting } = await createSim("Informasi cuaca diteruskan kepada PDM Bantul. Peringatan banjir diteruskan kepada PCM Cangkringan.");
    const [toPdm, toPcm] = meeting.items;
    expect(toPdm.ownerUnit).toBe("PDM Bantul");

    const early = await act(meeting.id, toPdm.id, OPERATOR, { action: "dispatch", kind: "informasi", dasar: "Disetujui pimpinan setingkat" });
    expect(early.status).toBe(409);

    await act(meeting.id, toPdm.id, PIMPINAN, { action: "ratify" });
    await act(meeting.id, toPcm.id, PIMPINAN, { action: "ratify" });

    const instruksi = await act(meeting.id, toPdm.id, OPERATOR, { action: "dispatch", kind: "instruksi", dasar: "Disetujui pimpinan setingkat" });
    expect(instruksi.status).toBe(422);
    expect(((await instruksi.json()) as { error: string }).error).toBe(MESSAGE_422);

    const noBasis = await act(meeting.id, toPdm.id, OPERATOR, { action: "dispatch", kind: "informasi", dasar: "" });
    expect(noBasis.status).toBe(422);

    const pcm = await act(meeting.id, toPcm.id, OPERATOR, { action: "dispatch", kind: "peringatan", dasar: "Disetujui pimpinan setingkat" });
    expect(pcm.status).toBe(422);
    expect(((await pcm.json()) as { code: string }).code).toBe("PCM_PRM_DIRECT_FORBIDDEN");

    const ok = await act(meeting.id, toPdm.id, OPERATOR, { action: "dispatch", kind: "informasi", dasar: "Disetujui pimpinan setingkat" });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { item: Item }).item.dispatchedAt).not.toBeNull();
    const { db } = await getReadyDb();
    const coord = await clientOfDb(db).execute("SELECT kind, to_unit_id FROM lane_coordinations WHERE subject LIKE '%Rapat Harian%'");
    expect(coord.rows).toHaveLength(1);
    expect(String(coord.rows[0].kind)).toBe("informasi");
    expect(String(coord.rows[0].to_unit_id)).toBe("pdm_bantul");
  });

  it("selesai/buka kembali butir; butir tak dikenal => 404; aksi tak dikenal => 422", async () => {
    const { meeting } = await createSim();
    const item = meeting.items[0];
    expect((await act(meeting.id, item.id, OPERATOR, { action: "done" })).status).toBe(200);
    expect((await getSim(meeting.id)).items[0].done).toBe(true);
    expect((await act(meeting.id, item.id, OPERATOR, { action: "reopen" })).status).toBe(200);
    expect((await getSim(meeting.id)).items[0].done).toBe(false);
    expect((await act(meeting.id, "tidak-ada", OPERATOR, { action: "done" })).status).toBe(404);
    expect((await act(meeting.id, item.id, OPERATOR, { action: "terbang" })).status).toBe(422);
  });

  it("ekspor DOCX/PDF berwatermark `DRAF · SIMULASI`; rapat tak dikenal => 404", async () => {
    const { meeting } = await createSim();
    const docx = await exportRoute.GET(req(`/api/v1/meeting/${meeting.id}/export?mode=simulation&format=docx`, "GET"), mctx(meeting.id));
    expect(docx.status).toBe(200);
    expect(docx.headers.get("x-mdis-watermark")).toBe("DRAF · SIMULASI");
    expect((await docx.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    const pdf = await exportRoute.GET(req(`/api/v1/meeting/${meeting.id}/export?mode=simulation&format=pdf`, "GET"), mctx(meeting.id));
    expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe("%PDF-");
    const missing = await exportRoute.GET(req("/api/v1/meeting/mtg_tidakada/export?mode=simulation", "GET"), mctx("mtg_tidakada"));
    expect(missing.status).toBe(404);
  });

  it("sidik jejak dunia tidak berubah dan tidak ada nama orang pada butir", async () => {
    const { db } = await getReadyDb();
    const before = (await computeFingerprint(db)).fingerprint;
    const { meeting } = await createSim();
    await act(meeting.id, meeting.items[0].id, PIMPINAN, { action: "ratify" });
    await act(meeting.id, meeting.items[0].id, OPERATOR, { action: "done" });
    expect((await computeFingerprint(db)).fingerprint).toBe(before);
    const all = meeting.items.map((i) => `${i.text} ${i.ownerTitle ?? ""}`).join(" ");
    expect(all).not.toMatch(/\b(?:Pak|Bu|Bapak|Ibu|Dr|Prof)\.?\s+[A-Z]/);
  });
});

describe("N23-2 - Live", () => {
  it("tanpa sesi => 401/403; dengan sesi => 201; Simulasi tetap kosong (terisolasi); watermark `DRAF · LIVE`", async () => {
    const denied = await listRoute.POST(req("/api/v1/meeting?mode=live", "POST", OPERATOR, { text: "Diputuskan posko dibuka besok." }));
    expect([401, 403]).toContain(denied.status);

    const headers = await liveSessionHeaders("operator_diy");
    const res = await listRoute.POST(req("/api/v1/meeting?mode=live", "POST", headers, { text: "Diputuskan posko dibuka besok. Ketua MDMC PDM Sleman akan memverifikasi data pengungsi hari ini.", source: "tempel" }));
    expect(res.status).toBe(201);
    const meeting = ((await res.json()) as { meeting: MeetingDto }).meeting;
    expect(meeting.mode).toBe("live");
    expect(meeting.dataLabel).toBe("LIVE");
    expect(meeting.items).toHaveLength(2);

    const simList = (await (await listRoute.GET(req("/api/v1/meeting?mode=simulation", "GET"))).json()) as { meetings: unknown[] };
    expect(simList.meetings).toHaveLength(0);
    const liveList = (await (await listRoute.GET(req("/api/v1/meeting?mode=live", "GET"))).json()) as { meetings: unknown[]; sampleScript: string | null };
    expect(liveList.meetings).toHaveLength(1);
    expect(liveList.sampleScript).toBeNull();

    const doc = await exportRoute.GET(req(`/api/v1/meeting/${meeting.id}/export?mode=live&format=docx`, "GET"), mctx(meeting.id));
    expect(doc.headers.get("x-mdis-watermark")).toBe("DRAF · LIVE");
  });

  it("pengesahan Live wajib sesi peran berwenang; operator => 403", async () => {
    const op = await liveSessionHeaders("operator_diy");
    const res = await listRoute.POST(req("/api/v1/meeting?mode=live", "POST", op, { text: "Diputuskan posko dibuka besok." }));
    const meeting = ((await res.json()) as { meeting: MeetingDto }).meeting;
    const item = meeting.items[0];
    const denied = await act(meeting.id, item.id, op, { action: "ratify" }, "live");
    expect(denied.status).toBe(403);
    const pimpinan = await liveSessionHeaders("pimpinan_pwm");
    const ok = await act(meeting.id, item.id, pimpinan, { action: "ratify" }, "live");
    expect(ok.status).toBe(200);
    const { db } = await getReadyOpsDb();
    const row = await clientOfDb(db).execute({ sql: "SELECT status FROM live_meeting_item WHERE id = ?", args: [item.id] });
    expect(String(row.rows[0].status)).toBe("DISAHKAN");
  });
});
