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
}: StageProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const settledKeyRef = useRef<string | null>(null);
  const runningKeyRef = useRef<string | null>(null);
  const pendingResolversRef = useRef<
    Map<string, (msg: IframeToStageMessage) => void>
  >(new Map());

  const [readyStepKey, setReadyStepKey] = useState<string | null>(null);
  const [spotlightRect, setSpotlightRect] = useState<SpotlightRect | null>(null);
  const [statusLabel, setStatusLabel] = useState<string>("Memuat layar MDIS...");

  const stageReady = readyStepKey === stepKey;
  const iframeSrc = useMemo(
    () => buildStageIframeUrl(step, stepKey),
    [step, stepKey]
  );

  const roleInfo = ROLE_MAP[step.roleId];

  // Reset saat stepKey berubah
  useEffect(() => {
    settledKeyRef.current = null;
    runningKeyRef.current = null;
    pendingResolversRef.current.clear();
    setSpotlightRect(null);
    setStatusLabel("Memuat layar MDIS...");
  }, [stepKey]);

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
      className="flex h-full min-h-[640px] flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm"
    >
      {/* Stage Top Chrome */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-900 px-3 py-2 text-xs text-white">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-0.5 font-mono text-[11px] font-bold">
            {step.route}
          </span>
          <span
            data-testid="tour-stage-role-badge"
            className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200"
          >
            <UserCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            {roleInfo.jabatan}
          </span>
          <span
            data-testid="tour-stage-status"
            className="hidden items-center gap-1 text-[11px] text-slate-300 sm:inline-flex"
          >
            {stageReady ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            ) : (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" aria-hidden="true" />
            )}
            {statusLabel}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="tour-takeover-btn"
            onClick={onToggleTakeover}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
              takeover
                ? "bg-emerald-600 text-white hover:bg-emerald-500"
                : "bg-amber-500 text-slate-950 hover:bg-amber-400"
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
            className="inline-flex items-center gap-1 rounded-md border border-slate-600 bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
          >
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
            Halaman Penuh
          </Link>
        </div>
      </div>

      {/* Takeover Banner */}
      {takeover && (
        <div
          data-testid="tour-takeover-banner"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Hand className="h-4 w-4 text-amber-700" aria-hidden="true" />
            Mode Ambil Alih Aktif — Anda berinteraksi langsung dengan halaman MDIS asli (autoplay dijeda).
          </span>
          <button
            type="button"
            data-testid="tour-resume-btn"
            onClick={onToggleTakeover}
            className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Kembali ke Tur Otomatis
          </button>
        </div>
      )}

      {/* Same-Origin Iframe + Spotlight Overlay */}
      <div className="relative flex-1 bg-slate-100">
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
          className="h-full min-h-[590px] w-full border-0 bg-slate-50"
        />

        <Spotlight
          rect={spotlightRect}
          label={step.spotlightLabel}
          selector={step.spotlightSelector}
          visible={!takeover && spotlightRect !== null}
        />
      </div>
    </div>
  );
}
