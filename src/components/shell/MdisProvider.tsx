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
import {
  ALL_ROLES,
  DEFAULT_ROLE_ID,
  ROLE_MAP,
  isValidRoleId,
  type RoleDefinition,
  type RoleId,
} from "@/lib/auth/roles";
import { useAppMode } from "@/contexts/AppModeContext";

export type AppMode = "live" | "simulasi";

interface MdisContextValue {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  activeRole: RoleDefinition;
  switchRole: (roleId: RoleId) => Promise<void>;
  isSwitchingRole: boolean;
  isTourStage: boolean;
  /** Dibuka lewat "Penuh" dari tur (`?from=tur-N`): modul mengikuti jam dunia seperti panggung. */
  isTourHandoff: boolean;
  roles: readonly RoleDefinition[];
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const MdisContext = createContext<MdisContextValue | null>(null);

export function MdisProvider({ children }: { children: React.ReactNode }) {
  const searchParams = useSearchParams();
  const {
    mode: globalMode,
    setMode: setGlobalMode,
    isTourStage,
    isTourHandoff,
  } = useAppMode();
  const urlRole = searchParams?.get("role") ?? null;

  const [roleId, setRoleId] = useState<RoleId>(() => {
    if (isValidRoleId(urlRole)) {
      return urlRole;
    }
    return DEFAULT_ROLE_ID;
  });
  const [isSwitchingRole, setIsSwitchingRole] = useState(false);

  useEffect(() => {
    if (isValidRoleId(urlRole)) {
      setRoleId(urlRole);
      return;
    }
    let cancelled = false;
    fetch("/api/v1/auth/role", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { activeRole?: { id?: string } } | null) => {
        if (!cancelled && data?.activeRole?.id && isValidRoleId(data.activeRole.id)) {
          setRoleId(data.activeRole.id);
        }
      })
      .catch(() => {
        // Tetap gunakan peran bawaan jika gagal membaca cookie
      });
    return () => {
      cancelled = true;
    };
  }, [urlRole]);

  const mode: AppMode = globalMode === "simulation" ? "simulasi" : "live";

  const setMode = useCallback(
    (nextMode: AppMode) => {
      setGlobalMode(nextMode === "simulasi" ? "simulation" : "live");
    },
    [setGlobalMode]
  );

  const switchRole = useCallback(async (nextRoleId: RoleId) => {
    setRoleId(nextRoleId);
    setIsSwitchingRole(true);
    try {
      await fetch("/api/v1/auth/role", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ roleId: nextRoleId }),
      });
    } finally {
      setIsSwitchingRole(false);
    }
  }, []);

  const apiFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set("x-mdis-role", roleId);
      return fetch(input, { ...init, headers });
    },
    [roleId]
  );

  const value = useMemo<MdisContextValue>(
    () => ({
      mode,
      setMode,
      activeRole: ROLE_MAP[roleId],
      switchRole,
      isSwitchingRole,
      isTourStage,
      isTourHandoff,
      roles: ALL_ROLES,
      apiFetch,
    }),
    [mode, setMode, roleId, switchRole, isSwitchingRole, isTourStage, isTourHandoff, apiFetch]
  );

  return <MdisContext.Provider value={value}>{children}</MdisContext.Provider>;
}

/**
 * Seperti `useMdis`, tetapi `null` di luar `MdisProvider` (mis. render statis pada tes). Untuk komponen yang tetap
 * berfungsi tanpa peran aktif — hanya kehilangan kemampuan yang membutuhkan peran (mis. header `x-mdis-role`).
 */
export function useOptionalMdis(): MdisContextValue | null {
  return useContext(MdisContext);
}

export function useMdis(): MdisContextValue {
  const ctx = useContext(MdisContext);
  if (!ctx) {
    throw new Error("useMdis harus dipanggil di dalam MdisProvider.");
  }
  return ctx;
}
