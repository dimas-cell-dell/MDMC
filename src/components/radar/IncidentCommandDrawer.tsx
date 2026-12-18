"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { FeatureCollection, LineString } from "geojson";
import {
  AlertTriangle,
  Archive,
  Ban,
  Building2,
  Calculator,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileDown,
  FileText,
  FlaskConical,
  HeartPulse,
  Info,
  Layers,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Route,
  Scale,
  Send,
  ShieldCheck,
  Users,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { DasarAturan } from "@/components/DasarAturan";
import {
  NewsFeedbackDialog,
  type NewsFeedbackSubmitResult,
} from "@/components/news/NewsFeedbackDialog";
import { VolunteerMobilizationCard } from "@/components/radar/VolunteerMobilizationCard";
import {
  GroundCheckCard,
  type GroundCheckActionResult,
  type GroundCheckAssignFormPayload,
  type GroundCheckConfirmFormPayload,
} from "@/components/radar/GroundCheckCard";
import type { SelectedIncidentMapIntel } from "@/components/radar/RadarCommandMap";
import { liveImpactHeadline, valueText as impactValueText } from "@/lib/live/impact/impactHeadline";
import { livePeopleForNeeds, NEEDS_NOT_COMPUTABLE_NOTICE } from "@/lib/live/impact/impactPeople";
import type {
  CorroboratingSource,
  CrossCheckMeta,
  IncidentRecord,
  LifecycleStatus,
} from "@/lib/types/incident";
import type {
  NeedRow,
  NeedTab,
  NeedsProfileResult,
} from "@/lib/engines/needsProfile";
import type {
  ResponseClassCode,
  ResponseClassEvaluation,
  WhatIfResult,
} from "@/lib/engines/responseClass";
import type {
  IssuedSuratTugasSummary,
  QrdCandidateUnit,
  QrdPlanResult,
} from "@/lib/engines/qrd";
import type { PersistedClassApproval } from "@/lib/world/simSnapshots";
import {
  HAZARD_LABELS_ID,
  SEVERITY_BADGE_MAP,
  buildQrdRouteGeoJson,
  formatIncidentTimeShort,
  getLifecycleVisualMeta,
  getTrustTierVisualMeta,
  isUnverifiedTier3,
} from "@/lib/radar/commandHelpers";
import {
  formatFooterQrdStatusSummary,
  resolveBmkgCapDisplay,
  resolveGroundCheckUiState,
  type GroundCheckAssignmentClientDto,
} from "@/lib/radar/groundCheckHelpers";
import { isNewsFeedbackEligible } from "@/lib/live/newsFeedbackReasons";
import { qrdDispatchBlockedReason } from "@/lib/qrd/dispatchAccess";

export type DrawerTab = "dampak" | "kebutuhan" | "kelas" | "qrd";

export interface IncidentCommandDrawerProps {
  incident: IncidentRecord | null;
  onClose: () => void;
  onFocusKalurahan: (kalurahanName: string, fallbackCoords: [number, number]) => void;
  onRoutesChange: (routes: FeatureCollection<LineString> | null) => void;
  routesVisible: boolean;
  activeTab?: DrawerTab;
  onActiveTabChange?: (tab: DrawerTab) => void;
  onIntelReady?: (intel: SelectedIncidentMapIntel | null) => void;
  onIncidentVerified?: (updated: IncidentRecord) => void;
  onIncidentLifecycleUpdated?: (updated: IncidentRecord) => void;
  onIncidentGroundCheckUpdated?: (updated: IncidentRecord) => void;
}

interface NeedsApiResponse {
  ok: boolean;
  profile?: NeedsProfileResult;
  error?: string;
}

interface KelasApiResponse {
  ok: boolean;
  eventId: string;
  activeApprovedClass: ResponseClassCode | null;
  persistedApproval: PersistedClassApproval | null;
  evaluation?: ResponseClassEvaluation;
  ruleNotice?: string;
  error?: string;
}

interface QrdApiResponse {
  ok: boolean;
  elapsedMs: number;
  plan?: QrdPlanResult;
  error?: string;
}

export function IncidentCommandDrawer({
  incident,
  onClose,
  onFocusKalurahan,
  onRoutesChange,
  routesVisible,
  activeTab: controlledTab,
  onActiveTabChange,
  onIntelReady,
  onIncidentVerified,
  onIncidentLifecycleUpdated,
  onIncidentGroundCheckUpdated,
}: IncidentCommandDrawerProps) {
  const { activeRole, apiFetch } = useMdis();
  // Peran tanpa izin `qrd:dispatch` (mis. Pimpinan PDM): tombol pengerahan nonaktif + alasan, bukan 403 setelah klik.
  const qrdBlockedReason = qrdDispatchBlockedReason(activeRole);

  const [internalTab, setInternalTab] = useState<DrawerTab>("dampak");
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = useCallback(
    (next: DrawerTab) => {
      setInternalTab(next);
      onActiveTabChange?.(next);
    },
    [onActiveTabChange]
  );
  const [showStickyRules, setShowStickyRules] = useState(false);

  // Tab 1: Verifikasi Koordinator untuk Sinyal Awal Tier 3 (Mode Live)
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<{
    ok: boolean;
    status: number;
    message: string;
  } | null>(null);

  // Tab 1: Aksi Siklus Hidup Koordinator (Fase N13: Konfirmasi Masih Aktif / Tandai Selesai)
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [lifecycleFeedback, setLifecycleFeedback] = useState<{
    ok: boolean;
    status: number;
    message: string;
  } | null>(null);

  // Tab 1: Umpan balik "Bukan bencana alam" pada berita media Live (Fase N20-3)
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // Tab 1: Penugasan Konfirmasi Lapangan Relawan / Ground Check (Fase N17)
  const [groundCheckAssignment, setGroundCheckAssignment] =
    useState<GroundCheckAssignmentClientDto | null>(null);
  const [groundCheckLoading, setGroundCheckLoading] = useState(false);
  const [assignFormOpen, setAssignFormOpen] = useState(false);
  const [confirmFormOpen, setConfirmFormOpen] = useState(false);
  const groundCheckSectionRef = useRef<HTMLDivElement | null>(null);
  const [shakemapFailed, setShakemapFailed] = useState(false);

  useEffect(() => {
    setShakemapFailed(false);
  }, [incident?.id, incident?.shakemapUrl]);

  // Tab 2: Kebutuhan
  const [needsTab, setNeedsTab] = useState<NeedTab>("kompetensi");
  const [needsProfile, setNeedsProfile] = useState<NeedsProfileResult | null>(null);
  const [needsLoading, setNeedsLoading] = useState(false);
  /** N25-9: Live tanpa angka berbasis laporan/resmi => "belum dapat dihitung" (tidak menebak, tidak menurunkan Kelas Respons). */
  const [figuresNotice, setFiguresNotice] = useState<string | null>(null);
  const [expandedFormulaKey, setExpandedFormulaKey] = useState<string | null>(null);

  // Tab 3: Kelas C/B/A
  const [kelasData, setKelasData] = useState<KelasApiResponse | null>(null);
  const [kelasLoading, setKelasLoading] = useState(false);
  const [approveBusy, setApproveBusy] = useState(false);
  const [approveFeedback, setApproveFeedback] = useState<{
    ok: boolean;
    status: number;
    message: string;
  } | null>(null);
  const [whatIfBusy, setWhatIfBusy] = useState(false);
  const [whatIfResult, setWhatIfResult] = useState<WhatIfResult | null>(null);

  // Tab 4: QRD & Rute
  const [qrdPlan, setQrdPlan] = useState<QrdPlanResult | null>(null);
  const [qrdElapsedMs, setQrdElapsedMs] = useState<number>(0);
  const [qrdLoading, setQrdLoading] = useState(false);
  const [selectedQrdUnitId, setSelectedQrdUnitId] = useState<string | null>(null);
  const [dispatchBusy, setDispatchBusy] = useState(false);
  const [dispatchFeedback, setDispatchFeedback] = useState<{
    ok: boolean;
    status: number;
    message: string;
    suratTugas?: IssuedSuratTugasSummary[];
  } | null>(null);

  const loadIncidentAnalyses = useCallback(
    async (inc: IncidentRecord, preserveFeedback = false) => {
      setNeedsLoading(true);
      setKelasLoading(true);
      setQrdLoading(true);
      setExpandedFormulaKey(null);
      setApproveFeedback(null);
      setWhatIfResult(null);
      setDispatchFeedback(null);
      if (!preserveFeedback) {
        setVerifyFeedback(null);
        setLifecycleFeedback(null);
      }

    const kabupatenList =
      inc.kabupatenNames.length > 0 ? inc.kabupatenNames : ["Sleman"];

    // N25-9 (I-12): kebutuhan/Kelas Live hanya dari angka berbasis laporan atau resmi; selain itu tidak ditebak.
    const livePeople = inc.mode === "live" ? livePeopleForNeeds(inc.impactAssessment, { affected: inc.affected, displaced: inc.displaced }) : null;
    const skipFigures = livePeople !== null && !livePeople.computable;
    setFiguresNotice(skipFigures ? NEEDS_NOT_COMPUTABLE_NOTICE : null);
    const affectedForCalc = livePeople ? livePeople.affectedPeople : Math.max(1, inc.affected);
    const displacedForCalc = livePeople ? livePeople.displacedPeople : inc.displaced;

    const needsReq: Promise<Response | null> = skipFigures ? Promise.resolve(null) : fetch("/api/v1/needs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        hazardType: inc.hazard,
        affectedPeople: affectedForCalc,
        displacedPeople: displacedForCalc,
        kalurahanCount: Math.max(1, inc.kalurahanCount),
        kabupatenList,
        mmi: inc.mmi ?? 6,
        riverLengthKm: inc.corridorKm,
        live: inc.mode === "live",
      }),
    });

    const kelasReq: Promise<Response | null> = skipFigures ? Promise.resolve(null) : fetch("/api/v1/kelas-respons", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        eventId: inc.id,
        hazardType: inc.hazard,
        affectedPeople: affectedForCalc,
        displacedPeople: displacedForCalc,
        kalurahanCount: Math.max(1, inc.kalurahanCount),
        kabupatenList,
        mmi: inc.mmi ?? 6,
        riverLengthKm: inc.corridorKm,
        dataStatus: inc.mode === "live" ? "LIVE" : "SIMULASI",
      }),
    });

    const qrdReq = fetch("/api/v1/qrd", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenarioKey: "custom",
        hazardType: inc.hazard,
        targetLabel: inc.title,
        targetLat: inc.coordinates[1],
        targetLng: inc.coordinates[0],
        maxUnits: 5,
        provinceName: inc.provinceName,
        regionScope: inc.regionScope,
        live: inc.mode === "live",
      }),
    });

    const [needsRes, kelasRes, qrdRes] = await Promise.allSettled([
      needsReq,
      kelasReq,
      qrdReq,
    ]);

    if (needsRes.status === "fulfilled" && needsRes.value && needsRes.value.ok) {
      const body = (await needsRes.value.json()) as NeedsApiResponse;
      setNeedsProfile(body.ok && body.profile ? body.profile : null);
    } else {
      setNeedsProfile(null);
    }
    setNeedsLoading(false);

    let resolvedProposedClass: ResponseClassCode | undefined;
    if (kelasRes.status === "fulfilled" && kelasRes.value && kelasRes.value.ok) {
      const body = (await kelasRes.value.json()) as KelasApiResponse;
      setKelasData(body.ok ? body : null);
      resolvedProposedClass = body.evaluation?.proposedClass;
    } else {
      setKelasData(null);
    }
    setKelasLoading(false);

    if (qrdRes.status === "fulfilled" && qrdRes.value.ok) {
      const body = (await qrdRes.value.json()) as QrdApiResponse;
      if (body.ok && body.plan) {
        let finalPlan = body.plan;
        let finalElapsed = body.elapsedMs;

        // Jika luar DIY & skala mencapai Kelas A, muat ulang opsi Dukungan Nasional DIY
        if (
          finalPlan.routingScope === "national_pwm" &&
          resolvedProposedClass === "A" &&
          !finalPlan.nationalRouting?.diyNationalSupportEligible
        ) {
          try {
            const classARes = await fetch("/api/v1/qrd", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                scenarioKey: "custom",
                hazardType: inc.hazard,
                targetLabel: inc.title,
                targetLat: inc.coordinates[1],
                targetLng: inc.coordinates[0],
                maxUnits: 5,
                provinceName: inc.provinceName,
                regionScope: inc.regionScope,
                responseClass: "A",
              }),
            });
            if (classARes.ok) {
              const classABody = (await classARes.json()) as QrdApiResponse;
              if (classABody.ok && classABody.plan) {
                finalPlan = classABody.plan;
                finalElapsed = classABody.elapsedMs;
              }
            }
          } catch {
            // Pertahankan hasil awal bila gagal
          }
        }

        setQrdPlan(finalPlan);
        setQrdElapsedMs(finalElapsed);
        setSelectedQrdUnitId(finalPlan.selectedUnits[0]?.unitId ?? null);
      } else {
        setQrdPlan(null);
      }
    } else {
      setQrdPlan(null);
    }
    setQrdLoading(false);
  }, []);

  const lastLoadedKeyRef = useRef<string | null>(null);
  const unverifiedTier3 = incident ? isUnverifiedTier3(incident) : false;

  // Muat tiket penugasan konfirmasi relawan (Ground Check) terbaru untuk insiden Mode Live (Fase N17)
  useEffect(() => {
    if (!incident || incident.mode !== "live") {
      setGroundCheckAssignment(null);
      setGroundCheckLoading(false);
      setAssignFormOpen(false);
      setConfirmFormOpen(false);
      return;
    }

    let cancelled = false;
    setGroundCheckLoading(true);
    setAssignFormOpen(false);
    setConfirmFormOpen(false);

    fetch(
      `/api/v1/verification-assignments?incidentId=${encodeURIComponent(incident.id)}`,
      { cache: "no-store" }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          body: {
            ok?: boolean;
            latest?: GroundCheckAssignmentClientDto | null;
            assignments?: GroundCheckAssignmentClientDto[];
          } | null
        ) => {
          if (cancelled) return;
          if (body?.ok) {
            setGroundCheckAssignment(
              body.latest ?? body.assignments?.[0] ?? null
            );
          } else {
            setGroundCheckAssignment(null);
          }
        }
      )
      .catch(() => {
        if (!cancelled) setGroundCheckAssignment(null);
      })
      .finally(() => {
        if (!cancelled) setGroundCheckLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [incident?.id, incident?.mode]);

  useEffect(() => {
    if (!incident) {
      lastLoadedKeyRef.current = null;
      setNeedsProfile(null);
      setKelasData(null);
      setQrdPlan(null);
      setVerifyFeedback(null);
      setLifecycleFeedback(null);
      onRoutesChange(null);
      return;
    }

    const loadKey = `${incident.id}:${unverifiedTier3 ? "unverified" : "verified"}:${incident.hazard}:${incident.affected}:${incident.displaced}`;
    const prevKey = lastLoadedKeyRef.current;
    if (prevKey === loadKey) {
      return;
    }
    const isSameIncident = Boolean(
      prevKey && prevKey.startsWith(`${incident.id}:`)
    );
    lastLoadedKeyRef.current = loadKey;
    onRoutesChange(null);

    // Dilarang menjalankan estimasi dampak / kebutuhan / Kelas C-B-A / QRD untuk sinyal Tier 3 belum diverifikasi!
    if (unverifiedTier3) {
      setNeedsProfile(null);
      setKelasData(null);
      setQrdPlan(null);
      setNeedsLoading(false);
      setKelasLoading(false);
      setQrdLoading(false);
      if (!isSameIncident) {
        setVerifyFeedback(null);
        setLifecycleFeedback(null);
      }
      return;
    }

    void loadIncidentAnalyses(incident, isSameIncident);
  }, [incident, unverifiedTier3, loadIncidentAnalyses, onRoutesChange]);

  const top5Units = useMemo<QrdCandidateUnit[]>(
    () => (qrdPlan?.selectedUnits ?? []).slice(0, 5),
    [qrdPlan]
  );

  // Kirim ringkasan analisis terhitung ke HUD Lingkaran A di Peta (Satu Dunia, Satu Angka)
  useEffect(() => {
    if (!onIntelReady) return;
    if (!incident || unverifiedTier3) {
      onIntelReady(null);
      return;
    }
    const evalObj = kelasData?.evaluation ?? null;
    const topUnit = top5Units[0] ?? null;
    onIntelReady({
      incidentId: incident.id,
      totalVolunteers: needsProfile?.totals.totalKompetensiRelawan,
      poskorCount: needsProfile?.totals.poskorCount,
      posyanCount: needsProfile?.totals.posyanCount,
      waterLitersPerDay: needsProfile?.totals.waterLitersPerDay,
      proposedClass: evalObj?.proposedClass,
      rasioDaerahPct:
        evalObj !== null ? Math.round(evalObj.rasioCukupDaerah * 100) : undefined,
      rasioWilayahPct:
        evalObj !== null ? Math.round(evalObj.rasioCukupWilayah * 100) : undefined,
      unknownUnitCount: needsProfile?.capacitySummary?.unknownUnits.length,
      topQrdUnitName: topUnit?.name,
      topQrdEtaMin: topUnit?.estimatedMinutes,
    });
  }, [incident, unverifiedTier3, needsProfile, kelasData, top5Units, onIntelReady]);

  const activeWhyUnit = useMemo<QrdCandidateUnit | null>(() => {
    if (top5Units.length === 0) return null;
    return (
      top5Units.find((u) => u.unitId === selectedQrdUnitId) ?? top5Units[0] ?? null
    );
  }, [top5Units, selectedQrdUnitId]);

  if (!incident) return null;

  const sevMeta = SEVERITY_BADGE_MAP[incident.severity];
  const evaluation = kelasData?.evaluation ?? null;
  const tierMeta =
    incident.mode === "live"
      ? getTrustTierVisualMeta(incident.trustTier)
      : null;
  const lifecycleMeta =
    incident.mode === "live"
      ? getLifecycleVisualMeta(incident.lifecycleStatus)
      : null;
  const groundCheckUi = resolveGroundCheckUiState(
    incident,
    groundCheckAssignment
  );
  const capDisplay = resolveBmkgCapDisplay(incident);
  const footerQrdStatus = formatFooterQrdStatusSummary(
    qrdPlan,
    qrdLoading,
    activeRole.jabatan
  );
  const qrdFullHref = `/qrd?incident=${encodeURIComponent(incident.id)}&mode=${incident.mode}&hazard=${encodeURIComponent(incident.hazard)}&lat=${incident.coordinates[1]}&lng=${incident.coordinates[0]}&label=${encodeURIComponent(incident.title)}${incident.provinceName ? `&province=${encodeURIComponent(incident.provinceName)}` : ""}${incident.regionScope ? `&regionScope=${encodeURIComponent(incident.regionScope)}` : ""}`;

  const handleSubmitGroundCheckAssignment = async (
    payload: GroundCheckAssignFormPayload
  ): Promise<GroundCheckActionResult> => {
    try {
      const res = await apiFetch("/api/v1/verification-assignments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          incidentId: incident.id,
          incidentTitle: incident.title,
          regionName: payload.regionName,
          hazardType: incident.hazard,
          assignedUnit: payload.assignedUnit,
          assigneeName: payload.assigneeName,
          assigneeContact: payload.assigneeContact || null,
          deadlineMinutes: payload.deadlineMinutes,
          checklist: payload.checklist,
          notes: payload.notes || null,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        assignment?: GroundCheckAssignmentClientDto;
      };
      if (res.ok && body.ok && body.assignment) {
        setGroundCheckAssignment(body.assignment);
        onIncidentGroundCheckUpdated?.({
          ...incident,
          confirmationState: "ASSIGNED",
        });
        return {
          ok: true,
          status: res.status,
          message: `Tiket ${body.assignment.id} berhasil dikirim ke ${body.assignment.assignedUnit}.`,
        };
      }
      return {
        ok: false,
        status: res.status,
        message: body.error ?? `Penugasan ditolak (HTTP ${res.status}).`,
      };
    } catch {
      return {
        ok: false,
        status: 500,
        message: "Gagal menghubungi endpoint penugasan konfirmasi lapangan.",
      };
    }
  };

  const handleSubmitGroundCheckConfirmation = async (
    payload: GroundCheckConfirmFormPayload
  ): Promise<GroundCheckActionResult> => {
    if (!groundCheckAssignment) {
      return {
        ok: false,
        status: 422,
        message: "Belum ada tiket penugasan aktif untuk diperbarui.",
      };
    }
    try {
      const res = await apiFetch(
        `/api/v1/verification-assignments/${encodeURIComponent(groundCheckAssignment.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            status: payload.status,
            resultSummary: payload.resultSummary,
            confirmedHazardType: payload.confirmedHazardType,
            confirmedAffected: payload.confirmedAffected,
            confirmedDisplaced: payload.confirmedDisplaced,
            confirmedSource: "RELAWAN",
          }),
        }
      );
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        assignment?: GroundCheckAssignmentClientDto;
      };
      if (res.ok && body.ok && body.assignment) {
        setGroundCheckAssignment(body.assignment);
        if (payload.status === "CONFIRMED_DISASTER") {
          const nextAffected =
            typeof payload.confirmedAffected === "number" &&
            payload.confirmedAffected > 0
              ? payload.confirmedAffected
              : incident.affected;
          const nextDisplaced =
            typeof payload.confirmedDisplaced === "number" &&
            payload.confirmedDisplaced >= 0
              ? payload.confirmedDisplaced
              : incident.displaced;
          const nextHazard = payload.confirmedHazardType ?? incident.hazard;
          onIncidentGroundCheckUpdated?.({
            ...incident,
            hazard: nextHazard,
            affected: nextAffected,
            affectedLow: Math.round(nextAffected * 0.85),
            affectedHigh: Math.round(nextAffected * 1.15),
            displaced: nextDisplaced,
            verificationStatus: "TERVERIFIKASI",
            confirmationState: "CONFIRMED_BY_VOLUNTEER",
            impactVerified: true,
            summary: payload.resultSummary || incident.summary,
            // officialStatus TIDAK pernah diubah oleh konfirmasi relawan
          });
        } else {
          onIncidentGroundCheckUpdated?.({
            ...incident,
            confirmationState: "CONFIRMED_SAFE",
            summary: payload.resultSummary || incident.summary,
          });
        }
        return {
          ok: true,
          status: res.status,
          message:
            payload.status === "CONFIRMED_DISASTER"
              ? "Hasil konfirmasi bencana tersimpan — tombol pengerahan QRD & Surat Tugas kini dibuka."
              : "Hasil konfirmasi aman tersimpan (Pantau Cuaca).",
        };
      }
      return {
        ok: false,
        status: res.status,
        message: body.error ?? `Pembaruan konfirmasi ditolak (HTTP ${res.status}).`,
      };
    } catch {
      return {
        ok: false,
        status: 500,
        message: "Gagal menghubungi endpoint konfirmasi relawan.",
      };
    }
  };

  const handlePrimaryFooterAction = () => {
    if (groundCheckUi.primaryFooterAction === "ground-check") {
      setActiveTab("dampak");
      if (
        groundCheckUi.state === "ASSIGNED" ||
        groundCheckUi.state === "IN_PROGRESS"
      ) {
        setAssignFormOpen(false);
        setConfirmFormOpen(true);
      } else {
        setConfirmFormOpen(false);
        setAssignFormOpen(true);
      }
      window.setTimeout(() => {
        groundCheckSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      }, 60);
      return;
    }
    void handleDispatchSuratTugas();
  };
  const corroboratingList: CorroboratingSource[] =
    incident.corroboratingSources && incident.corroboratingSources.length > 0
      ? incident.corroboratingSources
      : [
          {
            sourceName: incident.sourceName,
            sourceType: incident.sourceType,
            sourceUrl: incident.sourceUrl,
            title: incident.title,
            publishedAt: incident.occurredAt,
            authority: incident.authorityCode,
          },
        ];

  const handleVerifyTier3ByCoordinator = async () => {
    if (incident.mode !== "live") return;
    setVerifyBusy(true);
    setVerifyFeedback(null);
    try {
      const res = await apiFetch("/api/v1/live/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          incidentId: incident.id,
          sourceType: incident.sourceType,
          note: `Dikonfirmasi koordinator (${activeRole.jabatan}) via Command Drawer.`,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        verifiedByJabatan?: string;
        corroboratingEntry?: CorroboratingSource;
      };
      if (res.ok && body.ok) {
        const nextSources = body.corroboratingEntry
          ? [...corroboratingList, body.corroboratingEntry]
          : corroboratingList;
        const updatedIncident: IncidentRecord = {
          ...incident,
          officialStatus: null,
          verificationStatus: "TERVERIFIKASI",
          trustTier: "TIER_2_TERKONFIRMASI",
          trustBadgeLabel: "Terkonfirmasi Koordinator MDMC",
          lifecycleStatus:
            incident.lifecycleStatus === "SELESAI_ARSIP"
              ? "SELESAI_ARSIP"
              : "AKTIF_TERKONFIRMASI",
          impactVerified: true,
          corroboratingSources: nextSources,
        };
        setVerifyFeedback({
          ok: true,
          status: res.status,
          message: `Terkonfirmasi oleh ${body.verifiedByJabatan ?? activeRole.jabatan} — dinaikkan ke Tier 2 (Internal MDMC; Status Resmi pemerintah tetap kosong).`,
        });
        onIncidentVerified?.(updatedIncident);
      } else {
        setVerifyFeedback({
          ok: false,
          status: res.status,
          message: body.error ?? `Verifikasi ditolak (HTTP ${res.status}).`,
        });
      }
    } catch {
      setVerifyFeedback({
        ok: false,
        status: 500,
        message: "Gagal menghubungi endpoint verifikasi koordinator.",
      });
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleUpdateLifecycleStatus = async (
    nextStatus: Extract<
      LifecycleStatus,
      "AKTIF_TERKONFIRMASI" | "SELESAI_ARSIP" | "DITOLAK_NON_KEJADIAN"
    >
  ) => {
    if (incident.mode !== "live") return;
    setLifecycleBusy(true);
    setLifecycleFeedback(null);
    const noteText =
      nextStatus === "AKTIF_TERKONFIRMASI"
        ? `Dikonfirmasi masih aktif oleh ${activeRole.jabatan} (${activeRole.unit}) melalui Command Drawer.`
        : nextStatus === "DITOLAK_NON_KEJADIAN"
          ? `Ditandai bukan bencana (ditolak) oleh ${activeRole.jabatan} (${activeRole.unit}) melalui Command Drawer.`
          : `Ditandai selesai / surut oleh ${activeRole.jabatan} (${activeRole.unit}) melalui Command Drawer.`;
    try {
      const res = await apiFetch(
        `/api/v1/live/incidents/${encodeURIComponent(incident.id)}/status`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            lifecycleStatus: nextStatus,
            note: noteText,
          }),
        }
      );
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        lifecycleStatus?: LifecycleStatus;
        crossCheckMeta?: CrossCheckMeta;
        updatedByJabatan?: string;
      };
      if (res.ok && body.ok && body.lifecycleStatus) {
        const updatedIncident: IncidentRecord = {
          ...incident,
          lifecycleStatus: body.lifecycleStatus,
          crossCheckMeta: body.crossCheckMeta ?? incident.crossCheckMeta,
        };
        const statusLabel =
          body.lifecycleStatus === "AKTIF_TERKONFIRMASI"
            ? "Aktif Terkonfirmasi"
            : body.lifecycleStatus === "DITOLAK_NON_KEJADIAN"
              ? "Ditolak (Bukan Bencana)"
              : "Selesai / Arsip";
        setLifecycleFeedback({
          ok: true,
          status: res.status,
          message: `Status diperbarui ke "${statusLabel}" oleh ${body.updatedByJabatan ?? activeRole.jabatan} (catatan internal MDMC; Status Resmi pemerintah tidak berubah).`,
        });
        onIncidentLifecycleUpdated?.(updatedIncident);
      } else {
        setLifecycleFeedback({
          ok: false,
          status: res.status,
          message:
            body.error ?? `Pembaruan status ditolak (HTTP ${res.status}).`,
        });
      }
    } catch {
      setLifecycleFeedback({
        ok: false,
        status: 500,
        message: "Gagal menghubungi endpoint pembaruan siklus hidup.",
      });
    } finally {
      setLifecycleBusy(false);
    }
  };

  // N20-3: berita media Live ditolak lewat dialog umpan balik (alasan + audit + usulan kamus); sinyal non-berita
  // (mis. OSINT/relawan Tier 3) tetap memakai penolakan status langsung.
  const feedbackEligible = isNewsFeedbackEligible(incident);
  const handleRejectClick = () => {
    if (feedbackEligible) {
      setFeedbackOpen(true);
      return;
    }
    void handleUpdateLifecycleStatus("DITOLAK_NON_KEJADIAN");
  };
  const handleFeedbackSubmitted = (result: NewsFeedbackSubmitResult) => {
    if (result.lifecycleStatus === "DITOLAK_NON_KEJADIAN") {
      // Induk (HomeWorkspace) menyingkirkan insiden dari peta dan menyegarkan data Live.
      onIncidentLifecycleUpdated?.({ ...incident, lifecycleStatus: "DITOLAK_NON_KEJADIAN" });
      return;
    }
    setLifecycleFeedback({
      ok: true,
      status: 200,
      message:
        "Umpan balik \"sudah benar\" tersimpan (log audit + kandidat golden set). Status Resmi pemerintah tidak berubah.",
    });
  };

  const handleToggleRoutesOnMap = () => {
    if (routesVisible) {
      onRoutesChange(null);
      return;
    }
    if (top5Units.length === 0) return;
    const geo = buildQrdRouteGeoJson(incident.coordinates, top5Units);
    onRoutesChange(geo);
  };

  const handleApproveClass = async () => {
    if (!evaluation) return;
    setApproveBusy(true);
    setApproveFeedback(null);
    try {
      const res = await apiFetch(
        `/api/v1/events/${encodeURIComponent(incident.id)}/kelas-respons/approve`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            targetClass: evaluation.proposedClass,
            downgradeApprovedByPreviousLevel: false,
          }),
        }
      );
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        approval?: PersistedClassApproval;
      };
      if (res.ok && body.ok && body.approval) {
        setApproveFeedback({
          ok: true,
          status: res.status,
          message: `Kelas ${body.approval.approvedClass} disetujui secara demo oleh ${body.approval.approvedByJabatan} (${body.approval.demoNotice}).`,
        });
      } else {
        setApproveFeedback({
          ok: false,
          status: res.status,
          message: body.error ?? `Ditolak backend (HTTP ${res.status}).`,
        });
      }
    } finally {
      setApproveBusy(false);
    }
  };

  const handleRunWhatIfKelasA = async () => {
    setWhatIfBusy(true);
    try {
      const res = await fetch(
        `/api/v1/events/${encodeURIComponent(incident.id)}/kelas-respons/what-if`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            faktor_dampak: 4,
            tambah_provinsi: true,
            at: "13:20",
          }),
        }
      );
      if (res.ok) {
        const body = (await res.json()) as WhatIfResult & { ok: boolean };
        if (body.ok) {
          setWhatIfResult(body);
        }
      }
    } finally {
      setWhatIfBusy(false);
    }
  };

  const handleDispatchSuratTugas = async () => {
    if (top5Units.length === 0 || qrdBlockedReason) return;
    setDispatchBusy(true);
    setDispatchFeedback(null);
    try {
      const res = await apiFetch("/api/v1/qrd/dispatch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          scenarioKey: "custom",
          hazardType: incident.hazard,
          targetLabel: incident.title,
          targetLat: incident.coordinates[1],
          targetLng: incident.coordinates[0],
          unitIds: top5Units.map((u) => u.unitId),
          commsStatus: "normal",
          provinceName: incident.provinceName,
          regionScope: incident.regionScope,
          responseClass: evaluation?.proposedClass,
          incidentId: incident.mode === "live" ? incident.id : undefined,
        }),
      });
      const body = (await res.json()) as {
        ok: boolean;
        error?: string;
        issuedSuratTugas?: IssuedSuratTugasSummary[];
        notices?: { created: number; recipients: Array<{ toUnitName: string; channel: string }> };
      };
      if (res.ok && body.ok) {
        const direct = (body.notices?.recipients ?? []).filter((r) => r.channel === "koordinasi").map((r) => r.toUnitName);
        const tembusan = (body.notices?.recipients ?? []).filter((r) => r.channel !== "koordinasi").map((r) => r.toUnitName);
        const noticeText =
          body.notices && body.notices.recipients.length > 0
            ? ` Notifikasi dikirim ke akun unit: ${direct.length > 0 ? `Koordinasi → ${direct.join(", ")}` : "tanpa unit MDMC lain"}${tembusan.length > 0 ? `; tembusan Pimpinan → ${tembusan.join(", ")}` : ""} (PCM/PRM hanya lewat Jalur Pimpinan).`
            : "";
        setDispatchFeedback({
          ok: true,
          status: res.status,
          message: `Pengerahan QRD disetujui (${top5Units.length} unit). ${body.issuedSuratTugas?.length ?? 0} draf Surat Tugas relawan diterbitkan.${noticeText}`,
          suratTugas: body.issuedSuratTugas,
        });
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

  const visibleNeedRows: NeedRow[] = needsProfile ? needsProfile.tabs[needsTab] : [];

  return (
    <aside
      data-testid="command-drawer"
      aria-label="Command Drawer Analisis Kejadian"
      className="absolute right-0 top-0 bottom-0 z-20 flex w-full sm:w-[440px] lg:w-[470px] flex-col border-l border-slate-300 bg-white shadow-2xl"
    >
      {/* Header Drawer */}
      <div className="shrink-0 border-b border-slate-200 bg-slate-900 px-4 py-3 text-white space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
              <span className="rounded bg-white/15 px-1.5 py-0.5 text-slate-100 uppercase">
                {HAZARD_LABELS_ID[incident.hazard]}
              </span>
              <span
                className={`rounded px-1.5 py-0.5 ${
                  incident.sourceType === "SIMULASI"
                    ? "bg-amber-400 text-slate-950"
                    : incident.sourceType === "BMKG" ||
                        incident.sourceType === "USGS" ||
                        incident.sourceType === "BNPB" ||
                        incident.sourceType === "PVMBG" ||
                        incident.sourceType === "VAAC"
                      ? "bg-sky-700 text-white"
                      : "bg-emerald-700 text-white"
                }`}
              >
                {incident.sourceType}
              </span>
              {tierMeta && (
                <span
                  data-testid="drawer-trust-tier-badge"
                  className={`${tierMeta.badgeClassName} rounded px-1.5 py-0.5 text-[10px] font-bold`}
                >
                  {incident.trustTier === "TIER_2_TERKONFIRMASI"
                    ? `${tierMeta.shortLabel} (${corroboratingList.length} sumber)`
                    : tierMeta.shortLabel}
                </span>
              )}
              {lifecycleMeta && (
                <span
                  data-testid="drawer-header-lifecycle-badge"
                  className={`${
                    !unverifiedTier3 && groundCheckUi.headerBadgeClassName
                      ? groundCheckUi.headerBadgeClassName
                      : lifecycleMeta.badgeClassName
                  } rounded px-1.5 py-0.5 text-[10px] font-bold`}
                >
                  {!unverifiedTier3 && groundCheckUi.headerBadgeLabel
                    ? groundCheckUi.headerBadgeLabel
                    : lifecycleMeta.label}
                </span>
              )}
              <span className="text-slate-300 font-normal">
                {formatIncidentTimeShort(incident.occurredAt)}
              </span>
            </div>
            <h2
              data-testid="drawer-incident-title"
              className="text-sm font-extrabold leading-snug text-white"
            >
              {incident.title}
            </h2>
          </div>

          <button
            type="button"
            data-testid="command-drawer-close"
            aria-label="Tutup Command Drawer"
            onClick={onClose}
            className="shrink-0 rounded-md p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Baris 2 Kolom Sejajar Wajib (Aturan 1 AGENTS.md): Status Resmi vs Internal MDMC */}
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div
            data-testid="drawer-official-status"
            className="rounded-lg border border-sky-400/40 bg-sky-950/60 p-2"
          >
            <div className="text-[9px] font-bold uppercase tracking-wider text-sky-300">
              Status Resmi (BMKG/BPBD)
            </div>
            <div className="mt-0.5 text-[11px] font-semibold text-white leading-snug line-clamp-2">
              {incident.officialStatus
                ? incident.officialStatus
                : "Belum ada penetapan resmi (kosong)"}
            </div>
          </div>

          <div
            data-testid="drawer-internal-status"
            className="rounded-lg border border-amber-400/40 bg-slate-800/90 p-2 space-y-1"
          >
            <div className="text-[9px] font-bold uppercase tracking-wider text-amber-300">
              Internal MDMC (usulan)
            </div>
            {unverifiedTier3 ? (
              <div
                data-testid="drawer-internal-unverified-badge"
                className="inline-flex items-center rounded border border-dashed border-amber-300/80 bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-200"
              >
                Perlu Verifikasi (Belum Ditetapkan)
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1">
                <span
                  className={`${sevMeta.className} rounded px-1.5 py-0.5 text-[10px] font-extrabold`}
                >
                  {sevMeta.label}
                </span>
                {evaluation && (
                  <span className="kelas-respons-badge rounded px-1.5 py-0.5 text-[9px]">
                    KELAS {evaluation.proposedClass}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4 Sub-Tab Navigasi Drawer */}
      <div
        role="tablist"
        aria-label="Sub-tab Command Drawer"
        className="shrink-0 grid grid-cols-4 border-b border-slate-200 bg-slate-50 text-[11px] font-bold"
      >
        {(
          [
            { id: "dampak", label: "Dampak", icon: Layers },
            { id: "kebutuhan", label: "Kebutuhan", icon: Calculator },
            { id: "kelas", label: "Kelas C/B/A", icon: Scale },
            { id: "qrd", label: "QRD & Rute", icon: Zap },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`drawer-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center justify-center gap-1 border-b-2 px-2 py-2.5 transition ${
                active
                  ? "border-emerald-700 bg-white text-emerald-900"
                  : "border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Konten Scrollable Tab */}
      <div className="flex-1 overflow-y-auto p-4 text-xs space-y-4">
        {/* ==================== TAB 1: DAMPAK & SUMBER ==================== */}
        {activeTab === "dampak" && (
          <div data-testid="drawer-panel-dampak" className="space-y-4">
            {incident.estimationLabel && (
              <div
                className={`rounded-lg border px-3 py-2 text-[11px] font-semibold flex items-start gap-2 ${
                  incident.mode === "simulation"
                    ? "border-amber-300 bg-amber-50 text-amber-950"
                    : "border-sky-200 bg-sky-50 text-sky-950"
                }`}
              >
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{incident.estimationLabel}</span>
              </div>
            )}

            {/* Kartu Verifikasi Lapangan & Penugasan Relawan (Tepat di Bawah Banner Biru · Fase N17) */}
            {!unverifiedTier3 && groundCheckUi.showCard && (
              <div ref={groundCheckSectionRef}>
                <GroundCheckCard
                  incident={incident}
                  assignment={groundCheckAssignment}
                  loading={groundCheckLoading}
                  activeRoleJabatan={activeRole.jabatan}
                  assignFormOpen={assignFormOpen}
                  onOpenAssignForm={() => {
                    setConfirmFormOpen(false);
                    setAssignFormOpen(true);
                  }}
                  onCloseAssignForm={() => setAssignFormOpen(false)}
                  confirmFormOpen={confirmFormOpen}
                  onOpenConfirmForm={() => {
                    setAssignFormOpen(false);
                    setConfirmFormOpen(true);
                  }}
                  onCloseConfirmForm={() => setConfirmFormOpen(false)}
                  onSubmitAssignment={handleSubmitGroundCheckAssignment}
                  onSubmitConfirmation={handleSubmitGroundCheckConfirmation}
                />
              </div>
            )}

            {unverifiedTier3 ? (
              <div
                data-testid="drawer-unverified-impact-notice"
                className="rounded-xl border-2 border-dashed border-amber-400 bg-amber-50/90 p-3.5 space-y-2 text-amber-950"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="h-4 w-4 shrink-0 mt-0.5 text-amber-700"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <div className="text-xs font-extrabold text-amber-950">
                      Belum diverifikasi (menunggu kaji cepat relawan / konfirmasi otoritas)
                    </div>
                    <p className="text-[11px] leading-relaxed text-amber-900">
                      Sinyal awal <strong>Tier 3</strong> (berita media tunggal atau OSINT belum terkonfirmasi) tidak menampilkan estimasi korban, pengungsi, luasan terdampak, lencana Siaga/Awas, Kelas Respons C/B/A, maupun tombol QRD sebelum diverifikasi oleh Koordinator MDMC atau dikonfirmasi otoritas resmi.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] font-semibold text-amber-900">
                  <span className="rounded bg-white/90 px-2 py-0.5 border border-amber-300">
                    Wilayah: {incident.kabupatenNames.join(", ")}
                  </span>
                  {incident.provinceName && (
                    <span className="rounded bg-white/90 px-2 py-0.5 border border-amber-300">
                      {incident.provinceName}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <>
                {groundCheckUi.impactSectionSubheader && (
                  <div
                    data-testid="drawer-indicative-exposure-header"
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold flex items-center justify-between gap-2 ${
                      groundCheckUi.needsConfirmationBeforeQrd
                        ? "border-amber-300 bg-amber-50 text-amber-950"
                        : "border-emerald-300 bg-emerald-50 text-emerald-950"
                    }`}
                  >
                    <span>{groundCheckUi.impactSectionSubheader}</span>
                    {groundCheckUi.needsConfirmationBeforeQrd && (
                      <span className="shrink-0 rounded bg-amber-200 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-950">
                        Indikatif
                      </span>
                    )}
                  </div>
                )}

                {/* Grid 4 Metrik Utama */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Perkiraan Jiwa Terdampak
                    </div>
                    <div
                      data-testid="drawer-metric-affected"
                      className="mt-1 text-lg font-extrabold text-slate-900 font-mono"
                    >
                      {incident.mode === "live" ? liveImpactHeadline(incident).text : incident.affected.toLocaleString("id-ID")}
                    </div>
                    <div className="text-[10px] text-slate-600">
                      {incident.mode === "live"
                        ? "Internal MDMC (usulan); lihat Penilaian Dampak di halaman detail"
                        : `Rentang ±15%: ${incident.affectedLow.toLocaleString("id-ID")}–${incident.affectedHigh.toLocaleString("id-ID")}`}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Estimasi Pengungsi
                    </div>
                    <div
                      data-testid="drawer-metric-displaced"
                      className="mt-1 text-lg font-extrabold text-emerald-900 font-mono"
                    >
                      {incident.mode === "live"
                        ? incident.impactAssessment?.fields.mengungsiJiwa
                          ? impactValueText(incident.impactAssessment.fields.mengungsiJiwa)
                          : !incident.impactAssessment && incident.displaced > 0
                            ? incident.displaced.toLocaleString("id-ID")
                            : "Belum ada angka"
                        : incident.displaced.toLocaleString("id-ID")}
                    </div>
                    <div className="text-[10px] text-slate-600">
                      {incident.mode === "live"
                        ? incident.impactAssessment?.fields.mengungsiJiwa
                          ? "Angka pengungsi dari penilaian dampak"
                          : !incident.impactAssessment && incident.displaced > 0
                            ? "Estimasi model (bukan laporan)"
                            : "Data pengungsi belum dilaporkan"
                        : incident.displaced === 0
                          ? "Fokus layanan di tempat (tanpa pengungsian)"
                          : "Jiwa perlu hunian / Posyan"}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Luasan Terdampak
                    </div>
                    <div
                      data-testid="drawer-metric-area"
                      className="mt-1 text-lg font-extrabold text-slate-900 font-mono"
                    >
                      {incident.areaKm2.toLocaleString("id-ID")} km²
                    </div>
                    <div className="text-[10px] text-slate-600">
                      {incident.corridorKm > 0
                        ? `Koridor aliran: ${incident.corridorKm} km`
                        : "Cakupan sebaran spasial"}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">
                      Kalurahan Terdampak
                    </div>
                    <div
                      data-testid="drawer-metric-kalurahan"
                      className="mt-1 text-lg font-extrabold text-slate-900 font-mono"
                    >
                      {incident.kalurahanCount} kal.
                    </div>
                    <div className="text-[10px] text-slate-600 truncate">
                      {incident.kabupatenNames.join(", ")}
                    </div>
                  </div>
                </div>

                {/* Pratinjau ShakeMap BMKG & Intensitas MMI (Fase N18 · Fallback Aman Saat Luring) */}
                {(incident.hazard === "gempa" || incident.hazard === "tsunami") &&
                  (incident.shakemapUrl || incident.feltReport) && (
                    <div
                      data-testid="drawer-bmkg-shakemap-card"
                      className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wide text-sky-950">
                          Peta Guncangan BMKG (ShakeMap &amp; MMI)
                        </span>
                        {incident.shakemapUrl && (
                          <a
                            href={incident.shakemapUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[10px] font-bold text-sky-800 underline hover:text-sky-950"
                          >
                            Buka ShakeMap ↗
                          </a>
                        )}
                      </div>
                      {incident.feltReport && (
                        <div className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-800">
                          <span className="font-bold text-sky-950">Dirasakan (MMI): </span>
                          {incident.feltReport}
                        </div>
                      )}
                      {incident.shakemapUrl && !shakemapFailed ? (
                        <div className="overflow-hidden rounded-lg border border-sky-200 bg-slate-950">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={incident.shakemapUrl}
                            alt={`BMKG ShakeMap ${incident.title}`}
                            loading="lazy"
                            onError={() => setShakemapFailed(true)}
                            className="h-auto max-h-56 w-full object-contain"
                          />
                        </div>
                      ) : incident.shakemapUrl ? (
                        <div
                          data-testid="drawer-shakemap-offline-fallback"
                          className="rounded-lg border border-dashed border-sky-300 bg-white/90 p-2.5 text-[10.5px] text-slate-600"
                        >
                          Pratinjau gambar ShakeMap BMKG tidak dapat dimuat saat luring; data koordinat &amp; skala MMI tetap tersedia di atas.
                        </div>
                      ) : null}
                    </div>
                  )}

                {/* Pratinjau Prediksi Sebaran Abu Vulkanik Darwin VAAC (+6j / +12j / +18j) */}
                {incident.vaacMeta && (
                  <div
                    data-testid="drawer-vaac-ash-card"
                    className="rounded-xl border border-amber-300 bg-amber-50/75 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wide text-amber-950">
                        Prediksi Arah Abu Vulkanik (Darwin VAAC)
                      </span>
                      <Link
                        href="/gunung-api"
                        className="text-[10px] font-bold text-orange-800 underline hover:text-orange-950"
                      >
                        Direktori Gunung Api →
                      </Link>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
                      <div className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5">
                        <div className="text-[9px] uppercase text-slate-500">Ketinggian Abu</div>
                        <div className="font-mono font-bold text-slate-900">
                          {incident.vaacMeta.flightLevel ?? "SFC/FL150"}
                        </div>
                      </div>
                      <div className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5">
                        <div className="text-[9px] uppercase text-slate-500">Arah &amp; Kecepatan</div>
                        <div className="font-mono font-bold text-orange-900">
                          {incident.vaacMeta.movementText || "Lihat poligon di peta"}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                      <span className="rounded bg-white border border-amber-200 px-2 py-0.5 text-slate-700">
                        Buletin: {incident.vaacMeta.advisoryNumber ?? "-"}
                      </span>
                      {incident.vaacMeta.polygons.observed && (
                        <span className="rounded bg-orange-600 px-2 py-0.5 text-white">
                          Teramati (Obs)
                        </span>
                      )}
                      {incident.vaacMeta.polygons.forecast6h && (
                        <span className="rounded bg-amber-500 px-2 py-0.5 text-slate-950">
                          +6j Tersedia
                        </span>
                      )}
                      {incident.vaacMeta.polygons.forecast12h && (
                        <span className="rounded bg-amber-400 px-2 py-0.5 text-slate-950">
                          +12j Tersedia
                        </span>
                      )}
                      {incident.vaacMeta.polygons.forecast18h && (
                        <span className="rounded bg-amber-300 px-2 py-0.5 text-slate-950">
                          +18j Tersedia
                        </span>
                      )}
                    </div>
                    {incident.vaacMeta.graphicUrl && (
                      <div className="flex items-center justify-between text-[10px] pt-0.5">
                        <span className="text-slate-600">
                          Ubah horizon +6h / +12h / +18h di panel Layer kiri peta.
                        </span>
                        <a
                          href={incident.vaacMeta.graphicUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 font-bold text-orange-800 underline hover:text-orange-950"
                        >
                          Peta BoM VAAC ↗
                        </a>
                      </div>
                    )}
                  </div>
                )}

                {/* Rincian Fisik BNPB (ANTI-BUG #1: Pisahkan tegas rumah terendam vs rusak vs tinggi air cm) */}
                {(typeof incident.submergedHouses === "number" ||
                  typeof incident.waterLevelCm === "number" ||
                  (typeof incident.damagedHouses === "number" &&
                    incident.damagedHouses > 0)) && (
                  <div
                    data-testid="drawer-physical-impact-card"
                    className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5"
                  >
                    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      Rincian Kerusakan Fisik &amp; Genangan
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-lg bg-slate-50 p-2 border border-slate-100">
                        <div className="text-[10px] text-slate-500">Rumah Terendam</div>
                        <div className="font-mono font-bold text-slate-900">
                          {typeof incident.submergedHouses === "number"
                            ? incident.submergedHouses.toLocaleString("id-ID")
                            : "—"}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2 border border-slate-100">
                        <div className="text-[10px] text-slate-500">Rumah Rusak</div>
                        <div className="font-mono font-bold text-slate-900">
                          {typeof incident.damagedHouses === "number"
                            ? incident.damagedHouses.toLocaleString("id-ID")
                            : "—"}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2 border border-slate-100">
                        <div className="text-[10px] text-slate-500">Tinggi Air</div>
                        <div className="font-mono font-bold text-slate-900">
                          {typeof incident.waterLevelCm === "number"
                            ? `${incident.waterLevelCm} cm`
                            : "Tdk tertulis"}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Rincian Kelompok Rentan */}
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    Rincian Kelompok Rentan (Prioritas Fikih Kebencanaan)
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-lg bg-slate-50 p-2 border border-slate-100">
                      <div className="text-[10px] text-slate-500">Lansia</div>
                      <div className="font-mono font-bold text-slate-900">
                        {incident.vulnerable.lansia.toLocaleString("id-ID")}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2 border border-slate-100">
                      <div className="text-[10px] text-slate-500">Balita</div>
                      <div className="font-mono font-bold text-slate-900">
                        {incident.vulnerable.balita.toLocaleString("id-ID")}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2 border border-slate-100">
                      <div className="text-[10px] text-slate-500">Ibu Hamil</div>
                      <div className="font-mono font-bold text-slate-900">
                        {incident.vulnerable.ibuHamil.toLocaleString("id-ID")}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2 border border-slate-100">
                      <div className="text-[10px] text-slate-500">Disabilitas</div>
                      <div className="font-mono font-bold text-slate-900">
                        {incident.vulnerable.disabilitas.toLocaleString("id-ID")}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Daftar Kalurahan & Kabupaten Terdampak (Klik untuk Zoom ke Batas Kalurahan) */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  Kalurahan Terdampak (Klik untuk Zoom ≥ 11.5)
                </span>
                <span className="text-[10px] text-slate-500">
                  {incident.kabupatenNames.length} kab/kota
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {incident.kalurahanNames.map((kal) => (
                  <button
                    key={kal}
                    type="button"
                    data-testid={`drawer-kalurahan-chip-${kal}`}
                    onClick={() => onFocusKalurahan(kal, incident.coordinates)}
                    className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-950 hover:bg-indigo-100 transition"
                  >
                    <MapPin className="h-3 w-3 text-indigo-600" aria-hidden="true" />
                    {kal}
                  </button>
                ))}
              </div>
            </div>

            {/* Kartu Siklus Hidup & Cross-Check Sumber Trusted (Khusus Mode Live · Fase N13) */}
            {incident.mode === "live" && lifecycleMeta && (
              <div
                data-testid="drawer-lifecycle-card"
                className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-700">
                    <Clock className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                    Siklus Hidup &amp; Cross-Check Trusted
                  </span>
                  <span
                    data-testid="drawer-lifecycle-badge"
                    className={`${lifecycleMeta.badgeClassName} rounded px-2 py-0.5 text-[10px] font-bold`}
                  >
                    {lifecycleMeta.label}
                  </span>
                </div>

                {incident.crossCheckMeta ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1.5 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                      <span className="font-mono font-bold text-slate-700">
                        Hasil: {incident.crossCheckMeta.result}
                      </span>
                      {typeof incident.crossCheckMeta.freshnessWindowHours === "number" && (
                        <span className="text-slate-500">
                          Jendela segar:{" "}
                          {incident.crossCheckMeta.freshnessWindowHours >= 48 &&
                          incident.crossCheckMeta.freshnessWindowHours % 24 === 0 &&
                          incident.crossCheckMeta.freshnessWindowHours >= 168
                            ? `${Math.round(incident.crossCheckMeta.freshnessWindowHours / 24)} hari`
                            : `${incident.crossCheckMeta.freshnessWindowHours} jam`}
                          {typeof incident.crossCheckMeta.ageHours === "number"
                            ? ` · Usia ${incident.crossCheckMeta.ageHours} jam`
                            : ""}
                        </span>
                      )}
                    </div>
                    <p
                      data-testid="drawer-crosscheck-summary"
                      className="text-xs font-medium text-slate-800 leading-snug"
                    >
                      {incident.crossCheckMeta.summary}
                    </p>
                    {incident.crossCheckMeta.checkedSources.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {incident.crossCheckMeta.checkedSources.map((src) => (
                          <span
                            key={src}
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-semibold text-slate-600"
                          >
                            {src}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <p
                    data-testid="drawer-crosscheck-summary"
                    className="text-[11px] text-slate-600 leading-snug"
                  >
                    {lifecycleMeta.description}
                  </p>
                )}

                {/* Aksi Koordinator: Konfirmasi Masih Aktif / Tandai Selesai / Surut */}
                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={lifecycleBusy}
                    data-testid="btn-lifecycle-confirm-active"
                    onClick={() =>
                      void handleUpdateLifecycleStatus("AKTIF_TERKONFIRMASI")
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-md border border-emerald-700 bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50 transition"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${lifecycleBusy ? "animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                    Konfirmasi Masih Aktif
                  </button>
                  <button
                    type="button"
                    disabled={lifecycleBusy}
                    data-testid="btn-lifecycle-mark-resolved"
                    onClick={() =>
                      void handleUpdateLifecycleStatus("SELESAI_ARSIP")
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50 transition"
                  >
                    <Archive className="h-3 w-3 text-slate-600" aria-hidden="true" />
                    Tandai Selesai / Surut
                  </button>
                </div>

                {/* N20-3: umpan balik saringan untuk berita media non-Tier-3 (Tier 3 memakai kotak verifikasi di bawah) */}
                {feedbackEligible &&
                  (incident.trustTier ?? "TIER_3_PERLU_VERIFIKASI") !==
                    "TIER_3_PERLU_VERIFIKASI" && (
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      data-testid="btn-news-feedback-open"
                      onClick={() => setFeedbackOpen(true)}
                      className="w-full inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-900 hover:bg-rose-100 transition"
                    >
                      <Ban className="h-3 w-3 text-rose-700" aria-hidden="true" />
                      Bukan Bencana Alam (Umpan Balik Saringan)
                    </button>
                  )}

                <p className="text-[10px] text-slate-500 leading-snug">
                  Aksi koordinator memperbarui status operasional internal MDMC dan
                  tidak mengubah Status Resmi pemerintah (BMKG/BNPB/BPBD).
                </p>

                {lifecycleFeedback && (
                  <div
                    data-testid="drawer-lifecycle-feedback"
                    className={`rounded-md border p-2 text-[11px] flex items-start gap-1.5 ${
                      lifecycleFeedback.ok
                        ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                        : "border-red-300 bg-red-50 text-red-950"
                    }`}
                  >
                    {lifecycleFeedback.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-red-700" />
                    )}
                    <span>
                      <strong>HTTP {lifecycleFeedback.status}:</strong>{" "}
                      {lifecycleFeedback.message}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Detail Peringatan Dini BMKG CAP (Masa Berlaku WIB, Urgency/Severity/Certainty, & Tautan <web> + XML) */}
            {capDisplay && (
              <div
                data-testid="drawer-bmkg-cap-meta"
                className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wide text-sky-950">
                    Detail Peringatan Dini BMKG (CAP)
                  </span>
                  <span
                    data-testid="drawer-cap-sent-wib"
                    className="rounded bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-sky-900 border border-sky-200"
                  >
                    {capDisplay.sentWib}
                  </span>
                </div>

                <div className="rounded-lg border border-sky-200 bg-white p-2.5 space-y-1.5 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[10px] font-bold uppercase text-slate-500">
                      Masa Berlaku (WIB)
                    </span>
                    <span
                      data-testid="drawer-cap-validity-wib"
                      className="font-mono text-[10.5px] font-bold text-slate-900"
                    >
                      {capDisplay.effectiveWib || capDisplay.sentWib}
                      {capDisplay.expiresWib
                        ? ` – ${capDisplay.expiresWib}`
                        : " (aktif sesuai rilis BMKG)"}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 pt-1 text-center">
                    <div className="rounded bg-slate-50 border border-slate-200 px-1.5 py-1">
                      <div className="text-[9px] uppercase text-slate-500">
                        Urgency
                      </div>
                      <div
                        data-testid="drawer-cap-urgency"
                        className="text-[10.5px] font-bold text-slate-900"
                      >
                        {capDisplay.urgency ?? "Immediate"}
                      </div>
                    </div>
                    <div className="rounded bg-slate-50 border border-slate-200 px-1.5 py-1">
                      <div className="text-[9px] uppercase text-slate-500">
                        Severity
                      </div>
                      <div
                        data-testid="drawer-cap-severity"
                        className="text-[10.5px] font-bold text-slate-900"
                      >
                        {capDisplay.capSeverity ?? "Moderate"}
                      </div>
                    </div>
                    <div className="rounded bg-slate-50 border border-slate-200 px-1.5 py-1">
                      <div className="text-[9px] uppercase text-slate-500">
                        Certainty
                      </div>
                      <div
                        data-testid="drawer-cap-certainty"
                        className="text-[10.5px] font-bold text-slate-900"
                      >
                        {capDisplay.certainty ?? "Observed"}
                      </div>
                    </div>
                  </div>

                  {capDisplay.areaDesc && (
                    <p className="text-[10.5px] text-slate-600 leading-snug pt-1 border-t border-slate-100">
                      <strong>Area CAP:</strong> {capDisplay.areaDesc}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {capDisplay.primaryOfficialUrl && (
                    <a
                      href={capDisplay.primaryOfficialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="btn-open-bmkg-official-web"
                      className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-sky-800 transition"
                    >
                      Buka Sumber Resmi BMKG
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                  {capDisplay.rawCapXmlUrl && (
                    <a
                      href={capDisplay.rawCapXmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="link-open-bmkg-raw-cap"
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-900 hover:underline"
                    >
                      Lihat Data Mentah CAP (XML)
                      <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Kartu Sumber & Verifikasi (Trust Tier 3 Lapis + Daftar corroboratingSources[]) */}
            <div
              data-testid="drawer-sources-verification"
              className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
                  Sumber &amp; Verifikasi {tierMeta ? "(3-Tier)" : "Data"}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {incident.geoPrecision && (
                    <span
                      data-testid="drawer-geo-precision"
                      className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 border border-slate-200"
                    >
                      Presisi: {incident.geoPrecision}
                    </span>
                  )}
                  <span className="rounded bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 border border-slate-200">
                    {incident.verificationStatus}
                  </span>
                </div>
              </div>

              {tierMeta && (
                <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span
                      className={`${tierMeta.badgeClassName} rounded px-2 py-0.5 text-[10px] font-bold`}
                    >
                      {incident.trustBadgeLabel ?? tierMeta.badgeText}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-500">
                      {corroboratingList.length} sumber tercatat
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-600 leading-relaxed">
                    {tierMeta.description}
                  </p>
                </div>
              )}

              <p className="text-xs leading-relaxed text-slate-700">
                {incident.summary}
              </p>
              {incident.specialNote && (
                <div className="rounded bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-800 border border-slate-200">
                  {incident.specialNote}
                </div>
              )}

              {/* Daftar Seluruh Sumber Konfirmasi (corroboratingSources[]) */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Daftar Sumber Konfirmasi ({corroboratingList.length})
                </div>
                <ul
                  data-testid="drawer-corroborating-list"
                  className="space-y-1.5"
                >
                  {corroboratingList.map((src, idx) => {
                    const hasValidHttpUrl =
                      typeof src.sourceUrl === "string" &&
                      /^https?:\/\//i.test(src.sourceUrl.trim());
                    return (
                      <li
                        key={`${src.sourceName}-${idx}`}
                        data-testid={`drawer-corroborating-item-${idx}`}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-700 uppercase">
                              {src.authority ?? src.sourceType}
                            </span>
                            <strong className="text-slate-900">
                              {src.sourceName}
                            </strong>
                          </div>
                          <span className="font-mono text-[10px] text-slate-500">
                            {formatIncidentTimeShort(src.publishedAt)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-700 leading-snug">
                          {src.title}
                        </div>
                        {hasValidHttpUrl && (
                          <div>
                            <a
                              href={src.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-800 hover:underline"
                            >
                              Buka Artikel / Sumber Asli
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Tombol Verifikasi & Tolak Koordinator khusus Tier 3 Mode Live */}
              {incident.mode === "live" &&
                (incident.trustTier ?? "TIER_3_PERLU_VERIFIKASI") ===
                  "TIER_3_PERLU_VERIFIKASI" && (
                  <div
                    data-testid="drawer-tier3-verify-box"
                    className="rounded-lg border border-dashed border-amber-500 bg-white p-2.5 space-y-2"
                  >
                    <p className="text-[10px] text-slate-600 leading-snug">
                      <strong>Sinyal Awal (Tier 3)</strong> belum diverifikasi dan
                      tidak memicu Status Resmi pemerintah. Koordinator MDMC dapat
                      mengonfirmasi kebenaran lapangan untuk menaikkan ke{" "}
                      <strong>Tier 2 (Aktif Terkonfirmasi)</strong> atau membuangnya
                      bila bukan kejadian bencana.
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      <button
                        type="button"
                        disabled={verifyBusy || lifecycleBusy}
                        data-testid="btn-verify-tier3-coordinator"
                        onClick={() => void handleVerifyTier3ByCoordinator()}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50 transition"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-200" aria-hidden="true" />
                        {verifyBusy
                          ? "Memverifikasi..."
                          : "Verifikasi & Konfirmasi Kejadian"}
                      </button>
                      <button
                        type="button"
                        disabled={verifyBusy || lifecycleBusy}
                        data-testid="btn-reject-tier3-non-disaster"
                        aria-haspopup={feedbackEligible ? "dialog" : undefined}
                        onClick={handleRejectClick}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-900 hover:bg-rose-100 disabled:opacity-50 transition"
                      >
                        <Ban className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                        {feedbackEligible
                          ? "Bukan Bencana Alam (Pilih Alasan)"
                          : "Tandai Bukan Bencana (Tolak)"}
                      </button>
                    </div>
                  </div>
                )}

              {verifyFeedback && (
                <div
                  data-testid="drawer-tier3-verify-feedback"
                  className={`rounded-md border p-2 text-[11px] flex items-start gap-1.5 ${
                    verifyFeedback.ok
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                      : "border-red-300 bg-red-50 text-red-950"
                  }`}
                >
                  {verifyFeedback.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-red-700" />
                  )}
                  <span>
                    <strong>HTTP {verifyFeedback.status}:</strong>{" "}
                    {verifyFeedback.message}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]">
              <span className="font-mono text-slate-500">
                Koordinat: {incident.coordinates[1].toFixed(4)},{" "}
                {incident.coordinates[0].toFixed(4)}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                {incident.mode === "live" && (
                  <Link
                    href={`/kejadian/${encodeURIComponent(incident.id)}`}
                    data-testid="drawer-open-incident-timeline"
                    className="inline-flex items-center gap-1 font-semibold text-sky-800 hover:underline"
                  >
                    Kronologi (/kejadian)
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                )}
                {!unverifiedTier3 && (
                  <Link
                    href={`/dampak?incident=${encodeURIComponent(incident.id)}&mode=${incident.mode}`}
                    data-testid="drawer-open-full-dampak"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline"
                  >
                    Buka Tampilan Penuh (/dampak)
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: KEBUTUHAN ==================== */}
        {activeTab === "kebutuhan" && (
          <div data-testid="drawer-panel-kebutuhan" className="space-y-3">
            {unverifiedTier3 ? (
              <div
                data-testid="drawer-unverified-tab-guard"
                className="rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 p-4 space-y-2.5 text-amber-950"
              >
                <div className="font-extrabold text-xs">
                  Kalkulasi Kebutuhan Dinonaktifkan — Sinyal Tier 3 Belum Diverifikasi
                </div>
                <p className="text-[11px] leading-relaxed text-amber-900">
                  Belum diverifikasi (menunggu kaji cepat relawan / konfirmasi otoritas). Lakukan verifikasi koordinator terlebih dahulu di Tab Dampak agar kebutuhan kompetensi, 4 SPM, dan fasilitas dihitung berdasarkan kejadian terkonfirmasi.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("dampak")}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                >
                  Kembali ke Tab Verifikasi
                </button>
              </div>
            ) : figuresNotice ? (
              <div data-testid="drawer-needs-not-computable" className="rounded-xl border-2 border-dashed border-slate-400 bg-slate-50 p-4 text-[11px] leading-relaxed text-slate-900">
                <div className="font-extrabold text-xs">Kebutuhan dasar belum dapat dihitung</div>
                <p className="mt-1">{figuresNotice}</p>
              </div>
            ) : needsLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Menghitung profil kebutuhan ({HAZARD_LABELS_ID[incident.hazard]})...
              </div>
            ) : needsProfile ? (
              <>
                {needsProfile.unknownWarning && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950">
                    <AlertTriangle
                      className="h-4 w-4 shrink-0 mt-0.5 text-amber-700"
                      aria-hidden="true"
                    />
                    <span>
                      <strong>{needsProfile.unknownWarning}</strong> — unit{" "}
                      <code>unknown</code> tidak dihitung sebagai tersedia.
                    </span>
                  </div>
                )}

                {/* Ringkasan Relawan Dibutuhkan vs Tersedia Daerah vs Mobilisasi dari Daerah Lain */}
                <VolunteerMobilizationCard
                  mobilization={needsProfile.volunteerMobilization}
                  compact
                />

                {/* 3 Pil Tampilan Kebutuhan */}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    data-testid="drawer-needs-pill-kompetensi"
                    onClick={() => setNeedsTab("kompetensi")}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                      needsTab === "kompetensi"
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <Users className="h-3 w-3" aria-hidden="true" />
                    Kompetensi ({needsProfile.tabs.kompetensi.length})
                  </button>
                  <button
                    type="button"
                    data-testid="drawer-needs-pill-spm"
                    onClick={() => setNeedsTab("spm")}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                      needsTab === "spm"
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <HeartPulse className="h-3 w-3" aria-hidden="true" />
                    4 SPM ({needsProfile.tabs.spm.length})
                  </button>
                  <button
                    type="button"
                    data-testid="drawer-needs-pill-fasilitas"
                    onClick={() => setNeedsTab("fasilitas")}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                      needsTab === "fasilitas"
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <Building2 className="h-3 w-3" aria-hidden="true" />
                    Fasilitas ({needsProfile.tabs.fasilitas.length})
                  </button>
                </div>

                {/* Daftar Baris Kebutuhan + Ekspansi Rumus */}
                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
                  {visibleNeedRows.map((row) => {
                    const isExpanded = expandedFormulaKey === row.key;
                    const hasGap = row.gap !== null && row.gap > 0;
                    return (
                      <div key={row.key} className="p-2.5 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-900">
                                {row.label}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                  row.dataStatus === "BERSUMBER"
                                    ? "bg-emerald-100 text-emerald-900"
                                    : "bg-slate-100 text-slate-600"
                                }`}
                              >
                                {row.dataStatus}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] font-mono">
                              <span className="text-slate-900">
                                Butuh:{" "}
                                <strong>
                                  {row.required.toLocaleString("id-ID")} {row.unit}
                                </strong>
                              </span>
                              <span className="text-slate-600">
                                Tersedia:{" "}
                                <strong>
                                  {row.available !== null
                                    ? row.available.toLocaleString("id-ID")
                                    : "-"}
                                </strong>
                              </span>
                              {row.gap !== null && (
                                <span
                                  className={
                                    hasGap
                                      ? "font-bold text-red-700"
                                      : "font-semibold text-emerald-700"
                                  }
                                >
                                  {hasGap
                                    ? `Kurang: ${row.gap.toLocaleString("id-ID")}`
                                    : "Cukup"}
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            data-testid={`drawer-formula-btn-${row.key}`}
                            onClick={() =>
                              setExpandedFormulaKey(isExpanded ? null : row.key)
                            }
                            className={`shrink-0 rounded-md border px-2 py-1 text-[10px] font-bold transition ${
                              isExpanded
                                ? "border-emerald-700 bg-emerald-700 text-white"
                                : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            Rumus
                          </button>
                        </div>

                        {isExpanded && (
                          <div
                            data-testid={`drawer-formula-detail-${row.key}`}
                            className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-[11px] space-y-1"
                          >
                            <div className="font-mono text-emerald-950">
                              <strong>Rumus Terisi:</strong> {row.formula}
                            </div>
                            <div className="font-mono text-slate-700">
                              <strong>Rentang ±15%:</strong>{" "}
                              {row.low.toLocaleString("id-ID")}–
                              {row.high.toLocaleString("id-ID")} {row.unit}
                            </div>
                            <div className="text-slate-700">
                              <strong>Sumber:</strong> {row.sourceRef}
                            </div>
                            {Object.keys(row.params).length > 0 && (
                              <div className="text-[10px] font-mono text-slate-600">
                                Parameter:{" "}
                                {Object.entries(row.params)
                                  .map(([k, v]) => `${k}=${String(v)}`)
                                  .join(" · ")}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex justify-end pt-1 text-[11px]">
                  <Link
                    href={`/kebutuhan?incident=${encodeURIComponent(incident.id)}&mode=${incident.mode}&hazard=${encodeURIComponent(incident.hazard)}`}
                    data-testid="drawer-open-full-kebutuhan"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline"
                  >
                    Buka Kalkulator Penuh (/kebutuhan)
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
                Gagal memuat kalkulasi kebutuhan.
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: KELAS C/B/A ==================== */}
        {activeTab === "kelas" && (
          <div data-testid="drawer-panel-kelas" className="space-y-3.5">
            {unverifiedTier3 ? (
              <div
                data-testid="drawer-unverified-tab-guard"
                className="rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 p-4 space-y-2.5 text-amber-950"
              >
                <div className="font-extrabold text-xs">
                  Evaluasi Kelas Respons C/B/A Dinonaktifkan — Sinyal Tier 3 Belum Diverifikasi
                </div>
                <p className="text-[11px] leading-relaxed text-amber-900">
                  MDIS tidak menerbitkan usulan Kelas C/B/A maupun lencana Siaga/Awas untuk sinyal media tunggal / OSINT sebelum diverifikasi oleh Koordinator MDMC atau dikonfirmasi otoritas resmi.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("dampak")}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                >
                  Kembali ke Tab Verifikasi
                </button>
              </div>
            ) : figuresNotice ? (
              <div data-testid="drawer-kelas-not-computable" className="rounded-xl border-2 border-dashed border-slate-400 bg-slate-50 p-4 text-[11px] leading-relaxed text-slate-900">
                <div className="font-extrabold text-xs">Usulan Kelas Respons belum dapat dihitung</div>
                <p className="mt-1">{figuresNotice}</p>
              </div>
            ) : kelasLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Mengevaluasi Kelas Respons C/B/A...
              </div>
            ) : evaluation ? (
              <>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      data-testid="drawer-kelas-badge"
                      className="kelas-respons-badge rounded px-3 py-1 text-xs"
                    >
                      {evaluation.badgeLabel}
                    </span>
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                      {evaluation.internalLabel}
                    </span>
                  </div>

                  <div className="text-xs font-bold text-slate-900">
                    {evaluation.title}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Posko: <strong className="text-slate-900">{evaluation.poskorType}</strong>{" "}
                    · Skala: <strong className="text-slate-900">{evaluation.skala}</strong> ·{" "}
                    Penyetuju: <strong className="text-slate-900">{evaluation.approverUnit}</strong>
                  </div>

                  {/* Bar Visual Rasio Kecukupan Sumber Daya Daerah & Wilayah */}
                  <div className="space-y-2 pt-1">
                    <div>
                      <div className="flex justify-between text-[11px] font-semibold">
                        <span className="text-slate-700">
                          Rasio Kecukupan Daerah (ambang B &lt; 80%)
                        </span>
                        <span
                          data-testid="drawer-rasio-daerah"
                          className={`font-mono font-bold ${
                            evaluation.rasioCukupDaerah < 0.8
                              ? "text-amber-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {Math.round(evaluation.rasioCukupDaerah * 100)}%
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full transition-all ${
                            evaluation.rasioCukupDaerah < 0.8
                              ? "bg-amber-500"
                              : "bg-emerald-600"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.round(evaluation.rasioCukupDaerah * 100))}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] font-semibold">
                        <span className="text-slate-700">
                          Rasio Kecukupan Wilayah DIY (ambang A &lt; 50%)
                        </span>
                        <span
                          data-testid="drawer-rasio-wilayah"
                          className={`font-mono font-bold ${
                            evaluation.rasioCukupWilayah < 0.5
                              ? "text-red-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {Math.round(evaluation.rasioCukupWilayah * 100)}%
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full transition-all ${
                            evaluation.rasioCukupWilayah < 0.5
                              ? "bg-red-600"
                              : "bg-emerald-600"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.round(evaluation.rasioCukupWilayah * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Alasan Bahasa Awam */}
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    Alasan Evaluasi
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-700">
                    {evaluation.rationale.map((line, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700"
                          aria-hidden="true"
                        />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Dasar Aturan Terverifikasi (Aturan 2 AGENTS.md) */}
                <DasarAturan
                  decision="kelas_respons"
                  level={
                    evaluation.proposedClass === "A"
                      ? "pusat"
                      : evaluation.proposedClass === "B"
                        ? "wilayah"
                        : "daerah"
                  }
                  compact
                />

                {/* Aksi Persetujuan RBAC & What-If Kelas A */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <div className="text-[10px] text-slate-600">
                    <strong>Pengesahan demo, bukan pengesahan resmi MDMC.</strong>{" "}
                    Peran aktif: <strong className="text-slate-900">{activeRole.jabatan}</strong>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={approveBusy}
                      data-testid="drawer-approve-class-btn"
                      onClick={() => void handleApproveClass()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-2 text-[11px] font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Setujui Kelas {evaluation.proposedClass}
                    </button>

                    <button
                      type="button"
                      disabled={whatIfBusy}
                      data-testid="drawer-whatif-btn"
                      onClick={() => void handleRunWhatIfKelasA()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-white px-3 py-2 text-[11px] font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-50"
                    >
                      <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                      {whatIfBusy ? "Menghitung..." : "Simulasi What-If Kelas A"}
                    </button>
                  </div>

                  {approveFeedback && (
                    <div
                      data-testid="drawer-approve-feedback"
                      className={`rounded-md border p-2 text-[11px] flex items-start gap-1.5 ${
                        approveFeedback.ok
                          ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                          : "border-red-300 bg-red-50 text-red-950"
                      }`}
                    >
                      {approveFeedback.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-red-700" />
                      )}
                      <span>
                        <strong>HTTP {approveFeedback.status}:</strong>{" "}
                        {approveFeedback.message}
                      </span>
                    </div>
                  )}

                  {whatIfResult && (
                    <div
                      data-testid="drawer-whatif-result"
                      className="rounded-lg border-2 border-slate-900 bg-white p-2.5 text-[11px] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          Sandbox What-If (×4 + Lintas Provinsi · Non-Mutatif)
                        </span>
                        <span className="kelas-respons-badge rounded px-2 py-0.5 text-[10px]">
                          {whatIfResult.whatIf.badgeLabel}
                        </span>
                      </div>
                      <div className="text-slate-700">
                        Posko: <strong>{whatIfResult.whatIf.poskorType}</strong> ·
                        Penyetuju: <strong>{whatIfResult.whatIf.approverUnit}</strong> ·
                        Rasio Wilayah:{" "}
                        <strong className="font-mono">
                          {Math.round(whatIfResult.whatIf.rasioCukupWilayah * 100)}%
                        </strong>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-1 text-[11px]">
                  <Link
                    href="/kelas-respons"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline"
                  >
                    Buka Panel Lengkap (/kelas-respons)
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
                Gagal mengevaluasi Kelas Respons.
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 4: QRD & RUTE ==================== */}
        {activeTab === "qrd" && (
          <div data-testid="drawer-panel-qrd" className="space-y-3.5">
            {unverifiedTier3 ? (
              <div
                data-testid="drawer-unverified-tab-guard"
                className="rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 p-4 space-y-2.5 text-amber-950"
              >
                <div className="font-extrabold text-xs">
                  Pengerahan QRD &amp; Surat Tugas Dikunci — Sinyal Tier 3 Belum Diverifikasi
                </div>
                <p className="text-[11px] leading-relaxed text-amber-900">
                  Untuk mencegah pengerahan relawan pada berita keliru atau non-bencana, QRD hanya aktif setelah sinyal diverifikasi oleh Koordinator MDMC atau dikonfirmasi minimal 2 sumber kredibel / otoritas resmi.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("dampak")}
                  className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                >
                  Verifikasi di Tab Dampak
                </button>
              </div>
            ) : qrdLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Menyeleksi 5 unit Muhammadiyah terdekat (QRD)...
              </div>
            ) : qrdPlan ? (
              <>
                {qrdPlan.routingScope === "national_pwm" &&
                  qrdPlan.nationalRouting && (
                    <div
                      data-testid="drawer-qrd-national-routing-banner"
                      className="rounded-xl border border-sky-300 bg-sky-50 p-3 space-y-1.5 text-[11px]"
                    >
                      <div className="font-extrabold text-sky-950">
                        {qrdPlan.nationalRouting.coordinationLabel}
                      </div>
                      <p className="text-sky-900 leading-snug">
                        {qrdPlan.nationalRouting.summary}
                      </p>
                      <p className="text-[10.5px] font-medium text-slate-700">
                        {qrdPlan.nationalRouting.diySupportNote}
                      </p>
                    </div>
                  )}

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px]">
                  <span className="font-semibold text-emerald-950">
                    {qrdPlan.routingScope === "national_pwm" &&
                    qrdPlan.nationalRouting
                      ? `Koordinasi Wilayah (${qrdPlan.nationalRouting.pwmName} & MDMC PP)`
                      : `Top ${top5Units.length} Unit Terdekat (MDMC, RS PKU, AUM, Ortom)`}
                  </span>
                  <span className="font-mono font-bold text-emerald-800">
                    {qrdElapsedMs} ms (≤ 5.000 ms)
                  </span>
                </div>

                {/* Tombol Tampilkan Rute di Peta */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="drawer-toggle-routes-btn"
                    onClick={handleToggleRoutesOnMap}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-bold transition ${
                      routesVisible
                        ? "bg-emerald-700 text-white shadow-xs hover:bg-emerald-800"
                        : "bg-slate-900 text-white hover:bg-slate-800"
                    }`}
                  >
                    <Route className="h-3.5 w-3.5" aria-hidden="true" />
                    {routesVisible ? "Sembunyikan Rute" : "Tampilkan Rute di Peta"}
                  </button>

                  <button
                    type="button"
                    disabled={dispatchBusy || qrdBlockedReason !== null}
                    title={qrdBlockedReason ?? undefined}
                    data-testid="drawer-qrd-dispatch-btn"
                    onClick={() => void handleDispatchSuratTugas()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3 py-2 text-[11px] font-bold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    {dispatchBusy ? "Memproses..." : "Buat Draf Surat Tugas"}
                  </button>
                </div>

                {dispatchFeedback && (
                  <div
                    data-testid="drawer-qrd-dispatch-feedback"
                    className={`rounded-lg border p-2.5 text-[11px] space-y-1 ${
                      dispatchFeedback.ok
                        ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                        : "border-red-300 bg-red-50 text-red-950"
                    }`}
                  >
                    <div className="font-bold">
                      HTTP {dispatchFeedback.status} · {dispatchFeedback.message}
                    </div>
                    {dispatchFeedback.suratTugas &&
                      dispatchFeedback.suratTugas.length > 0 && (
                        <div className="font-mono text-[10px] text-emerald-900">
                          No. Draf:{" "}
                          {dispatchFeedback.suratTugas
                            .slice(0, 2)
                            .map((s) => s.suratTugasNumber)
                            .join(", ")}
                        </div>
                      )}
                  </div>
                )}

                {/* Daftar 5 Unit Terdekat */}
                <div className="space-y-2">
                  {top5Units.map((unit, idx) => {
                    const isSelected = activeWhyUnit?.unitId === unit.unitId;
                    return (
                      <button
                        key={unit.unitId}
                        type="button"
                        data-testid={`drawer-qrd-unit-${idx + 1}`}
                        onClick={() => setSelectedQrdUnitId(unit.unitId)}
                        className={`w-full rounded-xl border p-2.5 text-left transition ${
                          isSelected
                            ? "border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                #{idx + 1}
                              </span>
                              <span className="font-bold text-slate-900 truncate">
                                {unit.name}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-600">
                              {unit.categoryLabel} · {unit.kabupaten}
                            </div>
                          </div>

                          <div className="shrink-0 text-right font-mono">
                            <div className="text-xs font-extrabold text-emerald-800">
                              ±{unit.estimatedMinutes} mnt
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {unit.distanceKm} km
                            </div>
                          </div>
                        </div>
                        <div className="mt-1.5 text-[10px] text-slate-700 truncate">
                          {unit.availableSummary}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Opsi Dukungan Nasional DIY (Hanya tampil jika Luar DIY & Skala Kelas A) */}
                {qrdPlan.routingScope === "national_pwm" &&
                  qrdPlan.nationalRouting?.diyNationalSupportEligible &&
                  qrdPlan.diySupportUnits &&
                  qrdPlan.diySupportUnits.length > 0 && (
                    <div
                      data-testid="drawer-qrd-diy-national-support"
                      className="rounded-xl border border-amber-300 bg-amber-50/70 p-3 space-y-1.5 text-[11px]"
                    >
                      <div className="font-extrabold text-amber-950">
                        Opsi Dukungan Nasional (Skala Kelas A · Lintas PWM)
                      </div>
                      {qrdPlan.diySupportUnits.map((unit) => (
                        <div
                          key={unit.unitId}
                          className="rounded-lg border border-amber-200 bg-white p-2 space-y-0.5"
                        >
                          <div className="font-bold text-slate-900">
                            {unit.name}
                          </div>
                          <div className="text-[10px] text-slate-600">
                            {unit.availableSummary}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                {/* Panel Mengapa Unit Ini? */}
                {activeWhyUnit && (
                  <div
                    data-testid="drawer-qrd-why-panel"
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-900">
                      <Navigation className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      Mengapa unit ini? — {activeWhyUnit.name}
                    </div>
                    <p className="text-[11px] text-slate-700">
                      {activeWhyUnit.whyThisUnit.summary}
                    </p>
                    <ul className="space-y-1 text-[11px] text-slate-600">
                      {activeWhyUnit.whyThisUnit.reasons.map((reason, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]">
                  <a
                    href="/api/v1/docs/export?type=surat_tugas&format=pdf"
                    className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-950 hover:underline"
                  >
                    <FileText className="h-3 w-3" aria-hidden="true" />
                    Unduh Draf Surat Tugas (PDF)
                  </a>
                  <Link
                    href={qrdFullHref}
                    data-testid="drawer-open-full-qrd"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline"
                  >
                    Buka QRD &amp; Radio (/qrd)
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
                Gagal memuat rekomendasi QRD.
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lingkaran B: Bilah Aksi Cepat — Khusus Tier 3 Belum Diverifikasi diganti aksi Verifikasi/Tolak (bukan QRD!) */}
      <footer
        data-testid="drawer-sticky-qrd-bar"
        className="shrink-0 border-t border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] space-y-2 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
      >
        {unverifiedTier3 ? (
          <div data-testid="drawer-sticky-verify-bar" className="space-y-2">
            <div className="text-[10px] font-semibold text-amber-900">
              Sinyal awal Tier 3 — QRD &amp; estimasi korban dikunci sampai diverifikasi ({activeRole.jabatan}).
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={verifyBusy || lifecycleBusy}
                data-testid="drawer-sticky-verify-btn"
                onClick={() => void handleVerifyTier3ByCoordinator()}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-2 text-[11px] font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50 transition"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-200" aria-hidden="true" />
                {verifyBusy ? "Memverifikasi..." : "Verifikasi & Konfirmasi"}
              </button>
              <button
                type="button"
                disabled={verifyBusy || lifecycleBusy}
                data-testid="drawer-sticky-reject-btn"
                aria-haspopup={feedbackEligible ? "dialog" : undefined}
                onClick={handleRejectClick}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-[11px] font-extrabold text-rose-900 hover:bg-rose-100 disabled:opacity-50 transition"
              >
                <Ban className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                {feedbackEligible ? "Bukan Bencana Alam" : "Bukan Bencana (Tolak)"}
              </button>
            </div>
          </div>
        ) : (
          <>
            {dispatchFeedback && (
          <div
            data-testid="drawer-sticky-qrd-feedback"
            className={`rounded-lg border p-2 text-[11px] space-y-1.5 ${
              dispatchFeedback.ok
                ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                : "border-red-300 bg-red-50 text-red-950"
            }`}
          >
            <div className="flex items-start justify-between gap-2 font-bold">
              <span>
                HTTP {dispatchFeedback.status} · {dispatchFeedback.message}
              </span>
              <button
                type="button"
                aria-label="Tutup notifikasi pengerahan QRD"
                onClick={() => setDispatchFeedback(null)}
                className="rounded p-0.5 hover:bg-black/5"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
            {dispatchFeedback.suratTugas &&
              dispatchFeedback.suratTugas.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {dispatchFeedback.suratTugas.slice(0, 3).map((st) => (
                    <a
                      key={st.personnelId}
                      href={`/api/v1/docs/export?type=surat_tugas&format=docx&personnelId=${encodeURIComponent(st.personnelId)}`}
                      className="inline-flex items-center gap-1 rounded border border-emerald-400 bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-900 hover:bg-emerald-100"
                    >
                      <FileDown className="h-3 w-3" aria-hidden="true" />
                      {st.name} (DOCX)
                    </a>
                  ))}
                </div>
              )}
          </div>
        )}

        {showStickyRules && (
          <div className="max-h-36 overflow-y-auto">
            <DasarAturan decision="qrd" compact />
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-600">
          <span
            data-testid="drawer-footer-qrd-status"
            className="truncate"
          >
            {footerQrdStatus.isNational ? (
              <>
                <strong className="text-sky-900">
                  {footerQrdStatus.coordinationLabel}
                </strong>{" "}
                · {activeRole.jabatan}
              </>
            ) : (
              footerQrdStatus.text
            )}
          </span>
          <button
            type="button"
            data-testid="drawer-sticky-rules-toggle"
            onClick={() => setShowStickyRules((v) => !v)}
            className="shrink-0 font-semibold text-emerald-800 hover:underline"
          >
            {showStickyRules ? "Tutup Aturan" : "Dasar Aturan"}
          </button>
        </div>

        {groundCheckUi.primaryFooterAction === "qrd-dispatch" && qrdBlockedReason && (
          <p
            role="note"
            data-testid="drawer-qrd-blocked-reason"
            className="rounded-md border border-amber-400 bg-amber-50 px-2 py-1.5 text-[11px] font-semibold text-amber-950"
          >
            {qrdBlockedReason}
          </p>
        )}

        <button
          type="button"
          disabled={
            groundCheckUi.primaryFooterAction === "qrd-dispatch"
              ? dispatchBusy || qrdLoading || top5Units.length === 0 || qrdBlockedReason !== null
              : false
          }
          title={groundCheckUi.primaryFooterAction === "qrd-dispatch" ? (qrdBlockedReason ?? undefined) : undefined}
          data-testid="drawer-sticky-qrd-dispatch-btn"
          data-footer-action={groundCheckUi.primaryFooterAction}
          onClick={handlePrimaryFooterAction}
          className={`w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold shadow-xs disabled:opacity-50 transition ${
            groundCheckUi.primaryFooterAction === "ground-check"
              ? "border border-amber-600 bg-amber-400 text-slate-950 hover:bg-amber-300"
              : "bg-emerald-700 text-white hover:bg-emerald-800"
          }`}
        >
          {groundCheckUi.primaryFooterAction === "ground-check" ? (
            <>
              <ShieldCheck className="h-3.5 w-3.5 text-slate-900" aria-hidden="true" />
              {groundCheckUi.primaryFooterLabel}
            </>
          ) : (
            <>
              <Send className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              {dispatchBusy
                ? "Memproses Pengerahan & Surat Tugas..."
                : groundCheckUi.primaryFooterLabel}
            </>
          )}
        </button>

        <div className="grid grid-cols-3 gap-1.5 text-[10px]">
          <button
            type="button"
            data-testid="drawer-sticky-routes-btn"
            disabled={top5Units.length === 0}
            onClick={handleToggleRoutesOnMap}
            className={`inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1 font-bold transition disabled:opacity-50 ${
              routesVisible
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
            }`}
          >
            <Route className="h-3 w-3" aria-hidden="true" />
            {routesVisible ? "Tutup Rute" : "Rute Peta"}
          </button>

          <Link
            href={qrdFullHref}
            data-testid="drawer-sticky-open-qrd-btn"
            className="inline-flex items-center justify-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 font-bold text-emerald-950 hover:bg-emerald-100"
          >
            <Zap className="h-3 w-3 text-emerald-700" aria-hidden="true" />
            QRD Penuh
          </Link>

              <Link
                href="/jalur"
                data-testid="drawer-sticky-jalur-btn"
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-100"
              >
                <ShieldCheck className="h-3 w-3 text-slate-600" aria-hidden="true" />
                Jalur Pimpinan
              </Link>
            </div>
          </>
        )}
      </footer>

      {feedbackEligible && (
        <NewsFeedbackDialog
          open={feedbackOpen}
          onClose={() => setFeedbackOpen(false)}
          incident={incident}
          onSubmitted={handleFeedbackSubmitted}
        />
      )}
    </aside>
  );
}
