"use client";

import React from "react";
import { Check, FileText } from "lucide-react";
import { TOUR_MODULES_14 } from "@/lib/tour/chapters";
import { TOUR_INDEX, TOUR_RINGKASAN } from "@/lib/tour/index";
import { TOUR_MODUL_AKSEN } from "@/lib/tour/modulAksen";

export interface ChapterListProps {
  onPickBab: (bab: number) => void;
  /** Bila diberikan, baris "Ringkasan" ditampilkan di bawah 20 bab. */
  onPickRingkasan?: () => void;
  /** Bab aktif (diberi `aria-current="step"`); null bila bukan bab. */
  currentBab?: number | null;
  ringkasanActive?: boolean;
  /** Bab yang sudah tampil (diberi tanda ✓). */
  seen?: readonly number[];
}

function modulShortLabel(id: string): string {
  return TOUR_MODULES_14.find((m) => m.id === id)?.shortLabel ?? id;
}

/**
 * Daftar 20 bab + baris Ringkasan (G3/G4): isi bersama laci bab (`ChapterDrawer`, desktop/tablet)
 * dan posisi `full` bottom sheet (ponsel). Selalu berisi 20 `button[data-n]`.
 */
export function ChapterList({
  onPickBab,
  onPickRingkasan,
  currentBab = null,
  ringkasanActive = false,
  seen = [],
}: ChapterListProps) {
  return (
    <>
      <ol className="space-y-1.5" data-testid="tour-drawer-list">
        {TOUR_INDEX.map((entry) => {
          const aktif = currentBab === entry.bab;
          const sudahTampil = seen.includes(entry.bab);
          return (
            <li key={entry.bab}>
              <button
                type="button"
                data-n={entry.bab}
                data-testid={`drawer-bab-${entry.bab}`}
                aria-current={aktif ? "step" : undefined}
                onClick={() => onPickBab(entry.bab)}
                className={`flex min-h-11 w-full items-start gap-2 rounded-lg border px-3 py-2 text-left text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 ${
                  aktif
                    ? "border-emerald-400 bg-emerald-500/20 font-bold text-white"
                    : "border-slate-800 bg-slate-900/70 text-slate-100 hover:border-slate-600 hover:bg-slate-800/80"
                }`}
              >
                <span className="mt-0.5 shrink-0 rounded bg-emerald-500 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-950">
                  {String(entry.bab).padStart(2, "0")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-1.5">
                    <span className="font-mono text-[10.5px] text-cyan-300">{entry.waktu}</span>
                    <span className="min-w-0 break-words">{entry.judul}</span>
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {entry.modul.map((modulId) => (
                      <span
                        key={modulId}
                        data-modul={modulId}
                        className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[10px] font-semibold ${TOUR_MODUL_AKSEN[modulId].chip}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${TOUR_MODUL_AKSEN[modulId].dot}`}
                        />
                        {modulShortLabel(modulId)}
                      </span>
                    ))}
                  </span>
                </span>
                {sudahTampil && (
                  <span
                    data-testid={`drawer-seen-${entry.bab}`}
                    className="mt-0.5 inline-flex shrink-0 items-center text-emerald-300"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="sr-only">sudah tampil</span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>

      {onPickRingkasan && (
        <button
          type="button"
          data-testid="drawer-summary-btn"
          data-summary="true"
          aria-current={ringkasanActive ? "step" : undefined}
          onClick={onPickRingkasan}
          className={`mt-2 flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 ${
            ringkasanActive
              ? "border-amber-400 bg-amber-400/20 text-amber-200"
              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
          }`}
        >
          <span>
            {TOUR_RINGKASAN.waktu} — {TOUR_RINGKASAN.judul}
          </span>
          <FileText className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
        </button>
      )}
    </>
  );
}
