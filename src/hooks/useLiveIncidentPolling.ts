"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { GlobalAppMode } from "@/contexts/AppModeContext";
import type { LiveIncidentsResponse } from "@/lib/live/aggregator";
import type { IncidentRecord, LivePeriodFilter } from "@/lib/types/incident";
import { isUnverifiedTier3 } from "@/lib/radar/commandHelpers";

export const LIVE_POLLING_INTERVAL_MS = 60_000;
export const LIVE_POLLING_INTERVAL_SEC = 60;
export const LIVE_INCIDENTS_POLL_URL = "/api/v1/live/incidents?includeAudit=1";
export const LIVE_INCIDENTS_FORCE_URL =
  "/api/v1/live/incidents?includeAudit=1&force=1";

export interface LivePollingState {
  payload: LiveIncidentsResponse | null;
  isInitialLoading: boolean;
  isRefreshing: boolean;
  autoRefreshEnabled: boolean;
  lastUpdatedAt: string | null;
  lastUpdatedWib: string | null;
  nextRefreshAt: string | null;
  secondsUntilNextRefresh: number;
  newIncidentIds: string[];
  newIncidents: IncidentRecord[];
  isPausedByVisibility: boolean;
  isPausedByMode: boolean;
  errorMessage: string | null;
}

export interface LivePollingConfig {
  mode: GlobalAppMode;
  modeHydrated: boolean;
  isTourStage: boolean;
  pathname: string | null;
  period: LivePeriodFilter;
}

export interface LivePollingControllerOptions {
  mode: GlobalAppMode;
  modeHydrated?: boolean;
  isTourStage?: boolean;
  pathname?: string | null;
  period?: LivePeriodFilter;
  initialAutoRefresh?: boolean;
  intervalMs?: number;
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  getVisibilityState?: () => DocumentVisibilityState;
  subscribeVisibility?: (cb: () => void) => () => void;
  onStateChange?: (state: LivePollingState) => void;
}

export interface LiveIncidentPollingController {
  start: () => void;
  destroy: () => void;
  getState: () => LivePollingState;
  updateConfig: (partial: Partial<LivePollingConfig>) => void;
  setAutoRefreshEnabled: (enabled: boolean) => void;
  toggleAutoRefresh: () => void;
  refreshNow: () => Promise<void>;
  dismissNewIncidents: () => void;
  updatePayload: (
    updater: (prev: LiveIncidentsResponse | null) => LiveIncidentsResponse | null
  ) => void;
}

export function isTourPathname(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === "/tur" || pathname.startsWith("/tur/");
}

export function isLivePollingAllowedForContext(params: {
  mode: GlobalAppMode;
  modeHydrated: boolean;
  isTourStage?: boolean;
  pathname?: string | null;
}): boolean {
  if (!params.modeHydrated) return false;
  if (params.mode !== "live") return false;
  if (params.isTourStage) return false;
  if (isTourPathname(params.pathname)) return false;
  return true;
}

export function isLivePollingActive(params: {
  mode: GlobalAppMode;
  modeHydrated: boolean;
  isTourStage?: boolean;
  pathname?: string | null;
  autoRefreshEnabled: boolean;
  visibilityState: DocumentVisibilityState | "visible" | "hidden";
}): boolean {
  if (!isLivePollingAllowedForContext(params)) return false;
  if (!params.autoRefreshEnabled) return false;
  if (params.visibilityState === "hidden") return false;
  return true;
}

/**
 * Memformat ISO timestamp ke jam lokal WIB (`HH:MM:SS WIB`) secara konsisten lintas locale.
 */
