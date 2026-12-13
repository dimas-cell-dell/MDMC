"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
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

/** Sesi login nyata Mode Live (N21-2), bentuk sama dengan `GET /api/v1/auth/me` (tanpa hash/token). */
export interface LiveSessionView {
  user: {
    id: string;
    username: string;
    displayName: string;
    roleId: RoleId;
    jabatan: string;
    unit: string;
    orgUnitId: string;
  };
  mustChangePassword: boolean;
}

interface MdisContextValue {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  /**
   * Peran aktif. Pada Mode Live dengan sesi login, peran = peran AKUN yang masuk (sama dengan yang ditegakkan
   * server); selain itu peran DEMO yang dipilih (hanya untuk Mode Simulasi dan tampilan).
   */
  activeRole: RoleDefinition;
  switchRole: (roleId: RoleId) => Promise<void>;
  isSwitchingRole: boolean;
  isTourStage: boolean;
  /** Dibuka lewat "Penuh" dari tur (`?from=tur-N`): modul mengikuti jam dunia seperti panggung. */
  isTourHandoff: boolean;
  roles: readonly RoleDefinition[];
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  /** Sesi login Mode Live; `null` bila belum masuk (atau belum selesai dimuat — lihat `sessionReady`). */
  session: LiveSessionView | null;
  /** `false` bila server belum dikonfigurasi untuk login (tanpa `MDIS_SESSION_SECRET` di produksi). */
  authConfigured: boolean;
  sessionReady: boolean;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
  /** Pemberitahuan "perlu masuk" muncul setelah aksi tulis Live ditolak 401 `SESSION_REQUIRED`. */
  loginPromptOpen: boolean;
  dismissLoginPrompt: () => void;
}

const MdisContext = createContext<MdisContextValue | null>(null);

// Dimuat hanya saat dibutuhkan (G22): JS awal beranda tidak bertambah.
const LoginRequiredNoticeLazy = dynamic(
  () => import("@/components/auth/LoginRequiredNotice").then((m) => m.LoginRequiredNotice),
  { ssr: false }
);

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
  const [session, setSession] = useState<LiveSessionView | null>(null);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [loginPromptOpen, setLoginPromptOpen] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/auth/me", { cache: "no-store" });
      const data = (await res.json()) as {
        authConfigured?: boolean;
        session?: LiveSessionView | null;
      };
      if (!mountedRef.current) return;
      setAuthConfigured(data.authConfigured !== false);
      setSession(data.session ?? null);
    } catch {
      // Luring/gagal membaca: pertahankan keadaan terakhir (aplikasi tetap berjalan; aksi tulis akan meminta masuk).
    } finally {
      if (mountedRef.current) setSessionReady(true);
    }
  }, []);

  // Sesi dibaca sekali saat dimuat (kecuali di dalam iframe panggung tur yang tidak memakainya).
  useEffect(() => {
    if (isTourStage) return;
    void refreshSession();
  }, [isTourStage, refreshSession]);

  const logout = useCallback(async () => {
    try {
      await fetch("/api/v1/auth/logout", { method: "POST" });
    } finally {
      if (mountedRef.current) setSession(null);
    }
  }, []);

  const dismissLoginPrompt = useCallback(() => setLoginPromptOpen(false), []);

  const apiFetch = useCallback(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set("x-mdis-role", roleId);
      const response = await fetch(input, { ...init, headers });
      if (response.status === 401) {
        // Aksi tulis Mode Live tanpa sesi login sah ⇒ tampilkan ajakan masuk (badan respons asli tetap utuh).
        response
          .clone()
          .json()
          .then((body: { code?: string } | null) => {
            if (body?.code === "SESSION_REQUIRED" && mountedRef.current) {
              setLoginPromptOpen(true);
              setSession(null);
            }
          })
          .catch(() => undefined);
      }
      return response;
    },
    [roleId]
  );

  const effectiveRole = useMemo<RoleDefinition>(() => {
    if (mode === "live" && session && isValidRoleId(session.user.roleId)) {
      return ROLE_MAP[session.user.roleId];
    }
    return ROLE_MAP[roleId];
  }, [mode, session, roleId]);

  const value = useMemo<MdisContextValue>(
    () => ({
      mode,
      setMode,
      activeRole: effectiveRole,
      switchRole,
      isSwitchingRole,
      isTourStage,
      isTourHandoff,
      roles: ALL_ROLES,
      apiFetch,
      session,
      authConfigured,
      sessionReady,
      refreshSession,
      logout,
      loginPromptOpen,
      dismissLoginPrompt,
    }),
    [
      mode,
      setMode,
      effectiveRole,
      switchRole,
      isSwitchingRole,
      isTourStage,
      isTourHandoff,
      apiFetch,
      session,
      authConfigured,
      sessionReady,
      refreshSession,
      logout,
      loginPromptOpen,
      dismissLoginPrompt,
    ]
  );

  return (
    <MdisContext.Provider value={value}>
      {children}
      {loginPromptOpen && !isTourStage ? <LoginRequiredNoticeLazy /> : null}
    </MdisContext.Provider>
  );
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
