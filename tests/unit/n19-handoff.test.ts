import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildHandoffHref,
  buildSummaryHandoffHref,
  focusIdFromSelector,
  isSafeFocusId,
  parseHandoff,
  resumeHref,
  returnHref,
  returnLabel,
} from "@/lib/tour/handoff";
import { isTourHandoffFrom } from "@/lib/tour/handoffFrom";
import { TOUR_TOTAL_BAB } from "@/lib/tour/index";
import {
  emptyTourSession,
  markSeen,
  parseTourSession,
  withPosition,
} from "@/lib/tour/session";
import { TOUR_RATE_MAX, TOUR_RATE_MIN } from "@/lib/tour/tourFlags";

describe("N19-5 · Serah-terima Ambil alih ⇄ Kembali ke tur (G13)", () => {
  describe("focusIdFromSelector / isSafeFocusId", () => {
    it("mengambil id dari selector data-testid saja", () => {
      expect(focusIdFromSelector('[data-testid="whatif-run-btn"]')).toBe("whatif-run-btn");
      expect(focusIdFromSelector("[data-testid='siaga-badge-sleman']")).toBe("siaga-badge-sleman");
      expect(focusIdFromSelector('[data-testid="a_b-1"]')).toBe("a_b-1");
    });

    it("menolak selector lain, id berbahaya, dan id terlalu panjang", () => {
      expect(focusIdFromSelector(".kelas > button")).toBeNull();
      expect(focusIdFromSelector("#abc")).toBeNull();
      expect(focusIdFromSelector('[data-testid="a b"]')).toBeNull();
      expect(focusIdFromSelector('[data-testid="x"] button')).toBeNull();
      expect(focusIdFromSelector('[data-testid=""]')).toBeNull();
      expect(isSafeFocusId("ok-id_1")).toBe(true);
      expect(isSafeFocusId("")).toBe(false);
      expect(isSafeFocusId("-awal")).toBe(false);
      expect(isSafeFocusId('x"]<script>')).toBe(false);
      expect(isSafeFocusId("a".repeat(81))).toBe(false);
    });
  });

  describe("buildHandoffHref", () => {
    it("menambahkan from=tur-N, role, dan focus ke rute modul", () => {
      expect(
        buildHandoffHref("/kelas-respons", { bab: 15, roleId: "ketua_mdmc_diy", focus: "whatif-run-btn" })
      ).toBe("/kelas-respons?from=tur-15&role=ketua_mdmc_diy&focus=whatif-run-btn");
    });

    it("mempertahankan query bawaan rute dan mengganti from/focus lama", () => {
      const href = buildHandoffHref("/jalur?tab=eskalasi&from=tur-3&focus=lama", {
        bab: 4,
        roleId: "pimpinan_pwm",
        focus: "lane-instruksi-column",
      });
      const url = new URL(href, "http://x.test");
      expect(url.pathname).toBe("/jalur");
      expect(url.searchParams.get("tab")).toBe("eskalasi");
      expect(url.searchParams.getAll("from")).toEqual(["tur-4"]);
      expect(url.searchParams.getAll("focus")).toEqual(["lane-instruksi-column"]);
      expect(url.searchParams.get("role")).toBe("pimpinan_pwm");
    });

    it("tanpa focus yang aman, parameter focus tidak ditulis", () => {
      expect(buildHandoffHref("/siaga", { bab: 2, roleId: "ketua_mdmc_diy", focus: null })).toBe(
        "/siaga?from=tur-2&role=ketua_mdmc_diy"
      );
      expect(buildHandoffHref("/siaga", { bab: 2, roleId: "ketua_mdmc_diy", focus: 'x"y' })).toBe(
        "/siaga?from=tur-2&role=ketua_mdmc_diy"
      );
    });

    it("bab di luar 1–20 → rute tidak diubah", () => {
      expect(buildHandoffHref("/siaga", { bab: 0, roleId: "ketua_mdmc_diy" })).toBe("/siaga");
      expect(buildHandoffHref("/siaga", { bab: 21, roleId: "ketua_mdmc_diy" })).toBe("/siaga");
      expect(buildHandoffHref("/siaga", { bab: 2.5, roleId: "ketua_mdmc_diy" })).toBe("/siaga");
    });
  });

  describe("parseHandoff / resumeHref", () => {
    it("mengurai from=tur-N dan focus yang aman", () => {
      expect(parseHandoff("?from=tur-15&focus=whatif-run-btn")).toEqual({
        bab: 15,
        focus: "whatif-run-btn",
      });
      expect(parseHandoff(new URLSearchParams("from=tur-1"))).toEqual({ bab: 1, focus: null });
    });

    it("menolak from yang tak valid dan membuang focus berbahaya", () => {
      expect(parseHandoff("")).toBeNull();
      expect(parseHandoff("?from=tur-0")).toBeNull();
      expect(parseHandoff("?from=tur-21")).toBeNull();
      expect(parseHandoff("?from=tur-abc")).toBeNull();
      expect(parseHandoff("?from=beranda")).toBeNull();
      expect(parseHandoff("?from=tur-07")).toBeNull();
      expect(parseHandoff('?from=tur-3&focus=a"b')).toEqual({ bab: 3, focus: null });
    });

    it("resumeHref → /tur/<bab>?resume=1 dan /tur bila bab tak valid", () => {
      expect(resumeHref(15)).toBe("/tur/15?resume=1");
      expect(resumeHref(1)).toBe("/tur/1?resume=1");
      expect(resumeHref(0)).toBe("/tur");
      expect(resumeHref(21)).toBe("/tur");
    });
  });
});

