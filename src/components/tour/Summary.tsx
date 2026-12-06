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
      className="flex h-full flex-col justify-between space-y-5 rounded-xl border border-emerald-300 bg-white p-6 shadow-sm"
    >
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                22:00 WIB · RINGKASAN AKHIR HARI
              </span>
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                SIMULASI · SATU SUMBER FAKTA
              </span>
            </div>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">
              &ldquo;Hari ini di MDMC DIY&rdquo; — Rekap 20 Bab Lengkap
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Seluruh angka di bawah ini diambil langsung dari <code>src/lib/world/facts.ts</code> dengan determinisme penuh (Seed {summary?.seed ?? 2026}).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/v1/docs/export?type=ringkasan_hari&format=pdf"
              download
              data-testid="summary-pdf-download-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-900"
            >
              <FileDown className="h-4 w-4" aria-hidden="true" />
              Unduh PDF Ringkasan (2 Halaman)
            </a>
            <Link
              href="/kesiapan-pilot"
              data-testid="summary-pilot-link"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-950 transition hover:bg-emerald-100"
            >
              <Compass className="h-4 w-4" aria-hidden="true" />
              Kesiapan Pilot &amp; 38 PWM
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {loading || !summary ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Menyusun rekap akhir hari dari dunia simulasi...
          </div>
        ) : (
          <>
            {/* KPI Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-4">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-orange-900">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  Terdampak Gabungan
                </div>
                <div
                  data-testid="summary-combined-affected"
                  className="mt-1 text-2xl font-extrabold text-slate-900"
                >
                  {combinedAffected.toLocaleString("id-ID")}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-600">
                  {combinedKalurahan} kalurahan · {combinedArea} km² (Sleman + Bantul)
                </div>
              </div>

              <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-blue-900">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  Pengungsi Gabungan
                </div>
                <div
                  data-testid="summary-combined-displaced"
                  className="mt-1 text-2xl font-extrabold text-slate-900"
                >
                  {combinedDisplaced.toLocaleString("id-ID")}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-600">
                  Sleman {Number(hl.slemanDisplaced ?? 0).toLocaleString("id-ID")} · Bantul{" "}
                  {Number(hl.bantulDisplaced ?? 0).toLocaleString("id-ID")}
                </div>
              </div>

              <div className="rounded-xl border border-slate-300 bg-slate-50 p-4">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-slate-700">
                  <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                  Kelas Respons Aktif
                </div>
                <div
                  data-testid="summary-active-class"
                  className="mt-1 inline-block rounded kelas-respons-badge px-2.5 py-0.5 text-lg"
                >
                  KELAS {activeClass}
                </div>
                <div className="mt-1 text-[11px] text-slate-600">
                  Internal MDMC (usulan) · Poskorwil DIY
                </div>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-amber-900">
                  <HandCoins className="h-3.5 w-3.5" aria-hidden="true" />
                  Lazismu DIY (Fiktif)
                </div>
                <div
                  data-testid="summary-lazismu-cash"
                  className="mt-1 text-xl font-extrabold text-slate-900"
                >
                  Rp {donasiCash.toLocaleString("id-ID")}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-600">
                  {donasiNatura} paket natura · Diaudit LPPK: {String(hl.lazismuAuditLppk ?? "Belum")}
                </div>
              </div>
            </div>

            {/* Rincian Pilar Tata Kelola & Sidik Jejak */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs">
                <h3 className="flex items-center gap-1.5 font-bold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  Verifikasi Tata Kelola &amp; Ketahanan Luring
                </h3>
                <ul className="space-y-1.5 text-slate-700">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>
                      <strong>Bab Selesai:</strong>{" "}
                      <span data-testid="summary-chapters-completed">
                        {summary.chaptersCompleted} / {summary.totalChapters}
                      </span>{" "}
                      ({summary.totalEvents} peristiwa dunia deterministik).
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>
                      <strong>Kejujuran Kapasitas:</strong> {summary.orgUnitsCount} unit organisasi &amp;{" "}
                      {summary.aumAssetsCount} aset AUM ({summary.unknownCapacityCount} unit{" "}
                      <code>unknown</code> tidak dihitung tersedia).
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Radio className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                    <span>
                      <strong>Sinyal Putus (21:30):</strong> Gempa M
                      {typeof quakeMag === "number" ? quakeMag : 5.9} Bantul → QRD ≤ 5 detik &amp;
                      naskah radio ORARI/RAPI siap baca.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-950 p-4 text-xs text-slate-100 space-y-2">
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
                  className="block break-all rounded bg-slate-900 p-2 font-mono text-[11px] text-emerald-200"
                >
                  {summary.fingerprint}
                </code>
                <p className="text-[11px] text-slate-400">
                  Dua putaran simulasi dengan seed sama (2026) hingga 22:00 WIB selalu menghasilkan sidik jejak identik secara byte.
                </p>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="summary-restart-btn"
            onClick={onRestartTour}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Ulangi dari Bab 1 (Reset)
          </button>
          <button
            type="button"
            onClick={() => onJumpToChapter(15)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            Buka What-If Kelas A (Bab 15)
          </button>
          <Link
            href="/sitrep"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            Pratinjau SITREP #1
          </Link>
        </div>

        <span className="text-[11px] text-slate-500">
          Tanpa nama orang nyata · Tanpa nomor HP/rekening nyata · Watermark DRAF · SIMULASI
        </span>
      </div>
    </section>
  );
}
