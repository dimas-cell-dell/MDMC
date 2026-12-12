"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, PlayCircle, Smartphone } from "lucide-react";
import { useAppMode } from "@/contexts/AppModeContext";
import { VolunteerMobileSplit } from "@/components/tour/VolunteerMobileSplit";

export default function SimulasiRelawanPage() {
  const { mode, setMode } = useAppMode();

  useEffect(() => {
    if (mode !== "simulation") {
      setMode("simulation");
    }
  }, [mode, setMode]);

  return (
    <div
      data-testid="simulasi-relawan-page"
      className="flex h-[calc(100vh-116px)] min-h-[600px] flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#060A13] shadow-2xl"
    >
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0B1222] px-4 py-2 text-xs text-slate-100">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
            <Smartphone className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-extrabold text-white">
              Simulasi Split-Screen: HP Relawan Lapangan (Kiri) ↔ Sistem Utama MDIS (Kanan)
            </h1>
            <p className="text-[10.5px] text-slate-400">
              Mode Simulasi (Data Fiktif) · Uji alur laporan relawan → Pusdalops → Peta Dark Mode → Dampak, Kebutuhan, Kelas, &amp; Arc QRD
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/tur/6"
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-400/15 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-400 hover:text-slate-950 transition"
          >
            <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
            Buka di Tur Bab 6
          </Link>
          <Link
            href="/?mode=simulation"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Kembali ke Peta
          </Link>
        </div>
      </div>

      <div className="flex-1 min-h-0">
        <VolunteerMobileSplit
          initialPresetId="lahar_gendol"
          simTimeLabel="08:15 WIB"
        />
      </div>
    </div>
  );
}
