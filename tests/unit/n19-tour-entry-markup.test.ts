import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  TOUR_INDEX,
  TOUR_JUDUL_UTAMA,
  TOUR_TOTAL_BAB,
  requireTourIndexEntry,
} from "@/lib/tour/index";
import { TOUR_MODULES_14, getTourChapter } from "@/lib/tour/chapters";
import { labelMulaiTur } from "@/lib/tour/durasi";
import { openerEyebrow } from "@/lib/tour/opener";
import { ChapterDrawer } from "@/components/tour/ChapterDrawer";
import { ChapterPoster } from "@/components/tour/ChapterPoster";
import { DegradedStage } from "@/components/tour/DegradedStage";
import { Opener } from "@/components/tour/Opener";

const noop = (): void => undefined;

/** Membalik escape HTML dasar agar judul bertanda kutip dapat dibandingkan apa adanya. */
function decode(html: string): string {
  return html
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe("N19-2 · ChapterDrawer (G3) — dialog aksesibel 20 baris", () => {
  it("tidak merender apa pun saat tertutup", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChapterDrawer, { open: false, onClose: noop, onPickBab: noop })
    );
    expect(html).toBe("");
  });

  it("saat terbuka: role=dialog aria-modal berlabel, tepat 20 button[data-n], dan tombol ringkasan terpisah", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChapterDrawer, {
        open: true,
        onClose: noop,
        onPickBab: noop,
        onPickRingkasan: noop,
      })
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toMatch(/aria-labelledby="[^"]+"/);
    expect(html).toContain('data-testid="tour-chapter-drawer"');
    expect(html).toContain('data-testid="tour-drawer-close"');
    expect(count(html, "<button") - count(html, 'data-n="')).toBeGreaterThanOrEqual(2);
    expect(count(html, 'data-n="')).toBe(TOUR_TOTAL_BAB);
    for (let bab = 1; bab <= TOUR_TOTAL_BAB; bab += 1) {
      expect(html).toContain(`data-n="${bab}"`);
      expect(html).toContain(`data-testid="drawer-bab-${bab}"`);
    }
    // Baris ringkasan tidak ikut dihitung sebagai bab.
    expect(html).toContain('data-testid="drawer-summary-btn"');
    expect(html).not.toContain('data-n="21"');
  });

  it("setiap baris memuat nomor 2 digit, jam, judul, dan chip modul dari indeks tunggal", () => {
    const html = decode(
      renderToStaticMarkup(
        React.createElement(ChapterDrawer, { open: true, onClose: noop, onPickBab: noop })
      )
    );
    for (const entry of TOUR_INDEX) {
      expect(html).toContain(String(entry.bab).padStart(2, "0"));
      expect(html).toContain(entry.waktu);
      expect(html).toContain(entry.judul);
      for (const modulId of entry.modul) {
        const modul = TOUR_MODULES_14.find((m) => m.id === modulId)!;
        expect(html).toContain(`data-modul="${modulId}"`);
        expect(html).toContain(modul.shortLabel);
      }
    }
  });

  it("menandai bab aktif (aria-current) dan bab yang sudah tampil (✓)", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChapterDrawer, {
        open: true,
        onClose: noop,
        onPickBab: noop,
        currentBab: 7,
        seen: [1, 2, 7],
      })
    );
    expect(count(html, 'aria-current="step"')).toBe(1);
    expect(html).toMatch(/data-n="7"[^>]*aria-current="step"|aria-current="step"[^>]*data-n="7"/);
    for (const bab of [1, 2, 7]) {
      expect(html).toContain(`data-testid="drawer-seen-${bab}"`);
    }
    expect(html).not.toContain('data-testid="drawer-seen-3"');
  });
});

describe("N19-2 · ChapterPoster (G2) — poster bab dingin /tur/[bab]", () => {
  it("memuat nomor+jam, judul, narasi, kartu modul, serta tombol Putar bab N dan Mulai dari awal untuk ke-20 bab", () => {
    for (const entry of TOUR_INDEX) {
      const html = renderToStaticMarkup(
        React.createElement(ChapterPoster, {
          bab: entry.bab,
          onPlay: noop,
          onRestart: noop,
          onPickBab: noop,
        })
      );
      const text = decode(html);
      expect(text).toContain(`Bab ${entry.bab} / ${TOUR_TOTAL_BAB}`);
      expect(text).toContain(entry.waktu.replace(":", "."));
      expect(text).toContain(entry.judul);
      expect(text).toContain(`Putar bab ${entry.bab}`);
      expect(text).toContain("Mulai dari awal");
      expect(html).toContain('data-testid="tour-poster-narasi"');
      for (const modulId of entry.modul) {
        expect(html).toContain(`data-testid="tour-poster-modul-${modulId}"`);
      }
      expect(html).toMatch(/<h1[^>]*>/);
      expect(text).not.toMatch(/undefined|NaN|\{\{|\}\}/);
    }
  });

  it("menandai data fiktif/SIMULASI dengan jujur dan memberi jalan keluar ke peta", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChapterPoster, { bab: 12, onPlay: noop, onRestart: noop, onPickBab: noop })
    );
    expect(html).toContain("SIMULASI");
    expect(html).toContain('data-testid="tour-poster-exit"');
    expect(html).toContain('href="/?mode=simulation"');
  });

  it("menolak nomor bab di luar 1–20 (gagal cepat, bukan poster kosong)", () => {
    expect(() =>
      renderToStaticMarkup(
        React.createElement(ChapterPoster, { bab: 21, onPlay: noop, onRestart: noop, onPickBab: noop })
      )
    ).toThrow();
  });
});

