"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  FileDown,
  HelpCircle,
  MapPin,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Wifi,
  WifiOff,
  XCircle,
  Zap,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { useAppMode } from "@/contexts/AppModeContext";
import { DasarAturan } from "@/components/DasarAturan";
import type { HazardType } from "@/lib/engines/impact";
import {
  HAZARD_PRESETS,
  HAZARD_PRESET_LIST,
} from "@/lib/engines/hazardPresets";
import type { IncidentRecord } from "@/lib/types/incident";
import { HAZARD_LABELS_ID } from "@/lib/radar/commandHelpers";
import type {
  IssuedSuratTugasSummary,
  QrdCandidateUnit,
  QrdCommsStatus,
  QrdDispatchDto,
  QrdPlanResult,
  QrdScenarioKey,
  QrdScenarioPreset,
} from "@/lib/engines/qrd";

interface QrdApiResponse {
  ok: boolean;
  elapsedMs: number;
  presets: QrdScenarioPreset[];
  plan: QrdPlanResult;
  dispatches: QrdDispatchDto[];
  error?: string;
}

interface QrdCustomTarget {
  incidentId?: string;
  mode: "live" | "simulation";
  hazardType: HazardType;
  targetLabel: string;
  targetLat: number;
  targetLng: number;
  provinceName?: string;
  regionScope?: "DIY" | "NASIONAL";
  sourceType?: string;
  sourceName?: string;
  officialStatus?: string | null;
}

const VALID_HAZARDS: ReadonlyArray<HazardType> = [
  "banjir",
  "banjir_bandang",
  "lahar_dingin",
  "longsor",
  "gempa",
  "tsunami",
  "likuifaksi",
  "erupsi",
  "cuaca_ekstrem",
  "gelombang_ekstrem",
  "kekeringan",
  "karhutla",
];

function isValidHazard(raw: string | null): raw is HazardType {
  return Boolean(raw && (VALID_HAZARDS as readonly string[]).includes(raw));
}

function isValidPresetScenario(
  raw: string | null
): raw is "lahar_sleman" | "banjir_bantul" | "gempa_bantul" {
  return (
    raw === "lahar_sleman" || raw === "banjir_bantul" || raw === "gempa_bantul"
  );
}

function incidentToCustomTarget(inc: IncidentRecord): QrdCustomTarget {
  return {
    incidentId: inc.id,
    mode: inc.mode,
    hazardType: inc.hazard,
    targetLabel: inc.title,
    targetLat: inc.coordinates[1],
    targetLng: inc.coordinates[0],
    provinceName: inc.provinceName,
    regionScope: inc.regionScope,
    sourceType: inc.sourceType,
    sourceName: inc.sourceName,
    officialStatus: inc.officialStatus,
  };
}

const CATEGORY_BADGE_CLASS: Record<string, string> = {
  mdmc: "bg-emerald-100 text-emerald-900 border-emerald-300",
  rs_pku: "bg-red-100 text-red-900 border-red-300",
  aum: "bg-blue-100 text-blue-900 border-blue-300",
  ortom: "bg-purple-100 text-purple-900 border-purple-300",
};

