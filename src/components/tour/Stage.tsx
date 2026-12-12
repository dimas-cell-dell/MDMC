"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  Hand,
  Loader2,
  Play,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { ROLE_MAP } from "@/lib/auth/roles";
import type {
  IframeToStageMessage,
  SpotlightRect,
  StageToIframeMessage,
  TourStageStep,
} from "@/lib/tour/chapters";
import { PausableSleeper, runOps, type OpHost } from "@/lib/tour/opRunner";
import { registerPlaybackResource } from "@/lib/tour/playbackRegistry";
import { buildHandoffHref, focusIdFromSelector } from "@/lib/tour/handoff";
import type { TourOp } from "@/lib/tour/types";
import { Spotlight } from "./Spotlight";
import { shouldShowStageCurtain } from "@/lib/tour/volunteerFlow";

/** Batas menunggu `stage:ready` sebelum modul dianggap tidak siap (G19: jatuh ke poster). */
export const STAGE_READY_TIMEOUT_MS = 30_000;

export interface StageStepSettledInfo {
  ok: boolean;
  fallbackCount: number;
  selector: string;
  stepKey: string;
  /** Rincian fallback sampai momen "settled" (sorotan pertama), untuk metrik uji. */
  fallbackLog?: string[];
}

export interface StageStepDoneInfo {
  stepKey: string;
  /** Fallback TAMBAHAN yang terjadi setelah momen "settled" (op lanjutan halaman ini). */
  extraFallbackCount: number;
  extraFallbackLog: string[];
}

export interface StageProps {
  step: TourStageStep;
  stepKey: string;
  takeover: boolean;
  onToggleTakeover: () => void;
  onStepSettled: (info: StageStepSettledInfo) => void;
  /** Terpicu sekali setelah SELURUH op halaman ini selesai (tidak dibatalkan). */
  onStepDone?: (info: StageStepDoneInfo) => void;
  /** Op `caption`: indeks caption bab yang kini tampil. */
  onCaption?: (stepKey: string, cap: number) => void;
  /** Op `story`: benang cerita mencapai simpul `node` (Jejak Data). */
  onStory?: (stepKey: string, node: number) => void;
  /** Modul tak kunjung siap dalam `readyTimeoutMs`. */
  onReadyTimeout?: (stepKey: string) => void;
  /** Sentuhan pengunjung (pointerdown tepercaya) di dalam iframe: pemutar menjeda tur (G13). */
  onStageInteract?: () => void;
  /** Aktivitas pointer di dalam iframe: kursor presenter muncul lagi (G15). */
  onStageActivity?: () => void;
  /** Presenter: kursor di dalam iframe disembunyikan (G15). */
  cursorHidden?: boolean;
  /** Jeda: pewaktu `wait` membeku (tidak ada pewaktu aktif). */
  paused?: boolean;
  /** Laju virtual 0,75–16 yang melipat `wait`. */
  rate?: number;
  /** Mode uji cepat (`?dwellMs=`): lewati `wait` dan fokus setelah yang pertama. */
  fast?: boolean;
  /** Teks caption panggung (sudah terisi fakta) atau `null`. */
  caption?: string | null;
  /** Hamparan di atas layar modul (chip benang cerita, linimasa Jejak Data). */
  overlay?: React.ReactNode;
  readyTimeoutMs?: number;
  chapterNumber?: number;
  chapterTitle?: string;
  chapterTime?: string;
  nextStepRoute?: string | null;
}

function buildStageIframeUrl(step: TourStageStep, stepKey: string): string {
  const [basePath, rawQuery] = step.route.split("?");
  const params = new URLSearchParams(rawQuery ?? "");
  params.set("tourStage", "1");
  params.set("role", step.roleId);
  params.set("_tk", stepKey);
  return `${basePath || "/"}?${params.toString()}`;
}

