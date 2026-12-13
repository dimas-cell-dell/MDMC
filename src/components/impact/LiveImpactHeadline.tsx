import React from "react";
import { BASIS_META, liveImpactHeadline } from "@/lib/live/impact/impactView";
import type { ImpactAssessment } from "@/lib/live/impact/impactTypes";

export interface LiveImpactHeadlineProps {
  incident: { mode: "live" | "simulation"; impactAssessment?: ImpactAssessment; affected: number; displaced: number };
  className?: string;
}

/**
 * N25-9 - ringkasan dampak satu baris untuk kartu/laci/direktori Mode Live: teks `headline` penilaian + chip dasar +
 * keyakinan. Tanpa angka -> "Belum ada angka dampak" (bukan 0). Selalu berlabel Internal MDMC (usulan).
 */
export function LiveImpactHeadline({ incident, className }: LiveImpactHeadlineProps) {
  const h = liveImpactHeadline(incident);
  const meta = h.basis ? BASIS_META[h.basis] : null;
  return (
    <div data-testid="live-impact-headline" className={className ?? "space-y-0.5 text-[11px] text-slate-800"}>
      <div className="flex flex-wrap items-center gap-1">
        {meta && h.hasNumber && (
          <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] ${meta.className}`} title={meta.description}>
            <span aria-hidden="true">{meta.icon}</span>
            {meta.label}
          </span>
        )}
        <strong data-testid="live-impact-headline-text">{h.text}</strong>
      </div>
      {h.confidencePct !== null && h.hasNumber && <div className="text-[10px] text-slate-600">Keyakinan {h.confidencePct}% · Internal MDMC (usulan)</div>}
    </div>
  );
}
