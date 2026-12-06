"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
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
  Sparkles,
  UserCheck,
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
  formatFactValue,
  getTourChapter,
  renderNarrativeLines,
  type PresenterChannelMessage,
} from "@/lib/tour/chapters";
import { Constellation } from "./Constellation";
import { Stage, type StageStepSettledInfo } from "./Stage";
import { Summary } from "./Summary";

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

  const [preparing, setPreparing] = useState<boolean>(true);
  const [preparedTargetKey, setPreparedTargetKey] = useState<string>("");
  const [settledStepKey, setSettledStepKey] = useState<string>("");
  const [fallbacks, setFallbacks] = useState<number>(0);
  const [completedSteps, setCompletedSteps] = useState<number>(0);

  const [worldTime, setWorldTime] = useState<string>("2026-12-07T05:30:00+07:00");
  const [fingerprint, setFingerprint] = useState<string>("-");
  const [chapterFacts, setChapterFacts] = useState<ChapterFactsResult | null>(null);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);

  const loadGenRef = useRef<number>(0);
  const prevBabRef = useRef<number>(0);
  const needsResetRef = useRef<boolean>(true);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const chapter = useMemo(
    () => getTourChapter(currentBab) ?? TOUR_CHAPTERS[0]!,
    [currentBab]
  );
  const activeStep = chapter.steps[stepIdx] ?? chapter.steps[0]!;
  const targetKey =
    view === "summary"
      ? `summary-${replayNonce}`
      : `bab-${currentBab}-r${replayNonce}`;
  const activeStepKey = `${targetKey}-s${stepIdx}`;

  // Otomatis aktifkan Mode Simulasi bila tidak diblokir guard Mode Live (mis. ?autoplay=1 atau deep-link bersih)
  useEffect(() => {
    if (!guardChecked) return;
    if (!isBlockedByLiveMode && appMode !== "simulation") {
      setAppMode("simulation");
    }
  }, [guardChecked, isBlockedByLiveMode, appMode, setAppMode]);

  // Sinkronisasi URL tipis tanpa memicu full remount Next.js (hanya saat Tur aktif di Mode Simulasi)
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
  }, [view, currentBab, dwellOverrideMs, isBlockedByLiveMode]);

  /**
   * prepareThrough(n) sesuai MASTER-PROMPT §6.1:
   * Memanggil /api/v1/world/reset + /api/v1/world/advance sampai jam bab target secara idempoten.
   */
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
      const targetTime = nextView === "summary" ? "22:00" : targetChapter.targetTime;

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

  // Ekspose metrik deterministik ke window untuk audit otomatis Playwright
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

  // Navigasi bab
  const goToChapter = useCallback(
    (bab: number, opts: { reset?: boolean; keepPlaying?: boolean } = {}) => {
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
    []
  );

  const goToSummary = useCallback((keepReset = false) => {
    if (keepReset) {
      needsResetRef.current = true;
    }
    setTakeover(false);
    setPlaying(false);
    setView("summary");
    setStepIdx(0);
  }, []);

  const handleRestartFromBeginning = useCallback(() => {
    needsResetRef.current = true;
    setFallbacks(0);
    setCompletedSteps(0);
    setTakeover(false);
    setView("chapter");
    setCurrentBab(1);
    setStepIdx(0);
    setReplayNonce((n) => n + 1);
    setPlaying(true);
  }, []);

  const handleReplayCurrent = useCallback(() => {
    needsResetRef.current = true;
    setTakeover(false);
    setStepIdx(0);
    setReplayNonce((n) => n + 1);
  }, []);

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
    [view, stepIdx, chapter.steps.length, currentBab, goToSummary]
  );

  const handleStepSettled = useCallback((info: StageStepSettledInfo) => {
    if (info.fallbackCount > 0) {
      setFallbacks((prev) => prev + info.fallbackCount);
    }
    setCompletedSteps((prev) => prev + 1);
    setSettledStepKey(info.stepKey);
  }, []);

  // Timer Autoplay — hanya jalan setelah prepareThrough + Stage settled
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

    const baseMs =
      dwellOverrideMs ?? (speed === 0.75 ? 6000 : speed === 1.5 ? 2200 : 4000);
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
    handleNext,
  ]);

  // Presenter Notes BroadcastChannel sinkronisasi 2 arah
  const broadcastStatePayload = useCallback((): PresenterChannelMessage => {
    return {
      type: "tour:state",
      view,
      bab: currentBab,
      title: view === "summary" ? 'Ringkasan "Hari ini di MDMC DIY"' : chapter.title,
      targetTime: view === "summary" ? "22:00" : chapter.targetTime,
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
      setPlaying((p) => !p);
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
      setPlaying((p) => !p);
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

  // Pintasan keyboard (Spasi, ←/→, L, P, F, B, R)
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
        setPlaying((p) => !p);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNext(false);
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
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    handlePrev,
    handleNext,
    openPresenterWindow,
    toggleFullscreen,
    handleReplayCurrent,
  ]);

  const narrativeLines = useMemo(() => {
    if (!chapterFacts) return [];
    return renderNarrativeLines(chapter.narrativeTemplates, chapterFacts.facts);
  }, [chapter.narrativeTemplates, chapterFacts]);

  const visibleFactPills = useMemo(() => {
    if (!chapterFacts) return [];
    return chapter.factPills
      .map((pill) => {
        const val = chapterFacts.facts[pill.key];
        if (val === undefined || val === null) return null;
        if (typeof val === "number" && Number.isNaN(val)) return null;
        if (typeof val === "string" && val.trim().length === 0) return null;
        const formatted = formatFactValue(pill.key, val, pill.format);
        return {
          key: pill.key,
          label: pill.label,
          display: pill.suffix ? `${formatted}${pill.suffix}` : formatted,
        };
      })
      .filter((x): x is { key: string; label: string; display: string } => x !== null);
  }, [chapter.factPills, chapterFacts]);

  const activeRoleInfo = ROLE_MAP[activeStep.roleId];
  const progressPct =
    view === "summary" ? 100 : Math.round((currentBab / TOUR_CHAPTERS.length) * 100);

  if (isBlockedByLiveMode) {
    return (
      <div
        data-testid="tour-live-guard-card"
        className="mx-auto my-10 max-w-xl rounded-2xl border-2 border-amber-400 bg-white p-6 shadow-md space-y-4"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-900">
            <FlaskConical className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-900">
              <Radio className="h-3 w-3" aria-hidden="true" />
              Mode Pantau Live Sedang Aktif
            </div>
            <h1 className="mt-1.5 text-lg font-extrabold text-slate-900">
              Tur 20 Bab hanya tersedia pada Mode Simulasi (data fiktif)
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            Kembali ke Peta Radar (Live)
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="tour-player-root" className="relative space-y-3">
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
          className="fixed inset-y-0 left-0 z-40 flex w-full max-w-md flex-col border-r border-slate-300 bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-4 py-3 text-white">
            <div>
              <h2 className="text-sm font-bold">Laci 20 Bab — Satu Hari di MDMC DIY</h2>
              <p className="text-[11px] text-slate-300">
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
                      ? "border-emerald-600 bg-emerald-50 font-bold text-emerald-950"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        {String(ch.bab).padStart(2, "0")}
                      </span>
                      <span className="font-mono text-[11px] text-emerald-800">
                        {ch.targetTime}
                      </span>
                      <span>{ch.title}</span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500">
                      {ROLE_MAP[ch.roleId].jabatan} · {ch.screenLabel}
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
                  ? "border-amber-500 bg-amber-50 text-amber-950"
                  : "border-emerald-300 bg-emerald-50/50 text-emerald-950 hover:bg-emerald-100/60"
              }`}
            >
              <span>22:00 — Ringkasan &ldquo;Hari ini di MDMC DIY&rdquo; + PDF 2 Halaman</span>
              <FileText className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Bilah Kontrol Atas Tur */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="tour-drawer-toggle"
            onClick={() => setDrawerOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            title="Laci 20 Bab (L)"
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            Laci Bab (L)
          </button>

          <button
            type="button"
            data-testid="tour-restart-btn"
            onClick={handleRestartFromBeginning}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-900"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Mulai dari Awal
          </button>

          <div className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-xs">
            <button
              type="button"
              data-testid="tour-prev-btn"
              onClick={handlePrev}
              disabled={view === "chapter" && currentBab === 1 && stepIdx === 0}
              className="rounded-md px-2 py-1 text-slate-700 hover:bg-white disabled:opacity-40"
              aria-label="Bab sebelumnya"
              title="Sebelumnya (←)"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              data-testid="tour-play-pause-btn"
              onClick={() => {
                setTakeover(false);
                if (view === "summary") {
                  handleRestartFromBeginning();
                } else {
                  setPlaying((p) => !p);
                }
              }}
              className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1 font-bold text-white hover:bg-slate-800"
              title="Putar / Jeda (Spasi)"
            >
              {playing ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  Jeda
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Putar
                </>
              )}
            </button>
            <button
              type="button"
              data-testid="tour-next-btn"
              onClick={() => handleNext(false)}
              disabled={view === "summary"}
              className="rounded-md px-2 py-1 text-slate-700 hover:bg-white disabled:opacity-40"
              aria-label="Bab berikutnya"
              title="Berikutnya (→)"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Kecepatan 0.75x / 1x / 1.5x */}
          <div
            role="group"
            aria-label="Kecepatan Tur"
            className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-[11px]"
          >
            {([0.75, 1, 1.5] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                data-testid={`tour-speed-${sp}`}
                onClick={() => setSpeed(sp)}
                className={`rounded px-2 py-1 font-mono font-bold transition ${
                  speed === sp
                    ? "bg-emerald-700 text-white"
                    : "text-slate-600 hover:bg-white"
                }`}
              >
                {sp}×
              </button>
            ))}
          </div>
        </div>

        {/* Metrik & Pintasan Presenter */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            data-testid="tour-world-clock"
            className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2.5 py-1 font-mono font-bold text-amber-950"
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {formatHhmm(worldTime)} WIB
          </span>

          <span
            data-testid="tour-fallbacks-badge"
            className={`rounded-md px-2 py-1 font-mono text-[11px] font-bold ${
              fallbacks === 0
                ? "bg-emerald-100 text-emerald-900"
                : "bg-red-100 text-red-900"
            }`}
          >
            fallbacks: <span data-testid="tour-fallbacks-count">{fallbacks}</span>
          </span>

          <button
            type="button"
            data-testid="tour-replay-btn"
            onClick={handleReplayCurrent}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            title="Ulangi Bab (R)"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            R
          </button>

          <button
            type="button"
            data-testid="tour-presenter-btn"
            onClick={openPresenterWindow}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
            title="Buka Catatan Presenter (P)"
          >
            <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
            Presenter (P)
          </button>

          <button
            type="button"
            data-testid="tour-blackout-btn"
            onClick={() => setBlackout((b) => !b)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            title="Layar Gelap (B)"
          >
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            B
          </button>

          <button
            type="button"
            data-testid="tour-fullscreen-btn"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            title="Layar Penuh (F)"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            F
          </button>
        </div>
      </div>

      {/* Layout Utama 38 / 62 (MASTER-PROMPT §6.1) */}
      <div
        data-testid="tour-player-grid"
        className="grid grid-cols-1 gap-4 lg:grid-cols-[38%_62%]"
      >
        {/* PANEL KIRI (38%): Narasi Dinamis, Fakta, Konstelasi 14 Modul, & Jejak Data */}
        <aside className="flex flex-col gap-3">
          {/* Kartu Bab & Narasi Satu Sumber Fakta */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            {/* Progres */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span
                  data-testid="tour-chapter-indicator"
                  className="rounded bg-emerald-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white"
                >
                  {view === "summary"
                    ? "RINGKASAN · 22:00 WIB"
                    : `BAB ${chapter.bab} / 20 · ${chapter.targetTime} WIB`}
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {progressPct}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-emerald-700 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {view === "summary" ? (
              <div className="space-y-2">
                <h1 className="text-lg font-extrabold text-slate-900">
                  Ringkasan &ldquo;Hari ini di MDMC DIY&rdquo;
                </h1>
                <p className="text-xs leading-relaxed text-slate-700">
                  Seluruh 20 bab selesai dijalankan dari 05:30 hingga 22:00 WIB pada satu dunia simulasi deterministik (Seed 2026). Gunakan panel kanan untuk mengunduh PDF 2 halaman atau membuka halaman Kesiapan Pilot &amp; 38 PWM.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link
                    href="/kesiapan-pilot"
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-900"
                  >
                    Lanjut ke /kesiapan-pilot
                  </Link>
                  <button
                    type="button"
                    onClick={() => goToChapter(1, { reset: true, keepPlaying: false })}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Kembali ke Bab 1
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <h1
                    data-testid="tour-chapter-title"
                    className="text-lg font-extrabold leading-snug text-slate-900"
                  >
                    {chapter.title}
                  </h1>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      <UserCheck className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                      {activeRoleInfo.jabatan}
                    </span>
                    <span className="rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-950">
                      SIMULASI
                    </span>
                    {chapter.steps.length > 1 && (
                      <span className="rounded bg-blue-100 px-2 py-0.5 font-mono text-blue-900">
                        Layar {stepIdx + 1}/{chapter.steps.length}
                      </span>
                    )}
                  </div>
                </div>

                {/* Narasi Dinamis (100% dari facts.ts — tanpa hardcode angka) */}
                <div
                  data-testid="tour-narrative-box"
                  className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-800"
                >
                  {preparing ? (
                    <div className="flex items-center gap-2 text-slate-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      Menyiapkan fakta dunia pukul {chapter.targetTime} WIB...
                    </div>
                  ) : narrativeLines.length > 0 ? (
                    narrativeLines.map((line, i) => <p key={i}>{line}</p>)
                  ) : (
                    <p className="text-slate-500">
                      Menunggu fakta dunia simulasi tersedia untuk bab ini.
                    </p>
                  )}
                </div>

                {/* Pil Fakta Langsung dari facts.ts */}
                {visibleFactPills.length > 0 && (
                  <div
                    data-testid="tour-facts-pills"
                    className="grid grid-cols-2 gap-2"
                  >
                    {visibleFactPills.map((pill) => (
                      <div
                        key={pill.key}
                        data-testid={`tour-fact-pill-${pill.key}`}
                        className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-2.5 py-1.5"
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                          {pill.label}
                        </div>
                        <div className="text-xs font-extrabold text-slate-900">
                          {pill.display}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Pesan Kunci */}
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                  <div className="flex items-center gap-1 font-bold text-amber-900">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Pesan Kunci Pimpinan
                  </div>
                  <p className="mt-0.5">{chapter.keyTakeaway}</p>
                </div>

                {/* Status Ambil Alih */}
                {takeover && (
                  <div className="flex items-center gap-2 rounded-lg border border-amber-400 bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-950">
                    <Hand className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Anda sedang mengambil alih kendali layar kanan.
                  </div>
                )}
              </>
            )}

            {/* Sidik Jejak Dunia */}
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Fingerprint className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Sidik Jejak:
              </span>
              <code
                data-testid="tour-fingerprint"
                title={fingerprint}
                className="truncate font-mono text-[10px] text-slate-700"
              >
                {fingerprint}
              </code>
            </div>
          </section>

          {/* Konstelasi 14 Modul Menyala */}
          <Constellation
            currentBab={currentBab}
            isSummary={view === "summary"}
            onSelectChapter={(bab) => goToChapter(bab, { keepPlaying: false })}
          />

          {/* Panel Jejak Data (Audit Trail) */}
          <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <button
              type="button"
              data-testid="tour-audit-toggle"
              onClick={() => setAuditOpen((o) => !o)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Jejak Data Dunia Simulasi ({auditEntries.length} catatan terakhir)
              </span>
              {auditOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500" />
              )}
            </button>
            {auditOpen && (
              <div
                data-testid="tour-audit-list"
                className="max-h-44 overflow-y-auto border-t border-slate-100 p-2.5 space-y-1 text-[11px]"
              >
                {auditEntries.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded bg-slate-50 px-2 py-1"
                  >
                    <span className="font-mono text-[10px] text-emerald-800">
                      {formatHhmm(item.worldTime)}
                    </span>
                    <span className="flex-1 truncate font-medium text-slate-800">
                      {item.action}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {item.actorRole}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>

        {/* PANEL KANAN (62%): Stage Iframe Same-Origin + Spotlight ATAU Summary 22:00 */}
        <section className="min-h-[640px]">
          {view === "summary" ? (
            preparing || preparedTargetKey !== targetKey ? (
              <div className="flex h-full min-h-[640px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
                <Loader2 className="mb-3 h-7 w-7 animate-spin text-emerald-700" />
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
              className="flex h-full min-h-[640px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600"
            >
              <Loader2 className="mb-3 h-7 w-7 animate-spin text-emerald-700" />
              Menyelaraskan dunia simulasi ke pukul {chapter.targetTime} WIB (Bab{" "}
              {chapter.bab})...
            </div>
          ) : (
            <Stage
              step={activeStep}
              stepKey={activeStepKey}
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
    </div>
  );
}
