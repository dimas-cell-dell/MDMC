/**
 * N21-4 — kotak keluar notifikasi: persetujuan wajib, idempoten, batas laju, jam tenang, larangan instruksi, dan
 * larangan menghubungi PCM/PRM langsung. Hermetik: `:memory:`, tanpa jaringan.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import { verifyOpsAuditChain } from "@/lib/audit/opsAudit";
import { resolveNotifyConfig } from "@/lib/notify/config";
import { listEndpointsForUnit, registerEndpoint, removeEndpoint } from "@/lib/notify/endpoints";
import { computeNotBefore, enqueueNotification, listOutbox } from "@/lib/notify/outbox";
import { grantConsent, withdrawConsent } from "@/lib/privacy/consent";

let ops: DbConnection;
const CONFIG = resolveNotifyConfig({});
// 2026-12-13 05:00 UTC = 12:00 WIB (di luar jam tenang)
const NOON = new Date("2026-12-13T05:00:00.000Z");
// 2026-12-13 17:00 UTC = 00:00 WIB 14 Des (di dalam jam tenang)
const MIDNIGHT = new Date("2026-12-13T17:00:00.000Z");
const U1 = "usr_6f1c2d3e-0a1b-4c5d-8e9f-1234567890ab";
const U2 = "usr_7a2d3e4f-1b2c-4d6e-9fa0-234567890abc";
const ACTOR = { actorRole: "relawan_sleman", actorUserId: U1 };
const WEBPUSH_ADDR = JSON.stringify({
  endpoint: "https://push.contoh.test/abc123",
  keys: { p256dh: "BPkunciUjiTidakNyata", auth: "authUji" },
});

beforeEach(async () => {
  ops = createOpsDb(":memory:");
  await ensureOpsSchema(ops.client);
});
afterEach(() => ops.client.close());

async function setup(recipient = U1, level: "daerah" | "cabang" | "ranting" | "wilayah" | "pusat" = "daerah", consent = true) {
  const reg = await registerEndpoint(
    ops.db,
    { recipientId: recipient, channel: "web_push", address: WEBPUSH_ADDR, unitLabel: "TRC MDMC PDM Bantul", unitLevel: level },
    NOON
  );
  expect(reg.ok).toBe(true);
  if (consent) {
    const granted = await grantConsent(
      ops.db,
      { subjectRef: recipient, purpose: "notifikasi_relawan", channel: "web_push", grantedVia: "antarmuka", ...ACTOR },
      NOON
    );
    expect(granted.ok).toBe(true);
  }
}

function input(key: string, overrides: Record<string, unknown> = {}) {
  return {
    recipientId: U1,
    channel: "web_push" as const,
    templateId: "ground_check_ditugaskan" as const,
    params: { regionName: "Kabupaten Bantul", hazardLabel: "banjir", deadlineMinutes: 45 },
    idempotencyKey: key,
    ...overrides,
  };
}

describe("N21-4 · titik akhir penerima", () => {
  it("validasi alamat per kanal dan subjek pseudonim; nomor/nama sebagai id penerima ditolak", async () => {
    const bad = [
      { recipientId: "081200009999", channel: "web_push", address: WEBPUSH_ADDR },
      { recipientId: U1, channel: "web_push", address: "bukan-json" },
      { recipientId: U1, channel: "web_push", address: JSON.stringify({ endpoint: "http://tidak-aman.test/x", keys: { p256dh: "a", auth: "b" } }) },
      { recipientId: U1, channel: "telegram", address: "abc" },
      { recipientId: U1, channel: "whatsapp", address: "12" },
      { recipientId: U1, channel: "sms", address: "081200000001" },
    ];
    for (const item of bad) {
      const res = await registerEndpoint(
        ops.db,
        { ...(item as object), unitLabel: "TRC MDMC PDM Bantul", unitLevel: "daerah" } as never,
        NOON
      );
      expect(res.ok, JSON.stringify(item)).toBe(false);
    }
    const ok = await registerEndpoint(
      ops.db,
      { recipientId: U1, channel: "telegram", address: "123456789", unitLabel: "TRC MDMC PDM Bantul", unitLevel: "daerah" },
      NOON
    );
    expect(ok.ok).toBe(true);
  });

  it("pendaftaran ulang memperbarui (satu baris per penerima+kanal); hapus mengosongkan", async () => {
    await setup();
    await setup();
    expect((await listEndpointsForUnit(ops.db, "trc mdmc pdm bantul")).length).toBe(1); // cocok tanpa peka huruf
    expect(await removeEndpoint(ops.db, U1, "web_push")).toBe(true);
    expect((await listEndpointsForUnit(ops.db, "TRC MDMC PDM Bantul")).length).toBe(0);
    expect(await removeEndpoint(ops.db, U1, "web_push")).toBe(false);
  });
});

describe("N21-4 · persetujuan wajib", () => {
  it("tanpa persetujuan aktif ⇒ baris DITAHAN_BELUM_SETUJU (tidak pernah DIANTRIKAN)", async () => {
    await setup(U1, "daerah", false);
    const res = await enqueueNotification(ops.db, input("k1"), NOON, CONFIG);
    expect(res).toMatchObject({ ok: true, status: "DITAHAN_BELUM_SETUJU", duplicate: false });
    const rows = await listOutbox(ops.db, {});
    expect(rows.map((r) => r.status)).toEqual(["DITAHAN_BELUM_SETUJU"]);
  });

  it("dengan persetujuan aktif ⇒ DIANTRIKAN; setelah ditarik ⇒ pesan baru kembali ditahan", async () => {
    await setup();
    const first = await enqueueNotification(ops.db, input("k1"), NOON, CONFIG);
    expect(first).toMatchObject({ ok: true, status: "DIANTRIKAN" });
    const withdrawn = await withdrawConsent(
      ops.db,
      { subjectRef: U1, purpose: "notifikasi_relawan", channel: "web_push", ...ACTOR },
      NOON
    );
    expect(withdrawn.ok).toBe(true);
    const second = await enqueueNotification(ops.db, input("k2"), NOON, CONFIG);
    expect(second).toMatchObject({ ok: true, status: "DITAHAN_BELUM_SETUJU" });
  });

  it("persetujuan untuk kanal LAIN tidak berlaku", async () => {
    await setup(U1, "daerah", false);
    await grantConsent(
      ops.db,
      { subjectRef: U1, purpose: "notifikasi_relawan", channel: "telegram", grantedVia: "antarmuka", ...ACTOR },
      NOON
    );
    const res = await enqueueNotification(ops.db, input("k1"), NOON, CONFIG);
    expect(res).toMatchObject({ ok: true, status: "DITAHAN_BELUM_SETUJU" });
  });

  it("tanpa titik akhir terdaftar ⇒ NO_ENDPOINT dan tidak ada baris", async () => {
    const res = await enqueueNotification(ops.db, input("k1"), NOON, CONFIG);
    expect(res).toMatchObject({ ok: false, code: "NO_ENDPOINT" });
    expect((await listOutbox(ops.db, {})).length).toBe(0);
  });
});

describe("N21-4 · idempoten", () => {
  it("kunci idempotensi sama ⇒ tidak ada baris kedua dan mengembalikan baris yang ada", async () => {
    await setup();
    const a = await enqueueNotification(ops.db, input("sama"), NOON, CONFIG);
    const b = await enqueueNotification(ops.db, input("sama"), new Date(NOON.getTime() + 60_000), CONFIG);
    expect(a).toMatchObject({ ok: true, duplicate: false });
    expect(b).toMatchObject({ ok: true, duplicate: true });
    if (a.ok && b.ok) expect(b.id).toBe(a.id);
    expect((await listOutbox(ops.db, {})).length).toBe(1);
  });

  it("pesan yang ditahan karena belum setuju juga tidak digandakan oleh pemicu ulang", async () => {
    await setup(U1, "daerah", false);
    await enqueueNotification(ops.db, input("tahan"), NOON, CONFIG);
    await enqueueNotification(ops.db, input("tahan"), NOON, CONFIG);
    expect((await listOutbox(ops.db, {})).length).toBe(1);
  });
});

describe("N21-4 · batas laju per penerima", () => {
  it("melewati batas per jam ⇒ RATE_LIMITED; jendela bergeser setelah 1 jam", async () => {
    await setup();
    const config = resolveNotifyConfig({ MDIS_NOTIFY_RATE_PER_HOUR: "2" });
    expect((await enqueueNotification(ops.db, input("a"), NOON, config)).ok).toBe(true);
    expect((await enqueueNotification(ops.db, input("b"), NOON, config)).ok).toBe(true);
    const third = await enqueueNotification(ops.db, input("c"), NOON, config);
    expect(third).toMatchObject({ ok: false, code: "RATE_LIMITED" });
    const later = await enqueueNotification(ops.db, input("d"), new Date(NOON.getTime() + 61 * 60_000), config);
    expect(later.ok).toBe(true);
  });

  it("batas dihitung per penerima (penerima lain tidak terpengaruh)", async () => {
    await setup(U1);
    await setup(U2);
    const config = resolveNotifyConfig({ MDIS_NOTIFY_RATE_PER_HOUR: "1" });
    expect((await enqueueNotification(ops.db, input("a"), NOON, config)).ok).toBe(true);
    expect((await enqueueNotification(ops.db, input("b", { recipientId: U2 }), NOON, config)).ok).toBe(true);
    expect((await enqueueNotification(ops.db, input("c"), NOON, config)).ok).toBe(false);
  });
});

describe("N21-4 · jam tenang", () => {
  it("computeNotBefore: di dalam jendela ⇒ akhir jendela (UTC ISO); di luar ⇒ null; jendela melintasi tengah malam", () => {
    const quiet = { startMinutes: 22 * 60, endMinutes: 5 * 60 };
    expect(computeNotBefore(NOON, quiet, 420)).toBeNull();
    // 00:00 WIB 14 Des ⇒ berakhir 05:00 WIB 14 Des = 22:00 UTC 13 Des
    expect(computeNotBefore(MIDNIGHT, quiet, 420)).toBe("2026-12-13T22:00:00.000Z");
    // 23:00 WIB 13 Des (16:00 UTC) ⇒ berakhir 05:00 WIB 14 Des
    expect(computeNotBefore(new Date("2026-12-13T16:00:00.000Z"), quiet, 420)).toBe("2026-12-13T22:00:00.000Z");
    expect(computeNotBefore(MIDNIGHT, null, 420)).toBeNull();
  });

  it("jenis non-mendesak ditunda ke akhir jam tenang; 'peringatan' tidak pernah ditunda", async () => {
    await setup();
    const info = await enqueueNotification(ops.db, input("info"), MIDNIGHT, CONFIG);
    expect(info).toMatchObject({ ok: true, status: "DIANTRIKAN", notBefore: "2026-12-13T22:00:00.000Z" });
    const alert = await enqueueNotification(
      ops.db,
      input("peringatan", {
        templateId: "eskalasi_merah_30",
        params: { regionName: "Kabupaten Bantul", hazardLabel: "banjir", minutes: 35 },
      }),
      MIDNIGHT,
      CONFIG
    );
    expect(alert).toMatchObject({ ok: true, status: "DIANTRIKAN", notBefore: null });
  });
});

describe("N21-4 · aturan domain: Koordinasi, bukan Instruksi; PCM/PRM lewat jalur Pimpinan", () => {
  it("permintaan jenis 'instruksi' ditolak dengan pesan persis", async () => {
    await setup();
    const res = await enqueueNotification(ops.db, input("x", { kind: "instruksi" }), NOON, CONFIG);
    expect(res).toMatchObject({
      ok: false,
      code: "INSTRUKSI_DILARANG",
      error: "Lembaga tidak menerbitkan instruksi (SK PP 264/2012; Qaidah UPP Ps. 7)",
    });
    expect((await listOutbox(ops.db, {})).length).toBe(0);
  });

  it.each(["cabang", "ranting"] as const)("penerima tingkat %s (PCM/PRM) tidak dikontak langsung oleh MDMC", async (level) => {
    await setup(U1, level);
    const res = await enqueueNotification(ops.db, input("x"), NOON, CONFIG);
    expect(res).toMatchObject({ ok: false, code: "PCM_PRM_VIA_PIMPINAN" });
    expect((await listOutbox(ops.db, {})).length).toBe(0);
  });

  it.each(["pusat", "wilayah", "daerah"] as const)("penerima tingkat %s boleh", async (level) => {
    await setup(U1, level);
    expect((await enqueueNotification(ops.db, input("x"), NOON, CONFIG)).ok).toBe(true);
  });

  it("jenis pesan yang tersimpan selalu salah satu dari empat jenis Koordinasi", async () => {
    await setup();
    await enqueueNotification(ops.db, input("x"), NOON, CONFIG);
    const rows = await listOutbox(ops.db, {});
    expect(["informasi", "peringatan", "permintaan_data", "tawaran_asistensi"]).toContain(rows[0].kind);
  });
});

describe("N21-4 · isi baris & privasi", () => {
  it("payload hanya berisi parameter templat yang sudah dirender; tidak memuat alamat penerima", async () => {
    await setup();
    await enqueueNotification(ops.db, input("x"), NOON, CONFIG);
    const raw = await ops.client.execute("SELECT payload_json, recipient_id FROM notification_outbox");
    const payload = String(raw.rows[0].payload_json);
    expect(payload).toContain("Kabupaten Bantul");
    expect(payload).not.toContain("push.contoh.test");
    expect(payload).not.toMatch(/p256dh|auth/i);
    expect(String(raw.rows[0].recipient_id)).toBe(U1);
  });

  it("listOutbox menyaring per penerima dan status", async () => {
    await setup(U1);
    await setup(U2, "daerah", false);
    await enqueueNotification(ops.db, input("a"), NOON, CONFIG);
    await enqueueNotification(ops.db, input("b", { recipientId: U2 }), NOON, CONFIG);
    expect((await listOutbox(ops.db, { recipientId: U1 })).length).toBe(1);
    expect((await listOutbox(ops.db, { status: "DITAHAN_BELUM_SETUJU" })).length).toBe(1);
    expect((await listOutbox(ops.db, {})).length).toBe(2);
  });

  it("rantai audit tetap utuh dan tidak memuat alamat/payload", async () => {
    await setup();
    await enqueueNotification(ops.db, input("x"), NOON, CONFIG);
    const verified = await verifyOpsAuditChain(ops.db);
    expect(verified.intact).toBe(true);
    const audit = await ops.client.execute("SELECT action, detail_json FROM audit_logs_ops");
    const all = JSON.stringify(audit.rows);
    expect(all).not.toContain("push.contoh.test");
    expect(all).not.toContain("p256dh");
  });
});
