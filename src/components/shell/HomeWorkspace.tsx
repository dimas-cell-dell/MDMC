"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import type { FeatureCollection, LineString } from "geojson";
import {
  AlertTriangle,
  Archive,
  BellRing,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Filter,
  FlaskConical,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Smartphone,
  X,
} from "lucide-react";
import { useAppMode, isLiveFetchAllowed } from "@/contexts/AppModeContext";
import { useMdis } from "@/components/shell/MdisProvider";
import { StorageBanner } from "@/components/StorageBanner";
import {
  mergeSelectedIncidentSilently,
  useLiveIncidentPolling,
} from "@/hooks/useLiveIncidentPolling";
import {
  DIY_DEFAULT_CENTER,
  DIY_FOCUS_ZOOM,
  INDONESIA_CENTER,
  INDONESIA_ZOOM,
  RadarCommandMap,
  type SelectedIncidentMapIntel,
} from "@/components/radar/RadarCommandMap";
import {
  IncidentCommandDrawer,
  type DrawerTab,
} from "@/components/radar/IncidentCommandDrawer";
import { OsintQuickModal } from "@/components/radar/OsintQuickModal";
import { NewsFilterAuditModal } from "@/components/radar/NewsFilterAuditModal";

// N22-1: panel Pemantauan Dini dimuat malas (chunk terpisah) agar JS awal Beranda tidak membesar.
const EarlyWarningDialog = dynamic(() => import("@/components/hydro/EarlyWarningDialog").then((m) => m.EarlyWarningDialog), {
  ssr: false,
});
import type {
  HazardType,
  IncidentRecord,
  IncidentRegionScope,
  LivePeriodFilter,
} from "@/lib/types/incident";
import { liveImpactHeadline } from "@/lib/live/impact/impactHeadline";
import {
  HAZARD_LABELS_ID,
  SEVERITY_BADGE_MAP,
  filterLiveIncidentsByTier,
  filterLiveIncidentsForMap,
  getLifecycleVisualMeta,
  getTrustTierVisualMeta,
  isUnverifiedTier3,
  type LiveTrustTierFilter,
} from "@/lib/radar/commandHelpers";

type LiveSourceFilter = "ALL" | "BMKG" | "BERITA" | "RELAWAN_OSINT";
type SimHazardFilter = "all" | HazardType;

const SIM_HAZARD_FILTERS: ReadonlyArray<{ key: SimHazardFilter; label: string }> = [
  { key: "all", label: "Semua" },
  { key: "banjir", label: "Banjir" },
  { key: "banjir_bandang", label: "B. Bandang" },
  { key: "lahar_dingin", label: "Lahar" },
  { key: "longsor", label: "Longsor" },
  { key: "gempa", label: "Gempa" },
  { key: "tsunami", label: "Tsunami" },
  { key: "likuifaksi", label: "Likuifaksi" },
  { key: "erupsi", label: "Erupsi" },
  { key: "cuaca_ekstrem", label: "Cuaca" },
  { key: "gelombang_ekstrem", label: "Gelombang" },
  { key: "kekeringan", label: "Kering" },
  { key: "karhutla", label: "Karhutla" },
];

const SIM_CHECKPOINTS = ["05:45", "09:00", "13:20", "22:00"] as const;

const LIVE_PERIOD_OPTIONS: ReadonlyArray<{ key: LivePeriodFilter; label: string }> = [
  { key: "LIVE", label: "LIVE" },
  { key: "6H", label: "6J" },
  { key: "24H", label: "24J" },
  { key: "7D", label: "7H" },
  { key: "30D", label: "30H" },
];

function isAuthoritySourceType(sourceType: IncidentRecord["sourceType"]): boolean {
  return (
    sourceType === "BMKG" ||
    sourceType === "USGS" ||
    sourceType === "BNPB" ||
    sourceType === "PVMBG" ||
    sourceType === "VAAC"
  );
}

function extractHhmm(iso: string): string {
  const m = /T(\d{2}:\d{2})/.exec(iso);
  return m?.[1] ?? "09:00";
}

