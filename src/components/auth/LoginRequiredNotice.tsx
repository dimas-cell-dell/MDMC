"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogIn } from "lucide-react";
import { useMdis } from "@/components/shell/MdisProvider";

/**
 * Ajakan masuk (N21-2): muncul bila aksi tulis Mode Live ditolak server dengan 401 `SESSION_REQUIRED`. Tidak
 * memblokir halaman (bukan modal); Esc atau "Nanti" menutupnya. Peran demo di bilah atas tidak memberi akses tulis
 * ke data Live — hanya sesi login nyata.
 */
export function LoginRequiredNotice() {
  const { dismissLoginPrompt, authConfigured } = useMdis();
  const pathname = usePathname() ?? "/";
  const primaryRef = useRef<HTMLAnchorElement | HTMLButtonElement | null>(null);

  useEffect(() => {
    primaryRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismissLoginPrompt();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dismissLoginPrompt]);

  return (
    <div
      role="alertdialog"
      aria-modal="false"
      aria-labelledby="login-required-title"
      aria-describedby="login-required-desc"
      data-testid="login-required-notice"
      className="fixed bottom-4 right-4 z-50 w-[min(92vw,26rem)] rounded-xl border border-amber-400 bg-white p-4 text-slate-900 shadow-2xl"
    >
      <h2 id="login-required-title" className="flex items-center gap-2 text-sm font-extrabold text-slate-950">
        <LogIn className="h-4 w-4 text-emerald-700" aria-hidden="true" />
        Masuk diperlukan untuk aksi Mode Live
      </h2>
      <p id="login-required-desc" className="mt-1.5 text-xs leading-relaxed text-slate-700">
        Aksi ini mengubah data Mode Live, jadi hanya dapat dilakukan pengguna yang sudah masuk. Peran demo yang dipilih
        di bilah atas tidak memberi akses tulis ke data Live. Mode Simulasi tetap dapat dipakai tanpa masuk.
        {authConfigured
          ? null
          : " Login belum dikonfigurasi di server ini (MDIS_SESSION_SECRET belum diatur); hubungi admin."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {authConfigured ? (
          <Link
            ref={primaryRef as React.RefObject<HTMLAnchorElement>}
            href={`/masuk?next=${encodeURIComponent(pathname)}`}
            data-testid="login-required-link"
            onClick={dismissLoginPrompt}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
          >
            Masuk
          </Link>
        ) : null}
        <button
          type="button"
          ref={authConfigured ? undefined : (primaryRef as React.RefObject<HTMLButtonElement>)}
          data-testid="login-required-dismiss"
          onClick={dismissLoginPrompt}
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2"
        >
          Nanti
        </button>
      </div>
    </div>
  );
}
