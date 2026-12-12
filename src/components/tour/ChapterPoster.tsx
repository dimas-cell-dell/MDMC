"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, List, Loader2, Play, RotateCcw } from "lucide-react";
import { TOUR_MODULES_14 } from "@/lib/tour/chapters";
import {
  TOUR_TOTAL_BAB,
  formatWaktuTitik,
  requireTourIndexEntry,
} from "@/lib/tour/index";
import { TOUR_MODUL_AKSEN } from "@/lib/tour/modulAksen";
import { getTourNarration } from "@/lib/tour/narrationScripts";
import { ChapterDrawer } from "./ChapterDrawer";

export interface ChapterPosterProps {
  bab: number;
  seen?: readonly number[];
  /** Pemutar sedang dimuat setelah tombol ditekan. */
  busy?: boolean;
  onPlay: () => void;
  onRestart: () => void;
  onPickBab: (bab: number) => void;
  onPickRingkasan?: () => void;
  /** Dipanggil saat tombol disentuh/difokuskan (pramuat pemutar). */
  onIntent?: () => void;
}

/**
 * Poster Bab Dingin (G2) — tampilan `/tur/[bab]` sebelum pemutar dimuat: nomor + jam,
 * judul, narasi, kartu modul, `Putar bab N`, dan `Mulai dari awal`. Tidak memanggil API:
 * seluruh isi dari indeks tunggal + naskah narasi, sehingga muncul seketika.
 */
export function ChapterPoster({
  bab,
  seen = [],
  busy = false,
  onPlay,
  onRestart,
  onPickBab,
  onPickRingkasan,
  onIntent,
}: ChapterPosterProps) {
  const entry = requireTourIndexEntry(bab);
  const narasi = getTourNarration(bab).sentences.join(" ");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pickRef = useRef<HTMLButtonElement | null>(null);

  return (
    <main
      data-testid="tour-poster"
      data-bab={entry.bab}
      aria-labelledby="tour-poster-title"
      className="mdis-command-bg h-full w-full overflow-y-auto"
    >
      <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col justify-center gap-6 px-5 py-8 sm:px-8">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="tour-poster-eyebrow"
              className="rounded-md bg-gradient-to-r from-[#10B981] to-[#06B6D4] px-2.5 py-1 font-mono text-xs font-black text-slate-950"
            >
              Bab {entry.bab} / {TOUR_TOTAL_BAB}
            </span>
            <span
              data-testid="tour-poster-time"
              className="rounded-md border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 font-mono text-xs font-bold text-amber-200"
            >
              {formatWaktuTitik(entry.waktu)} WIB
            </span>
            <span className="rounded-md border border-slate-600 bg-slate-900/80 px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-300">
              SIMULASI · data fiktif
            </span>
          </div>

          <h1
            id="tour-poster-title"
            data-testid="tour-poster-title"
            className="text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl"
          >
            {entry.judul}
          </h1>

          <p
            data-testid="tour-poster-narasi"
            className="max-w-3xl text-sm leading-relaxed text-slate-200 sm:text-base"
          >
            {narasi}
          </p>
        </div>

        <ul
          data-testid="tour-poster-moduls"
          aria-label="Modul yang dijalankan bab ini"
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
        >
          {entry.modul.map((modulId) => {
            const modul = TOUR_MODULES_14.find((m) => m.id === modulId);
            return (
              <li
                key={modulId}
                data-testid={`tour-poster-modul-${modulId}`}
                className={`rounded-xl border px-3.5 py-3 ${TOUR_MODUL_AKSEN[modulId].chip}`}
              >
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 shrink-0 rounded-full ${TOUR_MODUL_AKSEN[modulId].dot}`}
                  />
                  <span className="min-w-0 break-words text-sm font-bold">
                    {modul?.label ?? modulId}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] opacity-80">{modul?.route}</p>
              </li>
            );
          })}
        </ul>

        <p
          data-testid="tour-poster-catatan"
          className="max-w-3xl text-[11.5px] leading-relaxed text-slate-400"
        >
          Poster ini tidak memuat data dunia. Tekan <strong className="text-slate-200">Putar bab {entry.bab}</strong>{" "}
          untuk menyiapkan dunia simulasi sampai bab ini lalu memutarnya; angka di layar nanti berasal
          dari satu sumber fakta yang sama.
        </p>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            data-testid="tour-poster-play"
            aria-busy={busy}
            disabled={busy}
            onClick={onPlay}
            onPointerEnter={onIntent}
            onFocus={onIntent}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#10B981] px-5 py-2.5 text-sm font-extrabold text-slate-950 shadow-lg transition hover:bg-[#34D399] disabled:cursor-wait disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            Putar bab {entry.bab}
          </button>
          <button
            type="button"
            data-testid="tour-poster-restart"
            disabled={busy}
            onClick={onRestart}
            onPointerEnter={onIntent}
            onFocus={onIntent}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-500 bg-slate-900/80 px-5 py-2.5 text-sm font-bold text-slate-100 transition hover:border-slate-300 hover:bg-slate-800 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Mulai dari awal
          </button>
          <button
            ref={pickRef}
            type="button"
            data-testid="tour-poster-pick"
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            disabled={busy}
            onClick={() => setDrawerOpen(true)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-600 bg-transparent px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-slate-800 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <List className="h-4 w-4" aria-hidden="true" />
            Pilih bab
          </button>
          <Link
            href="/?mode=simulation"
            data-testid="tour-poster-exit"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-slate-300 underline-offset-4 hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Keluar ke peta
          </Link>
        </div>
      </div>

      <ChapterDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        currentBab={entry.bab}
        seen={seen}
        onPickBab={(target) => {
          setDrawerOpen(false);
          onPickBab(target);
        }}
        onPickRingkasan={
          onPickRingkasan
            ? () => {
                setDrawerOpen(false);
                onPickRingkasan();
              }
            : undefined
        }
        restoreFocusRef={pickRef}
      />
    </main>
  );
}
