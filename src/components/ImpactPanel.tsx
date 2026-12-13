"use client";

import dynamic from "next/dynamic";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Crosshair,
  ExternalLink,
  Info,
  Layers,
  MapPin,
  Radio,
  ShieldAlert,
  Users,
  Zap,
} from "lucide-react";
import { RadarCommandMap } from "@/components/radar/RadarCommandMap";
import { useMdis } from "@/components/shell/MdisProvider";
import { useAppMode } from "@/contexts/AppModeContext";
import type {
  CombinedImpactSummary,
  ImpactEstimateResult,
} from "@/lib/engines/impact";
import type { IncidentRecord } from "@/lib/types/incident";
import {
  HAZARD_LABELS_ID,
  SEVERITY_BADGE_MAP,
  formatIncidentTimeShort,
  isUnverifiedTier3,
} from "@/lib/radar/commandHelpers";

interface HazardModelSummary {
  modelName: string;
  conceptualModel: true;
  probability_validated: false;
  modelDisclaimer: string;
  rivers: string[];
  targetKapanewon?: string[];
  bufferUpstreamMeters: number;
  bufferDownstreamMeters: number;
  activeReachKm: number;
  hazardAreaKm2: number;
  dataStatus: "SIMULASI";
  officialStatus: null;
}

interface ImpactApiPayload {
  ok: boolean;
  seed: number;
  worldTime: string;
  hhmm: string;
  rainfall: {
    merapiMmPerHour: number;
    opakMmPerHour: number;
    probability6hSleman: number;
    probability6hBantul: number;
  };
  sleman: ImpactEstimateResult | null;
  bantul: ImpactEstimateResult | null;
  combined: CombinedImpactSummary | null;
  laharModel: HazardModelSummary | null;
  floodModel: HazardModelSummary | null;
  hazardOverlay: FeatureCollection<Polygon | MultiPolygon>;
  dataStatus: "SIMULASI";
  officialStatus: null;
}

interface KalurahanGeoMeta {
  code: string;
  name: string;
  kapanewon: string;
  kabupaten: string;
  river: string;
  areaKm2: number;
  population: number;
  center: [number, number];
}

interface RegionMetaResponse {
  ok: boolean;
  kalurahanBoundaries?: FeatureCollection<Polygon>;
}

type CheckpointKey = "world" | "09:00" | "13:30";

function pickDetailZoomForIncident(inc: IncidentRecord): number {
  if (inc.areaKm2 >= 35) return 11.2;
  if (inc.areaKm2 >= 15) return 11.7;
  if (inc.areaKm2 >= 5) return 12.1;
  return 12.5;
}

function buildScenarioIncidentsFromImpact(data: ImpactApiPayload): IncidentRecord[] {
  const list: IncidentRecord[] = [];
  const features = data.hazardOverlay?.features ?? [];

  if (data.sleman) {
    const poly = (features[0] ?? {
      type: "Feature",
      properties: {},
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [110.42, -7.64],
            [110.47, -7.64],
            [110.47, -7.59],
            [110.42, -7.59],
            [110.42, -7.64],
          ],
        ],
      },
    }) as Feature<Polygon | MultiPolygon>;
    list.push({
      id: "scenario_sleman_lahar",
      mode: "simulation",
      title: "Lahar Dingin Kali Gendol & Boyong (Sleman · 09:00)",
      hazard: "lahar_dingin",
      severity: "siaga",
      officialStatus: null,
      sourceType: "SIMULASI",
      sourceName: data.sleman.sourceHazardModel,
      verificationStatus: "SIMULASI",
      occurredAt: data.worldTime,
      coordinates: [110.448, -7.621],
      polygonGeoJson: poly,
      kabupatenCodes: ["3404"],
      kabupatenNames: data.sleman.kabupatenList,
      kalurahanNames: data.sleman.kalurahanList,
      kalurahanCount: data.sleman.kalurahanCount,
      areaKm2: data.sleman.areaKm2,
      corridorKm: data.laharModel?.activeReachKm ?? 10.75,
      affected: data.sleman.affectedPeople,
      affectedLow: data.sleman.affectedRange.low,
      affectedHigh: data.sleman.affectedRange.high,
      displaced: data.sleman.displacedPeople,
      vulnerable: {
        lansia: data.sleman.vulnerable.lansia,
        balita: data.sleman.vulnerable.balita,
        ibuHamil: data.sleman.vulnerable.ibuHamil,
        disabilitas: data.sleman.vulnerable.disabilitas,
      },
      summary:
        data.laharModel?.modelDisclaimer ??
        "Model bahaya lahar dingin konseptual mdis-lahar-0.1 (SIMULASI).",
      estimationLabel: "ZONA SIMULASI · MODEL KONSEPTUAL (probability_validated = false)",
    });
  }

  if (data.bantul) {
    const poly = (features[1] ??
      features[0] ?? {
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [110.32, -7.99],
              [110.4, -7.99],
              [110.4, -7.91],
              [110.32, -7.91],
              [110.32, -7.99],
            ],
          ],
        },
      }) as Feature<Polygon | MultiPolygon>;
    list.push({
      id: "scenario_bantul_banjir",
      mode: "simulation",
      title: "Banjir Kali Opak & Oyo (Bantul · 13:30)",
      hazard: "banjir",
      severity: "siaga",
      officialStatus: null,
      sourceType: "SIMULASI",
      sourceName: data.bantul.sourceHazardModel,
      verificationStatus: "SIMULASI",
      occurredAt: data.worldTime,
      coordinates: [110.362, -7.946],
      polygonGeoJson: poly,
      kabupatenCodes: ["3402"],
      kabupatenNames: data.bantul.kabupatenList,
      kalurahanNames: data.bantul.kalurahanList,
      kalurahanCount: data.bantul.kalurahanCount,
      areaKm2: data.bantul.areaKm2,
      corridorKm: data.floodModel?.activeReachKm ?? 13.8,
      affected: data.bantul.affectedPeople,
      affectedLow: data.bantul.affectedRange.low,
      affectedHigh: data.bantul.affectedRange.high,
      displaced: data.bantul.displacedPeople,
      vulnerable: {
        lansia: data.bantul.vulnerable.lansia,
        balita: data.bantul.vulnerable.balita,
        ibuHamil: data.bantul.vulnerable.ibuHamil,
        disabilitas: data.bantul.vulnerable.disabilitas,
      },
      summary:
        data.floodModel?.modelDisclaimer ??
        "Model bahaya banjir konseptual DAS Opak–Oyo (SIMULASI).",
      estimationLabel: "ZONA SIMULASI · MODEL KONSEPTUAL (probability_validated = false)",
    });
  }

  return list;
}

