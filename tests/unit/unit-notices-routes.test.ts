import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getReadyDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { POST as dispatchPost } from "@/app/api/v1/qrd/dispatch/route";
import { GET as inboxGet } from "@/app/api/v1/unit-notices/route";
import { PATCH as noticePatch } from "@/app/api/v1/unit-notices/[id]/route";

/**
 * Alur menyeluruh (Simulasi): pusat mengerahkan MDMC Bantul -> unit tujuan mendapat notifikasi di akunnya; cabang/ranting
 * tidak pernah menerima langsung dan baru menerima setelah Pimpinan meneruskan lewat Jalur Pimpinan.
 */
const BASE = "http://127.0.0.1:3000";

function req(path: string, role: string, init: { method?: string; body?: string } = {}): NextRequest {
  const headers = new Headers();
  headers.set("x-mdis-role", role);
  headers.set("content-type", "application/json");
  return new NextRequest(`${BASE}${path}`, { method: init.method, body: init.body, headers });
}

async function inbox(role: string) {
  const res = await inboxGet(req("/api/v1/unit-notices?scope=simulasi", role));
  expect(res.status).toBe(200);
  return (await res.json()) as {
    unit: { id: string };
    notices: Array<{ id: string; channel: string; status: string; fromUnitId: string; internalLabel: string }>;
    unread: number;
    forwardTargets: Array<{ id: string }>;
  };
}

describe("notifikasi pengerahan QRD per unit (rute Simulasi)", () => {
  const prevDbUrl = process.env.MDIS_DB_URL;
  let fingerprintBefore = "";

  beforeAll(async () => {
    process.env.MDIS_DB_URL = ":memory:";
    await resetGlobalDbForTests();
    const { db } = await getReadyDb();
    await seedDatabase(db);
    await resetWorld(db, 2026);
    await advanceTo(db, "10:00");
    fingerprintBefore = (await computeFingerprint(db)).fingerprint;
  });

  afterAll(async () => {
    await resetGlobalDbForTests();
    if (prevDbUrl === undefined) delete process.env.MDIS_DB_URL;
    else process.env.MDIS_DB_URL = prevDbUrl;
  });

  it("pusat mengerahkan MDMC Bantul: ringkasan notifikasi ada pada respons pengerahan", async () => {
    const res = await dispatchPost(
      req("/api/v1/qrd/dispatch", "operator_pusat", {
        method: "POST",
        body: JSON.stringify({ scenarioKey: "gempa_bantul", unitIds: ["mdmc_pdm_bantul"], commsStatus: "normal" }),
      })
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as { notices: { created: number; recipients: Array<{ toUnitId: string; channel: string }> } };
    expect(json.notices.created).toBeGreaterThanOrEqual(2);
    const keys = json.notices.recipients.map((r) => `${r.channel}:${r.toUnitId}`);
    expect(keys).toContain("koordinasi:mdmc_pdm_bantul");
    expect(keys).toContain("tembusan_pimpinan:pdm_bantul");
  });

  it("akun MDMC Bantul dan Pimpinan PDM Bantul menerima; unit lain dan PCM/PRM tidak", async () => {
    const mdmc = await inbox("operator_bantul");
    expect(mdmc.unit.id).toBe("mdmc_pdm_bantul");
    expect(mdmc.unread).toBe(1);
    expect(mdmc.notices[0].channel).toBe("koordinasi");
    expect(mdmc.notices[0].internalLabel).toBe("Internal MDMC (usulan)");
    expect(mdmc.forwardTargets).toEqual([]);

    const pdm = await inbox("pimpinan_pdm_bantul");
    expect(pdm.notices.map((n) => n.channel)).toContain("tembusan_pimpinan");
    expect(pdm.forwardTargets.map((t) => t.id).length).toBeGreaterThan(0);

    expect((await inbox("operator_sleman")).notices).toEqual([]);
    expect((await inbox("pcm_cangkringan")).notices).toEqual([]);
    expect((await inbox("prm_glagaharjo")).notices).toEqual([]);
  });

  it("unit penerima mengonfirmasi; akun lain ditolak 403", async () => {
    const mdmc = await inbox("operator_bantul");
    const id = mdmc.notices[0].id;
    const denied = await noticePatch(
      req(`/api/v1/unit-notices/${id}`, "operator_sleman", { method: "PATCH", body: JSON.stringify({ scope: "simulasi", action: "dikonfirmasi" }) }),
      { params: Promise.resolve({ id }) }
    );
    expect(denied.status).toBe(403);
    const ok = await noticePatch(
      req(`/api/v1/unit-notices/${id}`, "operator_bantul", { method: "PATCH", body: JSON.stringify({ scope: "simulasi", action: "dikonfirmasi" }) }),
      { params: Promise.resolve({ id }) }
    );
    expect(ok.status).toBe(200);
    expect((await inbox("operator_bantul")).unread).toBe(0);
  });

  it("Jalur Pimpinan: PDM Bantul meneruskan ke PCM anak langsung; PCM lain ditolak; hasilnya tampil di akun PCM", async () => {
    const pdm = await inbox("pimpinan_pdm_bantul");
    const tembusan = pdm.notices.find((n) => n.channel === "tembusan_pimpinan");
    expect(tembusan).toBeTruthy();
    const id = (tembusan as { id: string }).id;
    const child = pdm.forwardTargets[0].id;

    const bad = await noticePatch(
      req(`/api/v1/unit-notices/${id}`, "pimpinan_pdm_bantul", { method: "PATCH", body: JSON.stringify({ scope: "simulasi", action: "teruskan", toUnitIds: ["pcm_cangkringan"] }) }),
      { params: Promise.resolve({ id }) }
    );
    expect(bad.status).toBe(422);

    const good = await noticePatch(
      req(`/api/v1/unit-notices/${id}`, "pimpinan_pdm_bantul", { method: "PATCH", body: JSON.stringify({ scope: "simulasi", action: "teruskan", toUnitIds: [child] }) }),
      { params: Promise.resolve({ id }) }
    );
    expect(good.status).toBe(200);
    expect((await inbox("pimpinan_pdm_bantul")).notices.find((n) => n.id === id)?.status).toBe("diteruskan");
  });

  it("peran demo ditolak pada scope Live (butuh sesi login) dan sidik jejak simulasi tidak berubah", async () => {
    const live = await inboxGet(req("/api/v1/unit-notices?scope=live", "operator_bantul"));
    expect(live.status).toBe(401);
    const { db } = await getReadyDb();
    expect((await computeFingerprint(db)).fingerprint).toBe(fingerprintBefore);
  });
});
