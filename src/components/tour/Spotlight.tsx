"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import type { SpotlightRect } from "@/lib/tour/chapters";

export interface SpotlightProps {
  rect: SpotlightRect | null;
  label: string;
  selector: string;
  visible: boolean;
}

export function Spotlight({ rect, label, selector, visible }: SpotlightProps) {
  if (!visible || !rect) {
    return null;
  }

  const pad = 6;
  const top = Math.max(4, rect.top - pad);
  const left = Math.max(4, rect.left - pad);
  const width = Math.max(24, rect.width + pad * 2);
  const height = Math.max(24, rect.height + pad * 2);
  const placeLabelBelow = top < 44;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
    >
      <div
        data-testid="tour-spotlight-box"
        data-selector={selector}
        style={{
          top: `${top}px`,
          left: `${left}px`,
          width: `${width}px`,
          height: `${height}px`,
        }}
        className="absolute rounded-xl border-[3px] border-emerald-500 bg-emerald-400/5 shadow-[0_0_0_9999px_rgba(15,23,42,0.22)] transition-all duration-300"
      >
        <div
          className={`absolute left-0 inline-flex max-w-[380px] items-center gap-1.5 rounded-md bg-emerald-900 px-2.5 py-1 text-[11px] font-semibold text-white shadow-md ${
            placeLabelBelow ? "top-full mt-2" : "bottom-full mb-2"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span className="truncate">{label}</span>
        </div>
      </div>
    </div>
  );
}
