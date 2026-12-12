"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Feature, FeatureCollection, LineString, Polygon } from "geojson";
import {
  BellRing,
  CheckCircle2,
  Info,
  Layers,
  Radio,
  Scale,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from "lucide-react";
import { RadarCommandMap } from "@/components/radar/RadarCommandMap";
import { AnimatedCounter } from "@/components/animations/AnimatedCounter";
import {
  VOLUNTEER_FLOW_STEPS,
  deriveVolunteerFlowStage,
  getVolunteerExplainerCopy,
} from "@/lib/tour/volunteerFlow";
import {
  DEFAULT_QRD_ORIGINS_DIY,
  buildLogisticArcsGeoJson,
  type LogisticArcOrigin,
  type LogisticArcProperties,
} from "@/lib/map/logisticArcs";
import type { HazardType, IncidentRecord } from "@/lib/types/incident";
import { HAZARD_LABELS_ID } from "@/lib/radar/commandHelpers";
import {
  MOBILE_VOLUNTEER_PRESETS,
  MobileVolunteerPhone,
  type MobileReportPayload,
  type MobileScenarioPreset,
  type PhoneDeliveryStatus,
} from "./MobileVolunteerPhone";

export interface VolunteerCommandReaction {
  reportId: string;
  title: string;
  kalurahan: string;
  kapanewon: string;
  kabupaten: string;
  hazardType: HazardType;
  reporterUnit: string;
  summary: string;
  coordinates: [number, number];
  polygonGeoJson: Feature<Polygon>;
  affected: number;
  displaced: number;
  areaKm2: number;
  kalurahanCount: number;
  totalVolunteers: number;
  posyanCount: number;
  waterLitersPerDay: number;
  proposedClass: "C" | "B" | "A";
  internalLabel: string;
  officialStatus: null;
  radioAlertActive: boolean;
  radioChannel: string;
  qrdUnits: Array<LogisticArcOrigin & { distanceKm: number; estimatedMinutes: number }>;
  logisticArcs: FeatureCollection<LineString, LogisticArcProperties>;
}

interface FetchLikeResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}

type FetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }
) => Promise<FetchLikeResponse>;

function buildFallbackPolygon(
  coords: [number, number],
  areaKm2: number
): Feature<Polygon> {
  const radius = Math.max(0.014, Math.min(0.048, Math.sqrt(Math.max(1, areaKm2)) * 0.008));
  const ring: [number, number][] = [];
  for (let i = 0; i <= 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    ring.push([
      Number((coords[0] + Math.cos(a) * radius).toFixed(5)),
      Number((coords[1] + Math.sin(a) * radius * 0.85).toFixed(5)),
    ]);
  }
  return {
    type: "Feature",
    properties: { dataStatus: "SIMULASI" },
    geometry: { type: "Polygon", coordinates: [ring] },
  };
}

/**
 * Membangun reaksi komando deterministik di memori (juga digunakan sebagai fallback luring 100%).
 */
