"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  FileDown,
  Fingerprint,
  Printer,
  Radio,
  RotateCcw,
  Scale,
  ShieldCheck,
} from "lucide-react";
import type { TourSummaryResult } from "@/lib/world/facts";
import { AnimatedCounter } from "@/components/animations/AnimatedCounter";
import { TOUR_MODULES_14 } from "@/lib/tour/chapters";
import { litModuleCount } from "@/lib/tour/constellation";
import { buildSummaryHandoffHref } from "@/lib/tour/handoff";
import { TOUR_RINGKASAN, TOUR_TOTAL_BAB } from "@/lib/tour/index";
import { formatFactValue } from "@/lib/tour/narration";
import {
  RINGKASAN_KEYS,
  ringkasanMeta,
  type RingkasanAngka,
  type RingkasanKey,
} from "@/lib/tour/ringkasan";
import { SummaryPrintSheet } from "./SummaryPrintSheet";

/** Bentuk respons `GET /api/v1/tour/summary` (fakta ringkasan + `ok`). */
export type TourSummaryApiResponse = TourSummaryResult & { ok: boolean };

export interface SummaryProps {
  /**
   * Data ringkasan dari `/api/v1/tour/summary`. Pemutar yang memuatnya agar narasi, layar, lembar
   * cetak, dan PDF memakai angka yang sama; `null`/`undefined` = sedang dimuat.
   */
  summary?: TourSummaryApiResponse | null;
  onRestartTour: () => void;
  onJumpToChapter: (bab: number) => void;
}

/** id uji lama yang dipertahankan pada elemen nilai (dipakai tes "angka sama" N15–N19). */
const LEGACY_VALUE_TESTID: Readonly<Partial<Record<RingkasanKey, string>>> = {
  warga: "summary-combined-affected",
  pengungsi: "summary-combined-displaced",
  donasi: "summary-lazismu-cash",
};

const ACTION_BASE =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300";

/**
 * Satu petak angka. Nilai "hitung-naik" lewat `AnimatedCounter` (SSR/awal render langsung memuat
 * angka akhir; gerak berhenti pada `prefers-reduced-motion`). Angka yang belum ada tampil
 * "menunggu data", tidak pernah 0.
 */
function NumberTile({ numKey, item }: { numKey: RingkasanKey; item: RingkasanAngka | undefined }) {
  const meta = ringkasanMeta(numKey);
  const legacyId = LEGACY_VALUE_TESTID[numKey];
  const valueNode = item ? (
    <AnimatedCounter
      value={item.value}
      prefix={item.format === "rupiah" ? "Rp " : ""}
      testId={`summary-num-${numKey}-value`}
    />
  ) : null;

  return (
    <li
      data-testid={`summary-num-${numKey}`}
      data-state={item ? "ready" : "waiting"}
      className="flex min-h-[5.5rem] flex-col justify-between rounded-xl border border-slate-700/80 bg-[#131C31]/85 p-3"
    >
      <span className="text-[11px] font-semibold leading-snug text-slate-300">{meta.label}</span>
      {valueNode !== null && item ? (
        <div>
          <div className="text-2xl font-extrabold text-white">
            {legacyId ? <span data-testid={legacyId}>{valueNode}</span> : valueNode}
          </div>
          {item.format === "angka" ? (
            <div className="text-[10.5px] text-slate-400">{meta.satuan}</div>
          ) : null}
        </div>
      ) : (
        <span className="text-sm font-semibold text-slate-400">menunggu data</span>
      )}
    </li>
  );
}

