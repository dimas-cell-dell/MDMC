"use client";

import React, { useMemo } from "react";
import { Compass, MapPin, Navigation } from "lucide-react";
import { RadarCommandMap } from "@/components/radar/RadarCommandMap";
import {
  DEFAULT_QRD_ORIGINS_DIY,
  buildLogisticArcsGeoJson,
} from "@/lib/map/logisticArcs";
import type { IncidentRecord } from "@/lib/types/incident";

export interface SitrepScrollyStop {
  sectionCode: string;
  label: string;
  subtitle: string;
  coordinates: [number, number];
  zoom: number;
  highlightLayer: "overview" | "sleman" | "bantul" | "posko" | "logistics";
  showArcs?: boolean;
}

export const SITREP_SCROLLY_STOPS: Readonly<Record<string, SitrepScrollyStop>> = {
  A: {
    sectionCode: "A",
    label: "Ringkasan Situasi DIY",
    subtitle: "Koridor Merapi (Sleman) & DAS Opak–Oyo (Bantul)",
    coordinates: [110.3695, -7.8014],
    zoom: 9.7,
    highlightLayer: "overview",
  },
  B: {
    sectionCode: "B",
    label: "Dampak Lahar Dingin Sleman",
    subtitle: "5 Kalurahan Koridor Kali Gendol–Boyong (Cangkringan)",
    coordinates: [110.445, -7.638],
    zoom: 11.8,
    highlightLayer: "sleman",
  },
  C: {
    sectionCode: "C",
    label: "Banjir Luapan Opak–Oyo Bantul",
    subtitle: "8 Kalurahan Pundong–Imogiri–Kretek",
    coordinates: [110.356, -7.942],
    zoom: 11.6,
    highlightLayer: "bantul",
  },
  D: {
    sectionCode: "D",
    label: "Infrastruktur & Akses Kritis",
    subtitle: "Koridor Penghubung Sleman–Kota–Bantul",
    coordinates: [110.372, -7.7825],
    zoom: 11.4,
    highlightLayer: "overview",
  },
  E: {
    sectionCode: "E",
    label: "Kebutuhan & Standar Sphere 2018",
    subtitle: "Distribusi Air Bersih, Hunian, & Sanitasi",
    coordinates: [110.41, -7.72],
    zoom: 10.6,
    highlightLayer: "sleman",
  },
  F: {
    sectionCode: "F",
    label: "Poskorwil, Poskorda & Posyan AUM",
    subtitle: "Titik Layanan Aman di Luar Zona Bahaya",
    coordinates: [110.3694, -7.7989],
    zoom: 10.9,
    highlightLayer: "posko",
  },
  G: {
    sectionCode: "G",
    label: "Relawan Lintas PDM & Ortom",
    subtitle: "Mobilisasi QRD dari 5 PDM & AUM Kesehatan",
    coordinates: [110.445, -7.638],
    zoom: 10.7,
    highlightLayer: "logistics",
    showArcs: true,
  },
  H: {
    sectionCode: "H",
    label: "Logistik & Lazismu DIY (OMOR)",
    subtitle: "Jalur Distribusi Paket Natura ke Posyan",
    coordinates: [110.356, -7.942],
    zoom: 10.6,
    highlightLayer: "logistics",
    showArcs: true,
  },
  I: {
    sectionCode: "I",
    label: "Dua Jalur & Lapor Naik",
    subtitle: "PWM DIY ↔ MDMC PP & Struktur Persyarikatan",
    coordinates: [110.3695, -7.8014],
    zoom: 9.8,
    highlightLayer: "posko",
  },
  J: {
    sectionCode: "J",
    label: "MEAL & Klarifikasi Hoaks",
    subtitle: "Umpan Balik Penyintas & Prioritas Fikih",
    coordinates: [110.432, -7.664],
    zoom: 11.3,
    highlightLayer: "sleman",
  },
  K: {
    sectionCode: "K",
    label: "Rencana Operasi 36–72 Jam",
    subtitle: "Penguatan Koridor Sleman–Bantul",
    coordinates: [110.375, -7.82],
    zoom: 10.0,
    highlightLayer: "logistics",
    showArcs: true,
  },
  L: {
    sectionCode: "L",
    label: "Penutup & Tembusan Berjenjang",
    subtitle: "MDMC PWM DIY → PWM DIY → MDMC PP",
    coordinates: [110.3695, -7.8014],
    zoom: 9.6,
    highlightLayer: "overview",
  },
};

