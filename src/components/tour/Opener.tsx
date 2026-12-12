"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, List, Play } from "lucide-react";
import { labelMulaiTur } from "@/lib/tour/durasi";
import {
  TOUR_INDEX,
  TOUR_JUDUL_UTAMA,
  TOUR_TOTAL_BAB,
  formatWaktuTitik,
} from "@/lib/tour/index";
import { clockHandAngles, openerEyebrow } from "@/lib/tour/opener";
import type { OpenerDot } from "@/lib/tour/openerDots";
import { ChapterDrawer } from "./ChapterDrawer";

export interface OpenerProps {
  /** Awan titik centroid kalurahan (dihitung server dari paket wilayah). */
  dots: readonly OpenerDot[];
  total: number;
  /** `?static=1` / `?off=tourCinematics`: langsung ke keadaan akhir tanpa animasi. */
  staticMode: boolean;
  seen?: readonly number[];
  onStart: () => void;
  onPickBab: (bab: number) => void;
  onPickRingkasan?: () => void;
  /** Dipanggil saat tombol disentuh/difokuskan (pramuat pemutar). */
  onIntent?: () => void;
}

/** Warna titik per kelompok kabupaten (hanya indeks; tanpa nama wilayah). */
const WARNA_KELOMPOK = [
  "fill-emerald-400",
  "fill-cyan-400",
  "fill-teal-300",
  "fill-sky-400",
  "fill-lime-300",
] as const;

/** Jeda kemunculan titik: deterministik (tanpa Math.random), tersebar 0–1,8 dtk. */
function jedaTitikMs(index: number): number {
  return 300 + ((index * 37) % 100) * 15;
}

type JarumStyle = React.CSSProperties & { "--to": string };

/**
 * Pembuka Sinematik (G1): awan titik kalurahan muncul dari kabut (hanya `opacity`),
 * jam analog berputar ke jam bab pertama (hanya `rotate`), lalu judul + tombol
 * `Mulai tur (±N menit)` dan `Pilih bab`. Animasi 100% CSS; `prefers-reduced-motion`,
 * `?static=1`, dan `?off=tourCinematics` langsung menampilkan keadaan akhir.
 */
