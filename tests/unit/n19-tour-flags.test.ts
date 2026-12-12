import { describe, expect, it } from "vitest";
import {
  isChapterDegraded,
  parseTourFlags,
  preservedTourQuery,
  shouldSkipTourEntry,
  tourAutoStart,
  tourDwellOverrideMs,
} from "@/lib/tour/tourFlags";
import {
  TOUR_SESSION_KEY,
  markSeen,
  parseTourSession,
  serializeTourSession,
} from "@/lib/tour/session";

describe("N19-2 · parseTourFlags() — bendera URL tur", () => {
  it("tanpa parameter: semua nonaktif dan pembuka/poster tampil", () => {
    const flags = parseTourFlags("");
    expect(flags).toEqual({
      play: false,
      autoplay: false,
      e2e: false,
      resume: false,
      present: false,
      staticCinematics: false,
      rate: null,
      dwellMs: null,
      degrade: null,
    });
    expect(shouldSkipTourEntry(flags)).toBe(false);
    expect(tourAutoStart(flags)).toBe(false);
  });

  it("menerima URLSearchParams, objek `get`, dan string dengan/ tanpa tanda tanya", () => {
    expect(parseTourFlags("?play=1").play).toBe(true);
    expect(parseTourFlags("play=1").play).toBe(true);
    expect(parseTourFlags(new URLSearchParams("play=1")).play).toBe(true);
    expect(parseTourFlags({ get: (k: string) => (k === "play" ? "1" : null) }).play).toBe(true);
    expect(parseTourFlags(null).play).toBe(false);
    expect(parseTourFlags(undefined).play).toBe(false);
  });

  it("?play=1 melewati pembuka/poster tanpa memutar otomatis", () => {
    const flags = parseTourFlags("?play=1");
    expect(shouldSkipTourEntry(flags)).toBe(true);
    expect(tourAutoStart(flags)).toBe(false);
  });

  it("?autoplay=1 (lama) dan ?e2e=1 melewati pembuka dan memutar otomatis", () => {
    for (const q of ["?autoplay=1&dwellMs=180", "?e2e=1&rate=8"]) {
      const flags = parseTourFlags(q);
      expect(shouldSkipTourEntry(flags)).toBe(true);
      expect(tourAutoStart(flags)).toBe(true);
    }
  });

  it("?e2e=1&play=1 melewati pembuka tetapi tetap berhenti (untuk uji statis)", () => {
    const flags = parseTourFlags("?e2e=1&play=1");
    expect(shouldSkipTourEntry(flags)).toBe(true);
    expect(tourAutoStart(flags)).toBe(false);
  });

  it("?resume=1 melewati poster dan melanjutkan putaran", () => {
    const flags = parseTourFlags("?resume=1");
    expect(flags.resume).toBe(true);
    expect(shouldSkipTourEntry(flags)).toBe(true);
    expect(tourAutoStart(flags)).toBe(true);
  });

  it("?present=1 hanya dibaca (belum melewati poster)", () => {
    const flags = parseTourFlags("?present=1");
    expect(flags.present).toBe(true);
    expect(shouldSkipTourEntry(flags)).toBe(false);
  });

  it("nilai selain `1` tidak mengaktifkan bendera", () => {
    for (const q of ["?play=0", "?play=true", "?play=", "?e2e=yes", "?autoplay=2"]) {
      const flags = parseTourFlags(q);
      expect(flags.play || flags.e2e || flags.autoplay).toBe(false);
    }
  });

  it("rate dibatasi ke 0,75–16 dan nilai tak valid menjadi null", () => {
    expect(parseTourFlags("?rate=8").rate).toBe(8);
    expect(parseTourFlags("?rate=99").rate).toBe(16);
    expect(parseTourFlags("?rate=0.1").rate).toBe(0.75);
    expect(parseTourFlags("?rate=1.5").rate).toBe(1.5);
    expect(parseTourFlags("?rate=abc").rate).toBeNull();
    expect(parseTourFlags("?rate=").rate).toBeNull();
    // nol atau negatif bukan laju yang valid
    expect(parseTourFlags("?rate=-3").rate).toBeNull();
    expect(parseTourFlags("?rate=0").rate).toBeNull();
  });

  it("dwellMs dibatasi ke 150–15000 dan nilai tak valid menjadi null", () => {
    expect(parseTourFlags("?dwellMs=180").dwellMs).toBe(180);
    expect(parseTourFlags("?dwellMs=50").dwellMs).toBe(150);
    expect(parseTourFlags("?dwellMs=99999").dwellMs).toBe(15000);
    expect(parseTourFlags("?dwellMs=abc").dwellMs).toBeNull();
  });

  it("tourDwellOverrideMs: dwellMs menang, lalu diturunkan dari rate, selain itu null", () => {
    expect(tourDwellOverrideMs(parseTourFlags("?dwellMs=180&rate=8"))).toBe(180);
    expect(tourDwellOverrideMs(parseTourFlags("?rate=8"))).toBe(500);
    expect(tourDwellOverrideMs(parseTourFlags("?rate=16"))).toBe(250);
    expect(tourDwellOverrideMs(parseTourFlags("?rate=0.75"))).toBe(5333);
    expect(tourDwellOverrideMs(parseTourFlags(""))).toBeNull();
  });

  it("tourDegrade hanya berlaku bersama ?e2e=1 dan hanya untuk id modul yang valid", () => {
    expect(parseTourFlags("?tourDegrade=meal").degrade).toBeNull();
    expect(parseTourFlags("?e2e=1&tourDegrade=meal").degrade).toBe("meal");
    expect(parseTourFlags("?e2e=1&tourDegrade=semua").degrade).toBe("semua");
    expect(parseTourFlags("?e2e=1&tourDegrade=bukan-modul").degrade).toBeNull();
    expect(parseTourFlags("?e2e=1&tourDegrade=").degrade).toBeNull();
  });

  it("?static=1 dan ?off=tourCinematics menonaktifkan sinematik", () => {
    expect(parseTourFlags("?static=1").staticCinematics).toBe(true);
    expect(parseTourFlags("?off=tourCinematics").staticCinematics).toBe(true);
    expect(parseTourFlags("?off=lain,tourCinematics").staticCinematics).toBe(true);
    expect(parseTourFlags("?off=lain").staticCinematics).toBe(false);
    expect(parseTourFlags("?static=0").staticCinematics).toBe(false);
  });
});

