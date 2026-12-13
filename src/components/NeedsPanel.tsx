"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  Calculator,
  CheckCircle2,
  HeartPulse,
  Info,
  MapPin,
  Radio,
  RefreshCw,
  RotateCcw,
  Users,
  X,
  Zap,
} from "lucide-react";
import type { HazardType } from "@/lib/engines/impact";
import { useMdis } from "@/components/shell/MdisProvider";
import { useAppMode } from "@/contexts/AppModeContext";
import type {
  HazardProfileMeta,
  NeedRow,
  NeedTab,
  NeedsProfileResult,
} from "@/lib/engines/needsProfile";
import {
  HAZARD_PRESETS,
  getHazardPreset,
  type HazardPresetDefinition,
} from "@/lib/engines/hazardPresets";
import type { IncidentRecord } from "@/lib/types/incident";
import { livePeopleForNeeds, NEEDS_NOT_COMPUTABLE_NOTICE } from "@/lib/live/impact/impactPeople";
import {
  HAZARD_CATEGORY_OPTIONS,
  HAZARD_CATEGORY_SHORT_LABELS,
  HAZARD_LABELS_ID,
  extractSpecialEquipmentHighlights,
  filterHazardProfilesByCategory,
  isUnverifiedTier3,
  type HazardCategoryFilter,
} from "@/lib/radar/commandHelpers";
import { VolunteerMobilizationCard } from "@/components/radar/VolunteerMobilizationCard";

interface NeedsApiResponse {
  ok: boolean;
  sourceContext?: string;
  worldTime: string;
  seed: number;
  hazardProfiles: HazardProfileMeta[];
  profile: NeedsProfileResult;
}

const DIY_KABUPATEN = [
  "Sleman",
  "Bantul",
  "Kota Yogyakarta",
  "Kulon Progo",
  "Gunungkidul",
] as const;

interface ActiveScenarioDisplay {
  title: string;
  shortLocation: string;
  kalurahanNames: string[];
  areaKm2: number;
  corridorKm: number;
  specialParamLabel: string;
  summary: string;
  isManualOverride: boolean;
}