describe("N19-5 · 'Coba sendiri' dari Ringkasan membuka modul pada keadaan hari tur (G18)", () => {
  it("buildSummaryHandoffHref menandai asal Ringkasan tanpa role/focus dan menjaga query rute", () => {
    expect(buildSummaryHandoffHref("/siaga")).toBe("/siaga?from=tur-ringkasan");
    expect(buildSummaryHandoffHref("/")).toBe("/?from=tur-ringkasan");
    const href = buildSummaryHandoffHref("/jalur?tab=eskalasi&from=tur-3&focus=lama");
    const url = new URL(href, "http://x.test");
    expect(url.pathname).toBe("/jalur");
    expect(url.searchParams.get("tab")).toBe("eskalasi");
    expect(url.searchParams.getAll("from")).toEqual(["tur-ringkasan"]);
    expect(url.searchParams.has("focus")).toBe(false);
  });

  it("parseHandoff mengenali from=tur-ringkasan dan hanya bentuk itu", () => {
    expect(parseHandoff("?from=tur-ringkasan")).toEqual({
      bab: TOUR_TOTAL_BAB,
      focus: null,
      ringkasan: true,
    });
    expect(parseHandoff("?from=tur-ringkasan&focus=siaga-badge-sleman")).toEqual({
      bab: TOUR_TOTAL_BAB,
      focus: "siaga-badge-sleman",
      ringkasan: true,
    });
    expect(parseHandoff("?from=tur-Ringkasan")).toBeNull();
    expect(parseHandoff("?from=tur-ringkasan2")).toBeNull();
    expect(parseHandoff("?from=ringkasan")).toBeNull();
    // Asal bab biasa tidak membawa penanda ringkasan (bentuk lama tidak berubah).
    expect(parseHandoff("?from=tur-15")).toEqual({ bab: 15, focus: null });
    expect(Object.keys(parseHandoff("?from=tur-15") ?? {})).not.toContain("ringkasan");
  });

  it("returnHref/returnLabel: Ringkasan → /tur/ringkasan; bab → /tur/<bab>?resume=1", () => {
    const dariRingkasan = parseHandoff("?from=tur-ringkasan");
    const dariBab = parseHandoff("?from=tur-11");
    expect(dariRingkasan).not.toBeNull();
    expect(dariBab).not.toBeNull();
    if (dariRingkasan === null || dariBab === null) return;
    expect(returnHref(dariRingkasan)).toBe("/tur/ringkasan");
    expect(returnLabel(dariRingkasan)).toBe("Kembali ke Ringkasan");
    expect(returnHref(dariBab)).toBe("/tur/11?resume=1");
    expect(returnLabel(dariBab)).toBe("Kembali ke tur · Bab 11");
  });

  it("isTourHandoffFrom menerima tur-ringkasan (Simulasi + jam dunia) tetapi bukan varian lain", () => {
    expect(isTourHandoffFrom("tur-ringkasan")).toBe(true);
    expect(isTourHandoffFrom("tur-Ringkasan")).toBe(false);
    expect(isTourHandoffFrom("tur-ringkasan2")).toBe(false);
    expect(isTourHandoffFrom("ringkasan")).toBe(false);
  });

  it("tautan 'Coba sendiri' pada Summary memakai buildSummaryHandoffHref (bukan rute polos)", () => {
    const sumber = fs.readFileSync(
      path.join(process.cwd(), "src", "components", "tour", "Summary.tsx"),
      "utf8"
    );
    expect(sumber).toContain("buildSummaryHandoffHref(mod.route)");
    expect(sumber).not.toMatch(/href=\{mod\.route\}/);
  });
});