function makeCirclePoly(
  coords: [number, number],
  radiusDeg: number
): IncidentRecord["polygonGeoJson"] {
  const ring: [number, number][] = [];
  for (let i = 0; i <= 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    ring.push([
      Number((coords[0] + Math.cos(a) * radiusDeg).toFixed(5)),
      Number((coords[1] + Math.sin(a) * radiusDeg * 0.85).toFixed(5)),
    ]);
  }
  return {
    type: "Feature",
    properties: { dataStatus: "SIMULASI" },
    geometry: { type: "Polygon", coordinates: [ring] },
  };
}

export interface SitrepScrollyMapProps {
  activeSectionCode: string;
  flySeq: number;
  totalAffected: number;
  totalDisplaced: number;
  onSelectSection: (code: string) => void;
}

export function SitrepScrollyMap({
  activeSectionCode,
  flySeq,
  totalAffected,
  totalDisplaced,
  onSelectSection,
}: SitrepScrollyMapProps) {
  const stop =
    SITREP_SCROLLY_STOPS[activeSectionCode] ?? SITREP_SCROLLY_STOPS.A!;

  const scrollyIncidents = useMemo<IncidentRecord[]>(() => {
    const slemanAffected = Math.round(totalAffected * 0.24);
    const bantulAffected = Math.max(0, totalAffected - slemanAffected);
    return [
      {
        id: "sitrep_sleman_lahar",
        mode: "simulation",
        regionScope: "DIY",
        title: "Koridor Lahar Dingin Sleman (Kali Gendol–Boyong)",
        hazard: "lahar_dingin",
        severity: "siaga",
        officialStatus: null,
        sourceType: "RELAWAN",
        sourceName: "SITREP #1 MDMC DIY",
        verificationStatus: "TERVERIFIKASI",
        occurredAt: "2026-12-07T08:15:00+07:00",
        coordinates: [110.445, -7.638],
        polygonGeoJson: makeCirclePoly([110.445, -7.638], 0.025),
        kabupatenCodes: ["3404"],
        kabupatenNames: ["Sleman"],
        kalurahanNames: ["Glagaharjo", "Kepuharjo", "Umbulharjo", "Argomulyo", "Hargobinangun"],
        kalurahanCount: 5,
        areaKm2: 4.62,
        corridorKm: 10.6,
        affected: slemanAffected,
        affectedLow: Math.round(slemanAffected * 0.8),
        affectedHigh: Math.round(slemanAffected * 1.2),
        displaced: Math.round(totalDisplaced * 0.4),
        vulnerable: { lansia: 92, balita: 78, ibuHamil: 24, disabilitas: 16 },
        summary: "Aliran lahar dingin lereng selatan Merapi (SIMULASI).",
      },
      {
        id: "sitrep_bantul_banjir",
        mode: "simulation",
        regionScope: "DIY",
        title: "Banjir Luapan DAS Opak–Oyo Bantul",
        hazard: "banjir",
        severity: "awas",
        officialStatus: null,
        sourceType: "RELAWAN",
        sourceName: "SITREP #1 MDMC DIY",
        verificationStatus: "TERVERIFIKASI",
        occurredAt: "2026-12-07T13:00:00+07:00",
        coordinates: [110.356, -7.942],
        polygonGeoJson: makeCirclePoly([110.356, -7.942], 0.036),
        kabupatenCodes: ["3402"],
        kabupatenNames: ["Bantul"],
        kalurahanNames: ["Kebonagung", "Imogiri", "Sriharjo", "Selopamioro", "Srihardono"],
        kalurahanCount: 8,
        areaKm2: 8.4,
        corridorKm: 14.2,
        affected: bantulAffected,
        affectedLow: Math.round(bantulAffected * 0.8),
        affectedHigh: Math.round(bantulAffected * 1.2),
        displaced: Math.max(0, totalDisplaced - Math.round(totalDisplaced * 0.4)),
        vulnerable: { lansia: 138, balita: 112, ibuHamil: 36, disabilitas: 22 },
        summary: "Luapan Kali Opak dan Kali Oyo di Pundong–Imogiri (SIMULASI).",
      },
    ];
  }, [totalAffected, totalDisplaced]);

  const activeArcs = useMemo(() => {
    if (!stop.showArcs) return null;
    return buildLogisticArcsGeoJson(
      stop.coordinates,
      DEFAULT_QRD_ORIGINS_DIY.slice(0, 4)
    );
  }, [stop.showArcs, stop.coordinates]);

  const flyToTarget = useMemo(
    () => ({
      lng: stop.coordinates[0],
      lat: stop.coordinates[1],
      zoom: stop.zoom,
      seq: flySeq + 1,
    }),
    [stop.coordinates, stop.zoom, flySeq]
  );

  const selectedId =
    stop.highlightLayer === "sleman"
      ? "sitrep_sleman_lahar"
      : stop.highlightLayer === "bantul"
        ? "sitrep_bantul_banjir"
        : null;

  return (
    <section
      data-testid="sitrep-scrolly-map"
      data-active-section={activeSectionCode}
      aria-label="Peta Scrollytelling SITREP"
      className="overflow-hidden rounded-xl border border-slate-700/80 bg-[#060A13] text-slate-100 shadow-xl"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-[#0B1222] px-3 py-2 text-xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <Navigation className="h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
          <div className="min-w-0">
            <div className="font-bold text-white truncate">
              Peta Scrollytelling · Bag. {stop.sectionCode}
            </div>
            <div className="text-[10px] text-cyan-300 truncate">{stop.label}</div>
          </div>
        </div>
        <span className="shrink-0 rounded bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-emerald-300">
          flyTo z{stop.zoom.toFixed(1)}
        </span>
      </div>

      <div className="relative h-[230px] w-full">
        <RadarCommandMap
          mode="simulation"
          defaultBasemapMode="dark"
          incidents={scrollyIncidents}
          selectedIncidentId={selectedId}
          qrdRouteGeoJson={activeArcs}
          simClockHhmm="19:00"
          heightClassName="h-full"
          showFloatingControls={false}
          showLegend={false}
          showWindDefault={false}
          showRadarDefault={false}
          flyToTarget={flyToTarget}
        />
        <div className="pointer-events-none absolute left-2 bottom-2 z-10 inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-slate-950/90 px-2 py-1 text-[10px] text-slate-200 backdrop-blur">
          <MapPin className="h-3 w-3 text-emerald-400" aria-hidden="true" />
          <span>{stop.subtitle}</span>
        </div>
      </div>

      {/* Pemilih Cepat Titik Scrollytelling */}
      <div className="flex flex-wrap items-center justify-between gap-1 border-t border-slate-800 bg-[#0B1222] px-2.5 py-2 text-[10px]">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-400">
          <Compass className="h-3 w-3 text-emerald-400" aria-hidden="true" />
          Fokus:
        </span>
        <div className="flex flex-wrap gap-1">
          {(["A", "B", "C", "F", "H"] as const).map((code) => (
            <button
              key={code}
              type="button"
              data-testid={`scrolly-jump-${code}`}
              onClick={() => onSelectSection(code)}
              className={`rounded px-1.5 py-0.5 font-mono font-bold transition ${
                activeSectionCode === code
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {code}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
