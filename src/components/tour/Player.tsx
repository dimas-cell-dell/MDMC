"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Captions,
  ChevronLeft,
  ChevronRight,
  Clock,
  EyeOff,
  FileText,
  Fingerprint,
  FlaskConical,
  Hand,
  List,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Presentation,
  Radio,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";
import { useAppMode } from "@/contexts/AppModeContext";
import { shouldBlockTourRouteForLiveMode } from "@/lib/radar/commandHelpers";
import { ROLE_MAP } from "@/lib/auth/roles";
import type { ChapterFactsResult } from "@/lib/world/facts";
import {
  TOUR_BROADCAST_CHANNEL,
  TOUR_CHAPTERS,
  TOUR_MOBILE_SPLIT_CHAPTERS,
  formatFactValue,
  getChapterCauseEffect,
  getTourChapter,
  renderNarrativeLines,
  type PresenterChannelMessage,
} from "@/lib/tour/chapters";
import { AnimatedCounter } from "@/components/animations/AnimatedCounter";
import { useTourNarrator } from "@/hooks/useTourNarrator";
import { getTourNarration } from "@/lib/tour/narrationScripts";
import { TOUR_RINGKASAN } from "@/lib/tour/index";
import { NARRATOR_RATE_OPTIONS, type NarratorRate } from "@/lib/tour/narrator";
import { Constellation } from "./Constellation";
import { Stage, type StageStepSettledInfo } from "./Stage";
import { Summary } from "./Summary";
import { VolunteerMobileSplit } from "./VolunteerMobileSplit";

type SpeedOption = 0.75 | 1 | 1.5;

interface AuditEntry {
  id: number;
  worldTime: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
}

declare global {
  interface Window {
    __MDIS_TOUR_METRICS__?: {
      fallbacks: number;
      completedSteps: number;
      currentBab: number;
      view: "chapter" | "summary";
      fingerprint: string;
    };
  }
}

export interface PlayerProps {
  initialBab?: number;
  initialView?: "chapter" | "summary";
}

function formatHhmm(iso: string): string {
  const m = /T(\d{2}:\d{2})/.exec(iso);
  return m?.[1] ?? "05:30";
}