// N22-1: panel Pemantauan Dini dimuat malas (chunk terpisah) agar JS awal /dampak tidak membesar.
const EarlyWarningPanel = dynamic(() => import("@/components/hydro/EarlyWarningPanel").then((m) => m.EarlyWarningPanel), {
  ssr: false,
});

export function ImpactPanel() {
  const { isTourStage, isTourHandoff } = useMdis();
  const { mode: appMode, isLive, modeHydrated } = useAppMode();
  const searchParams = useSearchParams();

  const urlIncidentId = searchParams.get("incident");
  const urlModeParam = searchParams.get("mode");

  // Mode tampilan: 'incident' jika dibuka dari Command Drawer (?incident=...) ATAU sedang berada di Mode Live
  const [viewMode, setViewMode] = useState<"incident" | "scenario">(() =>
    (urlIncidentId || appMode === "live") && !isTourStage ? "incident" : "scenario"
  );
  // Panggung tur dan "Penuh" dari tur mengikuti jam dunia; kunjungan biasa mulai dari titik 09:00.
  const [checkpoint, setCheckpoint] = useState<CheckpointKey>(() =>
    isTourStage || isTourHandoff ? "world" : "09:00"
  );

  // Data Skenario 7 Desember (/api/v1/impact)
  const [data, setData] = useState<ImpactApiPayload | null>(null);
  const [loadingScenario, setLoadingScenario] = useState(true);

  // Data Insiden Spesifik (dari /api/v1/sim/incidents atau /api/v1/live/incidents)
  const [catalogIncidents, setCatalogIncidents] = useState<IncidentRecord[]>([]);
  const [activeIncident, setActiveIncident] = useState<IncidentRecord | null>(null);
  const [loadingIncident, setLoadingIncident] = useState<boolean>(
    Boolean(urlIncidentId && !isTourStage)
  );
  const [shakemapFailed, setShakemapFailed] = useState<boolean>(false);

  useEffect(() => {
    setShakemapFailed(false);
  }, [activeIncident?.id]);

  // Metadata Kalurahan Kemendagri real untuk tabel & zoom detail
  const [kalurahanMetaByName, setKalurahanMetaByName] = useState<
    Record<string, KalurahanGeoMeta>
  >({});
  const [flyToTarget, setFlyToTarget] = useState<{
    lng: number;
    lat: number;
    zoom?: number;
    seq: number;
  } | null>(null);

  // Muat metadata kalurahan real DIY untuk zoom detail & rincian tabel
  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/region/diy", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: RegionMetaResponse | null) => {
        if (cancelled || !body?.ok || !body.kalurahanBoundaries) return;
        const map: Record<string, KalurahanGeoMeta> = {};
        for (const f of body.kalurahanBoundaries.features) {
          const props = f.properties ?? {};
          const name = String(props.name ?? "").trim();
          const center = Array.isArray(props.center)
            ? ([Number(props.center[0]), Number(props.center[1])] as [number, number])
            : ([110.3695, -7.8014] as [number, number]);
          if (name) {
            map[name.toLowerCase()] = {
              code: String(props.code ?? f.id ?? name),
              name,
              kapanewon: String(props.kapanewon ?? "-"),
              kabupaten: String(props.kabupaten ?? "-"),
              river: String(props.river ?? "DAS DIY"),
              areaKm2: Number(props.areaKm2 ?? 1.2),
              population: Number(props.population ?? 4500),
              center,
            };
          }
        }
        setKalurahanMetaByName(map);
      })
      .catch(() => {
        // Tetap aman saat luring
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Muat insiden spesifik bila URL membawa ?incident=<id> ATAU saat berada di Mode Live
  useEffect(() => {
    if (isTourStage) {
      setViewMode("scenario");
      setActiveIncident(null);
      setLoadingIncident(false);
      return;
    }

    if (!modeHydrated) {
      return;
    }

    const wantLiveIncident =
      urlModeParam === "live" ||
      (isLive && urlModeParam !== "simulation" && !urlIncidentId?.startsWith("sim_"));
    const wantSimIncident = Boolean(urlIncidentId) && !wantLiveIncident;

    if (!wantLiveIncident && !wantSimIncident) {
      setViewMode("scenario");
      setActiveIncident(null);
      setLoadingIncident(false);
      return;
    }

    let cancelled = false;
    setViewMode("incident");
    setLoadingIncident(true);

    const endpoint = wantLiveIncident
      ? "/api/v1/live/incidents"
      : "/api/v1/sim/incidents";

    fetch(endpoint, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { ok?: boolean; incidents?: IncidentRecord[] } | null) => {
        if (cancelled) return;
        const rawList =
          body?.ok && Array.isArray(body.incidents) ? body.incidents : [];
        // Di Mode Live, katalog default hanya menampilkan kejadian terverifikasi (Tier 1 & Tier 2 aktif)
        const list = wantLiveIncident
          ? rawList.filter(
              (inc) =>
                !isUnverifiedTier3(inc) &&
                inc.lifecycleStatus !== "SELESAI_ARSIP" &&
                inc.lifecycleStatus !== "DITOLAK_NON_KEJADIAN"
            )
          : rawList;
        setCatalogIncidents(list);
        const found = urlIncidentId
          ? (rawList.find((inc) => inc.id === urlIncidentId) ?? list[0] ?? null)
          : (list[0] ?? null);
        if (found) {
          setActiveIncident(found);
          setFlyToTarget({
            lng: found.coordinates[0],
            lat: found.coordinates[1],
            zoom: pickDetailZoomForIncident(found),
            seq: 1,
          });
        } else if (!wantLiveIncident) {
          setViewMode("scenario");
        } else {
          setActiveIncident(null);
        }
      })
      .catch(() => {
        if (!cancelled && !wantLiveIncident) {
          setViewMode("scenario");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingIncident(false);
      });

    return () => {
      cancelled = true;
    };
  }, [urlIncidentId, urlModeParam, isLive, modeHydrated, isTourStage]);

  // Muat skenario 7 Desember (/api/v1/impact) — hanya saat Mode Simulasi atau Tur
  const loadImpact = useCallback(async (cp: CheckpointKey) => {
    setLoadingScenario(true);
    try {
      const url =
        cp === "world" ? "/api/v1/impact" : `/api/v1/impact?at=${encodeURIComponent(cp)}`;
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as ImpactApiPayload;
        if (body.ok) setData(body);
      }
    } finally {
      setLoadingScenario(false);
    }
  }, []);

  useEffect(() => {
    if (!isTourStage && modeHydrated && isLive && urlModeParam !== "simulation") {
      setLoadingScenario(false);
      return;
    }
    void loadImpact(checkpoint);
  }, [checkpoint, loadImpact, isTourStage, modeHydrated, isLive, urlModeParam]);

  // Fokuskan peta otomatis saat berpindah checkpoint skenario (09:00 Sleman vs 13:30 DIY)
  useEffect(() => {
    if (viewMode !== "scenario" || !data) return;
    if (data.bantul && data.sleman) {
      setFlyToTarget((prev) => ({
        lng: 110.39,
        lat: -7.79,
        zoom: 10.6,
        seq: (prev?.seq ?? 0) + 1,
      }));
    } else if (data.sleman) {
      setFlyToTarget((prev) => ({
        lng: 110.448,
        lat: -7.621,
        zoom: 11.8,
        seq: (prev?.seq ?? 0) + 1,
      }));
    }
  }, [viewMode, data]);

  const scenarioMapIncidents = useMemo<IncidentRecord[]>(
    () => (data ? buildScenarioIncidentsFromImpact(data) : []),
    [data]
  );

  const focusPoint = useCallback((coords: [number, number], zoom = 13.0) => {
    setFlyToTarget((prev) => ({
      lng: coords[0],
      lat: coords[1],
      zoom,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  // Rincian kalurahan untuk mode insiden spesifik (mencocokkan batas Kemendagri real)
  const incidentKalurahanRows = useMemo(() => {
    if (!activeIncident) return [];
    const names =
      activeIncident.kalurahanNames.length > 0
        ? activeIncident.kalurahanNames
        : [activeIncident.kabupatenNames[0] ?? "DIY"];
    const totalCount = Math.max(1, names.length);

    return names.map((rawName, idx) => {
      const meta = kalurahanMetaByName[rawName.toLowerCase()];
      // Distribusi proporsional deterministik sehingga total selaras dengan estimasi insiden
      const weight = (totalCount - idx * 0.28) / (totalCount - (totalCount - 1) * 0.14);
      const share = weight / totalCount;
      const estAffected = Math.max(1, Math.round(activeIncident.affected * share));
      const estDisplaced = Math.round(activeIncident.displaced * share);
      const estArea = Number(
        Math.max(0.15, activeIncident.areaKm2 * share).toFixed(2)
      );
      return {
        key: `${meta?.code ?? rawName}-${idx}`,
        name: meta?.name ?? rawName,
        kapanewon: meta?.kapanewon ?? "-",
        kabupaten: meta?.kabupaten ?? (activeIncident.kabupatenNames[0] ?? "DIY"),
        river: meta?.river ?? (activeIncident.corridorKm > 0 ? "Koridor Sungai DIY" : "-"),
        intersectAreaKm2: estArea,
        affectedPeople: estAffected,
        displacedPeople: estDisplaced,
        center: meta?.center ?? activeIncident.coordinates,
        dataStatus: activeIncident.mode === "live" ? "ESTIMASI AWAL LIVE" : "SIMULASI",
      };
    });
  }, [activeIncident, kalurahanMetaByName]);

  // =========================================================================
  // TAMPILAN 0: LOADING / KOSONG SAAT MODE LIVE MEMUAT INSIDEN
  // =========================================================================
  if (viewMode === "incident" && !activeIncident) {
    return (
      <div
        data-testid="impact-live-loading"
        className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-700 shadow-xs space-y-3"
      >
        <div className="flex items-center gap-2 font-bold text-slate-900">
          <Radio className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          {loadingIncident
            ? "Memuat detail dampak kejadian aktif dari Radar MDIS..."
            : "Belum ada kejadian aktif terpilih pada mode saat ini."}
        </div>
        <p className="text-slate-600">
          Data Mode Live dipisahkan penuh dari skenario simulasi 7 Desember 2026.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link
            href={isLive ? "/?mode=live" : "/?mode=simulation"}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Kembali ke Peta Radar
          </Link>
        </div>
      </div>
    );
  }

  // =========================================================================
  // TAMPILAN 1: DETAIL DAMPAK INSIDEN SPESIFIK (?incident=... atau Mode Live)
  // =========================================================================
  if (viewMode === "incident" && activeIncident) {
    const unverifiedTier3 = isUnverifiedTier3(activeIncident);
    const sevMeta = SEVERITY_BADGE_MAP[activeIncident.severity];
    const totalVulnerable =
      activeIncident.vulnerable.lansia +
      activeIncident.vulnerable.balita +
      activeIncident.vulnerable.ibuHamil +
      activeIncident.vulnerable.disabilitas;
    const detailZoom = pickDetailZoomForIncident(activeIncident);
    const kebutuhanHref = `/kebutuhan?incident=${encodeURIComponent(activeIncident.id)}&mode=${activeIncident.mode}&hazard=${encodeURIComponent(activeIncident.hazard)}`;
    const qrdHref = `/qrd?incident=${encodeURIComponent(activeIncident.id)}&mode=${activeIncident.mode}&hazard=${encodeURIComponent(activeIncident.hazard)}&lat=${activeIncident.coordinates[1]}&lng=${activeIncident.coordinates[0]}&label=${encodeURIComponent(activeIncident.title)}`;

    return (
      <div data-testid="impact-incident-detail" className="space-y-6">
        {/* N22-1: Pemantauan Dini hidrologi & cuaca hanya untuk insiden Mode Live */}
        {activeIncident.mode === "live" ? (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <EarlyWarningPanel />
          </section>
        ) : null}
        {/* Header Detail Insiden Terpilih */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={
                    activeIncident.mode === "simulation"
                      ? "/?mode=simulation"
                      : "/?mode=live"
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                  Peta Radar
                </Link>
                <span
                  data-testid="impact-mode-badge"
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-extrabold uppercase ${
                    activeIncident.mode === "live"
                      ? "bg-emerald-700 text-white"
                      : "bg-amber-200 text-amber-950"
                  }`}
                >
                  {activeIncident.mode === "live" && (
                    <Radio className="h-3 w-3" aria-hidden="true" />
                  )}
                  {activeIncident.mode === "live" ? "MODE LIVE" : "MODE SIMULASI"}
                </span>
                <span className="rounded bg-slate-900 px-2 py-0.5 text-[11px] font-bold uppercase text-white">
                  {HAZARD_LABELS_ID[activeIncident.hazard]}
                </span>
                {unverifiedTier3 ? (
                  <span className="rounded border border-dashed border-amber-500 bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-950">
                    PERLU VERIFIKASI · Sinyal Awal Tier 3
                  </span>
                ) : (
                  <span className={`${sevMeta.className} rounded px-2 py-0.5 text-[11px] font-extrabold`}>
                    {sevMeta.label} · Internal MDMC (usulan)
                  </span>
                )}
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                  {activeIncident.sourceType}
                </span>
              </div>

              <h1
                data-testid="impact-incident-title"
                className="text-lg font-extrabold text-slate-900"
              >
                Analisis Dampak Detail — {activeIncident.title}
              </h1>
              <p className="text-xs text-slate-600 max-w-3xl">
                {activeIncident.summary}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  focusPoint(activeIncident.coordinates, detailZoom)
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Crosshair className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Pusatkan Lokasi Bencana
              </button>
              {!unverifiedTier3 && (
                <>
                  <Link
                    href={kebutuhanHref}
                    data-testid="impact-goto-kebutuhan-btn"
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                  >
                    Kebutuhan ({HAZARD_LABELS_ID[activeIncident.hazard]})
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <Link
                    href={qrdHref}
                    data-testid="impact-goto-qrd-btn"
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-800"
                  >
                    <Zap className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    Kerahkan Relawan (QRD)
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </>
              )}
            </div>
          </div>

          {/* Pemilih Cepat Insiden Lain atau Skenario 7 Desember (Khusus Mode Simulasi) */}
          {catalogIncidents.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-bold text-slate-500 mr-1">
                {activeIncident.mode === "live"
                  ? "Ganti Kejadian Live:"
                  : "Ganti Kejadian Simulasi:"}
              </span>
              {catalogIncidents.slice(0, 8).map((inc) => {
                const selected = inc.id === activeIncident.id;
                return (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => {
                      setActiveIncident(inc);
                      focusPoint(inc.coordinates, pickDetailZoomForIncident(inc));
                    }}
                    className={`rounded-full border px-2.5 py-1 font-semibold transition ${
                      selected
                        ? "border-emerald-700 bg-emerald-700 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {HAZARD_LABELS_ID[inc.hazard]} ·{" "}
                    {inc.kabupatenNames[0] ?? inc.title.slice(0, 18)}
                  </button>
                );
              })}
              {activeIncident.mode === "simulation" && (
                <button
                  type="button"
                  onClick={() => setViewMode("scenario")}
                  className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-900 hover:bg-indigo-100"
                >
                  Skenario 7 Des (09:00 / 13:30)
                </button>
              )}
            </div>
          )}

          {/* Pemisahan Mutlak Status Resmi vs Estimasi Internal MDMC */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2 rounded-lg border border-amber-300 bg-amber-50/70 p-3.5 text-xs text-amber-950 space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
                {activeIncident.estimationLabel ??
                  "Estimasi Internal MDMC (Bukan Penetapan Resmi Pemerintah)"}
              </div>
              <p className="text-[11px]">
                Waktu pencatatan: <strong>{formatIncidentTimeShort(activeIncident.occurredAt)}</strong>{" "}
                · Sumber: <strong>{activeIncident.sourceName}</strong>
                {activeIncident.specialNote ? ` · ${activeIncident.specialNote}` : ""}
              </p>
              {activeIncident.sourceUrl && (
                <a
                  href={activeIncident.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-900 underline"
                >
                  Buka Tautan Sumber Asli
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>

            <div
              data-testid="official-status-column"
              className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 text-xs space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-900">
                  Status Resmi
                </span>
                <span className="font-mono text-[10px] text-slate-500">
                  BMKG / PVMBG / BNPB / BPBD
                </span>
              </div>
              <p className="font-semibold text-slate-900">
                {activeIncident.officialStatus ?? "Kosong (menunggu penetapan resmi)"}
              </p>
              <p className="text-[11px] text-slate-600">
                Status internal MDMC dipisahkan penuh dari status resmi instansi pemerintah.
              </p>
            </div>
          </div>
        </section>

        {/* Peta Radar Detail (Gaya Sama dengan Peta Radar, Zoom Dekat ke Lokasi Bencana + Batas Kapanewon & Kalurahan Real) */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              <MapPin className="h-4 w-4 text-red-600" aria-hidden="true" />
              <span>
                Peta Dampak Detail — {activeIncident.title} (OSM Jalan / Esri Topo + Batas Kapanewon &amp; Kalurahan Kemendagri)
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-600">
              Pusat: {activeIncident.coordinates[1].toFixed(4)},{" "}
              {activeIncident.coordinates[0].toFixed(4)}
            </span>
          </div>
          <RadarCommandMap
            mode={activeIncident.mode}
            incidents={[activeIncident]}
            selectedIncidentId={activeIncident.id}
            initialCenter={activeIncident.coordinates}
            initialZoom={detailZoom}
            flyToTarget={flyToTarget}
            heightClassName="h-[520px]"
            showFloatingControls={true}
          />
        </section>

        {/* 4 Kartu Metrik Dampak Insiden (Dikunci jika Tier 3 belum diverifikasi) */}
        {unverifiedTier3 ? (
          <div
            data-testid="impact-unverified-tier3-notice"
            className="rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 p-5 text-xs text-amber-950 space-y-2"
          >
            <div className="font-extrabold text-sm">
              Belum diverifikasi (menunggu kaji cepat relawan / konfirmasi otoritas)
            </div>
            <p className="text-amber-900 leading-relaxed">
              Sinyal awal Tier 3 ini belum diverifikasi koordinator MDMC maupun otoritas resmi. Perkiraan korban, pengungsi, Kelas Respons C/B/A, dan tombol pengerahan QRD tidak ditampilkan hingga kejadian terkonfirmasi melalui Peta Radar.
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Luas Zona Terdampak</span>
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                {activeIncident.sourceType}
              </span>
            </div>
            <div
              data-testid="impact-area-km2"
              className="mt-1.5 text-2xl font-extrabold text-slate-900"
            >
              {activeIncident.areaKm2.toLocaleString("id-ID")} km²
            </div>
            <div className="mt-1 text-[11px] text-slate-600">
              {activeIncident.corridorKm > 0
                ? `Koridor aliran: ${activeIncident.corridorKm} km`
                : activeIncident.mmi
                  ? `Intensitas guncangan: MMI ${activeIncident.mmi}`
                  : "Sebaran spasial terdampak"}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {activeIncident.kalurahanCount} kalurahan ·{" "}
              {activeIncident.kabupatenNames.join(", ")}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Perkiraan Jiwa Terdampak</span>
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                ±15%
              </span>
            </div>
            <div
              data-testid="impact-affected"
              className="mt-1.5 text-2xl font-extrabold text-slate-900"
            >
              {activeIncident.affected.toLocaleString("id-ID")}
            </div>
            <div className="mt-1 text-[11px] text-slate-600">
              Rentang:{" "}
              <strong>
                {activeIncident.affectedLow.toLocaleString("id-ID")}–
                {activeIncident.affectedHigh.toLocaleString("id-ID")} jiwa
              </strong>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              ±{Math.round(activeIncident.affected / 3.15).toLocaleString("id-ID")} rumah tangga
              {activeIncident.damagedHouses
                ? ` · ${activeIncident.damagedHouses} rumah rusak berat`
                : ""}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Perkiraan Pengungsi</span>
              <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-950">
                POSYAN
              </span>
            </div>
            <div
              data-testid="impact-displaced"
              className="mt-1.5 text-2xl font-extrabold text-orange-700"
            >
              {activeIncident.displaced.toLocaleString("id-ID")}
            </div>
            <div className="mt-1 text-[11px] text-slate-600">
              {activeIncident.displaced === 0
                ? "Tanpa pengungsian — fokus droping air bersih & tangki"
                : "Memerlukan hunian sementara & layanan dasar Sphere"}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Kelompok Rentan</span>
              <Users className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            </div>
            <div className="mt-1.5 text-2xl font-extrabold text-emerald-800">
              {totalVulnerable.toLocaleString("id-ID")}
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
              <span>Lansia: <strong>{activeIncident.vulnerable.lansia.toLocaleString("id-ID")}</strong></span>
              <span>Balita: <strong>{activeIncident.vulnerable.balita.toLocaleString("id-ID")}</strong></span>
              <span>Ibu hamil: <strong>{activeIncident.vulnerable.ibuHamil.toLocaleString("id-ID")}</strong></span>
              <span>Disabilitas: <strong>{activeIncident.vulnerable.disabilitas.toLocaleString("id-ID")}</strong></span>
            </div>
          </div>
        </div>
        )}

        {/* Pratinjau ShakeMap BMKG & Skala MMI untuk Gempa / Tsunami (Fase N18 · Tahan Luring) */}
        {!unverifiedTier3 &&
          (activeIncident.hazard === "gempa" || activeIncident.hazard === "tsunami") &&
          (activeIncident.shakemapUrl || activeIncident.feltReport) && (
            <section
              data-testid="impact-bmkg-shakemap-card"
              className="rounded-xl border border-sky-200 bg-white p-5 shadow-xs space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-sky-950">
                  Peta Guncangan BMKG (ShakeMap &amp; Intensitas MMI)
                </h2>
                {activeIncident.shakemapUrl && (
                  <a
                    href={activeIncident.shakemapUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-bold text-sky-800 underline"
                  >
                    Buka ShakeMap Asli BMKG
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
              {activeIncident.feltReport && (
                <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-slate-800">
                  <strong className="text-sky-950">Dirasakan (MMI):</strong>{" "}
                  {activeIncident.feltReport}
                </div>
              )}
              {activeIncident.shakemapUrl && !shakemapFailed ? (
                <div className="overflow-hidden rounded-lg border border-sky-200 bg-slate-950">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeIncident.shakemapUrl}
                    alt={`BMKG ShakeMap ${activeIncident.title}`}
                    loading="lazy"
                    onError={() => setShakemapFailed(true)}
                    className="mx-auto max-h-72 w-full object-contain"
                  />
                </div>
              ) : activeIncident.shakemapUrl ? (
                <div
                  data-testid="impact-shakemap-offline-fallback"
                  className="rounded-lg border border-dashed border-sky-300 bg-sky-50/50 p-3 text-xs text-slate-600"
                >
                  Pratinjau gambar ShakeMap BMKG tidak tersedia saat luring; koordinat gempa &amp; intensitas MMI resmi tetap ditampilkan.
                </div>
              ) : null}
            </section>
          )}

        {/* Tabel Rincian Kalurahan Terdampak (Klik untuk Zoom Langsung ke Kalurahan) */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900">
                Rincian Kalurahan Terdampak — {activeIncident.title} ({incidentKalurahanRows.length} wilayah terdata)
              </h2>
            </div>
            <span className="text-[11px] text-slate-500">
              Klik tombol <strong>Fokus</strong> untuk zoom detail batas kalurahan (z 13.0)
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Kalurahan / Wilayah</th>
                  <th className="px-3 py-2 font-semibold">Kapanewon / Kab</th>
                  <th className="px-3 py-2 font-semibold">Koridor</th>
                  <th className="px-3 py-2 font-semibold text-right">Est. Luas (km²)</th>
                  <th className="px-3 py-2 font-semibold text-right">Est. Terdampak</th>
                  <th className="px-3 py-2 font-semibold text-right">Est. Pengungsi</th>
                  <th className="px-3 py-2 font-semibold text-right">Peta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {incidentKalurahanRows.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-semibold text-slate-900">
                      {row.name}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {row.kapanewon}, {row.kabupaten}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{row.river}</td>
                    <td className="px-3 py-2 text-right font-mono text-slate-800">
                      {row.intersectAreaKm2.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-900">
                      {row.affectedPeople.toLocaleString("id-ID")}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-orange-700">
                      {row.displacedPeople.toLocaleString("id-ID")}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => focusPoint(row.center, 13.0)}
                        className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-900 hover:bg-indigo-100"
                      >
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        Fokus
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  // =========================================================================
  // TAMPILAN 2: SKENARIO 7 DESEMBER 2026 (/dampak standar & Tur Bab 8 / Bab 14)
  // =========================================================================
  const activeSummary = data?.combined ?? null;
  const allKalurahanRows = [
    ...(data?.sleman?.kalurahanDetails ?? []),
    ...(data?.bantul?.kalurahanDetails ?? []),
  ];

  const scenarioDefaultCenter: [number, number] =
    data?.bantul && data?.sleman ? [110.39, -7.79] : [110.448, -7.621];
  const scenarioDefaultZoom = data?.bantul && data?.sleman ? 10.6 : 11.8;

  return (
    <div className="space-y-6">
      {/* Header & Pemilih Tahap Skenario */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                Internal MDMC (usulan) · SIMULASI
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                probability_validated = false
              </span>
            </div>
            <h1 className="mt-1.5 text-lg font-bold text-slate-900">
              Estimasi Dampak &amp; Model Bahaya Konseptual — 7 Desember 2026
            </h1>
            <p className="mt-0.5 text-xs text-slate-600">
              Interseksi spasial Turf.js antara poligon bahaya konseptual (Lahar Dingin Kali Gendol–Boyong &amp; Banjir Kali Opak–Oyo) dengan data kalurahan simulasi DIY. Semua angka tampil dalam rentang ketidakpastian ±20%.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Pilih titik waktu skenario dampak"
              className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-1 text-xs"
            >
              {(
                [
                  { id: "09:00", label: "09:00 Sleman (Lahar)" },
                  { id: "13:30", label: "13:30 DIY (+Banjir Opak)" },
                  { id: "world", label: "Jam Dunia Aktif" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCheckpoint(tab.id)}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    checkpoint === tab.id
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-700 hover:bg-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <Link
              href={`/kebutuhan?mode=simulation&hazard=${data?.bantul ? "banjir" : "lahar_dingin"}`}
              data-testid="impact-scenario-goto-kebutuhan-btn"
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
            >
              Kebutuhan (3 Tab)
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              href={`/qrd?mode=simulation&scenario=${data?.bantul ? "banjir_bantul" : "lahar_sleman"}`}
              data-testid="impact-scenario-goto-qrd-btn"
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-800"
            >
              <Zap className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              Kerahkan Relawan (QRD)
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Pemisahan Mutlak Status Resmi Pemerintah vs Estimasi Internal MDMC */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-lg border border-amber-300 bg-amber-50/70 p-3.5 text-xs text-amber-950 space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
              Label Model Bahaya Konseptual (Bukan Prakiraan Resmi)
            </div>
            {data?.laharModel && (
              <p>
                <strong>{data.laharModel.modelName}:</strong>{" "}
                {data.laharModel.modelDisclaimer} (Buffer{" "}
                {data.laharModel.bufferUpstreamMeters} m hulu →{" "}
                {data.laharModel.bufferDownstreamMeters} m hilir; panjang aktif{" "}
                {data.laharModel.activeReachKm} km).
              </p>
            )}
            {data?.floodModel && (
              <p>
                <strong>{data.floodModel.modelName}:</strong>{" "}
                {data.floodModel.modelDisclaimer} (Kapanewon:{" "}
                {data.floodModel.targetKapanewon?.join(", ")}; panjang aktif{" "}
                {data.floodModel.activeReachKm} km).
              </p>
            )}
            {!data?.laharModel && !data?.floodModel && (
              <p>
                Pada jam dunia <strong>{data?.hhmm ?? "05:30"} WIB</strong>, belum ada kejadian lahar atau banjir yang terpicu. Pilih tombol <strong>09:00 Sleman</strong> atau <strong>13:30 DIY</strong> untuk meninjau estimasi dampak.
              </p>
            )}
          </div>

          <div
            data-testid="official-status-column"
            className="rounded-lg border border-blue-200 bg-blue-50/50 p-3.5 text-xs space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-900">
                Status Resmi
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                BMKG / PVMBG / BNPB / BPBD
              </span>
            </div>
            <p className="font-semibold text-slate-900">
              {data?.officialStatus ?? "Kosong (menunggu input resmi manusia)"}
            </p>
            <p className="text-[11px] text-slate-600">
              Sesuai aturan tata kelola MDMC, kolom Status Resmi tidak pernah diisi otomatis oleh mesin simulasi.
            </p>
          </div>
        </div>
      </section>

      {/* Peta Poligon Bahaya Detail (Menggunakan Peta Radar OSM/Esri + Batas Real Kemendagri DIY) */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
          <span className="font-bold text-slate-900">
            Peta Interseksi Poligon Bahaya Detail — OSM Jalan / Esri Topo &amp; Batas Kemendagri DIY
          </span>
          <span className="text-[11px] text-slate-600">
            Zoom detail otomatis ke koridor terdampak (z ≥ 11.5 menampilkan batas kalurahan)
          </span>
        </div>
        <RadarCommandMap
          mode="simulation"
          incidents={scenarioMapIncidents}
          selectedIncidentId={scenarioMapIncidents[0]?.id ?? null}
          simClockHhmm={data?.hhmm ?? "09:00"}
          initialCenter={scenarioDefaultCenter}
          initialZoom={scenarioDefaultZoom}
          flyToTarget={flyToTarget}
          heightClassName="h-[500px]"
          showFloatingControls={true}
        />
      </section>

      {/* Ringkasan Angka Dampak dengan Rentang Ketidakpastian */}
      {(loadingScenario || loadingIncident) && !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Menghitung interseksi poligon bahaya Turf.js...
        </div>
      ) : activeSummary ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Luas Zona Bahaya</span>
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                  SIMULASI
                </span>
              </div>
              <div
                data-testid="impact-area-km2"
                className="mt-1.5 text-2xl font-extrabold text-slate-900"
              >
                {activeSummary.areaKm2.toLocaleString("id-ID")} km²
              </div>
              <div className="mt-1 text-[11px] text-slate-600">
                Rentang ±{activeSummary.areaRange.uncertaintyPct}%:{" "}
                <strong>
                  {activeSummary.areaRange.low.toLocaleString("id-ID")}–
                  {activeSummary.areaRange.high.toLocaleString("id-ID")} km²
                </strong>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {activeSummary.kalurahanCount} kalurahan ·{" "}
                {activeSummary.kabupatenList.join(" & ")}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Jiwa Terdampak</span>
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                  SIMULASI
                </span>
              </div>
              <div
                data-testid="impact-affected"
                className="mt-1.5 text-2xl font-extrabold text-slate-900"
              >
                {activeSummary.affectedPeople.toLocaleString("id-ID")}
              </div>
              <div className="mt-1 text-[11px] text-slate-600">
                Rentang ±{activeSummary.affectedRange.uncertaintyPct}%:{" "}
                <strong>
                  {activeSummary.affectedRange.low.toLocaleString("id-ID")}–
                  {activeSummary.affectedRange.high.toLocaleString("id-ID")} jiwa
                </strong>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                ±{activeSummary.householdsAffected.toLocaleString("id-ID")} rumah tangga
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Perkiraan Pengungsi</span>
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                  SIMULASI
                </span>
              </div>
              <div
                data-testid="impact-displaced"
                className="mt-1.5 text-2xl font-extrabold text-orange-700"
              >
                {activeSummary.displacedPeople.toLocaleString("id-ID")}
              </div>
              <div className="mt-1 text-[11px] text-slate-600">
                Rentang ±{activeSummary.displacedRange.uncertaintyPct}%:{" "}
                <strong>
                  {activeSummary.displacedRange.low.toLocaleString("id-ID")}–
                  {activeSummary.displacedRange.high.toLocaleString("id-ID")} jiwa
                </strong>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Perkiraan luka: <strong>{activeSummary.injuredPeople} jiwa</strong>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Kelompok Rentan</span>
                <Users className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              </div>
              <div className="mt-1.5 text-2xl font-extrabold text-emerald-800">
                {activeSummary.vulnerable.totalRentan.toLocaleString("id-ID")}
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
                <span>Balita: <strong>{activeSummary.vulnerable.balita}</strong></span>
                <span>Anak sekolah: <strong>{activeSummary.vulnerable.anakUsiaSekolah}</strong></span>
                <span>Lansia: <strong>{activeSummary.vulnerable.lansia}</strong></span>
                <span>Ibu hamil: <strong>{activeSummary.vulnerable.ibuHamil}</strong></span>
                <span>Disabilitas: <strong>{activeSummary.vulnerable.disabilitas}</strong></span>
              </div>
            </div>
          </div>

          {/* Rincian Per-Kejadian (Sleman vs Bantul) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {data?.sleman && (
              <div className="rounded-xl border border-orange-200 bg-white p-4 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">
                    Kejadian 1 · Lahar Dingin Sleman (09:00)
                  </h2>
                  <span className="rounded bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-950">
                    {data.sleman.sourceHazardModel}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  {data.sleman.kalurahanCount} kalurahan ({data.sleman.kalurahanList.join(", ")}) · Luas{" "}
                  <strong>{data.sleman.areaKm2} km²</strong> · Terdampak{" "}
                  <strong>{data.sleman.affectedPeople.toLocaleString("id-ID")}</strong> · Pengungsi{" "}
                  <strong>{data.sleman.displacedPeople.toLocaleString("id-ID")}</strong> · Luka{" "}
                  <strong>{data.sleman.injuredPeople}</strong>.
                </p>
              </div>
            )}
            {data?.bantul && (
              <div className="rounded-xl border border-sky-200 bg-white p-4 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900">
                    Kejadian 2 · Banjir Kali Opak &amp; Oyo Bantul (13:00–13:30)
                  </h2>
                  <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-950">
                    {data.bantul.sourceHazardModel}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  {data.bantul.kalurahanCount} kalurahan ({data.bantul.kalurahanList.join(", ")}) · Luas{" "}
                  <strong>{data.bantul.areaKm2} km²</strong> · Terdampak{" "}
                  <strong>{data.bantul.affectedPeople.toLocaleString("id-ID")}</strong> · Pengungsi{" "}
                  <strong>{data.bantul.displacedPeople.toLocaleString("id-ID")}</strong> · Luka{" "}
                  <strong>{data.bantul.injuredPeople}</strong>.
                </p>
              </div>
            )}
          </div>

          {/* Tabel Kalurahan Terdampak */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900">
                  Rincian Interseksi Spasial per Kalurahan ({allKalurahanRows.length} kalurahan)
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Jam evaluasi: {data?.hhmm ?? "-"} WIB · Seed {data?.seed ?? 2026}
              </span>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Kalurahan</th>
                    <th className="px-3 py-2 font-semibold">Kapanewon / Kab</th>
                    <th className="px-3 py-2 font-semibold">Sungai</th>
                    <th className="px-3 py-2 font-semibold text-right">Irisan (km²)</th>
                    <th className="px-3 py-2 font-semibold text-right">Terdampak</th>
                    <th className="px-3 py-2 font-semibold text-right">Pengungsi</th>
                    <th className="px-3 py-2 font-semibold text-right">Luka</th>
                    <th className="px-3 py-2 font-semibold">Status Data</th>
                    <th className="px-3 py-2 font-semibold text-right">Peta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allKalurahanRows.map((row) => {
                    const meta = kalurahanMetaByName[row.name.toLowerCase()];
                    return (
                      <tr key={`${row.code}-${row.kabupaten}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {row.name}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {row.kapanewon}, {row.kabupaten}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{row.river}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-800">
                          {row.intersectAreaKm2.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">
                          {row.affectedPeople.toLocaleString("id-ID")}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-orange-700">
                          {row.displacedPeople.toLocaleString("id-ID")}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-700">
                          {row.injuredPeople}
                        </td>
                        <td className="px-3 py-2">
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                            {row.dataStatus}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              focusPoint(
                                meta?.center ??
                                  (row.kabupaten === "Bantul"
                                    ? [110.362, -7.946]
                                    : [110.448, -7.621]),
                                13.0
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-900 hover:bg-indigo-100"
                          >
                            <MapPin className="h-3 w-3" aria-hidden="true" />
                            Fokus
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-600 space-y-2">
          <div className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
            <Info className="h-4 w-4 text-sky-700" aria-hidden="true" />
            Belum ada poligon kejadian aktif pada {data?.hhmm ?? "05:30"} WIB
          </div>
          <p>
            Majukan jam dunia di halaman Beranda atau pilih preset <strong>09:00 Sleman (Lahar)</strong> / <strong>13:30 DIY (+Banjir Opak)</strong> di atas.
          </p>
        </div>
      )}

      {/* Catatan Kejujuran */}
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-[11px] text-slate-600 flex items-start gap-2">
        <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          Seluruh angka poligon bahaya dan jumlah terdampak di atas adalah <strong>SIMULASI konseptual</strong> (<code>probability_validated=false</code>) untuk kalibrasi skenario latihan &ldquo;Satu Hari di MDMC DIY&rdquo;.
        </span>
      </div>
    </div>
  );
}
