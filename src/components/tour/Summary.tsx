"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  FileDown,
  Fingerprint,
  HandCoins,
  Layers,
  Radio,
  RotateCcw,
  Scale,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { TourSummaryResult } from "@/lib/world/facts";
import { TOUR_RINGKASAN_WILAYAH } from "@/lib/tour/wilayahLabel";
import { AnimatedCounter } from "@/components/animations/AnimatedCounter";
import { BentoCard, BentoGrid } from "@/components/animations/BentoGrid";

export interface SummaryProps {
  onRestartTour: () => void;
  onJumpToChapter: (bab: number) => void;
}

interface TourSummaryApiResponse extends TourSummaryResult {
  ok: boolean;
}

export function Summary({ onRestartTour, onJumpToChapter }: SummaryProps) {
  const [summary, setSummary] = useState<TourSummaryApiResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/tour/summary", { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as TourSummaryApiResponse;
        if (body.ok) setSummary(body);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const hl = summary?.highlights ?? {};
  const combinedAffected = Number(hl.combinedAffected ?? hl.slemanAffected ?? 0);
  const combinedDisplaced = Number(hl.combinedDisplaced ?? hl.slemanDisplaced ?? 0);
  const combinedKalurahan = Number(
    hl.combinedKalurahanCount ?? hl.slemanKalurahanCount ?? 0
  );
  const combinedArea = Number(hl.combinedAreaKm2 ?? hl.slemanAreaKm2 ?? 0);
  const donasiCash = Number(hl.donasiCashIdr ?? 0);
  const donasiNatura = Number(hl.donasiNaturaPackages ?? 0);
  const activeClass = String(hl.activeResponseClass ?? "B");
  const quakeMag = hl.nightQuakeMagnitude;

  return (
    <section
      data-testid="tour-summary-panel"
      className="flex h-full min-h-0 flex-col justify-between overflow-y-auto rounded-xl border border-emerald-500/35 bg-[#0B1222]/95 p-4 text-slate-100 shadow-2xl space-y-4"
    >
      <div className="space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                22:00 WIB · RINGKASAN AKHIR HARI
              </span>
              <span className="rounded bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                SIMULASI · SATU SUMBER FAKTA
              </span>
            </div>
            <h2 className="mt-1.5 text-xl font-extrabold tracking-tight text-white">
              &ldquo;Hari ini di MDMC DIY&rdquo; — Rekap 20 Bab Lengkap
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Seluruh angka diambil langsung dari <code>src/lib/world/facts.ts</code> dengan determinisme penuh (Seed {summary?.seed ?? 2026}).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/v1/docs/export?type=ringkasan_hari&format=pdf"
              download
              data-testid="summary-pdf-download-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-xs transition hover:bg-[#34D399]"
            >
              <FileDown className="h-4 w-4" aria-hidden="true" />
              Unduh PDF Ringkasan (2 Halaman)
            </a>
            <Link
              href="/kesiapan-pilot"
              data-testid="summary-pilot-link"
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-3 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              Kesiapan Pilot &amp; 38 PWM
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {loading || !summary ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Menyusun rekap akhir hari dari dunia simulasi...
          </div>
        ) : (
          <>
            {/* Bento Grid KPI dengan AnimatedCounter */}
            <BentoGrid columns={4} testId="summary-bento-grid">
              <BentoCard
                title="Terdampak Gabungan"
                accent="coral"
                icon={<Layers className="h-4 w-4" aria-hidden="true" />}
              >
                <div className="text-2xl font-extrabold text-white">
                  <AnimatedCounter
                    value={combinedAffected}
                    testId="summary-combined-affected"
                  />
                </div>
                <div className="mt-1 text-[10.5px] text-slate-400">
                  {combinedKalurahan} kalurahan · {combinedArea} km² ({TOUR_RINGKASAN_WILAYAH.utama} + {TOUR_RINGKASAN_WILAYAH.kedua})
                </div>
              </BentoCard>

              <BentoCard
                title="Pengungsi Gabungan"
                accent="cyan"
                icon={<Users className="h-4 w-4" aria-hidden="true" />}
              >
                <div className="text-2xl font-extrabold text-cyan-200">
                  <AnimatedCounter
                    value={combinedDisplaced}
                    testId="summary-combined-displaced"
                  />
                </div>
                <div className="mt-1 text-[10.5px] text-slate-400">
                  {TOUR_RINGKASAN_WILAYAH.utama} {Number(hl.slemanDisplaced ?? 0).toLocaleString("id-ID")} · {TOUR_RINGKASAN_WILAYAH.kedua}{" "}
                  {Number(hl.bantulDisplaced ?? 0).toLocaleString("id-ID")}
                </div>
              </BentoCard>

              <BentoCard
                title="Kelas Respons Aktif"
                accent="emerald"
                icon={<Scale className="h-4 w-4" aria-hidden="true" />}
              >
                <div
                  data-testid="summary-active-class"
                  className="inline-block rounded kelas-respons-badge-dark px-2.5 py-0.5 text-base"
                >
                  KELAS {activeClass}
                </div>
                <div className="mt-1.5 text-[10.5px] text-emerald-200/90">
                  Internal MDMC (usulan) · Poskorwil DIY
                </div>
              </BentoCard>

              <BentoCard
                title="Lazismu DIY (Fiktif)"
                accent="amber"
                icon={<HandCoins className="h-4 w-4" aria-hidden="true" />}
              >
                <div className="text-lg font-extrabold text-amber-200">
                  <AnimatedCounter
                    value={donasiCash}
                    prefix="Rp "
                    testId="summary-lazismu-cash"
                  />
                </div>
                <div className="mt-1 text-[10.5px] text-slate-400">
                  {donasiNatura} paket natura · LPPK: {String(hl.lazismuAuditLppk ?? "Belum")}
                </div>
              </BentoCard>
            </BentoGrid>

            {/* Rincian Pilar Tata Kelola & Sidik Jejak */}
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-700/80 bg-[#131C31]/80 p-3.5 space-y-2 text-xs">
                <h3 className="flex items-center gap-1.5 font-bold text-emerald-300">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Verifikasi Tata Kelola &amp; Ketahanan Luring
                </h3>
                <ul className="space-y-1.5 text-slate-200 text-[11px]">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span>
                      <strong>Bab Selesai:</strong>{" "}
                      <span data-testid="summary-chapters-completed">
                        {summary.chaptersCompleted} / {summary.totalChapters}
                      </span>{" "}
                      ({summary.totalEvents} peristiwa dunia deterministik).
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span>
                      <strong>Kejujuran Kapasitas:</strong> {summary.orgUnitsCount} unit organisasi &amp;{" "}
                      {summary.aumAssetsCount} aset AUM ({summary.unknownCapacityCount} unit{" "}
                      <code>unknown</code> tidak dihitung tersedia).
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Radio className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                    <span>
                      <strong>Sinyal Putus (21:30):</strong> Gempa M
                      {typeof quakeMag === "number" ? quakeMag : 5.9} {TOUR_RINGKASAN_WILAYAH.kedua} → QRD ≤ 5 detik &amp;
                      naskah radio ORARI/RAPI siap baca.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-slate-700/80 bg-[#060A13] p-3.5 text-xs text-slate-100 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                    <Fingerprint className="h-4 w-4" aria-hidden="true" />
                    Sidik Jejak Dunia (Determinisme SHA-256)
                  </span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                    seed = {summary.seed}
                  </span>
                </div>
                <code
                  data-testid="summary-fingerprint"
                  className="block break-all rounded bg-slate-900/90 p-2 font-mono text-[10.5px] text-emerald-300 border border-slate-800"
                >
                  {summary.fingerprint}
                </code>
                <p className="text-[10.5px] text-slate-400">
                  Dua putaran simulasi dengan seed sama (2026) hingga 22:00 WIB selalu menghasilkan sidik jejak identik secara byte.
                </p>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Footer Actions */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="summary-restart-btn"
            onClick={onRestartTour}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-semibold text-slate-100 hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Ulangi dari Bab 1 (Reset)
          </button>
          <button
            type="button"
            onClick={() => onJumpToChapter(15)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-800"
          >
            Buka What-If Kelas A (Bab 15)
          </button>
          <Link
            href="/sitrep"
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-800"
          >
            Pratinjau SITREP #1
          </Link>
        </div>

        <span className="text-[10.5px] text-slate-400">
          Tanpa nama orang nyata · Tanpa nomor HP/rekening nyata · Watermark DRAF · SIMULASI
        </span>
      </div>
    </section>
  );
}
