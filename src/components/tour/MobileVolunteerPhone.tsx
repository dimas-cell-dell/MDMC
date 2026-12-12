"use client";

import React, { useEffect, useState } from "react";
import {
  BatteryCharging,
  CheckCircle2,
  Loader2,
  MapPin,
  Radio,
  Send,
  ShieldAlert,
  Signal,
  Smartphone,
  WifiOff,
} from "lucide-react";
import type { HazardType } from "@/lib/types/incident";
import {
  EvacuationStepsWidget,
  MitigationHazardIcon,
  type MitigationIconKind,
} from "@/components/animations/MitigationVectorIcons";

export interface MobileScenarioPreset {
  id: "lahar_gendol" | "banjir_code" | "longsor_menoreh" | "gempa_bantul";
  shortLabel: string;
  title: string;
  kalurahan: string;
  kapanewon: string;
  kabupaten: string;
  hazardType: HazardType;
  iconKind: MitigationIconKind;
  reporterName: string;
  reporterUnit: string;
  summary: string;
  affectedEstimate: number;
  displacedEstimate: number;
  areaKm2: number;
  kalurahanCount: number;
  coordinates: [number, number];
  severity: "rendah" | "sedang" | "tinggi";
  photoCaption: string;
}

export const MOBILE_VOLUNTEER_PRESETS: readonly MobileScenarioPreset[] = [
  {
    id: "lahar_gendol",
    shortLabel: "Lahar Gendol",
    title: "Lahar Dingin Kali Gendol",
    kalurahan: "Glagaharjo",
    kapanewon: "Cangkringan",
    kabupaten: "Sleman",
    hazardType: "lahar_dingin",
    iconKind: "lahar_dingin",
    reporterName: "Relawan Fiktif PRM Glagaharjo",
    reporterUnit: "PRM Glagaharjo / Relawan MDMC Sleman",
    summary:
      "Jembatan dusun Glagaharjo tertimbun pasir lahar dingin, 140 KK mulai mengungsi ke SD Muhammadiyah Cangkringan (SIMULASI).",
    affectedEstimate: 2185,
    displacedEstimate: 656,
    areaKm2: 4.62,
    kalurahanCount: 5,
    coordinates: [110.445, -7.638],
    severity: "tinggi",
    photoCaption: "Ilustrasi kondisi alur Kali Gendol hulu · SIMULASI",
  },
  {
    id: "banjir_code",
    shortLabel: "Banjir Code",
    title: "Banjir Luapan Kali Code",
    kalurahan: "Cokrodiningratan",
    kapanewon: "Jetis",
    kabupaten: "Kota Yogyakarta",
    hazardType: "banjir",
    iconKind: "banjir",
    reporterName: "Relawan Fiktif PCM Jetis",
    reporterUnit: "PCM Jetis / Relawan MDMC Kota Yogyakarta",
    summary:
      "Air Kali Code meluap 90 cm ke permukiman bantaran Cokrodiningratan dan Gowongan; perahu karet & evakuasi lansia dibutuhkan (SIMULASI).",
    affectedEstimate: 4850,
    displacedEstimate: 890,
    areaKm2: 6.4,
    kalurahanCount: 7,
    coordinates: [110.3695, -7.7825],
    severity: "tinggi",
    photoCaption: "Ilustrasi luapan bantaran Kali Code · SIMULASI",
  },
  {
    id: "longsor_menoreh",
    shortLabel: "Longsor Menoreh",
    title: "Longsor Perbukitan Menoreh",
    kalurahan: "Sidoharjo",
    kapanewon: "Samigaluh",
    kabupaten: "Kulon Progo",
    hazardType: "longsor",
    iconKind: "cuaca_ekstrem",
    reporterName: "Relawan Fiktif MDMC Kulon Progo",
    reporterUnit: "PCM Samigaluh / Relawan MDMC Kulon Progo",
    summary:
      "Tebing 25 meter di jalur utama Samigaluh longsor menutup akses 3 pedukuhan; 4 rumah terancam dan jalur alternatif disiapkan (SIMULASI).",
    affectedEstimate: 920,
    displacedEstimate: 240,
    areaKm2: 1.8,
    kalurahanCount: 4,
    coordinates: [110.158, -7.694],
    severity: "sedang",
    photoCaption: "Ilustrasi lereng tebing Menoreh · SIMULASI",
  },
  {
    id: "gempa_bantul",
    shortLabel: "Gempa Bantul",
    title: "Gempa M5,9 Bantul (Sinyal Putus)",
    kalurahan: "Srihardono",
    kapanewon: "Pundong",
    kabupaten: "Bantul",
    hazardType: "gempa",
    iconKind: "gempa",
    reporterName: "Relawan Fiktif MDMC Bantul",
    reporterUnit: "PCM Pundong / Relawan MDMC Bantul",
    summary:
      "Guncangan gempa kuat M5,9 terasa di Pundong–Imogiri, sinyal seluler putus, warga berkumpul di halaman masjid & sekolah AUM (SIMULASI).",
    affectedEstimate: 7002,
    displacedEstimate: 995,
    areaKm2: 8.4,
    kalurahanCount: 8,
    coordinates: [110.356, -7.942],
    severity: "tinggi",
    photoCaption: "Ilustrasi episenter & antrean radio ORARI/RAPI · SIMULASI",
  },
] as const;