/** Op panggung sebuah langkah: skrip DSL bila ada, selain itu disintesis dari klik/gulir/sorotan. */
function opsForStep(step: TourStageStep): readonly TourOp[] {
  if (step.ops && step.ops.length > 0) return step.ops;
  const ops: TourOp[] = [];
  for (const sel of step.clickSelectors ?? []) ops.push({ op: "click", sel });
  if (step.scrollSelector) ops.push({ op: "scroll", sel: step.scrollSelector });
  ops.push({ op: "focus", sel: step.spotlightSelector, label: step.spotlightLabel });
  return ops;
}

export function Stage({
  step,
  stepKey,
  takeover,
  onToggleTakeover,
  onStepSettled,
  onStepDone,
  onCaption,
  onStory,
  onReadyTimeout,
  onStageInteract,
  onStageActivity,
  cursorHidden = false,
  paused = false,
  rate = 1,
  fast = false,
  caption = null,
  overlay = null,
  readyTimeoutMs = STAGE_READY_TIMEOUT_MS,
  chapterNumber,
  chapterTitle,
  chapterTime,
  nextStepRoute = null,
}: StageProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const settledKeyRef = useRef<string | null>(null);
  const doneKeyRef = useRef<string | null>(null);
  const runningKeyRef = useRef<string | null>(null);
  const readyStepKeyRef = useRef<string | null>(null);
  const requestCounterRef = useRef<number>(0);
  const lastFocusRef = useRef<{ sel: string; label: string } | null>(null);
  const sleeperRef = useRef<PausableSleeper | null>(null);
  const releaseWaitRef = useRef<(() => void) | null>(null);
  const prevTakeoverRef = useRef<boolean>(takeover);
  const pendingResolversRef = useRef<
    Map<string, (msg: IframeToStageMessage) => void>
  >(new Map());

  // Nilai yang dibaca dari dalam op yang sedang berjalan — lewat ref agar perubahan prop
  // (jeda, laju, ambil alih, callback) tidak memulai ulang langkah.
  const takeoverRef = useRef<boolean>(takeover);
  takeoverRef.current = takeover;
  const pausedRef = useRef<boolean>(paused);
  pausedRef.current = paused;
  const rateRef = useRef<number>(rate);
  rateRef.current = rate;
  const fastRef = useRef<boolean>(fast);
  fastRef.current = fast;
  const callbacksRef = useRef({
    onStepSettled,
    onStepDone,
    onCaption,
    onStory,
    onReadyTimeout,
    onStageInteract,
    onStageActivity,
  });
  callbacksRef.current = {
    onStepSettled,
    onStepDone,
    onCaption,
    onStory,
    onReadyTimeout,
    onStageInteract,
    onStageActivity,
  };
  const cursorHiddenRef = useRef<boolean>(cursorHidden);
  cursorHiddenRef.current = cursorHidden;

  const [readyStepKey, setReadyStepKey] = useState<string | null>(null);
  const [curtainTimedOutKey, setCurtainTimedOutKey] = useState<string | null>(
    null
  );
  const [spotlightRect, setSpotlightRect] = useState<SpotlightRect | null>(null);
  const [statusLabel, setStatusLabel] = useState<string>("Memuat layar MDIS...");
  const [focusTarget, setFocusTarget] = useState<{ selector: string; label: string }>({
    selector: step.spotlightSelector,
    label: step.spotlightLabel,
  });

  const stageReady = readyStepKey === stepKey;
  const curtainTimedOut = curtainTimedOutKey === stepKey;
  const curtainVisible = shouldShowStageCurtain(stageReady, curtainTimedOut);

  const iframeSrc = useMemo(
    () => buildStageIframeUrl(step, stepKey),
    [step, stepKey]
  );

  const roleInfo = ROLE_MAP[step.roleId];

  // Tautan "Penuh": serah-terima ke modul asli bila nomor bab diketahui; `focus` = elemen yang sedang disorot.
  const fullRouteHref =
    chapterNumber === undefined
      ? step.route
      : buildHandoffHref(step.route, {
          bab: chapterNumber,
          roleId: step.roleId,
          focus: focusIdFromSelector(focusTarget.selector),
        });

  // Reset saat stepKey berubah + fallback timeout tirai 900ms agar transisi selalu mulus tanpa macet
  useEffect(() => {
    settledKeyRef.current = null;
    doneKeyRef.current = null;
    runningKeyRef.current = null;
    lastFocusRef.current = null;
    pendingResolversRef.current.clear();
    setSpotlightRect(null);
    setFocusTarget({ selector: step.spotlightSelector, label: step.spotlightLabel });
    setStatusLabel("Memuat layar MDIS...");

    const fallbackTimer = window.setTimeout(() => {
      setCurtainTimedOutKey(stepKey);
    }, 900);

    return () => {
      window.clearTimeout(fallbackTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey]);

  // Modul yang tak kunjung siap dilaporkan ke pemutar (poster terdegradasi, 1 fallback jujur).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (readyStepKeyRef.current !== stepKey) {
        callbacksRef.current.onReadyTimeout?.(stepKey);
      }
    }, readyTimeoutMs);
    return () => window.clearTimeout(timer);
  }, [stepKey, readyTimeoutMs]);

  // Preloading ringan rute bab berikutnya begitu bab saat ini siap (N16-3)
  useEffect(() => {
    if (!stageReady || !nextStepRoute || typeof document === "undefined") return;
    const [basePath] = nextStepRoute.split("?");
    const href = basePath || "/";
    const existing = document.head.querySelector(
      `link[rel="prefetch"][data-mdis-tour-prefetch="${href}"]`
    );
    if (existing) return;
    const link = document.createElement("link");
    link.rel = "prefetch";
    link.href = href;
    link.setAttribute("data-mdis-tour-prefetch", href);
    document.head.appendChild(link);
  }, [stageReady, nextStepRoute]);

  const sendToIframe = (msg: StageToIframeMessage): void => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(msg, window.location.origin);
  };

  const requestIframe = (
    msg: StageToIframeMessage & { requestId: string },
    timeoutMs = 9000
  ): Promise<IframeToStageMessage | null> => {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingResolversRef.current.delete(msg.requestId);
        resolve(null);
      }, timeoutMs);

      pendingResolversRef.current.set(msg.requestId, (reply) => {
        clearTimeout(timer);
        pendingResolversRef.current.delete(msg.requestId);
        resolve(reply);
      });

      sendToIframe(msg);
    });
  };

  const nextRequestId = (kind: string): string => {
    requestCounterRef.current += 1;
    return `${stepKey}:${kind}:${requestCounterRef.current}`;
  };

  /** Sorot satu elemen di iframe; `true` bila ditemukan. */
  const focusElement = async (
    sel: string,
    label: string,
    isCancelled: () => boolean
  ): Promise<boolean> => {
    if (!isCancelled()) setStatusLabel("Menyorot elemen kunci...");
    const reply = await requestIframe(
      {
        type: "spotlight:focus",
        requestId: nextRequestId("focus"),
        selector: sel,
        timeoutMs: 8500,
      },
      9500
    );
    const found = reply !== null && reply.type === "spotlight:rect" && reply.found;
    if (isCancelled()) return found;
    if (found) {
      setFocusTarget({ selector: sel, label });
      setStatusLabel("Sorotan aktif");
    } else {
      setStatusLabel("Elemen sorotan tidak ditemukan (fallback)");
    }
    return found;
  };

  // Dengarkan postMessage dari TourStageBridge di dalam iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin) return;
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) {
        return;
      }
      const data = event.data as IframeToStageMessage | null;
      if (!data || typeof data !== "object" || !("type" in data)) return;

      if (data.type === "stage:ready") {
        const params = new URLSearchParams(data.search ?? "");
        const tk = params.get("_tk");
        if (tk) {
          readyStepKeyRef.current = tk;
          setReadyStepKey(tk);
        }
        // Halaman iframe baru: terapkan kembali keadaan kursor presenter.
        if (cursorHiddenRef.current) sendToIframe({ type: "stage:cursor", hidden: true });
        return;
      }

      if (data.type === "stage:interact") {
        callbacksRef.current.onStageInteract?.();
        return;
      }

      if (data.type === "stage:activity") {
        callbacksRef.current.onStageActivity?.();
        return;
      }

      if (data.type === "spotlight:rect") {
        if (data.found && data.rect) {
          setSpotlightRect(data.rect);
        } else if (!data.found) {
          setSpotlightRect(null);
        }
        const resolver = pendingResolversRef.current.get(data.requestId);
        if (resolver) {
          resolver(data);
        }
        return;
      }

      if (data.type === "step:ack") {
        const resolver = pendingResolversRef.current.get(data.requestId);
        if (resolver) {
          resolver(data);
        }
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
    };
  }, []);

  // Ambil alih: sorotan dibersihkan. Selesai ambil alih: sorotan terakhir dipulihkan.
  useEffect(() => {
    const wasTakeover = prevTakeoverRef.current;
    prevTakeoverRef.current = takeover;
    if (takeover) {
      setSpotlightRect(null);
      sendToIframe({ type: "spotlight:clear" });
      setStatusLabel("Mode Ambil Alih aktif — interaksi bebas di layar asli");
      return;
    }
    if (wasTakeover && readyStepKeyRef.current === stepKey) {
      const last = lastFocusRef.current;
      if (last) void focusElement(last.sel, last.label, () => false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [takeover]);

  // Presenter: kursor di dalam iframe mengikuti keadaan kursor pemutar (G15).
  useEffect(() => {
    sendToIframe({ type: "stage:cursor", hidden: cursorHidden });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursorHidden]);

  // Jeda membekukan pewaktu `wait`; perubahan laju diterapkan pada tidur yang sedang berjalan.
  useEffect(() => {
    sleeperRef.current?.setPaused(paused);
  }, [paused]);
  useEffect(() => {
    sleeperRef.current?.rearm();
  }, [rate]);

  // Jalankan skrip op halaman ini begitu stage:ready diterima (G10).
  useEffect(() => {
    if (!stageReady) return;
    if (runningKeyRef.current === stepKey || doneKeyRef.current === stepKey) {
      return;
    }

    runningKeyRef.current = stepKey;
    let cancelled = false;
    const isCancelled = (): boolean => cancelled;

    const sleeper = new PausableSleeper({
      getRate: () => rateRef.current,
      onActive: (active) => {
        if (active) {
          releaseWaitRef.current?.();
          releaseWaitRef.current = registerPlaybackResource("stage-wait");
        } else {
          releaseWaitRef.current?.();
          releaseWaitRef.current = null;
        }
      },
    });
    sleeper.setPaused(pausedRef.current);
    sleeperRef.current = sleeper;

    const host: OpHost = {
      focus: async (sel, label) => {
        lastFocusRef.current = { sel, label };
        // Ambil alih: pengguna memegang layar, tak ada sorotan (dipulihkan saat kembali ke tur).
        if (takeoverRef.current) return true;
        return focusElement(sel, label, isCancelled);
      },
      click: async (sel) => {
        if (takeoverRef.current) return true;
        setStatusLabel("Menjalankan interaksi layar...");
        const reply = await requestIframe(
          { type: "step:click", requestId: nextRequestId("click"), selector: sel, timeoutMs: 8000 },
          9000
        );
        return reply !== null && reply.type === "step:ack" && reply.ok;
      },
      type: async (sel, text) => {
        if (takeoverRef.current) return true;
        setStatusLabel("Mengisi kolom layar...");
        const reply = await requestIframe(
          { type: "step:type", requestId: nextRequestId("type"), selector: sel, text, timeoutMs: 8000 },
          9000
        );
        return reply !== null && reply.type === "step:ack" && reply.ok;
      },
      scroll: async (sel) => {
        if (takeoverRef.current) return true;
        const reply = await requestIframe(
          { type: "step:scroll", requestId: nextRequestId("scroll"), selector: sel, timeoutMs: 6000 },
          7000
        );
        return reply !== null && reply.type === "step:ack" && reply.ok;
      },
      exists: async (sel, timeoutMs) => {
        const reply = await requestIframe(
          { type: "step:exists", requestId: nextRequestId("exists"), selector: sel, timeoutMs },
          timeoutMs + 1000
        );
        return reply !== null && reply.type === "step:ack" && reply.ok;
      },
      sleep: (ms) => sleeper.sleep(ms),
      caption: (cap) => {
        if (!cancelled) callbacksRef.current.onCaption?.(stepKey, cap);
      },
      story: (node) => {
        if (!cancelled) callbacksRef.current.onStory?.(stepKey, node);
      },
      cancelled: isCancelled,
    };

    let settledFallbacks = 0;
    let settledLogLength = 0;

    const run = async () => {
      const result = await runOps(opsForStep(step), host, {
        fast: fastRef.current,
        onSettled: (fallbacksSoFar, logSoFar) => {
          settledFallbacks = fallbacksSoFar;
          settledLogLength = logSoFar.length;
          // Dilaporkan sekali per langkah, meski efek sempat dijalankan ulang.
          if (cancelled || settledKeyRef.current === stepKey) return;
          settledKeyRef.current = stepKey;
          callbacksRef.current.onStepSettled({
            ok: fallbacksSoFar === 0,
            fallbackCount: fallbacksSoFar,
            selector: step.spotlightSelector,
            stepKey,
            fallbackLog: logSoFar,
          });
        },
      });
      if (cancelled || result.cancelled) return;
      doneKeyRef.current = stepKey;
      setStatusLabel(result.fallbacks === 0 ? "Langkah selesai" : "Langkah selesai (ada fallback)");
      callbacksRef.current.onStepDone?.({
        stepKey,
        extraFallbackCount: Math.max(0, result.fallbacks - settledFallbacks),
        extraFallbackLog: result.fallbackLog.slice(settledLogLength),
      });
    };

    void run();

    return () => {
      cancelled = true;
      sleeper.dispose();
      if (sleeperRef.current === sleeper) sleeperRef.current = null;
      releaseWaitRef.current?.();
      releaseWaitRef.current = null;
      if (doneKeyRef.current !== stepKey && runningKeyRef.current === stepKey) {
        runningKeyRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageReady, step, stepKey]);

  return (
    <div
      data-testid="tour-stage-container"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-slate-700/80 bg-[#0B1222] shadow-2xl"
    >
      {/* Stage Top Chrome (Compact 36px) */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#080E1B] px-3 py-1.5 text-xs text-white">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 rounded bg-[#10B981] px-2 py-0.5 font-mono text-[10.5px] font-extrabold text-slate-950">
            {step.route}
          </span>
          <span
            data-testid="tour-stage-role-badge"
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10.5px] text-slate-200 truncate"
          >
            <UserCheck className="h-3 w-3 text-emerald-400 shrink-0" aria-hidden="true" />
            {roleInfo.jabatan}
          </span>
          <span
            data-testid="tour-stage-status"
            className="hidden items-center gap-1 text-[10.5px] text-slate-300 xl:inline-flex"
          >
            {stageReady ? (
              <CheckCircle2 className="h-3 w-3 text-emerald-400" aria-hidden="true" />
            ) : (
              <Loader2 className="h-3 w-3 animate-spin text-amber-300" aria-hidden="true" />
            )}
            {statusLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="tour-takeover-btn"
            onClick={onToggleTakeover}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10.5px] font-bold transition max-sm:min-h-11 max-sm:px-3 ${
              takeover
                ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                : "bg-amber-400 text-slate-950 hover:bg-amber-300"
            }`}
          >
            {takeover ? (
              <>
                <Play className="h-3 w-3" aria-hidden="true" />
                Lanjutkan Tur
              </>
            ) : (
              <>
                <Hand className="h-3 w-3" aria-hidden="true" />
                Ambil Alih Layar
              </>
            )}
          </button>

          {/* "Penuh": membuka modul sungguhan dengan serah-terima (`from=tur-N`, `role`, `focus`) agar
              halaman modul menyorot entitas yang sama dan menawarkan "Kembali ke tur" (G13). */}
          <Link
            href={fullRouteHref}
            data-testid="tour-open-full-route"
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[10.5px] font-medium text-slate-200 hover:bg-slate-800 max-sm:min-h-11 max-sm:px-3"
          >
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
            Penuh
          </Link>
        </div>
      </div>

      {/* Takeover Banner */}
      {takeover && (
        <div
          data-testid="tour-takeover-banner"
          className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/50 bg-amber-400 px-3 py-1.5 text-[11px] text-slate-950"
        >
          <span className="inline-flex items-center gap-1.5 font-bold">
            <Hand className="h-3.5 w-3.5" aria-hidden="true" />
            Mode Ambil Alih Aktif — Interaksi bebas pada layar MDIS asli (autoplay dijeda).
          </span>
          <button
            type="button"
            data-testid="tour-resume-btn"
            onClick={onToggleTakeover}
            className="inline-flex items-center gap-1 rounded bg-slate-950 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-300 hover:bg-slate-800 max-sm:min-h-11 max-sm:px-3"
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Kembali ke Tur Otomatis
          </button>
        </div>
      )}

      {/* Same-Origin Iframe + Tirai Obsidian Crossfade (Zero White Flash) + Spotlight Overlay */}
      <div className="relative flex-1 min-h-0 bg-[#060A13] overflow-hidden">
        <iframe
          key={stepKey}
          ref={iframeRef}
          src={iframeSrc}
          title={`Layar MDIS — ${step.route}`}
          data-testid="tour-stage-iframe"
          onLoad={() => {
            sendToIframe({ type: "stage:ping" });
            setTimeout(() => sendToIframe({ type: "stage:ping" }), 250);
          }}
          className={`h-full w-full border-0 bg-[#060A13] transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            curtainVisible ? "opacity-0" : "opacity-100"
          }`}
        />

        {/* Tirai Transisi Obsidian Glassmorphism (opacity 0->1 220ms, 1->0 320ms cubic-bezier) */}
        <div
          data-testid="tour-stage-curtain"
          data-visible={curtainVisible ? "true" : "false"}
          aria-hidden={!curtainVisible}
          className={`mdis-stage-curtain absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 bg-[#060A13]/92 px-6 text-center backdrop-blur-md ${
            curtainVisible
              ? "opacity-100 visible"
              : "opacity-0 invisible pointer-events-none"
          }`}
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-extrabold text-emerald-200">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" aria-hidden="true" />
            {chapterNumber ? `BAB ${chapterNumber} / 20` : "MEMUAT LAYAR"}
            {chapterTime ? ` · ${chapterTime} WIB` : ""}
          </div>
          {chapterTitle && (
            <div className="max-w-lg text-sm font-extrabold tracking-tight text-white">
              {chapterTitle}
            </div>
          )}
          <div className="text-[11px] text-slate-400">
            Menyelaraskan layar <code className="text-cyan-300">{step.route}</code> ({roleInfo.jabatan})...
          </div>
        </div>

        <Spotlight
          rect={spotlightRect}
          label={focusTarget.label}
          selector={focusTarget.selector}
          visible={!takeover && !curtainVisible && spotlightRect !== null}
        />

        {!curtainVisible && overlay}

        {/* Caption panggung (op `caption`): teks sama dengan narasi, hanya dekoratif bagi pembaca layar */}
        {caption && !curtainVisible && !takeover && (
          <div
            data-testid="tour-stage-caption"
            aria-hidden="true"
            className="pointer-events-none absolute bottom-3 left-3 z-30 max-w-[85%] rounded-lg bg-slate-950/85 px-3 py-1.5 text-[12px] font-semibold leading-snug text-emerald-100 ring-1 ring-emerald-400/40 backdrop-blur-sm max-sm:bottom-2 max-sm:left-2 max-sm:text-[11px]"
          >
            {caption}
          </div>
        )}
      </div>
    </div>
  );
}
