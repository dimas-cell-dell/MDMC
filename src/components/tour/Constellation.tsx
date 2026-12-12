"use client";

import React from "react";
import {
  TOUR_CHAPTERS,
  TOUR_CONSTELLATION_EDGES,
  TOUR_MODULES_14,
} from "@/lib/tour/chapters";
import { constellationAnnouncement, litModuleIds } from "@/lib/tour/constellation";

export interface ConstellationProps {
  currentBab: number;
  isSummary?: boolean;
  onSelectChapter?: (bab: number) => void;
  variant?: "svg" | "dock";
}

export function Constellation({
  currentBab,
  isSummary = false,
  onSelectChapter,
  variant = "svg",
}: ConstellationProps) {
  const activeChapter = TOUR_CHAPTERS.find((c) => c.bab === currentBab);
  const activeSet = new Set<string>(
    isSummary ? TOUR_MODULES_14.map((m) => m.id) : (activeChapter?.moduleIds ?? [])
  );

  // Daftar menyala kumulatif satu-satunya (`lib/tour/constellation.ts`): dock, chip ponsel, dan
  // padanan teks pembaca layar membaca angka yang sama (G9/G16).
  const litSet = new Set<string>(litModuleIds(currentBab, isSummary));

  if (variant === "dock") {
    return (
      <div
        data-testid="tour-constellation"
        className="flex h-full items-center gap-2 overflow-x-auto"
      >
        <span
          data-testid="tour-constellation-lit-count"
          className="shrink-0 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-200"
        >
          {litSet.size} / {TOUR_MODULES_14.length} modul
        </span>
        <span data-testid="tour-constellation-sr" className="sr-only">
          {constellationAnnouncement(litSet.size)}
        </span>
        <div className="flex items-center gap-1 overflow-x-auto">
          {TOUR_MODULES_14.map((mod) => {
            const isActive = activeSet.has(mod.id);
            const isLit = litSet.has(mod.id);
            const firstBab = mod.chapters[0] ?? 1;
            return (
              <button
                key={mod.id}
                type="button"
                data-testid={`constellation-node-${mod.id}`}
                data-state={isActive ? "active" : isLit ? "lit" : "idle"}
                onClick={() => onSelectChapter?.(firstBab)}
                title={`${mod.label} (Bab ${mod.chapters.join(", ")})`}
                className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${
                  isActive
                    ? "border-cyan-300 bg-gradient-to-r from-[#10B981] to-[#06B6D4] text-slate-950 shadow-[0_0_12px_rgba(6,182,212,0.5)]"
                    : isLit
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                      : "border-slate-700/80 bg-slate-900/70 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    isActive
                      ? "bg-slate-950"
                      : isLit
                        ? "bg-emerald-400"
                        : "bg-slate-600"
                  }`}
                />
                {mod.shortLabel}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const nodeMap = new Map(TOUR_MODULES_14.map((n) => [n.id, n]));

  return (
    <div
      data-testid="tour-constellation"
      className="rounded-xl border border-slate-200 bg-slate-950 p-3 text-white shadow-xs"
    >
      <div className="mb-1.5 flex items-center justify-between text-[11px]">
        <span className="font-semibold text-emerald-300">
          Konstelasi 14 Modul MDIS
        </span>
        <span
          data-testid="tour-constellation-lit-count"
          className="rounded bg-emerald-900/80 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-200"
        >
          {litSet.size} / {TOUR_MODULES_14.length} menyala
        </span>
      </div>

      <svg
        viewBox="0 0 360 180"
        role="img"
        aria-label="Konstelasi 14 modul MDIS menyala sesuai progres tur"
        className="h-36 w-full select-none"
      >
        {/* Garis koneksi antar modul */}
        {TOUR_CONSTELLATION_EDGES.map(([fromId, toId]) => {
          const from = nodeMap.get(fromId);
          const to = nodeMap.get(toId);
          if (!from || !to) return null;
          const bothLit = litSet.has(fromId) && litSet.has(toId);
          return (
            <line
              key={`${fromId}-${toId}`}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={bothLit ? "#10b981" : "#334155"}
              strokeWidth={bothLit ? 1.8 : 1}
              strokeOpacity={bothLit ? 0.85 : 0.45}
            />
          );
        })}

        {/* 14 Simpul Modul */}
        {TOUR_MODULES_14.map((mod) => {
          const isActive = activeSet.has(mod.id);
          const isLit = litSet.has(mod.id);
          const firstBab = mod.chapters[0] ?? 1;
          const fill = isActive
            ? "#f59e0b"
            : isLit
              ? "#10b981"
              : "#334155";

          return (
            <g
              key={mod.id}
              data-testid={`constellation-node-${mod.id}`}
              data-state={isActive ? "active" : isLit ? "lit" : "idle"}
              onClick={() => onSelectChapter?.(firstBab)}
              className="cursor-pointer"
            >
              {isActive && (
                <circle
                  cx={mod.x}
                  cy={mod.y}
                  r={12}
                  fill="#f59e0b"
                  fillOpacity={0.25}
                />
              )}
              <circle
                cx={mod.x}
                cy={mod.y}
                r={isActive ? 7 : 5.5}
                fill={fill}
                stroke="#ffffff"
                strokeWidth={isActive ? 1.8 : 1}
              />
              <text
                x={mod.x}
                y={mod.y + 16}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight={isActive ? "700" : "500"}
                fill={isActive ? "#fde68a" : isLit ? "#d1fae5" : "#94a3b8"}
              >
                {mod.shortLabel}
              </text>
              <title>{`${mod.label} (Bab ${mod.chapters.join(", ")})`}</title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