export function buildVolunteerCommandReaction(
  payload: MobileReportPayload & { reportId?: string }
): VolunteerCommandReaction {
  const affected = Math.max(50, Math.round(payload.affectedEstimate));
  const displaced = Math.max(0, Math.round(payload.displacedEstimate));
  const areaKm2 = Math.max(0.8, payload.areaKm2);
  const kalurahanCount = Math.max(1, payload.kalurahanCount ?? 5);
  const posyanCount = Math.max(1, Math.ceil(kalurahanCount / 2));
  const waterLitersPerDay = displaced * 15;
  const totalVolunteers = Math.max(
    18,
    Math.round(posyanCount * 16 + Math.sqrt(affected) * 0.68)
  );
  const proposedClass: "C" | "B" | "A" =
    affected >= 14000 ? "A" : affected >= 4200 ? "B" : "C";

  const qrdUnits = DEFAULT_QRD_ORIGINS_DIY.map((hub) => {
    const dLat = (hub.lat - payload.coordinates[1]) * 111;
    const dLng = (hub.lng - payload.coordinates[0]) * 109;
    const distKm = Math.max(0.6, Math.round(Math.hypot(dLat, dLng) * 10) / 10);
    return {
      ...hub,
      distanceKm: distKm,
      estimatedMinutes: Math.max(5, Math.round((distKm / 34) * 60 + 3)),
      kind:
        payload.offlineSignalMode && hub.kind === "posko"
          ? ("radio" as const)
          : hub.kind,
    };
  })
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 4);

  const logisticArcs = buildLogisticArcsGeoJson(payload.coordinates, qrdUnits);

  return {
    reportId: payload.reportId ?? `sim_mobile_${payload.presetId}`,
    title: `${payload.kalurahan}, ${payload.kabupaten}`,
    kalurahan: payload.kalurahan,
    kapanewon: payload.kapanewon,
    kabupaten: payload.kabupaten,
    hazardType: payload.hazardType,
    reporterUnit: payload.reporterUnit,
    summary: payload.summary,
    coordinates: payload.coordinates,
    polygonGeoJson: buildFallbackPolygon(payload.coordinates, areaKm2),
    affected,
    displaced,
    areaKm2,
    kalurahanCount,
    totalVolunteers,
    posyanCount,
    waterLitersPerDay,
    proposedClass,
    internalLabel: "Internal MDMC (usulan)",
    officialStatus: null,
    radioAlertActive: payload.offlineSignalMode,
    radioChannel: "VHF 145.500 MHz (ORARI/RAPI DIY · SIMULASI)",
    qrdUnits,
    logisticArcs,
  };
}

/**
 * Helper teruji (unit & UI) untuk mengirim laporan relawan simulasi ke POST /api/v1/field-reports
 * dan menyusun state reaksi panel kanan secara aman & tahan luring.
 */
export async function submitVolunteerSimulationReport(
  payload: MobileReportPayload,
  fetchFn: FetchLike = (url, init) => fetch(url, init)
): Promise<{
  ok: boolean;
  deliveryStatus: PhoneDeliveryStatus;
  reaction: VolunteerCommandReaction;
}> {
  const clientTempId = `n15-sim-${payload.presetId}-${payload.kalurahan.toLowerCase().replace(/\s+/g, "-")}-${payload.affectedEstimate}`;

  try {
    const res = await fetchFn("/api/v1/field-reports", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-mdis-role": "relawan_sleman",
      },
      body: JSON.stringify({
        ...payload,
        mode: "simulation",
        clientTempId,
      }),
    });

    if (res.ok) {
      const body = (await res.json()) as {
        ok?: boolean;
        report?: { id?: string };
        commandReaction?: VolunteerCommandReaction;
      };
      if (body.ok && body.commandReaction) {
        return {
          ok: true,
          deliveryStatus: payload.offlineSignalMode ? "offline_queued" : "sent",
          reaction: body.commandReaction,
        };
      }
    }
  } catch {
    // Fallback deterministik 100% luring tanpa error
  }

  return {
    ok: true,
    deliveryStatus: payload.offlineSignalMode ? "offline_queued" : "sent",
    reaction: buildVolunteerCommandReaction(payload),
  };
}

export interface VolunteerMobileSplitProps {
  initialPresetId?: MobileScenarioPreset["id"];
  simTimeLabel?: string;
  offlineSignalMode?: boolean;
  /** Digunakan saat tertanam di dalam Tur 20 Bab (Bab 6, 7, 20) */
  stepKey?: string;
  autoplay?: boolean;
  onStepSettled?: (info: {
    ok: boolean;
    fallbackCount: number;
    selector: string;
    stepKey: string;
  }) => void;
  /** Slot info bab ringkas opsional di atas HP saat tampil di dalam Player Tur */
  tourHeaderSlot?: React.ReactNode;
  /** Sinkronisasi Narasi Suara (V) saat tahap berpindah 1 -> 3 -> 5 (N16-3) */
  voiceEnabled?: boolean;
  onSpeakStageNarration?: (text: string) => void;
}

