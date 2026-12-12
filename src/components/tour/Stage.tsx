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
import { Spotlight } from "./Spotlight";
import { shouldShowStageCurtain } from "@/lib/tour/volunteerFlow";

export interface StageStepSettledInfo {
  ok: boolean;
  fallbackCount: number;
  selector: string;
  stepKey: string;
}

export interface StageProps {
  step: TourStageStep;
  stepKey: string;
  takeover: boolean;
  onToggleTakeover: () => void;
  onStepSettled: (info: StageStepSettledInfo) => void;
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

export function Stage({
  step,
  stepKey,
  takeover,
  onToggleTakeover,
  onStepSettled,
  chapterNumber,
  chapterTitle,
  chapterTime,
  nextStepRoute = null,
}: StageProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const settledKeyRef = useRef<string | null>(null);
  const runningKeyRef = useRef<string | null>(null);
  const pendingResolversRef = useRef<
    Map<string, (msg: IframeToStageMessage) => void>
  >(new Map());

  const [readyStepKey, setReadyStepKey] = useState<string | null>(null);
  const [curtainTimedOutKey, setCurtainTimedOutKey] = useState<string | null>(
    null
  );
  const [spotlightRect, setSpotlightRect] = useState<SpotlightRect | null>(null);
  const [statusLabel, setStatusLabel] = useState<string>("Memuat layar MDIS...");

  const stageReady = readyStepKey === stepKey;
  const curtainTimedOut = curtainTimedOutKey === stepKey;
  const curtainVisible = shouldShowStageCurtain(stageReady, curtainTimedOut);

  const iframeSrc = useMemo(
    () => buildStageIframeUrl(step, stepKey),
    [step, stepKey]
  );

  const roleInfo = ROLE_MAP[step.roleId];

  // Reset saat stepKey berubah + fallback timeout tirai 900ms agar transisi selalu mulus tanpa macet
  useEffect(() => {
    settledKeyRef.current = null;
    runningKeyRef.current = null;
    pendingResolversRef.current.clear();
    setSpotlightRect(null);
    setStatusLabel("Memuat layar MDIS...");

    const fallbackTimer = window.setTimeout(() => {
      setCurtainTimedOutKey(stepKey);
    }, 900);

    return () => {
      window.clearTimeout(fallbackTimer);
    };
  }, [stepKey]);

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
          setReadyStepKey(tk);
        }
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

  // Bersihkan spotlight saat pengguna mengambil alih layar
  useEffect(() => {
    if (takeover) {
      setSpotlightRect(null);
      sendToIframe({ type: "spotlight:clear" });
      setStatusLabel("Mode Ambil Alih aktif — interaksi bebas di layar asli");
    }
  }, [takeover]);

  // Eksekusi langkah klik opsional + spotlight:focus begitu stage:ready diterima
  useEffect(() => {
    if (!stageReady) return;
    if (runningKeyRef.current === stepKey || settledKeyRef.current === stepKey) {
      return;
    }

    runningKeyRef.current = stepKey;
    let cancelled = false;

    const runStep = async () => {
      let fallbacks = 0;

      if (step.clickSelectors && step.clickSelectors.length > 0) {
        setStatusLabel("Menjalankan interaksi layar...");
        for (let idx = 0; idx < step.clickSelectors.length; idx += 1) {
          const sel = step.clickSelectors[idx]!;
          const reply = await requestIframe(
            {
              type: "step:click",
              requestId: `${stepKey}:click:${idx}`,
              selector: sel,
              timeoutMs: 8000,
            },
            9000
          );
          if (cancelled) return;
          if (!reply || (reply.type === "step:ack" && !reply.ok)) {
            fallbacks += 1;
          }
        }
      }

      if (step.scrollSelector) {
        await requestIframe(
          {
            type: "step:scroll",
            requestId: `${stepKey}:scroll`,
            selector: step.scrollSelector,
            timeoutMs: 6000,
          },
          7000
        );
        if (cancelled) return;
      }

      if (!takeover) {
        setStatusLabel("Menyorot elemen kunci...");
        const focusReply = await requestIframe(
          {
            type: "spotlight:focus",
            requestId: `${stepKey}:focus`,
            selector: step.spotlightSelector,
            timeoutMs: 8500,
          },
          9500
        );
        if (cancelled) return;
        const found =
          focusReply !== null &&
          focusReply.type === "spotlight:rect" &&
          focusReply.found;
        if (!found) {
          fallbacks += 1;
          setStatusLabel("Elemen sorotan tidak ditemukan (fallback)");
        } else {
          setStatusLabel("Sorotan aktif (0 fallback)");
        }
      }

      if (!cancelled) {
        settledKeyRef.current = stepKey;
        onStepSettled({
          ok: fallbacks === 0,
          fallbackCount: fallbacks,
          selector: step.spotlightSelector,
          stepKey,
        });
      }
    };

    void runStep();

    return () => {
      cancelled = true;
      if (settledKeyRef.current !== stepKey && runningKeyRef.current === stepKey) {
        runningKeyRef.current = null;
      }
    };
  }, [stageReady, step, stepKey, takeover, onStepSettled]);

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

          <Link
            href={step.route}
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
          label={step.spotlightLabel}
          selector={step.spotlightSelector}
          visible={!takeover && !curtainVisible && spotlightRect !== null}
        />
      </div>
    </div>
  );
}
