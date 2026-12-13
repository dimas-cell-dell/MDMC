"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { useMdis } from "./MdisProvider";
import { Navbar } from "@/components/Navbar";
import { TourStageBridge } from "@/components/tour/TourStageBridge";
import { recordVisit } from "@/lib/guide/visits";

// Pil "Kembali ke tur" dimuat dinamis (G22): hanya diunduh bila URL memuat `?from=tur-…`, sehingga
// JS awal halaman biasa (termasuk beranda) tidak bertambah.
const TourReturnPillLazy = dynamic(
  () => import("@/components/tour/TourReturnPill").then((m) => m.TourReturnPill),
  { ssr: false }
);

// N23-4: Palet Perintah (Ctrl+K) dimuat dinamis agar JS awal beranda tidak bertambah (I-18).
const CommandPaletteLazy = dynamic(
  () => import("@/components/guide/CommandPalette").then((m) => m.CommandPaletteHost),
  { ssr: false }
);

function TourReturnGate() {
  const searchParams = useSearchParams();
  const from = searchParams.get("from");
  if (from === null || !from.startsWith("tur-")) return null;
  return <TourReturnPillLazy />;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { isTourStage } = useMdis();
  const pathname = usePathname();

  // N23-4: catat halaman yang dibuka (Misi Terpandu); sinkron dan kecil, di luar potongan kode palet yang dimuat dinamis.
  useEffect(() => {
    if (!isTourStage && pathname) recordVisit(pathname);
  }, [isTourStage, pathname]);

  // N23-4: Ctrl+K / tombol yang ditekan sebelum Palet Perintah (dimuat dinamis) siap tetap membuka palet begitu siap.
  const paletteReadyRef = useRef(false);
  const [paletteToken, setPaletteToken] = useState(0);
  useEffect(() => {
    const request = () => {
      if (!paletteReadyRef.current) setPaletteToken((n) => n + 1);
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !paletteReadyRef.current) {
        event.preventDefault();
        request();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mdis:open-palette", request);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mdis:open-palette", request);
    };
  }, []);

  // Pastikan latar dokumen iframe ?tourStage=1 selalu obsidian (#060A13) agar 0 kedipan putih saat pindah bab (N16-3)
  useEffect(() => {
    if (!isTourStage || typeof document === "undefined") return;
    const prevHtmlBg = document.documentElement.style.backgroundColor;
    const prevBodyBg = document.body.style.backgroundColor;
    document.documentElement.style.backgroundColor = "#060A13";
    document.body.style.backgroundColor = "#060A13";
    return () => {
      document.documentElement.style.backgroundColor = prevHtmlBg;
      document.body.style.backgroundColor = prevBodyBg;
    };
  }, [isTourStage]);

  if (isTourStage) {
    return (
      <div className="min-h-screen bg-[#060A13] text-slate-900">
        <TourStageBridge />
        <main
          className={
            pathname === "/"
              ? "w-full bg-[#060A13]"
              : "min-h-screen bg-slate-50 mx-auto max-w-7xl px-4 py-4"
          }
        >
          {children}
        </main>
      </div>
    );
  }

  if (pathname === "/tur/notes") {
    return (
      <div className="min-h-screen bg-[#060A13] text-[#F8FAFC]">{children}</div>
    );
  }

  const isTourPlayerRoute = pathname === "/tur" || pathname.startsWith("/tur/");

  // Mode Teater Compact 100vh Zero-Scroll untuk Tur 20 Bab (/tur & /tur/[bab])
  if (isTourPlayerRoute) {
    return (
      <div className="h-screen w-screen overflow-hidden bg-[#060A13] text-[#F8FAFC]">
        {children}
      </div>
    );
  }

  const isHomeCommandRoute = pathname === "/";

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar />

      <main
        className={
          isHomeCommandRoute
            ? "relative w-full flex-1 overflow-hidden"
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

      <Suspense fallback={null}>
        <TourReturnGate />
      </Suspense>
      <CommandPaletteLazy openToken={paletteToken} onReady={() => (paletteReadyRef.current = true)} />
    </div>
  );
}
