import { describe, expect, it } from "vitest";
import {
  SHEET_DRAG_THRESHOLD_PX,
  SHEET_FLICK_VELOCITY,
  SHEET_PEEK_PX,
  TOUR_PHONE_MAX_WIDTH,
  TOUR_TABLET_MAX_WIDTH,
  defaultSnapForPlaying,
  isSheetDrag,
  nextSnapOnHandleClick,
  pointerVelocity,
  sheetGeometry,
  sheetOffsetFor,
  snapAfterDrag,
  snapAfterEscape,
  tourLayoutForWidth,
} from "@/lib/tour/layout";

describe("N19-3 · tata letak pemutar responsif (G4)", () => {
  it("ambang: ponsel ≤ 639, tablet 640–1023, desktop ≥ 1024", () => {
    expect(TOUR_PHONE_MAX_WIDTH).toBe(639);
    expect(TOUR_TABLET_MAX_WIDTH).toBe(1023);
    for (const width of [320, 360, 390, 430, 639]) {
      expect(tourLayoutForWidth(width), `lebar ${width}`).toBe("phone");
    }
    for (const width of [640, 768, 1023]) {
      expect(tourLayoutForWidth(width), `lebar ${width}`).toBe("tablet");
    }
    for (const width of [1024, 1280, 1366, 1440, 1920]) {
      expect(tourLayoutForWidth(width), `lebar ${width}`).toBe("desktop");
    }
  });

  it("lebar tak valid (NaN, ≤ 0, Infinity) jatuh ke desktop agar server/uji tidak pecah", () => {
    expect(tourLayoutForWidth(Number.NaN)).toBe("desktop");
    expect(tourLayoutForWidth(0)).toBe("desktop");
    expect(tourLayoutForWidth(-5)).toBe("desktop");
    expect(tourLayoutForWidth(Number.POSITIVE_INFINITY)).toBe("desktop");
  });
});

