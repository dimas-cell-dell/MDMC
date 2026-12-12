"use client";

import React from "react";
import { formatWaktuTitik } from "@/lib/tour/index";
import { clockHandAngles } from "@/lib/tour/opener";

export interface BigClockProps {
  /** Jam dunia simulasi `HH:MM` (dari fakta dunia / `TOUR_INDEX`). */
  hhmm: string;
  className?: string;
}

/**
 * Jam besar analog + digital `HH.MM` (N19-3, G7). Jarum hanya berputar lewat `transform`
 * (kelas `mdis-clock-hand`; transisinya dimatikan oleh `prefers-reduced-motion`).
 * Jam tidak valid tidak menampilkan apa pun — bukan `NaN` atau `00.00` palsu (aturan §4.5).
 */
export function BigClock({ hhmm, className = "" }: BigClockProps) {
  let sudut: ReturnType<typeof clockHandAngles>;
  try {
    sudut = clockHandAngles(hhmm);
  } catch {
    return null;
  }
  const titik = formatWaktuTitik(hhmm);

  return (
    <div
      data-testid="tour-bigclock"
      data-hhmm={hhmm}
      role="img"
      aria-label={`Jam dunia simulasi ${titik} WIB`}
      className={`inline-flex items-center gap-3 ${className}`}
    >
      <svg
        data-testid="tour-bigclock-analog"
        viewBox="0 0 120 120"
        aria-hidden="true"
        focusable="false"
        className="h-14 w-14 shrink-0 text-emerald-300"
      >
        <circle cx="60" cy="60" r="54" fill="#060A13" stroke="currentColor" strokeOpacity="0.55" strokeWidth="3" />
        {Array.from({ length: 12 }, (_, i) => (
          <line
            key={i}
            x1="60"
            y1="10"
            x2="60"
            y2={i % 3 === 0 ? 22 : 16}
            stroke="currentColor"
            strokeOpacity="0.75"
            strokeWidth={i % 3 === 0 ? 4 : 2}
            transform={`rotate(${i * 30} 60 60)`}
          />
        ))}
        <g
          data-testid="tour-bigclock-hour"
          className="mdis-clock-hand"
          style={{ transform: `rotate(${sudut.hour}deg)` }}
        >
          <line x1="60" y1="60" x2="60" y2="34" stroke="#F8FAFC" strokeWidth="6" strokeLinecap="round" />
        </g>
        <g
          data-testid="tour-bigclock-minute"
          className="mdis-clock-hand"
          style={{ transform: `rotate(${sudut.minute}deg)` }}
        >
          <line x1="60" y1="60" x2="60" y2="18" stroke="#34D399" strokeWidth="4" strokeLinecap="round" />
        </g>
        <circle cx="60" cy="60" r="5" fill="#F8FAFC" />
      </svg>
      <div aria-hidden="true" className="leading-none">
        <span
          data-testid="tour-bigclock-digital"
          className="font-mono text-2xl font-black tracking-widest text-amber-200"
        >
          {titik}
        </span>
        <span className="ml-1.5 text-[10px] font-bold text-slate-400">WIB</span>
      </div>
    </div>
  );
}
