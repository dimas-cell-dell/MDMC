/**
 * N22-4 - instrumen uji pengguna: rumus SUS standar, validasi kiriman, penyimpanan ANONIM di opsDb, ringkasan agregat
 * (rata-rata SUS, tugas tersulit; kosong => null, bukan 0), dan rute publik. Hermetik (`:memory:`).
 */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getReadyOpsDb, resetGlobalDbForTests } from "@/db";
import { clientOfDb } from "@/lib/audit/opsAudit";
import { SUS_ITEMS, USABILITY_TASKS, parseSubmission, scoreSus } from "@/lib/usability/sus";
import { aggregateUsability, insertSession } from "@/lib/usability/store";
import * as route from "@/app/api/v1/usability/route";

const SAVED = { db: process.env.MDIS_DB_URL, ops: process.env.MDIS_OPS_DB_URL };

beforeEach(async () => {
  process.env.MDIS_DB_URL = ":memory:";
  delete process.env.MDIS_OPS_DB_URL;
  await resetGlobalDbForTests();
});
afterAll(async () => {
  await resetGlobalDbForTests();
  if (SAVED.db === undefined) delete process.env.MDIS_DB_URL;
  else process.env.MDIS_DB_URL = SAVED.db;
  if (SAVED.ops === undefined) delete process.env.MDIS_OPS_DB_URL;
  else process.env.MDIS_OPS_DB_URL = SAVED.ops;
});

const IDEAL = [5, 1, 5, 1, 5, 1, 5, 1, 5, 1];
const NEUTRAL = Array.from({ length: 10 }, () => 3);
const WORST = [1, 5, 1, 5, 1, 5, 1, 5, 1, 5];

function body(overrides: Record<string, unknown> = {}) {
  return {
    consent: true,
    group: "relawan",
    answers: IDEAL,
    tasks: USABILITY_TASKS.map((t, i) => ({ taskId: t.id, seconds: 30 + i * 10, success: true })),
    ...overrides,
  };
}
const post = (payload: unknown) =>
  route.POST(new NextRequest("http://127.0.0.1:3000/api/v1/usability", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }));

describe("N22-4 - rumus SUS", () => {
  it("10 butir berbahasa Indonesia; semua netral => 50, semua ideal => 100, terburuk => 0", () => {
    expect(SUS_ITEMS).toHaveLength(10);
    expect(scoreSus(NEUTRAL)).toBe(50);
    expect(scoreSus(IDEAL)).toBe(100);
    expect(scoreSus(WORST)).toBe(0);
  });

  it("kasus acuan campuran dan skor 2,5 dengan desimal", () => {
    // Butir ganjil (skor-1): 5,4,5,3,4 => 4+3+4+2+3 = 16; butir genap (5-skor): 2,3,2,3,2 => 3+2+3+2+3 = 13 => 29 * 2,5 = 72,5
    expect(scoreSus([5, 2, 4, 3, 5, 2, 3, 3, 4, 2])).toBe(72.5);
  });

  it("menolak jawaban di luar 1-5, bukan bilangan bulat, atau jumlah salah", () => {
    expect(() => scoreSus([1, 2, 3])).toThrow();
    expect(() => scoreSus([...IDEAL.slice(0, 9), 6])).toThrow();
    expect(() => scoreSus([...IDEAL.slice(0, 9), 2.5])).toThrow();
  });
});

describe("N22-4 - validasi kiriman", () => {
  it("menerima kiriman sah; wajib persetujuan; kelompok dibatasi; tugas tak dikenal ditolak", () => {
    expect(parseSubmission(body()).ok).toBe(true);
    expect(parseSubmission(body({ consent: false }))).toMatchObject({ ok: false });
    expect(parseSubmission(body({ group: "Budi Santoso" }))).toMatchObject({ ok: false });
    expect(parseSubmission(body({ tasks: [{ taskId: "tak_dikenal", seconds: 5, success: true }] }))).toMatchObject({ ok: false });
    expect(parseSubmission(body({ tasks: [{ taskId: USABILITY_TASKS[0].id, seconds: -1, success: true }] }))).toMatchObject({ ok: false });
    expect(parseSubmission(body({ tasks: [{ taskId: USABILITY_TASKS[0].id, seconds: 99999, success: true }] }))).toMatchObject({ ok: false });
  });

  it("kolom tambahan (nama/kontak) dibuang, bukan disimpan", () => {
    const parsed = parseSubmission({ ...body(), name: "Budi", email: "a@b.test", phone: "0812" });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(Object.keys(parsed.value).sort()).toEqual(["answers", "group", "tasks"]);
  });
});

