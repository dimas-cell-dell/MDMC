import { describe, expect, it } from "vitest";
import { ChapterClock } from "@/lib/tour/chapterClock";
import {
  chapterFillFraction,
  progressValueText,
  segmentState,
} from "@/lib/tour/progress";
import { TOUR_INDEX } from "@/lib/tour/index";

describe("N19-3 · jam virtual bab (G6/G10)", () => {
  it("mengakumulasi waktu hanya saat berjalan dan membeku saat jeda", () => {
    const clock = new ChapterClock();
    expect(clock.elapsedMs(1000)).toBe(0);
    clock.start(1000);
    expect(clock.running).toBe(true);
    expect(clock.elapsedMs(1500)).toBe(500);
    clock.stop(2000);
    expect(clock.running).toBe(false);
    expect(clock.elapsedMs(2000)).toBe(1000);
    expect(clock.elapsedMs(9000)).toBe(1000);
    clock.start(9000);
    expect(clock.elapsedMs(9400)).toBe(1400);
  });

  it("berskala laju (rate): 2× melipatkan waktu virtual, perubahan laju di tengah jalan dilipat dulu", () => {
    const clock = new ChapterClock(2);
    clock.start(0);
    expect(clock.elapsedMs(1000)).toBe(2000);
    clock.setRate(0.5, 1000);
    expect(clock.rate).toBe(0.5);
    expect(clock.elapsedMs(3000)).toBe(2000 + 1000);
  });

  it("reset mengosongkan waktu; start/stop ganda aman; selisih waktu negatif dijepit ke nol", () => {
    const clock = new ChapterClock();
    clock.start(100);
    clock.start(500); // tidak menggeser titik awal
    expect(clock.elapsedMs(600)).toBe(500);
    clock.stop(700);
    clock.stop(900); // idempoten
    expect(clock.elapsedMs(900)).toBe(600);
    clock.reset(1000);
    expect(clock.elapsedMs(1000)).toBe(0);
    expect(clock.running).toBe(false);
    clock.start(2000);
    expect(clock.elapsedMs(1500)).toBe(0); // jam mundur → 0, bukan negatif
  });

  it("laju tak valid (NaN, ≤ 0) diganti 1× agar waktu tak pernah macet atau NaN", () => {
    const clock = new ChapterClock(Number.NaN);
    expect(clock.rate).toBe(1);
    clock.setRate(0, 0);
    expect(clock.rate).toBe(1);
    clock.setRate(-3, 0);
    expect(clock.rate).toBe(1);
  });
});

describe("N19-3 · progres 20 segmen (G6)", () => {
  it("pecahan isi segmen aktif = waktu virtual / durasi bab, dijepit 0–1", () => {
    expect(chapterFillFraction(0, 22)).toBe(0);
    expect(chapterFillFraction(11_000, 22)).toBe(0.5);
    expect(chapterFillFraction(22_000, 22)).toBe(1);
    expect(chapterFillFraction(60_000, 22)).toBe(1);
    expect(chapterFillFraction(5_000, 0)).toBe(0);
    expect(chapterFillFraction(Number.NaN, 22)).toBe(0);
    expect(chapterFillFraction(-100, 22)).toBe(0);
    expect(chapterFillFraction(1_234, 22)).toBeCloseTo(0.056, 3);
  });

  it("status segmen: sebelum bab aktif = done, bab aktif = active, setelahnya = upcoming; Ringkasan → semua done", () => {
    const status = (current: number) =>
      TOUR_INDEX.map((e) => segmentState(e.bab, current, "chapter"));
    const s5 = status(5);
    expect(s5.filter((x) => x === "done")).toHaveLength(4);
    expect(s5.filter((x) => x === "active")).toHaveLength(1);
    expect(s5.filter((x) => x === "upcoming")).toHaveLength(15);
    expect(s5[4]).toBe("active");
    expect(status(1).filter((x) => x === "done")).toHaveLength(0);
    expect(status(20).filter((x) => x === "done")).toHaveLength(19);
    expect(TOUR_INDEX.every((e) => segmentState(e.bab, 20, "summary") === "done")).toBe(true);
  });

  it("aria-valuetext memuat nomor, jam (format titik), dan judul dari indeks tunggal", () => {
    const bab5 = TOUR_INDEX[4]!;
    expect(progressValueText({ view: "chapter", bab: 5 })).toBe(
      `Bab 5 dari 20, pukul 06.51 WIB: ${bab5.judul}`
    );
    expect(progressValueText({ view: "summary", bab: 20 })).toMatch(/^Ringkasan pukul 22\.00 WIB/);
    expect(progressValueText({ view: "summary", bab: 20 })).toContain("semua 20 bab selesai");
    expect(() => progressValueText({ view: "chapter", bab: 21 })).toThrow();
  });
});
