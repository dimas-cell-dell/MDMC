"use client";

import React from "react";
import Link from "next/link";
import { FlaskConical, Play, Radio } from "lucide-react";

export interface TourLiveGuardProps {
  onActivate: () => void;
}

/** Kartu transisi ramah saat Tur 20 Bab dibuka pada Mode Live (diekstrak dari Player, N19-2). */
export function TourLiveGuard({ onActivate }: TourLiveGuardProps) {
  return (
    <div className="flex h-screen w-screen items-center justify-center overflow-hidden bg-[#060A13] p-4">
      <div
        data-testid="tour-live-guard-card"
        className="w-full max-w-xl rounded-2xl border-2 border-amber-400/80 bg-[#0B1222] p-6 text-slate-100 shadow-2xl space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300 border border-amber-400/40">
            <FlaskConical className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
              <Radio className="h-3 w-3" aria-hidden="true" />
              Mode Pantau Live Sedang Aktif
            </div>
            <h1 className="mt-1.5 text-lg font-extrabold text-white">
              Tur 20 Bab hanya tersedia pada Mode Simulasi (data fiktif)
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              Untuk menjaga pemisahan mutlak antara pantauan kejadian nyata (BMKG, Radar RainViewer, Berita, Relawan &amp; OSINT) dengan skenario latihan 7 Desember 2026 (Seed 2026), silakan aktifkan Mode Simulasi terlebih dahulu.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            data-testid="tour-activate-sim-btn"
            onClick={onActivate}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-xs hover:bg-amber-300 transition"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Aktifkan Mode Simulasi &amp; Mulai Tur
          </button>

          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition"
          >
            Kembali ke Peta Radar (Live)
          </Link>
        </div>
      </div>
    </div>
  );
}
