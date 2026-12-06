"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useMdis } from "./MdisProvider";
import { Navbar } from "@/components/Navbar";
import { TourStageBridge } from "@/components/tour/TourStageBridge";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { isTourStage } = useMdis();
  const pathname = usePathname();

  if (isTourStage) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <TourStageBridge />
        <main className={pathname === "/" ? "w-full" : "mx-auto max-w-7xl px-4 py-4"}>
          {children}
        </main>
      </div>
    );
  }

  if (pathname === "/tur/notes") {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100">{children}</div>
    );
  }

  const isHomeCommandRoute = pathname === "/";
  const isTourPlayerRoute = pathname === "/tur" || pathname.startsWith("/tur/");

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar />

      <main
        className={
          isHomeCommandRoute
            ? "relative w-full flex-1 overflow-hidden"
            : isTourPlayerRoute
              ? "mx-auto w-full flex-1 max-w-[1640px] px-3 py-3"
              : "mx-auto w-full flex-1 max-w-7xl px-4 py-6"
        }
      >
        {children}
      </main>

      {!isHomeCommandRoute && (
        <footer className="border-t border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <span>
              MDIS — Prototipe Presentasi Pimpinan MDMC PP · Pilot Wilayah DIY (3 Bulan) → Replikasi 38 PWM.
            </span>
            <span>
              Tanpa nama orang nyata · Tanpa nomor HP/rekening nyata · 100% dapat beroperasi luring.
            </span>
          </div>
        </footer>
      )}
    </div>
  );
}