export function Opener({
  dots,
  total,
  staticMode,
  seen = [],
  onStart,
  onPickBab,
  onPickRingkasan,
  onIntent,
}: OpenerProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const startRef = useRef<HTMLButtonElement | null>(null);
  const pickRef = useRef<HTMLButtonElement | null>(null);

  const jamAwal = TOUR_INDEX[0]!.waktu;
  const sudut = useMemo(() => clockHandAngles(jamAwal), [jamAwal]);

  // Fokus awal pada tombol utama agar pengguna papan ketik langsung dapat menekan Enter.
  useEffect(() => {
    startRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section
      data-testid="tour-opener"
      data-static={staticMode ? "true" : "false"}
      aria-labelledby="tour-opener-title"
      className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-[#060A13] px-5 py-6 text-center text-slate-100"
    >
      <svg
        data-testid="tour-opener-dots"
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-70"
      >
        {dots.map(([x, y, g], index) => (
          <circle
            key={index}
            cx={x}
            cy={y}
            r={0.42}
            className={`mdis-opener-dot ${WARNA_KELOMPOK[g % WARNA_KELOMPOK.length]}`}
            style={{ animationDelay: `${jedaTitikMs(index)}ms` }}
          />
        ))}
      </svg>

      <div
        data-testid="tour-opener-fog"
        aria-hidden="true"
        className="mdis-opener-fog pointer-events-none absolute inset-0"
      />

      <div className="relative z-10 flex w-full max-w-xl flex-col items-center gap-4">
        <div className="mdis-opener-rise" style={{ animationDelay: "500ms" }}>
          <svg
            data-testid="tour-opener-clock"
            viewBox="0 0 120 120"
            aria-hidden="true"
            focusable="false"
            className="h-24 w-24 text-emerald-300 sm:h-28 sm:w-28"
          >
            <circle cx="60" cy="60" r="54" fill="#060A13" stroke="currentColor" strokeOpacity="0.55" strokeWidth="2" />
            {Array.from({ length: 12 }, (_, i) => (
              <line
                key={i}
                x1="60"
                y1="10"
                x2="60"
                y2={i % 3 === 0 ? 20 : 15}
                stroke="currentColor"
                strokeOpacity="0.7"
                strokeWidth={i % 3 === 0 ? 3 : 1.5}
                transform={`rotate(${i * 30} 60 60)`}
              />
            ))}
            <g className="mdis-opener-hand" style={{ "--to": `${sudut.hour}deg` } as JarumStyle}>
              <line x1="60" y1="60" x2="60" y2="34" stroke="#F8FAFC" strokeWidth="5" strokeLinecap="round" />
            </g>
            <g className="mdis-opener-hand" style={{ "--to": `${sudut.minute}deg` } as JarumStyle}>
              <line x1="60" y1="60" x2="60" y2="18" stroke="#34D399" strokeWidth="3.5" strokeLinecap="round" />
            </g>
            <circle cx="60" cy="60" r="4" fill="#F8FAFC" />
          </svg>
          <p
            data-testid="tour-opener-clock-label"
            className="mt-1 font-mono text-sm font-bold tracking-widest text-amber-200"
          >
            {formatWaktuTitik(jamAwal)}
          </p>
        </div>

        <p
          data-testid="tour-opener-eyebrow"
          className="mdis-opener-rise text-xs font-bold uppercase tracking-[0.18em] text-emerald-300"
          style={{ animationDelay: "700ms" }}
        >
          {openerEyebrow()}
        </p>

        <h1
          id="tour-opener-title"
          className="mdis-opener-rise text-3xl font-extrabold tracking-tight text-white sm:text-5xl"
          style={{ animationDelay: "850ms" }}
        >
          {TOUR_JUDUL_UTAMA}
        </h1>

        <p
          className="mdis-opener-rise max-w-md text-sm leading-relaxed text-slate-300"
          style={{ animationDelay: "1000ms" }}
        >
          {TOUR_TOTAL_BAB} bab dari dini hari sampai malam di satu dunia simulasi
          {total > 0 ? ` — ${total.toLocaleString("id-ID")} kalurahan` : ""}. Seluruh nama dan angka fiktif
          (SIMULASI).
        </p>

        <div
          className="mdis-opener-rise mt-1 flex w-full flex-col items-stretch justify-center gap-2.5 sm:w-auto sm:flex-row"
          style={{ animationDelay: "1200ms" }}
        >
          <button
            ref={startRef}
            type="button"
            data-testid="tour-opener-start"
            onClick={onStart}
            onPointerEnter={onIntent}
            onFocus={onIntent}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#10B981] px-5 py-2.5 text-sm font-extrabold text-slate-950 shadow-lg transition hover:bg-[#34D399] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {labelMulaiTur()}
          </button>
          <button
            ref={pickRef}
            type="button"
            data-testid="tour-opener-pick"
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
            onPointerEnter={onIntent}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-500 bg-slate-900/80 px-5 py-2.5 text-sm font-bold text-slate-100 transition hover:border-slate-300 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <List className="h-4 w-4" aria-hidden="true" />
            Pilih bab
          </button>
        </div>

        <Link
          href="/?mode=simulation"
          data-testid="tour-opener-exit"
          className="mdis-opener-rise inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-slate-300 underline-offset-4 hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          style={{ animationDelay: "1400ms" }}
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Keluar ke peta
        </Link>
      </div>

      <ChapterDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onPickBab={(bab) => {
          setDrawerOpen(false);
          onPickBab(bab);
        }}
        onPickRingkasan={
          onPickRingkasan
            ? () => {
                setDrawerOpen(false);
                onPickRingkasan();
              }
            : undefined
        }
        seen={seen}
        restoreFocusRef={pickRef}
      />
    </section>
  );
}