describe("N19-2 · Opener (G1) — pembuka sinematik", () => {
  const dots = [
    [10.1, 20.2, 0],
    [50, 50, 1],
    [90.5, 80.4, 2],
  ] as const;

  it("memuat eyebrow, judul utama, tombol Mulai tur (±N menit) dan Pilih bab", () => {
    const html = renderToStaticMarkup(
      React.createElement(Opener, {
        dots,
        total: dots.length,
        staticMode: false,
        onStart: noop,
        onPickBab: noop,
        onPickRingkasan: noop,
      })
    );
    const text = decode(html);
    expect(text).toContain(openerEyebrow());
    expect(html).toMatch(new RegExp(`<h1[^>]*>${TOUR_JUDUL_UTAMA}</h1>`));
    expect(text).toContain(labelMulaiTur());
    expect(html).toContain('data-testid="tour-opener-start"');
    expect(html).toContain('data-testid="tour-opener-pick"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
    expect(count(html, "<circle")).toBeGreaterThanOrEqual(dots.length);
    expect(html).toContain('data-testid="tour-opener-dots"');
    // Laci belum terbuka.
    expect(html).not.toContain('role="dialog"');
  });

  it("?static=1 / reduced-motion → atribut data-static menandai keadaan akhir langsung", () => {
    const base = {
      dots,
      total: dots.length,
      onStart: noop,
      onPickBab: noop,
      onPickRingkasan: noop,
    };
    const animasi = renderToStaticMarkup(React.createElement(Opener, { ...base, staticMode: false }));
    const statis = renderToStaticMarkup(React.createElement(Opener, { ...base, staticMode: true }));
    expect(animasi).toContain('data-static="false"');
    expect(statis).toContain('data-static="true"');
  });

  it("jarum jam menuju jam pembuka bab 1 dari indeks (hanya rotate)", () => {
    const html = renderToStaticMarkup(
      React.createElement(Opener, {
        dots,
        total: dots.length,
        staticMode: false,
        onStart: noop,
        onPickBab: noop,
        onPickRingkasan: noop,
      })
    );
    expect(requireTourIndexEntry(1).waktu).toBe("05:30");
    expect(html).toContain("--to:165deg");
    expect(html).toContain("--to:180deg");
  });
});

describe("N19-2 · DegradedStage (G19) — modul diputar sebagai poster", () => {
  const chapter = getTourChapter(12)!;
  const step = chapter.steps[0]!;

  it("menampilkan nama modul, angka dari fakta, keterangan jujur, dan Ambil alih nonaktif beralasan", () => {
    const html = renderToStaticMarkup(
      React.createElement(DegradedStage, {
        bab: chapter.bab,
        babTitle: chapter.title,
        babTime: chapter.targetTime,
        modulId: "meal",
        step,
        stepKey: "bab-12-r0-s0",
        pills: [
          { key: "hoaxCount", label: "Hoaks Terpantau", display: "3" },
          { key: "clarified", label: "Klarifikasi", display: "2" },
        ],
        forced: true,
        onStepSettled: noop,
      })
    );
    const text = decode(html);
    const modul = TOUR_MODULES_14.find((m) => m.id === "meal")!;
    expect(html).toContain('data-testid="tour-stage-degraded"');
    expect(html).toContain('data-degraded-modul="meal"');
    expect(text).toContain(modul.label);
    expect(html).toContain('data-testid="tour-degraded-fact-hoaxCount"');
    expect(text).toContain("Hoaks Terpantau");
    expect(html).toContain('data-testid="tour-takeover-btn"');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('data-testid="tour-takeover-reason"');
    expect(text).toMatch(/Ambil alih dinonaktifkan/i);
    expect(text).toMatch(/poster/i);
    expect(html).toContain('data-testid="tour-open-full-route"');
    expect(html).not.toContain("<iframe");
  });

  it("tanpa angka tersedia → tidak menampilkan angka palsu (0/NaN/undefined)", () => {
    const html = renderToStaticMarkup(
      React.createElement(DegradedStage, {
        bab: chapter.bab,
        babTitle: chapter.title,
        babTime: chapter.targetTime,
        modulId: "meal",
        step,
        stepKey: "bab-12-r0-s0",
        pills: [],
        forced: true,
        onStepSettled: noop,
      })
    );
    const text = decode(html);
    expect(text).not.toMatch(/undefined|NaN/);
    expect(html).toContain('data-testid="tour-degraded-menunggu"');
  });
});
