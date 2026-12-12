"use client";

import React, { useRef } from "react";

export type SpeedOption = 0.75 | 1 | 1.5;

export const SPEED_OPTIONS: readonly SpeedOption[] = [0.75, 1, 1.5];

const SPEED_LABEL: Readonly<Record<SpeedOption, string>> = {
  0.75: "0,75×",
  1: "1×",
  1.5: "1,5×",
};

export interface SpeedGroupProps {
  value: SpeedOption;
  onChange: (value: SpeedOption) => void;
  /** Target sentuh ≥ 44 px (ponsel). */
  touch?: boolean;
  className?: string;
}

/**
 * Pilihan kecepatan tur 0,75× / 1× / 1,5× sebagai `role="radiogroup"` (G5): roving tabindex,
 * panah memindahkan pilihan dan fokus sekaligus (pintasan pemutar mengabaikan panah di sini).
 */
export function SpeedGroup({ value, onChange, touch = false, className = "" }: SpeedGroupProps) {
  const groupRef = useRef<HTMLDivElement | null>(null);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const maju = event.key === "ArrowRight" || event.key === "ArrowDown";
    const mundur = event.key === "ArrowLeft" || event.key === "ArrowUp";
    if (!maju && !mundur) return;
    event.preventDefault();
    const index = SPEED_OPTIONS.indexOf(value);
    const next = SPEED_OPTIONS[(index + (maju ? 1 : -1) + SPEED_OPTIONS.length) % SPEED_OPTIONS.length]!;
    onChange(next);
    groupRef.current?.querySelector<HTMLButtonElement>(`[data-speed="${next}"]`)?.focus();
  };

  return (
    <div
      ref={groupRef}
      data-testid="tour-speed-group"
      role="radiogroup"
      aria-label="Kecepatan tur"
      onKeyDown={handleKeyDown}
      className={`inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[10px] ${className}`}
    >
      {SPEED_OPTIONS.map((option) => {
        const checked = option === value;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            data-speed={option}
            data-testid={`tour-speed-${option}`}
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(option)}
            className={`inline-flex items-center justify-center rounded px-1.5 py-0.5 font-mono font-bold transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-300 ${
              touch ? "min-h-11 min-w-11 px-3 text-xs" : ""
            } ${checked ? "bg-cyan-400 text-slate-950" : "text-slate-300 hover:bg-slate-800"}`}
          >
            {SPEED_LABEL[option]}
          </button>
        );
      })}
    </div>
  );
}
