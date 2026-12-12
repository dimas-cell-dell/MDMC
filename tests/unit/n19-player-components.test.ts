import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BigClock } from "@/components/tour/BigClock";
import { BottomSheet } from "@/components/tour/BottomSheet";
import { ChapterList } from "@/components/tour/ChapterList";
import { ChapterProgress } from "@/components/tour/ChapterProgress";
import { SheetPeekRow } from "@/components/tour/SheetPeekRow";
import { SpeedGroup } from "@/components/tour/SpeedGroup";
import { TOUR_INDEX } from "@/lib/tour/index";
import { progressValueText } from "@/lib/tour/progress";

const noop = () => {};

/** Tag pembuka elemen ber-`data-testid` tertentu (tahan terhadap urutan atribut). */
function tagOf(html: string, testId: string): string {
  const match = new RegExp(`<[a-zA-Z]+[^>]*data-testid="${testId}"[^>]*>`).exec(html);
  if (!match) throw new Error(`data-testid="${testId}" tidak ditemukan`);
  return match[0];
}

function countOf(html: string, pattern: RegExp): number {
  return (html.match(pattern) ?? []).length;
}

describe("N19-3 · BigClock (G7)", () => {
  it("jam analog + digital HH.MM dari jam dunia, dengan padanan teks untuk pembaca layar", () => {
    const html = renderToStaticMarkup(React.createElement(BigClock, { hhmm: "05:30" }));
    expect(tagOf(html, "tour-bigclock")).toContain('data-hhmm="05:30"');
    expect(tagOf(html, "tour-bigclock")).toContain('role="img"');
    expect(tagOf(html, "tour-bigclock")).toContain('aria-label="Jam dunia simulasi 05.30 WIB"');
    expect(html).toMatch(/data-testid="tour-bigclock-digital"[^>]*>05\.30</);
    // jarum jam 05:30 → 165°, jarum menit → 180°
    expect(tagOf(html, "tour-bigclock-hour")).toContain("rotate(165deg)");
    expect(tagOf(html, "tour-bigclock-minute")).toContain("rotate(180deg)");
    expect(html).not.toMatch(/NaN|undefined/);
  });

  it("22:00 menempatkan jarum jam di 300° dan menit di 0°", () => {
    const html = renderToStaticMarkup(React.createElement(BigClock, { hhmm: "22:00" }));
    expect(tagOf(html, "tour-bigclock-hour")).toContain("rotate(300deg)");
    expect(tagOf(html, "tour-bigclock-minute")).toContain("rotate(0deg)");
    expect(html).toMatch(/data-testid="tour-bigclock-digital"[^>]*>22\.00</);
  });

  it("jam tidak valid tidak menampilkan apa pun (bukan NaN / 00.00 palsu)", () => {
    expect(renderToStaticMarkup(React.createElement(BigClock, { hhmm: "99:99" }))).toBe("");
    expect(renderToStaticMarkup(React.createElement(BigClock, { hhmm: "" }))).toBe("");
    expect(renderToStaticMarkup(React.createElement(BigClock, { hhmm: "5:30" }))).toBe("");
  });
});