export interface MobileReportPayload {
  presetId: MobileScenarioPreset["id"];
  kalurahan: string;
  kapanewon: string;
  kabupaten: string;
  hazardType: HazardType;
  reporterName: string;
  reporterUnit: string;
  summary: string;
  affectedEstimate: number;
  displacedEstimate: number;
  areaKm2: number;
  kalurahanCount?: number;
  coordinates: [number, number];
  severity: "rendah" | "sedang" | "tinggi";
  offlineSignalMode: boolean;
}

export type PhoneDeliveryStatus = "idle" | "sending" | "sent" | "offline_queued";

export interface MobileVolunteerPhoneProps {
  initialPresetId?: MobileScenarioPreset["id"];
  simTimeLabel?: string;
  offlineSignalMode?: boolean;
  deliveryStatus: PhoneDeliveryStatus;
  onSubmitReport: (payload: MobileReportPayload) => void;
  onToggleOfflineMode?: () => void;
  compact?: boolean;
}

export function MobileVolunteerPhone({
  initialPresetId = "lahar_gendol",
  simTimeLabel = "08:15 WIB",
  offlineSignalMode = false,
  deliveryStatus,
  onSubmitReport,
  onToggleOfflineMode,
  compact = false,
}: MobileVolunteerPhoneProps) {
  const initialPreset =
    MOBILE_VOLUNTEER_PRESETS.find((p) => p.id === initialPresetId) ??
    MOBILE_VOLUNTEER_PRESETS[0]!;

  const [presetId, setPresetId] = useState<MobileScenarioPreset["id"]>(
    initialPreset.id
  );
  const [kalurahan, setKalurahan] = useState<string>(initialPreset.kalurahan);
  const [kapanewon, setKapanewon] = useState<string>(initialPreset.kapanewon);
  const [kabupaten, setKabupaten] = useState<string>(initialPreset.kabupaten);
  const [hazardType, setHazardType] = useState<HazardType>(
    initialPreset.hazardType
  );
  const [summary, setSummary] = useState<string>(initialPreset.summary);
  const [affectedEstimate, setAffectedEstimate] = useState<number>(
    initialPreset.affectedEstimate
  );
  const [displacedEstimate, setDisplacedEstimate] = useState<number>(
    initialPreset.displacedEstimate
  );
  const [showEvacGuide, setShowEvacGuide] = useState<boolean>(false);

  // Sinkronisasi bila bab tur berganti preset (mis. Bab 6 -> Bab 20)
  useEffect(() => {
    const matched =
      MOBILE_VOLUNTEER_PRESETS.find((p) => p.id === initialPresetId) ??
      MOBILE_VOLUNTEER_PRESETS[0]!;
    setPresetId(matched.id);
    setKalurahan(matched.kalurahan);
    setKapanewon(matched.kapanewon);
    setKabupaten(matched.kabupaten);
    setHazardType(matched.hazardType);
    setSummary(matched.summary);
    setAffectedEstimate(matched.affectedEstimate);
    setDisplacedEstimate(matched.displacedEstimate);
  }, [initialPresetId]);

  const activePreset =
    MOBILE_VOLUNTEER_PRESETS.find((p) => p.id === presetId) ??
    MOBILE_VOLUNTEER_PRESETS[0]!;

  const applyPreset = (preset: MobileScenarioPreset) => {
    setPresetId(preset.id);
    setKalurahan(preset.kalurahan);
    setKapanewon(preset.kapanewon);
    setKabupaten(preset.kabupaten);
    setHazardType(preset.hazardType);
    setSummary(preset.summary);
    setAffectedEstimate(preset.affectedEstimate);
    setDisplacedEstimate(preset.displacedEstimate);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmitReport({
      presetId: activePreset.id,
      kalurahan: kalurahan.trim() || activePreset.kalurahan,
      kapanewon: kapanewon.trim() || activePreset.kapanewon,
      kabupaten: kabupaten.trim() || activePreset.kabupaten,
      hazardType,
      reporterName: activePreset.reporterName,
      reporterUnit: activePreset.reporterUnit,
      summary: summary.trim() || activePreset.summary,
      affectedEstimate: Math.max(50, affectedEstimate),
      displacedEstimate: Math.max(0, displacedEstimate),
      areaKm2: activePreset.areaKm2,
      kalurahanCount: activePreset.kalurahanCount,
      coordinates: activePreset.coordinates,
      severity: activePreset.severity,
      offlineSignalMode,
    });
  };

  const evacHazard: "gempa" | "lahar_dingin" | "banjir" | "radio_darurat" =
    offlineSignalMode
      ? "radio_darurat"
      : hazardType === "gempa"
        ? "gempa"
        : hazardType === "banjir"
          ? "banjir"
          : "lahar_dingin";

  return (
    <div
      data-testid="mobile-volunteer-phone"
      className={`mx-auto flex h-full w-full max-w-[336px] flex-col rounded-[28px] border-[4px] border-slate-700 bg-[#070D19] shadow-[0_20px_50px_rgba(0,0,0,0.65)] ring-1 ring-emerald-400/25 overflow-hidden ${
        compact ? "text-[11px]" : "text-xs"
      }`}
    >
      {/* Smartphone Top Notch & Status Bar */}
      <div className="shrink-0 bg-[#050811] px-4 pt-1.5 pb-1 text-[10px] text-slate-200">
        <div className="mx-auto mb-1 h-3.5 w-20 rounded-full bg-black border border-slate-800 flex items-center justify-center">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/70" />
        </div>
        <div className="flex items-center justify-between font-mono">
          <span className="font-bold text-white">{simTimeLabel}</span>
          <div className="flex items-center gap-1.5">
            {offlineSignalMode ? (
              <span
                data-testid="phone-signal-offline"
                className="inline-flex items-center gap-1 rounded bg-rose-600 px-1.5 py-0.2 text-[9px] font-extrabold text-white animate-pulse"
              >
                <WifiOff className="h-2.5 w-2.5" aria-hidden="true" />
                SINYAL PUTUS
              </span>
            ) : (
              <span
                data-testid="phone-signal-4g"
                className="inline-flex items-center gap-0.5 font-bold text-emerald-400"
              >
                <Signal className="h-2.5 w-2.5" aria-hidden="true" />
                4G
              </span>
            )}
            <span className="inline-flex items-center gap-0.5 text-slate-300">
              <BatteryCharging className="h-3 w-3 text-emerald-400" aria-hidden="true" />
              86%
            </span>
          </div>
        </div>
      </div>

      {/* App Header: MDMC Field App (Relawan) */}
      <div className="shrink-0 flex items-center justify-between gap-2 bg-gradient-to-r from-[#059669] to-[#10B981] px-3 py-2 text-slate-950">
        <div className="flex items-center gap-1.5 min-w-0">
          <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 leading-tight">
            <div className="font-extrabold text-[11px] truncate">
              MDMC Field App (Relawan)
            </div>
            <div className="text-[9.5px] font-semibold text-emerald-950/90 truncate">
              {activePreset.reporterUnit} · SIMULASI
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {onToggleOfflineMode && (
            <button
              type="button"
              data-testid="phone-toggle-signal-btn"
              onClick={onToggleOfflineMode}
              title="Uji mode sinyal putus / radio darurat"
              className={`rounded-md px-1.5 py-0.5 text-[9px] font-extrabold transition ${
                offlineSignalMode
                  ? "bg-rose-950 text-rose-200"
                  : "bg-slate-950/20 text-slate-950 hover:bg-slate-950/30"
              }`}
            >
              {offlineSignalMode ? "Radio" : "4G"}
            </button>
          )}
          <button
            type="button"
            data-testid="phone-toggle-evac-btn"
            onClick={() => setShowEvacGuide((v) => !v)}
            className="rounded-md bg-slate-950/20 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950 hover:bg-slate-950/30 transition"
          >
            {showEvacGuide ? "Form" : "SOP"}
          </button>
        </div>
      </div>

      {/* Offline Signal-Loss Banner */}
      {offlineSignalMode && (
        <div className="shrink-0 flex items-center justify-between gap-1.5 border-b border-rose-500/40 bg-rose-950/90 px-3 py-1 text-[9.5px] font-bold text-rose-100">
          <span className="inline-flex items-center gap-1">
            <Radio className="h-3 w-3 text-amber-300" aria-hidden="true" />
            SINYAL PUTUS — MODE LURING · Antre Radio ORARI/RAPI
          </span>
        </div>
      )}

      {/* Body Konten HP (Compact, muat tanpa scroll halaman) */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-2">
        {showEvacGuide ? (
          <EvacuationStepsWidget defaultHazard={evacHazard} compact />
        ) : (
          <form onSubmit={handleSubmit} className="space-y-2">
            {/* Preset Skenario Cepat */}
            <div className="space-y-1">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                Preset Lapangan Cepat (SIMULASI)
              </div>
              <div className="grid grid-cols-2 gap-1">
                {MOBILE_VOLUNTEER_PRESETS.map((p) => {
                  const active = p.id === presetId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      data-testid={`phone-preset-${p.id}`}
                      onClick={() => applyPreset(p)}
                      className={`rounded-lg border px-2 py-1 text-left text-[10px] font-bold truncate transition ${
                        active
                          ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                          : "border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-slate-500"
                      }`}
                    >
                      {p.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Pratinjau Kartu Foto Vektor + GPS Otomatis */}
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-700/80 bg-[#0D1526] p-2">
              <MitigationHazardIcon kind={activePreset.iconKind} size={42} />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="inline-flex items-center gap-1 text-[9.5px] font-bold text-cyan-300">
                  <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    GPS {activePreset.coordinates[1].toFixed(3)},{" "}
                    {activePreset.coordinates[0].toFixed(3)}
                  </span>
                </div>
                <div className="font-bold text-[11px] text-white truncate">
                  Kal. {kalurahan}, {kabupaten}
                </div>
                <div className="text-[9.5px] text-slate-400 truncate">
                  {activePreset.photoCaption}
                </div>
              </div>
            </div>

            {/* Input Lokasi & Bencana Ringkas */}
            <div className="grid grid-cols-2 gap-1.5">
              <label className="block space-y-0.5">
                <span className="text-[9.5px] font-semibold text-slate-400">
                  Kalurahan (GPS)
                </span>
                <input
                  type="text"
                  data-testid="phone-input-kalurahan"
                  value={kalurahan}
                  onChange={(e) => setKalurahan(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900/90 px-2 py-1 text-[11px] text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="text-[9.5px] font-semibold text-slate-400">
                  Kabupaten
                </span>
                <input
                  type="text"
                  data-testid="phone-input-kabupaten"
                  value={kabupaten}
                  onChange={(e) => setKabupaten(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900/90 px-2 py-1 text-[11px] text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
            </div>

            {/* Input Perkiraan Terdampak & Pengungsi */}
            <div className="grid grid-cols-2 gap-1.5">
              <label className="block space-y-0.5">
                <span className="text-[9.5px] font-semibold text-slate-400">
                  Est. Terdampak (jiwa)
                </span>
                <input
                  type="number"
                  min={50}
                  data-testid="phone-input-affected"
                  value={affectedEstimate}
                  onChange={(e) => setAffectedEstimate(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900/90 px-2 py-1 font-mono text-[11px] text-amber-200 focus:border-emerald-400 focus:outline-none"
                />
              </label>
              <label className="block space-y-0.5">
                <span className="text-[9.5px] font-semibold text-slate-400">
                  Est. Pengungsi (jiwa)
                </span>
                <input
                  type="number"
                  min={0}
                  data-testid="phone-input-displaced"
                  value={displacedEstimate}
                  onChange={(e) => setDisplacedEstimate(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900/90 px-2 py-1 font-mono text-[11px] text-cyan-200 focus:border-emerald-400 focus:outline-none"
                />
              </label>
            </div>

            {/* Kondisi Lapangan */}
            <label className="block space-y-0.5">
              <span className="text-[9.5px] font-semibold text-slate-400">
                Kondisi Lapangan Singkat
              </span>
              <textarea
                rows={2}
                data-testid="phone-input-summary"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full resize-none rounded-lg border border-slate-700 bg-slate-900/90 px-2 py-1 text-[10.5px] leading-snug text-slate-100 focus:border-emerald-400 focus:outline-none"
              />
            </label>

            {/* Status Pengiriman di Layar HP + Tombol Kirim Sticky (selalu terlihat di 1366x768) */}
            <div className="sticky bottom-0 z-10 -mx-0.5 space-y-1.5 bg-[#070D19]/95 px-0.5 pt-1.5 pb-0.5 backdrop-blur-xs">
              <div
                data-testid="phone-delivery-status"
                data-status={deliveryStatus}
                className={`flex items-center justify-between rounded-lg border px-2 py-1 text-[10px] font-bold ${
                  deliveryStatus === "sent"
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                    : deliveryStatus === "offline_queued"
                      ? "border-amber-400/60 bg-amber-500/15 text-amber-200"
                      : deliveryStatus === "sending"
                        ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-200"
                        : "border-slate-700/80 bg-slate-900/60 text-slate-300"
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {deliveryStatus === "sent" ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      Terkirim ke Pusdalops ✓
                    </>
                  ) : deliveryStatus === "offline_queued" ? (
                    <>
                      <Radio className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                      Tersimpan Luring → Antre Radio
                    </>
                  ) : deliveryStatus === "sending" ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" aria-hidden="true" />
                      Mengirim paket terenkripsi...
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      Siap kirim · SIMULASI
                    </>
                  )}
                </span>
                <span className="font-mono text-[9px] text-slate-400">
                  {offlineSignalMode ? "VHF" : "HTTPS"}
                </span>
              </div>

              {/* Tombol Besar Kirim Laporan */}
              <button
                type="submit"
                data-testid="mobile-submit-report-btn"
                disabled={deliveryStatus === "sending"}
                className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-extrabold shadow-lg transition disabled:opacity-60 ${
                  offlineSignalMode
                    ? "bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 hover:from-amber-300 hover:to-amber-400"
                    : "bg-gradient-to-r from-[#10B981] to-[#06B6D4] text-slate-950 hover:from-[#34D399] hover:to-cyan-300 animate-mdis-glow"
                }`}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {offlineSignalMode
                  ? "Simpan Luring & Antre Radio"
                  : "Kirim Laporan ke Pusdalops MDMC"}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Home Bar Smartphone */}
      <div className="shrink-0 bg-[#050811] py-1.5 flex justify-center">
        <div className="h-1 w-24 rounded-full bg-slate-600/80" />
      </div>
    </div>
  );
}