function presetToDisplay(preset: HazardPresetDefinition): ActiveScenarioDisplay {
  return {
    title: preset.scenarioName,
    shortLocation: preset.shortLocation,
    kalurahanNames: [...preset.kalurahanNames],
    areaKm2: preset.areaKm2,
    corridorKm: preset.corridorKm,
    specialParamLabel: preset.specialParamLabel,
    summary: preset.summary,
    isManualOverride: false,
  };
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

export function NeedsPanel() {
  const { isTourStage, isTourHandoff } = useMdis();
  // Panggung tur dan "Penuh" dari tur mengikuti dunia simulasi (bukan skenario Live/bawaan).
  const followsWorld = isTourStage || isTourHandoff;
  const { isLive, modeHydrated } = useAppMode();
  const searchParams = useSearchParams();
  const urlHazard = searchParams.get("hazard");
  const urlIncidentId = searchParams.get("incident");
  const urlModeParam = searchParams.get("mode");
  const initialPreset = getHazardPreset("lahar_dingin");

  const [hazardType, setHazardType] = useState<HazardType>("lahar_dingin");
  const [affectedPeople, setAffectedPeople] = useState<number>(2185);
  const [kalurahanCount, setKalurahanCount] = useState<number>(5);
  const [areaKm2, setAreaKm2] = useState<number>(3.2);
  const [selectedKab, setSelectedKab] = useState<string[]>(["Sleman"]);
  const [mmi, setMmi] = useState<number>(6);
  const [riverLengthKm, setRiverLengthKm] = useState<number>(10.6);
  const [damagedHouses, setDamagedHouses] = useState<number>(0);
  const [sitesCount, setSitesCount] = useState<number | undefined>(undefined);
  const [sarSites, setSarSites] = useState<number | undefined>(undefined);
  const [householdsOverride, setHouseholdsOverride] = useState<number | undefined>(
    undefined
  );

  // Konteks target QRD & daftar insiden Live
  const [activeIncidentId, setActiveIncidentId] = useState<string | null>(null);
  const [liveFiguresNotice, setLiveFiguresNotice] = useState<string | null>(null);
  const [activeDataMode, setActiveDataMode] = useState<"live" | "simulation">(() =>
    urlModeParam === "simulation" || followsWorld ? "simulation" : "live"
  );
  const [activeSourceLabel, setActiveSourceLabel] = useState<string | null>(null);
  const [activeCoords, setActiveCoords] = useState<[number, number]>(
    initialPreset.coordinates
  );
  const [liveIncidents, setLiveIncidents] = useState<IncidentRecord[]>([]);
  const [loadingLiveList, setLoadingLiveList] = useState(false);
  const userInteractedRef = useRef(false);

  const [activeScenario, setActiveScenario] = useState<ActiveScenarioDisplay>(
    presetToDisplay(initialPreset)
  );

  const [activeTab, setActiveTab] = useState<NeedTab>("kompetensi");
  const [categoryFilter, setCategoryFilter] =
    useState<HazardCategoryFilter>("all");
  const [formulaRow, setFormulaRow] = useState<NeedRow | null>(null);
  const [showUnknownDetails, setShowUnknownDetails] = useState(false);

  const [response, setResponse] = useState<NeedsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isEffectiveLive =
    !followsWorld &&
    (urlModeParam === "live" ||
      (isLive && urlModeParam !== "simulation" && !urlIncidentId?.startsWith("sim_")));

  const fetchCustomProfile = useCallback(
    async (payload: {
      hazardType: HazardType;
      affectedPeople: number;
      kalurahanCount: number;
      kabupatenList: string[];
      mmi?: number;
      riverLengthKm?: number;
      sitesCount?: number;
      sarSites?: number;
      householdsAffected?: number;
    }) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/v1/needs", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as NeedsApiResponse & { error?: string };
        if (!res.ok || !data.ok) {
          setError(data.error ?? "Gagal menghitung kebutuhan.");
          return;
        }
        setResponse(data);
        setFormulaRow((prev) =>
          prev ? data.profile.rows.find((r) => r.key === prev.key) ?? null : null
        );
      } catch {
        setError("Gagal terhubung ke mesin kebutuhan lokal.");
      } finally {
        setLoading(false);
      }
    },
    []
  );


  const loadScenarioPreset = useCallback(
    async (preset: "sleman" | "bantul" | "world") => {
      setLoading(true);
      setError(null);
      try {
        const url =
          preset === "sleman"
            ? "/api/v1/needs?hazardType=lahar_dingin&affected=2185&kalurahan=5&kabupaten=Sleman&riverLengthKm=10.6"
            : preset === "bantul"
              ? "/api/v1/needs?source=bantul"
              : "/api/v1/needs";
        const res = await fetch(url, { cache: "no-store" });
        const data = (await res.json()) as NeedsApiResponse & { error?: string };
        if (!res.ok || !data.ok) {
          setError(data.error ?? "Gagal memuat profil kebutuhan.");
          return;
        }
        setResponse(data);
        setHazardType(data.profile.hazardType);
        setAffectedPeople(data.profile.inputSummary.affectedPeople);
        setKalurahanCount(data.profile.inputSummary.kalurahanCount);
        setSelectedKab(data.profile.inputSummary.kabupatenList);
        setMmi(data.profile.inputSummary.mmi);
        setRiverLengthKm(data.profile.inputSummary.riverLengthKm);
        setSitesCount(undefined);
        setSarSites(undefined);
        setHouseholdsOverride(undefined);
        setDamagedHouses(0);
        setActiveIncidentId(null);
        setActiveDataMode("simulation");
        setActiveSourceLabel(null);

        if (preset === "sleman") {
          setAreaKm2(4.62);
          setActiveCoords([110.448, -7.621]);
          setActiveScenario({
            title: "Skenario 09:00 Sleman — Lahar Dingin Kali Gendol & Boyong",
            shortLocation: "Sleman (Cangkringan & Pakem)",
            kalurahanNames: [
              "Glagaharjo",
              "Kepuharjo",
              "Umbulharjo",
              "Argomulyo",
              "Hargobinangun",
            ],
            areaKm2: 4.62,
            corridorKm: 10.6,
            specialParamLabel: "Kalibrasi Skenario 7 Des 09:00 WIB · Endapan pasir jembatan",
            summary:
              "Hasil interseksi model lahar mdis-lahar-0.1 pada 09:00 WIB (5 kalurahan, 2.185 jiwa terdampak, 656 pengungsi).",
            isManualOverride: false,
          });
        } else if (preset === "bantul") {
          setAreaKm2(8.4);
          setActiveCoords([110.355, -7.952]);
          setActiveScenario({
            title: "Skenario 13:30 Bantul — Banjir DAS Kali Opak & Oyo",
            shortLocation: "Bantul (Pundong, Imogiri, Kretek)",
            kalurahanNames: [
              "Kebonagung",
              "Imogiri",
              "Sriharjo",
              "Selopamioro",
              "Srihardono",
              "Seloharjo",
              "Parangtritis",
              "Tirtohargo",
            ],
            areaKm2: 8.4,
            corridorKm: 13.8,
            specialParamLabel: "Kalibrasi Skenario 7 Des 13:30 WIB · Eskalasi Kelas B",
            summary:
              "Luapan DAS Opak–Oyo di Bantul (8 kalurahan, 7.002 jiwa terdampak, 995 pengungsi) memerlukan perahu karet dan Posyan tambahan.",
            isManualOverride: false,
          });
        } else {
          const fallbackPreset = getHazardPreset(data.profile.hazardType);
          const includesBantul =
            data.profile.inputSummary.kabupatenList.includes("Bantul");
          setAreaKm2(
            data.profile.inputSummary.kabupatenList.length >= 2 ? 13.02 : 4.62
          );
          setActiveCoords(
            includesBantul ? [110.355, -7.952] : fallbackPreset.coordinates
          );
          setActiveScenario({
            title: `Sinkron Jam Dunia (${data.sourceContext ?? "aktif"})`,
            shortLocation: data.profile.inputSummary.kabupatenList.join(", "),
            kalurahanNames: fallbackPreset.kalurahanNames,
            areaKm2:
              data.profile.inputSummary.kabupatenList.length >= 2 ? 13.02 : 4.62,
            corridorKm: data.profile.inputSummary.riverLengthKm,
            specialParamLabel: `Tersinkron ke jam dunia simulasi (${data.worldTime})`,
            summary:
              "Angka masukan diambil langsung dari status dunia simulasi aktif (Single Source of Truth).",
            isManualOverride: false,
          });
        }
        setFormulaRow(null);
      } catch {
        setError("Gagal memuat preset skenario.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Mengklik salah satu dari 7 kartu bencana langsung mengisi preset geografis & demografis DIY dan menghitung ulang otomatis
  const applyHazardPreset = useCallback(
    (nextHazard: HazardType) => {
      const preset = getHazardPreset(nextHazard);
      setHazardType(nextHazard);
      setAffectedPeople(preset.affected);
      setKalurahanCount(preset.kalurahanCount);
      setAreaKm2(preset.areaKm2);
      setSelectedKab([...preset.kabupatenNames]);
      setMmi(preset.mmi);
      setRiverLengthKm(preset.corridorKm);
      setDamagedHouses(preset.damagedHouses ?? 0);
      setSitesCount(preset.sitesCount);
      setSarSites(preset.sarSites);
      setHouseholdsOverride(preset.householdsAffected);
      setActiveIncidentId(null);
      setActiveDataMode(isEffectiveLive ? "live" : "simulation");
      setActiveSourceLabel(null);
      setActiveCoords([preset.coordinates[0], preset.coordinates[1]]);
      setActiveScenario(presetToDisplay(preset));

      void fetchCustomProfile({
        hazardType: nextHazard,
        affectedPeople: preset.affected,
        kalurahanCount: preset.kalurahanCount,
        kabupatenList: [...preset.kabupatenNames],
        mmi: preset.mmi,
        riverLengthKm: preset.corridorKm,
        sitesCount: preset.sitesCount,
        sarSites: preset.sarSites,
        householdsAffected: preset.householdsAffected,
      });
    },
    [fetchCustomProfile, isEffectiveLive]
  );

  const applyIncidentToNeeds = useCallback(
    (inc: IncidentRecord) => {
      const matchedDiyKabs = inc.kabupatenNames.filter((k) =>
        (DIY_KABUPATEN as readonly string[]).includes(k)
      );
      const effectiveKabs =
        matchedDiyKabs.length > 0
          ? matchedDiyKabs
          : ["Sleman", "Bantul", "Kota Yogyakarta"];
      // N25-9: Live hanya dihitung dari angka berbasis laporan/resmi; tanpa itu "belum dapat dihitung" (tidak menebak 1 jiwa).
      const livePeople = inc.mode === "live" ? livePeopleForNeeds(inc.impactAssessment, { affected: inc.affected, displaced: inc.displaced }) : null;
      setLiveFiguresNotice(null);
      if (livePeople && !livePeople.computable) {
        // Tidak menebak jiwa dari luas/radius: tampilkan profil skenario bawaan bahaya ini dan catatan jujur.
        applyHazardPreset(isValidHazard(inc.hazard) ? inc.hazard : "banjir");
        setActiveIncidentId(inc.id);
        setActiveDataMode(inc.mode);
        setLiveFiguresNotice(`${inc.title}: ${NEEDS_NOT_COMPUTABLE_NOTICE} Profil di bawah adalah skenario bawaan bahaya ini, bukan hitungan kejadian tersebut.`);
        return;
      }
      const safeAffected = livePeople ? livePeople.affectedPeople : Math.max(1, Math.round(inc.affected));
      const safeKalurahan = Math.max(1, Math.round(inc.kalurahanCount));
      const safeArea = Math.max(0.1, Number(inc.areaKm2.toFixed(1)));
      const safeMmi = inc.mmi ?? (inc.hazard === "gempa" ? 6 : 5);
      const safeCorridor = Math.max(0, Number((inc.corridorKm ?? 0).toFixed(1)));

      setHazardType(inc.hazard);
      setAffectedPeople(safeAffected);
      setKalurahanCount(safeKalurahan);
      setAreaKm2(safeArea);
      setSelectedKab(effectiveKabs);
      setMmi(safeMmi);
      setRiverLengthKm(safeCorridor);
      setDamagedHouses(inc.damagedHouses ?? 0);
      setSitesCount(undefined);
      setSarSites(undefined);
      setHouseholdsOverride(undefined);

      setActiveIncidentId(inc.id);
      setActiveDataMode(inc.mode);
      setActiveSourceLabel(inc.sourceType);
      setActiveCoords([inc.coordinates[0], inc.coordinates[1]]);
      setActiveScenario({
        title: inc.title,
        shortLocation:
          inc.kabupatenNames.length > 0
            ? inc.kabupatenNames.join(", ")
            : "DIY & Sekitarnya",
        kalurahanNames:
          inc.kalurahanNames.length > 0
            ? [...inc.kalurahanNames]
            : [inc.kabupatenNames[0] ?? "Estimasi Awal Wilayah"],
        areaKm2: safeArea,
        corridorKm: safeCorridor,
        specialParamLabel:
          inc.specialNote ??
          inc.estimationLabel ??
          `Sumber: ${inc.sourceName}`,
        summary: inc.summary,
        isManualOverride: false,
      });

      void fetchCustomProfile({
        hazardType: inc.hazard,
        affectedPeople: safeAffected,
        kalurahanCount: safeKalurahan,
        kabupatenList: effectiveKabs,
        mmi: safeMmi,
        riverLengthKm: safeCorridor,
      });
    },
    [fetchCustomProfile, applyHazardPreset]
  );

  const refreshLiveIncidents = useCallback(
    async (selectFirst = false) => {
      setLoadingLiveList(true);
      try {
        const res = await fetch("/api/v1/live/incidents", { cache: "no-store" });
        const body = (await res.json()) as {
          ok?: boolean;
          incidents?: IncidentRecord[];
        };
        const rawList =
          body.ok && Array.isArray(body.incidents) ? body.incidents : [];
        // Hanya muat kejadian terverifikasi (Tier 1 & Tier 2 aktif) ke kalkulator kebutuhan Mode Live
        const list = rawList.filter(
          (inc) =>
            !isUnverifiedTier3(inc) &&
            inc.lifecycleStatus !== "SELESAI_ARSIP" &&
            inc.lifecycleStatus !== "DITOLAK_NON_KEJADIAN"
        );
        setLiveIncidents(list);
        if (selectFirst && list.length > 0) {
          applyIncidentToNeeds(list[0]);
        }
      } catch {
        // Tetap aman saat luring
      } finally {
        setLoadingLiveList(false);
      }
    },
    [applyIncidentToNeeds]
  );

  useEffect(() => {
    if (followsWorld) {
      setLiveIncidents([]);
      void loadScenarioPreset("world");
      return;
    }

    if (!modeHydrated) {
      return;
    }

    let cancelled = false;
    userInteractedRef.current = false;

    if (isEffectiveLive) {
      setLoadingLiveList(true);
      fetch("/api/v1/live/incidents", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { ok?: boolean; incidents?: IncidentRecord[] } | null) => {
          if (cancelled) return;
          const rawList =
            body?.ok && Array.isArray(body.incidents) ? body.incidents : [];
          // Hanya kejadian terverifikasi (Tier 1 & Tier 2 aktif) yang boleh dihitung kebutuhannya
          const list = rawList.filter(
            (inc) =>
              !isUnverifiedTier3(inc) &&
              inc.lifecycleStatus !== "SELESAI_ARSIP" &&
              inc.lifecycleStatus !== "DITOLAK_NON_KEJADIAN"
          );
          setLiveIncidents(list);
          if (userInteractedRef.current) return;
          if (urlIncidentId) {
            const found = list.find((inc) => inc.id === urlIncidentId);
            if (found) {
              applyIncidentToNeeds(found);
              return;
            }
          }
          if (isValidHazard(urlHazard)) {
            applyHazardPreset(urlHazard);
            return;
          }
          if (list.length > 0) {
            applyIncidentToNeeds(list[0]);
            return;
          }
          applyHazardPreset("banjir");
        })
        .catch(() => {
          if (cancelled || userInteractedRef.current) return;
          if (isValidHazard(urlHazard)) {
            applyHazardPreset(urlHazard);
          } else {
            applyHazardPreset("banjir");
          }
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
    if (urlIncidentId) {
      fetch("/api/v1/sim/incidents", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((body: { ok?: boolean; incidents?: IncidentRecord[] } | null) => {
          if (cancelled) return;
          const list = body?.ok && Array.isArray(body.incidents) ? body.incidents : [];
          const found = list.find((inc) => inc.id === urlIncidentId);
          if (found) {
            applyIncidentToNeeds(found);
            return;
          }
          if (isValidHazard(urlHazard)) {
            applyHazardPreset(urlHazard);
          } else {
            void loadScenarioPreset("sleman");
          }
        })
        .catch(() => {
          if (!cancelled) {
            if (isValidHazard(urlHazard)) {
              applyHazardPreset(urlHazard);
            } else {
              void loadScenarioPreset("sleman");
            }
          }
        });
      return () => {
        cancelled = true;
      };
    }

    if (isValidHazard(urlHazard)) {
      applyHazardPreset(urlHazard);
      return;
    }

    void loadScenarioPreset("sleman");
    return () => {
      cancelled = true;
    };
  }, [
    followsWorld,
    modeHydrated,
    isEffectiveLive,
    urlIncidentId,
    urlHazard,
    applyIncidentToNeeds,
    applyHazardPreset,
    loadScenarioPreset,
  ]);

  const qrdInstantHref = useMemo(() => {
    const qs = new URLSearchParams({
      mode: activeDataMode,
      hazard: hazardType,
      lat: String(activeCoords[1]),
      lng: String(activeCoords[0]),
      label: activeScenario.title,
    });
    if (activeIncidentId) {
      qs.set("incident", activeIncidentId);
    }
    return `/qrd?${qs.toString()}`;
  }, [activeDataMode, hazardType, activeCoords, activeScenario.title, activeIncidentId]);

  const handleToggleKab = (kab: string) => {
    setActiveScenario((prev) => ({ ...prev, isManualOverride: true }));
    setSelectedKab((prev) => {
      if (prev.includes(kab)) {
        return prev.length > 1 ? prev.filter((k) => k !== kab) : prev;
      }
      return [...prev, kab];
    });
  };

  const handleApplyCalculation = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveScenario((prev) => ({
      ...prev,
      areaKm2,
      corridorKm: riverLengthKm,
      shortLocation: selectedKab.join(", "),
      isManualOverride: true,
    }));
    void fetchCustomProfile({
      hazardType,
      affectedPeople,
      kalurahanCount,
      kabupatenList: selectedKab,
      mmi,
      riverLengthKm,
      sitesCount,
      sarSites,
      householdsAffected: householdsOverride,
    });
  };

  const profile = response?.profile ?? null;
  const visibleRows = profile ? profile.tabs[activeTab] : [];
  const allHazardProfiles = useMemo(
    () => response?.hazardProfiles ?? [],
    [response?.hazardProfiles]
  );
  const filteredHazardProfiles = useMemo(
    () => filterHazardProfilesByCategory(allHazardProfiles, categoryFilter),
    [allHazardProfiles, categoryFilter]
  );
  const categoryCounts = useMemo(
    () => ({
      all: allHazardProfiles.length,
      geologi: allHazardProfiles.filter((p) => p.category === "geologi").length,
      hidrometeorologi_basah: allHazardProfiles.filter(
        (p) => p.category === "hidrometeorologi_basah"
      ).length,
      hidrometeorologi_kering: allHazardProfiles.filter(
        (p) => p.category === "hidrometeorologi_kering"
      ).length,
    }),
    [allHazardProfiles]
  );
  const specialEquipmentHighlights = useMemo(
    () => (profile ? extractSpecialEquipmentHighlights(profile) : []),
    [profile]
  );
  const visibleKabOptions = useMemo(
    () => Array.from(new Set([...DIY_KABUPATEN, ...selectedKab])),
    [selectedKab]
  );

  return (
    <div className="space-y-6">
      {/* Header & Pemilih 12 Jenis Bencana Indonesia */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                Internal MDMC (usulan) · 12 Profil Bencana Indonesia (InaRISK BNPB)
              </span>
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                3 Standar Sphere 2018 BERSUMBER
              </span>
            </div>
            <h1 className="mt-1.5 text-lg font-bold text-slate-900">
              Mesin Kebutuhan Respons — Dari Angka Dampak ke Orang, SPM, &amp; Fasilitas
            </h1>
            <p className="mt-0.5 text-xs text-slate-600">
              Klik salah satu dari <strong>12 kartu bencana Indonesia</strong> untuk memuat skenario geografis &amp; demografis dan menghitung ulang kebutuhan, tenaga medis, serta peralatan khusus secara otomatis. Kapasitas unit <code>unknown</code> tidak pernah dihitung tersedia.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {isEffectiveLive ? (
              <>
                <button
                  type="button"
                  disabled={loadingLiveList}
                  onClick={() => void refreshLiveIncidents(false)}
                  data-testid="needs-refresh-live-btn"
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 font-semibold text-emerald-950 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingLiveList ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  Segarkan Kejadian Live ({liveIncidents.length})
                </button>
                <Link
                  href={qrdInstantHref}
                  data-testid="needs-header-qrd-btn"
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 font-bold text-white shadow-xs hover:bg-emerald-800"
                >
                  <Zap className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  Kerahkan Relawan (QRD)
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void loadScenarioPreset("sleman")}
                  className="rounded-md border border-orange-300 bg-orange-50 px-2.5 py-1.5 font-semibold text-orange-950 hover:bg-orange-100"
                >
                  Preset 09:00 Sleman (Lahar)
                </button>
                <button
                  type="button"
                  onClick={() => void loadScenarioPreset("bantul")}
                  className="rounded-md border border-sky-300 bg-sky-50 px-2.5 py-1.5 font-semibold text-sky-950 hover:bg-sky-100"
                >
                  Preset 13:30 Bantul (Banjir Opak)
                </button>
                <button
                  type="button"
                  onClick={() => void loadScenarioPreset("world")}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Sinkron Jam Dunia
                </button>
              </>
            )}
          </div>
        </div>

        {/* Pemilih Cepat Kejadian Live Aktif (Tampil Hanya pada Mode Live) */}
        {isEffectiveLive && liveIncidents.length > 0 && (
          <div
            data-testid="needs-live-incidents-bar"
            className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-950">
                <Radio className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Kejadian Live Aktif (BMKG / Berita / Relawan / OSINT) — Klik untuk Hitung Kebutuhan
              </div>
              <span className="text-[10px] font-semibold text-emerald-900">
                Estimasi Awal Live · Terpisah dari Simulasi
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {liveIncidents.slice(0, 8).map((inc) => {
                const selected = activeIncidentId === inc.id;
                return (
                  <button
                    key={inc.id}
                    type="button"
                    data-testid={`needs-live-inc-${inc.id}`}
                    onClick={() => {
                      userInteractedRef.current = true;
                      applyIncidentToNeeds(inc);
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      selected
                        ? "border-emerald-800 bg-emerald-800 text-white shadow-xs"
                        : "border-emerald-200 bg-white text-slate-800 hover:border-emerald-400 hover:bg-emerald-50"
                    }`}
                  >
                    <span className="font-mono text-[10px] opacity-80 mr-1">
                      [{inc.sourceType}]
                    </span>
                    {HAZARD_LABELS_ID[inc.hazard]} ·{" "}
                    {inc.title.length > 34 ? `${inc.title.slice(0, 34)}…` : inc.title}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 12 Kartu Jenis Bencana Indonesia dengan Filter Kategori */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {isEffectiveLive
                ? "Atau Uji Kalkulator Cepat 12 Profil Bencana Indonesia (Preset Referensi)"
                : "Pilih Profil 12 Jenis Bencana Indonesia (Klik Langsung Mengubah Lokasi, Dampak, & Kebutuhan)"}
            </div>
            <div
              role="group"
              aria-label="Filter kategori 12 jenis bencana"
              data-testid="needs-hazard-category-filter"
              className="flex flex-wrap items-center gap-1"
            >
              {HAZARD_CATEGORY_OPTIONS.map((cat) => {
                const active = categoryFilter === cat.key;
                const count = categoryCounts[cat.key];
                return (
                  <button
                    key={cat.key}
                    type="button"
                    data-testid={`needs-cat-${cat.key}`}
                    aria-pressed={active}
                    onClick={() => setCategoryFilter(cat.key)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                      active
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {cat.label} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          <div
            data-testid="needs-hazard-cards-grid"
            className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
          >
            {filteredHazardProfiles.map((hp) => {
              const active = hazardType === hp.hazardType && !activeSourceLabel;
              const preset = HAZARD_PRESETS[hp.hazardType];
              const catShort = HAZARD_CATEGORY_SHORT_LABELS[hp.category];
              return (
                <button
                  key={hp.hazardType}
                  type="button"
                  data-testid={`hazard-btn-${hp.hazardType}`}
                  data-hazard-category={hp.category}
                  onClick={() => {
                    userInteractedRef.current = true;
                    applyHazardPreset(hp.hazardType);
                  }}
                  className={`rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                    active
                      ? "border-emerald-700 bg-emerald-700 text-white shadow-xs"
                      : "border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-300 hover:bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[9px] font-bold uppercase">
                    <span
                      className={`rounded px-1 py-0.2 ${
                        active
                          ? "bg-emerald-950/50 text-white"
                          : hp.category === "geologi"
                            ? "bg-rose-100 text-rose-900"
                            : hp.category === "hidrometeorologi_kering"
                              ? "bg-amber-100 text-amber-950"
                              : "bg-sky-100 text-sky-900"
                      }`}
                    >
                      {catShort}
                    </span>
                    <span
                      className={active ? "text-emerald-100" : "text-slate-600"}
                    >
                      {hp.operationDays} hr
                    </span>
                  </div>
                  <div className="mt-1 font-bold truncate" title={hp.label}>
                    {hp.label}
                  </div>
                  <div
                    className={`mt-0.5 text-[10px] truncate ${
                      active ? "text-emerald-100" : "text-slate-600"
                    }`}
                  >
                    {preset.affected.toLocaleString("id-ID")} jiwa · {preset.kalurahanCount} kal.
                  </div>
                  <div
                    className={`text-[10px] truncate ${
                      active ? "text-emerald-50" : "text-slate-600"
                    }`}
                  >
                    {preset.areaKm2} km² · rate {hp.displacedRateLabel}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Kotak Ringkasan Skenario / Kejadian Aktif + Tombol Instan ke QRD */}
        <div
          data-testid="active-scenario-card"
          className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs space-y-2.5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {activeDataMode === "live" && activeSourceLabel ? (
                  <span
                    data-testid="needs-active-mode-badge"
                    className="inline-flex items-center gap-1 rounded bg-emerald-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white"
                  >
                    <Radio className="h-3 w-3" aria-hidden="true" />
                    Kejadian Live Aktif · {activeSourceLabel}
                  </span>
                ) : (
                  <span
                    data-testid="needs-active-mode-badge"
                    className="rounded bg-emerald-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white"
                  >
                    Skenario Aktif
                  </span>
                )}
                {activeScenario.isManualOverride && (
                  <span className="rounded bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                    Diubah Manual
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-900">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {activeScenario.shortLocation}
                </span>
              </div>
              <h2 className="mt-1 text-sm font-bold text-slate-900">
                {activeScenario.title}
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-700">
                {activeScenario.summary}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="needs-reset-preset-btn"
                onClick={() => applyHazardPreset(hazardType)}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-400 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset ke Preset Bencana
              </button>
              <Link
                href={qrdInstantHref}
                data-testid="needs-goto-qrd-btn"
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-900 transition"
              >
                <Zap className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                Kerahkan Relawan (QRD)
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg border border-emerald-200/80 bg-white/90 px-2.5 py-1.5">
              <div className="text-[10px] uppercase text-slate-500">Jiwa Terdampak</div>
              <div className="font-bold text-slate-900">
                {affectedPeople.toLocaleString("id-ID")} jiwa
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200/80 bg-white/90 px-2.5 py-1.5">
              <div className="text-[10px] uppercase text-slate-500">Estimasi Pengungsi</div>
              <div className="font-bold text-emerald-900">
                {(profile?.inputSummary.displacedPeople ?? 0).toLocaleString("id-ID")} jiwa
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200/80 bg-white/90 px-2.5 py-1.5">
              <div className="text-[10px] uppercase text-slate-500">Luas &amp; Cakupan</div>
              <div className="font-bold text-slate-900">
                {areaKm2} km² · {kalurahanCount} kalurahan
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200/80 bg-white/90 px-2.5 py-1.5">
              <div className="text-[10px] uppercase text-slate-500">Parameter Khusus</div>
              <div className="font-semibold text-slate-800 truncate" title={activeScenario.specialParamLabel}>
                {activeScenario.specialParamLabel}
              </div>
            </div>
          </div>

          <div className="text-[11px] text-slate-700">
            <span className="font-semibold text-slate-900">
              {activeDataMode === "live" && activeSourceLabel
                ? "Wilayah / kalurahan terdampak (ESTIMASI AWAL LIVE): "
                : "Kalurahan terdampak (SIMULASI): "}
            </span>
            {activeScenario.kalurahanNames.join(", ")}
          </div>

          {/* Sorotan Peralatan Khusus Bencana Aktif */}
          {specialEquipmentHighlights.length > 0 && (
            <div
              data-testid="needs-special-equipment-strip"
              className="rounded-lg border border-emerald-200/90 bg-white/95 px-3 py-2 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-900">
                  Peralatan Khusus &amp; Armada ({profile?.hazardMeta.label ?? HAZARD_LABELS_ID[hazardType]})
                </span>
                <button
                  type="button"
                  data-testid="needs-jump-fasilitas-btn"
                  onClick={() => setActiveTab("fasilitas")}
                  className="text-[10px] font-bold text-emerald-800 hover:underline"
                >
                  Lihat Rincian &amp; Rumus di Tab Fasilitas →
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {specialEquipmentHighlights.slice(0, 6).map((item) => (
                  <span
                    key={item.key}
                    data-testid={`special-equip-chip-${item.key}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-800"
                  >
                    <span>{item.label}:</span>
                    <strong className="font-mono text-emerald-900">
                      {item.required.toLocaleString("id-ID")} {item.unit}
                    </strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Parameter Masukan Interaktif */}
        <form
          onSubmit={handleApplyCalculation}
          className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2 lg:grid-cols-7 text-xs"
        >
          <label className="block">
            <span className="font-semibold text-slate-700">Jiwa Terdampak</span>
            <input
              type="number"
              data-testid="needs-input-affected"
              min={0}
              max={500000}
              value={affectedPeople}
              onChange={(e) => {
                setAffectedPeople(Math.max(0, Number(e.target.value)));
                setActiveScenario((prev) => ({ ...prev, isManualOverride: true }));
              }}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Jumlah Kalurahan</span>
            <input
              type="number"
              data-testid="needs-input-kalurahan"
              min={1}
              max={100}
              value={kalurahanCount}
              onChange={(e) => {
                setKalurahanCount(Math.max(1, Number(e.target.value)));
                setActiveScenario((prev) => ({ ...prev, isManualOverride: true }));
              }}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Luas Area (km²)</span>
            <input
              type="number"
              data-testid="needs-input-area"
              step="0.1"
              min={0.1}
              max={1000}
              value={areaKm2}
              onChange={(e) => {
                setAreaKm2(Math.max(0.1, Number(e.target.value)));
                setActiveScenario((prev) => ({ ...prev, isManualOverride: true }));
              }}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
            />
          </label>

          {hazardType === "gempa" ? (
            <label className="block">
              <span className="font-semibold text-slate-700">
                MMI (Rusak: {damagedHouses})
              </span>
              <input
                type="number"
                data-testid="needs-input-mmi"
                min={3}
                max={10}
                value={mmi}
                onChange={(e) => {
                  setMmi(Math.max(3, Math.min(10, Number(e.target.value))));
                  setActiveScenario((prev) => ({ ...prev, isManualOverride: true }));
                }}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              />
            </label>
          ) : (
            <label className="block">
              <span className="font-semibold text-slate-700">Aliran / Koridor (km)</span>
              <input
                type="number"
                data-testid="needs-input-corridor"
                step="0.1"
                min={0}
                max={100}
                value={riverLengthKm}
                onChange={(e) => {
                  setRiverLengthKm(Math.max(0, Number(e.target.value)));
                  setActiveScenario((prev) => ({ ...prev, isManualOverride: true }));
                }}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900"
              />
            </label>
          )}

          <div className="sm:col-span-2">
            <span className="font-semibold text-slate-700">
              Kabupaten Terdampak (Kapasitas Tersedia)
            </span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {visibleKabOptions.map((kab) => {
                const checked = selectedKab.includes(kab);
                return (
                  <button
                    key={kab}
                    type="button"
                    data-testid={`needs-kab-${kab}`}
                    onClick={() => handleToggleKab(kab)}
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition ${
                      checked
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {kab}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-md bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Hitung Ulang
            </button>
          </div>
        </form>
      </section>

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900">
          {error}
        </div>
      )}

      {liveFiguresNotice && (
        <div
          data-testid="needs-live-not-computable"
          role="status"
          className="rounded-lg border-2 border-dashed border-slate-500 bg-slate-50 p-3 text-xs text-slate-900"
        >
          <strong>Kebutuhan dasar belum dapat dihitung.</strong> {liveFiguresNotice}
        </div>
      )}

      {/* Peringatan Kejujuran Kapasitas Unknown */}
      {profile?.unknownWarning && (
        <div
          data-testid="unknown-capacity-warning"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>
                Kejujuran Kapasitas: <strong>{profile.unknownWarning}</strong> — unit berstatus <code>unknown</code> TIDAK dihitung sebagai tersedia dan tidak boleh menurunkan Kelas Respons.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowUnknownDetails((v) => !v)}
              className="rounded border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-100"
            >
              {showUnknownDetails ? "Sembunyikan Daftar Unit" : "Lihat Unit Unknown"}
            </button>
          </div>

          {showUnknownDetails && profile.capacitySummary && (
            <div className="grid grid-cols-1 gap-1.5 pt-1 sm:grid-cols-2 lg:grid-cols-4">
              {profile.capacitySummary.unknownUnits.map((u) => (
                <div
                  key={u.id}
                  className="rounded border border-amber-200 bg-white/90 px-2.5 py-1.5 text-[11px]"
                >
                  <div className="font-semibold text-slate-900">{u.name}</div>
                  <div className="text-slate-600">
                    {u.kind === "org_unit" ? "Unit Organisasi" : "Aset AUM"} · {u.kabupaten} ·{" "}
                    <code className="text-amber-800">unknown</code>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Ringkasan Relawan Dibutuhkan, Tersedia Daerah, & Harus Diambil dari Daerah Lain */}
      {profile?.volunteerMobilization && (
        <VolunteerMobilizationCard
          mobilization={profile.volunteerMobilization}
        />
      )}

      {/* Ringkasan Cepat Profil Aktif */}
      {profile && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 text-xs">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-slate-500">Profil Aktif</div>
            <div className="mt-1 text-sm font-bold text-slate-900">
              {profile.hazardMeta.label}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-600">
              {profile.inputSummary.displacedPeople.toLocaleString("id-ID")} pengungsi ·{" "}
              {profile.inputSummary.injuredPeople} luka
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-slate-500">Total 10 Kompetensi</div>
            <div className="mt-1 text-lg font-extrabold text-slate-900">
              {profile.totals.totalKompetensiRelawan.toLocaleString("id-ID")} orang
            </div>
            <div className="mt-0.5 text-[11px] text-slate-600">
              Tersedia (known):{" "}
              <strong>
                {profile.capacitySummary?.totals.relawan.toLocaleString("id-ID") ?? "-"}
              </strong>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-slate-500">Poskor &amp; Posyan</div>
            <div className="mt-1 text-lg font-extrabold text-emerald-800">
              {profile.totals.poskorCount} Poskor · {profile.totals.posyanCount} Posyan
            </div>
            <div className="mt-0.5 text-[11px] text-slate-600">
              Batas maks 2 kalurahan/Posyan (PDB2019 hlm. 31)
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 shadow-xs">
            <div className="flex items-center justify-between text-emerald-900">
              <span>Air Bersih</span>
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold">
                BERSUMBER
              </span>
            </div>
            <div className="mt-1 text-lg font-extrabold text-emerald-950">
              {profile.totals.waterLitersPerDay.toLocaleString("id-ID")} L/hari
            </div>
            <div className="mt-0.5 text-[11px] text-emerald-800">
              Sphere 2018: 15 L/orang/hari
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 shadow-xs">
            <div className="flex items-center justify-between text-emerald-900">
              <span>Hunian &amp; Jamban</span>
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold">
                BERSUMBER
              </span>
            </div>
            <div className="mt-1 text-sm font-extrabold text-emerald-950">
              {profile.totals.shelterSqm.toLocaleString("id-ID")} m² ·{" "}
              {profile.totals.latrinesNeeded} jamban
            </div>
            <div className="mt-0.5 text-[11px] text-emerald-800">
              Sphere 2018: 3,5 m² &amp; 1/20 orang
            </div>
          </div>
        </div>
      )}

      {/* 3 Tab UI Kebutuhan + Panel Rumus */}
      {profile && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            {/* Tab Bar */}
            <div
              role="tablist"
              aria-label="Tab Kategori Kebutuhan MDMC"
              className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "kompetensi"}
                data-testid="needs-tab-kompetensi"
                onClick={() => setActiveTab("kompetensi")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                  activeTab === "kompetensi"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                10 Kompetensi Relawan ({profile.tabs.kompetensi.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "spm"}
                data-testid="needs-tab-spm"
                onClick={() => setActiveTab("spm")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                  activeTab === "spm"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <HeartPulse className="h-3.5 w-3.5" aria-hidden="true" />
                4 SPM ({profile.tabs.spm.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "fasilitas"}
                data-testid="needs-tab-fasilitas"
                onClick={() => setActiveTab("fasilitas")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                  activeTab === "fasilitas"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                Fasilitas &amp; Peralatan ({profile.tabs.fasilitas.length})
              </button>
            </div>

            {/* Tabel Baris Kebutuhan */}
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Kebutuhan</th>
                    <th className="px-3 py-2 font-semibold text-right">Butuh</th>
                    <th className="px-3 py-2 font-semibold text-right">Rentang</th>
                    <th className="px-3 py-2 font-semibold text-right">Tersedia*</th>
                    <th className="px-3 py-2 font-semibold">Sumber</th>
                    <th className="px-3 py-2 font-semibold text-right">Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRows.map((row) => {
                    const selected = formulaRow?.key === row.key;
                    const isDeficit = row.gap !== null && row.gap > 0;
                    return (
                      <tr
                        key={row.key}
                        className={selected ? "bg-emerald-50/70" : "hover:bg-slate-50"}
                      >
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900">{row.label}</div>
                          <div className="text-[10px] text-slate-500">
                            {row.sourceRef}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <span className="font-bold text-slate-900">
                            {row.required.toLocaleString("id-ID")}
                          </span>{" "}
                          <span className="text-[10px] text-slate-500">{row.unit}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap font-mono text-[11px] text-slate-600">
                          {row.low.toLocaleString("id-ID")}–{row.high.toLocaleString("id-ID")}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {row.available === null ? (
                            <span className="text-slate-400">N/A</span>
                          ) : (
                            <span
                              className={`font-semibold ${
                                isDeficit ? "text-red-700" : "text-emerald-700"
                              }`}
                            >
                              {row.available.toLocaleString("id-ID")}
                              {isDeficit ? ` (-${row.gap})` : ""}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {row.dataStatus === "BERSUMBER" ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              BERSUMBER
                            </span>
                          ) : (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                              SIMULASI
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            data-testid={`formula-btn-${row.key}`}
                            onClick={() => setFormulaRow(row)}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                              selected
                                ? "border-emerald-700 bg-emerald-700 text-white"
                                : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                            }`}
                          >
                            <Calculator className="h-3 w-3" aria-hidden="true" />
                            Rumus
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <p className="text-[11px] text-slate-500">
              *Kolom <strong>Tersedia</strong> hanya menjumlahkan unit berstatus kapasitas <code>known</code> di kabupaten terdampak ({profile.inputSummary.kabupatenList.join(", ")}).
            </p>
          </section>

          {/* Panel Rumus Audit (Mengapa angka ini?) */}
          <aside
            data-testid="formula-panel"
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4 h-fit"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900">
                  Panel Rumus &amp; Audit Parameter
                </h2>
              </div>
              {formulaRow && (
                <button
                  type="button"
                  onClick={() => setFormulaRow(null)}
                  aria-label="Tutup detail rumus"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {formulaRow ? (
              <div className="space-y-3 text-xs">
                <div>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      formulaRow.dataStatus === "BERSUMBER"
                        ? "bg-emerald-100 text-emerald-900"
                        : "bg-amber-100 text-amber-950"
                    }`}
                  >
                    {formulaRow.dataStatus}
                  </span>
                  <h3 className="mt-1.5 text-sm font-bold text-slate-900">
                    {formulaRow.label}
                  </h3>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Rumus Terisi
                  </div>
                  <p className="mt-1 font-mono text-xs font-semibold text-slate-900">
                    {formulaRow.formula}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <div className="text-[10px] uppercase text-slate-500">Kebutuhan</div>
                    <div className="font-bold text-slate-900">
                      {formulaRow.required.toLocaleString("id-ID")} {formulaRow.unit}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                    <div className="text-[10px] uppercase text-slate-500">Rentang ±15%</div>
                    <div className="font-mono font-semibold text-slate-800">
                      {formulaRow.low.toLocaleString("id-ID")}–{formulaRow.high.toLocaleString("id-ID")}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Rujukan Sumber
                  </div>
                  <p className="mt-1 text-slate-800 font-medium">{formulaRow.sourceRef}</p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Parameter Masukan
                  </div>
                  <dl className="mt-1.5 space-y-1">
                    {Object.entries(formulaRow.params).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2 text-[11px]">
                        <dt className="font-mono text-slate-500">{k}</dt>
                        <dd className="font-semibold text-slate-900">{String(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-slate-600">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-start gap-2">
                  <Info className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Klik tombol <strong>&ldquo;Rumus&rdquo;</strong> pada salah satu baris di sebelah kiri untuk memeriksa rumus terisi, parameter, dan dasar sumbernya.
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5">
                  <div className="font-bold text-slate-900">
                    Ringkasan Profil: {profile.hazardMeta.label}
                  </div>
                  <p className="text-[11px] text-slate-600">{profile.hazardMeta.shortDesc}</p>
                  <ul className="space-y-1 text-[11px] text-slate-700 pt-1">
                    <li>• SAR: <strong>{profile.hazardMeta.sarRule}</strong></li>
                    <li>• Perahu karet: <strong>{profile.hazardMeta.rubberBoatRule}</strong></li>
                    <li>• Ambulans: <strong>{profile.hazardMeta.ambulanceRule}</strong></li>
                    <li>• Dokter: <strong>{profile.hazardMeta.doctorRule}</strong></li>
                    <li>• Perawat: <strong>{profile.hazardMeta.nurseRule}</strong></li>
                    <li>• Alat berat: <strong>{profile.hazardMeta.heavyEquipmentRule}</strong></li>
                    <li>• Peralatan khusus: <strong>{profile.hazardMeta.specialEquipmentRule}</strong></li>
                    <li>• Hari operasi: <strong>{profile.hazardMeta.operationDays} hari</strong></li>
                    <li>• Sumber sensor/berita: <strong>{profile.hazardMeta.primarySources}</strong></li>
                  </ul>
                </div>
                <p className="text-[11px] text-slate-500">
                  {profile.parameterDisclaimer}
                </p>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