export function HomeWorkspace() {
  const { mode: appMode, isLive, isTourStage, modeHydrated } = useAppMode();
  const { apiFetch } = useMdis();

  // Filter aktif (cakupan wilayah DIY vs Nasional + Periode + Trust Tier + sumber/jenis bencana + siklus hidup N13)
  const [livePeriodFilter, setLivePeriodFilter] = useState<LivePeriodFilter>("LIVE");
  const [earlyWarningOpen, setEarlyWarningOpen] = useState(false);

  // Silent Polling 60 Detik Mode Live (terisolasi penuh; MATI TOTAL di Mode Simulasi & /tur)
  const livePolling = useLiveIncidentPolling({
    mode: appMode,
    modeHydrated,
    isTourStage,
    period: livePeriodFilter,
  });
  const livePayload = livePolling.payload;
  const refreshing = livePolling.isRefreshing;

  // State Insiden Mode Simulasi (terisolasi penuh)
  const [simIncidents, setSimIncidents] = useState<IncidentRecord[]>([]);
  const [simWorldTime, setSimWorldTime] = useState<string>("2026-12-07T09:00:00+07:00");
  const [loadingSimIncidents, setLoadingSimIncidents] = useState<boolean>(false);
  const [simClockBusy, setSimClockBusy] = useState<boolean>(false);
  const loadingIncidents = isLive
    ? livePolling.isInitialLoading
    : loadingSimIncidents;

  const [regionScope, setRegionScope] = useState<IncidentRegionScope>("DIY");
  const [liveTierFilter, setLiveTierFilter] = useState<LiveTrustTierFilter>("ALL");
  const [liveSourceFilter, setLiveSourceFilter] = useState<LiveSourceFilter>("ALL");
  const [showMonitoringLayer, setShowMonitoringLayer] = useState<boolean>(false);
  const [showUnverifiedTier3Layer, setShowUnverifiedTier3Layer] =
    useState<boolean>(false);
  const [liveListTab, setLiveListTab] = useState<"active" | "queue" | "archived">(
    "active"
  );
  const [simHazardFilter, setSimHazardFilter] = useState<SimHazardFilter>("all");

  // Interaksi Peta & Command Drawer (Sinkron Lingkaran A <-> Lingkaran B)
  const [selectedIncident, setSelectedIncident] = useState<IncidentRecord | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("dampak");
  const [selectedIncidentIntel, setSelectedIncidentIntel] =
    useState<SelectedIncidentMapIntel | null>(null);
  const [incidentsCollapsed, setIncidentsCollapsed] = useState<boolean>(false);
  const [qrdRouteGeoJson, setQrdRouteGeoJson] =
    useState<FeatureCollection<LineString> | null>(null);
  const [flyToTarget, setFlyToTarget] = useState<{
    lng: number;
    lat: number;
    zoom?: number;
    seq: number;
  } | null>(null);
  const [kalurahanCenters, setKalurahanCenters] = useState<
    Record<string, [number, number]>
  >({});

  // Modal OSINT & Modal Log Saringan (hanya di Mode Live)
  const [osintModalOpen, setOsintModalOpen] = useState<boolean>(false);
  const [filterAuditModalOpen, setFilterAuditModalOpen] = useState<boolean>(false);
  const focusedUrlIncidentRef = useRef<string | null>(null);

  // Bersihkan pilihan insiden & rute saat beralih Mode Live <-> Mode Simulasi (Isolasi Ketat)
  useEffect(() => {
    setSelectedIncident(null);
    setSelectedIncidentIntel(null);
    setDrawerTab("dampak");
    setQrdRouteGeoJson(null);
    setOsintModalOpen(false);
    setFilterAuditModalOpen(false);
    setShowMonitoringLayer(false);
    setShowUnverifiedTier3Layer(false);
    setLiveListTab("active");
    setLivePeriodFilter("LIVE");
  }, [appMode]);

  // Dukungan deep-link `/?focusIncident=<id>` dari direktori /kejadian (termasuk arsip 7H/30H)
  useEffect(() => {
    if (!isLive || !modeHydrated || typeof window === "undefined") return;
    const focusId = new URLSearchParams(window.location.search).get("focusIncident");
    if (!focusId || focusedUrlIncidentRef.current === focusId) return;

    const focusTarget = (target: IncidentRecord) => {
      focusedUrlIncidentRef.current = focusId;
      setRegionScope(target.regionScope ?? "DIY");
      setSelectedIncident(target);
      setDrawerTab("dampak");
      setFlyToTarget((prev) => ({
        lng: target.coordinates[0],
        lat: target.coordinates[1],
        zoom: (target.regionScope ?? "DIY") === "NASIONAL" ? 9.0 : 12.0,
        seq: (prev?.seq ?? 0) + 1,
      }));
    };

    const inLivePayload = livePayload?.incidents.find((inc) => inc.id === focusId);
    if (inLivePayload) {
      focusTarget(inLivePayload);
      return;
    }

    if (!livePayload) return;
    focusedUrlIncidentRef.current = focusId;
    let cancelled = false;
    fetch(`/api/v1/live/incidents/${encodeURIComponent(focusId)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { ok?: boolean; incident?: IncidentRecord } | null) => {
        if (!cancelled && body?.ok && body.incident) {
          focusTarget(body.incident);
        }
      })
      .catch(() => {
        // Abaikan jika arsip tidak tersedia
      });

    return () => {
      cancelled = true;
    };
  }, [isLive, modeHydrated, livePayload]);

  // Silent background merge ke Command Drawer saat data polling baru masuk (tidak menutup drawer/mengubah zoom)
  useEffect(() => {
    if (!isLive || !livePayload) return;
    setSelectedIncident((prev) =>
      mergeSelectedIncidentSilently(prev, livePayload.incidents)
    );
  }, [isLive, livePayload]);

  const loadSimulationIncidents = useCallback(async () => {
    if (isLiveFetchAllowed(appMode)) return;
    setLoadingSimIncidents(true);
    try {
      const [incRes, stateRes] = await Promise.all([
        fetch("/api/v1/sim/incidents", { cache: "no-store" }),
        fetch("/api/v1/world/state", { cache: "no-store" }),
      ]);
      if (incRes.ok) {
        const body = (await incRes.json()) as {
          ok: boolean;
          worldTime?: string;
          incidents?: IncidentRecord[];
        };
        if (body.ok && Array.isArray(body.incidents)) {
          setSimIncidents(body.incidents);
          if (body.worldTime) {
            setSimWorldTime(body.worldTime);
          }
        }
      }
      if (stateRes.ok) {
        const st = (await stateRes.json()) as { ok: boolean; currentTime?: string };
        if (st.ok && st.currentTime) {
          setSimWorldTime(st.currentTime);
        }
      }
    } catch {
      // Tetap aman saat luring
    } finally {
      setLoadingSimIncidents(false);
    }
  }, [appMode]);

  useEffect(() => {
    if (!modeHydrated) return;
    if (isLive) {
      // Isolasi: saat Live, kosongkan state simulasi (Live API ditangani useLiveIncidentPolling)
      setSimIncidents([]);
    } else {
      // Isolasi: saat Simulasi, hanya panggil Sim API
      void loadSimulationIncidents();
    }
  }, [modeHydrated, isLive, loadSimulationIncidents]);

  const handleRegionScopeChange = useCallback(
    (nextScope: IncidentRegionScope, alsoFlyCamera = false) => {
      setRegionScope(nextScope);
      setSelectedIncident((prev) =>
        prev && (prev.regionScope ?? "DIY") !== nextScope ? null : prev
      );
      setQrdRouteGeoJson(null);
      if (alsoFlyCamera) {
        const targetCenter =
          nextScope === "NASIONAL" ? INDONESIA_CENTER : DIY_DEFAULT_CENTER;
        const targetZoom =
          nextScope === "NASIONAL" ? INDONESIA_ZOOM : DIY_FOCUS_ZOOM;
        setFlyToTarget((prev) => ({
          lng: targetCenter[0],
          lat: targetCenter[1],
          zoom: targetZoom,
          seq: (prev?.seq ?? 0) + 1,
        }));
      }
    },
    []
  );

  // Filter awal berdasarkan cakupan wilayah (Fokus DIY vs Nasional) & siklus hidup N13
  const scopedLiveAll = useMemo<IncidentRecord[]>(() => {
    const allLive = livePayload?.incidents ?? [];
    return allLive.filter((inc) => (inc.regionScope ?? "DIY") === regionScope);
  }, [livePayload, regionScope]);

  const scopedLifecycleCounts = useMemo(() => {
    let aktif = 0;
    let perluVerifikasi = 0;
    let pemantauan = 0;
    let selesai = 0;
    for (const inc of scopedLiveAll) {
      const st = inc.lifecycleStatus ?? "AKTIF_TERKONFIRMASI";
      if (st === "SELESAI_ARSIP") {
        selesai += 1;
      } else if (st === "PEMANTAUAN_LANJUTAN") {
        pemantauan += 1;
      } else if (st === "PERLU_VERIFIKASI" || isUnverifiedTier3(inc)) {
        perluVerifikasi += 1;
      } else if (st === "AKTIF_TERKONFIRMASI") {
        aktif += 1;
      }
    }
    return { aktif, perluVerifikasi, pemantauan, selesai };
  }, [scopedLiveAll]);

  const totalRejectedCount =
    livePayload?.lifecycleCounts?.ditolak ??
    livePayload?.rejectedAudit?.length ??
    0;

  // Secara default peta utama HANYA menampilkan Tier 1 & Tier 2 (AKTIF_TERKONFIRMASI).
  // Sinyal Tier 3 (PERLU_VERIFIKASI) tersembunyi di peta kecuali toggle opsional ON atau filter Tier 3 aktif.
  const includeTier3OnMap =
    showUnverifiedTier3Layer || liveTierFilter === "TIER_3_PERLU_VERIFIKASI";

  const scopedLiveIncidents = useMemo<IncidentRecord[]>(() => {
    return filterLiveIncidentsForMap(scopedLiveAll, {
      showMonitoring: showMonitoringLayer,
      showUnverifiedTier3: includeTier3OnMap,
    });
  }, [scopedLiveAll, showMonitoringLayer, includeTier3OnMap]);

  // Antrean Verifikasi: seluruh item Tier 3 (PERLU_VERIFIKASI) di wilayah aktif
  const scopedLiveQueue = useMemo<IncidentRecord[]>(() => {
    return scopedLiveAll.filter((inc) => {
      const st = inc.lifecycleStatus ?? "AKTIF_TERKONFIRMASI";
      if (st === "SELESAI_ARSIP" || st === "DITOLAK_NON_KEJADIAN" || st === "PEMANTAUAN_LANJUTAN") {
        return false;
      }
      return st === "PERLU_VERIFIKASI" || isUnverifiedTier3(inc);
    });
  }, [scopedLiveAll]);

  const scopedLiveArchived = useMemo<IncidentRecord[]>(() => {
    return scopedLiveAll.filter(
      (inc) => inc.lifecycleStatus === "SELESAI_ARSIP"
    );
  }, [scopedLiveAll]);

  const otherRegionLiveCount = useMemo<number>(() => {
    const allLive = livePayload?.incidents ?? [];
    const otherScoped = allLive.filter(
      (inc) => (inc.regionScope ?? "DIY") !== regionScope
    );
    return filterLiveIncidentsForMap(otherScoped, {
      showMonitoring: showMonitoringLayer,
      showUnverifiedTier3: false,
    }).length;
  }, [livePayload, regionScope, showMonitoringLayer]);

  const scopedLiveCounts = useMemo(() => {
    let bmkg = 0;
    let berita = 0;
    let relawanOsint = 0;
    let tier1 = 0;
    let tier2 = 0;
    const tier3 = scopedLiveQueue.length;
    for (const inc of scopedLiveIncidents) {
      if (isAuthoritySourceType(inc.sourceType)) bmkg += 1;
      else if (inc.sourceType === "BERITA" || inc.sourceType === "KEMANUSIAAN") {
        berita += 1;
      } else if (inc.sourceType === "RELAWAN" || inc.sourceType === "OSINT") {
        relawanOsint += 1;
      }

      if (inc.trustTier === "TIER_1_OTORITAS") tier1 += 1;
      else if (inc.trustTier === "TIER_2_TERKONFIRMASI") tier2 += 1;
    }
    return {
      all: scopedLiveIncidents.length,
      bmkg,
      berita,
      relawanOsint,
      tier1,
      tier2,
      tier3,
    };
  }, [scopedLiveIncidents, scopedLiveQueue.length]);

  const scopedSimIncidents = useMemo<IncidentRecord[]>(() => {
    return simIncidents.filter((inc) => (inc.regionScope ?? "DIY") === regionScope);
  }, [simIncidents, regionScope]);

  const applyLiveTierAndSourceFilter = useCallback(
    (items: readonly IncidentRecord[]): IncidentRecord[] => {
      const tierFiltered = filterLiveIncidentsByTier(items, liveTierFilter);
      if (liveSourceFilter === "ALL") return tierFiltered;
      if (liveSourceFilter === "BMKG") {
        return tierFiltered.filter((i) => isAuthoritySourceType(i.sourceType));
      }
      if (liveSourceFilter === "BERITA") {
        return tierFiltered.filter(
          (i) => i.sourceType === "BERITA" || i.sourceType === "KEMANUSIAAN"
        );
      }
      if (liveSourceFilter === "RELAWAN_OSINT") {
        return tierFiltered.filter(
          (i) => i.sourceType === "RELAWAN" || i.sourceType === "OSINT"
        );
      }
      return tierFiltered.filter((i) => i.sourceType === liveSourceFilter);
    },
    [liveTierFilter, liveSourceFilter]
  );

  // Pin yang tampil di Peta Radar (Mode Live default HANYA AKTIF_TERKONFIRMASI; + PEMANTAUAN_LANJUTAN jika toggle ON)
  const displayedIncidents = useMemo<IncidentRecord[]>(() => {
    if (isLive) {
      return applyLiveTierAndSourceFilter(scopedLiveIncidents);
    }

    if (simHazardFilter === "all") return scopedSimIncidents;
    return scopedSimIncidents.filter((i) => i.hazard === simHazardFilter);
  }, [
    isLive,
    applyLiveTierAndSourceFilter,
    scopedLiveIncidents,
    scopedSimIncidents,
    simHazardFilter,
  ]);

  const displayedQueueIncidents = useMemo<IncidentRecord[]>(() => {
    if (!isLive) return [];
    if (liveSourceFilter === "ALL") return scopedLiveQueue;
    if (liveSourceFilter === "BMKG") {
      return scopedLiveQueue.filter((i) => isAuthoritySourceType(i.sourceType));
    }
    if (liveSourceFilter === "BERITA") {
      return scopedLiveQueue.filter(
        (i) => i.sourceType === "BERITA" || i.sourceType === "KEMANUSIAAN"
      );
    }
    if (liveSourceFilter === "RELAWAN_OSINT") {
      return scopedLiveQueue.filter(
        (i) => i.sourceType === "RELAWAN" || i.sourceType === "OSINT"
      );
    }
    return scopedLiveQueue;
  }, [isLive, liveSourceFilter, scopedLiveQueue]);

  const displayedArchivedIncidents = useMemo<IncidentRecord[]>(() => {
    if (!isLive) return [];
    return applyLiveTierAndSourceFilter(scopedLiveArchived);
  }, [isLive, applyLiveTierAndSourceFilter, scopedLiveArchived]);

  const displayedListIncidents = useMemo<IncidentRecord[]>(() => {
    if (isLive && liveListTab === "archived") {
      return displayedArchivedIncidents;
    }
    if (isLive && liveListTab === "queue") {
      return displayedQueueIncidents;
    }
    return displayedIncidents;
  }, [
    isLive,
    liveListTab,
    displayedArchivedIncidents,
    displayedQueueIncidents,
    displayedIncidents,
  ]);

  const handleSelectIncident = useCallback((incident: IncidentRecord) => {
    setSelectedIncident(incident);
    setSelectedIncidentIntel(null);
    setDrawerTab("dampak");
    setQrdRouteGeoJson(null);
    const isNational = (incident.regionScope ?? "DIY") === "NASIONAL";
    setFlyToTarget((prev) => ({
      lng: incident.coordinates[0],
      lat: incident.coordinates[1],
      zoom: isNational ? 8.5 : 11.8,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  const handleFocusKalurahan = useCallback(
    (kalName: string, fallbackCoords: [number, number]) => {
      const found = kalurahanCenters[kalName.trim().toLowerCase()];
      const coords = found ?? fallbackCoords;
      setFlyToTarget((prev) => ({
        lng: coords[0],
        lat: coords[1],
        zoom: 12.6,
        seq: (prev?.seq ?? 0) + 1,
      }));
    },
    [kalurahanCenters]
  );

  const handleAdvanceSimClock = useCallback(
    async (hhmm: string) => {
      setSimClockBusy(true);
      try {
        await apiFetch("/api/v1/world/advance", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ to: hhmm }),
        });
        await loadSimulationIncidents();
      } finally {
        setSimClockBusy(false);
      }
    },
    [apiFetch, loadSimulationIncidents]
  );

  const handleResetSimClock = useCallback(async () => {
    setSimClockBusy(true);
    try {
      await apiFetch("/api/v1/world/reset", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ seed: 2026 }),
      });
      await loadSimulationIncidents();
    } finally {
      setSimClockBusy(false);
    }
  }, [apiFetch, loadSimulationIncidents]);

  const handleOsintCreated = useCallback(
    (created: IncidentRecord) => {
      setRegionScope(created.regionScope ?? "DIY");
      setLiveTierFilter("ALL");
      setLiveSourceFilter("ALL");
      if (isUnverifiedTier3(created)) {
        setLiveListTab("queue");
      }
      void livePolling.refreshNow();
      handleSelectIncident(created);
    },
    [livePolling.refreshNow, handleSelectIncident]
  );

  const handleIncidentVerified = useCallback(
    (updated: IncidentRecord) => {
      setSelectedIncident(updated);
      livePolling.updatePayload((prev) =>
        prev
          ? {
              ...prev,
              incidents: prev.incidents.map((item) =>
                item.id === updated.id ? updated : item
              ),
            }
          : prev
      );
      void livePolling.refreshNow();
    },
    [livePolling.updatePayload, livePolling.refreshNow]
  );

  const handleIncidentGroundCheckUpdated = useCallback(
    (updated: IncidentRecord) => {
      setSelectedIncident(updated);
      livePolling.updatePayload((prev) =>
        prev
          ? {
              ...prev,
              incidents: prev.incidents.map((item) =>
                item.id === updated.id ? updated : item
              ),
            }
          : prev
      );
    },
    [livePolling.updatePayload]
  );

  const handleIncidentLifecycleUpdated = useCallback(
    (updated: IncidentRecord) => {
      if (updated.lifecycleStatus === "DITOLAK_NON_KEJADIAN") {
        setSelectedIncident(null);
        setSelectedIncidentIntel(null);
        setQrdRouteGeoJson(null);
        livePolling.updatePayload((prev) => {
          if (!prev) return prev;
          const nextIncidents = prev.incidents.filter(
            (item) => item.id !== updated.id
          );
          return {
            ...prev,
            incidents: nextIncidents,
            lifecycleCounts: {
              aktif: nextIncidents.filter(
                (i) => i.lifecycleStatus === "AKTIF_TERKONFIRMASI"
              ).length,
              perluVerifikasi: nextIncidents.filter(
                (i) => i.lifecycleStatus === "PERLU_VERIFIKASI"
              ).length,
              pemantauan: nextIncidents.filter(
                (i) => i.lifecycleStatus === "PEMANTAUAN_LANJUTAN"
              ).length,
              selesai: nextIncidents.filter(
                (i) => i.lifecycleStatus === "SELESAI_ARSIP"
              ).length,
              ditolak: (prev.lifecycleCounts?.ditolak ?? 0) + 1,
            },
          };
        });
        void livePolling.refreshNow();
        return;
      }

      setSelectedIncident(updated);
      livePolling.updatePayload((prev) => {
        if (!prev) return prev;
        const nextIncidents = prev.incidents.map((item) =>
          item.id === updated.id ? updated : item
        );
        return {
          ...prev,
          incidents: nextIncidents,
          lifecycleCounts: {
            aktif: nextIncidents.filter(
              (i) => (i.lifecycleStatus ?? "AKTIF_TERKONFIRMASI") === "AKTIF_TERKONFIRMASI"
            ).length,
            perluVerifikasi: nextIncidents.filter(
              (i) => i.lifecycleStatus === "PERLU_VERIFIKASI"
            ).length,
            pemantauan: nextIncidents.filter(
              (i) => i.lifecycleStatus === "PEMANTAUAN_LANJUTAN"
            ).length,
            selesai: nextIncidents.filter(
              (i) => i.lifecycleStatus === "SELESAI_ARSIP"
            ).length,
            ditolak: prev.lifecycleCounts?.ditolak ?? 0,
          },
        };
      });
      void livePolling.refreshNow();
    },
    [livePolling.updatePayload, livePolling.refreshNow]
  );

  // Slot filter di Pojok Kiri Atas (terintegrasi bersih dalam kotak Layer Peta Radar)
  const topLeftExtraSlot = isLive ? (
    <div data-testid="live-source-filter-panel" className="space-y-2">
      {/* N21-1: spanduk jujur bila riwayat Live tidak dijamin persisten (tidak tampil bila persisten). */}
      <StorageBanner testId="live-storage-banner" compact />

      {/* N22-1: Pemantauan Dini hidrologi & cuaca (hujan model + debit sungai model) */}
      <button
        type="button"
        data-testid="btn-open-early-warning"
        onClick={() => setEarlyWarningOpen(true)}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-bold text-sky-900 hover:bg-sky-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
      >
        Pemantauan Dini (hujan & debit DAS)
      </button>

      {/* Filter Trust Tier 3 Lapis Kepercayaan */}
      <div data-testid="live-trust-tier-filter" className="space-y-1">
        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-slate-600">
          <span>
            Trust Tier · {regionScope === "DIY" ? "DIY" : "Indonesia"}
          </span>
          <button
            type="button"
            data-testid="btn-refresh-live-incidents"
            disabled={refreshing}
            onClick={() => void livePolling.refreshNow()}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-2.5 w-2.5 ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Segarkan
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1 text-[10px]">
          {(
            [
              {
                key: "ALL",
                testId: "filter-tier-all",
                label: `Semua (${scopedLiveCounts.all})`,
                activeClass: "border-slate-900 bg-slate-900 text-white",
                dotClass: "bg-slate-400",
              },
              {
                key: "TIER_1_OTORITAS",
                testId: "filter-tier-1",
                label: `Tier 1 Otoritas (${scopedLiveCounts.tier1})`,
                activeClass: "border-emerald-700 bg-emerald-700 text-white",
                dotClass: "bg-emerald-500",
              },
              {
                key: "TIER_2_TERKONFIRMASI",
                testId: "filter-tier-2",
                label: `Tier 2 Multi-Media (${scopedLiveCounts.tier2})`,
                activeClass: "border-amber-500 bg-amber-400 text-slate-950 font-bold",
                dotClass: "bg-amber-500",
              },
              {
                key: "TIER_3_PERLU_VERIFIKASI",
                testId: "filter-tier-3",
                label: `Tier 3 Sinyal Awal (${scopedLiveCounts.tier3})`,
                activeClass: "border-slate-700 bg-slate-700 text-white",
                dotClass: "border border-dashed border-slate-500 bg-slate-200",
              },
            ] as const
          ).map((item) => {
            const active = liveTierFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                data-testid={item.testId}
                aria-pressed={active}
                onClick={() => {
                  setLiveTierFilter(item.key);
                  if (item.key === "TIER_3_PERLU_VERIFIKASI") {
                    setLiveListTab("queue");
                  } else if (liveListTab === "queue") {
                    setLiveListTab("active");
                  }
                }}
                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-1 font-semibold truncate transition ${
                  active
                    ? item.activeClass
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    active ? "bg-current opacity-80" : item.dotClass
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter Sumber Live */}
      <div className="space-y-1 border-t border-slate-100 pt-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
          Filter Sumber ({regionScope === "DIY" ? "DIY" : "Nasional"})
        </div>
        <div className="grid grid-cols-2 gap-1 text-[10px]">
          {(
            [
              {
                key: "ALL",
                label: `Semua (${scopedLiveCounts.all})`,
              },
              {
                key: "BMKG",
                label: `Otoritas (${scopedLiveCounts.bmkg})`,
              },
              {
                key: "BERITA",
                label: `Berita/GDACS (${scopedLiveCounts.berita})`,
              },
              {
                key: "RELAWAN_OSINT",
                label: `Relawan/OSINT (${scopedLiveCounts.relawanOsint})`,
              },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              data-testid={`filter-live-${item.key.toLowerCase()}`}
              onClick={() => setLiveSourceFilter(item.key)}
              className={`rounded-md border px-2 py-1 font-semibold truncate transition ${
                liveSourceFilter === item.key
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Siklus Hidup & Audit Saringan Berita (Fase N13) */}
      <div
        data-testid="live-lifecycle-controls"
        className="space-y-1 border-t border-slate-100 pt-1.5"
      >
        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
          Siklus Hidup &amp; Audit Saringan
        </div>
        <div className="space-y-1 text-[10px]">
          <button
            type="button"
            data-testid="toggle-live-unverified-tier3"
            aria-pressed={showUnverifiedTier3Layer}
            onClick={() => setShowUnverifiedTier3Layer((v) => !v)}
            className={`w-full flex items-center justify-between gap-1 rounded-md border px-2 py-1 font-semibold transition ${
              showUnverifiedTier3Layer
                ? "border-amber-600 bg-amber-500 text-slate-950 font-bold"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <span className="inline-flex items-center gap-1 truncate">
              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              Tampilkan Sinyal Belum Diverifikasi ({scopedLifecycleCounts.perluVerifikasi})
            </span>
            <span className="shrink-0 font-mono text-[9px] font-bold">
              {showUnverifiedTier3Layer ? "ON" : "OFF"}
            </span>
          </button>

          <button
            type="button"
            data-testid="toggle-live-monitoring"
            aria-pressed={showMonitoringLayer}
            onClick={() => setShowMonitoringLayer((v) => !v)}
            className={`w-full flex items-center justify-between gap-1 rounded-md border px-2 py-1 font-semibold transition ${
              showMonitoringLayer
                ? "border-slate-600 bg-slate-700 text-white"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <span className="inline-flex items-center gap-1 truncate">
              <Eye className="h-3 w-3 shrink-0" aria-hidden="true" />
              Pemantauan Lanjutan ({scopedLifecycleCounts.pemantauan})
            </span>
            <span className="shrink-0 font-mono text-[9px] font-bold">
              {showMonitoringLayer ? "ON" : "OFF"}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              data-testid="btn-live-archived-tab"
              aria-pressed={liveListTab === "archived"}
              onClick={() => {
                setLiveListTab((prev) =>
                  prev === "archived" ? "active" : "archived"
                );
                setIncidentsCollapsed(false);
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-md border px-1.5 py-1 font-semibold truncate transition ${
                liveListTab === "archived"
                  ? "border-zinc-800 bg-zinc-800 text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Archive className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Riwayat / Selesai ({scopedLifecycleCounts.selesai})
              </span>
            </button>

            <button
              type="button"
              data-testid="btn-open-filter-audit-modal"
              onClick={() => setFilterAuditModalOpen(true)}
              className="inline-flex items-center justify-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-1.5 py-1 font-bold text-rose-900 hover:bg-rose-100 truncate transition"
            >
              <Filter className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Log Saringan ({totalRejectedCount} ditolak)
              </span>
            </button>
          </div>
        </div>
      </div>

      <button
        type="button"
        data-testid="btn-open-osint-modal"
        onClick={() => setOsintModalOpen(true)}
        className="w-full inline-flex items-center justify-center gap-1 rounded-md border border-emerald-600 bg-emerald-50 px-2 py-1.5 text-[11px] font-bold text-emerald-950 hover:bg-emerald-100 transition"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Catat Sinyal Medsos/OSINT
      </button>
    </div>
  ) : (
    <div data-testid="sim-hazard-filter-panel" className="space-y-1.5">
      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-amber-900">
        <span className="inline-flex items-center gap-1">
          <FlaskConical className="h-3 w-3" aria-hidden="true" />
          {regionScope === "DIY"
            ? "Skenario & Kasus Latihan DIY"
            : "12 Skenario Bencana Nasional"}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1 text-[10px]">
        {SIM_HAZARD_FILTERS.map((item) => {
          const btnLabel =
            item.key === "all"
              ? `Semua (${scopedSimIncidents.length})`
              : item.label;
          return (
            <button
              key={item.key}
              type="button"
              data-testid={`filter-sim-${item.key}`}
              onClick={() => {
                setSimHazardFilter(item.key);
                if (item.key !== "all") {
                  const match = scopedSimIncidents.find(
                    (inc) => inc.hazard === item.key
                  );
                  if (match) {
                    handleSelectIncident(match);
                  }
                }
              }}
              className={`rounded-md border px-1.5 py-1 font-semibold truncate transition ${
                item.key === "all" ? "col-span-3" : ""
              } ${
                simHazardFilter === item.key
                  ? "border-amber-500 bg-amber-400 text-slate-950 font-bold"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {btnLabel}
            </button>
          );
        })}
      </div>
      <Link
        href="/simulasi-relawan"
        data-testid="btn-open-mobile-sim"
        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/60 bg-gradient-to-r from-[#060A13] to-[#131C31] px-2 py-1.5 text-[10.5px] font-extrabold text-emerald-300 shadow-xs hover:border-emerald-400 hover:text-emerald-200 transition"
      >
        <Smartphone className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
        Simulasi HP Relawan
      </Link>
    </div>
  );

  // Slot timeline jam dunia Simulasi di Tengah Bawah (kontras gelap ala Zoom Earth)
  const simTimelineExtraSlot = !isLive ? (
    <div className="hidden md:inline-flex items-center gap-1 border-l border-white/20 pl-2">
      {SIM_CHECKPOINTS.map((hhmm) => (
        <button
          key={hhmm}
          type="button"
          disabled={simClockBusy}
          data-testid={`sim-clock-jump-${hhmm.replace(":", "")}`}
          onClick={() => void handleAdvanceSimClock(hhmm)}
          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition ${
            extractHhmm(simWorldTime) === hhmm
              ? "bg-amber-400 text-slate-950"
              : "bg-white/10 text-slate-200 hover:bg-white/20"
          }`}
        >
          {hhmm}
        </button>
      ))}
      <button
        type="button"
        disabled={simClockBusy}
        aria-label="Reset jam dunia simulasi ke 05:30"
        data-testid="sim-clock-reset-btn"
        onClick={() => void handleResetSimClock()}
        className="inline-flex items-center gap-0.5 rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-slate-100 hover:bg-white/20 disabled:opacity-50"
      >
        <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
        Reset
      </button>
    </div>
  ) : null;

  const viewportHeightClass = isTourStage
    ? "h-[calc(100vh-16px)] min-h-[520px]"
    : "h-[calc(100dvh-84px)] min-h-[480px]";

  return (
    <div
      data-testid="map-diy-card"
      data-home-mode={appMode}
      className={`relative w-full overflow-hidden bg-slate-900 ${viewportHeightClass}`}
    >
      {/* Kanvas Peta Radar Penuh (100% area utama) */}
      <RadarCommandMap
        mode={appMode}
        incidents={displayedIncidents}
        selectedIncidentId={selectedIncident?.id ?? null}
        onSelectIncident={handleSelectIncident}
        qrdRouteGeoJson={qrdRouteGeoJson}
        simClockHhmm={extractHhmm(simWorldTime)}
        heightClassName="h-full"
        showFloatingControls={true}
        flyToTarget={flyToTarget}
        topLeftExtraSlot={topLeftExtraSlot}
        simTimelineExtraSlot={simTimelineExtraSlot}
        rightDrawerOpen={selectedIncident !== null}
        onKalurahanCentersReady={setKalurahanCenters}
        regionScope={regionScope}
        onRegionScopeChange={(next) => handleRegionScopeChange(next, false)}
        selectedIncidentIntel={selectedIncidentIntel}
        onQuickActionFromMap={(action) => setDrawerTab(action)}
        vaacAdvisories={livePayload?.vaacAdvisories}
        volcanoCatalog={livePayload?.pvmbgCatalog}
      />

      {/* Pil Mengambang Filter Periode Pantauan (Obsidian Glass ala Disaster Radar: LIVE / 6J / 24J / 7H / 30H) */}
      {isLive && !isTourStage && (
        <div
          data-testid="live-period-filter"
          role="group"
          aria-label="Filter periode pantauan kejadian live dan arsip"
          className="absolute left-3 md:left-[296px] top-[54px] z-10 inline-flex items-center gap-1 rounded-full border border-white/20 bg-slate-950/90 px-2.5 py-1 text-[11px] text-slate-200 shadow-xl backdrop-blur-md"
        >
          <span className="hidden sm:inline-flex items-center gap-1 pr-1 text-[10px] font-semibold text-slate-400">
            <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
            Periode:
          </span>
          {LIVE_PERIOD_OPTIONS.map((opt) => {
            const active = livePeriodFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                data-testid={`filter-period-${opt.key}`}
                aria-pressed={active}
                onClick={() => setLivePeriodFilter(opt.key)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold transition ${
                  active
                    ? opt.key === "LIVE"
                      ? "bg-orange-500 text-slate-950 shadow-sm"
                      : "bg-emerald-700 text-white shadow-sm"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                {opt.key === "LIVE" && (
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      active ? "bg-white animate-pulse" : "bg-orange-400"
                    }`}
                  />
                )}
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Pojok Kiri Bawah (di atas tombol Legenda): Daftar Kejadian Aktif (Collapsible) */}
      <section
        aria-label="Daftar Kejadian Aktif"
        data-testid="active-incidents-panel"
        data-region-scope={regionScope}
        className="absolute bottom-[92px] md:bottom-[78px] left-3 z-10 w-[300px] max-w-[calc(100%-24px)] rounded-xl border border-slate-200/95 bg-white/95 shadow-lg backdrop-blur overflow-hidden"
      >
        <div
          className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
            isLive
              ? "bg-slate-900 text-white"
              : "bg-indigo-950 text-amber-200 border-b border-amber-400/40"
          }`}
        >
          <div className="flex items-center gap-1.5 font-bold">
            {isLive ? (
              <Radio className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            ) : (
              <FlaskConical className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            )}
            <span data-testid="active-incidents-header">
              {isLive
                ? `Kejadian Live ${regionScope === "DIY" ? "DIY" : "Nasional"} (${displayedIncidents.length})`
                : `Skenario Simulasi ${regionScope === "DIY" ? "DIY" : "Nasional"} (${
                    displayedIncidents.filter((i) => !i.id.startsWith("sim_kasus_")).length
                  })${
                    displayedIncidents.some((i) => i.id.startsWith("sim_kasus_"))
                      ? ` + ${displayedIncidents.filter((i) => i.id.startsWith("sim_kasus_")).length} kasus latihan`
                      : ""
                  }`}
            </span>
          </div>
          <button
            type="button"
            data-testid="toggle-incidents-panel"
            aria-label={
              incidentsCollapsed
                ? "Buka daftar kejadian aktif"
                : "Ciutkan daftar kejadian aktif"
            }
            onClick={() => setIncidentsCollapsed((v) => !v)}
            className="rounded p-0.5 hover:bg-white/15"
          >
            {incidentsCollapsed ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {!incidentsCollapsed && isLive && (
          <div
            role="tablist"
            aria-label="Tab daftar kejadian aktif, antrean verifikasi, dan riwayat selesai"
            className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 text-[10px] font-bold"
          >
            <button
              type="button"
              role="tab"
              aria-selected={liveListTab === "active"}
              data-testid="incidents-tab-active"
              onClick={() => {
                setLiveListTab("active");
                if (liveTierFilter === "TIER_3_PERLU_VERIFIKASI") {
                  setLiveTierFilter("ALL");
                }
              }}
              className={`px-1.5 py-1 transition truncate ${
                liveListTab === "active"
                  ? "border-b-2 border-emerald-700 bg-white text-emerald-900"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Aktif ({displayedIncidents.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={liveListTab === "queue"}
              data-testid="incidents-tab-queue"
              title="Antrean Verifikasi (Sinyal Media/OSINT Tier 3)"
              onClick={() => setLiveListTab("queue")}
              className={`px-1 py-1 text-[9.5px] leading-tight transition truncate ${
                liveListTab === "queue"
                  ? "border-b-2 border-amber-600 bg-white text-amber-950"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Antrean Verifikasi ({displayedQueueIncidents.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={liveListTab === "archived"}
              data-testid="incidents-tab-archived"
              onClick={() => setLiveListTab("archived")}
              className={`px-1.5 py-1 transition truncate ${
                liveListTab === "archived"
                  ? "border-b-2 border-zinc-800 bg-white text-zinc-900"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Riwayat ({displayedArchivedIncidents.length})
            </button>
          </div>
        )}

        {!incidentsCollapsed && (
          <div
            data-testid="active-incidents-list"
            className={`${isLive ? "max-h-[146px]" : "max-h-[168px]"} overflow-y-auto divide-y divide-slate-100`}
          >
            {loadingIncidents && displayedListIncidents.length === 0 ? (
              <div className="px-3 py-5 text-center text-[11px] text-slate-500">
                Memuat daftar kejadian {isLive ? "multi-sumber live" : "simulasi DIY"}...
              </div>
            ) : displayedListIncidents.length === 0 ? (
              <div
                data-testid="active-incidents-empty"
                className="px-3 py-4 text-center text-[11px] text-slate-600 space-y-2"
              >
                <p>
                  {isLive && liveListTab === "archived" ? (
                    <>
                      Belum ada riwayat kejadian selesai{" "}
                      <strong>{regionScope === "DIY" ? "di wilayah DIY" : "Nasional"}</strong>.
                    </>
                  ) : isLive && liveListTab === "queue" ? (
                    <>
                      Tidak ada sinyal media/OSINT yang menunggu verifikasi{" "}
                      <strong>{regionScope === "DIY" ? "di wilayah DIY" : "Nasional"}</strong>.
                    </>
                  ) : isLive &&
                    regionScope === "DIY" &&
                    liveSourceFilter === "ALL" &&
                    liveTierFilter === "ALL" ? (
                    <span
                      data-testid="diy-live-safe-status"
                      className="font-bold text-emerald-800"
                    >
                      Pantauan DIY Aman — 0 Kejadian Bencana Aktif Terkonfirmasi
                    </span>
                  ) : (
                    <>
                      Tidak ada kejadian{" "}
                      <strong>{regionScope === "DIY" ? "di wilayah DIY" : "Nasional"}</strong>{" "}
                      pada filter yang dipilih.
                    </>
                  )}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {isLive && liveListTab === "active" && displayedQueueIncidents.length > 0 && (
                    <button
                      type="button"
                      data-testid="btn-open-verification-queue-empty"
                      onClick={() => setLiveListTab("queue")}
                      className="rounded border border-amber-500 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-950 hover:bg-amber-100"
                    >
                      Antrean Verifikasi ({displayedQueueIncidents.length})
                    </button>
                  )}
                  {isLive && (liveListTab === "archived" || liveListTab === "queue") && (
                    <button
                      type="button"
                      onClick={() => {
                        setLiveListTab("active");
                        if (liveTierFilter === "TIER_3_PERLU_VERIFIKASI") {
                          setLiveTierFilter("ALL");
                        }
                      }}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Kembali ke Kejadian Aktif
                    </button>
                  )}
                  {((isLive &&
                    liveListTab === "active" &&
                    (liveSourceFilter !== "ALL" || liveTierFilter !== "ALL")) ||
                    (!isLive && simHazardFilter !== "all")) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (isLive) {
                          setLiveSourceFilter("ALL");
                          setLiveTierFilter("ALL");
                        } else {
                          setSimHazardFilter("all");
                        }
                      }}
                      className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Tampilkan Semua {regionScope === "DIY" ? "DIY" : "Nasional"}
                    </button>
                  )}
                  {isLive && liveListTab === "active" && otherRegionLiveCount > 0 && (
                    <button
                      type="button"
                      data-testid="btn-switch-other-region-empty"
                      onClick={() =>
                        handleRegionScopeChange(
                          regionScope === "DIY" ? "NASIONAL" : "DIY",
                          true
                        )
                      }
                      className="rounded border border-emerald-600 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-900 hover:bg-emerald-100"
                    >
                      Lihat{" "}
                      {regionScope === "DIY" ? "Nasional" : "Fokus DIY"} (
                      {otherRegionLiveCount})
                    </button>
                  )}
                </div>
              </div>
            ) : (
              displayedListIncidents.map((inc) => {
                const isSelected = selectedIncident?.id === inc.id;
                const sev = SEVERITY_BADGE_MAP[inc.severity];
                const tierMeta =
                  inc.mode === "live"
                    ? getTrustTierVisualMeta(inc.trustTier)
                    : null;
                const lifecycleStatus =
                  inc.mode === "live"
                    ? (inc.lifecycleStatus ?? "AKTIF_TERKONFIRMASI")
                    : "AKTIF_TERKONFIRMASI";
                const lifecycleMeta =
                  inc.mode === "live"
                    ? getLifecycleVisualMeta(lifecycleStatus)
                    : null;
                const corrCount = Math.max(
                  1,
                  inc.corroboratingSources?.length ?? 1
                );
                return (
                  <button
                    key={inc.id}
                    type="button"
                    data-testid={`incident-card-${inc.id}`}
                    data-trust-tier={inc.trustTier ?? "SIMULASI"}
                    data-lifecycle-status={lifecycleStatus}
                    onClick={() => handleSelectIncident(inc)}
                    className={`w-full px-3 py-2 text-left transition ${
                      isSelected
                        ? "bg-emerald-50 ring-1 ring-inset ring-emerald-500"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              lifecycleStatus === "PEMANTAUAN_LANJUTAN"
                                ? "bg-slate-500"
                                : lifecycleStatus === "SELESAI_ARSIP"
                                  ? "bg-zinc-400"
                                  : tierMeta
                                    ? tierMeta.chipDotClassName
                                    : ""
                            }`}
                            style={
                              tierMeta || inc.mode === "live"
                                ? undefined
                                : { backgroundColor: sev.dotColor }
                            }
                          />
                          <span className="truncate text-[11px] font-bold text-slate-900">
                            {inc.title}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-600">
                          {tierMeta && (
                            <span
                              data-testid={`incident-tier-badge-${inc.id}`}
                              className={`${tierMeta.badgeClassName} rounded px-1 py-0.2 text-[9px] font-bold`}
                            >
                              {inc.trustTier === "TIER_2_TERKONFIRMASI"
                                ? `T2 · ${corrCount} sumber`
                                : inc.trustTier === "TIER_1_OTORITAS"
                                  ? "T1 Otoritas"
                                  : "T3 Sinyal"}
                            </span>
                          )}
                          {lifecycleMeta &&
                            lifecycleStatus !== "AKTIF_TERKONFIRMASI" && (
                              <span
                                data-testid={`incident-lifecycle-badge-${inc.id}`}
                                className={`${lifecycleMeta.badgeClassName} rounded px-1 py-0.2 text-[9px] font-bold`}
                              >
                                {lifecycleMeta.shortLabel}
                              </span>
                            )}
                          {inc.mode === "live" &&
                            inc.confirmationState === "UNCONFIRMED_EARLY_WARNING" && (
                              <span className="rounded border border-amber-400 bg-amber-100 px-1 py-0.2 text-[9px] font-bold text-amber-950">
                                Perlu Konfirmasi
                              </span>
                            )}
                          {inc.mode === "live" &&
                            (inc.confirmationState === "ASSIGNED" ||
                              inc.confirmationState === "IN_PROGRESS") && (
                              <span className="rounded border border-sky-400 bg-sky-100 px-1 py-0.2 text-[9px] font-bold text-sky-950">
                                Relawan Ditugaskan
                              </span>
                            )}
                          {inc.mode === "live" &&
                            inc.confirmationState === "CONFIRMED_SAFE" && (
                              <span className="rounded border border-emerald-400 bg-emerald-50 px-1 py-0.2 text-[9px] font-bold text-emerald-900">
                                Aman
                              </span>
                            )}
                          <span className="rounded bg-slate-100 px-1 py-0.2 font-semibold text-slate-700">
                            {inc.sourceType}
                          </span>
                          <span>{HAZARD_LABELS_ID[inc.hazard]}</span>
                          <span>·</span>
                          {isUnverifiedTier3(inc) ? (
                            <span className="font-semibold text-amber-800">
                              Belum diverifikasi
                            </span>
                          ) : (
                            <span className="font-mono font-semibold text-slate-800">
                              {inc.mode === "live" ? liveImpactHeadline(inc).text : `${inc.affected.toLocaleString("id-ID")} jiwa`}
                            </span>
                          )}
                        </div>
                      </div>

                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {isUnverifiedTier3(inc) ? "Tier 3" : `${inc.areaKm2} km²`}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}
      </section>

      {/* Pil Indikator Real-Time Live 60 Detik (Hanya tampil di Mode Live; hilang total di Mode Simulasi & /tur) */}
      {isLive && !isTourStage && (
        <div
          data-testid="live-polling-status-pill"
          data-auto-refresh={livePolling.autoRefreshEnabled ? "on" : "paused"}
          aria-label="Status pembaruan real-time Mode Live"
          className={`absolute top-3 z-20 flex flex-wrap items-center gap-1.5 rounded-full border border-emerald-400/40 bg-slate-950/90 px-2.5 py-1 text-[11px] text-slate-100 shadow-lg backdrop-blur-md transition-all max-w-[calc(100%-64px)] ${
            selectedIncident ? "right-3 lg:right-[480px]" : "right-14"
          }`}
        >
          <span
            data-testid="live-polling-badge"
            className="inline-flex items-center gap-1.5 font-extrabold tracking-wide text-emerald-300"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                livePolling.autoRefreshEnabled && !livePolling.isPausedByVisibility
                  ? "bg-emerald-400 animate-pulse"
                  : "bg-amber-400"
              }`}
            />
            <span>LIVE</span>
          </span>

          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>

          <span
            data-testid="live-last-updated-time"
            className="font-mono text-[10.5px] font-semibold text-slate-100"
          >
            {livePolling.lastUpdatedWib
              ? `Diperbarui ${livePolling.lastUpdatedWib}`
              : livePolling.isInitialLoading
                ? "Memuat feed..."
                : "Menunggu pembaruan"}
          </span>

          <span aria-hidden="true" className="hidden sm:inline text-slate-600">
            ·
          </span>

          <span
            data-testid="live-refresh-countdown"
            className="hidden sm:inline font-mono tabular-nums text-[10.5px] text-sky-200"
          >
            {livePolling.autoRefreshEnabled
              ? `Segarkan ${livePolling.secondsUntilNextRefresh} dtk`
              : "Auto Jeda"}
          </span>

          <button
            type="button"
            data-testid="btn-live-refresh-now"
            aria-label="Segarkan Sekarang"
            aria-busy={livePolling.isRefreshing}
            onClick={() => void livePolling.refreshNow()}
            className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-600/90 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500 transition"
          >
            <RefreshCw
              className={`h-3 w-3 ${livePolling.isRefreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>Segarkan</span>
          </button>

          <button
            type="button"
            data-testid="btn-live-autorefresh-toggle"
            aria-pressed={livePolling.autoRefreshEnabled}
            aria-label={
              livePolling.autoRefreshEnabled
                ? "Jeda auto-refresh 60 detik"
                : "Aktifkan auto-refresh 60 detik"
            }
            onClick={livePolling.toggleAutoRefresh}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${
              livePolling.autoRefreshEnabled
                ? "border-white/25 bg-white/10 text-emerald-200 hover:bg-white/20"
                : "border-amber-400/60 bg-amber-400/20 text-amber-200 hover:bg-amber-400/30"
            }`}
          >
            {livePolling.autoRefreshEnabled ? (
              <>
                <Pause className="h-2.5 w-2.5" aria-hidden="true" />
                <span>ON</span>
              </>
            ) : (
              <>
                <Play className="h-2.5 w-2.5" aria-hidden="true" />
                <span>Jeda</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Toast Non-Intrusif Kejadian Bencana Baru Terdeteksi (Hanya Mode Live, lolos filter N13 AKTIF_TERKONFIRMASI) */}
      {isLive && !isTourStage && livePolling.newIncidents.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          data-testid="live-new-incidents-toast"
          className={`absolute top-[52px] z-20 flex items-center gap-2 rounded-xl border border-amber-300/80 bg-slate-950/95 px-3 py-2 text-xs text-white shadow-2xl backdrop-blur-md transition-all max-w-[390px] ${
            selectedIncident ? "right-3 lg:right-[480px]" : "right-14"
          }`}
        >
          <button
            type="button"
            data-testid="btn-focus-new-incident"
            onClick={() => {
              const target = livePolling.newIncidents[0];
              if (target) {
                setRegionScope(target.regionScope ?? "DIY");
                setLiveTierFilter("ALL");
                setLiveSourceFilter("ALL");
                setLiveListTab("active");
                handleSelectIncident(target);
              }
              livePolling.dismissNewIncidents();
            }}
            className="flex items-center gap-2 text-left font-bold text-amber-200 hover:text-amber-100 transition"
          >
            <BellRing
              className="h-4 w-4 shrink-0 text-amber-400 animate-bounce"
              aria-hidden="true"
            />
            <span>
              {livePolling.newIncidents.length} kejadian bencana baru terdeteksi — Klik untuk lihat
            </span>
          </button>
          <button
            type="button"
            data-testid="btn-dismiss-new-incidents-toast"
            aria-label="Tutup notifikasi kejadian baru"
            onClick={livePolling.dismissNewIncidents}
            className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white/15 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Petunjuk Ringkas saat belum ada insiden dipilih */}
      {!selectedIncident &&
        !isTourStage &&
        (!isLive || livePolling.newIncidents.length === 0) && (
          <div
            data-testid="radar-click-hint"
            className={`pointer-events-none hidden lg:flex absolute right-14 z-10 items-center gap-2 rounded-full border border-slate-200/90 bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-slate-800 shadow-sm backdrop-blur ${
              isLive ? "top-[52px]" : "top-3"
            }`}
          >
            {isLive ? (
              <>
                <AlertTriangle className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                <span>Klik pin bencana di peta atau daftar kiri untuk membuka Command Drawer</span>
              </>
            ) : (
              <>
                <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                <span>Klik Banjir Kali Code, Tsunami Pesisir Selatan, atau 10 skenario lain untuk analisis 4-tab terpadu</span>
              </>
            )}
          </div>
        )}

      {/* Panel Samping Kanan: Command Drawer Slide-Over 4 Tab (Lingkaran B) */}
      <IncidentCommandDrawer
        incident={selectedIncident}
        onClose={() => {
          setSelectedIncident(null);
          setSelectedIncidentIntel(null);
          setQrdRouteGeoJson(null);
        }}
        onFocusKalurahan={handleFocusKalurahan}
        onRoutesChange={setQrdRouteGeoJson}
        routesVisible={Boolean(qrdRouteGeoJson && qrdRouteGeoJson.features.length > 0)}
        activeTab={drawerTab}
        onActiveTabChange={setDrawerTab}
        onIntelReady={setSelectedIncidentIntel}
        onIncidentVerified={handleIncidentVerified}
        onIncidentLifecycleUpdated={handleIncidentLifecycleUpdated}
        onIncidentGroundCheckUpdated={handleIncidentGroundCheckUpdated}
      />

      {/* Modal Tambah Sinyal OSINT / Medsos & Modal Audit Log Saringan (Hanya Mode Live) */}
      {isLive && (
        <>
          {earlyWarningOpen && <EarlyWarningDialog onClose={() => setEarlyWarningOpen(false)} />}
          <OsintQuickModal
            open={osintModalOpen}
            onClose={() => setOsintModalOpen(false)}
            onCreated={handleOsintCreated}
          />
          <NewsFilterAuditModal
            open={filterAuditModalOpen}
            onClose={() => setFilterAuditModalOpen(false)}
            rejectedItems={livePayload?.rejectedAudit ?? []}
            lifecycleCounts={
              livePayload?.lifecycleCounts ?? {
                aktif: scopedLifecycleCounts.aktif,
                pemantauan: scopedLifecycleCounts.pemantauan,
                selesai: scopedLifecycleCounts.selesai,
                ditolak: totalRejectedCount,
              }
            }
            defaultRegionScope={regionScope}
            refreshing={refreshing}
            onRefresh={() => void livePolling.refreshNow()}
          />
        </>
      )}
    </div>
  );
}
