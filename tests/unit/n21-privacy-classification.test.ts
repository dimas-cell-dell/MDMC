/**
 * N21-3 — klasifikasi data pribadi (UU PDP) dan kebijakan retensi.
 *
 * Penjaga drift: setiap kolom bernuansa identitas (nama, kontak, pelapor, penerima, kata sandi, dst.) di skema `simDb`
 * maupun `opsDb` WAJIB tercatat di katalog `PERSONAL_DATA_FIELDS` atau di daftar pengecualian bernalar
 * `NON_PERSONAL_NAME_COLUMNS`. Menambah kolom pribadi baru tanpa klasifikasi membuat tes ini merah.
 * Hermetik: `:memory:`, tanpa jaringan.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, createOpsDb, ensureOpsSchema, ensureSchema, type DbConnection } from "@/db";
import {
  CURRENT_PRIVACY_POLICY_VERSION,
  NON_PERSONAL_NAME_COLUMNS,
  PERSONAL_DATA_FIELDS,
  PERSONAL_DATA_SUSPECT_PATTERN,
  findPersonalDataField,
} from "@/lib/privacy/classification";
import {
  DEFAULT_RETENTION_POLICY,
  RETENTION_ENV_VARS,
  resolveRetentionPolicy,
} from "@/lib/privacy/retentionPolicy";

let sim: DbConnection;
let ops: DbConnection;

async function allColumns(conn: DbConnection): Promise<Array<{ table: string; column: string }>> {
  const tables = await conn.client.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );
  const out: Array<{ table: string; column: string }> = [];
  for (const row of tables.rows) {
    const table = String(row.name);
    const info = await conn.client.execute(`PRAGMA table_info(${table})`);
    for (const col of info.rows) out.push({ table, column: String(col.name) });
  }
  return out;
}

beforeAll(async () => {
  sim = createDb(":memory:");
  await ensureSchema(sim.client);
  ops = createOpsDb(":memory:");
  await ensureOpsSchema(ops.client);
});

afterAll(() => {
  sim.client.close();
  ops.client.close();
});

describe("N21-3 · katalog klasifikasi data pribadi", () => {
  it("memiliki versi kebijakan dan setiap entri lengkap (tujuan, penanganan retensi, visibilitas)", () => {
    expect(CURRENT_PRIVACY_POLICY_VERSION).toMatch(/^\d{4}-\d{2}-draf-\d+$/);
    expect(PERSONAL_DATA_FIELDS.length).toBeGreaterThanOrEqual(8);
    for (const field of PERSONAL_DATA_FIELDS) {
      expect(field.table, field.label).toMatch(/^[a-z_]+$/);
      expect(field.column, field.label).toMatch(/^[a-z_]+$/);
      expect(field.purpose.length, `${field.table}.${field.column} tujuan`).toBeGreaterThan(10);
      expect(["anonimkan", "hapus", "manual"]).toContain(field.handling);
      expect(["berwenang", "internal_sistem", "pemilik_dan_admin"]).toContain(field.visibility);
      // Penanganan otomatis wajib punya variabel lingkungan; penanganan manual tidak.
      if (field.handling === "manual") expect(field.retentionEnv).toBeNull();
      else expect(RETENTION_ENV_VARS as readonly string[]).toContain(field.retentionEnv);
    }
  });

  it("tidak ada entri ganda dan `findPersonalDataField` menemukan kolom yang dikenal", () => {
    const keys = PERSONAL_DATA_FIELDS.map((f) => `${f.store}.${f.table}.${f.column}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(findPersonalDataField("ops", "verification_assignments", "assignee_name")?.category).toBe("identitas");
    expect(findPersonalDataField("ops", "verification_assignments", "assignee_contact")?.category).toBe("kontak");
    expect(findPersonalDataField("ops", "users", "password_hash")?.category).toBe("kredensial");
    expect(findPersonalDataField("sim", "field_reports", "reporter_name")?.handling).toBe("manual");
    expect(findPersonalDataField("ops", "audit_logs_ops", "detail_json")).toBeUndefined();
  });

  it("setiap entri katalog menunjuk tabel/kolom yang sungguh ada pada skema sim/ops (tidak ada entri yatim)", async () => {
    const simCols = new Set((await allColumns(sim)).map((c) => `${c.table}.${c.column}`));
    const opsCols = new Set((await allColumns(ops)).map((c) => `${c.table}.${c.column}`));
    for (const field of PERSONAL_DATA_FIELDS) {
      const pool = field.store === "sim" ? simCols : opsCols;
      expect(pool.has(`${field.table}.${field.column}`), `${field.store}.${field.table}.${field.column}`).toBe(true);
    }
  });

  it("penjaga drift: semua kolom bernuansa identitas di simDb & opsDb terklasifikasi atau dikecualikan dengan alasan", async () => {
    const unclassified: string[] = [];
    for (const [store, conn] of [
      ["sim", sim],
      ["ops", ops],
    ] as const) {
      for (const { table, column } of await allColumns(conn)) {
        if (!PERSONAL_DATA_SUSPECT_PATTERN.test(column)) continue;
        const classified = findPersonalDataField(store, table, column) !== undefined;
        const excluded = NON_PERSONAL_NAME_COLUMNS.some(
          (e) => e.store === store && e.table === table && e.column === column
        );
        if (!classified && !excluded) unclassified.push(`${store}.${table}.${column}`);
      }
    }
    expect(unclassified, `Kolom belum diklasifikasikan: ${unclassified.join(", ")}`).toEqual([]);
  });

  it("pengecualian wajib beralasan dan tidak tumpang tindih dengan katalog pribadi", () => {
    for (const entry of NON_PERSONAL_NAME_COLUMNS) {
      expect(entry.reason.length, `${entry.table}.${entry.column}`).toBeGreaterThan(15);
      expect(findPersonalDataField(entry.store, entry.table, entry.column)).toBeUndefined();
    }
    const keys = NON_PERSONAL_NAME_COLUMNS.map((e) => `${e.store}.${e.table}.${e.column}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("N21-3 · kebijakan retensi dari lingkungan", () => {
  it("bawaan masuk akal dan konsisten dengan katalog", () => {
    expect(DEFAULT_RETENTION_POLICY).toMatchObject({
      assignmentDays: 180,
      fieldReportDays: 365,
      inactiveUserDays: 730,
      consentWithdrawnDays: 365,
      sessionDays: 30,
      loginAttemptDays: 1,
    });
    expect(RETENTION_ENV_VARS).toEqual([
      "MDIS_RETENTION_ASSIGNMENT_DAYS",
      "MDIS_RETENTION_FIELD_REPORT_DAYS",
      "MDIS_RETENTION_INACTIVE_USER_DAYS",
      "MDIS_RETENTION_CONSENT_WITHDRAWN_DAYS",
    ]);
  });

  it("tanpa lingkungan ⇒ bawaan tanpa peringatan", () => {
    const resolved = resolveRetentionPolicy({});
    expect(resolved.policy).toEqual(DEFAULT_RETENTION_POLICY);
    expect(resolved.warnings).toEqual([]);
  });

  it("nilai sah (bilangan bulat 1–3650) dipakai", () => {
    const resolved = resolveRetentionPolicy({
      MDIS_RETENTION_ASSIGNMENT_DAYS: "90",
      MDIS_RETENTION_FIELD_REPORT_DAYS: " 30 ",
      MDIS_RETENTION_INACTIVE_USER_DAYS: "3650",
      MDIS_RETENTION_CONSENT_WITHDRAWN_DAYS: "1",
    });
    expect(resolved.policy).toMatchObject({
      assignmentDays: 90,
      fieldReportDays: 30,
      inactiveUserDays: 3650,
      consentWithdrawnDays: 1,
    });
    expect(resolved.warnings).toEqual([]);
  });

  it("nilai tidak sah (0, negatif, pecahan, teks, di atas 3650) kembali ke bawaan dengan peringatan", () => {
    const resolved = resolveRetentionPolicy({
      MDIS_RETENTION_ASSIGNMENT_DAYS: "0",
      MDIS_RETENTION_FIELD_REPORT_DAYS: "-5",
      MDIS_RETENTION_INACTIVE_USER_DAYS: "12.5",
      MDIS_RETENTION_CONSENT_WITHDRAWN_DAYS: "3651",
    });
    expect(resolved.policy).toEqual(DEFAULT_RETENTION_POLICY);
    expect(resolved.warnings).toHaveLength(4);
    expect(resolved.warnings.join("\n")).toContain("MDIS_RETENTION_ASSIGNMENT_DAYS");

    const text = resolveRetentionPolicy({ MDIS_RETENTION_ASSIGNMENT_DAYS: "seratus" });
    expect(text.policy.assignmentDays).toBe(180);
    expect(text.warnings).toHaveLength(1);
  });

  it("nilai kosong dianggap tidak disetel (bawaan, tanpa peringatan)", () => {
    const resolved = resolveRetentionPolicy({ MDIS_RETENTION_ASSIGNMENT_DAYS: "   " });
    expect(resolved.policy.assignmentDays).toBe(180);
    expect(resolved.warnings).toEqual([]);
  });
});
