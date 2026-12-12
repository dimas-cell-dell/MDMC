"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { ExternalLink, Hand, ImageIcon, UserCheck } from "lucide-react";
import { ROLE_MAP } from "@/lib/auth/roles";
import { TOUR_MODULES_14, type TourStageStep } from "@/lib/tour/chapters";
import type { TourModulId } from "@/lib/tour/index";
import { TOUR_MODUL_AKSEN } from "@/lib/tour/modulAksen";
import { NARASI_MENUNGGU } from "@/lib/tour/narration";
import type { StageStepSettledInfo } from "./Stage";

export interface DegradedFactPill {
  key: string;
  label: string;
  /** Teks angka yang sudah diformat dari `facts.ts` (`formatFactValue`). */
  display: string;
}

export interface DegradedStageProps {
  bab: number;
  babTitle: string;
  babTime: string;
  modulId: TourModulId;
  step: TourStageStep;
  stepKey: string;
  /** 2–3 angka hasil selector fakta bab; kosong → ditahan, bukan `0`. */
  pills: readonly DegradedFactPill[];
  /** `true` bila dipaksa lewat `?e2e=1&tourDegrade=` (bukan kegagalan modul → tidak dihitung fallback). */
  forced?: boolean;
  onStepSettled: (info: StageStepSettledInfo) => void;
}

/**
 * Panggung Terdegradasi (G19): modul yang belum siap — atau dipaksa `?e2e=1&tourDegrade=<modul>` —
 * diputar sebagai kartu poster tenang. Langkah dunia tetap berjalan, angka dibaca dari fakta
 * dunia yang sama, Ambil alih dinonaktifkan dengan alasan terlihat, dan bab tetap `done`.
 */
export function DegradedStage({
  bab,
  babTitle,
  babTime,
  modulId,
  step,
  stepKey,
  pills,
  forced = false,
  onStepSettled,
}: DegradedStageProps) {
  const modul = TOUR_MODULES_14.find((m) => m.id === modulId);
  const aksen = TOUR_MODUL_AKSEN[modulId];
  const roleInfo = ROLE_MAP[step.roleId];
  const settledRef = useRef<string | null>(null);
  const onStepSettledRef = useRef(onStepSettled);
  onStepSettledRef.current = onStepSettled;
  const alasanRef = useRef<HTMLParagraphElement | null>(null);

  // Poster selalu "siap": langkah dianggap selesai tanpa fallback (modul asli memang tidak dimuat).
  useEffect(() => {
    if (settledRef.current === stepKey) return;
    const timer = window.setTimeout(() => {
      settledRef.current = stepKey;
      onStepSettledRef.current({
        ok: true,
        fallbackCount: 0,
        selector: `poster:${modulId}`,
        stepKey,
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [stepKey, modulId]);

  return (
    <div
      data-testid="tour-stage-degraded"
      data-degraded-modul={modulId}
      data-degraded-forced={forced ? "true" : "false"}
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-slate-700/80 bg-[#0B1222] shadow-2xl"
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#080E1B] px-3 py-1.5 text-xs text-white">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded bg-slate-700 px-2 py-0.5 font-mono text-[10.5px] font-extrabold text-slate-100">
            <ImageIcon className="h-3 w-3" aria-hidden="true" />
            POSTER
          </span>
          <span className="inline-flex items-center gap-1 truncate rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10.5px] text-slate-200">
            <UserCheck className="h-3 w-3 shrink-0 text-emerald-400" aria-hidden="true" />
            {roleInfo.jabatan}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="tour-takeover-btn"
            aria-disabled="true"
            aria-describedby="tour-takeover-reason"
            onClick={() => alasanRef.current?.focus()}
            className="inline-flex min-h-8 cursor-not-allowed items-center gap-1 rounded-md bg-slate-700 px-2.5 py-1 text-[10.5px] font-bold text-slate-300 max-sm:min-h-11 max-sm:px-3"
          >
            <Hand className="h-3 w-3" aria-hidden="true" />
            Ambil Alih Layar
          </button>
          <Link
            href={step.route}
            data-testid="tour-open-full-route"
            className="inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[10.5px] font-medium text-slate-200 hover:bg-slate-800 max-sm:min-h-11 max-sm:px-3"
          >
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
            Buka modul penuh
          </Link>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto bg-[#060A13] p-5 text-center">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-extrabold ${aksen.chip}`}
        >
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${aksen.dot}`} />
          BAB {bab} / 20 · {babTime} WIB
        </span>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
            Modul diputar sebagai poster
          </p>
          <h2
            data-testid="tour-degraded-modul-label"
            className="mt-1 text-xl font-extrabold text-white"
          >
            {modul?.label ?? modulId}
          </h2>
          <p className="mt-1 max-w-md text-xs text-slate-300">{babTitle}</p>
        </div>

        {pills.length > 0 ? (
          <dl
            data-testid="tour-degraded-facts"
            className="grid w-full max-w-xl grid-cols-1 gap-2 sm:grid-cols-3"
          >
            {pills.map((pill) => (
              <div
                key={pill.key}
                data-testid={`tour-degraded-fact-${pill.key}`}
                className="rounded-lg border border-emerald-500/30 bg-[#131C31]/90 px-3 py-2"
              >
                <dt className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  {pill.label}
                </dt>
                <dd className="mt-0.5 text-base font-extrabold text-emerald-200">
                  {pill.display}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p
            data-testid="tour-degraded-menunggu"
            className="max-w-md text-xs text-slate-400"
          >
            {NARASI_MENUNGGU}
          </p>
        )}

        <p
          data-testid="tour-degraded-catatan"
          className="max-w-md text-[11px] leading-relaxed text-slate-400"
        >
          {forced
            ? "Mode poster dipaksa lewat parameter uji; layar modul asli tidak dimuat."
            : "Layar modul belum siap, jadi bab ini diputar sebagai poster."}{" "}
          Angka di atas dibaca dari dunia simulasi yang sama (SIMULASI), bukan dari layar modul.
        </p>

        <p
          id="tour-takeover-reason"
          ref={alasanRef}
          tabIndex={-1}
          data-testid="tour-takeover-reason"
          className="max-w-md rounded-md border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[11px] font-semibold text-amber-100"
        >
          Ambil alih dinonaktifkan: bab ini diputar sebagai poster, sehingga tidak ada layar modul yang
          dapat diambil alih.
        </p>
      </div>
    </div>
  );
}
