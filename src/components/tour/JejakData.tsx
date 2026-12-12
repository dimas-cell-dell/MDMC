"use client";

import React, { useEffect, useState } from "react";
import { Route as RouteIcon } from "lucide-react";
import { JEJAK_TOTAL, type JejakNode } from "@/lib/tour/jejak";
import { TOUR_MODUL_AKSEN } from "@/lib/tour/modulAksen";

interface JejakResponse {
  ok: boolean;
  storyName: string | null;
  nodes: JejakNode[];
  total: number;
  worldTime: string;
  dataStatus: "SIMULASI";
}

export interface JejakDataProps {
  /** Simpul tertinggi yang sudah dicapai benang cerita (op `story` skrip bab). */
  reached: number;
  /** Nama fiktif relawan pelapor; `null` bila belum tersedia. */
  storyName: string | null;
  className?: string;
}

/**
 * Jejak Data (G17): satu laporan lapangan menyeberangi banyak modul. Setiap simpul adalah
 * baris peristiwa dunia sungguhan (`world_events`) yang tercermin di `audit_logs`; panel ini
 * hanya menampilkan simpul yang sudah dicapai cerita dan tidak pernah mengarang bukti.
 */
export function JejakData({ reached, storyName, className = "" }: JejakDataProps) {
  const [data, setData] = useState<JejakResponse | null>(null);
  const [failed, setFailed] = useState<boolean>(false);

  // Dibaca sekali saat dipasang; jejak hanya membaca (tidak menulis peristiwa dunia).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/tour/jejak", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as JejakResponse;
        if (cancelled) return;
        if (body.ok) setData(body);
        else setFailed(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const total = data?.total ?? JEJAK_TOTAL;
  const visible = data ? data.nodes.filter((node) => node.index <= reached) : [];

  return (
    <section
      data-testid="tour-jejak-data"
      data-reached={reached}
      aria-label="Jejak Data"
      className={`flex min-h-0 flex-col overflow-hidden rounded-xl border border-cyan-400/40 bg-[#060A13]/95 text-slate-100 shadow-2xl backdrop-blur-sm ${className}`}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 px-3 py-1.5">
        <h2 className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-cyan-200">
          <RouteIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Jejak Data</span>
        </h2>
        <span className="shrink-0 rounded border border-amber-400/50 bg-amber-400/15 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-amber-200">
          SIMULASI
        </span>
      </header>

      <p className="shrink-0 px-3 pt-1.5 text-[10.5px] leading-snug text-slate-300">
        {storyName !== null
          ? `Satu laporan relawan ${storyName} menyeberangi modul. Tiap simpul adalah baris audit sungguhan.`
          : "Satu laporan relawan menyeberangi modul. Tiap simpul adalah baris audit sungguhan."}
      </p>

      <ol
        data-testid="tour-jejak-list"
        aria-live="polite"
        aria-relevant="additions"
        className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-2"
      >
        {visible.map((node) => {
          const aksen = TOUR_MODUL_AKSEN[node.modul];
          return (
            <li
              key={node.index}
              data-testid={`tour-jejak-node-${node.index}`}
              data-modul={node.modul}
              data-audit-id={node.auditId}
              className="flex items-start gap-2 rounded-lg border border-slate-700/80 bg-slate-900/70 px-2 py-1"
            >
              <span
                aria-hidden="true"
                className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[9.5px] font-black text-slate-950 ${aksen.dot}`}
              >
                {node.index}
              </span>
              <div className="min-w-0 leading-snug">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex rounded border px-1.5 py-px text-[9.5px] font-bold ${aksen.chip}`}
                  >
                    {node.modulLabel}
                  </span>
                  <span className="font-mono text-[9.5px] text-slate-400">{node.hhmm} WIB</span>
                </div>
                <p className="text-[11px] font-semibold text-slate-100">{node.label}</p>
                <p className="font-mono text-[9.5px] text-slate-400">
                  baris audit #{node.auditId} · seq {node.seq}
                </p>
              </div>
            </li>
          );
        })}
        {visible.length === 0 && (
          <li className="text-[11px] text-slate-400">
            {failed
              ? "Jejak data belum tersedia."
              : data === null
                ? "Memuat jejak…"
                : "Menunggu laporan pertama."}
          </li>
        )}
      </ol>

      <footer className="shrink-0 border-t border-slate-800 px-3 py-1 font-mono text-[10px] text-slate-400">
        Simpul {Math.min(reached, total)}/{total}
      </footer>
    </section>
  );
}
