"use client";

import React, { useEffect, useId, useRef } from "react";
import { Check, FileText, X } from "lucide-react";
import { TOUR_MODULES_14 } from "@/lib/tour/chapters";
import {
  TOUR_INDEX,
  TOUR_JUDUL_UTAMA,
  TOUR_RINGKASAN,
  TOUR_TOTAL_BAB,
} from "@/lib/tour/index";
import { TOUR_MODUL_AKSEN } from "@/lib/tour/modulAksen";

export interface ChapterDrawerProps {
  open: boolean;
  onClose: () => void;
  onPickBab: (bab: number) => void;
  /** Bila diberikan, baris "Ringkasan" ditampilkan di bawah 20 bab. */
  onPickRingkasan?: () => void;
  /** Bab aktif (diberi `aria-current="step"`); null bila bukan bab. */
  currentBab?: number | null;
  ringkasanActive?: boolean;
  /** Bab yang sudah tampil (diberi tanda ✓). */
  seen?: readonly number[];
  /** Elemen pemicu; fokus dikembalikan ke sini saat laci ditutup. */
  restoreFocusRef?: React.RefObject<HTMLElement | null>;
}

function modulShortLabel(id: string): string {
  return TOUR_MODULES_14.find((m) => m.id === id)?.shortLabel ?? id;
}

/**
 * Laci Bab (G3): `role="dialog"` modal berisi 20 baris `button[data-n]`.
 * Papan ketik: ↑ ↓ memindahkan fokus, Home/End ke bab pertama/terakhir, Enter melompat
 * (klik asli tombol), Esc menutup dan mengembalikan fokus ke pemicu, Tab terjebak di dalam dialog.
 */
export function ChapterDrawer({
  open,
  onClose,
  onPickBab,
  onPickRingkasan,
  currentBab = null,
  ringkasanActive = false,
  seen = [],
  restoreFocusRef,
}: ChapterDrawerProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const currentBabRef = useRef<number | null>(currentBab);
  currentBabRef.current = currentBab;

  // Saat dibuka: ingat elemen yang berfokus & fokuskan baris aktif; saat ditutup/dilepas: kembalikan fokus.
  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const panel = panelRef.current;
    const aktif = currentBabRef.current;
    const target =
      (aktif !== null
        ? panel?.querySelector<HTMLButtonElement>(`button[data-n="${aktif}"]`)
        : null) ?? panel?.querySelector<HTMLButtonElement>("button[data-n]");
    target?.focus();

    return () => {
      const back = restoreFocusRef?.current ?? previousFocusRef.current;
      if (back && back !== document.body && document.contains(back)) {
        back.focus();
      }
    };
  }, [open, restoreFocusRef]);

  if (!open) return null;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    // Dialog modal menyerap papan ketik: pintasan pemutar di belakangnya tidak boleh ikut aktif.
    event.stopPropagation();

    const panel = panelRef.current;
    if (!panel) return;

    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }

    if (event.key === "Tab") {
      const fokusable = Array.from(
        panel.querySelectorAll<HTMLElement>("button:not([disabled])")
      );
      if (fokusable.length === 0) return;
      const pertama = fokusable[0]!;
      const terakhir = fokusable[fokusable.length - 1]!;
      if (event.shiftKey && document.activeElement === pertama) {
        event.preventDefault();
        terakhir.focus();
      } else if (!event.shiftKey && document.activeElement === terakhir) {
        event.preventDefault();
        pertama.focus();
      }
      return;
    }

    const baris = Array.from(panel.querySelectorAll<HTMLButtonElement>("button[data-n]"));
    const ringkasan = panel.querySelector<HTMLButtonElement>("button[data-summary]");
    const urutan = ringkasan ? [...baris, ringkasan] : baris;
    const indeks = urutan.findIndex((el) => el === document.activeElement);

    let tujuan: HTMLButtonElement | undefined;
    if (event.key === "ArrowDown") {
      tujuan = urutan[Math.min(urutan.length - 1, indeks + 1)];
    } else if (event.key === "ArrowUp") {
      tujuan = urutan[Math.max(0, indeks <= 0 ? 0 : indeks - 1)];
    } else if (event.key === "Home") {
      tujuan = baris[0];
    } else if (event.key === "End") {
      tujuan = baris[baris.length - 1];
    } else {
      return;
    }
    event.preventDefault();
    tujuan?.focus();
  };

  return (
    <div
      data-testid="tour-drawer-layer"
      className="fixed inset-0 z-40 flex"
      onKeyDown={handleKeyDown}
    >
      <div
        data-testid="tour-drawer-backdrop"
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-[1px]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="tour-chapter-drawer"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-r border-slate-700 bg-[#0B1222] text-slate-100 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 bg-[#060A13] px-4 py-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-sm font-bold text-white">
              Pilih bab — {TOUR_JUDUL_UTAMA}
            </h2>
            <p className="text-[11px] text-slate-300">
              {TOUR_TOTAL_BAB} bab · ↑ ↓ memilih · Enter melompat · Esc menutup
            </p>
          </div>
          <button
            type="button"
            data-testid="tour-drawer-close"
            onClick={onClose}
            aria-label="Tutup laci bab"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded text-slate-200 hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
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
                        <span className="font-mono text-[10.5px] text-cyan-300">
                          {entry.waktu}
                        </span>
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
        </div>
      </div>
    </div>
  );
}