export function Summary({ summary, onRestartTour, onJumpToChapter }: SummaryProps) {
  // Lembar cetak dipasang di <body> (bukan di dalam pemutar yang ber-overflow tersembunyi) agar
  // `@media print` mencetak dua halaman utuh. Hanya di klien: SSR tak membuat portal.
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => {
    setPortalReady(true);
  }, []);

  const handlePrint = useCallback(() => {
    if (typeof window !== "undefined") window.print();
  }, []);

  const highlights = summary?.highlights ?? {};
  const byKey = new Map((summary?.ringkasan ?? []).map((item) => [item.key, item]));
  const activeClass =
    typeof highlights.activeResponseClass === "string" ? highlights.activeResponseClass : null;
  const quakeMagnitude =
    typeof highlights.nightQuakeMagnitude === "number" && Number.isFinite(highlights.nightQuakeMagnitude)
      ? formatFactValue("nightQuakeMagnitude", highlights.nightQuakeMagnitude)
      : null;
  const litCount = litModuleCount(TOUR_TOTAL_BAB, true);
  const moduleTotal = TOUR_MODULES_14.length;

  return (
    <section
      data-testid="tour-summary-panel"
      className="flex h-full min-h-0 flex-col justify-between space-y-4 overflow-y-auto rounded-xl border border-emerald-500/35 bg-[#0B1222]/95 p-4 text-slate-100 shadow-2xl max-sm:p-3"
    >
      <div className="space-y-4">
        {/* Kepala */}
        <div className="border-b border-slate-800 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              {TOUR_RINGKASAN.waktu} WIB · RINGKASAN AKHIR HARI
            </span>
            <span className="rounded border border-amber-400/40 bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
              SIMULASI · SATU SUMBER FAKTA
            </span>
          </div>
          <h2 className="mt-1.5 text-xl font-extrabold tracking-tight text-white max-sm:text-lg">
            &ldquo;Hari ini di MDMC DIY&rdquo;
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Enam angka di bawah dihitung dari satu dunia simulasi; angka yang sama tampil di narasi, lembar
            cetak, dan PDF.
          </p>
        </div>

        {summary ? (
          <>
            {/* Enam angka */}
            <ul
              data-testid="summary-six-numbers"
              aria-label="Enam angka ringkasan hari"
              className="grid grid-cols-2 gap-2 md:grid-cols-3"
            >
              {RINGKASAN_KEYS.map((key) => (
                <NumberTile key={key} numKey={key} item={byKey.get(key)} />
              ))}
            </ul>

            {/* Konstelasi: seluruh modul menyala + Coba sendiri */}
            <section
              data-testid="summary-constellation"
              aria-labelledby="summary-konstelasi-judul"
              className="rounded-xl border border-slate-700/80 bg-[#0D1526]/95 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="summary-konstelasi-judul" className="text-xs font-bold text-emerald-300">
                  Konstelasi modul MDIS: semua menyala di akhir tur
                </h3>
                <span
                  data-testid="summary-constellation-count"
                  className="rounded bg-emerald-900/80 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-200"
                >
                  {`${litCount} / ${moduleTotal} menyala`}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Pilih satu modul untuk mencobanya sendiri. Data tetap SIMULASI.
              </p>
              <ul
                data-testid="summary-coba-sendiri"
                className="mt-2 grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-2 lg:grid-cols-3"
              >
                {TOUR_MODULES_14.map((mod) => (
                  <li key={mod.id}>
                    <Link
                      href={buildSummaryHandoffHref(mod.route)}
                      data-testid={`summary-try-${mod.id}`}
                      className="flex min-h-11 items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-slate-100 transition hover:bg-emerald-500/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
                    >
                      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
                      <span className="min-w-0">
                        <span className="block truncate text-[11.5px] font-bold">{mod.label}</span>
                        <span className="block text-[10px] text-emerald-300">Coba sendiri</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            {/* Tata kelola & sidik jejak */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-slate-700/80 bg-[#131C31]/80 p-3.5 text-xs">
                <h3 className="flex items-center gap-1.5 font-bold text-emerald-300">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Verifikasi tata kelola &amp; ketahanan luring
                </h3>
                <ul className="space-y-1.5 text-[11px] text-slate-200">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                    <span>
                      <strong>Bab selesai:</strong>{" "}
                      <span data-testid="summary-chapters-completed">
                        {`${summary.chaptersCompleted} / ${summary.totalChapters}`}
                      </span>{" "}
                      ({formatFactValue("totalEvents", summary.totalEvents)} peristiwa dunia deterministik).
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                    <span>
                      <strong>Kejujuran kapasitas:</strong>{" "}
                      {formatFactValue("orgUnitsCount", summary.orgUnitsCount)} unit organisasi dan{" "}
                      {formatFactValue("aumAssetsCount", summary.aumAssetsCount)} aset AUM tercatat
                      {summary.unknownCapacityCount > 0
                        ? ` (${formatFactValue("unknownCapacityCount", summary.unknownCapacityCount)} berstatus unknown)`
                        : ""}
                      ; kapasitas <code>unknown</code> tidak pernah dihitung tersedia.
                    </span>
                  </li>
                  {quakeMagnitude !== null ? (
                    <li className="flex items-start gap-2">
                      <Radio className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
                      <span>
                        <strong>Sinyal putus:</strong> gempa simulasi M{quakeMagnitude} di malam hari; QRD tetap
                        memilih unit terdekat dan naskah radio siap dibaca.
                      </span>
                    </li>
                  ) : null}
                  <li className="flex items-start gap-2">
                    <Scale className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                    <span>
                      <strong>Kelas Respons aktif:</strong>{" "}
                      {activeClass !== null ? (
                        <span
                          data-testid="summary-active-class"
                          className="kelas-respons-badge-dark inline-block rounded px-2 py-0.5 text-xs"
                        >
                          KELAS {activeClass}
                        </span>
                      ) : (
                        <span className="text-slate-400">menunggu data</span>
                      )}{" "}
                      <span className="font-semibold text-emerald-200">Internal MDMC (usulan)</span>
                    </span>
                  </li>
                </ul>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-700/80 bg-[#060A13] p-3.5 text-xs text-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                    <Fingerprint className="h-4 w-4" aria-hidden="true" />
                    Sidik jejak dunia (SHA-256)
                  </span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                    {`seed = ${summary.seed}`}
                  </span>
                </div>
                <code
                  data-testid="summary-fingerprint"
                  className="block break-all rounded border border-slate-800 bg-slate-900/90 p-2 font-mono text-[10.5px] text-emerald-300"
                >
                  {summary.fingerprint}
                </code>
                <p className="text-[10.5px] text-slate-400">
                  Dua putaran simulasi dengan seed dan jam dunia yang sama selalu menghasilkan sidik jejak
                  identik secara byte.
                </p>
              </div>
            </div>
          </>
        ) : (
          <div
            data-testid="summary-loading"
            role="status"
            className="py-10 text-center text-xs text-slate-400"
          >
            Menyusun rekap akhir hari dari dunia simulasi...
          </div>
        )}
      </div>

      {/* Tindakan */}
      <div className="shrink-0 space-y-2 border-t border-slate-800 pt-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="summary-print-btn"
            onClick={handlePrint}
            disabled={!summary}
            className={`${ACTION_BASE} bg-[#10B981] text-slate-950 hover:bg-[#34D399] disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Bawa pulang ringkasan
          </button>
          <a
            href="/api/v1/docs/export?type=ringkasan_hari&format=pdf"
            download
            data-testid="summary-pdf-download-btn"
            className={`${ACTION_BASE} border border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25`}
          >
            <FileDown className="h-4 w-4" aria-hidden="true" />
            Unduh PDF (2 halaman)
          </a>
          <button
            type="button"
            data-testid="summary-restart-btn"
            onClick={onRestartTour}
            className={`${ACTION_BASE} border border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800`}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Ulangi tur
          </button>
          <Link
            href="/kesiapan-pilot"
            data-testid="summary-pilot-link"
            className={`${ACTION_BASE} border border-cyan-400/50 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25`}
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
            Kesiapan Pilot
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="summary-jump-whatif-btn"
              onClick={() => onJumpToChapter(15)}
              className={`${ACTION_BASE} border border-slate-700 bg-slate-900 font-medium text-slate-200 hover:bg-slate-800`}
            >
              Buka What-If Kelas (Bab 15)
            </button>
            <Link
              href="/sitrep"
              className={`${ACTION_BASE} border border-slate-700 bg-slate-900 font-medium text-slate-200 hover:bg-slate-800`}
            >
              Buka SITREP
            </Link>
          </div>
          <span className="text-[10.5px] text-slate-400">
            Tanpa nama orang nyata · tanpa nomor HP/rekening nyata · watermark DRAF · SIMULASI
          </span>
        </div>
      </div>

      {summary && portalReady ? createPortal(<SummaryPrintSheet summary={summary} />, document.body) : null}
    </section>
  );
}