describe("N22-4 - penyimpanan anonim dan agregat", () => {
  it("tabel tidak punya kolom identitas", async () => {
    const { db } = await getReadyOpsDb();
    const cols = await clientOfDb(db).execute("PRAGMA table_info(usability_sessions)");
    const names = cols.rows.map((r) => String(r.name));
    expect(names.length).toBeGreaterThan(3);
    for (const forbidden of ["name", "nama", "email", "phone", "telepon", "hp", "username", "user_id", "ip", "contact"]) {
      expect(names.some((n) => n === forbidden || n.includes(`${forbidden}_`) || n.endsWith(`_${forbidden}`))).toBe(false);
    }
  });

  it("agregat kosong => null (bukan 0/NaN); tidak ada tugas tersulit", async () => {
    const { db } = await getReadyOpsDb();
    const agg = await aggregateUsability(db);
    expect(agg).toMatchObject({ participants: 0, averageSus: null, medianSus: null, hardestTask: null });
    expect(JSON.stringify(agg)).not.toMatch(/NaN|undefined/);
  });

  it("rata-rata/median SUS dan tugas tersulit (tingkat keberhasilan terendah, lalu waktu median tertinggi)", async () => {
    const { db } = await getReadyOpsDb();
    const t = USABILITY_TASKS;
    const mk = (answers: number[], hardFail: boolean) => ({
      group: "relawan" as const,
      answers,
      tasks: t.map((task, i) => ({ taskId: task.id, seconds: 20 + i, success: !(hardFail && i === 2) })),
    });
    await insertSession(db, mk(IDEAL, true));
    await insertSession(db, mk(NEUTRAL, true));
    await insertSession(db, mk(NEUTRAL, false));
    const agg = await aggregateUsability(db);
    expect(agg.participants).toBe(3);
    expect(agg.averageSus).toBe(66.7);
    expect(agg.medianSus).toBe(50);
    expect(agg.hardestTask?.taskId).toBe(t[2].id);
    expect(agg.hardestTask?.successRate).toBe(33);
    expect(agg.tasks.find((x) => x.taskId === t[0].id)).toMatchObject({ attempts: 3, successRate: 100, medianSeconds: 20 });
  });
});

describe("N22-4 - rute /api/v1/usability", () => {
  it("POST sah => 201 dengan skor; GET agregat publik", async () => {
    const res = await post(body());
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ ok: true, susScore: 100 });
    const agg = (await (await route.GET()).json()) as { participants: number; averageSus: number };
    expect(agg).toMatchObject({ ok: true, participants: 1, averageSus: 100 });
  });

  it("tanpa persetujuan => 422; JSON rusak => 400; tidak ada baris tersimpan", async () => {
    expect((await post(body({ consent: false }))).status).toBe(422);
    const bad = await route.POST(new NextRequest("http://127.0.0.1:3000/api/v1/usability", { method: "POST", body: "{bukan json" }));
    expect(bad.status).toBe(400);
    expect(((await (await route.GET()).json()) as { participants: number }).participants).toBe(0);
  });

  it("jawaban tersimpan hanya sebagai angka; respons tidak memuat identitas", async () => {
    await post({ ...body(), name: "Budi Santoso", email: "x@y.test" });
    const { db } = await getReadyOpsDb();
    const rows = await clientOfDb(db).execute("SELECT * FROM usability_sessions");
    expect(JSON.stringify(rows.rows)).not.toMatch(/Budi|x@y\.test/);
  });
});