export function Player({
  initialBab = 1,
  initialView = "chapter",
}: PlayerProps) {
  const { apiFetch } = useMdis();
  const { mode: appMode, setMode: setAppMode, isTourStage } = useAppMode();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const autoplayParam = searchParams.get("autoplay") === "1";
  const urlModeParam = searchParams.get("mode");
  const [guardChecked, setGuardChecked] = useState<boolean>(
    () => autoplayParam || isTourStage
  );
  const [hasExplicitSavedLive, setHasExplicitSavedLive] = useState<boolean>(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("mdis_app_mode_v2");
      setHasExplicitSavedLive(saved === "live");
    } catch {
      setHasExplicitSavedLive(false);
    } finally {
      setGuardChecked(true);
    }
  }, [appMode]);

  const isBlockedByLiveMode = shouldBlockTourRouteForLiveMode({
    mode: appMode,
    pathname,
    autoplayParam,
    tourStageParam: isTourStage,
    urlModeParam,
    hasExplicitSavedLive,
  });

  const dwellParamRaw = searchParams.get("dwellMs");
  const dwellOverrideMs = useMemo(() => {
    if (!dwellParamRaw) return null;
    const parsed = Number.parseInt(dwellParamRaw, 10);
    if (Number.isNaN(parsed)) return null;
    return Math.max(150, Math.min(15000, parsed));
  }, [dwellParamRaw]);

  const safeInitialBab = Math.max(1, Math.min(20, Math.trunc(initialBab)));

  const [view, setView] = useState<"chapter" | "summary">(initialView);
  const [currentBab, setCurrentBab] = useState<number>(safeInitialBab);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [replayNonce, setReplayNonce] = useState<number>(0);

  const [playing, setPlaying] = useState<boolean>(autoplayParam);
  const [speed, setSpeed] = useState<SpeedOption>(1);
  const [takeover, setTakeover] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [blackout, setBlackout] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [auditOpen, setAuditOpen] = useState<boolean>(false);
  // null = ikuti default bab (aktif otomatis di Bab 6, 7, 20); true/false = override manual presenter (tombol M)
  const [mobileSplitOverride, setMobileSplitOverride] = useState<boolean | null>(
    null
  );
  const [causeStepPhase, setCauseStepPhase] = useState<1 | 2 | 3>(1);

  const [preparing, setPreparing] = useState<boolean>(true);
  const [preparedTargetKey, setPreparedTargetKey] = useState<string>("");
  const [settledStepKey, setSettledStepKey] = useState<string>("");
  const [fallbacks, setFallbacks] = useState<number>(0);
  const [completedSteps, setCompletedSteps] = useState<number>(0);

  const [worldTime, setWorldTime] = useState<string>("2026-12-07T05:30:00+07:00");
  const [fingerprint, setFingerprint] = useState<string>("-");
  const [chapterFacts, setChapterFacts] = useState<ChapterFactsResult | null>(null);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [narrationFinishedKey, setNarrationFinishedKey] = useState<string>("");

  const loadGenRef = useRef<number>(0);
  const prevBabRef = useRef<number>(0);
  const needsResetRef = useRef<boolean>(true);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const targetKeyRef = useRef<string>("");

  const narrator = useTourNarrator({
    // Nonaktifkan suara bawaan bila mode uji cepat ?dwellMs=... eksplisit diberikan
    initialEnabled: dwellOverrideMs === null,
    initialRate: 1,
    initialSubtitleVisible: true,
    initialWaitForNarration: dwellOverrideMs === null,
    onNarrationComplete: () => {
      setNarrationFinishedKey(targetKeyRef.current);
    },
  });

  const chapter = useMemo(
    () => getTourChapter(currentBab) ?? TOUR_CHAPTERS[0]!,
    [currentBab]
  );
  const activeStep = chapter.steps[stepIdx] ?? chapter.steps[0]!;
  const nextStepRoute = useMemo(() => {
    if (view === "summary") return null;
    if (stepIdx + 1 < chapter.steps.length) {
      return chapter.steps[stepIdx + 1]?.route ?? null;
    }
    const nextCh = getTourChapter(currentBab + 1);
    return nextCh?.steps[0]?.route ?? null;
  }, [view, chapter.steps, stepIdx, currentBab]);
  const causeEffect = useMemo(
    () => getChapterCauseEffect(chapter.bab),
    [chapter.bab]
  );
  const defaultMobileSplitConfig = TOUR_MOBILE_SPLIT_CHAPTERS[chapter.bab];
  const isMobileSplitActive =
    view === "chapter" &&
    (mobileSplitOverride !== null
      ? mobileSplitOverride
      : Boolean(defaultMobileSplitConfig));

  const targetKey =
    view === "summary"
      ? `summary-${replayNonce}`
      : `bab-${currentBab}-r${replayNonce}`;
  targetKeyRef.current = targetKey;
  const activeStepKey = `${targetKey}-s${stepIdx}`;
  const activeNarrationKey: number | "summary" =
    view === "summary" ? "summary" : currentBab;
  const activeNarrationScript = useMemo(
    () => getTourNarration(activeNarrationKey),
    [activeNarrationKey]
  );

  // Trigger Narasi Suara & Subtitle sinkron saat bab/ringkasan siap
  const { speakChapter: narratorSpeakChapter, stop: narratorStop } = narrator;
  useEffect(() => {
    setNarrationFinishedKey("");
    if (!guardChecked || isBlockedByLiveMode || preparing) {
      narratorStop();
      return;
    }
    if (preparedTargetKey !== targetKey) {
      return;
    }
    if (blackout || takeover) {
      narratorStop();
      return;
    }
    narratorSpeakChapter(activeNarrationKey);
  }, [
    guardChecked,
    isBlockedByLiveMode,
    preparing,
    preparedTargetKey,
    targetKey,
    activeNarrationKey,
    blackout,
    takeover,
    narratorSpeakChapter,
    narratorStop,
  ]);

  // Reset override split mobile saat berpindah bab
  useEffect(() => {
    setMobileSplitOverride(null);
  }, [currentBab, view]);

  // Nyalakan berurutan 3 langkah Cause -> Effect saat bab berganti
  useEffect(() => {
    setCauseStepPhase(1);
    const t1 = window.setTimeout(() => setCauseStepPhase(2), 550);
    const t2 = window.setTimeout(() => setCauseStepPhase(3), 1200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [currentBab, replayNonce]);

  // Otomatis aktifkan Mode Simulasi bila tidak diblokir guard Mode Live
  useEffect(() => {
    if (!guardChecked) return;
    if (!isBlockedByLiveMode && appMode !== "simulation") {
      setAppMode("simulation");
    }
  }, [guardChecked, isBlockedByLiveMode, appMode, setAppMode]);

  // Sinkronisasi URL tipis tanpa memicu full remount Next.js
  useEffect(() => {
    if (typeof window === "undefined" || !guardChecked || isBlockedByLiveMode) return;
    const basePath = view === "summary" ? "/tur/ringkasan" : `/tur/${currentBab}`;
    const qs = new URLSearchParams();
    if (dwellOverrideMs !== null) {
      qs.set("dwellMs", String(dwellOverrideMs));
    }
    const nextUrl = qs.toString() ? `${basePath}?${qs.toString()}` : basePath;
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [view, currentBab, dwellOverrideMs, guardChecked, isBlockedByLiveMode]);

  const runPrepareThrough = useCallback(
    async (
      nextView: "chapter" | "summary",
      nextBab: number,
      forceReset: boolean,
      keyForTarget: string
    ) => {
      const gen = loadGenRef.current + 1;
      loadGenRef.current = gen;
      setPreparing(true);
      setSettledStepKey("");

      const targetChapter = getTourChapter(nextBab) ?? TOUR_CHAPTERS[0]!;
      const targetTime = nextView === "summary" ? TOUR_RINGKASAN.waktu : targetChapter.targetTime;

      try {
        if (forceReset) {
          await apiFetch("/api/v1/world/reset", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ seed: 2026 }),
          });
        }
        if (loadGenRef.current !== gen) return;

        const advRes = await apiFetch("/api/v1/world/advance", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ to: targetTime }),
        });
        if (loadGenRef.current !== gen) return;

        if (advRes.ok) {
          const advBody = (await advRes.json()) as {
            currentTime?: string;
            fingerprint?: string;
          };
          if (advBody.currentTime) setWorldTime(advBody.currentTime);
          if (advBody.fingerprint) setFingerprint(advBody.fingerprint);
        }

        const [factsRes, fpRes, auditRes] = await Promise.all([
          nextView === "chapter"
            ? fetch(`/api/v1/tour/facts/${nextBab}`, { cache: "no-store" })
            : fetch("/api/v1/tour/facts/20", { cache: "no-store" }),
          fetch("/api/v1/world/fingerprint", { cache: "no-store" }),
          fetch("/api/v1/world/audit?since=0", { cache: "no-store" }),
        ]);

        if (loadGenRef.current !== gen) return;

        if (factsRes.ok) {
          const fBody = (await factsRes.json()) as ChapterFactsResult & { ok: boolean };
          if (fBody.ok) {
            setChapterFacts(fBody);
            setWorldTime(fBody.worldTime);
          }
        }

        if (fpRes.ok) {
          const fpBody = (await fpRes.json()) as { fingerprint: string };
          setFingerprint(fpBody.fingerprint);
        }

        if (auditRes.ok) {
          const audBody = (await auditRes.json()) as { items?: AuditEntry[] };
          setAuditEntries((audBody.items ?? []).slice(-10).reverse());
        }

        prevBabRef.current = nextView === "summary" ? 21 : nextBab;
        needsResetRef.current = false;
        setPreparedTargetKey(keyForTarget);
      } finally {
        if (loadGenRef.current === gen) {
          setPreparing(false);
        }
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    if (!guardChecked || isBlockedByLiveMode) return;
    const numericTarget = view === "summary" ? 21 : currentBab;
    const shouldReset =
      needsResetRef.current ||
      prevBabRef.current === 0 ||
      numericTarget <= prevBabRef.current;

    void runPrepareThrough(view, currentBab, shouldReset, targetKey);
  }, [view, currentBab, targetKey, runPrepareThrough, guardChecked, isBlockedByLiveMode]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.__MDIS_TOUR_METRICS__ = {
      fallbacks,
      completedSteps,
      currentBab,
      view,
      fingerprint,
    };
  }, [fallbacks, completedSteps, currentBab, view, fingerprint]);

  const goToChapter = useCallback(
    (bab: number, opts: { reset?: boolean; keepPlaying?: boolean } = {}) => {
      narratorStop();
      const clamped = Math.max(1, Math.min(20, Math.trunc(bab)));
      if (opts.reset) {
        needsResetRef.current = true;
      }
      setTakeover(false);
      setView("chapter");
      setCurrentBab(clamped);
      setStepIdx(0);
      if (opts.reset) {
        setReplayNonce((n) => n + 1);
      }
      if (opts.keepPlaying === false) {
        setPlaying(false);
      }
    },
    [narratorStop]
  );

  const goToSummary = useCallback(
    (keepReset = false) => {
      narratorStop();
      if (keepReset) {
        needsResetRef.current = true;
      }
      setTakeover(false);
      setPlaying(false);
      setView("summary");
      setStepIdx(0);
    },
    [narratorStop]
  );

  const handleRestartFromBeginning = useCallback(() => {
    narratorStop();
    needsResetRef.current = true;
    setFallbacks(0);
    setCompletedSteps(0);
    setTakeover(false);
    setView("chapter");
    setCurrentBab(1);
    setStepIdx(0);
    setReplayNonce((n) => n + 1);
    setPlaying(true);
  }, [narratorStop]);

  const handleReplayCurrent = useCallback(() => {
    narratorStop();
    needsResetRef.current = true;
    setTakeover(false);
    setStepIdx(0);
    setReplayNonce((n) => n + 1);
  }, [narratorStop]);

  const handlePrev = useCallback(() => {
    if (view === "summary") {
      goToChapter(20, { reset: true, keepPlaying: false });
      return;
    }
    if (stepIdx > 0) {
      setStepIdx((s) => s - 1);
      return;
    }
    if (currentBab > 1) {
      goToChapter(currentBab - 1, { reset: true, keepPlaying: false });
    }
  }, [view, stepIdx, currentBab, goToChapter]);

  const handleNext = useCallback(
    (fromAutoplay = false) => {
      if (view === "summary") {
        setPlaying(false);
        return;
      }
      if (stepIdx + 1 < chapter.steps.length) {
        setStepIdx((s) => s + 1);
        return;
      }
      if (currentBab < 20) {
        narratorStop();
        setTakeover(false);
        setCurrentBab((b) => b + 1);
        setStepIdx(0);
        if (!fromAutoplay) {
          setPlaying(false);
        }
        return;
      }
      goToSummary(false);
    },
    [view, stepIdx, chapter.steps.length, currentBab, goToSummary, narratorStop]
  );

  const handleStepSettled = useCallback((info: StageStepSettledInfo) => {
    if (info.fallbackCount > 0) {
      setFallbacks((prev) => prev + info.fallbackCount);
    }
    setCompletedSteps((prev) => prev + 1);
    setSettledStepKey(info.stepKey);
  }, []);

  // Timer Autoplay — hanya jalan setelah prepareThrough + Stage settled.
  // Bila Narasi Suara aktif & opsi "Lanjut Otomatis Setelah Suara Selesai" menyala (tanpa dwellMs override),
  // tunggu narasi bab selesai terlebih dahulu sebelum berpindah ke bab berikutnya.
  useEffect(() => {
    if (
      !playing ||
      takeover ||
      blackout ||
      view === "summary" ||
      preparing ||
      preparedTargetKey !== targetKey ||
      settledStepKey !== activeStepKey
    ) {
      return;
    }

    const shouldWaitVoice =
      dwellOverrideMs === null &&
      narrator.enabled &&
      narrator.waitForNarration &&
      stepIdx + 1 >= chapter.steps.length;

    if (shouldWaitVoice && narrationFinishedKey !== targetKey) {
      return;
    }

    const baseMs = shouldWaitVoice
      ? 650
      : dwellOverrideMs ?? (speed === 0.75 ? 6000 : speed === 1.5 ? 2200 : 4000);
    const timer = setTimeout(() => {
      handleNext(true);
    }, baseMs);

    return () => clearTimeout(timer);
  }, [
    playing,
    takeover,
    blackout,
    view,
    preparing,
    preparedTargetKey,
    targetKey,
    settledStepKey,
    activeStepKey,
    speed,
    dwellOverrideMs,
    narrator.enabled,
    narrator.waitForNarration,
    narrationFinishedKey,
    stepIdx,
    chapter.steps.length,
    handleNext,
  ]);

  // Presenter Notes BroadcastChannel sinkronisasi 2 arah
  const broadcastStatePayload = useCallback((): PresenterChannelMessage => {
    return {
      type: "tour:state",
      view,
      bab: currentBab,
      title: view === "summary" ? TOUR_RINGKASAN.judul : chapter.title,
      targetTime: view === "summary" ? TOUR_RINGKASAN.waktu : chapter.targetTime,
      worldTime,
      hhmm: formatHhmm(worldTime),
      roleId: activeStep.roleId,
      playing,
      speed,
      takeover,
      fallbacks,
      fingerprint,
      facts: chapterFacts?.facts ?? {},
    };
  }, [
    view,
    currentBab,
    chapter.title,
    chapter.targetTime,
    worldTime,
    activeStep.roleId,
    playing,
    speed,
    takeover,
    fallbacks,
    fingerprint,
    chapterFacts,
  ]);

  const latestPayloadRef = useRef<() => PresenterChannelMessage>(broadcastStatePayload);
  latestPayloadRef.current = broadcastStatePayload;

  const commandHandlersRef = useRef({
    prev: handlePrev,
    next: () => handleNext(false),
    togglePlay: () => {
      setTakeover(false);
      setPlaying((p) => {
        const next = !p;
        if (!next) narratorStop();
        return next;
      });
    },
    goto: (bab: number) => goToChapter(bab, { keepPlaying: false }),
    summary: () => goToSummary(false),
    replay: handleReplayCurrent,
  });
  commandHandlersRef.current = {
    prev: handlePrev,
    next: () => handleNext(false),
    togglePlay: () => {
      setTakeover(false);
      setPlaying((p) => {
        const next = !p;
        if (!next) narratorStop();
        return next;
      });
    },
    goto: (bab: number) => goToChapter(bab, { keepPlaying: false }),
    summary: () => goToSummary(false),
    replay: handleReplayCurrent,
  };

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(TOUR_BROADCAST_CHANNEL);
    channelRef.current = ch;

    ch.onmessage = (event: MessageEvent<PresenterChannelMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "notes:hello") {
        ch.postMessage(latestPayloadRef.current());
        return;
      }
      if (msg.type === "notes:command") {
        if (msg.action === "prev") commandHandlersRef.current.prev();
        else if (msg.action === "next") commandHandlersRef.current.next();
        else if (msg.action === "togglePlay") commandHandlersRef.current.togglePlay();
        else if (msg.action === "goto" && typeof msg.bab === "number") {
          commandHandlersRef.current.goto(msg.bab);
        } else if (msg.action === "summary") commandHandlersRef.current.summary();
        else if (msg.action === "replay") commandHandlersRef.current.replay();
      }
    };

    ch.postMessage(latestPayloadRef.current());

    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, []);

  useEffect(() => {
    channelRef.current?.postMessage(broadcastStatePayload());
  }, [broadcastStatePayload]);

  const openPresenterWindow = useCallback(() => {
    if (typeof window === "undefined") return;
    window.open(
      "/tur/notes",
      "mdis-presenter-notes",
      "width=960,height=780,noopener=no"
    );
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen?.()
        .then(() => setIsFullscreen(true))
        .catch(() => setIsFullscreen(false));
    } else {
      document
        .exitFullscreen?.()
        .then(() => setIsFullscreen(false))
        .catch(() => setIsFullscreen(false));
    }
  }, []);

  const toggleMobileSplit = useCallback(() => {
    setMobileSplitOverride((prev) => {
      const currentlyOn =
        prev !== null ? prev : Boolean(TOUR_MOBILE_SPLIT_CHAPTERS[currentBab]);
      return !currentlyOn;
    });
  }, [currentBab]);

  // Pintasan keyboard (Spasi, ←/→, M, L, P, F, B, R, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        setTakeover(false);
        setPlaying((p) => {
          const next = !p;
          if (!next) {
            narratorStop();
          }
          return next;
        });
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNext(false);
      } else if (e.key === "v" || e.key === "V") {
        e.preventDefault();
        narrator.toggleEnabled();
      } else if (e.key === "c" || e.key === "C") {
        e.preventDefault();
        narrator.toggleSubtitle();
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        toggleMobileSplit();
      } else if (e.key === "l" || e.key === "L") {
        e.preventDefault();
        setDrawerOpen((o) => !o);
      } else if (e.key === "p" || e.key === "P") {
        e.preventDefault();
        openPresenterWindow();
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === "b" || e.key === "B") {
        e.preventDefault();
        setBlackout((b) => !b);
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        handleReplayCurrent();
      } else if (e.key === "Escape") {
        setBlackout(false);
        setDrawerOpen(false);
        setAuditOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    handlePrev,
    handleNext,
    toggleMobileSplit,
    openPresenterWindow,
    toggleFullscreen,
    handleReplayCurrent,
    narratorStop,
    narrator.toggleEnabled,
    narrator.toggleSubtitle,
  ]);

  const narrativeLines = useMemo(() => {
    if (!chapterFacts) return [];
    return renderNarrativeLines(chapter.narrativeTemplates, chapterFacts.facts);
  }, [chapter.narrativeTemplates, chapterFacts]);

  const visibleFactPills = useMemo(() => {
    if (!chapterFacts) return [];
    return chapter.factPills
      .slice(0, 4)
      .map((pill) => {
        const val = chapterFacts.facts[pill.key];
        if (val === undefined || val === null) return null;
        if (typeof val === "number" && Number.isNaN(val)) return null;
        if (typeof val === "string" && val.trim().length === 0) return null;
        const formatted = formatFactValue(pill.key, val, pill.format);
        const numericVal = typeof val === "number" ? val : null;
        return {
          key: pill.key,
          label: pill.label,
          format: pill.format,
          suffix: pill.suffix ?? "",
          numericVal,
          display: pill.suffix ? `${formatted}${pill.suffix}` : formatted,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [chapter.factPills, chapterFacts]);

  const activeRoleInfo = ROLE_MAP[activeStep.roleId];
  const secondaryRoleInfo = chapter.secondaryRoleId
    ? ROLE_MAP[chapter.secondaryRoleId]
    : null;

  if (isBlockedByLiveMode) {
    return (
      <div className="flex h-screen w-screen items-center justify-center overflow-hidden bg-[#060A13] p-4">
        <div
          data-testid="tour-live-guard-card"
          className="w-full max-w-xl rounded-2xl border-2 border-amber-400/80 bg-[#0B1222] p-6 text-slate-100 shadow-2xl space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300 border border-amber-400/40">
              <FlaskConical className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
                <Radio className="h-3 w-3" aria-hidden="true" />
                Mode Pantau Live Sedang Aktif
              </div>
              <h1 className="mt-1.5 text-lg font-extrabold text-white">
                Tur 20 Bab hanya tersedia pada Mode Simulasi (data fiktif)
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Untuk menjaga pemisahan mutlak antara pantauan kejadian nyata (BMKG, Radar RainViewer, Berita, Relawan &amp; OSINT) dengan skenario latihan 7 Desember 2026 (Seed 2026), silakan aktifkan Mode Simulasi terlebih dahulu.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              data-testid="tour-activate-sim-btn"
              onClick={() => {
                setHasExplicitSavedLive(false);
                setAppMode("simulation");
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-xs hover:bg-amber-300 transition"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Aktifkan Mode Simulasi &amp; Mulai Tur
            </button>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition"
            >
              Kembali ke Peta Radar (Live)
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="tour-player-root"
      className="mdis-command-bg relative flex h-screen w-screen flex-col overflow-hidden"
    >
      {/* Blackout Overlay (Tombol B) */}
      {blackout && (
        <div
          data-testid="tour-blackout-overlay"
          onClick={() => setBlackout(false)}
          className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-black/95 text-center text-white"
        >
          <EyeOff className="mb-3 h-10 w-10 text-amber-400" aria-hidden="true" />
          <p className="text-lg font-bold">Layar Gelap (Mode Diskusi / Q&amp;A)</p>
          <p className="mt-1 text-xs text-slate-400">
            Tekan <kbd className="rounded bg-slate-800 px-1.5 py-0.5">B</kbd>,{" "}
            <kbd className="rounded bg-slate-800 px-1.5 py-0.5">Esc</kbd>, atau klik di mana saja untuk kembali.
          </p>
        </div>
      )}

      {/* Laci Bab (Drawer 1-20 + Ringkasan, Tombol L) */}
      {drawerOpen && (
        <div
          data-testid="tour-chapter-drawer"
          className="fixed inset-y-0 left-0 z-40 flex w-full max-w-md flex-col border-r border-slate-700 bg-[#0B1222] text-slate-100 shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-slate-800 bg-[#060A13] px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-white">
                Laci 20 Bab — Satu Hari di MDMC DIY
              </h2>
              <p className="text-[11px] text-slate-400">
                Lompat langsung ke bab mana pun (prepareThrough deterministik)
              </p>
            </div>
            <button
              type="button"
              data-testid="tour-drawer-close"
              onClick={() => setDrawerOpen(false)}
              className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
              aria-label="Tutup laci bab"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {TOUR_CHAPTERS.map((ch) => {
              const isCurrent = view === "chapter" && currentBab === ch.bab;
              const hasMobileSplit = Boolean(TOUR_MOBILE_SPLIT_CHAPTERS[ch.bab]);
              return (
                <button
                  key={ch.bab}
                  type="button"
                  data-testid={`drawer-bab-${ch.bab}`}
                  onClick={() => {
                    goToChapter(ch.bab, { keepPlaying: false });
                    setDrawerOpen(false);
                  }}
                  className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                    isCurrent
                      ? "border-emerald-400 bg-emerald-500/20 font-bold text-white"
                      : "border-slate-800 bg-slate-900/70 text-slate-200 hover:border-slate-600 hover:bg-slate-800/80"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-emerald-500 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-950">
                        {String(ch.bab).padStart(2, "0")}
                      </span>
                      <span className="font-mono text-[10.5px] text-cyan-300">
                        {ch.targetTime}
                      </span>
                      <span className="truncate">{ch.title}</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                      <span>{ROLE_MAP[ch.roleId].jabatan}</span>
                      {hasMobileSplit && (
                        <span className="rounded bg-cyan-500/20 px-1.5 py-0.2 text-[9px] font-bold text-cyan-300">
                          HP Relawan
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}

            <button
              type="button"
              data-testid="drawer-summary-btn"
              onClick={() => {
                goToSummary(false);
                setDrawerOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs font-bold transition ${
                view === "summary"
                  ? "border-amber-400 bg-amber-400/20 text-amber-200"
                  : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
              }`}
            >
              <span>22:00 — Ringkasan &ldquo;Hari ini di MDMC DIY&rdquo; + PDF 2 Halaman</span>
              <FileText className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* TOP BAR PRESISI (h-12 / 48px) */}
      <header
        data-testid="tour-top-bar"
        className="h-12 shrink-0 flex items-center justify-between gap-2 border-b border-slate-800/90 bg-[#060A13]/95 px-3 backdrop-blur-md"
      >
        {/* Kiri: Lencana Bab + Judul + Jam Virtual + Peran */}
        <div className="flex items-center gap-1.5 min-w-0 max-w-[28%] xl:max-w-[30%]">
          <span
            data-testid="tour-chapter-indicator"
            className="shrink-0 rounded-md bg-gradient-to-r from-[#10B981] to-[#06B6D4] px-2 py-0.5 font-mono text-[10.5px] font-black text-slate-950"
          >
            {view === "summary"
              ? `RINGKASAN · ${TOUR_RINGKASAN.waktu}`
              : `BAB ${chapter.bab} / 20`}
          </span>
          <h1
            key={`${view}-${chapter.bab}`}
            data-testid="tour-chapter-title"
            className="truncate text-xs font-extrabold text-white transition-all duration-300 ease-out animate-mdis-fade-up"
            title={view === "summary" ? TOUR_RINGKASAN.judul : chapter.title}
          >
            {view === "summary"
              ? TOUR_RINGKASAN.judul
              : chapter.title}
          </h1>
          <span
            data-testid="tour-world-clock"
            className="shrink-0 inline-flex items-center gap-1 rounded border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200"
          >
            <Clock className="h-3 w-3" aria-hidden="true" />
            {formatHhmm(worldTime)} WIB
          </span>
          <span className="hidden 2xl:inline-flex shrink-0 items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300">
            <UserCheck className="h-3 w-3 text-emerald-400" aria-hidden="true" />
            {activeRoleInfo.jabatan}
            {secondaryRoleInfo ? ` → ${secondaryRoleInfo.jabatan.split(" ")[0]}` : ""}
          </span>
        </div>

        {/* Tengah: Progress Bar 20 Segmen Interaktif */}
        <div
          data-testid="tour-segment-progress"
          role="group"
          aria-label="Progres interaktif 20 bab tur"
          className="hidden md:flex flex-1 max-w-[220px] xl:max-w-[280px] 2xl:max-w-[340px] items-center gap-0.5 px-1"
        >
          {TOUR_CHAPTERS.map((ch) => {
            const isActive = view === "chapter" && currentBab === ch.bab;
            const isDone = view === "summary" || ch.bab < currentBab;
            return (
              <button
                key={ch.bab}
                type="button"
                data-testid={`tour-segment-${ch.bab}`}
                aria-label={`Lompat ke Bab ${ch.bab}: ${ch.title}`}
                title={`Bab ${ch.bab} (${ch.targetTime}) — ${ch.title}`}
                onClick={() => goToChapter(ch.bab, { keepPlaying: false })}
                className={`h-2.5 flex-1 rounded-sm transition-all ${
                  isActive
                    ? "bg-gradient-to-r from-[#10B981] to-[#06B6D4] shadow-[0_0_8px_rgba(16,185,129,0.8)] scale-y-125"
                    : isDone
                      ? "bg-emerald-500/75 hover:bg-emerald-400"
                      : "bg-slate-700/80 hover:bg-slate-500"
                }`}
              />
            );
          })}
        </div>

        {/* Kanan: Kontrol Pemutar Ringkas */}
        <div className="flex shrink-0 items-center gap-1 text-[11px]">
          <div className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 p-0.5">
            <button
              type="button"
              data-testid="tour-prev-btn"
              onClick={handlePrev}
              disabled={view === "chapter" && currentBab === 1 && stepIdx === 0}
              className="rounded px-1.5 py-1 text-slate-200 hover:bg-slate-800 disabled:opacity-35"
              aria-label="Bab sebelumnya"
              title="Sebelumnya (←)"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="tour-play-pause-btn"
              onClick={() => {
                setTakeover(false);
                if (view === "summary") {
                  handleRestartFromBeginning();
                } else {
                  setPlaying((p) => {
                    const next = !p;
                    if (!next) {
                      narratorStop();
                    }
                    return next;
                  });
                }
              }}
              className="inline-flex items-center gap-1 rounded bg-[#10B981] px-2.5 py-1 text-[10.5px] font-extrabold text-slate-950 hover:bg-[#34D399]"
              title="Putar / Jeda (Spasi)"
            >
              {playing ? (
                <>
                  <Pause className="h-3 w-3" aria-hidden="true" />
                  Jeda
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" aria-hidden="true" />
                  Putar
                </>
              )}
            </button>
            <button
              type="button"
              data-testid="tour-next-btn"
              onClick={() => handleNext(false)}
              disabled={view === "summary"}
              className="rounded px-1.5 py-1 text-slate-200 hover:bg-slate-800 disabled:opacity-35"
              aria-label="Bab berikutnya"
              title="Berikutnya (→)"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div
            role="group"
            aria-label="Kecepatan Tur"
            className="hidden xl:inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[10px]"
          >
            {([0.75, 1, 1.5] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                data-testid={`tour-speed-${sp}`}
                onClick={() => setSpeed(sp)}
                className={`rounded px-1.5 py-0.5 font-mono font-bold transition ${
                  speed === sp
                    ? "bg-cyan-400 text-slate-950"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                {sp}×
              </button>
            ))}
          </div>

          {/* Kontrol Narasi Suara Otomatis (TTS id-ID) & Subtitle Sinkron (N16-2) */}
          <div
            role="group"
            aria-label="Kontrol Narasi Suara Otomatis dan Subtitle"
            className="inline-flex items-center gap-0.5 rounded-lg border border-cyan-500/40 bg-slate-900/95 p-0.5 text-[10px]"
          >
            <button
              type="button"
              data-testid="tour-voice-toggle"
              aria-pressed={narrator.enabled}
              onClick={() => narrator.toggleEnabled()}
              title="Suara Narator Bahasa Indonesia ON/OFF (V)"
              className={`inline-flex items-center gap-1 rounded px-1.5 py-1 font-bold transition ${
                narrator.enabled
                  ? "bg-cyan-400 text-slate-950"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              {narrator.enabled ? (
                <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="hidden lg:inline">
                {narrator.enabled ? "Suara" : "Bisukan"}
              </span>
              {narrator.enabled && narrator.isSpeaking && (
                <span
                  data-testid="tour-voice-wave"
                  aria-hidden="true"
                  className="inline-flex h-3 items-end gap-[1.5px] ml-0.5"
                >
                  <span className="h-full w-[2px] rounded-full bg-slate-950 animate-mdis-voice-bar" />
                  <span
                    className="h-full w-[2px] rounded-full bg-slate-950 animate-mdis-voice-bar"
                    style={{ animationDelay: "180ms" }}
                  />
                  <span
                    className="h-full w-[2px] rounded-full bg-slate-950 animate-mdis-voice-bar"
                    style={{ animationDelay: "360ms" }}
                  />
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="tour-voice-replay"
              onClick={() => narrator.replay()}
              title="Ulangi Narasi Bab Ini"
              aria-label="Ulangi narasi bab ini"
              className="rounded p-1 text-cyan-200 hover:bg-slate-800 transition"
            >
              <AudioLines className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <select
              data-testid="tour-voice-rate"
              aria-label="Kecepatan bicara narator"
              title="Kecepatan bicara narator (0.9x, 1.0x, 1.15x)"
              value={String(narrator.rate)}
              onChange={(e) => {
                const parsed = Number(e.target.value) as NarratorRate;
                if (NARRATOR_RATE_OPTIONS.includes(parsed)) {
                  narrator.setRate(parsed);
                }
              }}
              className="hidden sm:block rounded bg-slate-950/90 px-1 py-0.5 font-mono text-[10px] font-bold text-cyan-200 border border-slate-700 focus:outline-none focus:border-cyan-400"
            >
              {NARRATOR_RATE_OPTIONS.map((r) => (
                <option key={r} value={String(r)}>
                  {r.toFixed(r === 1 ? 1 : r === 0.9 ? 1 : 2)}×
                </option>
              ))}
            </select>

            <button
              type="button"
              data-testid="tour-voice-auto-advance"
              aria-pressed={narrator.waitForNarration}
              onClick={() => narrator.toggleWaitForNarration()}
              title="Lanjut otomatis setelah suara narator selesai saat Autoplay aktif"
              className={`hidden xl:inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold transition ${
                narrator.waitForNarration
                  ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/40"
                  : "text-slate-400 hover:bg-slate-800"
              }`}
            >
              Auto
            </button>

            <button
              type="button"
              data-testid="tour-subtitle-toggle"
              aria-pressed={narrator.subtitleVisible}
              onClick={() => narrator.toggleSubtitle()}
              title="Tampilkan / Sembunyikan Subtitle Sinkron (C)"
              className={`inline-flex items-center gap-0.5 rounded px-1.5 py-1 font-mono text-[10px] font-bold transition ${
                narrator.subtitleVisible
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              <Captions className="h-3.5 w-3.5" aria-hidden="true" />
              <span>CC</span>
            </button>
          </div>

          <span
            data-testid="tour-fallbacks-badge"
            className={`hidden sm:inline-flex items-center rounded border px-1.5 py-1 font-mono text-[10px] font-bold ${
              fallbacks === 0
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-rose-500/50 bg-rose-500/20 text-rose-200"
            }`}
          >
            fb:<span data-testid="tour-fallbacks-count" className="ml-0.5">{fallbacks}</span>
          </span>

          {view === "chapter" && (
            <button
              type="button"
              data-testid="tour-mobile-split-toggle"
              onClick={toggleMobileSplit}
              aria-pressed={isMobileSplitActive}
              title="Buka / Tutup Simulasi Split-Screen HP Relawan (M)"
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-bold transition ${
                isMobileSplitActive
                  ? "border-cyan-400 bg-cyan-400 text-slate-950"
                  : "border-slate-700 bg-slate-900 text-cyan-300 hover:border-cyan-400/60"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">HP</span>
            </button>
          )}

          <button
            type="button"
            data-testid="tour-presenter-btn"
            onClick={openPresenterWindow}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10.5px] font-bold text-emerald-200 hover:bg-emerald-500/25"
            title="Buka Catatan Presenter (P)"
          >
            <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">P</span>
          </button>

          <button
            type="button"
            data-testid="tour-drawer-toggle"
            onClick={() => setDrawerOpen((o) => !o)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10.5px] font-semibold text-slate-200 hover:bg-slate-800"
            title="Laci 20 Bab (L)"
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">Laci</span>
          </button>

          <button
            type="button"
            data-testid="tour-replay-btn"
            onClick={handleReplayCurrent}
            className="hidden sm:inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800"
            aria-label="Ulangi bab saat ini"
            title="Ulangi Bab (R)"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="tour-blackout-btn"
            onClick={() => setBlackout((b) => !b)}
            className="hidden sm:inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800"
            aria-label="Layar gelap diskusi"
            title="Layar Gelap (B)"
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="tour-fullscreen-btn"
            onClick={toggleFullscreen}
            className="hidden xl:inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800"
            aria-label="Layar penuh"
            title="Layar Penuh (F)"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <Link
            href="/?mode=simulation"
            data-testid="tour-exit-to-map"
            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-400/15 px-2 py-1 text-[10.5px] font-bold text-amber-200 hover:bg-amber-400 hover:text-slate-950 transition"
          >
            <ArrowLeft className="h-3 w-3" aria-hidden="true" />
            <span className="hidden sm:inline">Peta</span>
          </Link>
        </div>
      </header>

      {/* MAIN STAGE PRESISI (flex-1 min-h-0, 100% Zero Page Scroll) */}
      <main className="relative flex-1 min-h-0 overflow-hidden">
        {isMobileSplitActive ? (
          <div
            data-testid="tour-player-grid"
            className="h-full min-h-0 w-full overflow-hidden"
          >
            {preparing || preparedTargetKey !== targetKey ? (
              <div
                data-testid="tour-stage-preparing"
                className="flex h-full flex-col items-center justify-center gap-2 text-xs text-slate-300"
              >
                <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                Menyelaraskan simulasi HP Relawan &amp; Pusdalops pukul {chapter.targetTime} WIB (Bab {chapter.bab})...
              </div>
            ) : (
              <VolunteerMobileSplit
                initialPresetId={defaultMobileSplitConfig?.presetId ?? "lahar_gendol"}
                simTimeLabel={`${formatHhmm(worldTime)} WIB`}
                offlineSignalMode={Boolean(defaultMobileSplitConfig?.offlineSignalMode)}
                stepKey={activeStepKey}
                autoplay={playing}
                onStepSettled={handleStepSettled}
                voiceEnabled={narrator.enabled}
                onSpeakStageNarration={(txt) => narrator.speakText(txt, "custom")}
                tourHeaderSlot={
                  <div className="shrink-0 rounded-xl border border-slate-700/80 bg-[#0B1222]/95 px-2.5 py-1.5 space-y-1 text-[10px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-300">
                        Alur Sebab → Akibat Bab {chapter.bab}
                      </span>
                      <button
                        type="button"
                        onClick={() => setMobileSplitOverride(false)}
                        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-300 hover:text-white"
                      >
                        Layar Asli MDIS (M)
                      </button>
                    </div>
                    <div
                      data-testid="tour-cause-effect-card"
                      className="flex items-center gap-1 text-[9.5px] text-slate-200 truncate"
                    >
                      <span className="text-amber-300 font-bold">1.</span>
                      <span className="truncate">{causeEffect.trigger}</span>
                      <ArrowRight className="h-2.5 w-2.5 shrink-0 text-cyan-400" />
                      <span className="text-emerald-300 font-bold">3.</span>
                      <span className="truncate">{causeEffect.decisionImpact}</span>
                    </div>
                    <div
                      data-testid="tour-narrative-box"
                      className="text-[9.5px] text-slate-300 line-clamp-2 leading-snug"
                    >
                      {narrativeLines.join(" ")}
                    </div>
                    <code
                      data-testid="tour-fingerprint"
                      className="hidden"
                    >
                      {fingerprint}
                    </code>
                  </div>
                }
              />
            )}
          </div>
        ) : (
          /* Mode Standar Compact 32% Kiri / 68% Kanan */
          <div
            data-testid="tour-player-grid"
            className="grid h-full min-h-0 grid-cols-1 gap-2.5 overflow-hidden p-2.5 lg:grid-cols-[32%_68%]"
          >
            {/* PANEL KIRI (32%): Cause-Effect 3 Langkah, Narasi Compact, KPI 2x2, & Sidik Jejak */}
            <aside className="flex h-full min-h-0 flex-col justify-between gap-2 overflow-hidden">
              <div className="flex flex-1 min-h-0 flex-col gap-2 overflow-hidden">
                {view === "summary" ? (
                  <section className="mdis-glass-card rounded-xl p-3.5 space-y-2.5">
                    <span className="inline-block rounded bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      22:00 WIB · SEMUA 20 BAB SELESAI
                    </span>
                    <h2 className="text-base font-extrabold text-white">
                      Ringkasan &ldquo;Hari ini di MDMC DIY&rdquo;
                    </h2>
                    <p className="text-xs leading-relaxed text-slate-300">
                      Seluruh 20 bab berjalan deterministik (Seed 2026) dari 05:30 hingga 22:00 WIB dengan satu sumber fakta (<code>facts.ts</code>). Gunakan panel kanan untuk mengunduh PDF 2 halaman atau meninjau Kesiapan Pilot 38 PWM.
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        data-testid="tour-restart-btn"
                        onClick={handleRestartFromBeginning}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-[#34D399]"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        Putar Ulang Bab 1
                      </button>
                      <Link
                        href="/kesiapan-pilot"
                        className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
                      >
                        Kesiapan Pilot &amp; 38 PWM
                      </Link>
                    </div>
                  </section>
                ) : (
                  <>
                    {/* 1. Kartu Alur Sebab-Akibat 3 Langkah (Pemicu -> Aksi Sistem -> Dampak Keputusan) */}
                    <section
                      key={`ce-${chapter.bab}`}
                      data-testid="tour-cause-effect-card"
                      className="shrink-0 rounded-xl border border-slate-700/80 bg-[#0D1526]/95 p-2.5 space-y-1.5 transition-all duration-300 ease-out animate-mdis-fade-up"
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                        <span className="text-cyan-300">
                          Alur Sebab → Akibat Bab {chapter.bab}
                        </span>
                        <span className="rounded bg-amber-400/20 px-1.5 py-0.2 text-[9px] text-amber-200">
                          {activeRoleInfo.jabatan}
                        </span>
                      </div>

                      <div className="space-y-1 text-[10.5px]">
                        {(
                          [
                            {
                              step: 1 as const,
                              label: "Pemicu",
                              text: causeEffect.trigger,
                              activeClass:
                                "border-amber-400/60 bg-amber-400/15 text-amber-100",
                              numClass: "bg-amber-400 text-slate-950",
                            },
                            {
                              step: 2 as const,
                              label: "Aksi di Sistem",
                              text: causeEffect.systemAction,
                              activeClass:
                                "border-cyan-400/60 bg-cyan-500/15 text-cyan-100",
                              numClass: "bg-cyan-400 text-slate-950",
                            },
                            {
                              step: 3 as const,
                              label: "Dampak Keputusan",
                              text: causeEffect.decisionImpact,
                              activeClass:
                                "border-emerald-400/60 bg-emerald-500/15 text-emerald-100",
                              numClass: "bg-emerald-400 text-slate-950",
                            },
                          ] as const
                        ).map((row) => {
                          const lit = causeStepPhase >= row.step;
                          return (
                            <div
                              key={row.step}
                              className={`flex items-start gap-2 rounded-lg border px-2 py-1 transition-all duration-300 ${
                                lit
                                  ? row.activeClass
                                  : "border-slate-800 bg-slate-900/50 text-slate-400"
                              }`}
                            >
                              <span
                                className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[9.5px] font-black ${
                                  lit ? row.numClass : "bg-slate-800 text-slate-400"
                                }`}
                              >
                                {row.step}
                              </span>
                              <div className="min-w-0 leading-snug">
                                <span className="font-extrabold">{row.label}: </span>
                                <span>{row.text}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>

                    {/* 2. Ringkasan Narasi Compact (100% dari facts.ts) */}
                    <section className="flex-1 min-h-0 flex flex-col justify-between rounded-xl border border-slate-700/80 bg-[#0B1222]/95 p-2.5 gap-2 overflow-hidden">
                      <div
                        data-testid="tour-narrative-box"
                        className="flex-1 min-h-0 overflow-y-auto space-y-1.5 text-[11.5px] leading-snug text-slate-200 pr-0.5"
                      >
                        {preparing ? (
                          <div className="flex items-center gap-2 text-slate-400">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" aria-hidden="true" />
                            Menyiapkan fakta dunia pukul {chapter.targetTime} WIB...
                          </div>
                        ) : narrativeLines.length > 0 ? (
                          narrativeLines.map((line, i) => <p key={i}>{line}</p>)
                        ) : (
                          <p className="text-slate-400">
                            Menunggu fakta dunia simulasi tersedia untuk bab ini.
                          </p>
                        )}
                      </div>

                      {/* Pesan Kunci Pimpinan Ringkas */}
                      <div className="shrink-0 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px] text-amber-100">
                        <span className="inline-flex items-center gap-1 font-extrabold text-amber-300 mr-1">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          Inti:
                        </span>
                        {chapter.keyTakeaway}
                      </div>
                    </section>

                    {/* 3. KPI Mini 2×2 (AnimatedCounter sinkron facts.ts) */}
                    {visibleFactPills.length > 0 && (
                      <div
                        data-testid="tour-facts-pills"
                        className="shrink-0 grid grid-cols-2 gap-1.5"
                      >
                        {visibleFactPills.map((pill) => (
                          <div
                            key={pill.key}
                            data-testid={`tour-fact-pill-${pill.key}`}
                            className="rounded-lg border border-emerald-500/30 bg-[#131C31]/90 px-2.5 py-1.5"
                          >
                            <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-400 truncate">
                              {pill.label}
                            </div>
                            <div className="text-xs font-extrabold text-emerald-200 truncate">
                              {pill.numericVal !== null && pill.format !== "text" ? (
                                <AnimatedCounter
                                  value={pill.numericVal}
                                  prefix={
                                    pill.format === "idr" ||
                                    pill.key.toLowerCase().includes("cashidr")
                                      ? "Rp "
                                      : ""
                                  }
                                  suffix={
                                    pill.format === "pct" ? "%" : pill.suffix
                                  }
                                  decimals={
                                    Number.isInteger(pill.numericVal) ? 0 : 2
                                  }
                                />
                              ) : (
                                pill.display
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Footer Panel Kiri: Sidik Jejak + Popover Jejak Data + Mulai dari Awal */}
              <div className="relative shrink-0 rounded-xl border border-slate-800 bg-[#080E1B] px-2.5 py-1.5 text-[10px]">
                {auditOpen && (
                  <div
                    data-testid="tour-audit-list"
                    className="absolute bottom-full left-0 right-0 z-30 mb-1.5 max-h-44 overflow-y-auto rounded-xl border border-slate-700 bg-[#0B1222] p-2 shadow-2xl space-y-1 text-[10.5px]"
                  >
                    <div className="flex items-center justify-between border-b border-slate-800 pb-1 font-bold text-emerald-300">
                      <span>Jejak Data Dunia ({auditEntries.length} terakhir)</span>
                      <button
                        type="button"
                        onClick={() => setAuditOpen(false)}
                        aria-label="Tutup jejak data"
                        className="text-slate-400 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {auditEntries.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded bg-slate-900/90 px-2 py-1"
                      >
                        <span className="font-mono text-[9.5px] text-cyan-300">
                          {formatHhmm(item.worldTime)}
                        </span>
                        <span className="flex-1 truncate font-medium text-slate-200">
                          {item.action}
                        </span>
                        <span className="font-mono text-[9.5px] text-slate-400">
                          {item.actorRole}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 min-w-0">
                    <Fingerprint
                      className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                    <code
                      data-testid="tour-fingerprint"
                      title={fingerprint}
                      className="truncate font-mono text-[9.5px] text-slate-300"
                    >
                      {fingerprint}
                    </code>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {view === "chapter" && (
                      <button
                        type="button"
                        data-testid="tour-restart-btn"
                        onClick={handleRestartFromBeginning}
                        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-200 hover:bg-slate-800"
                      >
                        Awal
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="tour-audit-toggle"
                      onClick={() => setAuditOpen((o) => !o)}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-300 hover:bg-slate-800"
                    >
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      Audit ({auditEntries.length})
                    </button>
                  </div>
                </div>
                {takeover && (
                  <div className="mt-1 flex items-center gap-1.5 text-[10px] font-bold text-amber-300">
                    <Hand className="h-3 w-3 shrink-0" aria-hidden="true" />
                    Mode Ambil Alih layar kanan aktif
                  </div>
                )}
              </div>
            </aside>

            {/* PANEL KANAN (68%): Stage Iframe Same-Origin + Spotlight ATAU Summary 22:00 */}
            <section className="h-full min-h-0 overflow-hidden">
              {view === "summary" ? (
                preparing || preparedTargetKey !== targetKey ? (
                  <div className="flex h-full flex-col items-center justify-center rounded-xl border border-slate-700/80 bg-[#0B1222] p-6 text-xs text-slate-300">
                    <Loader2 className="mb-2 h-6 w-6 animate-spin text-emerald-400" />
                    Menyiapkan Ringkasan Akhir Hari (22:00 WIB)...
                  </div>
                ) : (
                  <Summary
                    onRestartTour={handleRestartFromBeginning}
                    onJumpToChapter={(bab) => goToChapter(bab, { keepPlaying: false })}
                  />
                )
              ) : preparing || preparedTargetKey !== targetKey ? (
                <div
                  data-testid="tour-stage-preparing"
                  className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-[#060A13] p-6 text-center text-xs text-slate-300 transition-opacity duration-300"
                >
                  <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-extrabold text-emerald-200">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" />
                    BAB {chapter.bab} / 20 · {chapter.targetTime} WIB
                  </span>
                  <div className="text-sm font-extrabold text-white">
                    {chapter.title}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Menyelaraskan dunia simulasi ke pukul {chapter.targetTime} WIB...
                  </div>
                </div>
              ) : (
                <Stage
                  step={activeStep}
                  stepKey={activeStepKey}
                  chapterNumber={chapter.bab}
                  chapterTitle={chapter.title}
                  chapterTime={chapter.targetTime}
                  nextStepRoute={nextStepRoute}
                  takeover={takeover}
                  onToggleTakeover={() => {
                    setTakeover((prev) => {
                      const next = !prev;
                      if (next) setPlaying(false);
                      return next;
                    });
                  }}
                  onStepSettled={handleStepSettled}
                />
              )}
            </section>
          </div>
        )}
        {/* Bilah Subtitle Sinkron (Caption Bar — Glassmorphism Overlay di atas Bottom Dock, tidak menambah tinggi halaman) */}
        {narrator.subtitleVisible && (
          <div
            data-testid="tour-subtitle-bar"
            data-narration-bab={String(activeNarrationKey)}
            role="status"
            aria-live="polite"
            className={`pointer-events-none absolute bottom-2 z-25 right-3 ${
              isMobileSplitActive
                ? "left-3 lg:left-[calc(38%+12px)]"
                : "left-3 lg:left-[calc(32%+14px)]"
            }`}
          >
            <div className="pointer-events-auto mx-auto flex max-w-4xl items-center gap-2.5 rounded-xl border border-cyan-400/40 bg-[#060A13]/92 px-3 py-1.5 text-slate-100 shadow-2xl backdrop-blur-md">
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded bg-cyan-400/20 border border-cyan-400/40 px-1.5 py-0.5 font-mono text-[9.5px] font-extrabold text-cyan-200">
                  {narrator.isSpeaking ? (
                    <span className="inline-flex h-2.5 items-end gap-[1.5px]" aria-hidden="true">
                      <span className="h-full w-[2px] rounded-full bg-cyan-300 animate-mdis-voice-bar" />
                      <span
                        className="h-full w-[2px] rounded-full bg-emerald-300 animate-mdis-voice-bar"
                        style={{ animationDelay: "160ms" }}
                      />
                      <span
                        className="h-full w-[2px] rounded-full bg-cyan-300 animate-mdis-voice-bar"
                        style={{ animationDelay: "320ms" }}
                      />
                    </span>
                  ) : (
                    <Captions className="h-3 w-3 text-cyan-300" aria-hidden="true" />
                  )}
                  {view === "summary"
                    ? "NARATOR · 22:00"
                    : `NARATOR · BAB ${chapter.bab}`}
                </span>
              </div>

              <p
                data-testid="tour-subtitle-text"
                className="flex-1 min-w-0 text-[11.5px] font-medium leading-snug text-white line-clamp-2"
              >
                {narrator.currentSentence ||
                  activeNarrationScript.sentences[0] ||
                  ""}
              </p>

              <div className="flex shrink-0 items-center gap-1.5">
                <span
                  data-testid="tour-subtitle-progress"
                  className="font-mono text-[9.5px] font-semibold text-slate-400"
                >
                  {Math.min(
                    narrator.currentSentenceIndex + 1,
                    Math.max(1, narrator.sentences.length || activeNarrationScript.sentences.length)
                  )}
                  /{Math.max(1, narrator.sentences.length || activeNarrationScript.sentences.length)}
                </span>
                <button
                  type="button"
                  data-testid="tour-subtitle-close"
                  onClick={() => narrator.setSubtitleVisible(false)}
                  aria-label="Sembunyikan subtitle"
                  title="Sembunyikan Subtitle (C)"
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* BOTTOM DOCK PRESISI (h-10 / 40px): Konstelasi 14 Modul + Shortcut Keyboard */}
      <footer
        data-testid="tour-bottom-dock"
        className="h-10 shrink-0 flex items-center justify-between gap-3 border-t border-slate-800/90 bg-[#060A13]/95 px-3 text-[10px]"
      >
        <div className="flex-1 min-w-0">
          <Constellation
            variant="dock"
            currentBab={currentBab}
            isSummary={view === "summary"}
            onSelectChapter={(bab) => goToChapter(bab, { keepPlaying: false })}
          />
        </div>
        <div className="hidden xl:flex shrink-0 items-center gap-2 text-[10px] text-slate-400 font-mono">
          <span>
            <kbd className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">Spasi</kbd> Jeda
          </span>
          <span>·</span>
          <span>
            <kbd className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">←/→</kbd> Bab
          </span>
          <span>·</span>
          <span>
            <kbd className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">M</kbd> HP Relawan
          </span>
          <span>·</span>
          <span>
            <kbd className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">V</kbd> Suara
          </span>
          <span>·</span>
          <span>
            <kbd className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">C</kbd> CC
          </span>
          <span>·</span>
          <span>
            <kbd className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">L</kbd> Laci
          </span>
        </div>
      </footer>
    </div>
  );
}