describe("N19-3 · ChapterProgress 20 segmen (G6)", () => {
  const base = { current: 5, view: "chapter" as const, interactive: true, onSelect: noop };

  it("memiliki role=progressbar dengan nilai mengikuti bab dan teks nilai dari indeks tunggal", () => {
    const html = renderToStaticMarkup(React.createElement(ChapterProgress, base));
    const bar = tagOf(html, "tour-progressbar");
    expect(bar).toContain('role="progressbar"');
    expect(bar).toContain('aria-valuemin="1"');
    expect(bar).toContain('aria-valuemax="20"');
    expect(bar).toContain('aria-valuenow="5"');
    expect(bar).toContain(`aria-valuetext="${progressValueText({ view: "chapter", bab: 5 })}"`);
    expect(countOf(html, /role="progressbar"/g)).toBe(1);
  });

  it("20 segmen: sebelum bab aktif penuh, bab aktif memakai pecahan awal, sesudahnya kosong (hanya transform)", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChapterProgress, { ...base, initialFraction: 0.5 })
    );
    for (const entry of TOUR_INDEX) {
      const state = entry.bab < 5 ? "done" : entry.bab === 5 ? "active" : "upcoming";
      expect(tagOf(html, `tour-fill-${entry.bab}`), `segmen ${entry.bab}`).toContain(
        `data-state="${state}"`
      );
      const bar = tagOf(html, `tour-fill-bar-${entry.bab}`);
      const scale = entry.bab < 5 ? "scaleX(1)" : entry.bab === 5 ? "scaleX(0.5)" : "scaleX(0)";
      expect(bar, `isian ${entry.bab}`).toContain(scale);
      expect(bar).not.toMatch(/width|left:|margin/);
    }
  });

  it("tampilan Ringkasan: nilai 20, seluruh segmen selesai, tidak ada segmen aktif", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChapterProgress, { ...base, current: 20, view: "summary" })
    );
    expect(tagOf(html, "tour-progressbar")).toContain('aria-valuenow="20"');
    expect(tagOf(html, "tour-progressbar")).toContain(
      `aria-valuetext="${progressValueText({ view: "summary", bab: 20 })}"`
    );
    expect(countOf(html, /data-state="done"/g)).toBe(20);
    expect(countOf(html, /data-state="active"/g)).toBe(0);
    expect(tagOf(html, "tour-fill-bar-20")).toContain("scaleX(1)");
  });

  it("interaktif: grup tombol berisi tepat 20 tombol lompat bab; bab aktif ber-aria-current", () => {
    const html = renderToStaticMarkup(React.createElement(ChapterProgress, base));
    expect(tagOf(html, "tour-segment-progress")).toContain('role="group"');
    expect(countOf(html, /<button/g)).toBe(20);
    for (const entry of TOUR_INDEX) {
      const tag = tagOf(html, `tour-segment-${entry.bab}`);
      expect(tag).toContain('type="button"');
      if (entry.bab === 1) {
        expect(tag).toContain('aria-label="Lompat ke Bab 1: Hujan lebat di lereng Merapi"');
      }
      if (entry.bab === 5) expect(tag).toContain('aria-current="step"');
      else expect(tag).not.toContain("aria-current");
    }
  });

  it("tidak interaktif (ponsel): tanpa tombol sama sekali, progressbar tetap ada", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChapterProgress, { ...base, interactive: false })
    );
    expect(countOf(html, /<button/g)).toBe(0);
    expect(html).not.toContain("tour-segment-progress");
    expect(tagOf(html, "tour-progressbar")).toContain('aria-valuenow="5"');
  });
});

describe("N19-3 · SpeedGroup radiogroup (G5)", () => {
  it("tiga pilihan 0,75× / 1× / 1,5× sebagai radiogroup dengan roving tabindex", () => {
    const html = renderToStaticMarkup(React.createElement(SpeedGroup, { value: 1, onChange: noop }));
    const group = tagOf(html, "tour-speed-group");
    expect(group).toContain('role="radiogroup"');
    expect(group).toContain('aria-label="Kecepatan tur"');
    expect(countOf(html, /role="radio"/g)).toBe(3);
    for (const [id, label, checked] of [
      ["0.75", "0,75×", "false"],
      ["1", "1×", "true"],
      ["1.5", "1,5×", "false"],
    ] as const) {
      const tag = tagOf(html, `tour-speed-${id}`);
      expect(tag).toContain('role="radio"');
      expect(tag).toContain(`aria-checked="${checked}"`);
      expect(tag).toContain(checked === "true" ? 'tabindex="0"' : 'tabindex="-1"');
      expect(html).toContain(`>${label}<`);
    }
  });

  it("mode sentuh memberi target minimal 44 px", () => {
    const html = renderToStaticMarkup(
      React.createElement(SpeedGroup, { value: 0.75, onChange: noop, touch: true })
    );
    for (const id of ["0.75", "1", "1.5"]) {
      const tag = tagOf(html, `tour-speed-${id}`);
      expect(tag).toContain("min-h-11");
      expect(tag).toContain("min-w-11");
    }
    expect(tagOf(html, "tour-speed-0.75")).toContain('aria-checked="true"');
  });
});

