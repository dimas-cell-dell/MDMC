"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, CloudRain, RefreshCw } from "lucide-react";
import type { EarlyWarningView } from "@/lib/hydro/earlyWarning";
import type { HydroTrend } from "@/lib/hydro/types";

type ApiResponse = { ok: boolean } & EarlyWarningView;

const STATUS_TEXT: Record<string, string> = {
  live: "langsung",
  cached: "cache terbaru",
  tersimpan: "tersimpan (luring)",
  tidak_tersedia: "Data tidak tersedia",
  tidak_dipantau: "tidak dipantau (model tidak mewakili sungai ini)",
};

function fmtMm(value: number | null | undefined): string {
  return value === null || value === undefined ? "tidak tersedia" : `${value} mm`;
}

function fmtWib(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" }) + " WIB";
}

function TrendBadge({ trend }: { trend: HydroTrend }) {
  if (trend === "tidak_cukup_data") {
    return <span className="text-xs text-slate-600">tren belum dapat dihitung</span>;
  }
  const Icon = trend === "naik" ? ArrowUpRight : trend === "turun" ? ArrowDownRight : ArrowRight;
  const tone = trend === "naik" ? "text-rose-800" : trend === "turun" ? "text-emerald-800" : "text-slate-700";
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-bold ${tone}`} data-testid={`tren-${trend}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      Tren {trend}
    </span>
  );
}

const secondaryButton =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";

/**
 * N22-1 — panel "Pemantauan Dini" (Mode Live): hujan kumulatif & debit sungai model per DAS prioritas, tren, usulan
 * internal (berlabel) dan kolom terpisah "Status Resmi" (BMKG). Data model ≠ pos pengamatan; ambang resmi tidak ada.
 */
export function EarlyWarningPanel() {
  const [data, setData] = useState<ApiResponse | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/hydro", { cache: "no-store" });
      const body = (await res.json()) as ApiResponse;
      if (res.ok && body.ok) {
        setData(body);
        setError(false);
      } else {
        setError(true);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section data-testid="early-warning-panel" aria-label="Pemantauan Dini hidrologi dan cuaca" className="space-y-3 text-sm text-slate-800">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <CloudRain className="h-5 w-5 text-sky-700" aria-hidden="true" />
          Pemantauan Dini — Hujan & Debit Sungai (Mode Live)
        </h2>
        <button type="button" className={secondaryButton} onClick={() => void load()} disabled={loading} data-testid="early-warning-refresh">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          Segarkan
        </button>
      </header>

      <div role="status" aria-live="polite">
        {error ? (
          <p className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-rose-900" data-testid="early-warning-error">
            Data pemantauan dini belum dapat dimuat. Periksa koneksi lalu segarkan.
          </p>
        ) : !data ? (
          <p className="text-slate-600">Memuat pemantauan dini...</p>
        ) : null}
      </div>

      {data ? (
        <>
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950" data-testid="early-warning-disclaimer">
            {data.disclaimer}
          </p>

          <div className="grid gap-3 md:grid-cols-2" data-testid="early-warning-basins">
            {data.basins.map((basin) => (
              <article key={basin.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3" data-testid={`ew-basin-${basin.id}`}>
                <h3 className="font-bold text-slate-900">
                  {basin.river} <span className="text-xs font-normal text-slate-600">· {basin.kabupaten}</span>
                </h3>

                <div data-testid={`ew-rain-${basin.id}`}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Hujan kumulatif (analisis model) · {STATUS_TEXT[basin.rainStatus]}
                  </p>
                  {basin.rain ? (
                    <>
                      <p>
                        1 jam <strong>{fmtMm(basin.rain.h1)}</strong> · 3 jam <strong>{fmtMm(basin.rain.h3)}</strong> · 6 jam{" "}
                        <strong>{fmtMm(basin.rain.h6)}</strong>
                      </p>
                      <p className="text-xs text-slate-600">
                        Pembacaan {fmtWib(basin.rain.observedAt)} · <TrendBadge trend={basin.rain.trend3h} />
                      </p>
                    </>
                  ) : (
                    <p className="font-semibold text-slate-700">Data tidak tersedia</p>
                  )}
                </div>

                <div data-testid={`ew-discharge-${basin.id}`}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Debit sungai (model GloFAS) · {STATUS_TEXT[basin.dischargeStatus]}
                  </p>
                  {basin.discharge ? (
                    <>
                      <p>
                        <strong>{basin.discharge.level === null ? "tidak tersedia" : `${basin.discharge.level} m³/s`}</strong>
                        {basin.discharge.nextDay !== null ? <span className="text-slate-600"> · prakiraan besok {basin.discharge.nextDay} m³/s</span> : null}
                      </p>
                      <p className="text-xs text-slate-600">
                        Pembacaan {fmtWib(basin.discharge.observedAt)} · <TrendBadge trend={basin.discharge.trend} />
                      </p>
                      <p className="text-xs text-slate-600">Tanpa ambang resmi (bukan pos duga air).</p>
                    </>
                  ) : basin.dischargeStatus === "tidak_dipantau" ? (
                    <p className="text-xs text-slate-600">Sungai kecil lereng Merapi: model debit global tidak mewakili.</p>
                  ) : (
                    <p className="font-semibold text-slate-700">Data tidak tersedia</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2" data-testid={`ew-internal-${basin.id}`}>
                  <span className="rounded border border-slate-400 bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-900">
                    Internal MDMC (usulan)
                  </span>
                  {basin.internal ? (
                    <span
                      className="rounded px-2 py-0.5 text-xs font-bold"
                      style={{ backgroundColor: basin.internal.rgb, color: basin.internal.textColor }}
                      title={basin.internal.rationale}
                    >
                      {basin.internal.levelLabel}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-600">tidak ada usulan (hujan 1 jam tidak tersedia)</span>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="rounded-xl border border-slate-300 bg-slate-50 p-3" data-testid="early-warning-official">
            <h3 className="font-bold text-slate-900">{data.official.columnTitle}</h3>
            <p className="text-xs text-slate-600">Sumber: {data.official.source} · bukan hasil hitungan MDMC</p>
            {data.official.alerts.length > 0 ? (
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {data.official.alerts.map((alert, index) => (
                  <li key={`${alert.title}-${index}`}>
                    {alert.title}
                    {alert.officialStatus ? <span className="text-slate-600"> — {alert.officialStatus}</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="mt-1 text-xs text-slate-700">{data.official.note}</p>
          </div>

          <details className="rounded-xl border border-slate-200 bg-white p-3" data-testid="early-warning-sources">
            <summary className="min-h-[44px] cursor-pointer py-2 font-semibold text-slate-900">Sumber data ({data.sources.length}) dan keterbatasannya</summary>
            <ul className="mt-2 space-y-2">
              {data.sources.map((source) => (
                <li key={source.id} className="text-xs">
                  <strong>{source.name}</strong> —{" "}
                  <span className={source.availability === "tersedia" ? "font-semibold text-emerald-800" : "font-semibold text-slate-700"}>
                    {source.availability === "tersedia" ? "tersedia" : "tidak tersedia"}
                  </span>{" "}
                  (probe {source.verifiedAt}). {source.note}
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : null}
    </section>
  );
}

export default EarlyWarningPanel;