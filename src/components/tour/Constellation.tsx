"use client";

import React from "react";
import {
  TOUR_CHAPTERS,
  TOUR_CONSTELLATION_EDGES,
  TOUR_MODULES_14,
} from "@/lib/tour/chapters";

export interface ConstellationProps {
  currentBab: number;
  isSummary?: boolean;
  onSelectChapter?: (bab: number) => void;
}

export function Constellation({
  currentBab,
  isSummary = false,
  onSelectChapter,
}: ConstellationProps) {
  const activeChapter = TOUR_CHAPTERS.find((c) => c.bab === currentBab);
  const activeSet = new Set<string>(
    isSummary ? TOUR_MODULES_14.map((m) => m.id) : (activeChapter?.moduleIds ?? [])
  );

  const litSet = new Set<string>();
  for (const ch of TOUR_CHAPTERS) {
    if (isSummary || ch.bab <= currentBab) {
      for (const modId of ch.moduleIds) {
        litSet.add(modId);
      }
    }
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
