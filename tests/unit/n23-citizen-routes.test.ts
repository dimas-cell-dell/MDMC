/**
 * N23-3 - rute Laporan Warga: pengiriman publik (persetujuan wajib, pembatas laju, duplikat, idempoten sinkron luring),
 * klaster -> penugasan ground check N17 (Live nyata; Simulasi usulan), tidak pernah otomatis terkonfirmasi, privasi
 * (detail/foto hanya peran berwenang; tanpa teks bebas di audit), retensi, sidik jejak tetap. Hermetik (`:memory:`).
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyDb, getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { clientOfDb } from "@/lib/audit/opsAudit";
import { advanceTo } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { resolveRetentionPolicy } from "@/lib/privacy/retentionPolicy";
import { runRetention } from "@/lib/privacy/retention";
import * as listRoute from "@/app/api/v1/citizen-reports/route";
import * as photoRoute from "@/app/api/v1/citizen-reports/[id]/photo/route";

const SAVED = { db: process.env.MDIS_DB_URL, secret: process.env.MDIS_SESSION_SECRET, ops: process.env.MDIS_OPS_DB_URL };
const BASE = "http://127.0.0.1:3000";
const OPERATOR = { "x-mdis-role": "operator_diy" };
const RELAWAN = { "x-mdis-role": "relawan_sleman" };

const JPEG = (() => {
  const exif = Buffer.from("Exif\0\0GPSLatitude-7.6SECRET");
  const app1 = [0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255, ...exif];
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const sos = [0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x12, 0x34, 0xff, 0xd9];
  return `data:image/jpeg;base64,${Buffer.from(Uint8Array.from([0xff, 0xd8, ...app0, ...app1, ...sos])).toString("base64")}`;
})();

function req(path: string, method = "GET", headers: Record<string, string> = {}, body?: unknown): NextRequest {
  return new NextRequest(`${BASE}${path}`, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
}

function payload(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    hazard: "lahar_dingin",
    detailText: "Air sungai keruh naik cepat dan terdengar gemuruh.",
    lat: -7.6,
    lng: 110.45,
    placeLabel: "Kali Gendol bagian atas",
    kabupaten: "Sleman",
    consent: true,
    deviceId: "perangkat-uji-0001",
    clientRef: "ref-uji-00000001",
    inputMode: "ketik",
    ...over,
  };
}

const post = (mode: "simulation" | "live", body: Record<string, unknown>) => listRoute.POST(req(`/api/v1/citizen-reports?mode=${mode}`, "POST", {}, body));

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  process.env.MDIS_SESSION_SECRET = "rahasia-uji-hanya-untuk-tes-0123456789abcdef";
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

describe("N23-3 - pengiriman publik", () => {
  it("persetujuan wajib; jenis/uraian/lokasi/foto tidak sah ditolak", async () => {
    const noConsent = await post("simulation", payload({ consent: false }));
    expect(noConsent.status).toBe(422);
    expect(((await noConsent.json()) as { code: string }).code).toBe("CONSENT_REQUIRED");
    expect((await post("simulation", payload({ hazard: "ufo" }))).status).toBe(422);
    expect((await post("simulation", payload({ detailText: "x" }))).status).toBe(422);
    expect((await post("simulation", payload({ lat: -7.6, lng: undefined }))).status).toBe(422);
    expect((await post("simulation", payload({ lat: undefined, lng: undefined, placeLabel: "" }))).status).toBe(422);
    expect((await post("simulation", payload({ photo: "data:image/png;base64,AAAA" }))).status).toBe(422);
    const bad = await listRoute.POST(new NextRequest(`${BASE}/api/v1/citizen-reports?mode=simulation`, { method: "POST", headers: { "content-type": "application/json" }, body: "{rusak" }));
    expect(bad.status).toBe(400);
  });

  it("tanpa login: laporan diterima sebagai `Belum diverifikasi`, idempoten lewat clientRef", async () => {
    const first = await post("simulation", payload());
    expect(first.status).toBe(201);
    const body = (await first.json()) as { ticket: { code: string; status: string; verification: string; detail?: unknown }; verificationNotice: string };
    expect(body.ticket.verification).toBe("Belum diverifikasi");
    expect(body.ticket.status).toBe("BARU");
    expect(body.ticket.code).toMatch(/^TW-[0-9A-F]{6}$/);
    expect(body.ticket.detail).toBeUndefined();
    const again = await post("simulation", payload());
    expect(again.status).toBe(200);
    expect(((await again.json()) as { deduplicated: boolean }).deduplicated).toBe(true);
    const { db } = await getReadyDb();
    expect((await clientOfDb(db).execute("SELECT COUNT(*) AS n FROM sim_citizen_report")).rows[0].n).toBe(1);
  });

  it("duplikat (perangkat+jenis+tempat sama dalam 30 menit) dan pembatas laju per perangkat", async () => {
    await post("simulation", payload());
    const dup = await post("simulation", payload({ clientRef: "ref-uji-00000002" }));
    expect(dup.status).toBe(200);
    expect(((await dup.json()) as { deduplicated: boolean }).deduplicated).toBe(true);
    for (let i = 3; i <= 6; i += 1) {
      const res = await post("simulation", payload({ clientRef: `ref-uji-0000000${i}`, hazard: i % 2 ? "banjir" : "longsor", placeLabel: `Tempat ${i}`, lat: -7.7 - i / 100, lng: 110.3 + i / 100 }));
      expect(res.status).toBe(201);
    }
    // 5 laporan tersimpan (1 + 4) dalam satu jam dunia => ke-6 ditolak.
    const limited = await post("simulation", payload({ clientRef: "ref-uji-00000009", hazard: "gempa", placeLabel: "Tempat lain", lat: -7.9, lng: 110.2 }));
    expect(limited.status).toBe(429);
    expect(((await limited.json()) as { code: string }).code).toBe("RATE_LIMITED");
  });

  it("foto: metadata dibuang sebelum disimpan; hanya peran berwenang dapat mengambilnya", async () => {
    const res = await post("simulation", payload({ photo: JPEG }));
    expect(res.status).toBe(201);
    const { db } = await getReadyDb();
    const row = (await clientOfDb(db).execute("SELECT id, photo_b64 FROM sim_citizen_report")).rows[0];
    const stored = Buffer.from(String(row.photo_b64), "base64").toString("latin1");
    expect(stored).not.toContain("GPSLatitude");
    expect(stored).not.toContain("Exif");
    const id = String(row.id);
    const ctx = { params: Promise.resolve({ id }) };
    expect((await photoRoute.GET(req(`/api/v1/citizen-reports/${id}/photo?mode=simulation`), ctx)).status).toBe(403);
    expect((await photoRoute.GET(req(`/api/v1/citizen-reports/${id}/photo?mode=simulation`, "GET", RELAWAN), ctx)).status).toBe(403);
    const ok = await photoRoute.GET(req(`/api/v1/citizen-reports/${id}/photo?mode=simulation`, "GET", OPERATOR), ctx);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/jpeg");
  });
});

describe("N23-3 - tiket, klaster, privasi (Simulasi)", () => {
  it("himpunan turunan muncul menurut jam dunia; klaster memicu USULAN ground check (bukan penugasan/konfirmasi)", async () => {
    const { db } = await getReadyDb();
    const early = (await (await listRoute.GET(req("/api/v1/citizen-reports?mode=simulation"))).json()) as { tickets: unknown[] };
    expect(early.tickets).toHaveLength(0);
    await advanceTo(db, "22:00");
    const view = (await (await listRoute.GET(req("/api/v1/citizen-reports?mode=simulation"))).json()) as {
      dataLabel: string;
      authorized: boolean;
      tickets: Array<{ status: string; verification: string; detail?: unknown }>;
      clusters: Array<{ triggersGroundCheck: boolean; assignmentId: string | null; proposal: { label: string } | null }>;
      summary: { total: number; triggered: number; assigned: number };
    };
    expect(view.dataLabel).toBe("SIMULASI");
    expect(view.authorized).toBe(false);
    expect(view.summary).toMatchObject({ total: 5, triggered: 1, assigned: 0 });
    expect(view.tickets.every((t) => t.verification === "Belum diverifikasi" && t.detail === undefined)).toBe(true);
    expect(view.tickets.some((t) => t.status === "TERKLASTER")).toBe(true);
    expect(view.tickets.some((t) => t.status === "DITUGASKAN")).toBe(false);
    expect(view.clusters[0].assignmentId).toBeNull();
    expect(view.clusters[0].proposal?.label).toContain("SIMULASI");
    const va = await clientOfDb((await getReadyOpsDb()).db).execute("SELECT COUNT(*) AS n FROM verification_assignments");
    expect(va.rows[0].n).toBe(0);
  });

  it("peran berwenang melihat detail; relawan tidak; kontak tidak pernah dikembalikan", async () => {
    await post("simulation", payload({ contactInfo: "0812-0000-0000", photo: JPEG }));
    const asRelawan = (await (await listRoute.GET(req("/api/v1/citizen-reports?mode=simulation", "GET", RELAWAN))).json()) as { authorized: boolean; tickets: Array<{ detail?: unknown }> };
    expect(asRelawan.authorized).toBe(false);
    expect(asRelawan.tickets[0].detail).toBeUndefined();
    const asOperator = await (await listRoute.GET(req("/api/v1/citizen-reports?mode=simulation", "GET", OPERATOR))).json();
    expect((asOperator as { authorized: boolean }).authorized).toBe(true);
    const detail = (asOperator as { tickets: Array<{ detail: { detailText: string; hasContact: boolean } }> }).tickets[0].detail;
    expect(detail.detailText).toContain("Air sungai");
    expect(detail.hasContact).toBe(true);
    expect(JSON.stringify(asOperator)).not.toContain("0812");
    const { db } = await getReadyDb();
    const stored = String((await clientOfDb(db).execute("SELECT contact_info FROM sim_citizen_report")).rows[0].contact_info);
    expect(stored).toContain("SIMULASI");
  });

  it("sidik jejak dunia tidak berubah oleh pengiriman dan klaster", async () => {
    const { db } = await getReadyDb();
    await advanceTo(db, "22:00");
    const before = (await computeFingerprint(db)).fingerprint;
    await post("simulation", payload());
    await listRoute.GET(req("/api/v1/citizen-reports?mode=simulation"));
    expect((await computeFingerprint(db)).fingerprint).toBe(before);
  });
});

describe("N23-3 - Live: klaster memicu penugasan ground check N17 + korroborasi, tanpa konfirmasi otomatis", () => {
  async function insertIncident(): Promise<void> {
    const { db } = await getReadyOpsDb();
    await clientOfDb(db).execute({
      sql: `INSERT INTO live_incidents (id, title, hazard_type, province, regency, lat, lng, lifecycle_status, trust_tier, first_seen_at, last_seen_at, event_time)
            VALUES ('inc_lahar_1', 'Lahar dingin Gendol', 'lahar_dingin', 'DI Yogyakarta', 'Sleman', -7.6, 110.45, 'PERLU_VERIFIKASI', 'TIER_3_PERLU_VERIFIKASI', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')`,
      args: [],
    });
  }

  it("3 perangkat berbeda => 1 penugasan N17 (ASSIGNED), linimasa insiden, audit tanpa teks bebas; status insiden TIDAK berubah", async () => {
    await insertIncident();
    for (let i = 1; i <= 3; i += 1) {
      const res = await post("live", payload({ clientRef: `ref-live-0000000${i}`, deviceId: `perangkat-live-000${i}`, lat: -7.6 + i / 10000, lng: 110.45 + i / 10000 }));
      expect(res.status).toBe(201);
      const body = (await res.json()) as { groundCheck: { assigned: boolean } | null };
      if (i < 3) expect(body.groundCheck).toBeNull();
      else expect(body.groundCheck?.assigned).toBe(true);
    }
    const { db: ops } = await getReadyOpsDb();
    const client = clientOfDb(ops);
    const assignments = await client.execute("SELECT id, incident_id, status, notes FROM verification_assignments");
    expect(assignments.rows).toHaveLength(1);
    expect(String(assignments.rows[0].incident_id)).toBe("inc_lahar_1");
    expect(String(assignments.rows[0].status)).toBe("ASSIGNED");
    const incident = (await client.execute("SELECT lifecycle_status, trust_tier FROM live_incidents WHERE id = 'inc_lahar_1'")).rows[0];
    expect(String(incident.lifecycle_status)).toBe("PERLU_VERIFIKASI");
    expect(String(incident.trust_tier)).toBe("TIER_3_PERLU_VERIFIKASI");
    const timeline = await client.execute("SELECT event_type, summary FROM live_incident_timeline WHERE incident_id = 'inc_lahar_1'");
    expect(timeline.rows.some((r) => String(r.event_type) === "CITIZEN_REPORT")).toBe(true);
    expect(JSON.stringify(timeline.rows)).not.toContain("gemuruh");
    const audit = await client.execute("SELECT action, detail_json FROM audit_logs_ops WHERE action = 'citizen_cluster.ground_check_triggered'");
    expect(audit.rows).toHaveLength(1);
    expect(String(audit.rows[0].detail_json)).not.toContain("Air sungai");
    // Laporan keempat dari perangkat lain bergabung ke klaster yang sama TANPA penugasan kedua.
    await post("live", payload({ clientRef: "ref-live-00000004", deviceId: "perangkat-live-0004", lat: -7.6004, lng: 110.4504 }));
    expect((await client.execute("SELECT COUNT(*) AS n FROM verification_assignments")).rows[0].n).toBe(1);
    const view = (await (await listRoute.GET(req("/api/v1/citizen-reports?mode=live"))).json()) as { tickets: Array<{ status: string }>; dataLabel: string };
    expect(view.dataLabel).toBe("LIVE");
    expect(view.tickets.every((t) => t.status === "DITUGASKAN")).toBe(true);
  });

  it("tanpa insiden Live terkait: penugasan memakai pseudo-insiden klaster; Simulasi tetap kosong (terisolasi)", async () => {
    for (let i = 1; i <= 3; i += 1) await post("live", payload({ clientRef: `ref-live-0000000${i}`, deviceId: `perangkat-live-000${i}` }));
    const { db: ops } = await getReadyOpsDb();
    const row = (await clientOfDb(ops).execute("SELECT incident_id FROM verification_assignments")).rows[0];
    expect(String(row.incident_id)).toMatch(/^warga_cl_/);
    const sim = (await (await listRoute.GET(req("/api/v1/citizen-reports?mode=simulation"))).json()) as { tickets: unknown[] };
    expect(sim.tickets).toHaveLength(0);
  });
});

describe("N23-3 - retensi (N21-3)", () => {
  it("laporan warga Live lewat masa simpan dianonimkan (kontak, foto, uraian, sidik perangkat); dry-run hanya menghitung", async () => {
    await post("live", payload({ contactInfo: "kontak-uji", photo: JPEG }));
    const { db: ops } = await getReadyOpsDb();
    const { db: sim } = await getReadyDb();
    const client = clientOfDb(ops);
    await client.execute("UPDATE live_citizen_report SET created_at = '2020-01-01T00:00:00.000Z'");
    const { policy } = resolveRetentionPolicy({});
    const now = new Date("2026-12-13T00:00:00.000Z");
    const dry = await runRetention({ sim, ops }, { now, policy, dryRun: true });
    expect(dry.citizenReportsAnonymized).toBe(1);
    expect(String((await client.execute("SELECT contact_info FROM live_citizen_report")).rows[0].contact_info)).toBe("kontak-uji");
    const real = await runRetention({ sim, ops }, { now, policy, dryRun: false });
    expect(real.citizenReportsAnonymized).toBe(1);
    const row = (await client.execute("SELECT contact_info, photo_b64, detail_text, device_hash FROM live_citizen_report")).rows[0];
    expect(row.contact_info).toBeNull();
    expect(row.photo_b64).toBeNull();
    expect(String(row.detail_text)).toBe("[dianonimkan]");
    expect(String(row.device_hash)).toBe("anon");
    expect((await runRetention({ sim, ops }, { now, policy, dryRun: false })).citizenReportsAnonymized).toBe(0);
  });
});