export function VolunteerMobileSplit({
  initialPresetId = "lahar_gendol",
  simTimeLabel = "08:15 WIB",
  offlineSignalMode: initialOffline = false,
  stepKey,
  autoplay = false,
  onStepSettled,
  tourHeaderSlot,
  voiceEnabled = false,
  onSpeakStageNarration,
}: VolunteerMobileSplitProps) {
  const [offlineSignalMode, setOfflineSignalMode] = useState<boolean>(initialOffline);
  const [deliveryStatus, setDeliveryStatus] = useState<PhoneDeliveryStatus>("idle");
  const [transmitting, setTransmitting] = useState<boolean>(false);
  const [reaction, setReaction] = useState<VolunteerCommandReaction | null>(null);
  const [verified, setVerified] = useState<boolean>(false);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [qrdDispatchSettled, setQrdDispatchSettled] = useState<boolean>(false);
  const [flySeq, setFlySeq] = useState<number>(0);

  const settledKeyRef = useRef<string | null>(null);
  const lastSpokenStageRef = useRef<number>(1);
  const userInteractedRef = useRef<boolean>(false);
  const qrdStageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (qrdStageTimerRef.current !== null) {
      clearTimeout(qrdStageTimerRef.current);
      qrdStageTimerRef.current = null;
    }
    setOfflineSignalMode(initialOffline);
    setDeliveryStatus("idle");
    setTransmitting(false);
    setReaction(null);
    setVerified(false);
    setQrdDispatchSettled(false);
    lastSpokenStageRef.current = 1;
    userInteractedRef.current = false;
  }, [initialPresetId, initialOffline, stepKey]);

  useEffect(() => {
    return () => {
      if (qrdStageTimerRef.current !== null) {
        clearTimeout(qrdStageTimerRef.current);
      }
    };
  }, []);

  const handleSubmitReport = useCallback(async (payload: MobileReportPayload) => {
    userInteractedRef.current = true;
    if (qrdStageTimerRef.current !== null) {
      clearTimeout(qrdStageTimerRef.current);
      qrdStageTimerRef.current = null;
    }
    setDeliveryStatus("sending");
    setTransmitting(true);
    setVerified(false);
    setQrdDispatchSettled(false);

    const result = await submitVolunteerSimulationReport(payload);
    setDeliveryStatus(result.deliveryStatus);
    setReaction(result.reaction);
    setFlySeq((s) => s + 1);

    window.setTimeout(() => {
      setTransmitting(false);
    }, 900);
  }, []);

  const handleCoordinatorVerify = useCallback(async () => {
    if (!reaction || verified || verifying) return;
    userInteractedRef.current = true;
    setVerifying(true);
    setQrdDispatchSettled(false);
    try {
      await fetch(`/api/v1/field/${encodeURIComponent(reaction.reportId)}/verify`, {
        method: "POST",
        headers: { "x-mdis-role": "koordinator_sleman" },
      });
    } catch {
      // Tetap lanjut verifikasi visual di mode simulasi luring
    } finally {
      setVerified(true);
      setVerifying(false);
      // Tampilkan Tahap 4 (Kalkulasi Otomatis) sejenak lalu lanjut halus ke Tahap 5 (Pengerahan QRD & Rute)
      if (qrdStageTimerRef.current !== null) {
        clearTimeout(qrdStageTimerRef.current);
      }
      qrdStageTimerRef.current = setTimeout(() => {
        setQrdDispatchSettled(true);
        qrdStageTimerRef.current = null;
      }, 550);
    }
  }, [reaction, verified, verifying]);

  // Saat berjalan di dalam Tur 20 Bab: laporkan settled deterministik (0 fallback)
  // dan saat autoplay aktif, jalankan kiriman otomatis + verifikasi koordinator.
  useEffect(() => {
    if (!stepKey || !onStepSettled) return;
    if (settledKeyRef.current === stepKey) return;

    const preset =
      MOBILE_VOLUNTEER_PRESETS.find((p) => p.id === initialPresetId) ??
      MOBILE_VOLUNTEER_PRESETS[0]!;

    if (autoplay) {
      const autoPayload: MobileReportPayload = {
        presetId: preset.id,
        kalurahan: preset.kalurahan,
        kapanewon: preset.kapanewon,
        kabupaten: preset.kabupaten,
        hazardType: preset.hazardType,
        reporterName: preset.reporterName,
        reporterUnit: preset.reporterUnit,
        summary: preset.summary,
        affectedEstimate: preset.affectedEstimate,
        displacedEstimate: preset.displacedEstimate,
        areaKm2: preset.areaKm2,
        kalurahanCount: preset.kalurahanCount,
        coordinates: preset.coordinates,
        severity: preset.severity,
        offlineSignalMode: initialOffline,
      };
      const immediateReaction = buildVolunteerCommandReaction(autoPayload);
      setDeliveryStatus(initialOffline ? "offline_queued" : "sent");
      setReaction(immediateReaction);
      setVerified(true);
      setQrdDispatchSettled(true);
      setFlySeq((s) => s + 1);
    }

    const timer = window.setTimeout(() => {
      if (settledKeyRef.current !== stepKey) {
        settledKeyRef.current = stepKey;
        onStepSettled({
          ok: true,
          fallbackCount: 0,
          selector: '[data-testid="volunteer-mobile-split"]',
          stepKey,
        });
      }
    }, 60);

    return () => window.clearTimeout(timer);
  }, [stepKey, autoplay, initialPresetId, initialOffline, onStepSettled]);

  const mapIncidents = useMemo<IncidentRecord[]>(() => {
    if (!reaction) return [];
    return [
      {
        id: reaction.reportId,
        mode: "simulation",
        regionScope: "DIY",
        title: `${HAZARD_LABELS_ID[reaction.hazardType]} — Kal. ${reaction.kalurahan}`,
        hazard: reaction.hazardType,
        severity: reaction.affected >= 4000 ? "awas" : "siaga",
        officialStatus: null,
        sourceType: "RELAWAN",
        sourceName: reaction.reporterUnit,
        verificationStatus: verified ? "TERVERIFIKASI" : "PERLU_VERIFIKASI",
        occurredAt: "2026-12-07T08:15:00+07:00",
        coordinates: reaction.coordinates,
        polygonGeoJson: reaction.polygonGeoJson,
        kabupatenCodes: ["3404"],
        kabupatenNames: [reaction.kabupaten],
        kalurahanNames: [reaction.kalurahan],
        kalurahanCount: reaction.kalurahanCount,
        areaKm2: reaction.areaKm2,
        corridorKm: 4.2,
        affected: reaction.affected,
        affectedLow: Math.round(reaction.affected * 0.8),
        affectedHigh: Math.round(reaction.affected * 1.2),
        displaced: reaction.displaced,
        vulnerable: {
          lansia: Math.round(reaction.displaced * 0.14),
          balita: Math.round(reaction.displaced * 0.12),
          ibuHamil: Math.round(reaction.displaced * 0.04),
          disabilitas: Math.round(reaction.displaced * 0.03),
        },
        summary: reaction.summary,
      },
    ];
  }, [reaction, verified]);

  const flyToTarget = useMemo(() => {
    if (!reaction || flySeq === 0) return null;
    return {
      lng: reaction.coordinates[0],
      lat: reaction.coordinates[1],
      zoom: 11.4,
      seq: flySeq,
    };
  }, [reaction, flySeq]);

  const activePresetInfo = useMemo(
    () =>
      MOBILE_VOLUNTEER_PRESETS.find((p) => p.id === initialPresetId) ??
      MOBILE_VOLUNTEER_PRESETS[0]!,
    [initialPresetId]
  );

  const activeFlowStage = deriveVolunteerFlowStage({
    deliveryStatus,
    transmitting,
    hasReaction: reaction !== null,
    verified,
    qrdArcCount: reaction?.logisticArcs.features.length ?? 0,
    qrdDispatchSettled,
  });

  const explainerCopy = useMemo(
    () =>
      getVolunteerExplainerCopy(activeFlowStage, {
        reporterUnit: reaction?.reporterUnit ?? activePresetInfo.reporterUnit,
        kalurahan: reaction?.kalurahan ?? activePresetInfo.kalurahan,
        offlineSignalMode,
        proposedClass: reaction?.proposedClass,
        qrdCount: reaction?.logisticArcs.features.length,
      }),
    [activeFlowStage, reaction, activePresetInfo, offlineSignalMode]
  );

  // Sinkronisasi Narasi Suara (V): bacakan penjelasan singkat saat pengguna memajukan tahap ke 3 atau 5
  useEffect(() => {
    if (!userInteractedRef.current || !voiceEnabled || !onSpeakStageNarration) {
      return;
    }
    if (
      (activeFlowStage === 3 || activeFlowStage === 5) &&
      lastSpokenStageRef.current !== activeFlowStage
    ) {
      lastSpokenStageRef.current = activeFlowStage;
      onSpeakStageNarration(explainerCopy.voiceNarration);
    }
  }, [activeFlowStage, voiceEnabled, onSpeakStageNarration, explainerCopy.voiceNarration]);

  return (
    <div
      data-testid="volunteer-mobile-split"
      className="flex h-full min-h-0 w-full flex-col gap-1.5 overflow-hidden bg-[#060A13] p-2 text-slate-100"
    >
      {/* HEADER STEPPER ALUR 5 TAHAP (End-to-End Flow Bar, N16-3) */}
      <div
        data-testid="volunteer-flow-stepper"
        data-active-stage={activeFlowStage}
        role="list"
        aria-label="Alur 5 tahap Simulasi HP Relawan hingga QRD"
        className="shrink-0 grid grid-cols-5 gap-1 rounded-xl border border-slate-800/90 bg-[#0B1222]/95 px-2 py-1.5"
      >
        {VOLUNTEER_FLOW_STEPS.map((st) => {
          const isDone = activeFlowStage > st.step || (st.step === 5 && activeFlowStage === 5);
          const isActive = activeFlowStage === st.step;
          const stepState = isActive ? "active" : isDone ? "done" : "pending";
          return (
            <div
              key={st.step}
              role="listitem"
              data-testid={`volunteer-flow-step-${st.step}`}
              data-step-state={stepState}
              title={`${st.fullTitle}: ${st.description}`}
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] transition-all duration-300 ease-out ${
                isActive
                  ? "border-cyan-400/80 bg-cyan-500/20 text-white shadow-[0_0_12px_rgba(6,182,212,0.28)]"
                  : isDone
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                    : "border-slate-800 bg-slate-900/60 text-slate-400"
              }`}
            >
              <span
                className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[9.5px] font-black transition-colors duration-300 ${
                  isActive
                    ? "bg-cyan-400 text-slate-950"
                    : isDone
                      ? "bg-emerald-400 text-slate-950"
                      : "bg-slate-800 text-slate-400"
                }`}
              >
                {st.step}
              </span>
              <span className="truncate font-bold leading-tight">
                {st.shortTitle}
              </span>
            </div>
          );
        })}
      </div>

      {/* KARTU PENJELASAN KONTEKSTUAL (Live System Explainer — Berubah Dinamis Mengikuti Tahap Aktif) */}
      <div
        data-testid="volunteer-live-explainer"
        data-stage={activeFlowStage}
        className={`shrink-0 flex items-center justify-between gap-2.5 rounded-xl border px-3 py-1.5 text-[10.5px] transition-all duration-300 ease-out ${
          activeFlowStage >= 4
            ? "border-emerald-400/50 bg-emerald-950/45 text-emerald-100"
            : activeFlowStage === 3
              ? "border-amber-400/60 bg-amber-950/45 text-amber-100"
              : "border-cyan-500/40 bg-[#0D1629]/95 text-slate-200"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="shrink-0 inline-flex items-center gap-1 rounded-md border border-cyan-400/40 bg-cyan-500/15 px-1.5 py-0.5 text-[9.5px] font-extrabold text-cyan-200">
            {activeFlowStage >= 4 ? (
              <Sparkles className="h-3 w-3 text-emerald-300" aria-hidden="true" />
            ) : (
              <Info className="h-3 w-3 text-cyan-300" aria-hidden="true" />
            )}
            {explainerCopy.badge}
          </span>
          <p className="min-w-0 leading-snug line-clamp-1 xl:line-clamp-2">
            <strong className="text-white mr-1">Tahap {activeFlowStage}/5:</strong>
            {explainerCopy.body}
          </p>
        </div>
        <span className="hidden md:inline-flex shrink-0 rounded bg-slate-900/90 border border-slate-700 px-2 py-0.5 font-mono text-[9.5px] font-bold text-emerald-300">
          {VOLUNTEER_FLOW_STEPS[activeFlowStage - 1]?.shortTitle}
        </span>
      </div>

      {/* GRID SPLIT-SCREEN 38% HP RELAWAN (KIRI) <-> 62% SISTEM UTAMA MDIS (KANAN) */}
      <div className="relative grid flex-1 min-h-0 w-full grid-cols-1 gap-2.5 overflow-hidden lg:grid-cols-[38%_62%]">
      {/* SISI KIRI (38%): Mockup Smartphone Relawan Lapangan */}
      <div className="flex h-full min-h-0 flex-col gap-1.5 overflow-hidden">
        {tourHeaderSlot}
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <MobileVolunteerPhone
            initialPresetId={initialPresetId}
            simTimeLabel={simTimeLabel}
            offlineSignalMode={offlineSignalMode}
            deliveryStatus={deliveryStatus}
            onSubmitReport={(payload) => void handleSubmitReport(payload)}
            onToggleOfflineMode={() => setOfflineSignalMode((v) => !v)}
            compact
          />
        </div>
      </div>

      {/* JEMBATAN TRANSMISI SINYAL ANIMASI (Tengah Kiri -> Kanan) */}
      <div
        data-testid="split-transmission-bridge"
        data-active={transmitting || reaction !== null ? "true" : "false"}
        aria-hidden="true"
        className="pointer-events-none hidden lg:flex absolute left-[38%] top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center"
      >
        <div
          className={`flex items-center gap-1 rounded-full border px-2 py-1 text-[9px] font-extrabold tracking-wider shadow-xl backdrop-blur-md transition-all ${
            transmitting
              ? "border-cyan-300 bg-cyan-500/30 text-cyan-100 scale-110"
              : reaction
                ? "border-emerald-400/60 bg-emerald-950/90 text-emerald-200"
                : "border-slate-700 bg-slate-950/90 text-slate-400"
          }`}
        >
          <svg width="36" height="14" viewBox="0 0 36 14">
            <line
              x1="2"
              y1="7"
              x2="32"
              y2="7"
              stroke={transmitting ? "#22D3EE" : reaction ? "#10B981" : "#475569"}
              strokeWidth="2.4"
              strokeDasharray="4 3"
              className={transmitting || reaction ? "animate-mdis-dash" : undefined}
            />
            <polygon
              points="30,3 36,7 30,11"
              fill={transmitting ? "#22D3EE" : reaction ? "#10B981" : "#475569"}
            />
          </svg>
          <span>{transmitting ? "TX LIVE" : reaction ? "SYNC ✓" : "IDLE"}</span>
        </div>
      </div>

      {/* SISI KANAN (62%): Sistem Utama MDIS (Reaksi Real-Time 4 Langkah) */}
      <section
        data-testid="split-command-panel"
        aria-label="Sistem Utama MDIS — Reaksi Real-Time Pusdalops"
        className="flex h-full min-h-0 flex-col gap-2 overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0B1222]/95 p-2.5 shadow-2xl"
      >
        {/* Header Sistem Utama + Pemisahan Status Resmi vs Internal MDMC */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-xs font-extrabold text-white">
                  Sistem Utama MDIS — Pusdalops Command Center
                </h2>
                <span className="rounded bg-amber-400 px-1.5 py-0.2 text-[9px] font-extrabold text-slate-950">
                  SIMULASI
                </span>
              </div>
              <p className="text-[10px] text-slate-400">
                Internal MDMC (usulan) · Status Resmi Pemerintah: Kosong (kolom terpisah)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[10px]">
            <span
              data-testid="split-reaction-stage"
              className={`rounded-full border px-2 py-0.5 font-bold ${
                verified
                  ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                  : reaction
                    ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                    : "border-slate-700 bg-slate-900 text-slate-400"
              }`}
            >
              {verified
                ? "4/4 Terverifikasi · QRD Arc Aktif"
                : reaction
                  ? "2/4 Menunggu Verifikasi Koordinator"
                  : "Menunggu Kiriman dari HP Relawan"}
            </span>
          </div>
        </div>

        {/* Langkah 1: Notifikasi Pusdalops Masuk + Tombol 1-Klik Verifikasi Koordinator */}
        {reaction ? (
          <div
            data-testid="split-pusdalops-notification"
            className={`shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs animate-mdis-fade-up ${
              verified
                ? "border-emerald-500/50 bg-emerald-950/55 text-emerald-100"
                : "border-amber-400/60 bg-amber-950/50 text-amber-100"
            }`}
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              {verified ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              ) : (
                <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-amber-400 animate-bounce" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <div className="font-bold text-white leading-tight">
                  {verified
                    ? `Terverifikasi Koordinator — ${HAZARD_LABELS_ID[reaction.hazardType]} Kal. ${reaction.kalurahan}`
                    : `Laporan Baru dari ${reaction.reporterUnit} — Menunggu Verifikasi Koordinator`}
                </div>
                <div className="text-[10px] text-slate-300 truncate">
                  {reaction.summary}
                </div>
              </div>
            </div>

            {!verified ? (
              <button
                type="button"
                data-testid="split-verify-coordinator-btn"
                disabled={verifying}
                onClick={() => void handleCoordinatorVerify()}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-emerald-400 px-2.5 py-1 text-[10.5px] font-extrabold text-slate-950 hover:bg-emerald-300 transition disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {verifying ? "Memverifikasi..." : "Verifikasi Koordinator"}
              </button>
            ) : (
              <span
                data-testid="split-verified-badge"
                className="shrink-0 rounded-md bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-slate-950"
              >
                TERVERIFIKASI ✓
              </span>
            )}
          </div>
        ) : (
          <div
            data-testid="split-awaiting-banner"
            className="shrink-0 flex items-center justify-between gap-2 rounded-xl border border-dashed border-cyan-500/40 bg-cyan-950/25 px-3 py-2 text-[11px] text-cyan-200"
          >
            <span>
              Tekan tombol <strong>&ldquo;Kirim Laporan ke Pusdalops MDMC&rdquo;</strong> di HP Relawan kiri untuk melihat reaksi berantai di Peta, Dampak, Kebutuhan, Kelas, &amp; Arc QRD.
            </span>
          </div>
        )}

        {/* Langkah 2: Peta Command Center Dark Mode + Beacon + Arc Logistik QRD */}
        <div className="relative flex-1 min-h-[140px] overflow-hidden rounded-xl border border-slate-700/80">
          <RadarCommandMap
            mode="simulation"
            defaultBasemapMode="dark"
            incidents={mapIncidents}
            selectedIncidentId={reaction?.reportId ?? null}
            qrdRouteGeoJson={reaction?.logisticArcs ?? null}
            simClockHhmm={simTimeLabel.replace(" WIB", "")}
            heightClassName="h-full"
            showFloatingControls={false}
            showLegend={false}
            showWindDefault={false}
            showRadarDefault={false}
            flyToTarget={flyToTarget}
          />

          {/* Overlay Radio Darurat saat Sinyal Putus */}
          {reaction?.radioAlertActive && (
            <div
              data-testid="split-radio-banner"
              className="absolute left-2.5 top-2.5 z-10 inline-flex items-center gap-1.5 rounded-lg border border-amber-400/70 bg-slate-950/90 px-2.5 py-1 text-[10px] font-bold text-amber-200 shadow-lg backdrop-blur"
            >
              <Radio className="h-3.5 w-3.5 text-rose-400 animate-pulse" aria-hidden="true" />
              Mode Sinyal Putus · Naskah Radio {reaction.radioChannel}
            </div>
          )}

          {reaction && (
            <div
              data-testid="split-arcs-active-badge"
              className="absolute right-2.5 top-2.5 z-10 inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/50 bg-slate-950/90 px-2.5 py-1 text-[10px] font-bold text-cyan-200 shadow-lg backdrop-blur"
            >
              <Zap className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              {reaction.logisticArcs.features.length} Arc Jalur QRD &amp; Logistik Aktif
            </div>
          )}
        </div>

        {/* Langkah 3: Kartu Kalkulasi Otomatis (Animated Counters: Dampak · Kebutuhan · Kelas) */}
        <div className="shrink-0 grid grid-cols-3 gap-2">
          <div
            data-testid="split-metric-impact"
            className="rounded-xl border border-rose-500/30 bg-[#131C31] p-2"
          >
            <div className="flex items-center gap-1 text-[9.5px] font-bold uppercase text-rose-300">
              <Layers className="h-3 w-3" aria-hidden="true" />
              Dampak (SIMULASI)
            </div>
            <div className="mt-0.5 text-base font-extrabold text-white">
              <AnimatedCounter
                value={reaction?.affected ?? 0}
                suffix=" jiwa"
                testId="split-counter-affected"
              />
            </div>
            <div className="text-[10px] text-slate-400">
              Pengungsi:{" "}
              <AnimatedCounter
                value={reaction?.displaced ?? 0}
                className="font-semibold text-slate-200"
              />{" "}
              · {reaction ? `${reaction.areaKm2} km²` : "—"}
            </div>
          </div>

          <div
            data-testid="split-metric-needs"
            className="rounded-xl border border-cyan-500/30 bg-[#131C31] p-2"
          >
            <div className="flex items-center gap-1 text-[9.5px] font-bold uppercase text-cyan-300">
              <Users className="h-3 w-3" aria-hidden="true" />
              Kebutuhan &amp; SPM
            </div>
            <div className="mt-0.5 text-base font-extrabold text-cyan-200">
              <AnimatedCounter
                value={reaction?.totalVolunteers ?? 0}
                suffix=" relawan"
                testId="split-counter-volunteers"
              />
            </div>
            <div className="text-[10px] text-slate-400">
              {reaction
                ? `${reaction.posyanCount} Posyan · ${reaction.waterLitersPerDay.toLocaleString("id-ID")} L/hr`
                : "Menunggu laporan"}
            </div>
          </div>

          <div
            data-testid="split-metric-class"
            className="rounded-xl border border-amber-400/40 bg-[#131C31] p-2"
          >
            <div className="flex items-center gap-1 text-[9.5px] font-bold uppercase text-amber-300">
              <Scale className="h-3 w-3" aria-hidden="true" />
              Usulan Kelas MDMC
            </div>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span
                data-testid="split-proposed-class"
                className="rounded kelas-respons-badge-dark px-2 py-0.5 text-xs"
              >
                {reaction ? `KELAS ${reaction.proposedClass}` : "PANTAU"}
              </span>
            </div>
            <div className="mt-0.5 text-[9.5px] text-amber-200/90 truncate">
              Internal MDMC (usulan) · Resmi: Kosong
            </div>
          </div>
        </div>

        {/* Langkah 4: Strip Pengerahan QRD & Jalur Logistik Terdekat */}
        <div
          data-testid="split-qrd-units-strip"
          className="shrink-0 grid grid-cols-2 gap-1.5 sm:grid-cols-4"
        >
          {(reaction?.qrdUnits ?? DEFAULT_QRD_ORIGINS_DIY.slice(0, 4)).map(
            (unit, idx) => {
              const dist = "distanceKm" in unit ? unit.distanceKm : undefined;
              const eta =
                "estimatedMinutes" in unit ? unit.estimatedMinutes : undefined;
              return (
                <div
                  key={unit.unitId}
                  className={`rounded-lg border px-2 py-1 text-[10px] transition ${
                    reaction
                      ? "border-cyan-500/40 bg-cyan-950/35 text-slate-100"
                      : "border-slate-800 bg-slate-900/50 text-slate-400"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-bold">
                    <span className="truncate text-white">
                      {idx + 1}. {unit.name.split("/")[0]?.trim()}
                    </span>
                  </div>
                  <div className="font-mono text-[9.5px] text-cyan-300">
                    {reaction && dist && eta
                      ? `${dist} km · ETA ${eta} mnt`
                      : "Siaga QRD"}
                  </div>
                </div>
              );
            }
          )}
        </div>
      </section>
      </div>
    </div>
  );
}
