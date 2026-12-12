"use client";

import React from "react";
import { Pause, Play, SkipForward } from "lucide-react";
import { TOUR_TOTAL_BAB, formatWaktuTitik } from "@/lib/tour/index";

export interface SheetPeekRowProps {
  view: "chapter" | "summary";
  bab: number;
  /** Jam dunia `HH:MM`. */
  hhmm: string;
  title: string;
  playing: boolean;
  /** Jumlah modul yang sudah menyala (chip `k/14 modul`, G16). */
  litCount: number;
  /** Total modul pada konstelasi (14). */
  totalModules?: number;
  canNext: boolean;
  onTogglePlay: () => void;
  onNext: () => void;
  /** Chip `k/14 modul` membuka daftar bab (posisi `full`). */
  onOpenList: () => void;
}

const TARGET = "min-h-11 min-w-11";
const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-300";

/**
 * Baris peek bottom sheet (G4/G16), satu baris setinggi 44 px:
 * `n/20 · jam` di atas judul satu baris, lalu chip `k/14 modul`, ⏯, dan ⏭ — semua target ≥ 44 px.
 */
export function SheetPeekRow({
  view,
  bab,
  hhmm,
  title,
  playing,
  litCount,
  totalModules = 14,
  canNext,
  onTogglePlay,
  onNext,
  onOpenList,
}: SheetPeekRowProps) {
  const chapterLabel = view === "summary" ? "Ringkasan" : `${bab}/${TOUR_TOTAL_BAB}`;

  return (
    <div data-testid="tour-sheet-peek-row" className="flex items-center gap-1">
      <div className="min-w-0 flex-1 leading-tight">
        <p className="flex items-center gap-1.5 font-mono text-[11px] font-bold">
          <span
            data-testid="tour-sheet-chapter"
            className="rounded bg-emerald-500 px-1.5 py-px text-slate-950"
          >
            {chapterLabel}
          </span>
          <span data-testid="tour-sheet-clock" className="text-amber-200">
            {formatWaktuTitik(hhmm)}
          </span>
        </p>
        <p data-testid="tour-sheet-title" className="truncate text-[13px] font-extrabold text-white">
          {title}
        </p>
      </div>

      <button
        type="button"
        data-testid="tour-modules-chip"
        onClick={onOpenList}
        aria-label={`${litCount}/${totalModules} modul, buka daftar bab`}
        className={`${TARGET} w-12 shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-1 text-center font-mono text-[10px] font-bold leading-tight text-emerald-200 ${FOCUS}`}
      >
        {`${litCount}/${totalModules} modul`}
      </button>

      <button
        type="button"
        data-testid="tour-play-pause-btn"
        onClick={onTogglePlay}
        aria-label={playing ? "Jeda" : "Putar"}
        className={`${TARGET} inline-flex shrink-0 items-center justify-center rounded-lg bg-[#10B981] text-slate-950 hover:bg-[#34D399] ${FOCUS}`}
      >
        {playing ? (
          <Pause className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Play className="h-5 w-5" aria-hidden="true" />
        )}
      </button>

      <button
        type="button"
        data-testid="tour-next-btn"
        onClick={onNext}
        disabled={!canNext}
        aria-label="Bab berikutnya"
        className={`${TARGET} inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800 disabled:opacity-35 ${FOCUS}`}
      >
        <SkipForward className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  );
}
