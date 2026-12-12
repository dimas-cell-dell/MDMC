"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { TOUR_TOTAL_BAB } from "@/lib/tour/index";
import type { OpenerDot } from "@/lib/tour/openerDots";
import { readTourSession } from "@/lib/tour/session";
import {
  parseTourFlags,
  shouldSkipTourEntry,
  tourAutoStart,
} from "@/lib/tour/tourFlags";
import { ChapterPoster } from "./ChapterPoster";
import { Opener } from "./Opener";
import { TourLiveGuard } from "./TourLiveGuard";
import { useTourLiveGuard } from "./useTourLiveGuard";

/**
 * Pemutar dimuat dinamis (G22): rute `/tur` dan `/tur/[bab]` hanya membawa pembuka/poster ringan;
 * bundel pemutar (≈1.800 baris + Stage + Ringkasan) diunduh saat pengguna berniat memutar.
 */
function TourBusy() {
  return (
    <div
      data-testid="tour-player-loading"
      role="status"
      className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#060A13] text-xs text-slate-300"
    >
      <Loader2 className="h-6 w-6 animate-spin text-emerald-400" aria-hidden="true" />
      Memuat pemutar tur...
    </div>
  );
}

const PlayerLazy = dynamic(() => import("./Player").then((m) => m.Player), {
  ssr: false,
  loading: () => <TourBusy />,
});

let playerPreload: Promise<unknown> | null = null;

/** Pramuat bundel pemutar (idempoten) — dipanggil saat hover/fokus tombol dan saat browser menganggur. */
export function preloadPlayer(): void {
  if (!playerPreload) {
    playerPreload = import("./Player").catch(() => {
      playerPreload = null;
    });
  }
}

export type TourEntryKind = "opener" | "chapter" | "summary";

export interface TourEntryProps {
  kind: TourEntryKind;
  /** Nomor bab untuk poster (kind="chapter"). */
  bab?: number;
  /** Awan titik pembuka (dihitung server dari paket wilayah). */
  dots?: readonly OpenerDot[];
}

interface PlayerStart {
  view: "chapter" | "summary";
  bab: number;
  autoStart: boolean;
}

/**
 * Gerbang tur: `/tur` → Pembuka Sinematik, `/tur/<n>` → Poster Bab Dingin, `/tur/ringkasan` →
 * pemutar langsung. Bendera `?play=1`, `?autoplay=1`, `?e2e=1`, `?resume=1` melewati pembuka/poster.
 * Mode Live tetap dijaga: kartu transisi ramah (RUX-3), bukan pembuka.
 */
export function TourEntry({ kind, bab = 1, dots = [] }: TourEntryProps) {
  const searchParams = useSearchParams();
  const [flags] = useState(() => parseTourFlags(searchParams));
  const guard = useTourLiveGuard();

  const skip = kind === "summary" || shouldSkipTourEntry(flags);
  const [start, setStart] = useState<PlayerStart | null>(() => {
    if (kind === "summary") return { view: "summary", bab: TOUR_TOTAL_BAB, autoStart: false };
    if (skip) return { view: "chapter", bab, autoStart: tourAutoStart(flags) };
    return null;
  });
  const [seen, setSeen] = useState<readonly number[]>([]);

  // Tanda ✓ pada laci berasal dari sesi (hanya dibaca di klien setelah hidrasi).
  useEffect(() => {
    setSeen(readTourSession().seen);
  }, []);

  // Pramuat pemutar saat browser menganggur agar "Putar" terasa seketika.
  useEffect(() => {
    if (start !== null || guard.isBlocked) return;
    const idle = (
      window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      }
    );
    if (typeof idle.requestIdleCallback === "function") {
      const id = idle.requestIdleCallback(() => preloadPlayer(), { timeout: 2500 });
      return () => idle.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(preloadPlayer, 1200);
    return () => window.clearTimeout(timer);
  }, [start, guard.isBlocked]);

  const { appMode, setAppMode } = guard;

  // Mode Simulasi yang datang dari parameter URL (`?mode=simulation`) dipatenkan saat tur dimulai:
  // pemutar menulis ulang URL tanpa parameter itu, dan tanpa dipatenkan, pilihan Live yang
  // tersimpan di peramban akan mengembalikan mode ke Live di tengah tur.
  const patenkanSimulasi = useCallback(() => {
    if (appMode === "simulation") setAppMode("simulation");
  }, [appMode, setAppMode]);

  const mulaiDariBab = useCallback(
    (target: number) => {
      patenkanSimulasi();
      setStart({ view: "chapter", bab: target, autoStart: true });
    },
    [patenkanSimulasi]
  );

  const mulaiRingkasan = useCallback(() => {
    patenkanSimulasi();
    setStart({ view: "summary", bab: TOUR_TOTAL_BAB, autoStart: false });
  }, [patenkanSimulasi]);

  // Pembuka tidak boleh berkedip menampilkan kartu Mode Live sebelum mode tersimpan terbaca.
  if (kind === "opener" && !skip && !guard.modeHydrated) {
    return (
      <div
        data-testid="tour-entry-loading"
        aria-hidden="true"
        className="h-full w-full bg-[#060A13]"
      />
    );
  }

  if (guard.isBlocked) {
    return <TourLiveGuard onActivate={guard.activateSimulation} />;
  }

  if (start) {
    return (
      <PlayerLazy
        initialBab={start.bab}
        initialView={start.view}
        autoStart={start.autoStart}
      />
    );
  }

  if (kind === "opener") {
    return (
      <Opener
        dots={dots}
        total={dots.length}
        staticMode={flags.staticCinematics}
        seen={seen}
        onStart={() => mulaiDariBab(1)}
        onPickBab={mulaiDariBab}
        onPickRingkasan={mulaiRingkasan}
        onIntent={preloadPlayer}
      />
    );
  }

  return (
    <ChapterPoster
      bab={bab}
      seen={seen}
      onPlay={() => mulaiDariBab(bab)}
      onRestart={() => mulaiDariBab(1)}
      onPickBab={mulaiDariBab}
      onPickRingkasan={mulaiRingkasan}
      onIntent={preloadPlayer}
    />
  );
}