export function QrdPanel() {
  const { activeRole, apiFetch, isTourStage } = useMdis();
  const { isLive, modeHydrated } = useAppMode();
  const searchParams = useSearchParams();

  const urlScenario = searchParams.get("scenario");
  const urlComms = searchParams.get("comms");
  const urlIncidentId = searchParams.get("incident");
  const urlModeParam = searchParams.get("mode");
  const urlHazard = searchParams.get("hazard");
  const urlLatRaw = searchParams.get("lat");
  const urlLngRaw = searchParams.get("lng");
  const urlLabel = searchParams.get("label");
  const urlProvince = searchParams.get("province")?.trim() || undefined;
  const urlRegionScopeRaw = searchParams.get("regionScope")?.trim().toUpperCase();
  const urlRegionScope: "DIY" | "NASIONAL" | undefined =
    urlRegionScopeRaw === "DIY" || urlRegionScopeRaw === "NASIONAL"
      ? urlRegionScopeRaw
      : undefined;

  const parsedUrlLat = urlLatRaw !== null ? Number(urlLatRaw) : NaN;
  const parsedUrlLng = urlLngRaw !== null ? Number(urlLngRaw) : NaN;
  const hasUrlCoords =
    Number.isFinite(parsedUrlLat) && Number.isFinite(parsedUrlLng);

  const isEffectiveLive =
    !isTourStage &&
    !isValidPresetScenario(urlScenario) &&
    (urlModeParam === "live" ||
      (isLive &&
        urlModeParam !== "simulation" &&
        !urlIncidentId?.startsWith("sim_")));

  const [scenarioKey, setScenarioKey] = useState<QrdScenarioKey>(() => {
    if (isValidPresetScenario(urlScenario)) return urlScenario;
    if (isValidHazard(urlHazard) || urlIncidentId) return "custom";
    return "lahar_sleman";
  });

  const [customTarget, setCustomTarget] = useState<QrdCustomTarget | null>(() => {
    if (isValidPresetScenario(urlScenario)) return null;
    if (isValidHazard(urlHazard)) {
      const preset = HAZARD_PRESETS[urlHazard];
      return {
        incidentId: urlIncidentId ?? undefined,
        mode: urlModeParam === "live" ? "live" : "simulation",
        hazardType: urlHazard,
        targetLabel: urlLabel?.trim() || preset.scenarioName,
        targetLat: hasUrlCoords ? parsedUrlLat : preset.coordinates[1],
        targetLng: hasUrlCoords ? parsedUrlLng : preset.coordinates[0],
        provinceName: urlProvince,
        regionScope: urlRegionScope,
      };
    }
    return null;
  });

  const [liveIncidents, setLiveIncidents] = useState<IncidentRecord[]>([]);
  const [loadingLiveList, setLoadingLiveList] = useState(false);
  const [targetReady, setTargetReady] = useState<boolean>(() =>
    Boolean(isTourStage || isValidPresetScenario(urlScenario))
  );
  const userSelectedTargetRef = useRef(false);

  const [commsStatus, setCommsStatus] = useState<QrdCommsStatus>(() =>
    urlComms === "sinyal_putus" || urlComms === "normal"
      ? urlComms
      : urlScenario === "gempa_bantul"
        ? "sinyal_putus"
        : "normal"
  );
  const [data, setData] = useState<QrdApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inspectedUnitId, setInspectedUnitId] = useState<string | null>(null);
  const [checkedUnitIds, setCheckedUnitIds] = useState<string[]>([]);
  const [showAllCandidates, setShowAllCandidates] = useState(false);
  const [copiedRadio, setCopiedRadio] = useState(false);

  const [dispatchBusy, setDispatchBusy] = useState(false);
  const [dispatchFeedback, setDispatchFeedback] = useState<{
    ok: boolean;
    status: number;
    message: string;
    issuedSuratTugas?: IssuedSuratTugasSummary[];
  } | null>(null);

  // Sinkronkan target awal QRD sesuai mode aktif (Live vs Simulasi) dan parameter URL
  useEffect(() => {
    if (isTourStage || isValidPresetScenario(urlScenario)) {
      setLiveIncidents([]);
      setCustomTarget(null);
      setScenarioKey(
        isValidPresetScenario(urlScenario) ? urlScenario : "lahar_sleman"
      );
      setTargetReady(true);
      return;
    }

    if (!modeHydrated) {
      return;
    }

    let cancelled = false;
    userSelectedTargetRef.current = false;

    if (isEffectiveLive) {
      setLoadingLiveList(true);
      fetch("/api/v1/live/incidents", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { ok?: boolean; incidents?: IncidentRecord[] } | null) => {
          if (cancelled) return;
          const list =
            body?.ok && Array.isArray(body.incidents) ? body.incidents : [];
          setLiveIncidents(list);
          if (userSelectedTargetRef.current) return;

          if (urlIncidentId) {
            const matched = list.find((inc) => inc.id === urlIncidentId);
            if (matched) {
              setScenarioKey("custom");
              setCustomTarget(incidentToCustomTarget(matched));
              setTargetReady(true);
              return;
            }
          }

          if (isValidHazard(urlHazard) && hasUrlCoords) {
            const preset = HAZARD_PRESETS[urlHazard];
            setScenarioKey("custom");
            setCustomTarget({
              incidentId: urlIncidentId ?? undefined,
              mode: "live",
              hazardType: urlHazard,
              targetLabel: urlLabel?.trim() || preset.scenarioName,
              targetLat: parsedUrlLat,
              targetLng: parsedUrlLng,
              provinceName: urlProvince,
              regionScope: urlRegionScope,
              sourceType: "LIVE",
            });
            setTargetReady(true);
            return;
          }

          if (list.length > 0) {
            setScenarioKey("custom");
            setCustomTarget(incidentToCustomTarget(list[0]));
            setTargetReady(true);
            return;
          }

          const fallback = HAZARD_PRESETS.banjir;
          setScenarioKey("custom");
          setCustomTarget({
            mode: "live",
            hazardType: "banjir",
            targetLabel: fallback.scenarioName,
            targetLat: fallback.coordinates[1],
            targetLng: fallback.coordinates[0],
            sourceType: "LIVE",
          });
          setTargetReady(true);
        })
        .catch(() => {
          if (cancelled || userSelectedTargetRef.current) return;
          const hz = isValidHazard(urlHazard) ? urlHazard : "banjir";
          const preset = HAZARD_PRESETS[hz];
          setScenarioKey("custom");
          setCustomTarget({
            incidentId: urlIncidentId ?? undefined,
            mode: "live",
            hazardType: hz,
            targetLabel: urlLabel?.trim() || preset.scenarioName,
            targetLat: hasUrlCoords ? parsedUrlLat : preset.coordinates[1],
            targetLng: hasUrlCoords ? parsedUrlLng : preset.coordinates[0],
            sourceType: "LIVE",
          });
          setTargetReady(true);
        })
        .finally(() => {
          if (!cancelled) setLoadingLiveList(false);
        });

      return () => {
        cancelled = true;
      };
    }

    // Mode Simulasi — isolasi penuh tanpa memanggil API Live
    setLiveIncidents([]);

    if (isValidHazard(urlHazard) && hasUrlCoords) {
      const preset = HAZARD_PRESETS[urlHazard];
      setScenarioKey("custom");
      setCustomTarget({
        incidentId: urlIncidentId ?? undefined,
        mode: "simulation",
        hazardType: urlHazard,
        targetLabel: urlLabel?.trim() || preset.scenarioName,
        targetLat: parsedUrlLat,
        targetLng: parsedUrlLng,
        sourceType: "SIMULASI",
      });
      setTargetReady(true);
      return;
    }

    if (urlIncidentId) {
      fetch("/api/v1/sim/incidents", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { ok?: boolean; incidents?: IncidentRecord[] } | null) => {
          if (cancelled || userSelectedTargetRef.current) return;
          const list =
            body?.ok && Array.isArray(body.incidents) ? body.incidents : [];
          const matched = list.find((inc) => inc.id === urlIncidentId);
          if (matched) {
            setScenarioKey("custom");
            setCustomTarget(incidentToCustomTarget(matched));
          } else if (isValidHazard(urlHazard)) {
            const preset = HAZARD_PRESETS[urlHazard];
            setScenarioKey("custom");
            setCustomTarget({
              mode: "simulation",
              hazardType: urlHazard,
              targetLabel: urlLabel?.trim() || preset.scenarioName,
              targetLat: preset.coordinates[1],
              targetLng: preset.coordinates[0],
              sourceType: "SIMULASI",
            });
          } else {
            setCustomTarget(null);
            setScenarioKey("lahar_sleman");
          }
          setTargetReady(true);
        })
        .catch(() => {
          if (!cancelled) {
            setCustomTarget(null);
            setScenarioKey("lahar_sleman");
            setTargetReady(true);
          }
        });
      return () => {
        cancelled = true;
      };
    }

    if (isValidHazard(urlHazard)) {
      const preset = HAZARD_PRESETS[urlHazard];
      setScenarioKey("custom");
      setCustomTarget({
        mode: "simulation",
        hazardType: urlHazard,
        targetLabel: urlLabel?.trim() || preset.scenarioName,
        targetLat: preset.coordinates[1],
        targetLng: preset.coordinates[0],
        sourceType: "SIMULASI",
      });
      setTargetReady(true);
      return;
    }

    setCustomTarget(null);
    setScenarioKey("lahar_sleman");
    setTargetReady(true);
    return () => {
      cancelled = true;
    };
  }, [
    isTourStage,
    modeHydrated,
    isEffectiveLive,
    urlScenario,
    urlIncidentId,
    urlHazard,
    hasUrlCoords,
    parsedUrlLat,
    parsedUrlLng,
    urlLabel,
  ]);

  const loadQrd = useCallback(
    async (
      nextScenario: QrdScenarioKey,
      nextComms: QrdCommsStatus,
      nextCustom: QrdCustomTarget | null
    ) => {
      setLoading(true);
      setError(null);
      try {
        let res: Response;
        if (nextScenario === "custom" && nextCustom) {
          res = await fetch("/api/v1/qrd", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              scenarioKey: "custom",
              hazardType: nextCustom.hazardType,
              targetLabel: nextCustom.targetLabel,
              targetLat: nextCustom.targetLat,
              targetLng: nextCustom.targetLng,
              provinceName: nextCustom.provinceName,
              regionScope: nextCustom.regionScope,
              commsStatus: nextComms,
            }),
          });
        } else {
          const qs = new URLSearchParams({
            scenario: nextScenario === "custom" ? "lahar_sleman" : nextScenario,
            comms: nextComms,
          });
          res = await fetch(`/api/v1/qrd?${qs.toString()}`, {
            cache: "no-store",
          });
        }

        const body = (await res.json()) as QrdApiResponse;
        if (!res.ok || !body.ok) {
          setError(body.error ?? "Gagal menghitung rekomendasi QRD.");
          return;
        }
        setData(body);
        const topIds = body.plan.selectedUnits.map((u) => u.unitId);
        setCheckedUnitIds(topIds);
        setInspectedUnitId((prev) =>
          prev && body.plan.allCandidates.some((c) => c.unitId === prev)
            ? prev
            : (topIds[0] ?? null)
        );
      } catch {
        setError("Gagal terhubung ke mesin QRD lokal.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!targetReady) return;
    void loadQrd(scenarioKey, commsStatus, customTarget);
  }, [targetReady, loadQrd, scenarioKey, commsStatus, customTarget]);

  const handleSelectPreset = (preset: QrdScenarioPreset) => {
    userSelectedTargetRef.current = true;
    setCustomTarget(null);
    setScenarioKey(preset.key);
    setCommsStatus(preset.defaultCommsStatus);
    setDispatchFeedback(null);
  };

  const handleSelectHazardPreset = (hazard: HazardType) => {
    userSelectedTargetRef.current = true;
    const preset = HAZARD_PRESETS[hazard];
    setScenarioKey("custom");
    setCustomTarget({
      incidentId: preset.id,
      mode: "simulation",
      hazardType: hazard,
      targetLabel: preset.scenarioName,
      targetLat: preset.coordinates[1],
      targetLng: preset.coordinates[0],
      sourceType: "SIMULASI",
    });
    setDispatchFeedback(null);
  };

  const handleSelectLiveIncident = (inc: IncidentRecord) => {
    userSelectedTargetRef.current = true;
    setScenarioKey("custom");
    setCustomTarget(incidentToCustomTarget(inc));
    setDispatchFeedback(null);
  };

  const refreshLiveIncidents = useCallback(async () => {
    setLoadingLiveList(true);
    try {
      const res = await fetch("/api/v1/live/incidents", { cache: "no-store" });
      const body = (await res.json()) as {
        ok?: boolean;
        incidents?: IncidentRecord[];
      };
      if (body.ok && Array.isArray(body.incidents)) {
        setLiveIncidents(body.incidents);
      }
    } catch {
      // Tetap aman saat luring
    } finally {
      setLoadingLiveList(false);
    }
  }, []);

  const toggleCheckedUnit = (unitId: string) => {
    setCheckedUnitIds((prev) =>
      prev.includes(unitId) ? prev.filter((id) => id !== unitId) : [...prev, unitId]
    );
  };

  const handleApproveDispatch = async () => {
    if (!data) return;
    setDispatchBusy(true);
    setDispatchFeedback(null);
    try {
      const res = await apiFetch("/api/v1/qrd/dispatch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          scenarioKey,
          commsStatus,
          ...(scenarioKey === "custom" && customTarget
            ? {
                hazardType: customTarget.hazardType,
                targetLabel: customTarget.targetLabel,
                targetLat: customTarget.targetLat,
                targetLng: customTarget.targetLng,
                provinceName: customTarget.provinceName,
                regionScope: customTarget.regionScope,
              }
            : {}),
          unitIds:
            checkedUnitIds.length > 0
              ? checkedUnitIds
              : data.plan.selectedUnits.map((u) => u.unitId),
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        issuedSuratTugas?: IssuedSuratTugasSummary[];
      };
      if (res.ok && body.ok) {
        setDispatchFeedback({
          ok: true,
          status: res.status,
          message: `Pengerahan QRD disetujui (${checkedUnitIds.length} unit). ${body.issuedSuratTugas?.length ?? 0} draf Surat Tugas relawan diterbitkan.`,
          issuedSuratTugas: body.issuedSuratTugas ?? [],
        });
        await loadQrd(scenarioKey, commsStatus, customTarget);
      } else {
        setDispatchFeedback({
          ok: false,
          status: res.status,
          message: body.error ?? `Ditolak backend (HTTP ${res.status}).`,
        });
      }
    } finally {
      setDispatchBusy(false);
    }
  };

  const handleCopyRadio = async () => {
    const text = data?.plan.radioScript?.fullText;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRadio(true);
      setTimeout(() => setCopiedRadio(false), 2000);
    } catch {
      setCopiedRadio(false);
    }
  };

  const plan = data?.plan ?? null;
  const inspectedUnit: QrdCandidateUnit | null =
    plan?.allCandidates.find((c) => c.unitId === inspectedUnitId) ??
    plan?.selectedUnits[0] ??
    null;

  const activeDisplayMode: "live" | "simulation" =
    customTarget?.mode ?? (isEffectiveLive ? "live" : "simulation");

  const backLinks = useMemo(() => {
    const modeQs = activeDisplayMode;
    const hz = customTarget?.hazardType ?? plan?.hazardType ?? "lahar_dingin";
    const incId = customTarget?.incidentId;
    const radarHref = `/?mode=${modeQs}`;
    const dampakHref = incId
      ? `/dampak?incident=${encodeURIComponent(incId)}&mode=${modeQs}`
      : `/dampak?mode=${modeQs}`;
    const kebutuhanHref = incId
      ? `/kebutuhan?incident=${encodeURIComponent(incId)}&mode=${modeQs}&hazard=${encodeURIComponent(hz)}`
      : `/kebutuhan?mode=${modeQs}&hazard=${encodeURIComponent(hz)}`;
    return { radarHref, dampakHref, kebutuhanHref };
  }, [activeDisplayMode, customTarget, plan?.hazardType]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-950 border border-amber-300">
                Internal MDMC (usulan)
              </span>
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900">
                QRD ≤ 5 Detik · 100% Deterministik Luring
              </span>
              {data && (
                <span
                  data-testid="qrd-elapsed-ms"
                  className="inline-flex items-center gap-1 rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white"
                >
                  <Zap className="h-3 w-3 text-amber-400" aria-hidden="true" />
                  {data.elapsedMs} ms
                </span>
              )}
            </div>
            <h1 className="text-lg font-bold text-slate-900">
              Quick Response Dispatch (QRD) &amp; Mode Sinyal Putus
            </h1>
            <p className="text-xs text-slate-600 max-w-3xl">
              Memilih unit persyarikatan terdekat (MDMC, RS PKU Muhammadiyah, AUM, &amp; Ortom) memakai jarak spasial Turf.js, estimasi waktu tempuh, dan kecocokan kompetensi bencana dalam hitungan milidetik — dilengkapi panel{" "}
              <strong>&ldquo;Mengapa unit ini?&rdquo;</strong> serta naskah radio amatir ORARI/RAPI saat jaringan seluler terputus.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/posko"
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
            >
              <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
              Poskor, Posyan &amp; Dokumen
            </Link>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadQrd(scenarioKey, commsStatus, customTarget)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Hitung Ulang QRD
            </button>
          </div>
        </div>

        {/* Banner Target Kejadian Aktif + Tautan Cepat Lintas Alur (Radar <-> Dampak <-> Kebutuhan <-> QRD) */}
        <div
          data-testid="qrd-active-target-banner"
          className={`rounded-xl border p-3.5 text-xs flex flex-wrap items-center justify-between gap-3 ${
            activeDisplayMode === "live"
              ? "border-emerald-300 bg-emerald-50/70"
              : "border-amber-300 bg-amber-50/60"
          }`}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="qrd-mode-badge"
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                  activeDisplayMode === "live"
                    ? "bg-emerald-800 text-white"
                    : "bg-amber-200 text-amber-950"
                }`}
              >
                {activeDisplayMode === "live" && (
                  <Radio className="h-3 w-3" aria-hidden="true" />
                )}
                {activeDisplayMode === "live"
                  ? `MODE LIVE${customTarget?.sourceType ? ` · ${customTarget.sourceType}` : ""}`
                  : "MODE SIMULASI"}
              </span>
              {(customTarget?.hazardType ?? plan?.hazardType) && (
                <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                  {HAZARD_LABELS_ID[customTarget?.hazardType ?? plan!.hazardType]}
                </span>
              )}
              {customTarget?.officialStatus && (
                <span className="rounded border border-blue-300 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-950">
                  Status Resmi: {customTarget.officialStatus}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-slate-900">
              <MapPin className="h-3.5 w-3.5 text-red-600 shrink-0" aria-hidden="true" />
              <strong data-testid="qrd-target-title" className="text-sm font-bold">
                {customTarget?.targetLabel ??
                  plan?.targetLabel ??
                  "Menyiapkan target QRD..."}
              </strong>
              {plan && (
                <span className="font-mono text-[11px] text-slate-600">
                  ({plan.targetLat.toFixed(4)}, {plan.targetLng.toFixed(4)})
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <Link
              href={backLinks.radarHref}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              Peta Radar
            </Link>
            <Link
              href={backLinks.dampakHref}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              Dampak
            </Link>
            <Link
              href={backLinks.kebutuhanHref}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-400 bg-white px-2.5 py-1 font-semibold text-emerald-900 hover:bg-emerald-50"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              Kebutuhan
            </Link>
          </div>
        </div>

        {/* Pemilih Target Kejadian (Terisolasi: Live vs Simulasi) + Sakelar Mode Sinyal Putus */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {isEffectiveLive ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-900 mr-1">
                  Kejadian Live Aktif:
                </span>
                {liveIncidents.slice(0, 6).map((inc) => {
                  const active = customTarget?.incidentId === inc.id;
                  return (
                    <button
                      key={inc.id}
                      type="button"
                      data-testid={`qrd-live-inc-${inc.id}`}
                      onClick={() => handleSelectLiveIncident(inc)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                        active
                          ? "border-emerald-800 bg-emerald-800 text-white shadow-xs"
                          : "border-emerald-200 bg-emerald-50/50 text-slate-800 hover:border-emerald-400 hover:bg-emerald-50"
                      }`}
                    >
                      <span className="font-mono text-[10px] opacity-80 mr-1">
                        [{inc.sourceType}]
                      </span>
                      {HAZARD_LABELS_ID[inc.hazard]} ·{" "}
                      {inc.title.length > 28 ? `${inc.title.slice(0, 28)}…` : inc.title}
                    </button>
                  );
                })}
                <button
                  type="button"
                  disabled={loadingLiveList}
                  onClick={() => void refreshLiveIncidents()}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${loadingLiveList ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  Segarkan Live
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {(data?.presets ?? []).map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    data-testid={`qrd-preset-${preset.key}`}
                    onClick={() => handleSelectPreset(preset)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      scenarioKey === preset.key && !customTarget
                        ? "bg-slate-900 text-white shadow-xs"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="qrd-comms-toggle"
                onClick={() =>
                  setCommsStatus((prev) =>
                    prev === "sinyal_putus" ? "normal" : "sinyal_putus"
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition border ${
                  commsStatus === "sinyal_putus"
                    ? "border-red-500 bg-red-600 text-white shadow-xs"
                    : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                }`}
              >
                {commsStatus === "sinyal_putus" ? (
                  <>
                    <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                    Mode Sinyal Putus: AKTIF (Radio)
                  </>
                ) : (
                  <>
                    <Wifi className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    {isEffectiveLive
                      ? "Aktifkan Mode Sinyal Putus (Radio)"
                      : "Aktifkan Mode Sinyal Putus (Bab 20)"}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 7 Profil Bencana Cepat Khusus Mode Simulasi */}
          {!isEffectiveLive && !isTourStage && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 text-[11px]">
              <span className="font-bold text-slate-500 mr-1">
                7 Bencana Simulasi DIY:
              </span>
              {HAZARD_PRESET_LIST.map((preset) => {
                const active =
                  scenarioKey === "custom" &&
                  customTarget?.hazardType === preset.hazard &&
                  customTarget?.targetLabel === preset.scenarioName;
                return (
                  <button
                    key={preset.hazard}
                    type="button"
                    data-testid={`qrd-hazard-btn-${preset.hazard}`}
                    onClick={() => handleSelectHazardPreset(preset.hazard)}
                    className={`rounded-full border px-2.5 py-0.5 font-semibold transition ${
                      active
                        ? "border-emerald-700 bg-emerald-700 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {HAZARD_LABELS_ID[preset.hazard]}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
          {error}
        </div>
      )}

      {/* Banner Koordinasi Nasional (Luar DIY · Fase N17) */}
      {plan?.routingScope === "national_pwm" && plan.nationalRouting && (
        <section
          data-testid="qrd-national-routing-banner"
          className="rounded-xl border-2 border-sky-400 bg-sky-50 p-4 text-xs space-y-1.5"
        >
          <div className="font-extrabold text-sky-950 text-sm">
            {plan.nationalRouting.coordinationLabel}
          </div>
          <p className="text-sky-900 leading-relaxed">
            {plan.nationalRouting.summary}
          </p>
          <p className="text-[11px] font-medium text-slate-700">
            {plan.nationalRouting.diySupportNote}
          </p>
        </section>
      )}

      {/* Panel Mode Sinyal Putus (Naskah Radio Amatir ORARI/RAPI) */}
      {plan?.radioScript && (
        <section
          data-testid="qrd-radio-panel"
          className="rounded-xl border-2 border-red-600 bg-slate-950 p-5 text-slate-100 shadow-sm space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded bg-red-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                Mode Sinyal Putus · Naskah Radio Amatir Siap Baca
              </span>
              <span className="font-mono text-xs text-amber-300">
                {plan.radioScript.channel}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleCopyRadio()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {copiedRadio ? "Tersalin ke Clipboard" : "Salin Naskah Radio"}
            </button>
          </div>

          <pre className="whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-900/80 p-4 font-mono text-xs leading-relaxed text-amber-100">
            {plan.radioScript.fullText}
          </pre>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>
              Callsign: <strong className="text-slate-200">{plan.radioScript.callsignFrom}</strong> →{" "}
              <strong className="text-slate-200">{plan.radioScript.callsignTo}</strong>
            </span>
            <span>
              Berjalan 100% luring tanpa koneksi internet ·{" "}
              {activeDisplayMode === "live"
                ? "MODE LIVE (NASKAH RADIO SIAP BACA)"
                : "DATA SIMULASI"}
            </span>
          </div>
        </section>
      )}

      {/* Main Content: Daftar Unit Terdekat + Panel Mengapa & Persetujuan */}
      {plan && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Kolom Kiri (2/3): Unit Terdekat Terurut Waktu Tempuh */}
          <div className="lg:col-span-2 space-y-4">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <MapPin className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                    <strong className="text-slate-900">{plan.targetLabel}</strong>
                    <span className="font-mono text-[11px] text-slate-500">
                      ({plan.targetLat.toFixed(3)}, {plan.targetLng.toFixed(3)})
                    </span>
                  </div>
                  <h2 className="mt-1 text-sm font-bold text-slate-900">
                    Rekomendasi Unit Persyarikatan Terdekat (Terurut Waktu Tempuh)
                  </h2>
                </div>
                <span className="rounded bg-slate-100 px-2 py-1 font-mono text-[11px] font-semibold text-slate-700">
                  Bencana: {plan.hazardType} · {plan.selectedUnits.length} unit prioritas
                </span>
              </div>

              {plan.unknownWarning && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>Kejujuran Kapasitas Unknown:</strong>{" "}
                    {plan.unknownWarning}. Unit berstatus <code>unknown</code> tidak dihitung sebagai kapasitas tersedia.
                  </span>
                </div>
              )}

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Pilih</th>
                      <th className="px-3 py-2.5 font-semibold">Unit Persyarikatan</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Jarak</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Estimasi</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Cocok</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(showAllCandidates ? plan.allCandidates : plan.selectedUnits).map(
                      (unit) => {
                        const isInspected = inspectedUnit?.unitId === unit.unitId;
                        const isChecked = checkedUnitIds.includes(unit.unitId);
                        return (
                          <tr
                            key={unit.unitId}
                            data-testid={`qrd-unit-row-${unit.unitId}`}
                            className={`transition ${
                              isInspected
                                ? "bg-emerald-50/70"
                                : "hover:bg-slate-50/80"
                            }`}
                          >
                            <td className="px-3 py-2.5">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                aria-label={`Pilih ${unit.name}`}
                                onChange={() => toggleCheckedUnit(unit.unitId)}
                                className="rounded border-slate-400"
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-slate-900">
                                  {unit.name}
                                </span>
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                    CATEGORY_BADGE_CLASS[unit.category] ??
                                    "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {unit.categoryLabel}
                                </span>
                                {unit.capacityStatus === "unknown" && (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                    unknown
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-600">
                                {unit.kabupaten} · {unit.availableSummary}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-slate-800">
                              {unit.distanceKm.toFixed(2)} km
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-bold text-emerald-900">
                              ±{unit.estimatedMinutes} mnt
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-slate-700">
                              {unit.competencyMatchPct}%
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => setInspectedUnitId(unit.unitId)}
                                className={`rounded px-2 py-1 text-[11px] font-semibold ${
                                  isInspected
                                    ? "bg-emerald-800 text-white"
                                    : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                                }`}
                              >
                                Mengapa?
                              </button>
                            </td>
                          </tr>
                        );
                      }
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => setShowAllCandidates((v) => !v)}
                  className="font-semibold text-emerald-800 hover:underline"
                >
                  {showAllCandidates
                    ? `Tampilkan hanya ${plan.selectedUnits.length} unit prioritas`
                    : `Lihat seluruh ${plan.allCandidates.length} kandidat unit (termasuk ${plan.unknownUnitCount} unknown)`}
                </button>
                <span className="text-[11px] text-slate-500">
                  Status Resmi Pemerintah:{" "}
                  <code>{customTarget?.officialStatus ?? "null"}</code> (terpisah)
                </span>
              </div>
            </section>

            {/* Riwayat Pengerahan QRD */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h2 className="text-sm font-bold text-slate-900">
                  Catatan Pengerahan QRD ({data?.dispatches.length ?? 0})
                </h2>
                <span className="text-[11px] text-slate-500">
                  Persetujuan QRD otomatis menerbitkan draf Surat Tugas relawan (W10)
                </span>
              </div>

              <div className="space-y-2">
                {(data?.dispatches ?? []).map((d) => (
                  <div
                    key={d.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {d.targetLabel}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {d.commsStatus === "sinyal_putus" && (
                          <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-900">
                            Mode Sinyal Putus (Radio)
                          </span>
                        )}
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-900">
                          {d.status.toUpperCase()} · {d.source}
                        </span>
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Unit: {d.selectedUnits.map((u) => `${u.name} (±${u.estimatedMinutes} mnt)`).join(" · ")}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Kolom Kanan (1/3): Panel "Mengapa unit ini?" + DasarAturan + Aksi Dispatch */}
          <aside className="space-y-4">
            {inspectedUnit && (
              <section
                data-testid="qrd-why-panel"
                className="rounded-xl border border-emerald-200 bg-white p-5 shadow-xs space-y-3"
              >
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                  <HelpCircle className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Mengapa unit ini?
                  </h2>
                </div>

                <div>
                  <div className="text-sm font-bold text-slate-950">
                    {inspectedUnit.name}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    {inspectedUnit.whyThisUnit.summary}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <div className="text-[10px] text-slate-500">Jarak</div>
                    <div className="font-mono text-sm font-extrabold text-slate-900">
                      {inspectedUnit.distanceKm} km
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <div className="text-[10px] text-slate-500">Estimasi</div>
                    <div className="font-mono text-sm font-extrabold text-emerald-800">
                      {inspectedUnit.estimatedMinutes} mnt
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <div className="text-[10px] text-slate-500">Kompetensi</div>
                    <div className="font-mono text-sm font-extrabold text-slate-900">
                      {inspectedUnit.competencyMatchPct}%
                    </div>
                  </div>
                </div>

                <ul className="space-y-1.5 text-xs text-slate-700">
                  {inspectedUnit.whyThisUnit.reasons.map((reason, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <DasarAturan decision="qrd" compact />

              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700 flex items-center justify-between">
                <span>
                  Peran aktif: <strong>{activeRole.jabatan}</strong>
                </span>
                <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              </div>

              <button
                type="button"
                disabled={dispatchBusy}
                onClick={() => void handleApproveDispatch()}
                data-testid="qrd-approve-btn"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-800 px-3 py-2.5 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {dispatchBusy
                  ? "Memproses Pengerahan..."
                  : `Setujui Pengerahan (${checkedUnitIds.length} Unit) & Terbitkan Surat Tugas`}
              </button>

              {dispatchFeedback && (
                <div
                  data-testid="qrd-dispatch-feedback"
                  className={`rounded-md border p-3 text-xs space-y-2 ${
                    dispatchFeedback.ok
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                      : "border-red-300 bg-red-50 text-red-950"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    {dispatchFeedback.ok ? (
                      <ShieldCheck className="h-4 w-4 text-emerald-700" />
                    ) : (
                      <XCircle className="h-4 w-4 text-red-700" />
                    )}
                    <span>HTTP {dispatchFeedback.status}</span>
                  </div>
                  <p className="text-[11px]">{dispatchFeedback.message}</p>

                  {dispatchFeedback.issuedSuratTugas &&
                    dispatchFeedback.issuedSuratTugas.length > 0 && (
                      <div className="space-y-1.5 border-t border-emerald-200 pt-2">
                        <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-900">
                          Draf Surat Tugas Terbit (DRAF · SIMULASI)
                        </div>
                        {dispatchFeedback.issuedSuratTugas.slice(0, 3).map((st) => (
                          <div
                            key={st.personnelId}
                            className="flex items-center justify-between gap-2 rounded bg-white px-2 py-1 text-[11px] border border-emerald-200"
                          >
                            <div className="truncate">
                              <span className="font-bold text-slate-900">
                                {st.name}
                              </span>{" "}
                              <span className="font-mono text-[10px] text-slate-500">
                                ({st.suratTugasNumber})
                              </span>
                            </div>
                            <a
                              href={`/api/v1/docs/export?type=surat_tugas&format=docx&personnelId=${encodeURIComponent(st.personnelId)}`}
                              className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-800 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-900"
                            >
                              <FileDown className="h-3 w-3" aria-hidden="true" />
                              DOCX
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              )}

              <div className="border-t border-slate-100 pt-3 flex flex-wrap gap-2">
                <a
                  href="/api/v1/docs/export?type=surat_tugas&format=docx"
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <FileDown className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  Draf Surat Tugas (DOCX)
                </a>
                <a
                  href="/api/v1/docs/export?type=rencana_operasi&format=pdf"
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <FileDown className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                  Renops 36–72j (PDF)
                </a>
              </div>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
