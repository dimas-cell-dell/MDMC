"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from "recharts";
import { ChevronDown, ChevronUp, Wind, X } from "lucide-react";
import type { AirQualityRange, AirQualityReport } from "@/lib/live/airQuality";

export interface IspuFloatingPanelProps {
  mode: "live" | "simulation";
  lat: number;
  lng: number;
  locationLabel?: string;
  isOpen: boolean;
  onOpenChange: (next: boolean) => void;
  className?: string;
}

const RANGE_OPTIONS: ReadonlyArray<{ key: AirQualityRange; label: string }> = [
  { key: "24H", label: "24J" },
  { key: "7D", label: "7H" },
  { key: "30D", label: "30H" },
];

function buildSimulationIspuFallback(
  lat: number,
  lng: number,
  range: AirQualityRange,
  locationLabel: string
): AirQualityReport {
  const count = range === "24H" ? 8 : range === "7D" ? 7 : 15;
  const series = Array.from({ length: count }, (_, idx) => {
    const pm25 = Number((28 + (idx % 4) * 9.5).toFixed(1));
    const pm10 = Number((48 + (idx % 4) * 14).toFixed(1));
    return {
      label: range === "24H" ? `${String((idx * 3) % 24).padStart(2, "0")}:00` : `H-${count - idx}`,
      timestamp: `2026-12-07T${String((idx * 3) % 24).padStart(2, "0")}:00:00+07:00`,
      pm25,
      pm10,
      ispu: Math.round(58 + (idx % 4) * 14),
    };
  });
  return {
    ok: true,
    source: "offline_snapshot",
    isOfflineFallback: true,
    locationLabel,
    lat,
    lng,
    range,
    fetchedAt: "2026-12-07T09:00:00+07:00",
    readings: {
      pm25: 38.4,
      pm10: 66.2,
      co: 380,
      no2: 18.2,
      so2: 9.4,
      o3: 54.0,
    },
    ispu: {
      score: 79,
      category: "Sedang",
      dominantPollutant: "PM2.5",
      colorHex: "#3b82f6",
      textColorHex: "#ffffff",
      healthAdvice:
        "Kualitas udara simulasi pada kategori Sedang; siagakan Masker N95 bila abu vulkanik/asap meningkat.",
      mdmcLogisticsNote:
        "Mode Simulasi — data kualitas udara bersifat ilustrasi luring.",
    },
    series,
    sourceStatus: {
      status: "offline",
      lastSuccessAt: null,
      nextRetryAt: null,
    },
    notice: "Mode Simulasi — ISPU ilustrasi luring (0 permintaan jaringan Live).",
  };
}