describe("N19-3 · geometri bottom sheet 3 posisi (G4)", () => {
  it("peek ±120 px, half = 50 dvh, full = seluruh area", () => {
    expect(SHEET_PEEK_PX).toBe(120);
    const g = sheetGeometry(800, 700);
    expect(g).toEqual({ fullHeight: 700, halfHeight: 400, peekHeight: 120 });
    expect(sheetOffsetFor("full", g)).toBe(0);
    expect(sheetOffsetFor("half", g)).toBe(300);
    expect(sheetOffsetFor("peek", g)).toBe(580);
  });

  it("layar pendek: half tidak lebih kecil dari peek + 96 px dan tidak melebihi area", () => {
    const pendek = sheetGeometry(360, 300);
    expect(pendek.halfHeight).toBe(216);
    expect(pendek.halfHeight).toBeLessThanOrEqual(pendek.fullHeight);
    const sangatPendek = sheetGeometry(200, 190);
    expect(sangatPendek.halfHeight).toBe(190);
    expect(sheetOffsetFor("peek", sangatPendek)).toBeGreaterThanOrEqual(0);
  });

  it("ukuran tak valid menghasilkan geometri aman (tanpa NaN/negatif)", () => {
    const g = sheetGeometry(Number.NaN, -10);
    for (const nilai of Object.values(g)) {
      expect(Number.isFinite(nilai)).toBe(true);
      expect(nilai).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("N19-3 · snap berdasar seret dan kecepatan (G4)", () => {
  const g = sheetGeometry(800, 700); // peek 580 · half 300 · full 0

  it("seret lambat memilih posisi terdekat dari posisi akhir", () => {
    expect(snapAfterDrag({ snap: "peek", dragY: -20, velocityY: 0, geometry: g })).toBe("peek");
    expect(snapAfterDrag({ snap: "peek", dragY: -250, velocityY: 0, geometry: g })).toBe("half");
    expect(snapAfterDrag({ snap: "peek", dragY: -600, velocityY: 0, geometry: g })).toBe("full");
    expect(snapAfterDrag({ snap: "half", dragY: 40, velocityY: 0, geometry: g })).toBe("half");
    expect(snapAfterDrag({ snap: "half", dragY: 200, velocityY: 0, geometry: g })).toBe("peek");
    expect(snapAfterDrag({ snap: "half", dragY: -200, velocityY: 0, geometry: g })).toBe("full");
    expect(snapAfterDrag({ snap: "full", dragY: 100, velocityY: 0, geometry: g })).toBe("full");
    expect(snapAfterDrag({ snap: "full", dragY: 170, velocityY: 0, geometry: g })).toBe("half");
  });

  it("sentakan cepat (≥ ambang) memindahkan tepat satu posisi menurut arah", () => {
    expect(SHEET_FLICK_VELOCITY).toBeGreaterThan(0);
    const cepat = SHEET_FLICK_VELOCITY + 0.3;
    expect(snapAfterDrag({ snap: "peek", dragY: -30, velocityY: -cepat, geometry: g })).toBe("half");
    expect(snapAfterDrag({ snap: "half", dragY: -30, velocityY: -cepat, geometry: g })).toBe("full");
    expect(snapAfterDrag({ snap: "half", dragY: 30, velocityY: cepat, geometry: g })).toBe("peek");
    expect(snapAfterDrag({ snap: "full", dragY: 30, velocityY: cepat, geometry: g })).toBe("half");
  });

  it("sentakan di ujung tidak keluar batas dan kecepatan rendah tidak dianggap sentakan", () => {
    const cepat = SHEET_FLICK_VELOCITY + 0.4;
    expect(snapAfterDrag({ snap: "peek", dragY: 30, velocityY: cepat, geometry: g })).toBe("peek");
    expect(snapAfterDrag({ snap: "full", dragY: -30, velocityY: -cepat, geometry: g })).toBe("full");
    expect(
      snapAfterDrag({ snap: "peek", dragY: -20, velocityY: -(SHEET_FLICK_VELOCITY - 0.1), geometry: g })
    ).toBe("peek");
  });

  it("kecepatan penunjuk (px/ms) dihitung dari sampel dalam jendela terakhir; negatif = ke atas", () => {
    expect(pointerVelocity([])).toBe(0);
    expect(pointerVelocity([{ t: 10, y: 100 }])).toBe(0);
    expect(
      pointerVelocity([
        { t: 0, y: 500 },
        { t: 50, y: 470 },
        { t: 100, y: 440 },
      ])
    ).toBeCloseTo(-0.6, 5);
    expect(
      pointerVelocity(
        [
          { t: 0, y: 500 },
          { t: 400, y: 400 },
          { t: 450, y: 390 },
          { t: 500, y: 380 },
        ],
        100
      )
    ).toBeCloseTo(-0.2, 5);
    expect(
      pointerVelocity([
        { t: 5, y: 10 },
        { t: 5, y: 90 },
      ])
    ).toBe(0);
  });

  it("gestur dianggap seretan hanya bila bergeser lebih dari ambang (klik pegangan tidak ikut terhitung)", () => {
    expect(SHEET_DRAG_THRESHOLD_PX).toBeGreaterThan(0);
    expect(isSheetDrag(0)).toBe(false);
    expect(isSheetDrag(SHEET_DRAG_THRESHOLD_PX)).toBe(false);
    expect(isSheetDrag(SHEET_DRAG_THRESHOLD_PX + 1)).toBe(true);
    expect(isSheetDrag(-(SHEET_DRAG_THRESHOLD_PX + 1))).toBe(true);
  });

  it("saat memutar tetap peek, saat jeda naik half; Esc kembali ke peek; pegangan berputar peek→half→full→peek", () => {
    expect(defaultSnapForPlaying(true)).toBe("peek");
    expect(defaultSnapForPlaying(false)).toBe("half");
    expect(snapAfterEscape("full")).toBe("peek");
    expect(snapAfterEscape("half")).toBe("peek");
    expect(snapAfterEscape("peek")).toBe("peek");
    expect(nextSnapOnHandleClick("peek")).toBe("half");
    expect(nextSnapOnHandleClick("half")).toBe("full");
    expect(nextSnapOnHandleClick("full")).toBe("peek");
  });
});
