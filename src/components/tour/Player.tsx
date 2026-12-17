"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Captions,
  ChevronLeft,
  ChevronRight,
  Clock,
  EyeOff,
  Fingerprint,
  Hand,
  List,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Presentation,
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
import { ROLE_MAP } from "@/lib/auth/roles";
import { isoToHhmm } from "@/lib/time";
import type { ChapterFactsResult } from "@/lib/world/facts";
import {
  TOUR_BROADCAST_CHANNEL,
  TOUR_CHAPTERS,
  TOUR_MOBILE_SPLIT_CHAPTERS,
  formatFactValue,
  getTourChapter,
  type PresenterChannelMessage,
} from "@/lib/tour/chapters";
import { AnimatedCounter } from "@/components/animations/AnimatedCounter";
import { useTourNarrator } from "@/hooks/useTourNarrator";
import { getTourNarration } from "@/lib/tour/narrationScripts";
import {
  TOUR_JUDUL_UTAMA,
  TOUR_RINGKASAN,
  TOUR_TOTAL_BAB,
  isTourModulId,
  type TourModulId,
} from "@/lib/tour/index";
import { JEJAK_TOTAL } from "@/lib/tour/jejak";
import { TOUR_RINGKASAN_NARASI } from "@/lib/tour/narasiBab";
import {
  fillText,
  isUsableFactValue,
  placeholderKeys,
  renderNarasi,
  type TourFacts,
} from "@/lib/tour/narration";
import type {
  TourDoneLogEntry,
  TourFallbackLogEntry,
  TourFillLogEntry,
} from "@/lib/tour/types";
import {
  NARASI_TEKS_AKTIF,
  NARRATOR_RATE_OPTIONS,
  type NarratorRate,
} from "@/lib/tour/narrator";
import { ringkasanFacts } from "@/lib/tour/ringkasan";
import { markSeen, readTourSession, withPosition, writeTourSession } from "@/lib/tour/session";
import {
  isChapterDegraded,
  parseTourFlags,
  preservedTourQuery,
  tourAutoStart,
  tourDwellOverrideMs,
} from "@/lib/tour/tourFlags";
import { useChapterClock } from "@/hooks/useChapterClock";
import { useTourLayout } from "@/hooks/useTourLayout";
import { constellationAnnouncement, litModuleCount } from "@/lib/tour/constellation";
import { TOUR_DURASI_BAB_DETIK } from "@/lib/tour/durasi";
import {
  SHEET_PEEK_PX,
  defaultSnapForPlaying,
  snapAfterEscape,
  type SheetSnap,
  type TourLayout,
} from "@/lib/tour/layout";
import {
  playbackResourceCount,
  playbackResourceKinds,
  registerPlaybackResource,
} from "@/lib/tour/playbackRegistry";
import { chapterFillFraction, progressValueText } from "@/lib/tour/progress";
import { describeShortcutTarget, resolveTourShortcut } from "@/lib/tour/shortcuts";
import { BigClock } from "./BigClock";
import { BottomSheet } from "./BottomSheet";
import { ChapterDrawer } from "./ChapterDrawer";
import { ChapterList } from "./ChapterList";
import { ChapterProgress } from "./ChapterProgress";
import { Constellation } from "./Constellation";
import { DegradedStage } from "./DegradedStage";
import { JejakData } from "./JejakData";
import { SheetPeekRow } from "./SheetPeekRow";
import { SPEED_OPTIONS, SpeedGroup, type SpeedOption } from "./SpeedGroup";
import {
  STAGE_READY_TIMEOUT_MS,
  Stage,
  type StageStepDoneInfo,
  type StageStepSettledInfo,
} from "./Stage";
import { Summary, type TourSummaryApiResponse } from "./Summary";
import { TourLiveGuard } from "./TourLiveGuard";
import { useTourLiveGuard } from "./useTourLiveGuard";
import { VolunteerMobileSplit } from "./VolunteerMobileSplit";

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
      /** Tur sedang memutar (bukan jeda). */
      playing: boolean;
      layout: TourLayout;
      sheetSnap: SheetSnap;
      /** Pewaktu/loop/pendengar khusus-pemutaran yang masih hidup (G10: harus 0 saat jeda). */
      readonly playbackResources: number;
      readonly playbackKinds: string[];
      /** Keadaan pemutar saat ini (G21). */
      readonly state: TourMetricsState;
      /** Satu entri per bab yang seluruh langkahnya selesai (G21), beserta fallback bab itu. */
      readonly doneLog: readonly TourDoneLogEntry[];
      /** Nilai yang sungguh diisikan ke narasi per bab: `kunci → teks tampil` (G21). */
      readonly fillsLog: readonly TourFillLogEntry[];
      /** Rincian setiap fallback (selector hilang, modul tak siap, ...). */
      readonly fallbackLog: readonly TourFallbackLogEntry[];
      /** Ringkasan satu panggilan: bab selesai, fallback, langkah, sidik jejak. */
      summary(): TourMetricsSummary;
    };
  }
}

export type TourMetricsState = "preparing" | "playing" | "paused" | "takeover" | "summary";

export interface TourMetricsSummary {
  /** Jumlah bab berbeda yang selesai (maksimum 20). */
  done: number;
  total: number;
  fallbacks: number;
  completedSteps: number;
  fingerprint: string;
  state: TourMetricsState;
}

/** Seed dunia tur (AGENTS.md §4.6): seed yang sama + jam dunia yang sama → sidik jejak yang sama. */
const TOUR_WORLD_SEED = 2026;

/** Kursor presenter disembunyikan setelah sekian ms tanpa aktivitas (G15). */
const PRESENTER_CURSOR_IDLE_MS = 2000;

/** `bab-8-r0-s1` → `{ targetKey: "bab-8-r0", bab: 8, step: 1 }`; Ringkasan/lainnya → `null`. */
function parseStepKey(stepKey: string): { targetKey: string; bab: number; step: number } | null {
  const m = /^(bab-(\d+)-r\d+)-s(\d+)$/.exec(stepKey);
  if (!m) return null;
  return { targetKey: m[1]!, bab: Number(m[2]), step: Number(m[3]) };
}

export interface PlayerProps {
  initialBab?: number;
  initialView?: "chapter" | "summary";
  /**
   * Memutar otomatis begitu dipasang (dari tombol "Putar bab N"/"Mulai tur" pada poster/pembuka).
   * Bila tidak diberikan, mengikuti bendera URL (`?autoplay=1`, `?e2e=1`, `?resume=1`).
   */
  autoStart?: boolean;
}

function formatHhmm(iso: string): string {
  const m = /T(\d{2}:\d{2})/.exec(iso);
  return m?.[1] ?? "05:30";
}

