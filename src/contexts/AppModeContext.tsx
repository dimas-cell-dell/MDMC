"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useSearchParams } from "next/navigation";
import { isTourHandoffFrom } from "@/lib/tour/handoffFrom";

export type GlobalAppMode = "live" | "simulation";

const APP_MODE_STORAGE_KEY = "mdis_app_mode_v2";
const LEGACY_MODE_STORAGE_KEY = "mdis_mode_v1";

export function normalizeAppMode(raw: string | null | undefined): GlobalAppMode | null {
  if (!raw) return null;
  const lowered = raw.trim().toLowerCase();
  if (lowered === "live") return "live";
  if (lowered === "simulation" || lowered === "simulasi") return "simulation";
  return null;
}

export function isLiveFetchAllowed(mode: GlobalAppMode): boolean {
  return mode === "live";
}

export interface AppModeContextValue {
  mode: GlobalAppMode;
  setMode: (next: GlobalAppMode) => void;
  toggleMode: () => void;
  isLive: boolean;
  isSimulation: boolean;
  isOnline: boolean;
  isTourStage: boolean;
  /**
   * Halaman dibuka lewat tombol "Penuh" pada panggung tur (`?from=tur-N`, N19-5 G13). Tur hanya
   * berjalan di Mode Simulasi, jadi serah-terima selalu Simulasi dan modul mengikuti jam dunia
   * (bukan titik periksa bawaannya) agar entitas yang tampil sama dengan di panggung.
   */
  isTourHandoff: boolean;
  modeHydrated: boolean;
}

const AppModeContext = createContext<AppModeContextValue | null>(null);

export function AppModeProvider({ children }: { children: React.ReactNode }) {
  const searchParams = useSearchParams();
  const isTourStage = searchParams?.get("tourStage") === "1";
  const isAutoplay = searchParams?.get("autoplay") === "1";
  const isTourHandoff = isTourHandoffFrom(searchParams?.get("from"));
  const urlMode = normalizeAppMode(searchParams?.get("mode"));

  const [mode, setModeState] = useState<GlobalAppMode>(() => {
    if (isTourStage || isAutoplay || isTourHandoff) {
      return "simulation";
    }
    if (urlMode) {
      return urlMode;
    }
    return "live";
  });

  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [modeHydrated, setModeHydrated] = useState<boolean>(() =>
    Boolean(isTourStage || isAutoplay || isTourHandoff || urlMode)
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(window.navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (isTourStage || isAutoplay || isTourHandoff) {
      setModeState("simulation");
      setModeHydrated(true);
      return;
    }
    if (urlMode) {
      setModeState(urlMode);
      setModeHydrated(true);
      return;
    }
    try {
      const savedV2 = normalizeAppMode(window.localStorage.getItem(APP_MODE_STORAGE_KEY));
      if (savedV2) {
        setModeState(savedV2);
        return;
      }
      const savedLegacy = normalizeAppMode(
        window.localStorage.getItem(LEGACY_MODE_STORAGE_KEY)
      );
      if (savedLegacy) {
        setModeState(savedLegacy);
      }
    } catch {
      // Abaikan jika localStorage tidak tersedia
    } finally {
      setModeHydrated(true);
    }
  }, [isTourStage, isAutoplay, isTourHandoff, urlMode]);

  const setMode = useCallback((nextMode: GlobalAppMode) => {
    setModeState(nextMode);
    try {
      window.localStorage.setItem(APP_MODE_STORAGE_KEY, nextMode);
      window.localStorage.setItem(
        LEGACY_MODE_STORAGE_KEY,
        nextMode === "simulation" ? "simulasi" : "live"
      );
    } catch {
      // Abaikan
    }
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next: GlobalAppMode = prev === "live" ? "simulation" : "live";
      try {
        window.localStorage.setItem(APP_MODE_STORAGE_KEY, next);
        window.localStorage.setItem(
          LEGACY_MODE_STORAGE_KEY,
          next === "simulation" ? "simulasi" : "live"
        );
      } catch {
        // Abaikan
      }
      return next;
    });
  }, []);

  const value = useMemo<AppModeContextValue>(
    () => ({
      mode,
      setMode,
      toggleMode,
      isLive: mode === "live",
      isSimulation: mode === "simulation",
      isOnline,
      isTourStage,
      isTourHandoff,
      modeHydrated,
    }),
    [mode, setMode, toggleMode, isOnline, isTourStage, isTourHandoff, modeHydrated]
  );

  return (
    <AppModeContext.Provider value={value}>{children}</AppModeContext.Provider>
  );
}

export function useOptionalAppMode(): AppModeContextValue | null {
  return useContext(AppModeContext);
}

export function useAppMode(): AppModeContextValue {
  const ctx = useContext(AppModeContext);
  if (!ctx) {
    throw new Error("useAppMode harus dipanggil di dalam AppModeProvider.");
  }
  return ctx;
}
