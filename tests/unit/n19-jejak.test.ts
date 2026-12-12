/**
 * N19-4 · Jejak Data (G17): satu laporan lapangan menyeberangi modul-modul, tiap simpul
 * adalah SATU baris peristiwa dunia sungguhan yang tercermin di `audit_logs`.
 *
 * Bagian murni menguji `buildJejakNodes`; bagian DB memastikan simpul berasal dari baris
 * nyata (seq + audit id), tumbuh sesuai jam dunia, dan tidak mengubah sidik jejak.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, ensureSchema, type DbConnection } from "@/db";
import { seedDatabase } from "@/db/seed";
import { auditLogs, fictionalPersonnel, worldEvents } from "@/db/schema";
import { advanceTo, resetWorld } from "@/lib/world/clock";
import { computeFingerprint } from "@/lib/world/fingerprint";
import { getJejakData } from "@/lib/world/jejak";
import { fieldReporterId } from "@/lib/world/scenario";
import {
  JEJAK_SPEC,
  buildJejakNodes,
  type JejakAuditRow,
  type JejakEventRow,
} from "@/lib/tour/jejak";
import { isTourModulId } from "@/lib/tour/index";

const BASELINE_FINGERPRINT = "95b4a7c1670579e077f340c9585c83df54f5aadb24f2c629e99383fe7cd4e920";

describe("N19-4 · Jejak Data (murni)", () => {
  it("spesifikasi: delapan simpul, modul valid, label tanpa angka", () => {
    expect(JEJAK_SPEC).toHaveLength(8);
    for (const s of JEJAK_SPEC) {
      expect(isTourModulId(s.modul), s.type).toBe(true);
      expect(s.label.length).toBeGreaterThan(8);
      expect(s.label).not.toMatch(/\d/);
    }
    expect(new Set(JEJAK_SPEC.map((s) => s.modul)).size).toBe(JEJAK_SPEC.length);
  });

  function row(seq: number, type: string, hhmm: string, payload: Record<string, unknown> = {}): JejakEventRow {
    return {
      seq,
      type,
      worldTime: `2026-12-07T${hhmm}:00+07:00`,
      actorRole: "operator_sleman",
      payload,
    };
  }
  const audit = (seq: number, type: string, id = seq + 100): JejakAuditRow => ({
    id,
    action: type,
    entityId: `seq:${seq}`,
  });

  it("simpul hanya dibuat bila peristiwa DAN baris audit-nya ada; urutan mengikuti spesifikasi", () => {
    const events = [
      row(1, "lahar.detected", "08:10"),
      row(2, "field.report.verified", "08:15"),
      row(3, "asesmen.submitted", "08:30"),
    ];
    const audits = [audit(1, "lahar.detected"), audit(3, "asesmen.submitted")];
    const nodes = buildJejakNodes(events, audits);
    expect(nodes.map((n) => n.type)).toEqual(["lahar.detected", "asesmen.submitted"]);
    expect(nodes.map((n) => n.index)).toEqual([1, 3]);
    expect(nodes[0]?.hhmm).toBe("08:10");
    expect(nodes[0]?.auditId).toBe(101);
    expect(nodes[0]?.modul).toBe("peta");
  });

  it("audit dengan aksi berbeda dari tipe peristiwa tidak dianggap bukti", () => {
    const nodes = buildJejakNodes([row(1, "lahar.detected", "08:10")], [audit(1, "rain.updated")]);
    expect(nodes).toEqual([]);
  });

  it("qrd.run dipilih yang dipicu kelas.approved (bukan QRD gempa malam)", () => {
    const events = [
      row(22, "qrd.run", "09:30", { trigger: "kelas.approved" }),
      row(38, "qrd.run", "21:30", { trigger: "quake.detected" }),
      row(20, "kelas.approved", "09:30"),
    ];
    const audits = [audit(22, "qrd.run"), audit(38, "qrd.run"), audit(20, "kelas.approved")];
    const nodes = buildJejakNodes(events, audits);
    const qrd = nodes.find((n) => n.type === "qrd.run");
    expect(qrd?.seq).toBe(22);
  });
});

describe("N19-4 · Jejak Data dari dunia simulasi", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  it("pada 22:00: delapan simpul berurutan, tiap simpul = baris world_events + audit_logs nyata", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const data = await getJejakData(conn.db);
    expect(data.total).toBe(8);
    expect(data.nodes).toHaveLength(8);
    expect(data.dataStatus).toBe("SIMULASI");

    let lastSeq = 0;
    for (const node of data.nodes) {
      expect(node.seq).toBeGreaterThan(lastSeq);
      lastSeq = node.seq;
      const ev = await conn.db.select().from(worldEvents).where(eq(worldEvents.seq, node.seq));
      expect(ev).toHaveLength(1);
      expect(ev[0]?.type).toBe(node.type);
      expect(ev[0]?.worldTime.slice(11, 16)).toBe(node.hhmm);
      const au = await conn.db.select().from(auditLogs).where(eq(auditLogs.id, node.auditId));
      expect(au).toHaveLength(1);
      expect(au[0]?.entityId).toBe(`seq:${node.seq}`);
      expect(au[0]?.action).toBe(node.type);
      expect(au[0]?.mode).toBe("simulasi");
    }
    expect(data.nodes[0]?.type).toBe("lahar.detected");
    expect(data.nodes[7]?.type).toBe("sitrep.drafted");
  });

  it("tokoh = relawan pelapor seed dunia (nama fiktif dari tabel personel), tanpa nama diketik", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const data = await getJejakData(conn.db);
    const personnelId = fieldReporterId(2026);
    const person = await conn.db
      .select()
      .from(fictionalPersonnel)
      .where(eq(fictionalPersonnel.id, personnelId));
    expect(person).toHaveLength(1);
    expect(data.storyName).toBe(person[0]?.name);
    expect(person[0]?.dataStatus).toBe("SIMULASI");
    const verified = await conn.db
      .select()
      .from(worldEvents)
      .where(eq(worldEvents.type, "field.report.verified"));
    expect(JSON.parse(verified[0]!.payloadJson).reporterPersonnelId).toBe(personnelId);
  });

  it("jejak tumbuh mengikuti jam dunia dan tak pernah mendahului peristiwa", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "05:30");
    expect((await getJejakData(conn.db)).nodes).toHaveLength(0);
    await advanceTo(conn.db, "08:10");
    expect((await getJejakData(conn.db)).nodes.map((n) => n.type)).toEqual(["lahar.detected"]);
    await advanceTo(conn.db, "08:30");
    expect((await getJejakData(conn.db)).nodes.map((n) => n.type)).toEqual([
      "lahar.detected",
      "field.report.verified",
      "asesmen.submitted",
    ]);
    await advanceTo(conn.db, "09:30");
    expect((await getJejakData(conn.db)).nodes).toHaveLength(7);
  });

  it("membaca jejak tidak mengubah sidik jejak dunia", async () => {
    await resetWorld(conn.db, 2026);
    await advanceTo(conn.db, "22:00");
    const before = await computeFingerprint(conn.db);
    await getJejakData(conn.db);
    const after = await computeFingerprint(conn.db);
    expect(before.fingerprint).toBe(BASELINE_FINGERPRINT);
    expect(after.fingerprint).toBe(BASELINE_FINGERPRINT);
  });
});