export function IspuFloatingPanel({
  mode,
  lat,
  lng,
  locationLabel = "Yogyakarta (DIY)",
  isOpen,
  onOpenChange,
  className = "",
}: IspuFloatingPanelProps) {
  const [range, setRange] = useState<AirQualityRange>("24H");
  const [report, setReport] = useState<AirQualityReport | null>(null);
  const [loading, setLoading] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        onOpenChange(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onOpenChange]);

  useEffect(() => {
    if (!isOpen) return;
    if (mode !== "live") {
      setReport(buildSimulationIspuFallback(lat, lng, range, locationLabel));
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    fetch(
      `/api/v1/live/air-quality?lat=${lat.toFixed(4)}&lng=${lng.toFixed(
        4
      )}&range=${range}&label=${encodeURIComponent(locationLabel)}`,
      { cache: "no-store" }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((body: AirQualityReport | null) => {
        if (!cancelled && body?.ok) {
          setReport(body);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setReport(buildSimulationIspuFallback(lat, lng, range, locationLabel));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, mode, lat, lng, range, locationLabel]);

  return (
    <div
      data-testid="map-ispu-root"
      data-ispu-open={isOpen ? "true" : "false"}
      className={`relative ${className}`}
    >
      {isOpen && (
        <section
          id="mdis-map-ispu-panel"
          role="region"
          aria-label="Panel Kualitas Udara ISPU Indonesia"
          data-testid="map-ispu-panel"
          className="absolute bottom-full left-0 mb-2 flex w-[320px] max-w-[calc(100vw-24px)] max-h-[55vh] flex-col overflow-hidden rounded-xl border border-slate-300 bg-white/96 text-slate-900 shadow-2xl backdrop-blur-md"
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-900 px-3 py-2 text-white">
            <div className="flex items-center gap-1.5 min-w-0">
              <Wind className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
              <h2 className="text-xs font-extrabold truncate">
                Kualitas Udara (ISPU)
              </h2>
              {report?.isOfflineFallback && (
                <span className="rounded bg-amber-300 px-1.5 py-0.5 text-[9px] font-bold text-slate-950">
                  Luring
                </span>
              )}
            </div>
            <button
              type="button"
              data-testid="map-ispu-close-btn"
              aria-label="Tutup panel ISPU"
              onClick={() => {
                onOpenChange(false);
                triggerRef.current?.focus();
              }}
              className="rounded-md p-1 text-slate-200 hover:bg-white/15 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-bold text-slate-700">
                {report?.locationLabel ?? locationLabel}
              </span>
              <div className="inline-flex items-center gap-1">
                {RANGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    data-testid={`ispu-range-${opt.key}`}
                    onClick={() => setRange(opt.key)}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                      range === opt.key
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {loading && !report ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center text-slate-600">
                Memuat indeks kualitas udara ISPU...
              </div>
            ) : report ? (
              <>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  <div>
                    <div className="text-[10px] font-semibold text-slate-600">
                      Indeks ISPU Indonesia
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span
                        data-testid="ispu-score-value"
                        className="font-mono text-2xl font-black text-slate-950"
                      >
                        {report.ispu.score}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">
                        Dominan: {report.ispu.dominantPollutant}
                      </span>
                    </div>
                  </div>
                  <span
                    data-testid="ispu-category-badge"
                    style={{
                      backgroundColor: report.ispu.colorHex,
                      color: report.ispu.textColorHex,
                    }}
                    className="rounded-md px-2 py-1 text-xs font-extrabold shadow-xs"
                  >
                    {report.ispu.category}
                  </span>
                </div>

                {/* 6 Parameter Polutan */}
                <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                  <div className="rounded border border-slate-200 bg-white p-1.5">
                    <div className="text-slate-500">PM2.5</div>
                    <div className="font-mono font-bold text-slate-900">
                      {report.readings.pm25} µg
                    </div>
                  </div>
                  <div className="rounded border border-slate-200 bg-white p-1.5">
                    <div className="text-slate-500">PM10</div>
                    <div className="font-mono font-bold text-slate-900">
                      {report.readings.pm10} µg
                    </div>
                  </div>
                  <div className="rounded border border-slate-200 bg-white p-1.5">
                    <div className="text-slate-500">CO</div>
                    <div className="font-mono font-bold text-slate-900">
                      {report.readings.co}
                    </div>
                  </div>
                  <div className="rounded border border-slate-200 bg-white p-1.5">
                    <div className="text-slate-500">NO2</div>
                    <div className="font-mono font-bold text-slate-900">
                      {report.readings.no2}
                    </div>
                  </div>
                  <div className="rounded border border-slate-200 bg-white p-1.5">
                    <div className="text-slate-500">SO2</div>
                    <div className="font-mono font-bold text-slate-900">
                      {report.readings.so2}
                    </div>
                  </div>
                  <div className="rounded border border-slate-200 bg-white p-1.5">
                    <div className="text-slate-500">O3</div>
                    <div className="font-mono font-bold text-slate-900">
                      {report.readings.o3}
                    </div>
                  </div>
                </div>

                {/* Mini Grafik Histori Recharts */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <div className="mb-1 text-[10px] font-bold text-slate-700">
                    Tren ISPU ({range === "24H" ? "24 Jam" : range === "7D" ? "7 Hari" : "30 Hari"})
                  </div>
                  <div className="h-[88px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={report.series}
                        margin={{ top: 4, right: 6, left: 6, bottom: 0 }}
                      >
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 9, fill: "#475569" }}
                          interval="preserveStartEnd"
                        />
                        <Tooltip
                          contentStyle={{
                            fontSize: "10px",
                            borderRadius: "8px",
                            padding: "4px 8px",
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="ispu"
                          name="ISPU"
                          stroke={report.ispu.colorHex}
                          fill={report.ispu.colorHex}
                          fillOpacity={0.22}
                          strokeWidth={2}
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-[10px] leading-snug text-emerald-950 space-y-1">
                  <div className="font-bold">Saran Kesehatan &amp; Logistik MDMC:</div>
                  <p>{report.ispu.healthAdvice}</p>
                  <p className="font-semibold text-emerald-900">
                    {report.ispu.mdmcLogisticsNote}
                  </p>
                </div>

                <p className="text-[9.5px] text-slate-500 leading-snug">
                  {report.notice}
                </p>
              </>
            ) : null}
          </div>
        </section>
      )}

      <button
        ref={triggerRef}
        type="button"
        data-testid="map-ispu-toggle-btn"
        aria-expanded={isOpen}
        aria-controls="mdis-map-ispu-panel"
        onClick={() => onOpenChange(!isOpen)}
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md transition ${
          isOpen
            ? "border-cyan-400 bg-slate-900 text-cyan-200"
            : "border-white/25 bg-slate-900/95 text-white hover:bg-slate-800"
        }`}
      >
        <Wind className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
        <span>ISPU</span>
        {isOpen ? (
          <ChevronDown className="h-3 w-3 text-slate-300" aria-hidden="true" />
        ) : (
          <ChevronUp className="h-3 w-3 text-slate-300" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
