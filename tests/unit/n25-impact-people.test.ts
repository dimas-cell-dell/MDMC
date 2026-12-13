/**
 * N25-9 - kebutuhan/Kelas Respons Live hanya dari angka berbasis laporan atau resmi (I-12).
 */
import { describe, expect, it } from "vitest";
import { livePeopleForNeeds, NEEDS_NOT_COMPUTABLE_NOTICE } from "@/lib/live/impact/impactPeople";
import { makeAssessment } from "./helpers/impactFixture";

describe("N25-9 livePeopleForNeeds", () => {
  it("tanpa penilaian atau tanpa angka -> belum dapat dihitung (bukan 1, bukan 0)", () => {
    for (const a of [undefined, makeAssessment("x", {})]) {
      const r = livePeopleForNeeds(a);
      expect(r.computable).toBe(false);
      expect(r.affectedPeople).toBe(0);
    }
    expect(NEEDS_NOT_COMPUTABLE_NOTICE).toMatch(/tidak menurunkan Kelas Respons/);
  });

  it("angka berbasis TURUNAN/MODEL saja tidak cukup", () => {
    expect(livePeopleForNeeds(makeAssessment("x", { jiwaTerdampak: { min: 500, basis: "TURUNAN" } })).computable).toBe(false);
    expect(livePeopleForNeeds(makeAssessment("x", { mengungsiJiwa: { min: 500, basis: "MODEL" } })).computable).toBe(false);
  });

  it("jiwa DILAPORKAN/RESMI -> titik tengah rentang", () => {
    const r = livePeopleForNeeds(makeAssessment("x", { jiwaTerdampak: { min: 100, max: 120, basis: "DILAPORKAN" }, mengungsiJiwa: { min: 40, basis: "RESMI" } }));
    expect(r).toEqual({ computable: true, affectedPeople: 110, displacedPeople: 40, provisional: false });
  });

  it("tanpa penilaian tetapi dengan estimasi model lama (mis. gempa/ShakeMap): dipakai sebagai sementara; tanpa angka tetap tidak dihitung", () => {
    const withModel = livePeopleForNeeds(undefined, { affected: 3200, displaced: 480 });
    expect(withModel).toEqual({ computable: true, affectedPeople: 3200, displacedPeople: 480, provisional: true });
    expect(livePeopleForNeeds(undefined, { affected: 0, displaced: 0 }).computable).toBe(false);
    // Penilaian yang ada selalu menang atas kolom lama.
    expect(livePeopleForNeeds(makeAssessment("x", {}), { affected: 3200, displaced: 480 }).computable).toBe(false);
  });

  it("jiwa pengungsi TURUNAN dari KK pengungsi dilaporkan -> dapat dihitung tetapi sementara", () => {
    const r = livePeopleForNeeds(makeAssessment("x", { mengungsiKk: { min: 100, basis: "DILAPORKAN" }, mengungsiJiwa: { min: 300, max: 450, basis: "TURUNAN" } }));
    expect(r.computable).toBe(true);
    expect(r.provisional).toBe(true);
    expect(r.displacedPeople).toBe(375);
  });
});