export function formatWibTimeHhMmSs(
  isoTimestamp: string | null | undefined
): string | null {
  if (!isoTimestamp) return null;
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) return null;
  const wib = new Date(ms + 7 * 60 * 60 * 1000);
  const hh = String(wib.getUTCHours()).padStart(2, "0");
  const mm = String(wib.getUTCMinutes()).padStart(2, "0");
  const ss = String(wib.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss} WIB`;
}

function isConfirmedActiveLiveIncident(inc: IncidentRecord): boolean {
  const status = inc.lifecycleStatus ?? "AKTIF_TERKONFIRMASI";
  if (status !== "AKTIF_TERKONFIRMASI") return false;
  if (isUnverifiedTier3(inc)) return false;
  return true;
}

/**
 * Mendeteksi ID insiden AKTIF_TERKONFIRMASI baru dibanding siklus polling sebelumnya.
 * Cold-start (prevPayload === null) tidak memunculkan toast palsu.
 */
export function detectNewConfirmedActiveIncidentIds(
  prevPayload: LiveIncidentsResponse | null,
  nextPayload: LiveIncidentsResponse
): string[] {
  if (!prevPayload) {
    return [];
  }

  const prevActiveIds = new Set<string>();
  for (const inc of prevPayload.incidents) {
    if (isConfirmedActiveLiveIncident(inc)) {
      prevActiveIds.add(inc.id);
    }
  }

  const nextActiveIds = new Set<string>();
  for (const inc of nextPayload.incidents) {
    if (isConfirmedActiveLiveIncident(inc)) {
      nextActiveIds.add(inc.id);
    }
  }

  const detected = new Set<string>();
  const serverIds =
    nextPayload.newIncidentIds ?? nextPayload.refreshMeta?.newIncidentIds ?? [];
  for (const id of serverIds) {
    if (nextActiveIds.has(id)) {
      detected.add(id);
    }
  }
  for (const id of nextActiveIds) {
    if (!prevActiveIds.has(id)) {
      detected.add(id);
    }
  }

  return Array.from(detected);
}

/**
 * Silent merge untuk insiden yang sedang terbuka di Command Drawer:
 * - Memperbarui data di tempat bila ID ditemukan pada payload terbaru
 * - Tidak pernah menutup drawer secara mendadak bila ID sementara hilang
 */
export function mergeSelectedIncidentSilently(
  current: IncidentRecord | null,
  nextIncidents: readonly IncidentRecord[]
): IncidentRecord | null {
  if (!current || current.mode !== "live") {
    return current;
  }
  const fresh = nextIncidents.find((item) => item.id === current.id);
  return fresh ?? current;
}

function defaultGetVisibilityState(): DocumentVisibilityState {
  if (typeof document === "undefined") {
    return "visible";
  }
  return document.visibilityState;
}

function defaultSubscribeVisibility(cb: () => void): () => void {
  if (typeof document === "undefined") {
    return () => {};
  }
  document.addEventListener("visibilitychange", cb);
  return () => {
    document.removeEventListener("visibilitychange", cb);
  };
}

export function createLiveIncidentPollingController(
  options: LivePollingControllerOptions
): LiveIncidentPollingController {
  const intervalMs = Math.max(1_000, options.intervalMs ?? LIVE_POLLING_INTERVAL_MS);
  const intervalSec = Math.max(1, Math.round(intervalMs / 1000));
  const nowMs = options.nowMs ?? (() => Date.now());
  const getVisibilityState =
    options.getVisibilityState ?? defaultGetVisibilityState;
  const subscribeVisibility =
    options.subscribeVisibility ?? defaultSubscribeVisibility;

  let config: LivePollingConfig = {
    mode: options.mode,
    modeHydrated: options.modeHydrated ?? true,
    isTourStage: options.isTourStage ?? false,
    pathname: options.pathname ?? "/",
    period: options.period ?? "LIVE",
  };

  let started = false;
  let destroyed = false;
  let generation = 0;
  let lastClientFetchAtMs: number | null = null;
  let nextPollAtMs: number | null = null;
  let pollIntervalId: ReturnType<typeof setInterval> | null = null;
  let resumeTimeoutId: ReturnType<typeof setTimeout> | null = null;
  let countdownIntervalId: ReturnType<typeof setInterval> | null = null;
  let unsubscribeVis: (() => void) | null = null;
  let activeAbort: AbortController | null = null;
  let inFlightPromise: Promise<void> | null = null;

  const isContextAllowed = () => isLivePollingAllowedForContext(config);

  let state: LivePollingState = {
    payload: null,
    isInitialLoading: isContextAllowed(),
    isRefreshing: false,
    autoRefreshEnabled: options.initialAutoRefresh ?? true,
    lastUpdatedAt: null,
    lastUpdatedWib: null,
    nextRefreshAt: null,
    secondsUntilNextRefresh: intervalSec,
    newIncidentIds: [],
    newIncidents: [],
    isPausedByVisibility: getVisibilityState() === "hidden",
    isPausedByMode: !isContextAllowed(),
    errorMessage: null,
  };

  const emit = () => {
    if (destroyed) return;
    options.onStateChange?.({ ...state });
  };

  const setState = (patch: Partial<LivePollingState>) => {
    state = { ...state, ...patch };
    emit();
  };

  const clearTimers = () => {
    if (pollIntervalId !== null) {
      clearInterval(pollIntervalId);
      pollIntervalId = null;
    }
    if (resumeTimeoutId !== null) {
      clearTimeout(resumeTimeoutId);
      resumeTimeoutId = null;
    }
    if (countdownIntervalId !== null) {
      clearInterval(countdownIntervalId);
      countdownIntervalId = null;
    }
  };

  const abortInFlight = () => {
    if (activeAbort) {
      try {
        activeAbort.abort();
      } catch {
        // Abaikan
      }
      activeAbort = null;
    }
    inFlightPromise = null;
  };

  const updateCountdownTick = () => {
    if (destroyed) return;
    if (
      !isLivePollingActive({
        ...config,
        autoRefreshEnabled: state.autoRefreshEnabled,
        visibilityState: getVisibilityState(),
      })
    ) {
      return;
    }
    if (nextPollAtMs === null) {
      return;
    }
    const remainingMs = Math.max(0, nextPollAtMs - nowMs());
    const secs = Math.max(0, Math.min(intervalSec, Math.ceil(remainingMs / 1000)));
    if (secs !== state.secondsUntilNextRefresh) {
      setState({ secondsUntilNextRefresh: secs });
    }
  };

  const startCountdownTimer = () => {
    if (countdownIntervalId !== null) {
      clearInterval(countdownIntervalId);
    }
    countdownIntervalId = setInterval(() => {
      updateCountdownTick();
    }, 1_000);
  };

  const executeFetch = async (force: boolean): Promise<void> => {
    if (destroyed || !isContextAllowed()) {
      return;
    }

    if (inFlightPromise && !force) {
      return inFlightPromise;
    }

    const requestGen = generation;
    const isInitial = state.payload === null;
    const fetchFn = options.fetchFn ?? globalThis.fetch;

    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    activeAbort = controller;

    if (force) {
      setState({ isRefreshing: true, errorMessage: null });
    } else if (isInitial) {
      setState({ isInitialLoading: true, errorMessage: null });
    } else {
      // Background silent refresh (zero flicker): tidak memunculkan skeleton loading
      setState({ isRefreshing: true, errorMessage: null });
    }

    const run = (async () => {
      try {
        const baseUrl = force ? LIVE_INCIDENTS_FORCE_URL : LIVE_INCIDENTS_POLL_URL;
        const url =
          config.period && config.period !== "LIVE"
            ? `${baseUrl}&period=${encodeURIComponent(config.period)}`
            : baseUrl;
        const res = await fetchFn(url, {
          cache: "no-store",
          signal: controller?.signal,
        });

        if (destroyed || requestGen !== generation || !isContextAllowed()) {
          return;
        }

        if (!res.ok) {
          setState({
            isInitialLoading: false,
            isRefreshing: false,
            errorMessage: `Gagal menyegarkan data live (HTTP ${res.status})`,
          });
          return;
        }

        const data = (await res.json()) as LiveIncidentsResponse;

        if (destroyed || requestGen !== generation || !isContextAllowed()) {
          return;
        }

        if (!data || !data.ok) {
          setState({
            isInitialLoading: false,
            isRefreshing: false,
          });
          return;
        }

        const fetchedAtIso =
          data.refreshMeta?.fetchedAt ??
          data.fetchedAt ??
          new Date(nowMs()).toISOString();
        const completedAt = nowMs();
        lastClientFetchAtMs = completedAt;
        nextPollAtMs = completedAt + intervalMs;

        const detectedIds = detectNewConfirmedActiveIncidentIds(
          state.payload,
          data
        );

        const mergedNewIds =
          detectedIds.length > 0
            ? Array.from(new Set([...detectedIds, ...state.newIncidentIds]))
            : state.newIncidentIds;

        // Pastikan seluruh newIncidents tetap ada & berstatus AKTIF_TERKONFIRMASI di payload terbaru
        const validNewIncidents = mergedNewIds
          .map((id) => data.incidents.find((inc) => inc.id === id))
          .filter(
            (inc): inc is IncidentRecord =>
              Boolean(inc && isConfirmedActiveLiveIncident(inc))
          );

        setState({
          payload: data,
          isInitialLoading: false,
          isRefreshing: false,
          lastUpdatedAt: fetchedAtIso,
          lastUpdatedWib: formatWibTimeHhMmSs(fetchedAtIso),
          nextRefreshAt: new Date(nextPollAtMs).toISOString(),
          secondsUntilNextRefresh: intervalSec,
          newIncidentIds: validNewIncidents.map((i) => i.id),
          newIncidents: validNewIncidents,
          errorMessage: null,
        });
      } catch {
        if (destroyed || requestGen !== generation) {
          return;
        }
        // Tetap aman saat luring: pertahankan data sebelumnya tanpa crash
        setState({
          isInitialLoading: false,
          isRefreshing: false,
        });
      } finally {
        if (activeAbort === controller) {
          activeAbort = null;
        }
        inFlightPromise = null;
      }
    })();

    inFlightPromise = run;
    return run;
  };

  const scheduleSteadyInterval = () => {
    clearTimers();
    if (
      !isLivePollingActive({
        ...config,
        autoRefreshEnabled: state.autoRefreshEnabled,
        visibilityState: getVisibilityState(),
      })
    ) {
      return;
    }

    nextPollAtMs = nowMs() + intervalMs;
    setState({
      nextRefreshAt: new Date(nextPollAtMs).toISOString(),
      secondsUntilNextRefresh: intervalSec,
    });

    pollIntervalId = setInterval(() => {
      if (
        !isLivePollingActive({
          ...config,
          autoRefreshEnabled: state.autoRefreshEnabled,
          visibilityState: getVisibilityState(),
        })
      ) {
        clearTimers();
        return;
      }
      nextPollAtMs = nowMs() + intervalMs;
      setState({
        nextRefreshAt: new Date(nextPollAtMs).toISOString(),
        secondsUntilNextRefresh: intervalSec,
      });
      void executeFetch(false);
    }, intervalMs);

    startCountdownTimer();
  };

  const syncLifecycle = (triggerInitialFetchIfNeeded: boolean) => {
    const allowed = isContextAllowed();
    const vis = getVisibilityState();

    if (!allowed) {
      generation += 1;
      clearTimers();
      abortInFlight();
      lastClientFetchAtMs = null;
      nextPollAtMs = null;
      setState({
        payload: null,
        isInitialLoading: false,
        isRefreshing: false,
        lastUpdatedAt: null,
        lastUpdatedWib: null,
        nextRefreshAt: null,
        secondsUntilNextRefresh: intervalSec,
        newIncidentIds: [],
        newIncidents: [],
        isPausedByMode: true,
        isPausedByVisibility: vis === "hidden",
        errorMessage: null,
      });
      return;
    }

    if (vis === "hidden") {
      clearTimers();
      setState({
        isPausedByMode: false,
        isPausedByVisibility: true,
      });
      return;
    }

    setState({
      isPausedByMode: false,
      isPausedByVisibility: false,
    });

    if (triggerInitialFetchIfNeeded && lastClientFetchAtMs === null) {
      void executeFetch(false);
      if (state.autoRefreshEnabled) {
        scheduleSteadyInterval();
      } else {
        clearTimers();
      }
      return;
    }

    if (!state.autoRefreshEnabled) {
      clearTimers();
      return;
    }

    const elapsedMs =
      lastClientFetchAtMs !== null ? nowMs() - lastClientFetchAtMs : intervalMs;
    if (elapsedMs >= intervalMs) {
      void executeFetch(false);
      scheduleSteadyInterval();
    } else {
      const remainingMs = Math.max(250, intervalMs - elapsedMs);
      clearTimers();
      nextPollAtMs = nowMs() + remainingMs;
      setState({
        nextRefreshAt: new Date(nextPollAtMs).toISOString(),
        secondsUntilNextRefresh: Math.max(
          1,
          Math.min(intervalSec, Math.ceil(remainingMs / 1000))
        ),
      });
      startCountdownTimer();
      resumeTimeoutId = setTimeout(() => {
        resumeTimeoutId = null;
        if (
          !isLivePollingActive({
            ...config,
            autoRefreshEnabled: state.autoRefreshEnabled,
            visibilityState: getVisibilityState(),
          })
        ) {
          return;
        }
        void executeFetch(false);
        scheduleSteadyInterval();
      }, remainingMs);
    }
  };

  const handleVisibilityChange = () => {
    if (!started || destroyed) return;
    syncLifecycle(false);
  };

  return {
    start() {
      if (started || destroyed) return;
      started = true;
      unsubscribeVis = subscribeVisibility(handleVisibilityChange);
      syncLifecycle(true);
    },

    destroy() {
      if (destroyed) return;
      destroyed = true;
      generation += 1;
      clearTimers();
      abortInFlight();
      if (unsubscribeVis) {
        unsubscribeVis();
        unsubscribeVis = null;
      }
    },

    getState() {
      return { ...state };
    },

    updateConfig(partial) {
      const prevAllowed = isContextAllowed();
      const prevPeriod = config.period;
      config = { ...config, ...partial };
      const nextAllowed = isContextAllowed();
      if (!started) {
        setState({ isPausedByMode: !nextAllowed });
        return;
      }
      if (!nextAllowed) {
        syncLifecycle(false);
      } else if (!prevAllowed && nextAllowed) {
        syncLifecycle(true);
      } else if (nextAllowed && prevPeriod !== config.period) {
        void executeFetch(false);
      }
    },

    setAutoRefreshEnabled(enabled) {
      if (state.autoRefreshEnabled === enabled) return;
      setState({ autoRefreshEnabled: enabled });
      if (!started || destroyed) return;
      if (!enabled) {
        clearTimers();
      } else if (isContextAllowed() && getVisibilityState() === "visible") {
        scheduleSteadyInterval();
      }
    },

    toggleAutoRefresh() {
      this.setAutoRefreshEnabled(!state.autoRefreshEnabled);
    },

    async refreshNow() {
      if (destroyed || !isContextAllowed()) return;
      await executeFetch(true);
      if (
        !destroyed &&
        isLivePollingActive({
          ...config,
          autoRefreshEnabled: state.autoRefreshEnabled,
          visibilityState: getVisibilityState(),
        })
      ) {
        scheduleSteadyInterval();
      }
    },

    dismissNewIncidents() {
      if (state.newIncidentIds.length === 0 && state.newIncidents.length === 0) {
        return;
      }
      setState({ newIncidentIds: [], newIncidents: [] });
    },

    updatePayload(updater) {
      const next = updater(state.payload);
      setState({ payload: next });
    },
  };
}

export interface UseLiveIncidentPollingOptions {
  mode: GlobalAppMode;
  modeHydrated: boolean;
  isTourStage?: boolean;
  pathname?: string | null;
  period?: LivePeriodFilter;
  intervalMs?: number;
  initialAutoRefresh?: boolean;
}

export interface UseLiveIncidentPollingResult extends LivePollingState {
  setAutoRefreshEnabled: (enabled: boolean) => void;
  toggleAutoRefresh: () => void;
  refreshNow: () => Promise<void>;
  dismissNewIncidents: () => void;
  updatePayload: (
    updater: (prev: LiveIncidentsResponse | null) => LiveIncidentsResponse | null
  ) => void;
}

export function useLiveIncidentPolling(
  options: UseLiveIncidentPollingOptions
): UseLiveIncidentPollingResult {
  const routerPathname = usePathname();
  const effectivePathname =
    options.pathname !== undefined ? options.pathname : routerPathname;

  const isTourStage = options.isTourStage ?? false;
  const period = options.period ?? "LIVE";
  const intervalMs = options.intervalMs ?? LIVE_POLLING_INTERVAL_MS;
  const initialAutoRefresh = options.initialAutoRefresh ?? true;

  const allowedInitial = isLivePollingAllowedForContext({
    mode: options.mode,
    modeHydrated: options.modeHydrated,
    isTourStage,
    pathname: effectivePathname,
  });

  const [state, setState] = useState<LivePollingState>(() => ({
    payload: null,
    isInitialLoading: allowedInitial,
    isRefreshing: false,
    autoRefreshEnabled: initialAutoRefresh,
    lastUpdatedAt: null,
    lastUpdatedWib: null,
    nextRefreshAt: null,
    secondsUntilNextRefresh: Math.max(1, Math.round(intervalMs / 1000)),
    newIncidentIds: [],
    newIncidents: [],
    isPausedByVisibility: false,
    isPausedByMode: !allowedInitial,
    errorMessage: null,
  }));

  const controllerRef = useRef<LiveIncidentPollingController | null>(null);

  useEffect(() => {
    const controller = createLiveIncidentPollingController({
      mode: options.mode,
      modeHydrated: options.modeHydrated,
      isTourStage,
      pathname: effectivePathname,
      period,
      initialAutoRefresh,
      intervalMs,
      onStateChange: (nextState) => {
        setState(nextState);
      },
    });
    controllerRef.current = controller;
    controller.start();
    return () => {
      controller.destroy();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
    // Controller diinisialisasi sekali; perubahan mode/hydration/rute disinkronkan via effect di bawah
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intervalMs]);

  useEffect(() => {
    controllerRef.current?.updateConfig({
      mode: options.mode,
      modeHydrated: options.modeHydrated,
      isTourStage,
      pathname: effectivePathname,
      period,
    });
  }, [options.mode, options.modeHydrated, isTourStage, effectivePathname, period]);

  const setAutoRefreshEnabled = useCallback((enabled: boolean) => {
    controllerRef.current?.setAutoRefreshEnabled(enabled);
  }, []);

  const toggleAutoRefresh = useCallback(() => {
    controllerRef.current?.toggleAutoRefresh();
  }, []);

  const refreshNow = useCallback(async () => {
    await controllerRef.current?.refreshNow();
  }, []);

  const dismissNewIncidents = useCallback(() => {
    controllerRef.current?.dismissNewIncidents();
  }, []);

  const updatePayload = useCallback(
    (
      updater: (
        prev: LiveIncidentsResponse | null
      ) => LiveIncidentsResponse | null
    ) => {
      controllerRef.current?.updatePayload(updater);
    },
    []
  );

  return {
    ...state,
    setAutoRefreshEnabled,
    toggleAutoRefresh,
    refreshNow,
    dismissNewIncidents,
    updatePayload,
  };
}
