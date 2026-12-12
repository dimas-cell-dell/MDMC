import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, ensureSchema, type DbConnection } from "@/db";
import { seedDatabase } from "@/db/seed";
import { emitEvent } from "@/lib/world/bus";
import { resetWorld } from "@/lib/world/clock";
import { getChapterFacts, getTourSummary } from "@/lib/world/facts";

/**
 * N19-5 · Satu Dunia, Satu Angka (AGENTS.md §4.5): `facts.ts` tidak boleh menutup data yang
 * hilang dengan angka karangan. Peristiwa sintetis tanpa kolom tertentu harus membuat fakta
 * itu HILANG (baris narasi ditahan), bukan diisi `2`, `95`, `0,75`, `0,93`, atau `1`.
 */
let conn: DbConnection;

async function emit(type: string, payload: Record<string, unknown>, tag: string): Promise<void> {
  await emitEvent(conn.db, type, payload, "pimpinan_pwm", undefined, {
    causeKey: `n19-5:${tag}`,
    reactionsOverride: [],
  });
}

describe("N19-5 · facts.ts tanpa literal cadangan", () => {
  beforeAll(async () => {
    conn = createDb(":memory:");
    await ensureSchema(conn.client);
    await seedDatabase(conn.db);
  });

  afterAll(() => {
    conn.client.close();
  });

  beforeEach(async () => {
    await resetWorld(conn.db, 2026);
  });

  it("kelasBKabupatenCount hanya bila payload memuat kabupatenCount (tanpa cadangan 2)", async () => {
    await emit("kelas_b.approved", { kelas: "B", skala: "Wilayah", approverRole: "pimpinan_pwm" }, "kb-tanpa");
    const tanpa = await getChapterFacts(conn.db, 15);
    expect(tanpa.facts.kelasBKabupatenCount).toBeUndefined();
  });

  it("kelasBKabupatenCount mengikuti payload bila ada", async () => {
    await emit(
      "kelas_b.approved",
      { kelas: "B", skala: "Wilayah", approverRole: "pimpinan_pwm", kabupatenCount: 3 },
      "kb-dengan"
    );
    const dengan = await getChapterFacts(conn.db, 15);
    expect(dengan.facts.kelasBKabupatenCount).toBe(3);
  });

  it("qrdQuakeElapsedMs hanya dari payload QRD malam (tanpa cadangan 95)", async () => {
    await emit("quake.detected", { magnitude: 5.4, depthKm: 12, commsStatus: "sinyal_putus" }, "q-quake");
    await emit("qrd.run", { trigger: "quake.detected", selectedUnits: ["a", "b"] }, "q-qrd-tanpa");
    const tanpa = await getChapterFacts(conn.db, 20);
    expect(tanpa.facts.quakeMagnitude).toBe(5.4);
    expect(tanpa.facts.qrdQuakeElapsedMs).toBeUndefined();
  });

  it("qrdQuakeElapsedMs mengikuti payload bila ada", async () => {
    await emit("quake.detected", { magnitude: 5.4, depthKm: 12, commsStatus: "sinyal_putus" }, "q2-quake");
    await emit(
      "qrd.run",
      { trigger: "quake.detected", selectedUnits: ["a"], elapsedMs: 77 },
      "q2-qrd-dengan"
    );
    const dengan = await getChapterFacts(conn.db, 20);
    expect(dengan.facts.qrdQuakeElapsedMs).toBe(77);
  });

  it("ringkasan: combinedKabupatenCount dihitung dari kabupatenList peristiwa dampak (bukan literal 1/2)", async () => {
    await emit(
      "impact.computed",
      {
        affectedPeople: 1000,
        displacedPeople: 300,
        kalurahanCount: 4,
        areaKm2: 2.5,
        kabupatenList: ["Alfa", "Beta", "Gamma"],
      },
      "im-tiga"
    );
    const summary = await getTourSummary(conn.db);
    expect(summary.highlights.combinedKabupatenCount).toBe(3);
    expect(summary.highlights.combinedAffected).toBe(1000);
  });

  it("ringkasan: combinedKabupatenCount hilang bila peristiwa dampak tak memuat daftar kabupaten", async () => {
    await emit(
      "impact.computed",
      { affectedPeople: 500, displacedPeople: 100, kalurahanCount: 2, areaKm2: 1.2 },
      "im-tanpa-daftar"
    );
    const summary = await getTourSummary(conn.db);
    expect(summary.highlights.combinedKabupatenCount).toBeUndefined();
  });

  it("ringkasan: rasio kecukupan Kelas B/C hanya dari payload (tanpa cadangan 0,75/0,93/1)", async () => {
    await emit("kelas_b.approved", { kelas: "B", skala: "Wilayah" }, "rasio-tanpa");
    const tanpa = await getTourSummary(conn.db);
    expect(tanpa.highlights.activeResponseClass).toBe("B");
    expect(tanpa.highlights.rasioCukupDaerahPct).toBeUndefined();
    expect(tanpa.highlights.rasioCukupWilayahPct).toBeUndefined();
  });

  it("ringkasan: rasio kecukupan mengikuti payload bila ada", async () => {
    await emit(
      "kelas_b.approved",
      { kelas: "B", skala: "Wilayah", rasioCukupDaerah: 0.8, rasioCukupWilayah: 0.9 },
      "rasio-dengan"
    );
    const dengan = await getTourSummary(conn.db);
    expect(dengan.highlights.rasioCukupDaerahPct).toBe(80);
    expect(dengan.highlights.rasioCukupWilayahPct).toBe(90);
  });

  it("ringkasan: nomor SITREP hanya dari payload (tanpa cadangan 1)", async () => {
    await emit("sitrep.drafted", { sections: ["A"], waMaxChars: 1500 }, "sit-tanpa");
    const tanpa = await getTourSummary(conn.db);
    expect(tanpa.highlights.sitrepNumber).toBeUndefined();
  });

  it("ringkasan: nomor SITREP mengikuti payload bila ada", async () => {
    await emit("sitrep.drafted", { sitrepNumber: 4, sections: ["A"] }, "sit-dengan");
    const dengan = await getTourSummary(conn.db);
    expect(dengan.highlights.sitrepNumber).toBe(4);
  });
});
