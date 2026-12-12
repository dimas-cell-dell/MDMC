"use client";

import React, { useEffect, useRef } from "react";
import { TOUR_INDEX, TOUR_TOTAL_BAB } from "@/lib/tour/index";
import { registerPlaybackResource } from "@/lib/tour/playbackRegistry";
import { progressValueText, segmentState, type TourProgressView } from "@/lib/tour/progress";

/** Selang tulis isian aktif (ms): cukup halus untuk bar ±50 px tanpa membebani CPU. */
const PROGRESS_WRITE_INTERVAL_MS = 50;

export interface ChapterProgressProps {
  /** Nomor bab aktif 1..20 (diabaikan visualnya pada tampilan Ringkasan). */
  current: number;
  view: TourProgressView;
  /** Bila `true`, 20 tombol lompat-bab dipasang di atas bilah (tidak dipakai di ponsel). */
  interactive: boolean;
  onSelect?: (bab: number) => void;
  /** Jam virtual bab sedang berjalan → loop `requestAnimationFrame` tunggal aktif. */
  running?: boolean;
  /** Pecahan isian bab aktif 0–1 dari jam virtual bab (`chapterFillFraction`). */
  getFraction?: () => number;
  /** Pecahan awal bab aktif pada render pertama/SSR (default 0). Harus konstan antar render. */
  initialFraction?: number;
  /** Berubah saat bab diulang agar isian ditulis ulang walau nomor bab sama. */
  resetKey?: string | number;
  className?: string;
}

/** `0.5` → `"0.5"`, `1` → `"1"`, `0.056090…` → `"0.0561"` (dipakai SSR dan loop agar identik). */
export function scaleValue(fraction: number): string {
  const safe = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  return String(Math.round(safe * 10000) / 10000);
}

/**
 * Progres 20 segmen (N19-3, G6): lapisan visual `role="progressbar"` (`aria-valuenow` = nomor
 * bab) + lapisan tombol lompat-bab terpisah (`role="group"`, tepat 20 `button`). Isian hanya
 * `transform: scaleX(...)`; isian bab aktif ditulis langsung ke DOM oleh satu loop rAF yang
 * terdaftar di `playbackRegistry` dan hanya hidup saat tur sedang memutar.
 */
export function ChapterProgress({
  current,
  view,
  interactive,
  onSelect,
  running = false,
  getFraction,
  initialFraction = 0,
  resetKey = 0,
  className = "",
}: ChapterProgressProps) {
  const activeBarRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const element = activeBarRef.current;
    if (!element || !getFraction) return;
    const write = () => {
      element.style.transform = `scaleX(${scaleValue(getFraction())})`;
    };
    write();
    if (!running) return;

    const release = registerPlaybackResource("progress-loop");
    let last = 0;
    let frame = window.requestAnimationFrame(function tick(timestamp: number) {
      if (timestamp - last >= PROGRESS_WRITE_INTERVAL_MS) {
        last = timestamp;
        write();
      }
      frame = window.requestAnimationFrame(tick);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      release();
    };
  }, [running, getFraction, current, view, resetKey]);

  const nilai = view === "summary" ? TOUR_TOTAL_BAB : current;

  return (
    <div data-testid="tour-progress" className={`relative ${className}`}>
      <div
        data-testid="tour-progressbar"
        role="progressbar"
        aria-label="Progres tur 20 bab"
        aria-valuemin={1}
        aria-valuemax={TOUR_TOTAL_BAB}
        aria-valuenow={nilai}
        aria-valuetext={progressValueText({ view, bab: nilai })}
        className="flex h-2 items-stretch gap-0.5"
      >
        {TOUR_INDEX.map((entry) => {
          const state = segmentState(entry.bab, current, view);
          const fraction = state === "done" ? 1 : state === "active" ? initialFraction : 0;
          return (
            <span
              key={entry.bab}
              data-testid={`tour-fill-${entry.bab}`}
              data-state={state}
              className="relative flex-1 overflow-hidden rounded-sm bg-slate-700/80"
            >
              <span
                ref={state === "active" ? activeBarRef : undefined}
                data-testid={`tour-fill-bar-${entry.bab}`}
                className={`absolute inset-0 origin-left ${
                  state === "active"
                    ? "bg-gradient-to-r from-[#10B981] to-[#06B6D4]"
                    : "bg-emerald-500/75"
                }`}
                style={{ transform: `scaleX(${scaleValue(fraction)})` }}
              />
            </span>
          );
        })}
      </div>

      {interactive && (
        <div
          data-testid="tour-segment-progress"
          role="group"
          aria-label="Progres interaktif 20 bab tur"
          className="absolute -inset-y-1 inset-x-0 flex gap-0.5"
        >
          {TOUR_INDEX.map((entry) => (
            <button
              key={entry.bab}
              type="button"
              data-testid={`tour-segment-${entry.bab}`}
              aria-label={`Lompat ke Bab ${entry.bab}: ${entry.judul}`}
              aria-current={segmentState(entry.bab, current, view) === "active" ? "step" : undefined}
              title={`Bab ${entry.bab} (${entry.waktu}) — ${entry.judul}`}
              onClick={() => onSelect?.(entry.bab)}
              className="min-w-0 flex-1 rounded-sm bg-transparent hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-300"
            />
          ))}
        </div>
      )}
    </div>
  );
}
