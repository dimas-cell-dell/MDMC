"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useAppMode } from "@/contexts/AppModeContext";
import { shouldBlockTourRouteForLiveMode } from "@/lib/radar/commandHelpers";

/**
 * Penjaga Mode Live untuk seluruh tampilan tur (pembuka, poster, pemutar).
 *
 * Tur 20 Bab hanya aktif di Mode Simulasi (RUX-3): pada Mode Live `/tur` menampilkan kartu
 * transisi ramah. Logika murninya tetap di `shouldBlockTourRouteForLiveMode`; hook ini hanya
 * mengumpulkan masukan (mode, rute, parameter, pilihan Live yang tersimpan) — diekstrak dari
 * `Player.tsx` pada N19-2 agar pembuka/poster/pemutar berbagi satu keputusan.
 *
 * `?autoplay=1` dan `?e2e=1` melewati kartu (mode uji otomatis).
 */
export function useTourLiveGuard() {
  const { mode: appMode, setMode: setAppMode, isTourStage, modeHydrated } = useAppMode();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const bypassParam =
    searchParams.get("autoplay") === "1" || searchParams.get("e2e") === "1";
  const urlModeParam = searchParams.get("mode");

  const [guardChecked, setGuardChecked] = useState<boolean>(
    () => bypassParam || isTourStage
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

  const isBlocked = shouldBlockTourRouteForLiveMode({
    mode: appMode,
    pathname,
    autoplayParam: bypassParam,
    tourStageParam: isTourStage,
    urlModeParam,
    hasExplicitSavedLive,
  });

  const activateSimulation = useCallback(() => {
    setHasExplicitSavedLive(false);
    setAppMode("simulation");
  }, [setAppMode]);

  return {
    appMode,
    setAppMode,
    modeHydrated,
    guardChecked,
    isBlocked,
    activateSimulation,
  };
}
