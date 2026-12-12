"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Layers, X } from "lucide-react";
import {
  LIVE_TRUST_TIER_MAP_STYLE,
  MAP_BOUNDARY_AND_ASSET_STYLE,
  RADAR_PRECIP_LEGEND,
  RESPONSE_CLASS_LEGEND_ITEMS,
  SIAGA_INTERNAL_DISCLAIMER,
  SIAGA_LEGEND_ITEMS,
  SIMULATION_HAZARD_MAP_STYLE,
  VAAC_ASH_LEGEND_STYLE,
  shouldCloseLegendOnKey,
  toggleMapLegendOpen,
} from "@/lib/map/legend-config";

export interface MapLegendProps {
  mode: "live" | "simulation";
  radarActive?: boolean;
  satellitePrecipActive?: boolean;
  vaacAshActive?: boolean;
  showKabupaten?: boolean;
  showKalurahan?: boolean;
  showRivers?: boolean;
  showAum?: boolean;
  /** Default selalu false (terlipat) di seluruh ukuran layar. */
  defaultOpen?: boolean;
  /** Kontrol state eksternal opsional agar mutually exclusive dengan panel peta lain (Anti-Bug #4). */
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  panelId?: string;
  className?: string;
}

export function MapLegend({
  mode,
  radarActive = false,
  satellitePrecipActive = false,
  vaacAshActive = false,
  showKabupaten = true,
  showKalurahan = true,
  showRivers = true,
  showAum = true,
  defaultOpen = false,
  open,
  onOpenChange,
  panelId = "mdis-map-legend-panel",
  className = "absolute bottom-12 md:bottom-9 left-3 z-30",
}: MapLegendProps) {
  const [internalOpen, setInternalOpen] = useState<boolean>(defaultOpen);
  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : internalOpen;
  const setIsOpen = (nextOrUpdater: boolean | ((prev: boolean) => boolean)) => {
    const nextVal =
      typeof nextOrUpdater === "function" ? nextOrUpdater(isOpen) : nextOrUpdater;
    if (!isControlled) {
      setInternalOpen(nextVal);
    }
    onOpenChange?.(nextVal);
  };
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (shouldCloseLegendOnKey(ev.key, true)) {
        ev.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const isLive = mode === "live";

  return (
    <div
      data-testid="map-legend-root"
      data-legend-mode={mode}
      data-legend-open={isOpen ? "true" : "false"}
      className={className}
    >
      {/* Floating Popover Card (membuka halus ke arah atas, max-height 55vh + scroll internal) */}
      {isOpen && (
        <section
          id={panelId}
          role="region"
          aria-label="Legenda Peta Interaktif MDIS"
          data-testid="map-legend-panel"
          className="absolute bottom-full left-0 mb-2 flex w-[328px] max-w-[calc(100vw-24px)] max-h-[55vh] flex-col overflow-hidden rounded-xl border border-slate-300 bg-white/95 text-slate-900 shadow-2xl backdrop-blur-md"
        >
          {/* Header Kartu Legenda */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-slate-900 px-3 py-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <Layers
                className="h-3.5 w-3.5 shrink-0 text-emerald-300"
                aria-hidden="true"
              />
              <h2 className="text-xs font-extrabold tracking-wide">
                Legenda Peta
              </h2>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  isLive
                    ? "bg-emerald-700 text-white"
                    : "bg-amber-300 text-slate-950"
                }`}
              >
                {isLive ? "Mode Live" : "Mode Simulasi"}
              </span>
            </div>
            <button
              type="button"
              data-testid="map-legend-close-btn"
              aria-label="Tutup legenda peta"
              onClick={() => {
                setIsOpen(false);
                triggerRef.current?.focus();
              }}
              className="rounded-md p-1 text-slate-200 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Konten Scrollable Internal */}
          <div className="flex-1 overflow-y-auto scroll-smooth p-3 space-y-3 text-[11px]">
            {/* BAGIAN A: Tingkat Siaga Internal MDMC (Perban BMKG 9/2022) */}
            <div
              data-testid="map-legend-section-siaga"
              className="space-y-1.5"
            >
              <h3 className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800">
                A. Tingkat Siaga Internal MDMC
              </h3>
              <div className="grid grid-cols-2 gap-1.5">
                {SIAGA_LEGEND_ITEMS.map((item) => (
                  <div
                    key={item.level}
                    data-testid={`legend-siaga-${item.level}`}
                    style={{
                      backgroundColor: item.rgb,
                      color: item.textColor,
                      borderColor: item.borderColor,
                    }}
                    className="flex items-center justify-between gap-1 rounded-md border px-2 py-1 text-[11px] font-extrabold"
                  >
                    <span>{item.label}</span>
                    <span className="text-[9px] font-semibold opacity-90">
                      {item.sublabel.split(" ")[0]}
                    </span>
                  </div>
                ))}
              </div>
              <p
                data-testid="map-legend-siaga-disclaimer"
                className="text-[10px] font-semibold text-slate-700 leading-snug"
              >
                {SIAGA_INTERNAL_DISCLAIMER}
              </p>
            </div>

            {/* BAGIAN B: Kelas Respons MDMC (Bingkai Tebal Kapital Besar) */}
            <div
              data-testid="map-legend-section-kelas"
              className="border-t border-slate-200 pt-2.5 space-y-1.5"
            >
              <h3 className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800">
                B. Kelas Respons MDMC
              </h3>
              <ul className="space-y-1">
                {RESPONSE_CLASS_LEGEND_ITEMS.map((cls) => (
                  <li
                    key={cls.code}
                    data-testid={`legend-kelas-${cls.code}`}
                    className="flex items-center gap-2 text-[11px] text-slate-800"
                  >
                    <span
                      style={{
                        borderColor: cls.borderColor,
                        backgroundColor: cls.bgColor,
                        color: cls.textColor,
                      }}
                      className="inline-flex h-5 w-7 shrink-0 items-center justify-center rounded border-2 font-mono text-[11px] font-black tracking-wider"
                    >
                      {cls.code}
                    </span>
                    <span className="font-semibold text-slate-900">
                      {cls.scale} / {cls.posko}
                    </span>
                    <span className="ml-auto text-[10px] font-medium text-slate-600">
                      ({cls.approver})
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* BAGIAN C: Penanda Bencana & Sumber (Sinkron Otomatis dengan Mode Live vs Simulasi) */}
            <div
              data-testid="map-legend-section-markers"
              className="border-t border-slate-200 pt-2.5 space-y-1.5"
            >
              <h3 className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800">
                C. Penanda Bencana &amp; Sumber ({isLive ? "Mode Live" : "Mode Simulasi"})
              </h3>

              {isLive ? (
                <ul
                  data-testid="map-legend-live-tiers"
                  className="space-y-1.5"
                >
                  {/* Tier 1: Solid berdenyut */}
                  <li className="flex items-center gap-2 text-slate-800">
                    <span
                      aria-hidden="true"
                      className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center"
                    >
                      <span
                        className="absolute inset-0 rounded-full opacity-30"
                        style={{
                          backgroundColor:
                            LIVE_TRUST_TIER_MAP_STYLE.TIER_1_OTORITAS.haloColor,
                        }}
                      />
                      <span
                        className="relative h-3.5 w-3.5 rounded-full border-2 border-white shadow-xs"
                        style={{
                          backgroundColor:
                            LIVE_TRUST_TIER_MAP_STYLE.TIER_1_OTORITAS.pinColor,
                        }}
                      />
                    </span>
                    <span className="font-semibold leading-snug text-slate-900">
                      {LIVE_TRUST_TIER_MAP_STYLE.TIER_1_OTORITAS.legendLabel}
                    </span>
                  </li>

                  {/* Tier 2: Pin kuning/oranye dengan jumlah sumber */}
                  <li className="flex items-center gap-2 text-slate-800">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-white text-[10px] font-extrabold shadow-xs"
                      style={{
                        backgroundColor:
                          LIVE_TRUST_TIER_MAP_STYLE.TIER_2_TERKONFIRMASI.pinColor,
                        color:
                          LIVE_TRUST_TIER_MAP_STYLE.TIER_2_TERKONFIRMASI.textColor,
                      }}
                    >
                      2
                    </span>
                    <span className="font-semibold leading-snug text-slate-900">
                      {LIVE_TRUST_TIER_MAP_STYLE.TIER_2_TERKONFIRMASI.legendLabel}
                    </span>
                  </li>

                  {/* Tier 3: Pin garis putus-putus */}
                  <li className="flex items-center gap-2 text-slate-800">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-dashed"
                      style={{
                        borderColor:
                          LIVE_TRUST_TIER_MAP_STYLE.TIER_3_PERLU_VERIFIKASI
                            .dashedStroke,
                        backgroundColor: "rgba(100, 116, 139, 0.22)",
                      }}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{
                          backgroundColor:
                            LIVE_TRUST_TIER_MAP_STYLE.TIER_3_PERLU_VERIFIKASI
                              .pinColor,
                        }}
                      />
                    </span>
                    <span className="font-semibold leading-snug text-slate-900">
                      {
                        LIVE_TRUST_TIER_MAP_STYLE.TIER_3_PERLU_VERIFIKASI
                          .legendLabel
                      }
                    </span>
                  </li>
                </ul>
              ) : (
                <div
                  data-testid="map-legend-sim-markers"
                  className="space-y-1.5"
                >
                  <div className="flex items-center gap-2 text-slate-900">
                    <span
                      aria-hidden="true"
                      className="inline-block h-3.5 w-5 shrink-0 rounded-xs border-2"
                      style={{
                        backgroundColor: "rgba(249, 115, 22, 0.38)",
                        borderColor:
                          SIMULATION_HAZARD_MAP_STYLE.polygonOutline.siaga,
                      }}
                    />
                    <span className="font-semibold">
                      Zona Poligon Bahaya (Waspada / Siaga / Awas)
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-900">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-4 w-5 shrink-0 items-center justify-center"
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border-2 border-white shadow-xs"
                        style={{
                          backgroundColor:
                            SIMULATION_HAZARD_MAP_STYLE.pinFill.awas,
                        }}
                      />
                    </span>
                    <span className="font-semibold">
                      Pin Skenario Bencana Simulasi
                    </span>
                  </div>
                  <div
                    data-testid="map-legend-sim-disclaimer"
                    className="rounded-md border border-amber-300 bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-950"
                  >
                    {SIMULATION_HAZARD_MAP_STYLE.disclaimer}
                  </div>
                </div>
              )}
            </div>

            {/* BAGIAN D: Radar & Satelit Curah Hujan (tampil dinamis hanya saat layer Radar/Satelit aktif) */}
            {(radarActive || (isLive && satellitePrecipActive)) && (
              <div
                data-testid="map-legend-section-radar"
                className="border-t border-slate-200 pt-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800">
                    D. Radar Curah Hujan
                  </h3>
                  {radarActive && (
                    <span
                      data-testid="map-legend-radar-source"
                      className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-800 border border-slate-200"
                    >
                      {isLive
                        ? RADAR_PRECIP_LEGEND.liveSourceLabel
                        : RADAR_PRECIP_LEGEND.simulationSourceLabel}
                    </span>
                  )}
                </div>
                <div
                  aria-hidden="true"
                  className="h-2.5 w-full rounded-full border border-slate-300"
                  style={{ background: RADAR_PRECIP_LEGEND.gradientCss }}
                />
                <div className="flex items-center justify-between text-[10px] font-semibold text-slate-800">
                  {RADAR_PRECIP_LEGEND.stops.map((stop) => (
                    <span key={stop.label}>{stop.label}</span>
                  ))}
                </div>
                {isLive && satellitePrecipActive && (
                  <p
                    data-testid="map-legend-imerg-note"
                    className="rounded border border-violet-200 bg-violet-50 px-2 py-1 text-[10px] font-semibold text-violet-950"
                  >
                    {RADAR_PRECIP_LEGEND.satellitePrecipLabel}
                  </p>
                )}
              </div>
            )}

            {/* BAGIAN D2: Sebaran Abu Vulkanik Darwin VAAC (tampil saat aktif di Mode Live) */}
            {isLive && vaacAshActive && (
              <div
                data-testid="map-legend-section-vaac"
                className="border-t border-slate-200 pt-2.5 space-y-1.5"
              >
                <h3 className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800">
                  {VAAC_ASH_LEGEND_STYLE.label}
                </h3>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-slate-900">
                    <span
                      aria-hidden="true"
                      className="inline-block h-3.5 w-5 shrink-0 rounded-xs border-2"
                      style={{
                        backgroundColor: VAAC_ASH_LEGEND_STYLE.observedFill,
                        borderColor: VAAC_ASH_LEGEND_STYLE.observedStroke,
                      }}
                    />
                    <span className="font-semibold">Poligon Abu Teramati (Observed)</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-900">
                    <span
                      aria-hidden="true"
                      className="inline-block w-5 shrink-0 border-t-2 border-dashed"
                      style={{ borderColor: VAAC_ASH_LEGEND_STYLE.forecastStroke }}
                    />
                    <span className="font-semibold">
                      Prakiraan Sebaran (+6h / +12h / +18h)
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* BAGIAN E: Batas Wilayah, Hidrologi, & Aset Muhammadiyah */}
            <div
              data-testid="map-legend-section-boundaries"
              className="border-t border-slate-200 pt-2.5 space-y-2"
            >
              <h3 className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800">
                E. Batas Wilayah, Hidrologi, &amp; Aset Muhammadiyah
              </h3>

              {/* Garis Batas & Sungai */}
              <ul className="space-y-1.5">
                <li
                  className={`flex items-center gap-2 ${
                    showKabupaten ? "text-slate-900" : "text-slate-600 opacity-75"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="inline-block w-6 shrink-0 border-t-[2.5px]"
                    style={{
                      borderColor:
                        MAP_BOUNDARY_AND_ASSET_STYLE.kabupatenLineLight,
                    }}
                  />
                  <span className="font-semibold">Batas Kabupaten/Kota</span>
                </li>

                <li
                  className={`flex items-center gap-2 ${
                    showKalurahan ? "text-slate-900" : "text-slate-600 opacity-75"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="inline-block w-6 shrink-0 border-t-2 border-dashed"
                    style={{
                      borderColor:
                        MAP_BOUNDARY_AND_ASSET_STYLE.kalurahanLineLight,
                    }}
                  />
                  <span className="font-semibold">
                    Batas Kalurahan (muncul saat zoom ≥ 11,5)
                  </span>
                </li>

                <li
                  className={`flex items-center gap-2 ${
                    showRivers ? "text-slate-900" : "text-slate-600 opacity-75"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="inline-block w-6 shrink-0 border-t-[2.5px]"
                    style={{
                      borderColor: MAP_BOUNDARY_AND_ASSET_STYLE.riverLine,
                    }}
                  />
                  <span className="font-semibold">Sungai Utama</span>
                </li>
              </ul>

              {/* Simbol Aset & Rute (identik dengan layer peta) */}
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <div className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-900">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-xs border border-white shadow-xs"
                    style={{
                      backgroundColor: MAP_BOUNDARY_AND_ASSET_STYLE.poskorColor,
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor:
                          MAP_BOUNDARY_AND_ASSET_STYLE.poskorAccent,
                      }}
                    />
                  </span>
                  <span className="font-semibold">Poskor</span>
                </div>

                <div className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-900">
                  <span
                    aria-hidden="true"
                    className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2 border-white shadow-xs"
                    style={{
                      backgroundColor: MAP_BOUNDARY_AND_ASSET_STYLE.posyanColor,
                    }}
                  />
                  <span className="font-semibold">Posyan</span>
                </div>

                <div
                  className={`flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 ${
                    showAum ? "text-slate-900" : "text-slate-600 opacity-75"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center -space-x-1 shrink-0"
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-white shadow-xs"
                      style={{
                        backgroundColor: MAP_BOUNDARY_AND_ASSET_STYLE.rsPkuColor,
                      }}
                    />
                    <span
                      className="h-3 w-3 rounded-full border border-white shadow-xs"
                      style={{
                        backgroundColor:
                          MAP_BOUNDARY_AND_ASSET_STYLE.universitasColor,
                      }}
                    />
                  </span>
                  <span className="font-semibold">RS PKU / AUM</span>
                </div>

                <div className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-900">
                  <span
                    aria-hidden="true"
                    className="inline-block w-5 shrink-0 border-t-[3px] border-dashed"
                    style={{
                      borderColor: MAP_BOUNDARY_AND_ASSET_STYLE.qrdRouteColor,
                    }}
                  />
                  <span className="font-semibold">Garis Rute QRD</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Tombol Pil Ringkas Default Terlipat ("Legenda") */}
      <button
        ref={triggerRef}
        type="button"
        data-testid="map-legend-toggle-btn"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setIsOpen((prev) => toggleMapLegendOpen(prev))}
        className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-slate-900/95 px-3 py-1.5 text-xs font-bold text-white shadow-lg backdrop-blur-md transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
      >
        <Layers className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
        <span>Legenda</span>
        {isOpen ? (
          <ChevronDown className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
        ) : (
          <ChevronUp className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