export function Player({
  initialBab = 1,
  initialView = "chapter",
  autoStart,
}: PlayerProps) {
  const { apiFetch } = useMdis();
  // `apiFetch` berganti identitas setiap peran aktif berubah (mis. cookie peran terbaca sesaat
  // setelah pemutar terpasang). Persiapan dunia memakai ref agar pergantian itu tidak memicu
  // persiapan ulang (dan world/reset kedua) — penting bagi `?resume=1` ("Kembali ke tur", G13).
  const apiFetchRef = useRef(apiFetch);
  apiFetchRef.current = apiFetch;
  const searchParams = useSearchParams();
  // Penjaga Mode Live dipakai bersama pembuka/poster (N19-2): satu keputusan untuk seluruh tur.
  const {
    appMode,
    setAppMode,
    guardChecked,
    isBlocked: isBlockedByLiveMode,
    activateSimulation,
  } = useTourLiveGuard();

  // Bendera URL dibaca sekali saat dipasang lalu dibekukan (sinkronisasi URL tidak mengubah perilaku).
  const [flags] = useState(() => parseTourFlags(searchParams));
  const dwellOverrideMs = tourDwellOverrideMs(flags);
  // `?dwellMs=` eksplisit = mode uji cepat: skrip hanya menyorot, `wait` dilewati. Tanpa itu (termasuk
  // `?rate=`), `wait` skrip adalah pacing sungguhan yang dilipat laju virtual (N19-4, G10).
  const fastMode = flags.dwellMs !== null;
  // Batas menunggu modul siap sebelum jatuh ke poster (G19). Uji boleh memperpendeknya lewat
  // `window.__MDIS_TOUR_READY_MS__`, hanya bersama `?e2e=1`.
  const [readyTimeoutMs] = useState<number>(() => {
    const override =
      typeof window === "undefined"
        ? undefined
        : (window as unknown as { __MDIS_TOUR_READY_MS__?: unknown }).__MDIS_TOUR_READY_MS__;
    return flags.e2e && typeof override === "number" && override >= 500
      ? override
      : STAGE_READY_TIMEOUT_MS;
  });

  const safeInitialBab = Math.max(1, Math.min(TOUR_TOTAL_BAB, Math.trunc(initialBab)));

  const [view, setView] = useState<"chapter" | "summary">(initialView);
  const [currentBab, setCurrentBab] = useState<number>(safeInitialBab);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [replayNonce, setReplayNonce] = useState<number>(0);

  const [playing, setPlaying] = useState<boolean>(autoStart ?? tourAutoStart(flags));
  // `?resume=1` (Kembali ke tur): laju terakhir dari sesi dipulihkan bila cocok dengan salah satu pilihan.
  const [speed, setSpeed] = useState<SpeedOption>(() => {
    if (!flags.resume || flags.rate !== null) return 1;
    const stored = readTourSession().rate;
    return SPEED_OPTIONS.find((option) => option === stored) ?? 1;
  });
  const [takeover, setTakeover] = useState<boolean>(false);
  // Presenter (G15): `?present=1` / tombol P — kolom narasi ±30%, kursor sembunyi setelah 2 dtk diam.
  const [presenter, setPresenter] = useState<boolean>(flags.present);
  const [cursorHidden, setCursorHidden] = useState<boolean>(false);
  // Sentuhan pengunjung di panggung menjeda tur dan memunculkan chip "Lanjutkan tur" (G13).
  const [interactPaused, setInteractPaused] = useState<boolean>(false);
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
  // Langkah yang SELURUH op skripnya sudah selesai (pacing DSL); `settled` hanya sorotan pertama.
  const [doneStepKey, setDoneStepKey] = useState<string>("");
  const [fallbacks, setFallbacks] = useState<number>(0);
  const [completedSteps, setCompletedSteps] = useState<number>(0);
  // Keadaan yang digerakkan op `caption`/`story` skrip DSL (G10/G17).
  const [captionState, setCaptionState] = useState<{ stepKey: string; cap: number } | null>(null);
  const [storyState, setStoryState] = useState<{ targetKey: string; node: number } | null>(null);
  // Langkah yang modulnya tak kunjung siap → diputar sebagai poster terdegradasi (G19).
  const [timedOutStepKeys, setTimedOutStepKeys] = useState<readonly string[]>([]);

  const [worldTime, setWorldTime] = useState<string>("2026-12-07T05:30:00+07:00");
  const [fingerprint, setFingerprint] = useState<string>("-");
  const [chapterFacts, setChapterFacts] = useState<ChapterFactsResult | null>(null);
  // Data layar Ringkasan (`/api/v1/tour/summary`): dimuat pemutar agar narasi, layar, cetak, dan PDF
  // memakai enam angka yang sama (N19-5).
  const [summaryData, setSummaryData] = useState<TourSummaryApiResponse | null>(null);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [narrationFinishedKey, setNarrationFinishedKey] = useState<string>("");
  const [seenBabs, setSeenBabs] = useState<number[]>([]);

  // Tata letak responsif (G4): desktop 38/62, tablet strip narasi, ponsel bottom sheet 3 posisi.
  const layout = useTourLayout();
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>(() =>
    defaultSnapForPlaying(autoStart ?? tourAutoStart(flags))
  );
  // Pengumuman pembaca layar (G9): perubahan bab sekali, takarir paling banyak 1 per 5 detik.
  const [chapterAnnouncement, setChapterAnnouncement] = useState<string>("");
  const [captionAnnouncement, setCaptionAnnouncement] = useState<string>("");
  const lastCaptionAtRef = useRef<number>(0);

  const drawerToggleRef = useRef<HTMLButtonElement | null>(null);
  const drawerOpenRef = useRef<boolean>(false);
  drawerOpenRef.current = drawerOpen;
  const loadGenRef = useRef<number>(0);
  const prevBabRef = useRef<number>(0);
  const needsResetRef = useRef<boolean>(true);
  // `?resume=1`: persiapan pertama tidak mengulang langkah dunia bila dunia sudah berada di jam bab.
  const resumePendingRef = useRef<boolean>(flags.resume);
  // Presenter yang meminta layar penuh menutupnya lagi saat presenter dimatikan.
  const presenterRef = useRef<boolean>(flags.present);
  const presenterFullscreenRef = useRef<boolean>(false);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const targetKeyRef = useRef<string>("");
  // Log metrik uji (G21): ref agar tidak memicu render; dibaca hidup lewat `window.__MDIS_TOUR_METRICS__`.
  const doneLogRef = useRef<TourDoneLogEntry[]>([]);
  const fillsLogRef = useRef<TourFillLogEntry[]>([]);
  const fallbackLogRef = useRef<TourFallbackLogEntry[]>([]);
  const targetFallbacksRef = useRef<Map<string, number>>(new Map());
  const fillsLoggedKeyRef = useRef<string>("");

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
  // Mode terdegradasi (G19): `?e2e=1&tourDegrade=<modul>` memutar bab bermodul itu sebagai poster.
  const degradeModulId = useMemo<TourModulId | null>(() => {
    if (view !== "chapter" || flags.degrade === null) return null;
    if (!isChapterDegraded(chapter.moduleIds, flags.degrade)) return null;
    if (flags.degrade !== "semua") return flags.degrade;
    return chapter.moduleIds.find(isTourModulId) ?? null;
  }, [view, flags.degrade, chapter.moduleIds]);
  const degradeActive = degradeModulId !== null;

  const defaultMobileSplitConfig = TOUR_MOBILE_SPLIT_CHAPTERS[chapter.bab];
  // Simulasi HP Relawan hanya untuk layar lebar; di ponsel sungguhan stage + bottom sheet sudah ringkas.
  const isMobileSplitActive =
    view === "chapter" &&
    !degradeActive &&
    layout !== "phone" &&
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

  // Narasi berfakta (N19-4): SATU sumber teks untuk suara, subtitel, kotak narasi, "Yang terjadi",
  // dan caption panggung. Fakta hanya dipakai bila milik bab yang tampil (cegah fakta bab lama).
  const factsForChapter: TourFacts | null =
    view === "chapter" && chapterFacts !== null && chapterFacts.bab === chapter.bab
      ? chapterFacts.facts
      : null;
  // Ringkasan 22:00 memakai narasi penutup berfakta dari enam angka `getTourSummary().ringkasan`.
  const summaryFacts = useMemo<TourFacts | null>(
    () => (view === "summary" && summaryData !== null ? ringkasanFacts(summaryData.ringkasan) : null),
    [view, summaryData]
  );
  const activeNarasi = view === "summary" ? TOUR_RINGKASAN_NARASI : chapter.narasi;
  const activeNarasiFacts = view === "summary" ? summaryFacts : factsForChapter;
  const narasiTerisi = useMemo(
    () => renderNarasi(activeNarasi, activeNarasiFacts ?? {}),
    [activeNarasi, activeNarasiFacts]
  );
  // Kalimat yang dibacakan = kalimat body terisi; bila seluruhnya tertahan → naskah poster
  // (kalimat body tanpa placeholder) agar suara tak pernah membaca placeholder atau angka kosong.
  const spokenSentences: readonly string[] = !narasiTerisi.waiting
    ? narasiTerisi.sentences
    : activeNarrationScript.sentences;
  const spokenSentencesRef = useRef<readonly string[]>(spokenSentences);
  spokenSentencesRef.current = spokenSentences;
  const storyName =
    factsForChapter !== null && typeof factsForChapter.storyName === "string"
      ? factsForChapter.storyName
      : null;
  // Bab yang memuat op `story`: simpul tertinggi menandai bab penutup Jejak Data (bab 19).
  const storyMaxNode = useMemo(
    () =>
      chapter.script.reduce((max, op) => (op.op === "story" ? Math.max(max, op.node) : max), 0),
    [chapter.script]
  );
  const storyNode =
    storyState !== null && storyState.targetKey === targetKey ? storyState.node : 0;
  const stageCaptionRaw =
    captionState !== null && captionState.stepKey === activeStepKey
      ? (chapter.narasi.caps[captionState.cap] ?? null)
      : null;
  const stageCaption =
    stageCaptionRaw !== null && factsForChapter !== null
      ? fillText(stageCaptionRaw, factsForChapter)
      : stageCaptionRaw !== null && placeholderKeys(stageCaptionRaw).length === 0
        ? stageCaptionRaw
        : null;
  const timedOutHere = timedOutStepKeys.includes(activeStepKey);
  // Panggung iframe menjalankan op skrip (bukan poster, bukan simulasi HP desktop, bukan Ringkasan).
  const stageRunsOps =
    view === "chapter" && !isMobileSplitActive && !degradeActive && !timedOutHere;
  // Jeda/ambil alih/layar gelap membekukan pewaktu `wait` panggung.
  const stagePaused = !playing || takeover || blackout;

  // Jam virtual bab → isian segmen aktif (G6/G10). Jam hanya berjalan saat tur memutar DAN panggung
  // siap, sehingga waktu muat modul tidak memakan waktu bab dan jeda membekukan progres.
  const clockRate = flags.rate ?? speed;
  const clockRunning =
    playing &&
    !takeover &&
    !blackout &&
    view === "chapter" &&
    !preparing &&
    preparedTargetKey === targetKey &&
    settledStepKey === activeStepKey;
  const chapterElapsedMs = useChapterClock({
    running: clockRunning,
    rate: clockRate,
    resetKey: targetKey,
  });
  const babDurasiDetik = TOUR_DURASI_BAB_DETIK[currentBab] ?? 0;
  const getChapterFraction = useCallback(
    () => chapterFillFraction(chapterElapsedMs(), babDurasiDetik),
    [chapterElapsedMs, babDurasiDetik]
  );
  // G11 (transisi → setClock → prepareThrough): label jam bab dipasang segera, sebelum dunia siap.
  const displayHhmm =
    view === "summary"
      ? TOUR_RINGKASAN.waktu
      : preparedTargetKey === targetKey
        ? formatHhmm(worldTime)
        : chapter.targetTime;
  const litModules = litModuleCount(currentBab, view === "summary");

  // Tanda ✓ pada laci: sesi dibaca setelah dipasang; bab dihitung "sudah tampil" begitu dunianya siap.
  useEffect(() => {
    setSeenBabs(readTourSession().seen);
  }, []);
  useEffect(() => {
    if (view !== "chapter" || preparing || preparedTargetKey !== targetKey) return;
    setSeenBabs((prev) =>
      prev.includes(currentBab) ? prev : [...prev, currentBab].sort((a, b) => a - b)
    );
    // Posisi & laju terakhir ikut disimpan (G13) agar "Kembali ke tur" (`?resume=1`) melanjutkan
    // bab yang sama pada laju yang sama.
    writeTourSession(withPosition(markSeen(readTourSession(), currentBab), currentBab, clockRate));
  }, [view, preparing, preparedTargetKey, targetKey, currentBab, clockRate]);

  // Trigger Narasi Suara & Subtitle sinkron saat bab/ringkasan siap
  const { speakSentences: narratorSpeakSentences, stop: narratorStop } = narrator;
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
    // Bab dan Ringkasan dibacakan dari kalimat body yang sudah terisi fakta (sama dengan kotak
    // narasi dan subtitel). Dibaca lewat ref: fakta yang diperbarui tidak mengulang bacaan di
    // tengah kalimat.
    narratorSpeakSentences(spokenSentencesRef.current, activeNarrationKey);
  }, [
    guardChecked,
    isBlockedByLiveMode,
    preparing,
    preparedTargetKey,
    targetKey,
    activeNarrationKey,
    blackout,
    takeover,
    narratorSpeakSentences,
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
    // Hanya bendera perilaku (e2e, rate, dwellMs, tourDegrade, static) yang dipertahankan;
    // play/autoplay/resume dibuang sehingga memuat ulang /tur/<n> kembali ke poster dingin.
    const query = preservedTourQuery(flags);
    const nextUrl = query ? `${basePath}?${query}` : basePath;
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [view, currentBab, flags, guardChecked, isBlockedByLiveMode]);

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
      setDoneStepKey("");

      const targetChapter = getTourChapter(nextBab) ?? TOUR_CHAPTERS[0]!;
      const targetTime = nextView === "summary" ? TOUR_RINGKASAN.waktu : targetChapter.targetTime;

      try {
        let doReset = forceReset;
        // `?resume=1` ("Kembali ke tur", G13): bila dunia sudah berada di jam bab ini, langkah dunia
        // tidak diulang (tanpa world/reset). Selain itu persiapan biasa. Hanya sekali per pemutar.
        if (doReset && resumePendingRef.current && nextView === "chapter") {
          // Penanda baru dilepas setelah persiapan SELESAI (di bawah): persiapan yang tersusul
          // persiapan lain tidak boleh menghabiskan kesempatan melewati reset.
          try {
            const stateRes = await fetch("/api/v1/world/state", { cache: "no-store" });
            if (stateRes.ok) {
              const st = (await stateRes.json()) as {
                seed?: number;
                currentTime?: string;
                eventCount?: number;
              };
              if (
                st.seed === TOUR_WORLD_SEED &&
                typeof st.currentTime === "string" &&
                (st.eventCount ?? 0) > 0 &&
                isoToHhmm(st.currentTime) === targetTime
              ) {
                doReset = false;
              }
            }
          } catch {
            // Galat jaringan: lanjut dengan persiapan penuh (reset + maju).
          }
        }
        if (doReset) {
          await apiFetchRef.current("/api/v1/world/reset", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ seed: TOUR_WORLD_SEED }),
          });
        }
        if (loadGenRef.current !== gen) return;

        const advRes = await apiFetchRef.current("/api/v1/world/advance", {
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

        const [factsRes, fpRes, auditRes, summaryRes] = await Promise.all([
          nextView === "chapter"
            ? fetch(`/api/v1/tour/facts/${nextBab}`, { cache: "no-store" })
            : fetch("/api/v1/tour/facts/20", { cache: "no-store" }),
          fetch("/api/v1/world/fingerprint", { cache: "no-store" }),
          fetch("/api/v1/world/audit?since=0", { cache: "no-store" }),
          nextView === "summary"
            ? fetch("/api/v1/tour/summary", { cache: "no-store" })
            : Promise.resolve(null),
        ]);

        if (loadGenRef.current !== gen) return;

        if (factsRes.ok) {
          const fBody = (await factsRes.json()) as ChapterFactsResult & { ok: boolean };
          if (fBody.ok) {
            setChapterFacts(fBody);
            setWorldTime(fBody.worldTime);
          }
        }

        if (summaryRes !== null && summaryRes.ok) {
          const sBody = (await summaryRes.json()) as TourSummaryApiResponse;
          if (sBody.ok) setSummaryData(sBody);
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
        resumePendingRef.current = false;
        setPreparedTargetKey(keyForTarget);
      } finally {
        if (loadGenRef.current === gen) {
          setPreparing(false);
        }
      }
    },
    []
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

  // Keadaan pemutar untuk metrik uji (G21).
  const metricsState: TourMetricsState =
    view === "summary"
      ? "summary"
      : preparing || preparedTargetKey !== targetKey
        ? "preparing"
        : takeover
          ? "takeover"
          : playing
            ? "playing"
            : "paused";
  const metricsStateRef = useRef<TourMetricsState>(metricsState);
  metricsStateRef.current = metricsState;

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.__MDIS_TOUR_METRICS__ = {
      fallbacks,
      completedSteps,
      currentBab,
      view,
      fingerprint,
      playing,
      layout,
      sheetSnap,
      // Pengambil hidup: selalu membaca registri saat ini (bukan salinan saat render).
      get playbackResources() {
        return playbackResourceCount();
      },
      get playbackKinds() {
        return playbackResourceKinds();
      },
      get state() {
        return metricsStateRef.current;
      },
      get doneLog() {
        return doneLogRef.current;
      },
      get fillsLog() {
        return fillsLogRef.current;
      },
      get fallbackLog() {
        return fallbackLogRef.current;
      },
      summary() {
        return {
          done: new Set(doneLogRef.current.map((entry) => entry.bab)).size,
          total: TOUR_TOTAL_BAB,
          fallbacks,
          completedSteps,
          fingerprint,
          state: metricsStateRef.current,
        };
      },
    };
  }, [fallbacks, completedSteps, currentBab, view, fingerprint, playing, layout, sheetSnap]);

  // Log "angka yang sungguh dibacakan" (G21): setiap placeholder narasi bab beserta teks
  // tampilnya, dicatat sekali per putaran bab begitu fakta bab itu siap.
  useEffect(() => {
    if (view !== "chapter" || preparing || preparedTargetKey !== targetKey) return;
    if (factsForChapter === null || fillsLoggedKeyRef.current === targetKey) return;
    fillsLoggedKeyRef.current = targetKey;
    const seen = new Set<string>();
    const texts = [chapter.narasi.body, ...chapter.narasi.happened, ...chapter.narasi.caps];
    for (const text of texts) {
      for (const key of placeholderKeys(text)) {
        if (seen.has(key)) continue;
        const value = factsForChapter[key];
        if (!isUsableFactValue(value)) continue;
        seen.add(key);
        fillsLogRef.current.push({ bab: chapter.bab, key, value: formatFactValue(key, value) });
      }
    }
  }, [view, preparing, preparedTargetKey, targetKey, factsForChapter, chapter]);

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
    doneLogRef.current = [];
    fillsLogRef.current = [];
    fallbackLogRef.current = [];
    targetFallbacksRef.current = new Map();
    setTimedOutStepKeys([]);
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
      // Kembali ke langkah sebelumnya: panggung memuat ulang, kunci selesai lama tidak boleh basi.
      setSettledStepKey("");
      setDoneStepKey("");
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

  // Mencatat fallback jujur (hitungan + rincian) untuk langkah `stepKey`.
  const noteFallbacks = useCallback(
    (stepKey: string, count: number, details: readonly string[] | undefined) => {
      if (count <= 0) return;
      const parsed = parseStepKey(stepKey);
      const bab = parsed?.bab ?? 0;
      if (parsed) {
        targetFallbacksRef.current.set(
          parsed.targetKey,
          (targetFallbacksRef.current.get(parsed.targetKey) ?? 0) + count
        );
      }
      setFallbacks((prev) => prev + count);
      const rincian = details && details.length > 0 ? details : [`${count} fallback`];
      for (const detail of rincian) fallbackLogRef.current.push({ bab, detail });
    },
    []
  );

  // Seluruh op langkah selesai. Bila ini langkah terakhir bab, bab dicatat selesai (doneLog).
  const finishStep = useCallback((stepKey: string) => {
    setDoneStepKey(stepKey);
    const parsed = parseStepKey(stepKey);
    if (!parsed) return;
    const total = getTourChapter(parsed.bab)?.steps.length ?? 1;
    if (parsed.step + 1 >= total) {
      doneLogRef.current.push({
        bab: parsed.bab,
        fallbacks: targetFallbacksRef.current.get(parsed.targetKey) ?? 0,
      });
    }
  }, []);

  const handleStepSettled = useCallback(
    (info: StageStepSettledInfo) => {
      noteFallbacks(info.stepKey, info.fallbackCount, info.fallbackLog);
      setCompletedSteps((prev) => prev + 1);
      setSettledStepKey(info.stepKey);
    },
    [noteFallbacks]
  );

  const handleStepDone = useCallback(
    (info: StageStepDoneInfo) => {
      noteFallbacks(info.stepKey, info.extraFallbackCount, info.extraFallbackLog);
      finishStep(info.stepKey);
    },
    [noteFallbacks, finishStep]
  );

  // Poster/simulasi HP tidak menjalankan skrip op: langkah selesai begitu "siap".
  const handleStaticStepSettled = useCallback(
    (info: StageStepSettledInfo) => {
      handleStepSettled(info);
      finishStep(info.stepKey);
      // Tanpa panggung yang menjalankan op `story`, benang cerita langsung ke simpul akhir bab.
      const parsed = parseStepKey(info.stepKey);
      const script = parsed ? getTourChapter(parsed.bab)?.script : undefined;
      const lastNode = script
        ? script.reduce((max, op) => (op.op === "story" ? Math.max(max, op.node) : max), 0)
        : 0;
      if (parsed && lastNode > 0) setStoryState({ targetKey: parsed.targetKey, node: lastNode });
    },
    [handleStepSettled, finishStep]
  );

  // Modul tak kunjung siap: 1 fallback jujur, lalu bab diputar sebagai poster terdegradasi (G19).
  const handleReadyTimeout = useCallback(
    (stepKey: string) => {
      noteFallbacks(stepKey, 1, ["modul tak siap (stage:ready) → poster"]);
      setTimedOutStepKeys((prev) => (prev.includes(stepKey) ? prev : [...prev, stepKey]));
    },
    [noteFallbacks]
  );

  const handleStageCaption = useCallback((stepKey: string, cap: number) => {
    setCaptionState({ stepKey, cap });
  }, []);

  const handleStageStory = useCallback((stepKey: string, node: number) => {
    const parsed = parseStepKey(stepKey);
    if (!parsed) return;
    setStoryState((prev) =>
      prev !== null && prev.targetKey === parsed.targetKey && prev.node >= node
        ? prev
        : { targetKey: parsed.targetKey, node }
    );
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

    const lastStep = stepIdx + 1 >= chapter.steps.length;
    const shouldWaitVoice =
      dwellOverrideMs === null && narrator.enabled && narrator.waitForNarration && lastStep;

    // Pacing skrip DSL (N19-4): bab berjalan sesuai `wait` skrip yang dilipat laju virtual, bukan
    // jeda tetap. Tunggu SELURUH op langkah selesai; mode uji cepat (`?dwellMs=`) dan layar tanpa
    // iframe (poster, simulasi HP) tetap memakai jeda lama.
    const scriptPaced = stageRunsOps && !fastMode;
    if (scriptPaced && doneStepKey !== activeStepKey) {
      return;
    }

    if (shouldWaitVoice && narrationFinishedKey !== targetKey) {
      return;
    }

    let baseMs: number;
    if (scriptPaced) {
      // Bab terakhir menutup sisa durasi bab (jam virtual), lalu jeda singkat sebelum pindah.
      const holdMs = shouldWaitVoice ? 650 : 400;
      const remainingMs = lastStep
        ? Math.max(0, babDurasiDetik * 1000 - chapterElapsedMs()) / Math.max(0.1, clockRate)
        : 0;
      baseMs = remainingMs + holdMs;
    } else {
      baseMs = shouldWaitVoice
        ? 650
        : dwellOverrideMs ?? (speed === 0.75 ? 6000 : speed === 1.5 ? 2200 : 4000);
    }
    const releaseTimer = registerPlaybackResource("autoplay-timer");
    const timer = setTimeout(() => {
      handleNext(true);
    }, baseMs);

    return () => {
      clearTimeout(timer);
      releaseTimer();
    };
  }, [
    playing,
    takeover,
    blackout,
    view,
    preparing,
    preparedTargetKey,
    targetKey,
    settledStepKey,
    doneStepKey,
    activeStepKey,
    speed,
    dwellOverrideMs,
    fastMode,
    stageRunsOps,
    babDurasiDetik,
    chapterElapsedMs,
    clockRate,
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

  const togglePlay = useCallback(() => {
    setTakeover(false);
    setPlaying((p) => {
      const next = !p;
      if (!next) {
        narratorStop();
      }
      return next;
    });
  }, [narratorStop]);

  const toggleTakeover = useCallback(() => {
    setTakeover((prev) => {
      const next = !prev;
      if (next) setPlaying(false);
      return next;
    });
  }, []);

  // Presenter (G15): `P`, tombol, dan `?present=1`. Masuk → Catatan di jendela kedua + layar penuh
  // (butuh gestur pengguna, jadi `?present=1` saja hanya mengubah tata letak); keluar → layar penuh
  // yang diminta presenter ditutup lagi. Catatan tetap tersinkron lewat BroadcastChannel.
  const togglePresenter = useCallback(() => {
    const next = !presenterRef.current;
    presenterRef.current = next;
    setPresenter(next);
    if (next) {
      openPresenterWindow();
      if (typeof document !== "undefined" && !document.fullscreenElement) {
        document.documentElement
          .requestFullscreen?.()
          .then(() => {
            presenterFullscreenRef.current = true;
            setIsFullscreen(true);
          })
          .catch(() => setIsFullscreen(false));
      }
    } else if (
      presenterFullscreenRef.current &&
      typeof document !== "undefined" &&
      document.fullscreenElement
    ) {
      presenterFullscreenRef.current = false;
      document
        .exitFullscreen?.()
        .then(() => setIsFullscreen(false))
        .catch(() => setIsFullscreen(false));
    }
  }, [openPresenterWindow]);

  // Sentuhan pengunjung di panggung (pointerdown tepercaya dari iframe) → jeda + chip "Lanjutkan tur".
  // Saat Ambil alih, interaksi memang diharapkan, jadi tidak ada chip.
  const handleStageInteract = useCallback(() => {
    if (!playing || takeover) return;
    narratorStop();
    setPlaying(false);
    setInteractPaused(true);
  }, [playing, takeover, narratorStop]);

  const handleContinueChip = useCallback(() => {
    setInteractPaused(false);
    setTakeover(false);
    setPlaying(true);
  }, []);

  // Kursor presenter: sembunyi setelah 2 dtk tanpa gerak/klik/tombol; muncul lagi saat ada aktivitas
  // (juga aktivitas di dalam iframe panggung lewat `stage:activity`).
  const cursorWakeRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!presenter || typeof window === "undefined") {
      cursorWakeRef.current = null;
      setCursorHidden(false);
      return;
    }
    let timer = window.setTimeout(() => setCursorHidden(true), PRESENTER_CURSOR_IDLE_MS);
    const wake = () => {
      setCursorHidden((hidden) => (hidden ? false : hidden));
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setCursorHidden(true), PRESENTER_CURSOR_IDLE_MS);
    };
    cursorWakeRef.current = wake;
    window.addEventListener("mousemove", wake, { passive: true });
    window.addEventListener("pointerdown", wake, { passive: true });
    window.addEventListener("keydown", wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      cursorWakeRef.current = null;
    };
  }, [presenter]);
  const handleStageActivity = useCallback(() => cursorWakeRef.current?.(), []);

  // Chip "Lanjutkan tur" hilang begitu tur memutar lagi atau berpindah bab/langkah.
  useEffect(() => {
    if (playing) setInteractPaused(false);
  }, [playing]);
  useEffect(() => {
    setInteractPaused(false);
  }, [targetKey]);

  // Daftar bab: laci dialog di desktop/tablet, posisi `full` bottom sheet di ponsel.
  const toggleChapterList = useCallback(() => {
    if (layout === "phone") {
      setSheetSnap((snap) => (snap === "full" ? "peek" : "full"));
    } else {
      setDrawerOpen((o) => !o);
    }
  }, [layout]);

  // Pintasan keyboard (G5): Spasi, ←/→, L, P, F, B, R, V, C, M, Esc. Keputusan boleh/tidaknya
  // (input, panggung, Ctrl/Alt/Meta, Spasi pada tombol, panah di radiogroup, laci terbuka) ada di
  // `resolveTourShortcut` yang diuji unit.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = resolveTourShortcut({
        key: e.key,
        code: e.code,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        target: describeShortcutTarget(e.target instanceof Element ? e.target : null),
        drawerOpen: drawerOpenRef.current,
      });
      if (action === null) return;

      switch (action) {
        case "togglePlay":
          e.preventDefault();
          togglePlay();
          break;
        case "prev":
          e.preventDefault();
          handlePrev();
          break;
        case "next":
          e.preventDefault();
          handleNext(false);
          break;
        case "voice":
          e.preventDefault();
          narrator.toggleEnabled();
          break;
        case "captions":
          e.preventDefault();
          narrator.toggleSubtitle();
          break;
        case "mobileSplit":
          e.preventDefault();
          if (layout !== "phone") toggleMobileSplit();
          break;
        case "toggleDrawer":
          e.preventDefault();
          toggleChapterList();
          break;
        case "presenter":
          e.preventDefault();
          togglePresenter();
          break;
        case "fullscreen":
          e.preventDefault();
          toggleFullscreen();
          break;
        case "blackout":
          e.preventDefault();
          setBlackout((b) => !b);
          break;
        case "replay":
          e.preventDefault();
          handleReplayCurrent();
          break;
        case "escape":
          setBlackout(false);
          setDrawerOpen(false);
          setAuditOpen(false);
          setSheetSnap((snap) => snapAfterEscape(snap));
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    layout,
    togglePlay,
    handlePrev,
    handleNext,
    toggleMobileSplit,
    toggleChapterList,
    togglePresenter,
    toggleFullscreen,
    handleReplayCurrent,
    narrator.toggleEnabled,
    narrator.toggleSubtitle,
  ]);

  // Posisi bottom sheet (G4): memutar → `peek` (panggung penuh); jeda → `half`; ambil alih → `peek`.
  useEffect(() => {
    setSheetSnap(takeover ? "peek" : defaultSnapForPlaying(playing));
  }, [playing, takeover]);

  // Jeda otomatis saat tab tersembunyi (G10). Pendengar hanya hidup selama memutar dan
  // terdaftar di registri sumber daya putar agar "jeda ⇒ 0 pendengar tur" dapat dibuktikan.
  useEffect(() => {
    if (!playing || typeof document === "undefined") return;
    const release = registerPlaybackResource("visibility-pause");
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        narratorStop();
        setPlaying(false);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      release();
    };
  }, [playing, narratorStop]);

  // Pengumuman perubahan bab untuk pembaca layar (G9): judul + kalimat pertama, sekali per bab.
  useEffect(() => {
    const kalimatPertama = activeNarrationScript.sentences[0] ?? "";
    const judul = progressValueText({ view, bab: view === "summary" ? TOUR_TOTAL_BAB : currentBab });
    setChapterAnnouncement(kalimatPertama ? `${judul}. ${kalimatPertama}` : judul);
  }, [targetKey, view, currentBab, activeNarrationScript]);

  // Takarir untuk pembaca layar: paling banyak satu per 5 detik, dan hanya saat suara narator mati
  // (bila suara menyala, kalimat yang sama sudah dibacakan oleh narator).
  const currentCaption = narrator.currentSentence;
  useEffect(() => {
    if (!currentCaption || narrator.enabled) return;
    const sejak = performance.now() - lastCaptionAtRef.current;
    const umumkan = () => {
      lastCaptionAtRef.current = performance.now();
      setCaptionAnnouncement(currentCaption);
    };
    if (sejak >= 5000) {
      umumkan();
      return;
    }
    const timer = window.setTimeout(umumkan, 5000 - sejak);
    return () => window.clearTimeout(timer);
  }, [currentCaption, narrator.enabled]);

  // Suara tak tersedia (tanpa speechSynthesis/voice id-ID) → narasi tetap berjalan sebagai teks (G14).
  const voiceTextOnly =
    narrator.enabled &&
    narrator.activeKey !== null &&
    (!narrator.speechSupported || narrator.usingFallbackTimer);

  // Memilih bab dari daftar sheet ponsel: fokus kembali ke pegangan karena daftar menutup.
  const focusSheetHandle = useCallback(() => {
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('[data-testid="tour-sheet-handle"]')?.focus();
    });
  }, []);

  // Lompat ke bab dengan berhenti memutar (laci, segmen, konstelasi, daftar sheet).
  const pickBab = useCallback(
    (bab: number) => {
      goToChapter(bab, { keepPlaying: false });
    },
    [goToChapter]
  );

  // Kalimat narasi yang tampil; kalimat berplaceholder yang faktanya belum siap ditahan (bukan 0/NaN).
  const narrativeLines = narasiTerisi.waiting ? [] : narasiTerisi.sentences;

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

  // 2–3 angka bab untuk kartu poster terdegradasi (dari selector fakta yang sama dengan KPI mini).
  const degradedPills = useMemo(
    () =>
      visibleFactPills
        .slice(0, 3)
        .map((pill) => ({ key: pill.key, label: pill.label, display: pill.display })),
    [visibleFactPills]
  );

  const activeRoleInfo = ROLE_MAP[activeStep.roleId];
  const secondaryRoleInfo = chapter.secondaryRoleId
    ? ROLE_MAP[chapter.secondaryRoleId]
    : null;

  if (isBlockedByLiveMode) {
    return <TourLiveGuard onActivate={activateSimulation} />;
  }

  // ---- Potongan JSX bersama: ketiga tata letak (desktop/tablet/ponsel) memakai isi yang sama ----

  // Hamparan panggung (N19-4, G17): chip benang cerita pada bab yang memuat op `story`, dan
  // linimasa Jejak Data pada bab penutup rantai (simpul tertinggi = JEJAK_TOTAL, bab 19).
  const storyOverlay =
    view === "chapter" && storyMaxNode > 0 && storyNode > 0 ? (
      <>
        {storyName !== null && (
          <div
            data-testid="tour-story-chip"
            data-story-node={storyNode}
            className="pointer-events-none absolute right-3 top-3 z-30 max-w-[60%] truncate rounded-full border border-cyan-400/50 bg-slate-950/90 px-3 py-1 text-[11px] font-bold text-cyan-100 shadow-lg max-sm:right-2 max-sm:top-2 max-sm:max-w-[75%] max-sm:text-[10.5px]"
          >
            Jejak laporan {storyName} · simpul {storyNode}/{JEJAK_TOTAL}
          </div>
        )}
        {storyMaxNode >= JEJAK_TOTAL && (
          <JejakData
            reached={storyNode}
            storyName={storyName}
            className="absolute bottom-3 right-3 top-12 z-30 w-[46%] max-w-[380px] max-sm:inset-x-2 max-sm:bottom-2 max-sm:top-auto max-sm:max-h-[70%] max-sm:w-auto max-sm:max-w-none"
          />
        )}
      </>
    ) : null;

  // Chip "Lanjutkan tur" (G13): muncul setelah sentuhan pengunjung di panggung menjeda tur.
  const showContinueChip = interactPaused && !playing && !takeover && view === "chapter";
  const stageOverlay = (
    <>
      {storyOverlay}
      {showContinueChip && (
        <button
          type="button"
          data-testid="tour-continue-chip"
          onClick={handleContinueChip}
          className="absolute left-3 top-3 z-40 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-emerald-400 px-4 text-xs font-extrabold text-slate-950 shadow-xl hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white max-sm:left-2 max-sm:top-2"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          Lanjutkan tur
        </button>
      )}
    </>
  );

  // Isi panel panggung: Ringkasan, penyelarasan dunia, poster terdegradasi, atau Stage iframe.
  const stageContent =
    view === "summary" ? (
      preparing || preparedTargetKey !== targetKey ? (
        <div className="flex h-full flex-col items-center justify-center rounded-xl border border-slate-700/80 bg-[#0B1222] p-6 text-xs text-slate-300">
          <Loader2 className="mb-2 h-6 w-6 animate-spin text-emerald-400" />
          Menyiapkan Ringkasan Akhir Hari ({TOUR_RINGKASAN.waktu} WIB)...
        </div>
      ) : (
        <Summary
          summary={summaryData}
          onRestartTour={handleRestartFromBeginning}
          onJumpToChapter={pickBab}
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
        <div className="text-sm font-extrabold text-white">{chapter.title}</div>
        <div className="text-[11px] text-slate-400">
          Menyelaraskan dunia simulasi ke pukul {chapter.targetTime} WIB...
        </div>
      </div>
    ) : degradeModulId !== null || timedOutHere ? (
      <DegradedStage
        bab={chapter.bab}
        babTitle={chapter.title}
        babTime={chapter.targetTime}
        modulId={degradeModulId ?? chapter.moduleIds.find(isTourModulId) ?? "peta"}
        step={activeStep}
        stepKey={activeStepKey}
        pills={degradedPills}
        forced={degradeModulId !== null}
        onStepSettled={handleStaticStepSettled}
      />
    ) : (
      <Stage
        step={activeStep}
        stepKey={activeStepKey}
        chapterNumber={chapter.bab}
        chapterTitle={chapter.title}
        chapterTime={chapter.targetTime}
        nextStepRoute={nextStepRoute}
        takeover={takeover}
        onToggleTakeover={toggleTakeover}
        onStepSettled={handleStepSettled}
        onStepDone={handleStepDone}
        onCaption={handleStageCaption}
        onStory={handleStageStory}
        onReadyTimeout={handleReadyTimeout}
        onStageInteract={handleStageInteract}
        onStageActivity={handleStageActivity}
        cursorHidden={presenter && cursorHidden}
        paused={stagePaused}
        rate={clockRate}
        fast={fastMode}
        caption={stageCaption}
        overlay={stageOverlay}
        readyTimeoutMs={readyTimeoutMs}
      />
    );

  // Kartu "Yang terjadi": 2–3 butir `happened[]` dari narasi bab (butir berfakta yang belum siap
  // ditahan). `allLit` melewati animasi menyala bertahap.
  const happenedPalette = [
    {
      activeClass: "border-amber-400/60 bg-amber-400/15 text-amber-100",
      numClass: "bg-amber-400 text-slate-950",
    },
    {
      activeClass: "border-cyan-400/60 bg-cyan-500/15 text-cyan-100",
      numClass: "bg-cyan-400 text-slate-950",
    },
    {
      activeClass: "border-emerald-400/60 bg-emerald-500/15 text-emerald-100",
      numClass: "bg-emerald-400 text-slate-950",
    },
  ] as const;
  const renderCauseRows = (allLit: boolean) => (
    <ol data-testid="tour-happened-list" className="space-y-1 text-[10.5px]">
      {narasiTerisi.happened.map((text, index) => {
        const palette = happenedPalette[index % happenedPalette.length]!;
        const lit = allLit || causeStepPhase >= index + 1;
        return (
          <li
            key={`${chapter.bab}-${index}`}
            className={`flex items-start gap-2 rounded-lg border px-2 py-1 transition-all duration-300 ${
              lit ? palette.activeClass : "border-slate-800 bg-slate-900/50 text-slate-400"
            }`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[9.5px] font-black ${
                lit ? palette.numClass : "bg-slate-800 text-slate-400"
              }`}
            >
              {index + 1}
            </span>
            <span className="min-w-0 leading-snug">{text}</span>
          </li>
        );
      })}
    </ol>
  );

  // Narasi ringkas (100% dari facts.ts); placeholder belum tersedia tidak pernah tampil sebagai 0/NaN.
  const narrativeBody = preparing ? (
    <div className="flex items-center gap-2 text-slate-400">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" aria-hidden="true" />
      Menyiapkan fakta dunia pukul {view === "summary" ? TOUR_RINGKASAN.waktu : chapter.targetTime} WIB...
    </div>
  ) : narrativeLines.length > 0 ? (
    narrativeLines.map((line, i) => <p key={i}>{line}</p>)
  ) : (
    <p className="text-slate-400">
      Menunggu fakta dunia simulasi tersedia untuk {view === "summary" ? "ringkasan ini" : "bab ini"}.
    </p>
  );

  // KPI mini 2×2 (AnimatedCounter sinkron facts.ts).
  const factPillsNode =
    visibleFactPills.length > 0 ? (
      <div data-testid="tour-facts-pills" className="shrink-0 grid grid-cols-2 gap-1.5">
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
                    pill.format === "idr" || pill.key.toLowerCase().includes("cashidr")
                      ? "Rp "
                      : ""
                  }
                  suffix={pill.format === "pct" ? "%" : pill.suffix}
                  decimals={Number.isInteger(pill.numericVal) ? 0 : 2}
                />
              ) : (
                pill.display
              )}
            </div>
          </div>
        ))}
      </div>
    ) : null;

  // Jejak horizontal jam dunia + kecepatan di panel kiri desktop (G5/G7).
  const clockSpeedRow = (
    <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-slate-700/80 bg-[#0B1222]/95 px-2.5 py-1.5">
      <BigClock hhmm={displayHhmm} />
      <SpeedGroup value={speed} onChange={setSpeed} />
    </div>
  );

  // Tombol ⏯ (header desktop = teks, peek ponsel = ikon): di Ringkasan memutar ulang dari Bab 1.
  const handlePlayPausePress = () => {
    if (view === "summary") {
      setTakeover(false);
      handleRestartFromBeginning();
    } else {
      togglePlay();
    }
  };

  const takeoverLabel = takeover ? "Lanjutkan Tur" : "Ambil Alih Layar";
  const sheetTitle = view === "summary" ? TOUR_RINGKASAN.judul : chapter.title;
  const stageRegionPaddingStyle = { bottom: SHEET_PEEK_PX } as const;

  return (
    <div
      data-testid="tour-player-root"
      data-layout={layout}
      data-state={metricsState}
      data-presenter={presenter ? "1" : "0"}
      data-cursor-hidden={presenter && cursorHidden ? "1" : "0"}
      className="mdis-command-bg relative flex h-screen w-screen flex-col overflow-hidden"
      style={{ height: "100dvh" }}
    >
      {/* Tautan lompat ke kontrol tur (G5) — hanya tampak saat berfokus */}
      <a
        href="#tour-controls"
        data-testid="tour-skip-link"
        onClick={(event) => {
          event.preventDefault();
          const target = document.getElementById("tour-controls");
          const pertama = target?.querySelector<HTMLElement>("button:not([disabled]), a[href]");
          (pertama ?? target)?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-emerald-400 focus:px-3 focus:py-2 focus:text-sm focus:font-bold focus:text-slate-950"
      >
        Ke kontrol tur
      </a>

      {/* Wilayah pengumuman pembaca layar (G9): judul + kalimat pertama saat bab berganti; takarir ≤ 1 per 5 detik */}
      <div
        data-testid="tour-live-chapter"
        className="sr-only"
        aria-live="polite"
        aria-atomic="true"
      >
        {chapterAnnouncement}
      </div>
      <div
        data-testid="tour-live-caption"
        className="sr-only"
        aria-live="polite"
        aria-atomic="true"
      >
        {captionAnnouncement}
      </div>
      <div
        data-testid="tour-voice-note"
        className="sr-only"
        aria-live="polite"
        aria-atomic="true"
      >
        {voiceTextOnly ? NARASI_TEKS_AKTIF : ""}
      </div>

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

      {/* Laci Bab (dialog modal 20 bab + Ringkasan, tombol L) — komponen bersama dengan Pembuka/Poster */}
      <ChapterDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onPickBab={(bab) => {
          goToChapter(bab, { keepPlaying: false });
          setDrawerOpen(false);
        }}
        onPickRingkasan={() => {
          goToSummary(false);
          setDrawerOpen(false);
        }}
        currentBab={view === "chapter" ? currentBab : null}
        ringkasanActive={view === "summary"}
        seen={seenBabs}
        restoreFocusRef={drawerToggleRef}
      />

      {/* TOP BAR PONSEL (≤ 639 px, G4): hanya Peta, penanda bab/jam, suara, dan takarir — kontrol utama di bottom sheet */}
      {layout === "phone" ? (
        <header
          data-testid="tour-top-bar"
          className="flex h-12 shrink-0 items-center gap-1.5 border-b border-slate-800/90 bg-[#060A13]/95 px-2 backdrop-blur-md"
        >
          <Link
            href="/?mode=simulation"
            data-testid="tour-exit-to-map"
            aria-label="Keluar ke Peta"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-amber-400/50 bg-amber-400/15 text-amber-200 hover:bg-amber-400 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-300"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
          <span
            data-testid="tour-chapter-indicator"
            className="shrink-0 rounded-md bg-gradient-to-r from-[#10B981] to-[#06B6D4] px-2 py-0.5 font-mono text-[10.5px] font-black text-slate-950"
          >
            {view === "summary" ? "RINGKASAN" : `BAB ${chapter.bab} / 20`}
          </span>
          <span
            data-testid="tour-world-clock"
            className="shrink-0 rounded border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200"
          >
            {displayHhmm} WIB
          </span>
          <h1 data-testid="tour-chapter-title" className="sr-only">
            {sheetTitle}
          </h1>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-testid="tour-voice-toggle"
              aria-pressed={narrator.enabled}
              aria-label={narrator.enabled ? "Bisukan suara narator" : "Nyalakan suara narator"}
              onClick={() => narrator.toggleEnabled()}
              className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-300 ${
                narrator.enabled
                  ? "border-cyan-400 bg-cyan-400 text-slate-950"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {narrator.enabled ? (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              data-testid="tour-subtitle-toggle"
              aria-pressed={narrator.subtitleVisible}
              aria-label={narrator.subtitleVisible ? "Sembunyikan takarir" : "Tampilkan takarir"}
              onClick={() => narrator.toggleSubtitle()}
              className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-300 ${
                narrator.subtitleVisible
                  ? "border-amber-400 bg-amber-400 text-slate-950"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              <Captions className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>
      ) : (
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
            {displayHhmm} WIB
          </span>
          <span className="hidden 2xl:inline-flex shrink-0 items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300">
            <UserCheck className="h-3 w-3 text-emerald-400" aria-hidden="true" />
            {activeRoleInfo.jabatan}
            {secondaryRoleInfo ? ` → ${secondaryRoleInfo.jabatan.split(" ")[0]}` : ""}
          </span>
        </div>

        {/* Tengah: Progres 20 segmen — bilah role=progressbar (isian mengikuti jam virtual bab) + 20 tombol lompat bab */}
        <div className="hidden md:flex flex-1 max-w-[220px] xl:max-w-[280px] 2xl:max-w-[340px] items-center px-1">
          <ChapterProgress
            className="w-full"
            current={currentBab}
            view={view}
            interactive
            onSelect={pickBab}
            running={clockRunning}
            getFraction={getChapterFraction}
            resetKey={targetKey}
          />
        </div>

        {/* Kanan: Kontrol Pemutar Ringkas */}
        <div
          id="tour-controls"
          tabIndex={-1}
          className="flex shrink-0 items-center gap-1 text-[11px] outline-none"
        >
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

            <input
              type="range"
              data-testid="tour-voice-volume"
              aria-label="Volume suara narator"
              title="Volume suara narator"
              min={0}
              max={100}
              step={5}
              value={Math.round(narrator.volume * 100)}
              onChange={(e) => narrator.setVolume(Number(e.target.value) / 100)}
              className="hidden h-1.5 w-14 cursor-pointer accent-cyan-400 xl:block"
            />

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

            {narrator.voices.length > 0 ? (
              <select
                data-testid="tour-voice-select"
                aria-label="Pilih suara narator"
                title="Pilih suara narator (Otomatis = suara paling alami yang tersedia)"
                value={narrator.preferredVoice ?? ""}
                onChange={(e) => narrator.setVoice(e.target.value === "" ? null : e.target.value)}
                className="hidden lg:block max-w-[9.5rem] truncate rounded bg-slate-950/90 px-1 py-0.5 font-mono text-[10px] font-bold text-cyan-200 border border-slate-700 focus:outline-none focus:border-cyan-400"
              >
                <option value="">Suara: otomatis</option>
                {narrator.voices.map((name) => (
                  <option key={name} value={name}>
                    {name.replace(/^Microsoft\s+/i, "").replace(/\s+-\s+.*$/, "")}
                  </option>
                ))}
              </select>
            ) : null}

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
              aria-label="CC Subtitel"
              title="Tampilkan / Sembunyikan Subtitel Sinkron (C)"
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
            aria-pressed={presenter}
            onClick={togglePresenter}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-bold transition ${
              presenter
                ? "border-emerald-300 bg-emerald-400 text-slate-950"
                : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/25"
            }`}
            title="Mode Presenter: layar penuh + Catatan di jendela kedua (P)"
          >
            <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">P</span>
          </button>

          <button
            ref={drawerToggleRef}
            type="button"
            data-testid="tour-drawer-toggle"
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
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
      )}

      {/* MAIN STAGE PRESISI (flex-1 min-h-0, 100% Zero Page Scroll) */}
      <main className="relative flex-1 min-h-0 overflow-hidden">
        {layout === "phone" ? (
          /* PONSEL (≤ 639 px): panggung penuh di atas bottom sheet 3 posisi (peek/half/full) */
          <div
            data-testid="tour-player-grid"
            className="relative h-full min-h-0 w-full overflow-hidden"
          >
            {/* Panggung menyisakan tinggi peek sehingga toast/Ambil Alih tidak pernah tertutup sheet */}
            <section
              data-tour-stage
              data-testid="tour-phone-stage"
              className="absolute inset-x-0 top-0 overflow-hidden p-1.5"
              style={stageRegionPaddingStyle}
            >
              {stageContent}
            </section>

            <BottomSheet
              id="tour-controls"
              snap={sheetSnap}
              onSnapChange={setSheetSnap}
              peek={
                <>
                  <SheetPeekRow
                    view={view}
                    bab={currentBab}
                    hhmm={displayHhmm}
                    title={sheetTitle}
                    playing={playing}
                    litCount={litModules}
                    canNext={view !== "summary"}
                    onTogglePlay={handlePlayPausePress}
                    onNext={() => handleNext(false)}
                    onOpenList={() => setSheetSnap("full")}
                  />
                  <ChapterProgress
                    className="mt-1.5"
                    current={currentBab}
                    view={view}
                    interactive={false}
                    running={clockRunning}
                    getFraction={getChapterFraction}
                    resetKey={targetKey}
                  />
                  <span data-testid="tour-constellation-sr" className="sr-only">
                    {constellationAnnouncement(litModules)}
                  </span>
                </>
              }
              half={
                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      data-testid="tour-prev-btn"
                      onClick={handlePrev}
                      disabled={view === "chapter" && currentBab === 1 && stepIdx === 0}
                      aria-label="Bab sebelumnya"
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800 disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-300"
                    >
                      <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <SpeedGroup value={speed} onChange={setSpeed} touch />
                    <button
                      type="button"
                      data-testid="tour-replay-btn"
                      onClick={handleReplayCurrent}
                      aria-label="Ulangi bab saat ini"
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-300"
                    >
                      <RotateCcw className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex min-h-11 items-center gap-2 text-[11px] text-slate-300">
                    <label htmlFor="tour-voice-volume-phone" className="shrink-0 font-semibold">
                      Volume
                    </label>
                    <input
                      id="tour-voice-volume-phone"
                      type="range"
                      data-testid="tour-voice-volume"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(narrator.volume * 100)}
                      onChange={(e) => narrator.setVolume(Number(e.target.value) / 100)}
                      className="h-11 min-w-0 flex-1 cursor-pointer accent-cyan-400"
                    />
                    {voiceTextOnly && (
                      <span
                        data-testid="tour-voice-text-only-sheet"
                        className="shrink-0 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200"
                      >
                        {NARASI_TEKS_AKTIF}
                      </span>
                    )}
                  </div>

                  {view === "chapter" && (
                    <section
                      data-testid="tour-cause-effect-card"
                      aria-label="Yang terjadi"
                      className="rounded-xl border border-slate-700/80 bg-[#0D1526]/95 p-2.5"
                    >
                      <h2 className="mb-1.5 flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                        <span>Yang terjadi</span>
                        <span className="rounded bg-amber-400/20 px-1.5 text-[9px] text-amber-200">
                          {activeRoleInfo.jabatan}
                        </span>
                      </h2>
                      {renderCauseRows(true)}
                    </section>
                  )}

                  <div
                    data-testid="tour-narrative-box"
                    className="space-y-1.5 text-[12.5px] leading-snug text-slate-200"
                  >
                    {narrativeBody}
                  </div>

                  {view === "chapter" && factPillsNode}

                  <button
                    type="button"
                    data-testid="tour-sheet-takeover-btn"
                    onClick={toggleTakeover}
                    disabled={view === "summary"}
                    className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-3 text-xs font-extrabold text-slate-950 disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-300 ${
                      takeover ? "bg-emerald-500 hover:bg-emerald-400" : "bg-amber-400 hover:bg-amber-300"
                    }`}
                  >
                    {takeover ? (
                      <Play className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Hand className="h-4 w-4" aria-hidden="true" />
                    )}
                    {takeoverLabel}
                  </button>

                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-300">
                    <span
                      data-testid="tour-fallbacks-badge"
                      className={`inline-flex shrink-0 items-center rounded border px-1.5 py-1 font-mono font-bold ${
                        fallbacks === 0
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "border-rose-500/50 bg-rose-500/20 text-rose-200"
                      }`}
                    >
                      fb:
                      <span data-testid="tour-fallbacks-count" className="ml-0.5">
                        {fallbacks}
                      </span>
                    </span>
                    <code
                      data-testid="tour-fingerprint"
                      title={fingerprint}
                      className="min-w-0 flex-1 truncate font-mono text-[9.5px] text-slate-400"
                    >
                      {fingerprint}
                    </code>
                    <button
                      type="button"
                      data-testid="tour-restart-btn"
                      onClick={handleRestartFromBeginning}
                      className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-3 font-semibold text-slate-100 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-300"
                    >
                      {view === "summary" ? "Putar ulang Bab 1" : "Awal"}
                    </button>
                  </div>
                </div>
              }
              full={
                <div className="pt-1">
                  <h2 className="mb-2 text-xs font-bold text-white">
                    Pilih bab — {TOUR_JUDUL_UTAMA}
                  </h2>
                  <ChapterList
                    onPickBab={(bab) => {
                      pickBab(bab);
                      setSheetSnap("half");
                      focusSheetHandle();
                    }}
                    onPickRingkasan={() => {
                      goToSummary(false);
                      setSheetSnap("half");
                      focusSheetHandle();
                    }}
                    currentBab={view === "chapter" ? currentBab : null}
                    ringkasanActive={view === "summary"}
                    seen={seenBabs}
                  />
                </div>
              }
            />
          </div>
        ) : isMobileSplitActive ? (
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
                onStepSettled={handleStaticStepSettled}
                voiceEnabled={narrator.enabled}
                onSpeakStageNarration={(txt) => narrator.speakText(txt, "custom")}
                tourHeaderSlot={
                  <div className="shrink-0 rounded-xl border border-slate-700/80 bg-[#0B1222]/95 px-2.5 py-1.5 space-y-1 text-[10px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-300">
                        Yang terjadi · Bab {chapter.bab}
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
                      <span className="truncate">{narasiTerisi.happened[0] ?? ""}</span>
                      {narasiTerisi.happened.length > 1 && (
                        <>
                          <ArrowRight className="h-2.5 w-2.5 shrink-0 text-cyan-400" />
                          <span className="text-emerald-300 font-bold">
                            {narasiTerisi.happened.length}.
                          </span>
                          <span className="truncate">
                            {narasiTerisi.happened[narasiTerisi.happened.length - 1]}
                          </span>
                        </>
                      )}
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
        ) : layout === "tablet" ? (
          /* TABLET (640–1023 px): strip narasi di atas + `<details>` "Yang terjadi", panggung penuh di bawah */
          <div
            data-testid="tour-player-grid"
            className="flex h-full min-h-0 flex-col gap-2 overflow-hidden p-2"
          >
            <section
              data-testid="tour-tablet-strip"
              className="shrink-0 space-y-2 rounded-xl border border-slate-700/80 bg-[#0B1222]/95 p-2.5"
            >
              <div className="flex items-center justify-between gap-3">
                <BigClock hhmm={displayHhmm} />
                <SpeedGroup value={speed} onChange={setSpeed} />
              </div>
              <div
                data-testid="tour-narrative-box"
                className="max-h-24 space-y-1.5 overflow-y-auto text-[12px] leading-snug text-slate-200"
              >
                {narrativeBody}
              </div>
              {view === "chapter" && (
                <details
                  data-testid="tour-happened-details"
                  className="rounded-lg border border-slate-700/70 bg-slate-900/60"
                >
                  <summary className="flex min-h-11 cursor-pointer items-center px-2.5 text-[11px] font-bold text-cyan-300 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-300">
                    Yang terjadi
                  </summary>
                  <div data-testid="tour-cause-effect-card" className="px-2.5 pb-2">
                    {renderCauseRows(true)}
                  </div>
                </details>
              )}
            </section>
            <section data-tour-stage className="min-h-0 flex-1 overflow-hidden">
              {stageContent}
            </section>
          </div>
        ) : (
          /* DESKTOP (≥ 1024 px): narasi ±38% kiri / panggung ±62% kanan (presenter: ±30% / ±70%) */
          <div
            data-testid="tour-player-grid"
            className={`grid h-full min-h-0 grid-cols-1 gap-2.5 overflow-hidden p-2.5 ${
              presenter ? "lg:grid-cols-[30%_70%]" : "lg:grid-cols-[38%_62%]"
            }`}
          >
            {/* PANEL KIRI (38%, presenter 30%): Jam Besar + Kecepatan, Cause-Effect 3 Langkah, Narasi Compact, KPI 2x2, & Sidik Jejak */}
            <aside className="flex h-full min-h-0 flex-col justify-between gap-2 overflow-hidden">
              {clockSpeedRow}
              <div className="flex flex-1 min-h-0 flex-col gap-2 overflow-hidden">
                {view === "summary" ? (
                  <section className="mdis-glass-card space-y-2.5 overflow-y-auto rounded-xl p-3.5">
                    <span className="inline-block rounded border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      {TOUR_RINGKASAN.waktu} WIB · RINGKASAN
                    </span>
                    <h2 className="text-base font-extrabold text-white">{TOUR_RINGKASAN.judul}</h2>
                    <div
                      data-testid="tour-narrative-box"
                      className="space-y-1.5 text-xs leading-relaxed text-slate-300"
                    >
                      {narrativeBody}
                    </div>
                    {renderCauseRows(true)}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        data-testid="tour-restart-btn"
                        onClick={handleRestartFromBeginning}
                        className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-[#34D399]"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        Putar Ulang Bab 1
                      </button>
                    </div>
                  </section>
                ) : (
                  <>
                    {/* 1. Kartu "Yang terjadi" (2–3 butir narasi bab, menyala bertahap) */}
                    <section
                      key={`ce-${chapter.bab}`}
                      data-testid="tour-cause-effect-card"
                      className="shrink-0 rounded-xl border border-slate-700/80 bg-[#0D1526]/95 p-2.5 space-y-1.5 transition-all duration-300 ease-out animate-mdis-fade-up"
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                        <span className="text-cyan-300">Yang terjadi · Bab {chapter.bab}</span>
                        <span className="rounded bg-amber-400/20 px-1.5 py-0.2 text-[9px] text-amber-200">
                          {activeRoleInfo.jabatan}
                        </span>
                      </div>

                      {renderCauseRows(false)}
                    </section>

                    {/* 2. Ringkasan Narasi Compact (100% dari facts.ts) */}
                    <section className="flex-1 min-h-0 flex flex-col justify-between rounded-xl border border-slate-700/80 bg-[#0B1222]/95 p-2.5 gap-2 overflow-hidden">
                      <div
                        data-testid="tour-narrative-box"
                        className="flex-1 min-h-0 overflow-y-auto space-y-1.5 text-[11.5px] leading-snug text-slate-200 pr-0.5"
                      >
                        {narrativeBody}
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
                    {factPillsNode}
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
            <section data-tour-stage className="h-full min-h-0 overflow-hidden">
              {stageContent}
            </section>
          </div>
        )}
        {/* Bilah Subtitle Sinkron (Caption Bar — Glassmorphism Overlay di atas Bottom Dock, tidak menambah tinggi halaman) */}
        {narrator.subtitleVisible && (
          <div
            data-testid="tour-subtitle-bar"
            data-narration-bab={String(activeNarrationKey)}
            className={`pointer-events-none absolute z-25 left-3 right-3 ${
              layout === "phone" ? "" : "bottom-2"
            } ${
              layout !== "desktop"
                ? ""
                : isMobileSplitActive
                  ? "lg:left-[calc(38%+12px)]"
                  : "lg:left-[calc(38%+14px)]"
            }`}
            style={layout === "phone" ? { bottom: SHEET_PEEK_PX + 8 } : undefined}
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
                {voiceTextOnly && (
                  <span
                    data-testid="tour-voice-text-only"
                    className="hidden shrink-0 rounded bg-amber-400/20 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-200 sm:inline-flex"
                  >
                    {NARASI_TEKS_AKTIF}
                  </span>
                )}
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
                  className="hidden rounded p-0.5 text-slate-400 transition hover:bg-slate-800 hover:text-white sm:inline-flex"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* BOTTOM DOCK PRESISI (h-10 / 40px): Konstelasi 14 Modul + Shortcut Keyboard — di ponsel diganti chip pada bottom sheet */}
      {layout !== "phone" && (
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
      )}
    </div>
  );
}