describe("N19-2 · preservedTourQuery() — hanya bendera perilaku yang dipertahankan saat sinkronisasi URL", () => {
  it("mempertahankan e2e/rate/dwellMs/tourDegrade berurutan tetap dan membuang play/autoplay/resume", () => {
    const flags = parseTourFlags(
      "?play=1&autoplay=1&resume=1&tourDegrade=meal&dwellMs=180&rate=8&e2e=1&mode=simulation"
    );
    expect(preservedTourQuery(flags)).toBe("e2e=1&rate=8&dwellMs=180&tourDegrade=meal");
  });

  it("mempertahankan static agar sinematik tetap mati (off=tourCinematics dinormalkan) dan kosong bila tak ada bendera", () => {
    expect(preservedTourQuery(parseTourFlags("?static=1"))).toBe("static=1");
    expect(preservedTourQuery(parseTourFlags("?off=tourCinematics"))).toBe("static=1");
    expect(preservedTourQuery(parseTourFlags(""))).toBe("");
    expect(preservedTourQuery(parseTourFlags("?play=1"))).toBe("");
  });
});

describe("N19-2 · isChapterDegraded() — bab yang diputar sebagai poster", () => {
  it("benar bila modul bab memuat modul yang didegradasi", () => {
    expect(isChapterDegraded(["meal"], "meal")).toBe(true);
    expect(isChapterDegraded(["peta", "dampak"], "dampak")).toBe(true);
  });
  it("salah bila modul tidak termasuk atau tidak ada degradasi", () => {
    expect(isChapterDegraded(["peta"], "meal")).toBe(false);
    expect(isChapterDegraded(["peta"], null)).toBe(false);
  });
  it("`semua` mendegradasi setiap bab", () => {
    expect(isChapterDegraded(["peta"], "semua")).toBe(true);
    expect(isChapterDegraded(["qrd"], "semua")).toBe(true);
  });
});

describe("N19-2 · sesi tur (sessionStorage) — tanda ✓ sudah tampil pada laci", () => {
  it("kunci penyimpanan tetap dan versi eksplisit", () => {
    expect(TOUR_SESSION_KEY).toBe("mdis_tour_session_v1");
  });

  it("parse yang rusak/kosong menghasilkan sesi kosong", () => {
    for (const raw of [null, undefined, "", "bukan json", "[]", "123", '{"seen":"x"}']) {
      expect(parseTourSession(raw)).toEqual({ seen: [], bab: null, rate: null });
    }
  });

  it("parse menyaring seen ke bilangan bulat 1–20 unik terurut, serta bab/rate valid", () => {
    const parsed = parseTourSession(
      JSON.stringify({ seen: [3, 1, 3, 0, 21, "x", 2.5, 20], bab: 7, rate: 99 })
    );
    expect(parsed.seen).toEqual([1, 3, 20]);
    expect(parsed.bab).toBe(7);
    expect(parsed.rate).toBe(16);
    expect(parseTourSession(JSON.stringify({ seen: [], bab: 21, rate: 0 }))).toEqual({
      seen: [],
      bab: null,
      rate: null,
    });
  });

  it("markSeen idempoten, terurut, dan menolak bab tidak valid", () => {
    const awal = { seen: [], bab: null, rate: null };
    const s1 = markSeen(awal, 5);
    const s2 = markSeen(markSeen(s1, 2), 5);
    expect(s2.seen).toEqual([2, 5]);
    expect(markSeen(s2, 0)).toEqual(s2);
    expect(markSeen(s2, 21)).toEqual(s2);
    expect(markSeen(s2, 1.5)).toEqual(s2);
    // tidak mengubah objek asal
    expect(awal.seen).toEqual([]);
  });

  it("serialize → parse mempertahankan isi", () => {
    const sesi = { seen: [1, 2, 9], bab: 9, rate: 1.5 };
    expect(parseTourSession(serializeTourSession(sesi))).toEqual(sesi);
  });
});
