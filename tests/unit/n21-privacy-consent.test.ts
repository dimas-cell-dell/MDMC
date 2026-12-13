/**
 * N21-3 — rekam persetujuan (consent) eksplisit untuk notifikasi (dikonsumsi `N21-4`): tanpa persetujuan aktif tidak
 * ada pesan yang boleh dikirim. Hermetik: `:memory:`, tanpa jaringan.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOpsDb, ensureOpsSchema, type DbConnection } from "@/db";
import { verifyOpsAuditChain } from "@/lib/audit/opsAudit";
import { CURRENT_PRIVACY_POLICY_VERSION } from "@/lib/privacy/classification";
import {
  CONSENT_CHANNELS,
  CONSENT_PURPOSES,
  grantConsent,
  hasActiveConsent,
  isValidSubjectRef,
  listConsents,
  withdrawConsent,
} from "@/lib/privacy/consent";

let ops: DbConnection;
const NOW = new Date("2026-12-13T05:00:00.000Z");
const LATER = new Date("2026-12-14T05:00:00.000Z");
const SUBJECT = "usr_6f1c2d3e-0a1b-4c5d-8e9f-1234567890ab";
const ACTOR = { actorRole: "relawan_sleman", actorUserId: SUBJECT };

beforeEach(async () => {
  ops = createOpsDb(":memory:");
  await ensureOpsSchema(ops.client);
});

afterEach(() => {
  ops.client.close();
});

async function auditActions(): Promise<string[]> {
  const res = await ops.client.execute("SELECT action FROM audit_logs_ops ORDER BY id");
  return res.rows.map((r) => String(r.action));
}

describe("N21-3 · rujukan subjek harus pseudonim (bukan nomor/email/nama)", () => {
  it("menerima id pseudonim usr_/rcp_ dan menolak nomor HP, email, nama, serta teks bebas", () => {
    expect(isValidSubjectRef(SUBJECT)).toBe(true);
    expect(isValidSubjectRef("rcp_5a6b7c8d9e0f")).toBe(true);
    for (const bad of [
      "081200009999",
      "0812-0000-9999",
      "+62 812 0000 9999",
      "budi@contoh.test",
      "Budi Santoso Fiktif",
      "usr_",
      "usr_a",
      "relawan_1",
      "",
      "usr_" + "x".repeat(200),
    ]) {
      expect(isValidSubjectRef(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it("konstanta tujuan dan kanal sesuai rancangan N21-4", () => {
    expect([...CONSENT_PURPOSES]).toEqual(["notifikasi_relawan"]);
    expect([...CONSENT_CHANNELS]).toEqual(["web_push", "telegram", "whatsapp"]);
  });
});

describe("N21-3 · pemberian dan penarikan persetujuan", () => {
  it("tanpa rekam ⇒ tidak ada persetujuan aktif (default tertutup)", async () => {
    expect(await hasActiveConsent(ops.db, SUBJECT, "notifikasi_relawan", "web_push")).toBe(false);
    expect(await listConsents(ops.db, SUBJECT)).toEqual([]);
  });

  it("memberi persetujuan mencatat versi kebijakan, waktu, jalur, dan audit consent.granted", async () => {
    const result = await grantConsent(
      ops.db,
      { subjectRef: SUBJECT, purpose: "notifikasi_relawan", channel: "web_push", grantedVia: "antarmuka", ...ACTOR },
      NOW
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.created).toBe(true);
    expect(result.record).toMatchObject({
      subjectRef: SUBJECT,
      purpose: "notifikasi_relawan",
      channel: "web_push",
      policyVersion: CURRENT_PRIVACY_POLICY_VERSION,
      grantedAt: NOW.toISOString(),
      grantedVia: "antarmuka",
      withdrawnAt: null,
    });
    expect(await hasActiveConsent(ops.db, SUBJECT, "notifikasi_relawan", "web_push")).toBe(true);
    expect(await auditActions()).toEqual(["consent.granted"]);
  });

  it("persetujuan bersifat per kanal: web_push tidak berarti telegram/whatsapp", async () => {
    await grantConsent(
      ops.db,
      { subjectRef: SUBJECT, purpose: "notifikasi_relawan", channel: "web_push", grantedVia: "antarmuka", ...ACTOR },
      NOW
    );
    expect(await hasActiveConsent(ops.db, SUBJECT, "notifikasi_relawan", "telegram")).toBe(false);
    expect(await hasActiveConsent(ops.db, SUBJECT, "notifikasi_relawan", "whatsapp")).toBe(false);
    expect(await hasActiveConsent(ops.db, "usr_00000000-aaaa-bbbb-cccc-000000000000", "notifikasi_relawan", "web_push")).toBe(false);
  });

  it("pemberian ulang saat masih aktif bersifat idempoten (satu baris, satu audit)", async () => {
    const input = {
      subjectRef: SUBJECT,
      purpose: "notifikasi_relawan" as const,
      channel: "telegram" as const,
      grantedVia: "antarmuka" as const,
      ...ACTOR,
    };
    const first = await grantConsent(ops.db, input, NOW);
    const second = await grantConsent(ops.db, input, LATER);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(second.created).toBe(false);
    expect(second.record.id).toBe(first.record.id);
    expect(second.record.grantedAt).toBe(NOW.toISOString());
    expect((await listConsents(ops.db, SUBJECT)).length).toBe(1);
    expect(await auditActions()).toEqual(["consent.granted"]);
  });

  it("menarik persetujuan menonaktifkan seketika; tarik dua kali ditolak; audit consent.withdrawn", async () => {
    await grantConsent(
      ops.db,
      { subjectRef: SUBJECT, purpose: "notifikasi_relawan", channel: "whatsapp", grantedVia: "antarmuka", ...ACTOR },
      NOW
    );
    const withdrawn = await withdrawConsent(
      ops.db,
      { subjectRef: SUBJECT, purpose: "notifikasi_relawan", channel: "whatsapp", ...ACTOR },
      LATER
    );
    expect(withdrawn.ok).toBe(true);
    if (!withdrawn.ok) return;
    expect(withdrawn.record.withdrawnAt).toBe(LATER.toISOString());
    expect(await hasActiveConsent(ops.db, SUBJECT, "notifikasi_relawan", "whatsapp")).toBe(false);

    const again = await withdrawConsent(
      ops.db,
      { subjectRef: SUBJECT, purpose: "notifikasi_relawan", channel: "whatsapp", ...ACTOR },
      LATER
    );
    expect(again).toMatchObject({ ok: false, code: "NOT_ACTIVE" });

    const unknown = await withdrawConsent(
      ops.db,
      { subjectRef: "usr_ffffffff-0000-0000-0000-000000000000", purpose: "notifikasi_relawan", channel: "web_push", ...ACTOR },
      LATER
    );
    expect(unknown).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await auditActions()).toEqual(["consent.granted", "consent.withdrawn"]);
  });

  it("memberi lagi setelah ditarik mengaktifkan kembali rekam yang sama dan mencatat audit baru", async () => {
    const base = { subjectRef: SUBJECT, purpose: "notifikasi_relawan" as const, channel: "web_push" as const, ...ACTOR };
    const first = await grantConsent(ops.db, { ...base, grantedVia: "antarmuka" }, NOW);
    await withdrawConsent(ops.db, base, LATER);
    const regrant = await grantConsent(ops.db, { ...base, grantedVia: "admin_atas_permintaan" }, new Date("2026-12-15T00:00:00.000Z"));
    expect(first.ok && regrant.ok).toBe(true);
    if (!first.ok || !regrant.ok) return;
    expect(regrant.created).toBe(false);
    expect(regrant.record.id).toBe(first.record.id);
    expect(regrant.record.withdrawnAt).toBeNull();
    expect(regrant.record.grantedVia).toBe("admin_atas_permintaan");
    expect(await hasActiveConsent(ops.db, SUBJECT, "notifikasi_relawan", "web_push")).toBe(true);
    expect(await auditActions()).toEqual(["consent.granted", "consent.withdrawn", "consent.granted"]);
  });

  it("menolak subjek tidak pseudonim, tujuan/kanal tak dikenal; tidak ada baris maupun audit yang tertulis", async () => {
    const phone = await grantConsent(
      ops.db,
      { subjectRef: "0812-0000-9999", purpose: "notifikasi_relawan", channel: "whatsapp", grantedVia: "antarmuka", ...ACTOR },
      NOW
    );
    expect(phone).toMatchObject({ ok: false, code: "INVALID_SUBJECT" });
    const badPurpose = await grantConsent(
      ops.db,
      { subjectRef: SUBJECT, purpose: "pemasaran" as never, channel: "web_push", grantedVia: "antarmuka", ...ACTOR },
      NOW
    );
    expect(badPurpose).toMatchObject({ ok: false, code: "INVALID_PURPOSE" });
    const badChannel = await grantConsent(
      ops.db,
      { subjectRef: SUBJECT, purpose: "notifikasi_relawan", channel: "sms" as never, grantedVia: "antarmuka", ...ACTOR },
      NOW
    );
    expect(badChannel).toMatchObject({ ok: false, code: "INVALID_CHANNEL" });
    const count = await ops.client.execute("SELECT COUNT(*) AS n FROM consent_records");
    expect(Number(count.rows[0].n)).toBe(0);
    expect(await auditActions()).toEqual([]);
  });

  it("audit hanya memuat metadata (tanpa kontak) dan rantai tetap utuh", async () => {
    await grantConsent(
      ops.db,
      { subjectRef: SUBJECT, purpose: "notifikasi_relawan", channel: "telegram", grantedVia: "antarmuka", ...ACTOR },
      NOW
    );
    await withdrawConsent(ops.db, { subjectRef: SUBJECT, purpose: "notifikasi_relawan", channel: "telegram", ...ACTOR }, LATER);
    const rows = await ops.client.execute("SELECT entity_type, detail_json, actor_role FROM audit_logs_ops ORDER BY id");
    for (const row of rows.rows) {
      expect(String(row.entity_type)).toBe("consent");
      const detail = JSON.parse(String(row.detail_json)) as Record<string, unknown>;
      expect(Object.keys(detail).sort()).toEqual(
        expect.arrayContaining(["channel", "policyVersion", "purpose", "subjectRef"])
      );
    }
    expect(await verifyOpsAuditChain(ops.db)).toMatchObject({ intact: true, chainedRows: 2 });
  });
});