describe("N19-3 · ChapterList bersama laci dan sheet (G3/G4)", () => {
  it("20 tombol button[data-n], bab aktif aria-current, tanda sudah tampil, dan baris Ringkasan opsional", () => {
    const html = renderToStaticMarkup(
      React.createElement(ChapterList, {
        onPickBab: noop,
        onPickRingkasan: noop,
        currentBab: 7,
        seen: [1, 2, 3],
      })
    );
    expect(countOf(html, /<button[^>]*data-n="/g)).toBe(20);
    expect(tagOf(html, "tour-drawer-list")).toContain("<ol");
    expect(tagOf(html, "drawer-bab-7")).toContain('aria-current="step"');
    expect(tagOf(html, "drawer-bab-8")).not.toContain("aria-current");
    expect(countOf(html, /data-testid="drawer-seen-\d+"/g)).toBe(3);
    expect(html).toContain('data-testid="drawer-summary-btn"');

    const tanpaRingkasan = renderToStaticMarkup(
      React.createElement(ChapterList, { onPickBab: noop })
    );
    expect(tanpaRingkasan).not.toContain("drawer-summary-btn");
    expect(countOf(tanpaRingkasan, /<button[^>]*data-n="/g)).toBe(20);
  });
});

describe("N19-3 · BottomSheet 3 posisi (G4)", () => {
  const peek = React.createElement("div", { "data-testid": "isi-peek" }, "peek");
  const half = React.createElement("div", { "data-testid": "isi-half" }, "half");
  const full = React.createElement("div", { "data-testid": "isi-full" }, "full");
  const render = (snap: "peek" | "half" | "full") =>
    renderToStaticMarkup(
      React.createElement(BottomSheet, { snap, onSnapChange: noop, peek, half, full })
    );

  it("peek: hanya baris peek, pegangan ber-aria-expanded=false", () => {
    const html = render("peek");
    const sheet = tagOf(html, "tour-bottom-sheet");
    expect(sheet).toContain('data-snap="peek"');
    expect(sheet).toContain('role="region"');
    expect(sheet).toContain('aria-label="Panel tur"');
    const handle = tagOf(html, "tour-sheet-handle");
    expect(handle).toContain('type="button"');
    expect(handle).toContain('aria-expanded="false"');
    expect(handle).toContain('aria-label="Perbesar panel tur"');
    expect(handle).toContain("min-h-11");
    expect(handle).toContain("touch-none");
    expect(html).toContain("isi-peek");
    expect(html).not.toContain("isi-half");
    expect(html).not.toContain("isi-full");
  });

  it("half: isi half tampil, isi full tidak; full: hanya daftar", () => {
    const h = render("half");
    expect(tagOf(h, "tour-bottom-sheet")).toContain('data-snap="half"');
    expect(tagOf(h, "tour-sheet-handle")).toContain('aria-expanded="true"');
    expect(h).toContain("isi-peek");
    expect(h).toContain("isi-half");
    expect(h).not.toContain("isi-full");

    const f = render("full");
    expect(tagOf(f, "tour-bottom-sheet")).toContain('data-snap="full"');
    expect(tagOf(f, "tour-sheet-handle")).toContain('aria-label="Kecilkan panel tur"');
    expect(f).toContain("isi-peek");
    expect(f).toContain("isi-full");
    expect(f).not.toContain("isi-half");
  });

  it("pegangan menunjuk ke badan sheet lewat aria-controls yang cocok dengan id", () => {
    const html = render("half");
    const controls = /aria-controls="([^"]+)"/.exec(tagOf(html, "tour-sheet-handle"))?.[1];
    expect(controls).toBeTruthy();
    expect(html).toContain(`id="${controls}"`);
  });
});

describe("N19-3 · SheetPeekRow (G4/G16)", () => {
  const base = {
    view: "chapter" as const,
    bab: 6,
    hhmm: "08:10",
    title: "Lahar dingin menerjang",
    playing: false,
    litCount: 6,
    canNext: true,
    onTogglePlay: noop,
    onNext: noop,
    onOpenList: noop,
  };

  it("n/20 · jam · judul satu baris · ⏯ · ⏭ + chip k/14 modul, semua target ≥ 44 px", () => {
    const html = renderToStaticMarkup(React.createElement(SheetPeekRow, base));
    expect(html).toMatch(/data-testid="tour-sheet-chapter"[^>]*>6\/20</);
    expect(html).toMatch(/data-testid="tour-sheet-clock"[^>]*>08\.10</);
    expect(tagOf(html, "tour-sheet-title")).toContain("truncate");
    expect(html).toContain("Lahar dingin menerjang");
    expect(html).toMatch(/data-testid="tour-modules-chip"[^>]*>\s*6\/14 modul/);
    for (const id of ["tour-play-pause-btn", "tour-next-btn", "tour-modules-chip"]) {
      const tag = tagOf(html, id);
      expect(tag, id).toContain("min-h-11");
      expect(tag, id).toContain("min-w-11");
      expect(tag, id).toContain('type="button"');
    }
    expect(tagOf(html, "tour-play-pause-btn")).toContain('aria-label="Putar"');
  });

  it("saat memutar tombolnya berlabel Jeda; di Ringkasan tombol berikut dinonaktifkan dan penanda bab diganti", () => {
    const memutar = renderToStaticMarkup(
      React.createElement(SheetPeekRow, { ...base, playing: true })
    );
    expect(tagOf(memutar, "tour-play-pause-btn")).toContain('aria-label="Jeda"');

    const ringkasan = renderToStaticMarkup(
      React.createElement(SheetPeekRow, {
        ...base,
        view: "summary",
        bab: 20,
        hhmm: "22:00",
        title: 'Ringkasan "Hari ini di MDMC DIY"',
        canNext: false,
        litCount: 14,
      })
    );
    expect(ringkasan).toMatch(/data-testid="tour-sheet-chapter"[^>]*>Ringkasan</);
    expect(tagOf(ringkasan, "tour-next-btn")).toContain("disabled");
    expect(ringkasan).toMatch(/data-testid="tour-modules-chip"[^>]*>\s*14\/14 modul/);
  });
});