describe("N19-5 · Pengenal serah-terima untuk konteks mode aplikasi (G13, I-18)", () => {
  it("isTourHandoffFrom mengenali from=tur-N dan menolak bentuk lain", () => {
    expect(isTourHandoffFrom("tur-1")).toBe(true);
    expect(isTourHandoffFrom("tur-15")).toBe(true);
    expect(isTourHandoffFrom("tur-20")).toBe(true);
    expect(isTourHandoffFrom("tur-0")).toBe(false);
    expect(isTourHandoffFrom("tur-07")).toBe(false);
    expect(isTourHandoffFrom("tur-")).toBe(false);
    expect(isTourHandoffFrom("tur-abc")).toBe(false);
    expect(isTourHandoffFrom("beranda")).toBe(false);
    expect(isTourHandoffFrom("")).toBe(false);
    expect(isTourHandoffFrom(null)).toBe(false);
    expect(isTourHandoffFrom(undefined)).toBe(false);
  });

  it("untuk bab 1–20 pengenal ini sejalan dengan parseHandoff", () => {
    for (let bab = 1; bab <= 20; bab += 1) {
      expect(isTourHandoffFrom(`tur-${bab}`)).toBe(parseHandoff(`?from=tur-${bab}`) !== null);
    }
    // Di atas 20 hanya parseHandoff yang menolak (pil tak tampil); pengenal tetap ringan.
    expect(parseHandoff("?from=tur-21")).toBeNull();
  });

  it("konteks mode aplikasi (bundel tata letak) tidak menarik indeks tur ke JS awal", () => {
    const sumber = fs.readFileSync(
      path.join(process.cwd(), "src", "contexts", "AppModeContext.tsx"),
      "utf8"
    );
    const impor = sumber.split(/\r?\n/).filter((baris) => /^import\s/.test(baris));
    const impurTur = impor.filter((baris) => baris.includes("@/lib/tour/"));
    expect(impurTur).toEqual(['import { isTourHandoffFrom } from "@/lib/tour/handoffFrom";']);

    const daun = fs.readFileSync(
      path.join(process.cwd(), "src", "lib", "tour", "handoffFrom.ts"),
      "utf8"
    );
    expect(daun.split(/\r?\n/).filter((baris) => /^import\s/.test(baris))).toEqual([]);
  });
});

describe("N19-5 · Sesi tur menyimpan { bab, rate, seen } (G13)", () => {
  it("withPosition menyimpan bab dan laju tanpa menghapus seen", () => {
    const base = markSeen(markSeen(emptyTourSession(), 3), 7);
    const next = withPosition(base, 15, 1.5);
    expect(next).toEqual({ seen: [3, 7], bab: 15, rate: 1.5 });
  });

  it("withPosition menormalkan bab tak valid → null dan laju dijepit ke 0,75–16", () => {
    const base = emptyTourSession();
    expect(withPosition(base, 99, 1).bab).toBeNull();
    expect(withPosition(base, 4, 100).rate).toBe(TOUR_RATE_MAX);
    expect(withPosition(base, 4, 0.1).rate).toBe(TOUR_RATE_MIN);
    expect(withPosition(base, 4, Number.NaN).rate).toBeNull();
    expect(withPosition(base, null, null)).toEqual({ seen: [], bab: null, rate: null });
  });

  it("hasil withPosition lolos bolak-balik lewat parseTourSession", () => {
    const written = withPosition(markSeen(emptyTourSession(), 11), 11, 1);
    const parsed = parseTourSession(JSON.stringify(written));
    expect(parsed).toEqual({ seen: [11], bab: 11, rate: 1 });
  });
});
